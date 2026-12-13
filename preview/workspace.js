// Presentation and navigation only. These controls never start an observation.
{
  const panel = byId('settings-panel')
  const settings = byId('settings')
  const privacy = byId('privacy-dialog')

  function describeTransfer() {
    byId('endpoint-detail').textContent = destination ? new URL(destination.endpoint).host : '尚未配置'
    byId('model-detail').textContent = destination?.model || '仅本机预览'
    byId('model-path').hidden = Boolean(destination)
    byId('target-detail').textContent = watching?.following
      ? watching.limit ? '跟随已选的 ' + watching.limit + ' 个窗口' : '全部可用窗口，含新打开的窗口'
      : selection?.target ? '整个窗口 · ' + byId('target-name').textContent : '尚未选择窗口'
  }

  function showPrivacy() {
    describeTransfer()
    privacy.showModal()
  }

  panel.addEventListener('click', event => {
    if (event.target.closest('button')) {
      panel.hidePopover()
      settings.focus()
    }
  }, true)
  panel.addEventListener('keydown', event => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
    const buttons = [...panel.querySelectorAll('button:enabled')]
    const i = buttons.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (i + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
    buttons[next]?.focus()
    event.preventDefault()
  })
  panel.addEventListener('toggle', () => {
    if (panel.matches(':popover-open')) panel.querySelector('button:enabled')?.focus()
  })
  byId('setup-help').onclick = byId('privacy').onclick = byId('destination').onclick = showPrivacy
  byId('scope').onclick = () => byId('options').click()
  document.addEventListener('keydown', event => {
    if (event.isComposing || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return
    if (event.key === 'r') event.preventDefault()
    if (document.querySelector('dialog[open]')) return
    if (event.defaultPrevented && event.key !== 'r') return
    if (event.key === ',') {
      event.preventDefault()
      panel.togglePopover()
    } else if (event.key === 'r' && !byId('preview').hidden && !byId('tools').hidden) {
      byId('preview').click()
    }
  })

  api.artwork().then(async data => {
    if (!data?.ok || !/^data:image\/(png|jpeg|gif|webp);base64,/.test(data.image)) return
    const test = new Image()
    test.src = data.image
    await test.decode()
    for (const img of document.querySelectorAll('[data-pet-art]')) img.src = data.image
    byId('empty').classList.add('has-pet')
  }).catch(() => {})
}
