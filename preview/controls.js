const picker = byId('picker')
const search = byId('search')
const results = byId('windows')

const followScope = byId('follow-scope')
const followStart = byId('follow-start')
const permitted = new Set()
let followMode = false

function changeMode(follow) {
  followMode = follow
  picker.dataset.mode = follow ? 'follow' : 'fixed'
  byId('fixed').setAttribute('aria-pressed', String(!follow))
  byId('follow').setAttribute('aria-pressed', String(follow))
  byId('follow-settings').hidden = followStart.hidden = byId('follow-disclosure').hidden = !follow
  search.value = ''
  renderWindows()
}

function describeFollow() {
  const limited = followScope.value === 'selected'
  followStart.disabled = stopping || !destination || (limited && (!permitted.size || listError))
  byId('follow-disclosure').textContent = !destination ? messages['vision-required']
    : (limited ? '已选 ' + permitted.size + ' 个窗口。' : '包括之后打开的窗口，可能含有私人内容。') +
      '画面明显变化且达到间隔时，整窗截图会自动发往 ' + new URL(destination.endpoint).host + '。'
}

function renderWindows() {
  const all = followMode && followScope.value === 'all'
  byId('refresh').hidden = search.hidden = results.hidden = all
  byId('unbind').hidden = followMode || !selection
  if (followMode) {
    if (!listError) {
      for (const id of permitted) if (!windows.some(item => item.id === id)) permitted.delete(id)
    }
    describeFollow()
  }
  if (all) {
    byId('picker-status').textContent = ''
    return
  }
  const query = search.value.trim().toLowerCase()
  const matches = listError ? [] : windows.filter(item => item.label.toLowerCase().includes(query))
  results.replaceChildren(...matches.map(({ id, label }) => {
    const button = document.createElement('button')
    button.className = 'quiet'
    button.type = 'button'
    button.title = label
    button.dataset.id = id
    if (followMode) button.setAttribute('aria-pressed', String(permitted.has(id)))
    else if (selection?.id === id) button.setAttribute('aria-current', 'true')
    const name = document.createElement('span')
    name.textContent = label
    button.append(name)
    button.onclick = () => {
      if (followMode) {
        if (permitted.has(id)) permitted.delete(id)
        else permitted.add(id)
        button.setAttribute('aria-pressed', String(permitted.has(id)))
        describeFollow()
        return
      }
      picker.close()
      if (selection?.id !== id || !snapshot) void chooseWindow(id)
    }
    return button
  }))
  byId('picker-status').textContent = listError ? '无法读取窗口列表，请刷新重试。'
    : !matches.length ? listing ? '正在读取窗口…' : query ? '没有匹配的窗口。' : '打开一个应用后点击刷新。'
      : followMode ? '' : selection || watching ? '更换窗口会停止陪看并清除当前快照和记录。' : '选中后仅在本机预览。'
}

window.openTargetPicker = () => {
  if (closeDialog.open) return
  document.querySelector('dialog[open]')?.close()
  permitted.clear()
  for (const id of watching?.permitted ?? []) permitted.add(id)
  followScope.value = watching?.limit ? 'selected' : 'all'
  void loadWindows()
  changeMode(Boolean(watching?.following))
  picker.showModal()
  if (!search.hidden) search.focus()
}
target.onclick = byId('pick').onclick = window.openTargetPicker
byId('fixed').onclick = () => changeMode(false)
byId('follow').onclick = () => changeMode(true)
followScope.onchange = () => changeMode(true)
followStart.onclick = () => {
  if (!followMode || followStart.disabled) return
  const ids = followScope.value === 'selected' ? [...permitted] : null
  picker.close()
  void startFollowing(ids)
}
byId('refresh').onclick = () => void loadWindows()
byId('unbind').onclick = () => {
  picker.close()
  void chooseWindow(null)
}
search.oninput = renderWindows
picker.onkeydown = event => {
  if (event.isComposing) return
  if (event.target === search && event.key === 'Enter') {
    event.preventDefault()
    results.firstElementChild?.click()
    return
  }
  if (event.target !== search && !results.contains(event.target)) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const next = event.key === 'ArrowDown'
      ? event.target === search ? results.firstElementChild : event.target.nextElementSibling
      : event.target === search ? results.lastElementChild : event.target.previousElementSibling
    const destination = next ?? search
    destination.focus()
  }
}

function setupPreferences() {
  const dialog = byId('options-dialog')
  const form = byId('options-form')
  const interval = byId('interval')
  const compare = byId('compare')
  const submit = form.querySelector('[type=submit]')
  const error = byId('options-error')
  let current
  let prefs
  let drafts
  let scope
  let saving = false

  function explain() {
    byId('compare-hint').textContent = compare.checked
      ? '每次陪看发送变化前后两张图，模型需支持多图。'
      : '每次陪看只发送变化后的一张图。'
  }

  function values() {
    return { requestIntervalMs: Number(interval.value), compareFrames: compare.checked }
  }

  function display(next) {
    if (saving) return
    if (scope) drafts[scope] = values()
    scope = next
    const global = next === 'global'
    byId('scopes').hidden = !current?.prefs
    byId('local').setAttribute('aria-pressed', String(!global))
    byId('global').setAttribute('aria-pressed', String(global))
    byId('options-title').textContent = current?.prefs ? '陪看偏好' : '默认陪看偏好'
    byId('options-hint').textContent = global
      ? current?.prefs && !prefs.followsDefault ? '当前窗口有单独的偏好，修改默认值不会影响它。'
        : '每次选择窗口时使用这些设置。'
      : '更换窗口后恢复全局默认值。'
    byId('defaults').hidden = global
    submit.textContent = global ? '保存默认值' : '应用'
    interval.value = String(drafts[next].requestIntervalMs)
    compare.checked = drafts[next].compareFrames
    error.textContent = ''
    explain()
  }

  byId('options').onclick = async () => {
    if (saving) return
    const openedFor = selection
    const value = openedFor?.prefs ?? await api.defaults().catch(() => null)
    if (selection !== openedFor || document.querySelector('dialog[open]')) return
    if (!value?.ok) {
      notice.textContent = '无法读取陪看偏好，请重新启动 DSH 后重试。'
      return
    }
    if (notice.textContent === '无法读取陪看偏好，请重新启动 DSH 后重试。') notice.textContent = ''
    prefs = value
    current = openedFor
    scope = null
    drafts = { local: prefs, global: prefs.defaults }
    interval.replaceChildren(...prefs.intervals.map(ms => new Option(intervalText(ms), String(ms))))
    display(current?.prefs ? 'local' : 'global')
    dialog.showModal()
  }
  byId('local').onclick = () => display('local')
  byId('global').onclick = () => display('global')
  compare.onchange = explain
  byId('defaults').onclick = () => {
    interval.value = String(prefs.defaults.requestIntervalMs)
    compare.checked = prefs.defaults.compareFrames
    explain()
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (saving || current !== selection) return
    saving = form.inert = true
    const options = values()
    const result = await (scope === 'global'
      ? api.defaults(options)
      : api.options(current.target.key, options)
    ).catch(() => null)
    saving = form.inert = false
    if (current !== selection) return
    if (!result?.ok) {
      error.textContent = '未能保存偏好，请重试。'
      return
    }
    if (current?.prefs) current.prefs = result
    else if (watching?.following) watching.prefs = result
    dialog.close()
    updateControls()
  }
}
setupPreferences()
