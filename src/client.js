window.__ModuleLoader__.load({
  id: 'dsh-pet-eyes',
  factory(require) {
    const { createElement: h, useEffect, useState } = require('react')
    const root = '/dsh-pet-eyes'
    const styles = `
.dsh-eyes-settings {
  --ink: var(--dsw-alias-label-primary, light-dark(#1b2029, #eef1f6));
  --subtle: var(--dsw-alias-label-secondary, light-dark(#5a626f, #adb5c2));
  --line: var(--dsw-alias-border-l2, light-dark(#dde0e6, #323945));
  --accent: var(--dsw-alias-button-info-fill, #3169cc);
  --field: var(--dsw-alias-bg-layer-2, light-dark(#f6f7f9, #191e27));
  container: eyes-settings / inline-size;
  width: 100%;
  max-width: 620px;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.55;
}
.dsh-eyes-settings :is(h2, p) { margin: 0 }
.dsh-eyes-settings h2, .dsh-eyes-settings .eyes-toggle { font-size: 14px; font-weight: 600 }
.dsh-eyes-settings .eyes-row, .dsh-eyes-settings .eyes-toggle, .dsh-eyes-settings .eyes-footer {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dsh-eyes-settings .eyes-row {
  justify-content: space-between;
  padding: 18px 0;
}
.dsh-eyes-settings .eyes-row > div { min-width: 0 }
.dsh-eyes-settings .eyes-toggle { cursor: pointer; width: fit-content }
.dsh-eyes-settings .eyes-toggle input {
  appearance: none;
  cursor: pointer;
  margin: 0;
  padding: 3px;
  width: 32px;
  height: 18px;
  background: var(--subtle);
  border-radius: 12px;
  border: 0;
  box-sizing: border-box;
}
.dsh-eyes-settings .eyes-toggle input::before {
  content: "";
  display: block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
}
.dsh-eyes-settings .eyes-toggle input:checked { background: var(--accent) }
.dsh-eyes-settings .eyes-toggle input:checked::before { margin-left: auto }
.dsh-eyes-settings .eyes-row p, .dsh-eyes-settings .eyes-notice, .dsh-eyes-settings .eyes-optional {
  margin-top: 5px;
  color: var(--subtle);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.dsh-eyes-settings .eyes-notice:empty { display: none }
.dsh-eyes-settings .eyes-notice[data-tone=error] { color: var(--dsw-alias-state-error-primary, light-dark(#b42c38,#ff9c9c)) }
.dsh-eyes-settings form { border-top: 1px solid var(--line) }
.dsh-eyes-settings .eyes-button, .dsh-eyes-settings .eyes-input {
  box-sizing: border-box;
  min-height: 32px;
  padding: 5px 11px;
  border-radius: 6px;
  border: 1px solid var(--line);
  color: inherit;
  background: transparent;
  font: inherit;
}
.dsh-eyes-settings .eyes-button { cursor: pointer; flex: none; font-weight: 500 }
.dsh-eyes-settings .eyes-button[data-main] { background: var(--accent); color: #fff; border-color: transparent }
.dsh-eyes-settings .eyes-button:hover:enabled { border-color: var(--subtle); filter: brightness(1.08) }
.dsh-eyes-settings :disabled { opacity: .5; cursor: default }
.dsh-eyes-settings :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.dsh-eyes-settings .eyes-fields {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 12px;
  min-width: 0;
  border: none;
  padding: 0;
  margin: 0;
}
.dsh-eyes-settings .eyes-field { display: grid; gap: 5px; min-width: 0 }
.dsh-eyes-settings .eyes-field-wide { grid-column: 1/-1 }
.dsh-eyes-settings .eyes-input { width: 100%; background: var(--field); min-height: 35px }
.dsh-eyes-settings .eyes-optional { margin-left: 5px }
.dsh-eyes-settings .eyes-clear-key { display: flex; gap: 6px; align-items: center; grid-column: 1/-1 }
.dsh-eyes-settings .eyes-footer { justify-content: flex-end; margin-top: 14px }
@container eyes-settings (max-width: 390px) {
  .dsh-eyes-settings .eyes-row { flex-wrap: wrap }
  .dsh-eyes-settings .eyes-fields { grid-template-columns: minmax(0,1fr) }
}
`
    const errors = {
      'windows-required': '窗口预览当前支持 Windows。',
      'local-preview-required': '请从本机已登录的 DSH 桌面界面操作。',
      'electron-missing': '未找到桌宠的 Electron 运行环境。请先打开 dsh-pet。',
      'window-state-missing': '缺少 Windows 窗口检查组件。请使用包含该组件的插件包。',
      'preview-start-failed': '启动预览窗口失败。请重试。',
      'observation-disabled': '请先启用桌宠观察。',
      'invalid-observation-settings': '桌宠观察的设置值无效，请重试。',
      'observation-settings-unavailable': '无法保存桌宠观察设置，请重试。',
      'invalid-vision-endpoint': '请输入完整的 HTTPS /chat/completions 地址。本机接口也支持 HTTP。',
      'invalid-vision-settings': '请检查模型名和 API 密钥格式。',
      'settings-unavailable': '无法读取或保存视觉模型设置。',
    }

    const defaultStatusText = {
      ready: '使用 DSH 中的官方凭据，图片发往 api.deepseek.com。',
      'missing-key': '请在 DSH「设置 → 模型」配置 DeepSeek 官方 API 密钥，或使用自定义模型。',
      'custom-route': 'DSH 的 DeepSeek 路线使用自定义服务地址。请选择自定义模型。',
      'route-unavailable': 'DSH 的 DeepSeek 官方路线暂不可用。',
    }

    async function request(path, options = {}) {
      const response = await fetch(root + path, {
        method: options.body ? 'POST' : options.method,
        credentials: 'same-origin',
        headers: { 'X-DSH-Pet-Eyes': 'preview', 'Content-Type': 'application/json' },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        signal: options.signal,
      })
      const result = await response.json()
      if (!response.ok || !result.ok) throw new Error(errors[result.error] || '无法完成操作，请重试。')
      return result
    }

    function PreviewSettings() {
      const [pending, setPending] = useState(null)
      const [notice, setNotice] = useState(null)
      const [settings, setSettings] = useState(null)
      const [observation, setObservation] = useState(null)
      const [observationError, setObservationError] = useState('')
      const [mode, setMode] = useState('default')
      const [endpoint, setEndpoint] = useState('')
      const [model, setModel] = useState('')
      const [key, setKey] = useState('')
      const [editing, setEditing] = useState(false)
      const [clearKey, setClearKey] = useState(false)

      function receive(value) {
        setSettings(value)
        setMode(value.mode ?? (value.endpoint && value.model ? 'custom' : 'default'))
        setEndpoint(value.endpoint ?? '')
        setModel(value.model ?? '')
        setKey('')
        setClearKey(false)
      }

      useEffect(() => {
        const controller = new AbortController()
        request('/observation', { signal: controller.signal })
          .then(setObservation)
          .catch((error) => {
            if (!controller.signal.aborted) setObservationError(error.message)
          })
        request('/vision', { signal: controller.signal })
          .then((result) => receive(result.settings))
          .catch((error) => {
            if (!controller.signal.aborted) setNotice({ section: 'model', tone: 'error', text: error.message })
          })
        return () => controller.abort()
      }, [])

      async function updateObservation(body) {
        setPending('observation')
        setNotice(null)
        try {
          const result = await request('/observation', { body })
          setObservation(result)
        } catch (error) {
          setNotice({ section: 'preview', tone: 'error', text: error.message })
        } finally {
          setPending(null)
        }
      }

      async function openPreview() {
        setPending('preview')
        setNotice(null)
        try {
          await request('/preview', { method: 'POST' })
        } catch (error) {
          setNotice({ section: 'preview', tone: 'error', text: error.message })
        } finally {
          setPending(null)
        }
      }

      async function save(event) {
        event.preventDefault()
        if (!editing || !changed || pending) return
        setPending('save')
        setNotice(null)
        try {
          const body = mode === 'default'
            ? { mode }
            : { mode, endpoint, model, apiKey: key, clearKey: sameEndpoint && clearKey }
          const result = await request('/vision', { body })
          receive(result.settings)
          setEditing(false)
        } catch (error) {
          setNotice({ section: 'model', tone: 'error', text: error.message })
        } finally {
          setPending(null)
        }
      }

      const enabled = observation?.enabled === true
      const savedMode = settings?.mode
      const sameEndpoint = endpoint.trim() === settings?.endpoint
      const current = savedMode === 'custom' ? settings : settings?.defaultModel
      const active = current?.model && URL.canParse(current.endpoint)
      const summary = !settings ? (notice?.section === 'model' ? '设置不可用' : '正在读取…')
        : active && (savedMode === 'custom' || current.status === 'ready')
          ? current.model + ' · ' + new URL(current.endpoint).host
          : defaultStatusText[current?.status] || '请先配置支持图片的模型。'
      const changed = mode !== savedMode || (mode === 'custom' &&
        (!sameEndpoint || model.trim() !== settings?.model || key.trim() || clearKey))

      function feedback(section) {
        const current = notice?.section === section ? notice : null
        const message = current?.text || (section === 'preview' ? observationError : '')
        return message && h('p', { className: 'eyes-notice', role: 'alert', 'data-tone': 'error' }, message)
      }

      function cancel() {
        receive(settings)
        setEditing(false)
        setNotice(null)
      }

      return h('section', { className: 'dsh-eyes-settings', 'aria-label': '桌宠观察' },
        h('style', null, styles),
        h('div', { className: 'eyes-row' },
          h('div', null,
            h('label', { className: 'eyes-toggle' },
              h('input', {
                type: 'checkbox', role: 'switch', checked: enabled,
                disabled: !observation || pending !== null,
                onChange: (event) => updateObservation({ enabled: event.target.checked }),
              }),
              '启用桌宠观察',
            ),
            h('p', null, enabled ? '选窗、陪看偏好和快捷键都在观察窗中。' : '开启后可在本机预览，不会自动发图。'),
            feedback('preview'),
          ),
          h('button', {
            type: 'button', className: 'eyes-button', 'data-main': '',
            disabled: !enabled || pending !== null, onClick: openPreview,
          }, pending === 'preview' ? '正在打开…' : '打开观察窗'),
        ),
        h('form', { onSubmit: save, 'aria-label': '视觉模型' },
          h('div', { className: 'eyes-row' },
            h('div', null,
              h('h2', null, '视觉模型'),
              h('p', { title: current?.endpoint }, summary),
            ),
            !editing && h('button', {
              type: 'button', className: 'eyes-button', disabled: !settings || pending !== null,
              onClick: () => { setEditing(true); setNotice(null) },
            }, '更改'),
          ),
          editing && h('fieldset', { className: 'eyes-fields', disabled: pending !== null },
            h('label', { className: 'eyes-field eyes-field-wide' }, '模型来源',
              h('select', { className: 'eyes-input', value: mode, onChange: (e) => { setMode(e.target.value); setNotice(null) } },
                h('option', { value: 'default' }, '使用 DSH 的 DeepSeek'),
                h('option', { value: 'custom' }, '自定义模型（OpenAI 兼容）'),
              ),
            ),
            mode === 'default'
              ? h('p', { className: 'eyes-notice eyes-field-wide' }, defaultStatusText[settings.defaultModel?.status])
              : h('div', { className: 'eyes-fields eyes-field-wide' },
                  h('label', { className: 'eyes-field eyes-field-wide' }, '请求地址',
                    h('input', {
                      required: true, type: 'url', className: 'eyes-input', value: endpoint,
                      onChange: (e) => setEndpoint(e.target.value), placeholder: 'https://example.com/v1/chat/completions',
                    })),
                  h('label', { className: 'eyes-field' }, '模型名称',
                    h('input', {
                      required: true, className: 'eyes-input', value: model,
                      onChange: (e) => setModel(e.target.value), placeholder: '例如 deepseek-flash',
                    })),
                  h('label', { className: 'eyes-field' },
                    h('span', null, 'API 密钥', h('span', { className: 'eyes-optional' }, '按服务商需要')),
                    h('input', {
                      type: 'password', className: 'eyes-input', value: key, autoComplete: 'new-password',
                      placeholder: sameEndpoint && settings?.hasApiKey ? '留空保留原密钥' : '按服务商要求填写',
                      onChange: (e) => setKey(e.target.value),
                    })),
                  sameEndpoint && settings?.hasApiKey && h('label', { className: 'eyes-clear-key eyes-field-wide' },
                    h('input', { type: 'checkbox', checked: clearKey, onChange: (e) => setClearKey(e.target.checked) }),
                    '清除已保存的密钥',
                  ),
              ),
          ),
          feedback('model'),
          editing && h('div', { className: 'eyes-footer' },
            h('button', { type: 'button', className: 'eyes-button', disabled: pending !== null, onClick: cancel }, '取消'),
            h('button', {
              type: 'submit', className: 'eyes-button', 'data-main': '', disabled: pending !== null || !changed,
            }, pending === 'save' ? '正在保存…' : '保存模型'),
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', function* () {
          yield ctx.slots.register({
            name: 'settings.section',
            id: 'dsh-pet-eyes-preview',
            order: 41,
            label: () => '桌宠观察',
          }, PreviewSettings)
        })
      },
    }
  },
})
