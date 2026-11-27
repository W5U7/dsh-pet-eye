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
}

let busy = false
let listing = false
let revision = 0
let destination = null
let selection = null
let watching = null

const observeHint = '切到其他窗口时暂停，回到所选窗口后继续。'

function stopWatching(message = observeHint) {
  const current = watching
  if (!current) return
  watching = null
  discardComparisonFrames(current.session)
  observeStatus.textContent = message
  updateControls()
  void window.windowPreview.stopObservation(current.session).catch(() => {})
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

function exportFrame({ frameId, jpeg, beforeJpeg }, comparisonSession = null) {
  pendingFrames.set(frameId, { jpeg, comparisonSession })
  // The host can have one automatic frame and one manual frame in flight.
  if (pendingFrames.size > 2) pendingFrames.delete(pendingFrames.keys().next().value)
  return { ok: true, frameId, jpeg, beforeJpeg, destination }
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
  observeButton.disabled = !watching && (busy || !selection?.owner || !destination)
  observeButton.textContent = watching ? '停止观察' : '观察这个窗口'
  observeButton.setAttribute('aria-pressed', String(Boolean(watching)))
}

function describeSelection() {
  status.textContent = target.value ? '点击「预览」抓取一帧。' : '请选择要预览的窗口。'
}

function canRefreshAutomatically() {
  const pickerOpen = supportsOpenPicker ? target.matches(':open') : document.activeElement === target
  return document.hasFocus() && !pickerOpen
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

    const totals = new Map()
    for (const { title } of result.windows) totals.set(title, (totals.get(title) ?? 0) + 1)
    const seen = new Map()
    const options = [new Option('请选择窗口', '')]
    for (const { title, id } of result.windows) {
      const ordinal = (seen.get(title) ?? 0) + 1
      seen.set(title, ordinal)
      const label = totals.get(title) > 1 ? title + '（窗口 ' + ordinal + '）' : title
      options.push(new Option(label, id))
    }

    const removed = current && !options.some((option) => option.value === current.id)
    if (removed) {
      revision++
      stopWatching(messages.closed)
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
  const { id, owner } = selection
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
    const result = await window.windowPreview.capture(id, owner, focus, forPet || watch ? 1600 : 1280)
    if (!isCurrent()) return { ok: false, reason: 'paused' }
    if (result.ok) {
      bitmap = await createImageBitmap(new Blob([result.png], { type: 'image/png' }))
      if (!isCurrent()) return { ok: false, reason: 'paused' }
      frame.width = bitmap.width
      frame.height = bitmap.height
      frame.getContext('2d').drawImage(bitmap, 0, 0)

      if (watch) {
        const sample = watch.changed(frame, policy)
        if (!sample) return { ok: true }
        return exportFrame(sample, sample.beforeJpeg ? watch.session : null)
      }

      canvas.hidden = false
      frameSize.textContent = canvas.width + ' × ' + canvas.height
      status.textContent = '已取得一帧。'
      return forPet
        ? exportFrame({ frameId: crypto.randomUUID(), jpeg: encodeFrameJpeg(frame) })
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
    stopWatching(messages.closed)
    clearSelection()
    updateControls()
  } else if (watch && reason === 'capture-unavailable') {
    stopWatching('无边框采集失败，已停止本次观察。可重新预览或选择其他窗口。')
  }
  return { ok: false, reason }
}

target.addEventListener('change', () => {
  revision++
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
  current.checked = window.windowPreview.authorize(id).then((result) => {
    if (result.ok) current.owner = result.owner
    if (selection === current) updateControls()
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

observeButton.addEventListener('click', async () => {
  if (watching) {
    stopWatching('已停止观察。')
    return
  }
  if (!selection?.owner || !destination) return
  const current = { session: crypto.randomUUID(), focus: null, changed: createFrameTracker() }
  watching = current
  observeStatus.textContent = '回到所选窗口后开始观察。'
  updateControls()
  try {
    const result = await window.windowPreview.observe(current.session, selection.id, selection.owner)
    if (watching === current && !result.ok) stopWatching(messages[result.reason] || messages.unavailable)
  } catch {
    if (watching === current) stopWatching('暂时无法启动连续观察。')
  }
})

window.windowPreview.onObservation((event) => {
  if (event.session !== watching?.session) return
  watching.focus = event.focus
  if (event.state === 'stopped') {
    watching = null
    discardComparisonFrames(event.session)
    if (event.reason === 'closed') {
      clearSelection()
      clearFrame()
      status.textContent = messages.closed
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
  clearSelection()
  clearFrame()
  describeSelection()
  destination = next
  destinationLabel.textContent = next
    ? '图片接收方：' + next.endpoint + ' · ' + next.model
    : '请先在 DSH「桌宠观察」里配置视觉模型。'
  updateControls()
}

window.captureForPet = async (next) => {
  window.setVisionDestination(next)
  const current = selection
  const selectionRequired = { ok: false, reason: 'selection-required' }
  if (!destination || !current || current.id !== target.value) return selectionRequired
  const result = await current.checked
  if (selection !== current) return selectionRequired
  if (!result.ok) return result
  lookStatus.textContent = '正在采集所选窗口…'
  return captureFrame({ forPet: true })
}

window.windowPreview.onCloseRequest(() => {
  if (closePreviewDialog.open) return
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
