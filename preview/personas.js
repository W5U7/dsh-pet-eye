// The host owns the library. Browsing and editing never initiate observation.
{
  const get = name => byId('persona-' + name)
  const trigger = byId('personas')
  const dialog = get('dialog')
  const form = get('form')
  const list = get('list')
  const error = get('error')
  let library
  let selected
  let editingId
  let busy = false

  function setLibrary(data) {
    library = data
    const active = [...data.presets, ...data.custom].find(p => p.id === data.activeId)
    get('current').textContent = active.name
    trigger.title = '桌宠人格 · ' + active.name
    trigger.setAttribute('aria-label', '桌宠人格，当前为' + active.name)
    get('label').hidden = true
    const previous = welcome
    welcome = ({
      original: '主人，今天一起看点什么呀？',
      tsundere: '正好有空，就陪你看一会儿吧。',
      clingy: '主人，我也要一起看！',
      lazy: '唔……要开始了吗？',
      witty: '又发现什么好玩的啦？',
    })[active.id] || '今天一起看点什么？'
    if (!selection && !watching && statusLabel.textContent === previous) home()
    return active
  }

  function confirmDelete(show) {
    get('actions').hidden = show
    get('confirm').hidden = !show
    get('confirm-text').textContent = selected.id === library.activeId
      ? '删除后将启用「' + library.presets[0].name + '」。' : '删除这个人格？'
    if (show) get('keep').focus()
  }

  function inspect(entry) {
    selected = entry
    form.hidden = true
    get('library').hidden = false
    get('title').textContent = '桌宠人格'
    error.textContent = ''
    confirmDelete(false)
    const preset = library.presets.includes(entry)
    const active = entry.id === library.activeId
    for (const button of list.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.id === entry.id))
    }
    get('heading').textContent = entry.name
    get('length').textContent = entry.limit + ' 字以内'
    get('description').textContent = entry.style
    get('address-info').textContent = entry.address ? '称呼你为「' + entry.address + '」' : ''
    get('sample').hidden = !entry.example
    get('example-label').textContent = preset ? '口吻示例 · 一起看美食视频时' : '口吻示例'
    get('quote').textContent = entry.example
    get('details').scrollTop = 0
    get('delete').hidden = preset
    get('edit').textContent = preset ? '复制并编辑' : '编辑'
    get('use').textContent = active ? '完成' : '启用人格'
  }

  function render(active) {
    list.replaceChildren()
    for (const [label, entries] of [['内置性格', library.presets], ['我的性格', library.custom]]) {
      if (!entries.length) continue
      const heading = document.createElement('p')
      heading.textContent = label
      list.append(heading)
      for (const entry of entries) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'quiet'
        button.dataset.id = entry.id
        button.textContent = entry.name
        button.title = entry.name
        if (entry.id === library.activeId) {
          button.setAttribute('aria-current', 'true')
          button.title += ' · 使用中'
        }
        button.onclick = () => inspect(entry)
        list.append(button)
      }
    }
    inspect(active)
    const current = list.querySelector('[aria-current]')
    current.focus()
    current.scrollIntoView({ block: 'nearest' })
  }

  function edit(entry) {
    const preset = library.presets.includes(entry)
    editingId = preset ? undefined : entry?.id
    error.textContent = ''
    get('library').hidden = true
    get('title').textContent = editingId ? '编辑人格' : '新建人格'
    form.hidden = false
    get('name').value = preset ? entry.name + ' 副本' : entry?.name ?? ''
    get('address').value = entry?.address ?? ''
    get('style').value = entry?.style ?? ''
    get('limit').value = entry?.limit ?? 18
    get('example').value = entry?.example ?? ''
    get('style').oninput()
    get('fields').scrollTop = 0
    get('name').focus()
    get('name').select()
  }

  async function request(change) {
    if (busy) return
    busy = true
    error.textContent = ''
    dialog.inert = true
    try {
      const data = await api.personas(change).finally(() => { dialog.inert = false })
      if (!data.ok) {
        const messages = {
          duplicate: '这个名字已经用过了，换一个吧。',
          missing: '人格已不存在，请重新打开人格设置。',
          invalid: '请检查人格名称、设定和气泡长度。',
        }
        error.textContent = messages[data.error] || (change ? '暂时无法保存人格，请重试。' : '暂时无法读取人格，请重新打开后重试。')
        if (data.error === 'duplicate') get('name').focus()
        return
      }
      const active = setLibrary(data)
      if (!dialog.open) return
      if (change && change.action !== 'delete') dialog.close()
      else render(active)
    } catch {
      error.textContent = '暂时无法访问人格设置，请重新打开后重试。'
    } finally {
      busy = false
    }
  }

  get('style').oninput = () => { get('counter').textContent = get('style').value.length + ' / 1200' }
  get('new').onclick = () => edit()
  get('edit').onclick = () => edit(selected)
  function returnToLibrary() {
    inspect(selected)
    list.querySelector('[aria-pressed=true]').focus()
  }
  get('cancel').onclick = returnToLibrary
  get('use').onclick = () => selected.id === library.activeId
    ? dialog.close() : request({ action: 'select', id: selected.id })
  get('delete').onclick = () => confirmDelete(true)
  get('keep').onclick = () => confirmDelete(false)
  get('remove').onclick = () => request({ action: 'delete', id: selected.id })
  form.onsubmit = event => {
    event.preventDefault()
    const name = get('name').value.trim()
    const style = get('style').value.trim()
    if (!name || !style) {
      error.textContent = '请填写人格名称和设定。'
      get(name ? 'style' : 'name').focus()
      return
    }
    void request({
      action: 'save', id: editingId, name, style, limit: Number(get('limit').value),
      address: get('address').value.trim(), example: get('example').value.trim(),
    })
  }

  get('close').onclick = () => dialog.close()
  dialog.oncancel = event => {
    if (busy) event.preventDefault()
    else if (!form.hidden || !get('confirm').hidden) {
      event.preventDefault()
      returnToLibrary()
    }
  }
  dialog.onclose = () => {
    form.reset()
    trigger.focus()
  }
  trigger.onclick = () => {
    get('title').textContent = '桌宠人格'
    get('library').hidden = form.hidden = true
    dialog.showModal()
    void request()
  }
  void api.personas().then(data => {
    if (data.ok && !library) setLibrary(data)
  }).catch(() => {})
}
