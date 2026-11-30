const target = document.querySelector('#target')
const refresh = document.querySelector('#refresh')
const preview = document.querySelector('#preview')
const status = document.querySelector('#status')
const canvas = document.querySelector('#frame')
const frameSize = document.querySelector('#frame-size')
const destinationLabel = document.querySelector('#destination')
const lookStatus = document.querySelector('#look-status')
const observeButton = document.querySelector('#observe')
const observeStatus = document.querySelector('#observe-status')
const closePreviewDialog = document.querySelector('#close-preview-dialog')
const targetDialog = document.querySelector('#target-dialog')
const targetForm = document.querySelector('#target-form')
const targetChoice = document.querySelector('#target-choice')
const targetChoiceStatus = document.querySelector('#target-choice-status')
const targetConfirm = document.querySelector('#target-confirm')
const targetRefresh = document.querySelector('#target-refresh')
const targetCancel = document.querySelector('#target-cancel')
const previewView = document.querySelector('#show-preview')
const recentView = document.querySelector('#show-recent')
const previewViewport = document.querySelector('#preview-viewport')
const recentViewport = document.querySelector('#recent-viewport')
const recentFrame = document.querySelector('#recent-frame')
const recentFrameTime = document.querySelector('#recent-frame-time')
const recentReplyState = document.querySelector('#recent-reply-state')
const recentReplyTime = document.querySelector('#recent-reply-time')
const recentReplyText = document.querySelector('#recent-reply-text')

const clockFormat = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
})
const replyStates = {
  reply: '已发给桌宠',
  'not-delivered': '气泡未送达',
  error: '请求失败',
  cancelled: '已中止',
}
const pendingFrames = new Map()
const windowListIntervalMs = 2500
const supportsOpenPicker = CSS.supports('selector(select:open)')
let latestFrameId = null
let latestComparisonSession = null

const messages = {
  closed: '窗口已关闭或被替换，请刷新后重新选择。',
  minimized: '窗口已最小化，请恢复后再预览。',
  'capture-unavailable': '未能无边框采集这个窗口，请重试或选择其他窗口。',
  unavailable: '未能取得窗口画面，请重试。',
  'confirmation-required': '需要重新确认。请选择要观察的窗口。',
}

let busy = false
let listing = false
let revision = 0
let destination = null
let selection = null
let watching = null
let restoreVersion = 0
let restorePending = false
let targetPickerVersion = 0
let targetPickerBusy = false
let pendingObservationPreference
let stoppingByUser = null

const observeHint = '切到其他窗口时暂停，回到所选窗口后继续。'

function stopWatching(message = observeHint, reason) {
  const current = watching
  if (!current) return
  watching = null
  discardComparisonFrames(current.session)
  observeStatus.textContent = message
  updateControls()
  return window.windowPreview.stopObservation(current.session, reason).catch(() => ({ ok: false, reason: 'unavailable' }))
}

function cancelRestore() {
  restoreVersion++
  restorePending = false
  if (!watching) observeStatus.textContent = observeHint
  updateControls()
}

function saveObservationPreference(preference) {
  pendingObservationPreference = window.windowPreview.saveObservationPreference(preference).catch(() => {})
  return pendingObservationPreference
}

function displayTime(element, timestamp) {
  const date = new Date(timestamp)
  element.dateTime = date.toISOString()
  element.title = date.toLocaleString('zh-CN')
  element.textContent = clockFormat.format(date)
  element.hidden = false
}

function showFrameView(recent) {
  previewView.setAttribute('aria-pressed', String(!recent))
  recentView.setAttribute('aria-pressed', String(recent))
  previewViewport.hidden = recent
  recentViewport.hidden = !recent
  frameSize.hidden = recent
  recentFrameTime.hidden = !recent || !latestFrameId
}

function clearRecent() {
  pendingFrames.clear()
  resetRecentDisplay()
}

function discardComparisonFrames(session) {
  for (const [frameId, frame] of pendingFrames) {
    if (frame.comparisonSession === session) pendingFrames.delete(frameId)
  }
  if (latestComparisonSession === session) resetRecentDisplay()
}

function resetRecentDisplay() {
  latestFrameId = null
  latestComparisonSession = null
  recentFrame.removeAttribute('src')
  recentFrame.hidden = true
  for (const time of [recentFrameTime, recentReplyTime]) {
    time.hidden = true
    time.removeAttribute('datetime')
    time.removeAttribute('title')
    time.textContent = ''
  }
  recentReplyState.hidden = true
  recentReplyState.textContent = ''
  recentReplyText.textContent = '暂无回复。'
}

function exportFrame(sample, comparisonSession = null) {
  pendingFrames.set(sample.frameId, { jpeg: sample.jpeg, comparisonSession })
  // The host can have one automatic frame and one manual frame in flight.
  if (pendingFrames.size > 2) pendingFrames.delete(pendingFrames.keys().next().value)
  return { ok: true, ...sample, destination }
}

function clearSelection() {
  stopWatching()
  clearRecent()
  selection = null
  target.value = ''
  lookStatus.textContent = ''
}

function clearFrame() {
  canvas.hidden = true
  canvas.width = 0
  canvas.height = 0
  frameSize.textContent = ''
}

function updateControls() {
  refresh.disabled = busy || listing
  preview.disabled = busy || !selection?.owner
  const observing = Boolean(watching) || restorePending
  observeButton.disabled = Boolean(stoppingByUser) || (!observing && (busy || !selection?.owner || !destination))
  observeButton.textContent = observing ? '停止观察' : '观察这个窗口'
  observeButton.setAttribute('aria-pressed', String(observing))
}

function describeSelection() {
  status.textContent = target.value ? '点击「预览」抓取一帧。' : '请选择要预览的窗口。'
}

function canRefreshAutomatically() {
  const pickerOpen = supportsOpenPicker ? target.matches(':open') : document.activeElement === target
  return document.hasFocus() && !pickerOpen && !targetDialog.open
}

function windowOptions(windows) {
  const totals = new Map()
  for (const { title } of windows) totals.set(title, (totals.get(title) ?? 0) + 1)
  const seen = new Map()
  const options = [new Option('请选择窗口', '')]
  for (const { title, id } of windows) {
    const ordinal = (seen.get(title) ?? 0) + 1
    seen.set(title, ordinal)
    const label = totals.get(title) > 1 ? title + '（窗口 ' + ordinal + '）' : title
    options.push(new Option(label, id))
  }
  return options
}

async function loadWindows(automatic = false) {
  if (listing || busy || (automatic && !canRefreshAutomatically())) return
  const current = selection
  listing = true
  updateControls()
  try {
    const result = await window.windowPreview.list(current?.id, current?.owner)
    if (selection !== current || (automatic && !canRefreshAutomatically())) return
    if (!result.ok) throw new Error('Window list unavailable')

    const options = windowOptions(result.windows)

    const removed = current && !options.some((option) => option.value === current.id)
    if (removed) {
      revision++
      stopWatching(messages.closed, 'closed')
      clearSelection()
      clearFrame()
    }
    if (options.length !== target.options.length || options.some((option, index) =>
      option.value !== target.options[index].value || option.text !== target.options[index].text)) {
      target.replaceChildren(...options)
      target.value = selection?.id ?? ''
    }
    target.disabled = options.length === 1
    if (!selection && (removed || !automatic || status.textContent !== messages.closed)) {
      status.textContent = removed ? messages.closed
        : options.length > 1 ? '请选择要预览的窗口。' : '没有可选的窗口。'
    }
  } catch {
    if (!selection && !automatic) status.textContent = '无法读取窗口列表，请刷新重试。'
  } finally {
    listing = false
    updateControls()
  }
}

async function captureFrame({ forPet = false, focus, watch, policy } = {}) {
  if (busy || !selection?.owner) return { ok: false, reason: 'unavailable' }
  const { id, owner, target: bound } = selection
  const turn = ++revision
  const frame = watch ? document.createElement('canvas') : canvas
  const isCurrent = () => turn === revision && (!watch || (watching === watch && watch.focus === focus))
  busy = true
  updateControls()
  if (!watch) {
    clearFrame()
    status.textContent = '正在读取选中窗口…'
  }

  let bitmap
  let reason = 'capture-unavailable'
  try {
    const result = await window.windowPreview.capture(id, owner, bound?.key, focus, forPet || watch ? 1600 : 1280)
    if (!isCurrent()) return { ok: false, reason: 'paused' }
    if (result.ok) {
      if (result.key !== bound?.key) return { ok: false, reason: 'confirmation-required' }
      const { scope } = result
      if (watch && (scope?.session !== watch.session || scope.focus !== focus)) {
        return { ok: false, reason: 'paused' }
      }
      bitmap = await createImageBitmap(new Blob([result.png], { type: 'image/png' }))
      if (!isCurrent()) return { ok: false, reason: 'paused' }
      frame.width = bitmap.width
      frame.height = bitmap.height
      frame.getContext('2d').drawImage(bitmap, 0, 0)

      if (watch) {
        const sample = watch.changed(frame, scope, policy)
        if (!sample) return { ok: true }
        return exportFrame(sample, sample.beforeJpeg ? watch.session : null)
      }

      canvas.hidden = false
      frameSize.textContent = canvas.width + ' × ' + canvas.height
      status.textContent = '已取得一帧。'
      return forPet
        ? exportFrame({ frameId: crypto.randomUUID(), jpeg: encodeFrameJpeg(frame), key: result.key })
        : { ok: true }
    }
    reason = result.reason
  } catch {
    reason = 'capture-unavailable'
  } finally {
    bitmap?.close()
    if (watch) frame.width = frame.height = 0
    busy = false
    updateControls()
  }

  if (!isCurrent()) return { ok: false, reason: 'paused' }
  if (!watch) {
    clearFrame()
    status.textContent = messages[reason] || messages.unavailable
  }
  if (reason === 'closed') {
    stopWatching(messages.closed, 'closed')
    clearSelection()
    updateControls()
  } else if (watch && reason === 'capture-unavailable') {
    stopWatching('无边框采集失败，已停止本次观察。可重新预览或选择其他窗口。')
  }
  return { ok: false, reason }
}

target.addEventListener('change', () => {
  revision++
  cancelRestore()
  void window.windowPreview.cancelBinding().catch(() => {})
  saveObservationPreference({ target: null, observing: false })
  stopWatching()
  clearRecent()
  const id = target.value
  selection = id ? { id, owner: null } : null
  lookStatus.textContent = ''
  clearFrame()
  updateControls()
  describeSelection()
  if (!selection) return

  const current = selection
  void window.windowPreview.authorize(id).then(async (authorized) => {
    if (!authorized.ok || selection !== current) return authorized
    const result = await window.windowPreview.bind(id, authorized.owner)
    if (selection === current) {
      if (result.ok) {
        current.owner = result.owner
        current.target = result.target
        saveObservationPreference({ target: result.target ?? null })
      }
      updateControls()
    }
    return result
  }).catch(() => ({ ok: false, reason: 'unavailable' }))
})
refresh.addEventListener('click', () => { void loadWindows() })
preview.addEventListener('click', () => {
  showFrameView(false)
  void captureFrame()
})
previewView.addEventListener('click', () => showFrameView(false))
recentView.addEventListener('click', () => showFrameView(true))

async function startWatching(restoring = false, pickerVersion) {
  if (stoppingByUser || (pickerVersion !== undefined && !isCurrentTargetPicker(pickerVersion))) {
    return { ok: false, reason: 'paused' }
  }
  if (watching) return { ok: true }
  if (!selection?.owner) return { ok: false, reason: 'selection-required' }
  if (!destination) return { ok: false, reason: 'vision-required' }

  if (!restoring) cancelRestore()
  const current = { session: crypto.randomUUID(), focus: null, changed: createFrameTracker() }
  restorePending = false
  watching = current
  observeStatus.textContent = '回到所选窗口后开始观察。'
  updateControls()
  const result = await window.windowPreview.observe(current.session, selection.id, selection.owner, selection.target?.key)
    .catch(() => ({ ok: false, reason: 'unavailable' }))
  if (watching !== current || (pickerVersion !== undefined && !isCurrentTargetPicker(pickerVersion))) {
    if (watching === current) void stopWatching()
    else if (result.ok) void window.windowPreview.stopObservation(current.session).catch(() => {})
    return result.ok ? { ok: false, reason: 'paused' } : result
  }
  if (!result.ok) {
    void stopWatching(messages[result.reason] || messages.unavailable)
  } else if (!restoring) {
    void saveObservationPreference({ observing: true, session: current.session })
  }
  return result
}

async function stopByUser(saveStop = false) {
  const request = {}
  stoppingByUser = request
  targetPickerVersion++
  targetPickerBusy = false
  if (targetDialog.open) targetDialog.close()
  cancelRestore()
  const cancellingBinding = window.windowPreview.cancelBinding().catch(() => {})
  const stopping = stopWatching('已停止观察。')
  observeStatus.textContent = '已停止观察。'
  try {
    // Flush earlier preference messages before acknowledging a desktop Stop.
    const [result] = await Promise.all([
      stopping,
      saveStop ? saveObservationPreference({ observing: false }) : pendingObservationPreference,
      cancellingBinding,
    ])
    return result
  } finally {
    if (stoppingByUser === request) {
      stoppingByUser = null
      updateControls()
    }
  }
}

observeButton.addEventListener('click', () => {
  if (watching || restorePending) {
    void stopByUser(true)
  } else {
    void startWatching()
  }
})

window.controlObservation = async (action) => {
  if (action === 'start') {
    const result = await startWatching()
    if (!result.ok) return result
  } else if (action === 'stop') {
    const result = await stopByUser()
    if (result && !result.ok) return result
  } else if (action !== 'status') {
    return { ok: false, reason: 'unavailable' }
  }

  const current = selection
  if (!watching && current?.owner && action === 'status') {
    const result = await window.windowPreview.authorize(current.id).catch(() => null)
    if (selection === current && !watching && (result?.reason === 'closed' || (result?.ok && result.owner !== current.owner))) {
      revision++
      clearSelection()
      clearFrame()
      status.textContent = messages.closed
      updateControls()
      return { ok: false, reason: 'closed' }
    }
  }
  return observationStatus()
}

function observationStatus() {
  const title = selection?.owner ? target.selectedOptions[0]?.text.replace(/\s+/g, ' ').trim().slice(0, 80) : null
  const state = watching ? (watching.focus ? 'active' : 'paused') : selection?.owner ? 'idle' : 'unselected'
  return { ok: true, state, title }
}

window.restoreObservation = async (remembered, next, wait) => {
  if (watching) return selection?.target?.key === remembered?.key
    ? observationStatus() : { ok: false, reason: 'confirmation-required' }
  window.setVisionDestination(next)
  const version = restoreVersion
  const current = selection
  const result = await window.windowPreview.matchTarget(remembered)
    .catch(() => ({ ok: false, reason: 'unavailable' }))
  if (version !== restoreVersion || selection !== current || watching) return { ok: false, reason: 'paused' }
  if (!result.ok) {
    if (wait) {
      restorePending = result.reason === 'unavailable'
      observeStatus.textContent = messages[result.reason] || '等待目标窗口…'
      updateControls()
    }
    return result
  }

  selectAuthorizedWindow(result)
  const started = await startWatching(true)
  return started.ok ? observationStatus() : started
}

function selectAuthorizedWindow(result) {
  revision++
  clearRecent()
  clearFrame()
  lookStatus.textContent = ''
  if (!Array.from(target.options).some((option) => option.value === result.id)) {
    target.replaceChildren(...target.options, new Option(result.title, result.id))
  }
  target.disabled = false
  target.value = result.id
  selection = { id: result.id, owner: result.owner, target: result.target }
  describeSelection()
  updateControls()
}

window.windowPreview.onObservation((event) => {
  if (event.session !== watching?.session) return
  watching.focus = event.focus
  if (event.state === 'stopped') {
    watching = null
    discardComparisonFrames(event.session)
    if (event.reason === 'closed' || event.reason === 'confirmation-required') {
      clearSelection()
      clearFrame()
      status.textContent = messages[event.reason]
    }
    observeStatus.textContent = messages[event.reason] || '已停止观察。'
    updateControls()
    return
  }
  observeStatus.textContent = event.state === 'active'
    ? '正在观察。只有画面明显变化时才会请求视觉模型。'
    : '观察已暂停，回到所选窗口后继续。'
})

window.captureForObservation = (focus, policy) => {
  if (!focus || focus !== watching?.focus) return { ok: false, reason: 'paused' }
  return captureFrame({ focus, watch: watching, policy })
}

window.setVisionDestination = (next) => {
  if (destination?.endpoint === next?.endpoint && destination?.model === next?.model) return
  revision++
  cancelRestore()
  if (destination && watching) {
    saveObservationPreference({ observing: false })
    stopWatching()
  }
  clearRecent()
  clearFrame()
  describeSelection()
  destination = next
  destinationLabel.textContent = next
    ? '图片接收方：' + next.endpoint + ' · ' + next.model
    : '请先在 DSH「桌宠观察」里配置视觉模型。'
  updateControls()
}

window.captureForPet = async (remembered, next) => {
  window.setVisionDestination(next)
  if (!destination) return { ok: false, reason: 'vision-required' }
  if (!remembered?.key) return { ok: false, reason: 'selection-required' }
  const version = revision
  const result = await window.windowPreview.matchTarget(remembered)
  if (!result.ok) return result
  if (revision !== version || selection?.target?.key !== result.target.key) {
    return { ok: false, reason: 'confirmation-required' }
  }
  lookStatus.textContent = '正在采集所选窗口…'
  return captureFrame({ forPet: true })
}

window.disconnectController = () => {
  revision++
  targetPickerVersion++
  targetPickerBusy = false
  if (targetDialog.open) targetDialog.close()
  cancelRestore()
  if (selection && !selection.target) clearSelection()
  if (watching) {
    discardComparisonFrames(watching.session)
    watching = null
  }
  clearRecent()
  clearFrame()
  destination = null
  destinationLabel.textContent = '等待 DSH 连接。'
  observeStatus.textContent = observeHint
  updateControls()
}

window.windowPreview.onTargetLost((key) => {
  if (selection?.target?.key !== key) return
  revision++
  clearSelection()
  clearFrame()
  status.textContent = observeStatus.textContent = messages['confirmation-required']
  updateControls()
})

function isCurrentTargetPicker(version) {
  return version === targetPickerVersion && targetDialog.open
}

function updateTargetPicker() {
  targetChoice.disabled = targetPickerBusy || targetChoice.options.length < 2
  targetConfirm.disabled = targetPickerBusy || !targetChoice.value || !destination
  targetRefresh.disabled = targetPickerBusy
}

async function loadTargetPicker() {
  const version = targetPickerVersion
  targetPickerBusy = true
  targetChoiceStatus.textContent = '正在读取窗口…'
  targetChoice.replaceChildren(new Option('请选择窗口', ''))
  updateTargetPicker()
  const result = await window.windowPreview.list(selection?.id, selection?.owner).catch(() => null)
  if (!isCurrentTargetPicker(version)) return

  targetPickerBusy = false
  if (!result?.ok) {
    targetChoiceStatus.textContent = '无法读取窗口列表，请刷新重试。'
  } else {
    targetChoice.replaceChildren(...windowOptions(result.windows))
    targetChoiceStatus.textContent = !result.windows.length ? '没有可选窗口。'
      : !destination ? '请先在 DSH 设置视觉模型。' : ''
  }
  updateTargetPicker()
  if (!targetChoice.disabled) targetChoice.focus()
}

window.openTargetPicker = () => {
  if (targetDialog.open || closePreviewDialog.open) return
  targetPickerVersion++
  targetDialog.showModal()
  void loadTargetPicker()
}

targetChoice.addEventListener('change', updateTargetPicker)
targetRefresh.addEventListener('click', () => { void loadTargetPicker() })
targetCancel.addEventListener('click', () => targetDialog.close())
targetDialog.addEventListener('close', () => {
  if (targetDialog.open) return
  targetPickerVersion++
  targetPickerBusy = false
})
targetForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (targetConfirm.disabled || !targetDialog.open) return
  const version = ++targetPickerVersion
  const id = targetChoice.value
  const title = targetChoice.selectedOptions[0].text
  targetPickerBusy = true
  updateTargetPicker()
  const authorized = await window.windowPreview.authorize(id).catch(() => null)
  if (!isCurrentTargetPicker(version)) return
  const result = authorized?.ok && destination
    ? await window.windowPreview.bind(id, authorized.owner).catch(() => null) : authorized
  if (!isCurrentTargetPicker(version)) return

  if (!result?.ok || !destination) {
    targetPickerBusy = false
    targetChoiceStatus.textContent = !destination ? '请先在 DSH 设置视觉模型。'
      : messages[result?.reason] || '无法选择这个窗口，请刷新后重试。'
    updateTargetPicker()
    return
  }

  cancelRestore()
  saveObservationPreference({ target: result.target ?? null, observing: false })
  const stopped = stopWatching()
  selectAuthorizedWindow({ ...result, id, title })
  await stopped
  if (!isCurrentTargetPicker(version)) return
  const started = await startWatching(false, version)
  if (!isCurrentTargetPicker(version)) return
  if (started.ok) {
    targetDialog.close()
  } else {
    targetPickerBusy = false
    targetChoiceStatus.textContent = messages[started.reason] || '暂时无法开始观察。'
    updateTargetPicker()
  }
})

window.windowPreview.onCloseRequest(() => {
  if (closePreviewDialog.open) return
  if (targetDialog.open) targetDialog.close()
  closePreviewDialog.returnValue = 'cancel'
  closePreviewDialog.showModal()
})

closePreviewDialog.addEventListener('close', () => {
  void window.windowPreview.chooseCloseAction(closePreviewDialog.returnValue).catch(() => {})
})

window.windowPreview.onLookStatus((message) => { lookStatus.textContent = message })
window.windowPreview.onObservationRecord((record) => {
  if (!selection || !record?.frameId || !Number.isFinite(record.at)) return
  if (record.state === 'sent') {
    const frame = pendingFrames.get(record.frameId)
    if (!frame) return
    pendingFrames.delete(record.frameId)
    latestFrameId = record.frameId
    latestComparisonSession = frame.comparisonSession
    recentFrame.src = frame.jpeg
    recentFrame.hidden = false
    displayTime(recentFrameTime, record.at)
    recentFrameTime.hidden = recentViewport.hidden
    if (recentReplyTime.hidden) recentReplyText.textContent = '等待模型回复…'
    return
  }
  if (record.frameId !== latestFrameId || !Object.hasOwn(replyStates, record.state)) return
  const mode = record.mode === 'continuous' ? '连续观察' : '看一下'
  recentReplyState.textContent = mode + ' · ' + replyStates[record.state]
  recentReplyState.hidden = false
  const defaultReply = record.state === 'cancelled' ? '本次请求已中止。' : '模型未返回可用内容。'
  recentReplyText.textContent = record.text || defaultReply
  displayTime(recentReplyTime, record.at)
})
const refreshAutomatically = () => { void loadWindows(true) }
window.addEventListener('focus', refreshAutomatically)
setInterval(refreshAutomatically, windowListIntervalMs)
void loadWindows()
