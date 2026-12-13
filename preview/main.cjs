const { execFile, spawn } = require('node:child_process')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { createInterface } = require('node:readline')
const { createConnection } = require('node:net')
const { promisify } = require('node:util')
const { app, BrowserWindow, Menu, Tray, desktopCapturer, globalShortcut, ipcMain, nativeTheme, session } = require('electron')
const { createShortcuts } = require('./shortcuts.cjs')
const { watchForeground } = require('./foreground.cjs')

const execFileAsync = promisify(execFile)
const stateExecutable = join(__dirname, '..', 'native', 'bin', 'window-state.exe')
const captureExecutable = join(__dirname, '..', 'native', 'bin', 'window-capture.exe')
const previewIcon = join(__dirname, 'assets', 'whale-glasses.ico')
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const sourceIdPattern = /^window:(-?\d+):\d+$/
const { DSH_PET_EYES_PIPE: address, DSH_PET_EYES_CHANNEL: token } = process.env
const captureAbort = new AbortController()

let previewWindow
let previewTray = null
let listed = new Map()
let observation = null
let observationAttempt = null
let targetBinding = null
let pendingBinding = null
let controlSocket = null
let quitting = false
let closePromptOpen = false
const pendingRequests = new Map()
const shortcuts = createShortcuts(globalShortcut, (action) => {
  if (quitting || !previewWindow || previewWindow.isDestroyed()) return
  if (action === 'show') showPreview()
  else previewWindow.webContents.send('eyes:shortcut', action)
})

function windowIcon(icon) {
  try {
    if (icon && !icon.isEmpty()) return icon.resize({ width: 44, height: 44 }).toDataURL()
  } catch {
    // Some windows have no usable icon. The renderer provides a neutral fallback.
  }
  return null
}

async function windowSources(icons = false) {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 0, height: 0 },
    fetchWindowIcons: icons,
  })
  const ownHandle = sourceIdPattern.exec(previewWindow?.getMediaSourceId() ?? '')?.[1]
  return sources.filter((source) => {
    const handle = sourceIdPattern.exec(source.id)?.[1]
    return handle && handle !== ownHandle && source.name.trim()
      && !/^dsh[ -]?pet(?:\b|[-_])/i.test(source.name)
  })
}

async function windowState(id) {
  const match = sourceIdPattern.exec(id)
  if (!match) return { state: 'closed' }
  try {
    const { stdout } = await execFileAsync(stateExecutable, [match[1]], {
      timeout: 1500,
      windowsHide: true,
    })
    const [state, pid, thread, focus] = stdout.trim().split(':')
    return pid && thread ? { state, owner: pid + ':' + thread, foreground: focus === 'foreground' } : { state }
  } catch {
    return { state: 'unavailable' }
  }
}

function failure(reason) {
  return { ok: false, reason }
}

function ownsFrame(frame) {
  return previewWindow && !previewWindow.isDestroyed() && frame === previewWindow.webContents.mainFrame
}

function registerIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!ownsFrame(event.senderFrame)) return failure('unavailable')
    return handler(...args)
  })
}

function publishControl(message) {
  if (controlSocket && !controlSocket.destroyed) controlSocket.write(JSON.stringify(message) + '\n')
}

function requestHost(action, payload) {
  if (quitting || !controlSocket || controlSocket.destroyed) return Promise.resolve(failure('unavailable'))
  return new Promise((resolve) => {
    const requestId = randomUUID()
    const timer = setTimeout(() => finish(failure('timeout')), action === 'look' ? 45_000 : 8000)
    function finish(result) {
      pendingRequests.delete(requestId)
      clearTimeout(timer)
      resolve(result)
    }
    pendingRequests.set(requestId, finish)
    publishControl({ event: 'preview-request', requestId, action, payload })
  })
}

function publishObservation(current, state, reason) {
  previewTray?.setToolTip(observationLabel())
  const message = { event: 'observation', session: current.session, focus: current.focus, state, reason,
    following: Boolean(current.following) }
  if (previewWindow && !previewWindow.isDestroyed()) {
    // Window titles and handles stay in the local preview process.
    const source = current.following && current.focus ? current.binding : null
    previewWindow.webContents.send('eyes:observation-change', { ...message, source })
  }
  publishControl(message)
}

function stopObservation(current, reason) {
  if (!current || observation !== current) return
  observation = null
  current.monitor?.close()
  current.focus = null
  publishObservation(current, 'stopped', reason)
}

function observationLabel() {
  if (!observation) return '桌宠观察 · 未在陪看'
  if (observation.following) return '桌宠观察 · 跟随前台 · ' +
    (observation.held ? '手动暂停' : observation.focus ? '正在陪看' : '等待可用窗口')
  return '桌宠观察 · ' + (observation.held ? '手动暂停' : observation.focus ? '正在陪看' : '等待切回窗口')
}

function syncObservation(binding, force = false) {
  const current = observation
  if (current?.binding !== binding || current.held) return
  if (!force && Boolean(current.focus) === binding.foreground) return
  current.focus = binding.foreground ? randomUUID() : null
  publishObservation(current, binding.foreground ? 'active' : 'paused')
}

function discardBinding(binding) {
  for (const finish of binding.checks.values()) finish(null)
  binding.watcher.kill()
  if (targetBinding !== binding) return
  targetBinding = null
  stopObservation(observation, 'confirmation-required')
  if (!quitting && previewWindow && !previewWindow.isDestroyed()) {
    previewWindow.webContents.send('eyes:target-lost', binding.key)
  }
  publishControl({ event: 'target-lost', key: binding.key })
}

function cancelBinding() {
  const pending = pendingBinding
  pendingBinding = null
  pending?.watcher.kill()
}

async function bindTarget(id, owner) {
  const handle = sourceIdPattern.exec(id)?.[1]
  const title = listed.get(id)
  const peer = controlSocket
  if (!handle || !title || !/^\d+:\d+$/.test(owner)) return failure('closed')
  if (!peer || peer.destroyed) return failure('unavailable')
  cancelBinding()
  const watcher = spawn(stateExecutable, ['--watch', handle, owner], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const current = {
    id, owner, key: randomUUID(), watcher, foreground: false, title, ended: false, checks: new Map(), checkId: 0,
  }
  pendingBinding = current
  watcher.stdin.on('error', () => {})
  const lines = createInterface({ input: watcher.stdout, crlfDelay: Infinity })
  const started = await new Promise((resolve) => {
    const deadline = setTimeout(() => watcher.kill(), 1500)
    const finish = (result) => {
      clearTimeout(deadline)
      resolve(result)
    }
    function lost(reason) {
      current.ended = true
      if (pendingBinding === current) pendingBinding = null
      discardBinding(current)
      finish(failure(reason))
    }
    lines.on('line', (state) => {
      if (state.startsWith('check:')) {
        const [, request, stateName, focus] = state.split(':')
        current.checks.get(Number(request))?.({ state: stateName, foreground: focus === 'foreground' })
        return
      }
      if (state !== 'foreground' && state !== 'background') {
        lost(state === 'closed' ? 'closed' : 'unavailable')
        return
      }
      current.foreground = state === 'foreground'
      syncObservation(current)
      finish({ ok: true })
    })
    watcher.on('error', () => lost('unavailable'))
    watcher.on('close', () => {
      lines.close()
      lost('unavailable')
    })
  })
  if (!started.ok) return started
  if (pendingBinding !== current || current.ended || controlSocket !== peer || peer.destroyed) {
    current.watcher.kill()
    return failure('paused')
  }
  pendingBinding = null
  const previous = targetBinding
  targetBinding = current
  observationAttempt = null
  stopObservation(observation)
  previous?.watcher.kill()
  return { ok: true, id, owner, title, target: { key: current.key, title } }
}

function checkBoundWindow(binding) {
  return new Promise((resolve) => {
    binding.checkId = (binding.checkId + 1) >>> 0
    const request = binding.checkId
    const timeout = setTimeout(() => finish(null), 1500)
    function finish(status) {
      clearTimeout(timeout)
      binding.checks.delete(request)
      resolve(status)
    }
    binding.checks.set(request, finish)
    binding.watcher.stdin.write(String(request) + '\n', (error) => {
      if (error) finish(null)
    })
  })
}

async function validateBinding(key, focus) {
  const binding = targetBinding
  const peer = controlSocket
  const current = observation
  if (!peer || peer.destroyed) return failure('unavailable')
  if (current?.following) {
    const source = current.binding
    if (!key || key !== source?.key || !focus || current.focus !== focus || current.held) return failure('paused')
    const valid = await current.monitor.verify(source)
    if (!valid || current !== observation || current.focus !== focus || current.binding !== source ||
      peer !== controlSocket || peer.destroyed) return failure('paused')
    return { ok: true, binding: source, status: { state: 'ready', foreground: true }, peer }
  }
  if (!key || binding?.key !== key || binding.ended || binding.watcher.exitCode !== null) {
    return failure('confirmation-required')
  }
  const isFocused = () => current && observation === current && current.binding === binding && current.focus === focus
  if (focus && !isFocused()) return failure('paused')
  const status = await checkBoundWindow(binding)
  if (peer !== controlSocket || peer.destroyed) return failure('unavailable')
  if (binding !== targetBinding || binding.ended) return failure('confirmation-required')
  if (!status) return failure('unavailable')
  if (focus && (!isFocused() || !status.foreground)) return failure('paused')
  return { ok: true, binding, status, peer }
}

async function startObservation(sessionId, id, owner, key) {
  const attempt = { sessionId }
  observationAttempt = attempt
  const checked = await validateBinding(key)
  if (observationAttempt !== attempt) return failure('paused')
  observationAttempt = null
  if (!checked.ok) return checked
  const { binding } = checked
  if (binding !== targetBinding || binding.id !== id || binding.owner !== owner || typeof sessionId !== 'string') {
    return failure('confirmation-required')
  }
  stopObservation(observation)
  const current = { session: sessionId, binding, focus: null, held: false }
  observation = current
  syncObservation(binding, true)
  return { ok: true }
}

function resumeFollowing(current) {
  const child = spawn(stateExecutable, ['--follow'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
  const monitor = watchForeground({
    child,
    async resolveSource(handle, owner) {
      if (current.permitted && current.permitted.get(handle) !== owner) return null
      const source = (await windowSources()).find(item => sourceIdPattern.exec(item.id)?.[1] === handle)
      if (!source || /^(?:DeepSeek Harness|DSH|桌宠观察)(?:$|\s|[·-])/i.test(source.name)) return null
      return { id: source.id, title: source.name, key: randomUUID() }
    },
    onChange(binding, reason) {
      if (observation !== current || current.monitor !== monitor || current.held) return
      current.binding = binding
      current.focus = binding ? randomUUID() : null
      publishObservation(current, binding ? 'active' : 'paused', reason)
    },
    onFailure() {
      if (current.monitor === monitor) stopObservation(current, 'follow-unavailable')
    },
  })
  current.monitor = monitor
  publishObservation(current, 'paused', 'waiting')
}

async function startFollowing(sessionId, ids) {
  if (!controlSocket || controlSocket.destroyed || targetBinding || pendingBinding || observation ||
      typeof sessionId !== 'string' || !sessionId || (ids !== null &&
        (!Array.isArray(ids) || !ids.length || ids.some(id => !listed.has(id))))) return failure('unavailable')
  const attempt = observationAttempt = { sessionId }
  const permitted = ids === null ? null : new Map()
  if (permitted) {
    for (const id of new Set(ids)) {
      const handle = sourceIdPattern.exec(id)?.[1]
      const status = await windowState(id)
      if (attempt !== observationAttempt) return failure('paused')
      if (!handle || !status.owner) {
        observationAttempt = null
        return failure('confirmation-required')
      }
      permitted.set(handle, status.owner)
    }
  }
  if (attempt !== observationAttempt || targetBinding || pendingBinding || observation || quitting) return failure('paused')
  observationAttempt = null
  const current = observation = { session: sessionId, following: true, permitted, binding: null, focus: null, held: false }
  resumeFollowing(current)
  return { ok: true }
}

function titleBarOptions() {
  return {
    height: 40,
    color: nativeTheme.shouldUseDarkColors ? '#191c23' : '#f8f9fc',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#e0e0e3' : '#393a40',
  }
}

function destroyPreviewTray() {
  previewTray?.destroy()
  previewTray = null
}

function minimizePreviewToTray() {
  if (quitting || !previewWindow || previewWindow.isDestroyed()) return failure('unavailable')
  if (!previewTray) {
    try {
      previewTray = new Tray(previewIcon)
      previewTray.setToolTip(observationLabel())
      previewTray.on('click', showPreview)
      previewTray.setContextMenu(Menu.buildFromTemplate([
        { label: '打开观察窗', click: showPreview },
        { label: '暂停 / 继续陪看', click: () => previewWindow.webContents.send('eyes:shortcut', 'pause') },
        { label: '停止陪看', click: () => previewWindow.webContents.send('eyes:shortcut', 'stop') },
        { type: 'separator' },
        { label: '关闭并停止观察', click: () => app.quit() },
      ]))
    } catch (error) {
      destroyPreviewTray()
      if (previewWindow.isMinimized()) previewWindow.restore()
      previewWindow.webContents.send('eyes:look-status', '无法创建托盘图标，观察窗保持打开。')
      console.warn('Unable to create the preview tray icon.', error)
      return failure('tray-unavailable')
    }
  }

  previewWindow.hide()
  previewWindow.setSkipTaskbar(true)
  return { ok: true }
}

function confirmPreviewClose(event) {
  if (quitting) return
  event.preventDefault()
  if (closePromptOpen) return

  closePromptOpen = true
  previewWindow.webContents.send('eyes:preview-close-request')
}

const ready = app.whenReady().then(() => {
  if (!address || !token) {
    app.quit()
    return
  }
  Menu.setApplicationMenu(null)
  const previewSession = session.fromPartition('dsh-pet-eyes-preview')

  registerIpc('eyes:pet-art', () => requestHost('pet-art'))
  registerIpc('eyes:list', async (selectedId, selectedOwner, icons) => {
    try {
      const sources = await windowSources(icons === true)
      const artwork = new Map()
      if (icons === true) {
        for (const source of sources) artwork.set(source.id, windowIcon(source.appIcon))
      }
      const windows = new Map(sources.map(({ id, name }) => [id, name]))
      const selectedTitle = listed.get(selectedId)
      if (selectedTitle && selectedOwner && !windows.has(selectedId)) {
        const status = await windowState(selectedId)
        // A minimized or temporarily hidden window can be missing from the enumeration.
        if (status.state === 'minimized' || status.state === 'unavailable' || status.owner === selectedOwner) {
          windows.set(selectedId, selectedTitle)
        }
      }
      listed = windows
      return { ok: true, windows: Array.from(windows, ([id, title]) => ({ id, title, icon: artwork.get(id) })) }
    } catch {
      return failure('unavailable')
    }
  })

  registerIpc('eyes:bind', bindTarget)
  registerIpc('eyes:cancel-binding', () => {
    observationAttempt = null
    cancelBinding()
    return { ok: true }
  })
  registerIpc('eyes:authorize', async (id) => {
    if (!listed.has(id)) return failure('closed')
    const status = await windowState(id)
    return status.owner ? { ok: true, owner: status.owner } : failure(status.state)
  })
  registerIpc('eyes:selection-change', (key) => {
    if (key !== null && (!key || targetBinding?.key !== key)) return failure('confirmation-required')
    if (key === null) {
      observationAttempt = null
      cancelBinding()
      stopObservation(observation)
      const previous = targetBinding
      targetBinding = null
      previous?.watcher.kill()
    }
    publishControl({ event: 'target-selection', key })
    return { ok: true }
  })
  registerIpc('eyes:personas', (change) => requestHost('personas', change))
  registerIpc('eyes:defaults', (options) =>
    requestHost(options ? 'save-defaults' : 'defaults', options))
  registerIpc('eyes:options', (key, options) => {
    if (!key || key !== targetBinding?.key) return failure('confirmation-required')
    return requestHost(options ? 'save-options' : 'options', { key, options })
  })
  registerIpc('eyes:look', (key, snapshotId) => {
    if (!key || key !== targetBinding?.key || !snapshotId) return failure('confirmation-required')
    return requestHost('look', { key, snapshotId })
  })
  registerIpc('eyes:shortcuts', async (next) => {
    if (controlSocket?.connecting) await connected
    if (next) return shortcuts.apply(next, (values) => requestHost('save-shortcuts', values))
    const result = await requestHost('shortcuts')
    if (!result.ok) return result
    const applied = await shortcuts.apply(result.shortcuts)
    return { ...applied, shortcuts: result.shortcuts }
  })
  registerIpc('eyes:reveal', () => showPreview())
  registerIpc('eyes:manual-stop', () => {
    publishControl({ event: 'manual-stop' })
    return { ok: true }
  })

  registerIpc('eyes:preview-close-choice', (choice) => {
    if (!closePromptOpen || !['cancel', 'minimize', 'close'].includes(choice)) return failure('unavailable')
    closePromptOpen = false
    if (choice === 'minimize') return minimizePreviewToTray()
    if (choice === 'close') app.quit()
    return { ok: true }
  })

  registerIpc('eyes:observe', startObservation)
  registerIpc('eyes:follow', startFollowing)
  registerIpc('eyes:pause', (sessionId, held) => {
    const current = observation
    if (!current || current.session !== sessionId || typeof held !== 'boolean') return failure('unavailable')
    current.held = held
    current.focus = null
    if (held) {
      if (current.following) {
        current.monitor?.close()
        current.monitor = null
        current.binding = null
      }
      publishObservation(current, 'paused', 'manual')
    } else if (current.following) resumeFollowing(current)
    else syncObservation(current.binding, true)
    return { ok: true }
  })
  registerIpc('eyes:stop-observation', (sessionId, reason) => {
    if (observationAttempt?.sessionId === sessionId) observationAttempt = null
    if (observation?.session === sessionId) stopObservation(observation, reason === 'closed' ? reason : undefined)
    return { ok: true }
  })

  registerIpc('eyes:capture', async (id, owner, key, focus, maxEdge) => {
    const match = sourceIdPattern.exec(id)
    if (!match || !key || !owner) return failure('closed')
    if (maxEdge !== 1280 && maxEdge !== 1600) return failure('capture-unavailable')

    const before = await validateBinding(key, focus)
    if (!before.ok) return before
    if (before.binding.id !== id || before.binding.owner !== owner) return failure('confirmation-required')
    if (before.status.state !== 'ready') return failure(before.status.state)
    const current = focus ? observation : null

    try {
      const { stdout } = await execFileAsync(captureExecutable, [
        match[1], owner, String(maxEdge), focus ? 'foreground' : 'window',
      ], { encoding: 'buffer', timeout: 4000, maxBuffer: 10 * 1024 * 1024, windowsHide: true,
        signal: captureAbort.signal })
      const after = await validateBinding(key, focus)
      if (!after.ok) return after
      if (after.status.state !== 'ready') return failure(after.status.state)
      if (after.peer !== before.peer) return failure('paused')
      if (stdout.length >= 24 && stdout.subarray(0, 8).equals(pngSignature)) {
        const scope = current ? { session: current.session, focus } : undefined
        return { ok: true, png: stdout, scope, key }
      }
      const reason = stdout.toString('utf8').trim()
      return failure(['closed', 'minimized', 'unavailable', 'paused'].includes(reason)
        ? reason : 'capture-unavailable')
    } catch {
      return failure('capture-unavailable')
    }
  })

  previewWindow = new BrowserWindow({
    title: '桌宠观察',
    icon: previewIcon,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarOptions(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c1f' : '#fafafa',
    width: 780,
    height: 590,
    minWidth: 530,
    minHeight: 390,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      session: previewSession,
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  previewWindow.on('close', confirmPreviewClose)
  const updateTitleBar = () => previewWindow.setTitleBarOverlay(titleBarOptions())
  nativeTheme.on('updated', updateTitleBar)
  previewWindow.once('closed', () => nativeTheme.off('updated', updateTitleBar))
  previewWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  previewWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  return previewWindow.loadFile(join(__dirname, 'index.html'))
    .catch(() => app.quit())
})

app.on('window-all-closed', () => app.quit())

async function showPreview() {
  const win = previewWindow
  const tray = previewTray
  if (quitting || !win || win.isDestroyed()) return failure('unavailable')
  if (tray) win.setSkipTaskbar(false)
  if (win.isMinimized()) win.restore()
  win.show()

  // A startup show can be ignored on Windows. Retry once after the native event loop runs.
  if (!win.isVisible()) {
    await new Promise(resolve => setImmediate(resolve))
    if (quitting || win.isDestroyed() || previewTray !== tray) return failure('unavailable')
    if (!win.isVisible() && !win.isMinimized()) win.show()
  }
  if (!win.isVisible() || win.isMinimized()) {
    if (tray) win.setSkipTaskbar(true)
    return failure('unavailable')
  }
  win.focus()
  destroyPreviewTray()
  return { ok: true }
}

async function handleControl(command, peer) {
  await ready
  if (controlSocket !== peer || peer.destroyed || quitting) return failure('unavailable')
  if (!previewWindow || previewWindow.isDestroyed()) return failure('unavailable')
  const contents = previewWindow.webContents
  switch (command.type) {
    case 'configure':
      await contents.executeJavaScript('window.setVisionDestination(' + JSON.stringify(command.destination) + ')')
      return command.reveal ? showPreview() : { ok: true }
    case 'choose-target': {
      await contents.executeJavaScript('window.setVisionDestination(' + JSON.stringify(command.destination) + ')')
      const result = await showPreview()
      if (!result.ok) return result
      await contents.executeJavaScript('window.openTargetPicker()')
      return { ok: true }
    }
    case 'menu-snapshot':
      if (!command.key || command.key !== targetBinding?.key) return failure('confirmation-required')
      return contents.executeJavaScript('window.beginMenuLook(' + JSON.stringify(command.key) + ')')
    case 'menu-finished':
      return contents.executeJavaScript('window.finishMenuLook(' + JSON.stringify(command.snapshotId) + ')')
    case 'capture':
      return contents.executeJavaScript(
        'window.captureForPet(...' + JSON.stringify([command.key, command.destination, command.snapshotId]) + ')',
      )
    case 'defaults':
      contents.send('eyes:defaults', command.options)
      return { ok: true }
    case 'observe-control':
      if (command.action === 'stop') {
        observationAttempt = null
        cancelBinding()
      }
      return contents.executeJavaScript('window.controlObservation(' + JSON.stringify(command.action) + ')')
    case 'observe-sample':
      if (!command.focus || command.focus !== observation?.focus) return failure('paused')
      return contents.executeJavaScript(
        'window.captureForObservation(' + JSON.stringify(command.focus) + ','
          + JSON.stringify(command.policy ?? {}) + ')',
      )
    case 'observe-confirm': {
      const current = observation
      if (!command.focus || command.focus !== current?.focus) return failure('paused')
      const result = await validateBinding(current.binding.key, command.focus)
      return result.ok ? { ok: true } : result
    }
    case 'capture-confirm': {
      const result = await validateBinding(command.key)
      return result.ok ? { ok: true } : result
    }
    case 'observation-record':
      contents.send('eyes:observation-record', command.record)
      return { ok: true }
    case 'notify':
      contents.send('eyes:look-status', String(command.message ?? '').slice(0, 180))
      return command.reveal ? showPreview() : { ok: true }
    default:
      return failure('unavailable')
  }
}

let connected
if (address && token) {
  const channel = createConnection(address)
  controlSocket = channel
  connected = new Promise((resolve) => {
    channel.once('connect', () => {
      channel.write(JSON.stringify({ token }) + '\n')
      resolve()
    })
    channel.once('close', resolve)
  })
  channel.on('error', () => app.quit())
  channel.on('close', () => app.quit())
  const control = createInterface({ input: channel, crlfDelay: Infinity })
  control.on('error', () => app.quit())
  control.on('line', (line) => {
    let command
    try {
      command = JSON.parse(line)
    } catch {
      return
    }
    if (typeof command?.replyTo === 'string') {
      pendingRequests.get(command.replyTo)?.(command.result ?? failure('unavailable'))
      return
    }
    if (typeof command?.id !== 'string') return
    const reply = (result) => {
      if (!channel.destroyed) channel.write(JSON.stringify({ id: command.id, result }) + '\n')
    }
    handleControl(command, channel).then(reply, () => reply(failure('unavailable')))
  })
  app.once('before-quit', () => {
    quitting = true
    globalShortcut.unregisterAll()
    for (const finish of pendingRequests.values()) finish(failure('unavailable'))
    observation?.monitor?.close()
    captureAbort.abort()
    channel.destroy()
    destroyPreviewTray()
    observationAttempt = null
    cancelBinding()
    stopObservation(observation)
    targetBinding?.watcher.kill()
  })
}
