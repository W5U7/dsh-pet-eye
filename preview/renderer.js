const api = window.windowPreview
const byId = (id) => document.getElementById(id)
const target = byId('target')
let windows = []
let listError = false
const notice = byId('look-status')
const statusLabel = byId('status')
const image = byId('frame')
const pendingFrames = new Map()
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const replyStates = { requesting: '等待模型回复', received: '已收到回复', reply: '已发给桌宠', 'not-delivered': '气泡未送达', error: '请求失败', cancelled: '已中止' }
const messages = {
  closed: '窗口已关闭，请重新选择。',
  minimized: '窗口已最小化，请先恢复窗口。',
  'capture-unavailable': '无法采集这个窗口，请重试或更换窗口。',
  'selection-required': '请先选择窗口并确认本机快照。',
  'vision-required': '请先在 DSH「桌宠观察」中配置视觉模型。',
  'confirmation-required': '窗口已失效，请重新选择。',
  'image-too-large': '快照过大，请缩小窗口后重试。',
  'options-unavailable': '未能读取偏好，请重新连接窗口。',
  'follow-unavailable': '无法监听前台窗口，跟随已停止。请重新打开观察窗。',
  unavailable: '暂时无法完成操作，请重试。',
}
let destination = null
let selection = null
let snapshot = null
let watching = null
let recent = null
let recentView = false
let beforeView = false
let manual = null
let listing = false
let stopping = false
let lastStatus = ''
let welcome = '今天一起看点什么？'
const homeHint = '选一个窗口预览，或跟随你正在用的窗口。'
const recentPicks = []
function home() {
  statusLabel.textContent = welcome
  byId('hint').textContent = homeHint
}

function frameAge() {
  const stamp = byId('frame-size')
  const frame = recentView ? recent : snapshot
  stamp.hidden = !frame
  if (!frame) {
    stamp.textContent = stamp.title = ''
    return
  }
  const seconds = Math.max(0, Math.floor((Date.now() - frame.at) / 1000))
  const age = seconds < 10 ? '刚刚' : seconds < 60 ? seconds + ' 秒前'
    : seconds < 3600 ? Math.floor(seconds / 60) + ' 分钟前' : Math.floor(seconds / 3600) + ' 小时前'
  const prefix = recentView && recent?.beforeJpeg ? beforeView ? '变化前 · ' : '变化后 · ' : ''
  stamp.textContent = prefix + age
  stamp.dateTime = new Date(frame.at).toISOString()
  stamp.title = (frame.size ? frame.size + ' · ' : '') + (recentView ? '请求于 ' : '截取于 ') + clock.format(frame.at)
  stamp.classList.toggle('aged', !recentView && seconds >= 120)
  if (!recentView && !watching?.following) byId('look').title = '发送 ' + clock.format(frame.at) + ' 的本机快照，不重新截图'
}
setInterval(frameAge, 5000)


function intervalText(ms) {
  return ms < 60000 ? ms / 1000 + ' 秒' : ms / 60000 + ' 分钟'
}

function updateControls() {
  const bound = selection?.target?.key
  const ready = Boolean(snapshot && bound && destination)
  const busy = Boolean(manual || stopping || selection?.loading)
  const following = watching?.following
  const prefs = following ? watching.prefs : selection?.prefs
  const state = byId('state')
  const pending = recent?.state === 'requesting'
  const preparing = manual && !pending && recent?.state !== 'received'
  let label = selection?.loading ? '生成快照中' : snapshot ? '本机预览' : selection ? '等待重试' : ''
  if (watching) {
    label = watching.held ? '已暂停' : watching.focus ? (following ? '跟随中' : '陪看中')
      : following ? '等待前台' : watching.seen ? '自动暂停' : '等待切回'
    if (following && watching.captureFailed && watching.focus) label = '采集受限'
  }
  if (pending && (manual || (watching?.focus && !watching.held))) label = '正在请求'
  else if (preparing) label = '准备发送'
  if (state.textContent !== label) state.textContent = label
  state.dataset.tone = pending || preparing ? 'request' : watching
    ? watching.focus && !watching.captureFailed ? 'live' : 'paused' : ''
  byId('observe-status').textContent = watching
    ? watching.held ? '已手动暂停，点击「继续」才会恢复。' : watching.focus ? '' : watching.seen
      ? '当前未采集，切回所选窗口后自动继续。' : '切回所选窗口开始陪看，首帧仅在本机比对。'
    : recentView ? '正在查看最近请求。切回本机快照后可再次发送。' : lastStatus
  if (following) renderFollowing()
  else if (selection && snapshot && !recentView && !watching && !manual) {
    if (snapshot.title !== byId('target-name').textContent) {
      byId('observe-status').textContent = '窗口标题已变化。「看一下」仍发送这张快照，需要新内容请先刷新。'
    }
  }
  if (recentView && !following && watching) byId('observe-status').textContent = '这是最近请求的画面。切回本机快照后可手动发送。'
  byId('refresh').disabled = listing
  byId('tools').hidden = byId('actions').hidden = !selection && !following
  byId('pick-follow').hidden = byId('local-note').hidden = byId('pick').hidden = Boolean(selection || following)
  byId('empty').classList.toggle('home', !selection && !following)
  byId('setup-help').hidden = Boolean(destination)
  byId('local-note').querySelector('span').textContent = destination
    ? '选窗只在本机预览，开始跟随前会确认范围。' : '仅本机预览，发送前请配置视觉模型。'
  byId('look').hidden = Boolean(following)
  byId('preview').hidden = Boolean(following || recentView || !snapshot)
  byId('preview').disabled = !bound || !prefs || busy
  byId('views').hidden = !recent
  byId('zoom').hidden = !snapshot && !recentView
  byId('options').disabled = Boolean(selection?.loading)
  byId('options').title = prefs ? '调整陪看偏好' : '调整全局默认偏好'
  const scope = byId('scope')
  const range = !following ? '整窗 · 单次 1 张' : watching.limit ? '仅选中 ' + watching.limit + ' 个窗口' : '全部可用窗口'
  scope.textContent = prefs ? range + ' · 陪看 ' + (prefs.compareFrames ? '2' : '1') + ' 张，最短 ' + intervalText(prefs.requestIntervalMs) : ''
  scope.hidden = !prefs
  scope.disabled = byId('options').disabled
  scope.title = scope.textContent + '。画面明显变化且达到间隔才会发送。点击调整陪看偏好'
  byId('destination').classList.toggle('missing', !destination)
  byId('look').disabled = !ready || busy || recentView
  byId('look').title = recentView ? '请切回本机快照再发送' : '发送当前本机快照一张'
  byId('observe').hidden = Boolean(watching)
  byId('observe').disabled = !ready || busy || !prefs
  byId('pause').hidden = !watching
  byId('pause').disabled = Boolean(watching?.changing)
  byId('pause').textContent = watching?.held ? '继续' : '暂停'
  byId('stop').hidden = !watching && !manual
  byId('show-preview').setAttribute('aria-pressed', String(!recentView))
  byId('show-recent').setAttribute('aria-pressed', String(recentView))
  byId('compare-view').hidden = !recentView || !recent?.beforeJpeg
  byId('compare-view').textContent = beforeView ? '查看后一帧' : '查看前一帧'
  byId('recent-frame').hidden = !recentView
  image.hidden = recentView || !snapshot
  byId('empty').hidden = recentView || Boolean(snapshot)
  byId('reply').hidden = !recent
  frameAge()
  byId('surface').classList.toggle('loading', Boolean(selection?.loading))
}

function showFrame(sent, before = false) {
  setZoom(false)
  recentView = Boolean(sent && recent)
  beforeView = Boolean(recentView && before && recent.beforeJpeg)
  if (recentView) byId('recent-frame').src = beforeView ? recent.beforeJpeg : recent.jpeg
  updateControls()
}

function clearRecent() {
  recent = null
  pendingFrames.clear()
  byId('recent-frame').removeAttribute('src')
  byId('recent-reply-text').textContent = ''
  showFrame(false)
}

function clearSnapshot() {
  snapshot = null
  image.removeAttribute('src')
  showFrame(false)
}

function forgetSelection(message) {
  void stopWatching()
  selection = null
  manual = null
  lastStatus = ''
  notice.textContent = ''
  statusLabel.textContent = message
  byId('hint').hidden = false
  byId('retry').hidden = true
  byId('options-dialog').close()
  clearRecent()
  clearSnapshot()
}

function windowOptions(windows) {
  const totals = new Map()
  for (const { title } of windows) totals.set(title, (totals.get(title) ?? 0) + 1)
  const seen = new Map()
  const options = []
  for (const { title, id, icon } of windows) {
    const ordinal = (seen.get(title) ?? 0) + 1
    seen.set(title, ordinal)
    const label = totals.get(title) > 1 ? title + '（窗口 ' + ordinal + '）' : title
    options.push({ label, id, icon: icon?.startsWith('data:image/png;base64,') ? icon : null })
  }
  return options
}

function canRefresh() {
  return selection && document.hasFocus() && !document.querySelector('dialog[open]')
}

function targetIcon(id) {
  const icon = windows.find(item => item.id === id)?.icon
  const img = byId('target-icon')
  if (icon && img.src !== icon) img.src = icon
  img.hidden = !icon
  target.firstElementChild.toggleAttribute('hidden', Boolean(icon))
}

function updateTargetName() {
  if (watching?.following) return
  const name = windows.find(item => item.id === selection?.id)?.label || '选择窗口'
  targetIcon(selection?.id)
  byId('target-name').textContent = name
  target.title = '更换窗口 · ' + name
  target.setAttribute('aria-label', target.title)
}

let reloadPicker = false
async function loadWindows(automatic = false) {
  if (automatic && !canRefresh()) return
  if (listing) {
    if (!automatic) reloadPicker = true
    return
  }
  const current = selection
  listing = true
  updateControls()
  try {
    const result = await api.list(current?.id, current?.owner, !automatic)
    if (current !== selection) return
    if (!result.ok) throw new Error()
    listError = false
    const cached = new Map(windows.map(w => [w.id, w.icon]))
    windows = windowOptions(result.windows)
    if (automatic) for (const item of windows) item.icon = cached.get(item.id)
    for (let i = recentPicks.length - 1; i >= 0; i--) {
      if (!windows.some(w => w.id === recentPicks[i])) recentPicks.splice(i, 1)
    }
    if (current && !windows.some(item => item.id === current.id)) {
      forgetSelection(messages.closed)
      void api.selectionChanged(null)
    }
    updateTargetName()
    if (!selection && !watching?.following && ![messages.closed, messages['confirmation-required']].includes(statusLabel.textContent)) {
      if (windows.length) home()
      else statusLabel.textContent = '打开一个应用后再选窗'
    }
  } catch {
    listError = true
    if (!selection && !watching?.following) statusLabel.textContent = '暂时无法读取窗口，请重新选窗'
  } finally {
    listing = false
    if (byId('picker').open) {
      renderWindows()
      if (reloadPicker) {
        reloadPicker = false
        void loadWindows()
      }
    } else reloadPicker = false
    updateControls()
  }
}

// One selection object per binding. A slow response from an old selection must never repaint a new one.
async function chooseWindow(id) {
  forgetSelection(welcome)
  const current = selection = id ? { id, loading: true } : null
  updateTargetName()
  if (id) statusLabel.textContent = '正在连接窗口…'
  updateControls()
  try {
    await api.selectionChanged(null)
    if (!current || current !== selection) return
    const authorized = await api.authorize(id)
    if (current !== selection) return
    if (!authorized.ok) return showFailure(authorized.reason)
    const result = await api.bind(id, authorized.owner)
    if (current !== selection) return
    if (!result.ok) return showFailure(result.reason)
    const confirmed = await api.selectionChanged(result.target.key)
    if (current !== selection) return
    if (!confirmed.ok) return showFailure('confirmation-required')
    current.owner = result.owner
    current.target = result.target
    const prefs = await api.options(result.target.key)
    if (current !== selection) return
    if (!prefs.ok) return showFailure('options-unavailable')
    current.prefs = prefs
    const resultSnapshot = await refreshSnapshot(current)
    if (resultSnapshot.ok && current === selection) {
      const index = recentPicks.indexOf(id)
      if (index >= 0) recentPicks.splice(index, 1)
      recentPicks.unshift(id)
      recentPicks.length = Math.min(3, recentPicks.length)
    }
  } catch {
    if (current && current === selection) showFailure('unavailable')
  } finally {
    if (current && current === selection) current.loading = false
    updateControls()
  }
}

function showFailure(reason) {
  const message = messages[reason] || messages.unavailable
  if (reason === 'closed' || reason === 'confirmation-required') {
    forgetSelection(message)
    void api.selectionChanged(null)
    return
  }
  clearSnapshot()
  statusLabel.textContent = message
  byId('hint').hidden = true
  byId('retry').hidden = false
  byId('retry').textContent = selection?.prefs ? '重试快照' : '重新连接'
}

async function readFrame(current, focus, maxEdge) {
  const result = await api.capture(current.id, current.owner, current.target.key, focus, maxEdge)
  if (selection !== current && watching?.source !== current) return { ok: false, reason: 'paused' }
  if (!result.ok) return result
  if (result.key !== current.target.key) return { ok: false, reason: 'confirmation-required' }
  const bitmap = await createImageBitmap(new Blob([result.png], { type: 'image/png' }))
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    return { ok: true, canvas, scope: result.scope }
  } finally {
    bitmap.close()
  }
}

async function refreshSnapshot(current) {
  if (!current?.target || selection !== current) return { ok: false, reason: 'selection-required' }
  current.loading = true
  clearSnapshot()
  byId('retry').hidden = true
  statusLabel.textContent = '正在生成本机快照…'
  notice.textContent = ''
  lastStatus = ''
  try {
    const result = await readFrame(current, undefined, 1280)
    if (selection !== current) return { ok: false, reason: 'paused' }
    if (!result.ok) {
      showFailure(result.reason)
      return result
    }
    // Display the exact JPEG used by the explicit snapshot action, including any downscaling.
    const jpeg = encodeFrameJpeg(result.canvas, true)
    result.canvas.width = 0
    if (jpeg.length > 1_250_000) {
      showFailure('image-too-large')
      return { ok: false, reason: 'image-too-large' }
    }
    image.src = jpeg
    await image.decode()
    if (selection !== current || image.src !== jpeg) return { ok: false, reason: 'paused' }
    snapshot = {
      id: crypto.randomUUID(), key: current.target.key, jpeg, at: Date.now(),
      size: image.naturalWidth + ' × ' + image.naturalHeight, title: byId('target-name').textContent,
    }
    return { ok: true }
  } catch {
    if (selection === current) showFailure('capture-unavailable')
    return { ok: false, reason: 'capture-unavailable' }
  } finally {
    current.loading = false
    updateControls()
  }
}

function exportFrame(sample, comparisonSession = null) {
  pendingFrames.set(sample.frameId, { jpeg: sample.jpeg, beforeJpeg: sample.beforeJpeg, comparisonSession })
  if (pendingFrames.size > 2) pendingFrames.delete(pendingFrames.keys().next().value)
  return { ok: true, ...sample, destination }
}

// The menu, global shortcut and preview button all pin the exact same displayed JPEG.
function beginLook(key, menu) {
  if (!key || manual || key !== selection?.target?.key || !snapshot?.id || byId('look').disabled
    || document.querySelector('dialog[open], :popover-open')) return null
  manual = { id: snapshot.id, key, menu }
  lastStatus = ''
  notice.textContent = '正在准备这张快照…'
  updateControls()
  return manual
}

async function lookOnce() {
  const current = beginLook(selection?.target?.key, false)
  if (!current) return
  const result = await api.look(current.key, current.id).catch(() => null)
  if (manual !== current) return
  manual = null
  if (!result?.ok) notice.textContent = '无法完成查看，请重试。'
  updateControls()
}

window.beginMenuLook = key => {
  const current = beginLook(key, true)
  if (!current) return { ok: false }
  // Release the UI if the host disconnects between reserving and requesting the frame.
  current.guard = setTimeout(() => {
    if (manual === current) {
      manual = null
      notice.textContent = '请求未完成，请确认快照后重试。'
      updateControls()
    }
  }, 45_000)
  return { ok: true, snapshotId: current.id }
}
window.finishMenuLook = id => {
  if (manual?.menu && manual.id === id) {
    clearTimeout(manual.guard)
    manual = null
    updateControls()
  }
  return { ok: true }
}

window.captureForPet = async (key, next, snapshotId) => {
  if (!key || key !== selection?.target?.key) return { ok: false, reason: 'confirmation-required' }
  if (!snapshotId || manual?.id !== snapshotId || snapshot?.id !== snapshotId || snapshot.key !== key
    || !next || !destination || destination.endpoint !== next.endpoint || destination.model !== next.model) {
    return { ok: false, reason: 'stale-snapshot' }
  }
  return exportFrame({ frameId: crypto.randomUUID(), jpeg: snapshot.jpeg, key })
}

window.setVisionDestination = (next) => {
  if (destination?.endpoint === next?.endpoint && destination?.model === next?.model) return
  const changed = Boolean(destination)
  destination = next
  const label = byId('destination')
  label.textContent = next ? '发往 ' + new URL(next.endpoint).host : '尚未配置视觉模型 · 查看设置方式'
  label.title = next ? '图片发往 ' + next.endpoint + ' · ' + next.model : ''
  if (byId('picker').open) byId('picker').close()
  if (byId('privacy-dialog').open) byId('privacy-dialog').close()
  if (changed || selection || watching?.following) {
    void stopWatching()
    clearRecent()
    manual = null
    clearSnapshot()
    if (selection) {
      statusLabel.textContent = '图片接收方已更换，请刷新快照。'
      byId('retry').hidden = false
      byId('retry').textContent = '刷新快照'
    }
    notice.textContent = ''
  }
  updateControls()
}

function renderFollowing() {
  const current = watching
  const name = current.source?.title || (snapshot && '上次 · ' + current.lastTitle)
  byId('target-name').textContent = '跟随前台' + (name ? ' · ' + name : '')
  targetIcon(current.source?.id)
  target.title = '切换观察目标'
  target.setAttribute('aria-label', target.title)
  byId('observe-status').textContent = !current.focus && snapshot
    ? (current.held ? '跟随已暂停。' : '当前未采集。') + (recentView ? '这里显示最近请求的画面。' : '这里显示上次的本机快照。') : ''
  if (snapshot) {
    if (current.focus && current.captureFailed) byId('observe-status').textContent = '暂时无法采集，当前为上次的画面。'
    return
  }
  statusLabel.textContent = current.held ? '已暂停跟随' : current.captureFailed ? '此窗口暂时无法采集'
    : current.focus ? '正在生成本机快照…' : '等待前台窗口'
  byId('hint').textContent = current.held ? '点击「继续」后才会恢复观察。'
    : current.limit ? '切换到已勾选的窗口，停留 1.2 秒开始观察。'
      : '点击其他应用或按 Alt+Tab 切换，停留 1.2 秒开始观察。'
}

function clearFollowView() {
  clearRecent()
  clearSnapshot()
  home()
  updateTargetName()
}

async function startFollowing(ids) {
  if (!destination || stopping) return
  forgetSelection('等待前台窗口')
  const current = watching = {
    following: true, permitted: ids, limit: ids?.length ?? 0, session: crypto.randomUUID(), focus: null,
    source: null, held: false, changing: true, changed: createFrameTracker(),
  }
  updateControls()
  try {
    const cleared = await api.selectionChanged(null)
    if (!cleared.ok) throw new Error()
    current.prefs = await api.defaults()
    if (watching !== current) return
    if (!current.prefs.ok) throw new Error()
    const result = await api.follow(current.session, ids)
    if (watching !== current) {
      if (result.ok) void api.stopObservation(current.session)
      return
    }
    if (!result.ok) {
      await stopWatching()
      notice.textContent = result.reason === 'confirmation-required'
        ? '选择的窗口已失效，请重新勾选。' : messages['follow-unavailable']
    }
  } catch {
    if (watching !== current) return
    await stopWatching()
    notice.textContent = messages['follow-unavailable']
  } finally {
    current.changing = false
    updateControls()
  }
}

async function startWatching() {
  if (watching) return { ok: true }
  if (stopping || manual || selection?.loading) return { ok: false, reason: 'unavailable' }
  if (!selection?.prefs || !snapshot) return { ok: false, reason: 'selection-required' }
  if (!destination) return { ok: false, reason: 'vision-required' }
  const current = watching = {
    session: crypto.randomUUID(), focus: null, seen: false, held: false, changing: true,
    changed: createFrameTracker(),
  }
  notice.textContent = ''
  updateControls()
  const result = await api.observe(current.session, selection.id, selection.owner, selection.target.key)
    .catch(() => ({ ok: false, reason: 'unavailable' }))
  if (watching !== current) {
    if (result.ok) void api.stopObservation(current.session)
    return { ok: false, reason: 'paused' }
  }
  current.changing = false
  if (!result.ok) {
    await stopWatching()
    notice.textContent = messages[result.reason] || messages.unavailable
  }
  updateControls()
  return result
}

async function togglePause() {
  const current = watching
  if (!current || current.changing) return { ok: false, reason: 'unavailable' }
  current.changing = true
  updateControls()
  const result = await api.pause(current.session, !current.held).catch(() => ({ ok: false }))
  current.changing = false
  if (!result.ok && current === watching) notice.textContent = '未能切换暂停状态，请重试。'
  updateControls()
  return result
}

function discardComparison(session) {
  for (const [id, frame] of pendingFrames) {
    if (frame.comparisonSession === session) pendingFrames.delete(id)
  }
  if (recent?.comparisonSession === session) clearRecent()
}

async function stopWatching(reason) {
  const current = watching
  if (!current) return { ok: true }
  watching = null
  if (current.following) clearFollowView()
  discardComparison(current.session)
  updateControls()
  return api.stopObservation(current.session, reason).catch(() => ({ ok: false, reason: 'unavailable' }))
}

async function stopByUser(notifyHost = true) {
  if (stopping) return { ok: true }
  stopping = true
  lastStatus = ''
  notice.textContent = ''
  manual = null
  const [result] = await Promise.all([stopWatching(), notifyHost ? api.manualStop().catch(() => {}) : null])
  stopping = false
  if (!result.ok) notice.textContent = '停止未确认，请关闭窗口结束本次陪看。'
  updateControls()
  return result
}

api.onObservation((event) => {
  if (!watching || event.session !== watching.session) return
  if (event.state === 'stopped') {
    const following = watching.following
    watching = null
    if (following) {
      clearFollowView()
      if (event.reason === 'follow-unavailable') notice.textContent = messages[event.reason]
    }
    discardComparison(event.session)
    if (event.reason === 'closed' || event.reason === 'confirmation-required') forgetSelection(messages[event.reason])
    else lastStatus = '陪看已停止。'
  } else {
    watching.focus = event.focus
    watching.held = event.reason === 'manual'
    if (event.focus) watching.seen = true
    if (watching.following) {
      watching.source = event.focus && event.source
        ? { ...event.source, target: { key: event.source.key } } : null
      watching.changed = createFrameTracker()
      watching.captureFailed = false
      pendingFrames.clear()
      if (watching.source) {
        watching.lastTitle = watching.source.title
        clearRecent()
        clearSnapshot()
      }
    } else if (watching.held) watching.changed = createFrameTracker()
  }
  updateControls()
})

window.captureForObservation = async (focus, policy) => {
  const current = watching
  const source = current?.following ? current.source : selection
  if (!focus || current?.focus !== focus || !source || manual || source.loading) {
    return { ok: false, reason: 'paused' }
  }
  const result = await readFrame(source, focus, 1600).catch(() => ({ ok: false, reason: 'capture-unavailable' }))
  if (watching !== current || current.focus !== focus) return { ok: false, reason: 'paused' }
  if (!result.ok) {
    if (current.following) {
      current.captureFailed = result.reason === 'capture-unavailable'
      updateControls()
      return result
    }
    if (['closed', 'confirmation-required', 'capture-unavailable'].includes(result.reason)) {
      void stopWatching(result.reason)
      if (result.reason === 'capture-unavailable') notice.textContent = '采集失败，已停止陪看。请刷新快照后重试。'
      else forgetSelection(messages[result.reason])
    }
    return result
  }
  if (result.scope?.session !== current.session || result.scope.focus !== focus) return { ok: false, reason: 'paused' }
  const sample = current.changed(result.canvas, result.scope, policy)
  if (current.following) {
    const jpeg = sample?.jpeg ?? encodeFrameJpeg(result.canvas, true)
    current.captureFailed = false
    image.src = jpeg
    snapshot = { at: Date.now(), size: result.canvas.width + ' × ' + result.canvas.height }
    updateControls()
  }
  result.canvas.width = 0
  return sample ? exportFrame(sample, sample.beforeJpeg ? current.session : null) : { ok: true }
}

window.controlObservation = async (action) => {
  let result
  if (action === 'start') result = await startWatching()
  else if (action === 'stop') result = await stopByUser(false)
  else if (action === 'pause') result = await togglePause()
  else if (action !== 'status') return { ok: false, reason: 'unavailable' }
  if (result && !result.ok) return result

  const current = selection
  if (!watching && current?.owner && action === 'status') {
    const check = await api.authorize(current.id).catch(() => null)
    if (selection === current && !watching && (check?.reason === 'closed' || (check?.ok && check.owner !== current.owner))) {
      forgetSelection(messages.closed)
      return { ok: false, reason: 'closed' }
    }
  }
  const title = selection?.owner ? byId('target-name').textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : null
  const state = watching ? watching.held ? 'held' : watching.focus ? 'active' : 'paused' : selection?.owner ? 'idle' : 'unselected'
  return { ok: true, state, title, following: Boolean(watching?.following) }
}

api.onTargetLost((key) => {
  if (selection?.target?.key === key) forgetSelection(messages['confirmation-required'])
})
api.onLookStatus((message) => { notice.textContent = message })
api.onObservationRecord((record) => {
  if ((!selection && !watching?.following) || !record?.frameId || !Number.isFinite(record.at)) return
  if (record.state === 'requesting') {
    const frame = pendingFrames.get(record.frameId)
    if (!frame) return
    pendingFrames.delete(record.frameId)
    recent = { ...frame, frameId: record.frameId, at: record.at }
    showFrame(recentView)
  } else if (record.frameId !== recent?.frameId || !Object.hasOwn(replyStates, record.state)) return
  recent.state = record.state
  byId('reply').dataset.outcome = record.state
  const pending = record.state === 'requesting'
  const kind = record.mode === 'continuous' ? '陪看' : '看一下'
  byId('recent-reply-state').textContent = kind + ' · ' + (recent.beforeJpeg ? '2 张' : '1 张') + ' · '
    + replyStates[record.state]
  byId('recent-reply-time').dateTime = new Date(record.at).toISOString()
  byId('recent-reply-time').textContent = clock.format(record.at)
  byId('recent-reply-text').textContent = pending ? '正在分析画面…'
    : record.text || (record.state === 'cancelled' ? '本次请求已中止。' : '模型没有返回可用内容。')
  if (pending) notice.textContent = ''
  updateControls()
})

api.onDefaults((prefs) => {
  if (watching?.following) {
    watching.prefs = prefs
    updateControls()
  } else if (selection?.prefs && prefs.key === selection.target.key) {
    selection.prefs = prefs
    updateControls()
  }
})

api.onShortcut(async (action) => {
  if (action === 'stop') {
    if (watching || manual) await stopByUser()
    return
  }
  if (document.querySelector('dialog[open], :popover-open')) return
  if (action === 'look' && !byId('look').disabled) return lookOnce()
  if (action === 'start' && !watching && !byId('observe').disabled) return startWatching()
  if (action === 'pause' && watching) return togglePause()
  if (action === 'start' && watching) return
  await api.reveal()
  if (recentView) showFrame(false)
  notice.textContent = watching?.following && action === 'look' ? '请先切换到固定窗口，再使用「看一下」。'
    : action === 'pause' ? '请先开始陪看。' : !destination ? messages['vision-required']
    : manual ? '上一张快照还在分析中。' : messages['selection-required']
})

const closeDialog = byId('close-preview-dialog')
api.onCloseRequest(() => {
  if (closeDialog.open) return
  document.querySelector('dialog[open]')?.close()
  closeDialog.returnValue = 'cancel'
  closeDialog.showModal()
})
closeDialog.onclose = () => void api.chooseCloseAction(closeDialog.returnValue)
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close()

byId('preview').onclick = () => void refreshSnapshot(selection)
byId('retry').onclick = () => selection?.prefs ? refreshSnapshot(selection) : chooseWindow(selection?.id)
byId('look').onclick = lookOnce
byId('observe').onclick = startWatching
byId('pause').onclick = togglePause
byId('stop').onclick = () => void stopByUser()
byId('show-preview').onclick = () => showFrame(false)
byId('show-recent').onclick = () => showFrame(true)
byId('compare-view').onclick = () => showFrame(true, !beforeView)
function setZoom(enabled) {
  const surface = byId('surface')
  surface.classList.toggle('zoomed', enabled)
  const button = byId('zoom')
  button.setAttribute('aria-pressed', String(enabled))
  button.title = enabled ? '适应窗口' : '原始大小'
  button.setAttribute('aria-label', button.title)
  image.title = byId('recent-frame').title = '双击' + button.title
  if (enabled) {
    surface.scrollLeft = (surface.scrollWidth - surface.clientWidth) / 2
    surface.scrollTop = (surface.scrollHeight - surface.clientHeight) / 2
  }
}
byId('zoom').onclick = image.ondblclick = byId('recent-frame').ondblclick = () =>
  setZoom(!byId('surface').classList.contains('zoomed'))
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open], :popover-open')) setZoom(false)
})

const refreshAutomatically = () => void loadWindows(true)
window.addEventListener('focus', refreshAutomatically)
setInterval(refreshAutomatically, 2500)
home()
updateControls()
