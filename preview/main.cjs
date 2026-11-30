const { execFile, spawn } = require('node:child_process')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { createInterface } = require('node:readline')
const { createConnection } = require('node:net')
const { promisify } = require('node:util')
const { matchWorkspace, workspaceInTitle, workspaceProduct } = require('./workspace-target.cjs')
const { app, BrowserWindow, Menu, Tray, desktopCapturer, ipcMain, nativeTheme, session } = require('electron')

const execFileAsync = promisify(execFile)
const stateExecutable = join(__dirname, '..', 'native', 'bin', 'window-state.exe')
const captureExecutable = join(__dirname, '..', 'native', 'bin', 'window-capture.exe')
const previewIcon = join(__dirname, 'assets', 'whale-glasses.ico')
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const sourceIdPattern = /^window:(-?\d+):\d+$/
const { DSH_PET_EYES_PIPE: address, DSH_PET_EYES_CHANNEL: token } = process.env

let previewWindow
let previewTray = null
let listed = new Map()
let observation = null
let controlSocket = null
let quitting = false
let closePromptOpen = false

async function windowSources() {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 0, height: 0 },
    fetchWindowIcons: false,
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
    return state === 'ready' ? { state, owner: pid + ':' + thread, foreground: focus === 'foreground' } : { state }
  } catch {
    return { state: 'unavailable' }
  }
}

async function windowIdentity(id) {
  const match = sourceIdPattern.exec(id)
  if (!match) return null
  try {
    const { stdout } = await execFileAsync(stateExecutable, ['--identify', match[1]], {
      timeout: 1500,
      windowsHide: true,
    })
    const [owner, path, windowClass, title] = stdout.trim().split('\t')
    if (!/^\d+:\d+$/.test(owner) || !path || !windowClass || !title) return null
    return {
      owner,
      path: Buffer.from(path, 'base64').toString('utf8'),
      windowClass: Buffer.from(windowClass, 'base64').toString('utf8'),
      title: Buffer.from(title, 'base64').toString('utf8'),
    }
  } catch {
    return null
  }
}

async function matchRememberedWindow(target) {
  const product = workspaceProduct(target.path)
  const { stdout } = await execFileAsync(stateExecutable, [
    '--matches', target.title, target.path, target.windowClass, product ? 'workspace' : 'app',
  ], { timeout: 1500, windowsHide: true })
  const matches = stdout.trim().split(/\r?\n/).filter(Boolean)

  let handle
  let owner
  if (product) {
    const match = matchWorkspace(target.title, product, matches)
    if (match.reason) return failure(match.reason)
    handle = match.handle
    owner = match.owner
  } else {
    if (matches.includes('unknown') || matches.length > 1) return failure('ambiguous')
    if (!matches.length) return failure('waiting')
    const [windowHandle, windowOwner] = matches[0].split('\t')
    handle = windowHandle
    owner = windowOwner
  }

  const sources = await windowSources()
  const match = sources.find((source) => sourceIdPattern.exec(source.id)?.[1] === handle)
  if (!match || !owner) return failure('waiting')

  const status = await windowState(match.id)
  if (status.state !== 'ready' || status.owner !== owner) return failure('waiting')
  listed.set(match.id, match.name)
  return { ok: true, id: match.id, owner, title: match.name, target }
}

function workspaceFor(target) {
  const product = target && workspaceProduct(target.path)
  const name = product && workspaceInTitle(target.title, product).workspace
  return name ? { name, product, path: target.path, windowClass: target.windowClass } : null
}

function matchesWorkspace(identity, owner, workspace) {
  return identity?.owner === owner
    && identity.windowClass === workspace.windowClass
    && identity.path.toLowerCase() === workspace.path.toLowerCase()
    && workspaceInTitle(identity.title, workspace.product).workspace === workspace.name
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

function publishObservation(current, state, reason) {
  const message = { event: 'observation', session: current.session, focus: current.focus, state, reason }
  if (previewWindow && !previewWindow.isDestroyed()) {
    previewWindow.webContents.send('eyes:observation-change', message)
  }
  if (controlSocket && !controlSocket.destroyed) {
    controlSocket.write(JSON.stringify(message) + '\n')
  }
}

function publishPreference(preference, flushed) {
  if (!controlSocket || controlSocket.destroyed) {
    flushed?.()
    return
  }
  controlSocket.write(JSON.stringify({ event: 'observation-preference', ...preference }) + '\n', flushed)
}

function quitPreview() {
  publishPreference({ observing: false }, () => app.quit())
}

function stopObservation(current, reason) {
  if (!current || observation !== current) return
  observation = null
  current.focus = null
  current.watcher?.kill()
  publishObservation(current, 'stopped', reason)
}

function hasFocusToken(focus, id, owner) {
  return !!focus && observation?.focus === focus && observation.id === id && observation.owner === owner
}

async function checkObservationWorkspace(current, focus) {
  const identity = await windowIdentity(current.id)
  const status = identity ? null : await windowState(current.id)
  if (!hasFocusToken(focus, current.id, current.owner) || status?.state === 'minimized') return 'paused'
  if (matchesWorkspace(identity, current.owner, current.workspace)) return null

  const closed = status?.state === 'closed' || (identity && identity.owner !== current.owner)
  const reason = closed ? 'closed' : 'confirmation-required'
  stopObservation(current, reason)
  return reason
}

async function startObservation(sessionId, id, owner, target) {
  const match = sourceIdPattern.exec(id)
  if (!match || !listed.has(id) || !owner || typeof sessionId !== 'string') return failure('closed')
  stopObservation(observation)
  const workspace = workspaceFor(target)
  const current = {
    session: sessionId, id, owner, focus: null, workspace,
    comparisonIdentityKnown: Boolean(target?.path && (!workspaceProduct(target.path) || workspace)),
  }
  observation = current
  const status = await windowState(id)
  if (observation !== current) return failure('paused')
  const reason = status.state !== 'ready' ? status.state : status.owner !== owner ? 'closed' : null
  if (reason) {
    stopObservation(current, reason)
    return failure(reason)
  }

  if (current.workspace) {
    const identity = await windowIdentity(id)
    if (observation !== current) return failure('paused')
    if (!matchesWorkspace(identity, owner, current.workspace)) {
      stopObservation(current, 'confirmation-required')
      return failure('confirmation-required')
    }
  }

  const watcher = spawn(stateExecutable, ['--watch', match[1], owner], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  current.watcher = watcher
  watcher.stdin.on('error', () => {})
  const lines = createInterface({ input: watcher.stdout, crlfDelay: Infinity })
  let checkingWatcher = false
  async function watcherUnavailable() {
    if (observation !== current || checkingWatcher) return
    checkingWatcher = true
    if (current.focus) {
      current.focus = null
      publishObservation(current, 'paused')
    }
    const latest = await windowState(id)
    const closed = latest.state === 'closed' || (latest.owner && latest.owner !== owner)
    stopObservation(current, closed ? 'closed' : 'unavailable')
  }

  publishObservation(current, 'paused')
  lines.on('line', (state) => {
    if (observation !== current || checkingWatcher) return
    if (state === 'unavailable') {
      void watcherUnavailable()
      return
    }
    if (state !== 'foreground' && state !== 'background') {
      stopObservation(current, state)
      return
    }
    const foreground = state === 'foreground'
    if (Boolean(current.focus) === foreground) return
    current.focus = foreground ? randomUUID() : null
    publishObservation(current, foreground ? 'active' : 'paused')
  })
  watcher.on('error', watcherUnavailable)
  watcher.on('close', () => {
    lines.close()
    void watcherUnavailable()
  })
  return { ok: true }
}

function titleBarOptions() {
  return {
    height: 40,
    color: nativeTheme.shouldUseDarkColors ? '#131c29' : '#f7f9fd',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#dbe5f5' : '#36455c',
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
      previewTray.setToolTip('桌宠观察')
      previewTray.on('click', showPreview)
      previewTray.setContextMenu(Menu.buildFromTemplate([
        { label: '打开窗口预览', click: showPreview },
        { type: 'separator' },
        { label: '关闭并停止观察', click: quitPreview },
      ]))
    } catch (error) {
      destroyPreviewTray()
      if (previewWindow.isMinimized()) previewWindow.restore()
      previewWindow.webContents.send('eyes:look-status', '无法创建托盘图标，预览窗口保持打开。')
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

  registerIpc('eyes:list', async (selectedId, selectedOwner) => {
    try {
      const sources = await windowSources()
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
      return { ok: true, windows: Array.from(windows, ([id, title]) => ({ id, title })) }
    } catch {
      return failure('unavailable')
    }
  })

  registerIpc('eyes:authorize', async (id, remember = false) => {
    const title = listed.get(id)?.trim()
    if (!title) return failure('closed')
    const status = await windowState(id)
    if (status.state !== 'ready') return failure(status.state)
    if (!remember) return { ok: true, owner: status.owner }

    const identity = await windowIdentity(id)
    const target = identity?.owner === status.owner ? {
      title: identity.title, path: identity.path, windowClass: identity.windowClass,
    } : null
    return { ok: true, owner: status.owner, target }
  })
  registerIpc('eyes:match-target', (target) =>
    matchRememberedWindow(target).catch(() => failure('unavailable')))
  registerIpc('eyes:observation-preference', (preference) => {
    publishPreference(preference)
    return { ok: true }
  })

  registerIpc('eyes:preview-close-choice', (choice) => {
    if (!closePromptOpen || !['cancel', 'minimize', 'close'].includes(choice)) return failure('unavailable')
    closePromptOpen = false
    if (choice === 'minimize') return minimizePreviewToTray()
    if (choice === 'close') quitPreview()
    return { ok: true }
  })

  registerIpc('eyes:observe', startObservation)
  registerIpc('eyes:stop-observation', (sessionId, reason) => {
    if (observation?.session === sessionId) stopObservation(observation, reason === 'closed' ? reason : undefined)
    return { ok: true }
  })

  registerIpc('eyes:capture', async (id, owner, focus, maxEdge, compareFrames) => {
    const match = sourceIdPattern.exec(id)
    if (!match || !listed.has(id) || !owner) return failure('closed')
    if (focus && !hasFocusToken(focus, id, owner)) return failure('paused')
    if (maxEdge !== 1280 && maxEdge !== 1600) return failure('capture-unavailable')

    const current = focus ? observation : null
    if (current && compareFrames && !current.comparisonIdentityKnown) {
      stopObservation(current, 'confirmation-required')
      return failure('confirmation-required')
    }
    if (current?.workspace) {
      const reason = await checkObservationWorkspace(current, focus)
      if (reason) return failure(reason)
    }

    try {
      const { stdout } = await execFileAsync(captureExecutable, [
        match[1], owner, String(maxEdge), focus ? 'foreground' : 'window',
      ], { encoding: 'buffer', timeout: 4000, maxBuffer: 10 * 1024 * 1024, windowsHide: true })
      if (!listed.has(id)) return failure('closed')
      if (focus && !hasFocusToken(focus, id, owner)) return failure('paused')
      if (stdout.length >= 24 && stdout.subarray(0, 8).equals(pngSignature)) {
        if (current?.workspace) {
          const reason = await checkObservationWorkspace(current, focus)
          if (reason) return failure(reason)
        }
        // Only the capture process and workspace checks can vouch for an observation frame.
        const scope = current ? { session: current.session, focus } : undefined
        return { ok: true, png: stdout, scope }
      }
      const reason = stdout.toString('utf8').trim()
      return failure(['closed', 'minimized', 'unavailable', 'paused'].includes(reason)
        ? reason : 'capture-unavailable')
    } catch {
      return failure(focus && !hasFocusToken(focus, id, owner) ? 'paused' : 'capture-unavailable')
    }
  })

  previewWindow = new BrowserWindow({
    title: '桌宠观察 · 窗口预览',
    icon: previewIcon,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarOptions(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#101722' : '#f3f6fb',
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

function showPreview() {
  if (quitting || !previewWindow || previewWindow.isDestroyed()) return
  if (previewTray) previewWindow.setSkipTaskbar(false)
  if (previewWindow.isMinimized()) previewWindow.restore()
  previewWindow.show()
  previewWindow.focus()
  destroyPreviewTray()
}

async function handleControl(command) {
  await ready
  if (!previewWindow || previewWindow.isDestroyed()) return failure('unavailable')
  const contents = previewWindow.webContents
  switch (command.type) {
    case 'configure':
      await contents.executeJavaScript('window.setVisionDestination(' + JSON.stringify(command.destination) + ')')
      if (command.reveal) showPreview()
      return { ok: true }
    case 'choose-target':
      await contents.executeJavaScript('window.setVisionDestination(' + JSON.stringify(command.destination) + ')')
      showPreview()
      await contents.executeJavaScript('window.openTargetPicker()')
      return { ok: true }
    case 'capture':
      return contents.executeJavaScript(
        'window.captureForPet(' + JSON.stringify(command.destination) + ')',
      )
    case 'observe-restore':
      return contents.executeJavaScript(
        'window.restoreObservation(' + JSON.stringify(command.target) + ',' + JSON.stringify(command.destination)
          + ',' + Boolean(command.wait) + ')',
      )
    case 'observe-control':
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
      if (current.workspace) {
        const reason = await checkObservationWorkspace(current, command.focus)
        if (reason) return failure(reason)
      }
      const status = await windowState(current.id)
      return status.foreground && status.owner === current.owner && hasFocusToken(command.focus, current.id, current.owner)
        ? { ok: true } : failure('paused')
    }
    case 'observation-record':
      contents.send('eyes:observation-record', command.record)
      return { ok: true }
    case 'notify':
      contents.send('eyes:look-status', String(command.message ?? '').slice(0, 180))
      if (command.reveal) showPreview()
      return { ok: true }
    default:
      return failure('unavailable')
  }
}

if (address && token) {
  const channel = createConnection(address)
  controlSocket = channel
  channel.once('connect', () => channel.write(JSON.stringify({ token }) + '\n'))
  channel.on('error', () => app.quit())
  channel.on('close', () => app.quit())
  const control = createInterface({ input: channel, crlfDelay: Infinity })
  control.on('line', (line) => {
    let command
    try {
      command = JSON.parse(line)
    } catch {
      return
    }
    if (typeof command?.id !== 'string') return
    const reply = (result) => {
      if (!channel.destroyed) channel.write(JSON.stringify({ id: command.id, result }) + '\n')
    }
    handleControl(command).then(reply, () => reply(failure('unavailable')))
  })
  app.once('before-quit', () => {
    quitting = true
    destroyPreviewTray()
    stopObservation(observation)
    channel.destroy()
  })
}
