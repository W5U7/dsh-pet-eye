function installShortcutEditor() {
  const bridge = window.windowPreview
  const dialog = document.getElementById('keys-dialog')
  const form = document.getElementById('keys-form')
  const error = document.getElementById('keys-error')
  const notice = document.getElementById('key-notice')
  const open = document.getElementById('keys')
  const inputs = new Map()
  let saved = {}

  const labels = { show: '显示预览', look: '看一下快照', start: '开始陪看', pause: '暂停 / 继续', stop: '停止' }
  for (const [action, text] of Object.entries(labels)) {
    const label = document.createElement('label')
    label.className = 'field'
    label.textContent = text
    const input = document.createElement('input')
    input.readOnly = true
    input.placeholder = '点击录制'
    input.onkeydown = (event) => {
      if (['Tab', 'Escape'].includes(event.key)) return
      event.preventDefault()
      error.textContent = ''
      if (['Backspace', 'Delete'].includes(event.key)) {
        input.value = ''
        return
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return
      const code = event.code.replace(/^(Key|Digit)/, '')
      if ((!event.ctrlKey && !event.altKey) || event.metaKey || !/^(?:[A-Z0-9]|F[1-9]|F10|F11)$/.test(code)) {
        error.textContent = '请使用 Ctrl 或 Alt 搭配字母、数字或 F1–F11。'
        return
      }
      input.value = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', code].filter(Boolean).join('+')
    }
    label.append(input)
    document.getElementById('key-fields').append(label)
    inputs.set(action, input)
  }

  function failure(result) {
    if (result?.reason === 'occupied') return result.key + ' 已被占用，请改用其他组合。'
    if (result?.reason === 'invalid-shortcuts') return '有重复或不支持的组合，请检查。'
    return '无法启用全局快捷键，请重试。'
  }

  open.disabled = true
  bridge.shortcuts().then((result) => {
    saved = result.shortcuts ?? {}
    if (!result.ok) notice.textContent = '快捷键未启用。' + failure(result)
  }).catch(() => { notice.textContent = '无法读取快捷键。' }).finally(() => { open.disabled = false })

  open.onclick = () => {
    for (const [action, input] of inputs) input.value = saved[action] ?? ''
    error.textContent = notice.textContent
    dialog.showModal()
  }
  document.getElementById('clear-keys').onclick = () => {
    for (const input of inputs.values()) input.value = ''
    error.textContent = ''
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    const next = {}
    for (const [action, input] of inputs) if (input.value) next[action] = input.value
    const submit = event.submitter
    submit.disabled = true
    const result = await bridge.shortcuts(next).catch(() => null)
    submit.disabled = false
    if (!result?.ok) {
      error.textContent = failure(result)
      return
    }
    saved = result.shortcuts
    notice.textContent = ''
    dialog.close()
  }
}
installShortcutEditor()
