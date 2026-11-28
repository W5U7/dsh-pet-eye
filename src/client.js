window.__ModuleLoader__.load({
  id: 'dsh-pet-eyes',
  factory(require) {
    const { createElement: h, useEffect, useState } = require('react')
    const root = '/dsh-pet-eyes'
    const styles = `
.dsh-eyes-settings {
  --eyes-ink: var(--dsw-alias-label-primary, #eef2f8);
  --eyes-muted: var(--dsw-alias-label-secondary, #a8b4c7);
  --eyes-surface: var(--dsw-alias-bg-layer-1, #131a26);
  --eyes-input: var(--dsw-alias-bg-layer-2, #101621);
  --eyes-border: var(--dsw-alias-border-l2, #303b4d);
  --eyes-accent: var(--dsw-alias-state-business-primary, #6c9fff);
  --eyes-success: var(--dsw-alias-state-success-primary, #6cccaa);
  --eyes-error: var(--dsw-alias-state-error-primary, #fa909f);
  container: eyes-settings / inline-size;
  display: grid;
  gap: 14px;
  width: 100%;
  max-width: 620px;
  color: var(--eyes-ink);
  font-size: 13px;
  line-height: 1.55;
}
.dsh-eyes-settings .eyes-card {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--eyes-border);
  border-radius: 12px;
  background: var(--eyes-surface);
}
.dsh-eyes-settings .eyes-preview {
  border-color: color-mix(in srgb, var(--eyes-accent) 30%, var(--eyes-border));
  background: linear-gradient(115deg,
    color-mix(in srgb, var(--eyes-accent) 12%, var(--eyes-surface)),
    var(--eyes-surface) 76%);
}
.dsh-eyes-settings .eyes-preview-main,
.dsh-eyes-settings .eyes-model-heading,
.dsh-eyes-settings .eyes-form-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.dsh-eyes-settings .eyes-preview-main > div {
  min-width: 0;
}
.dsh-eyes-settings .eyes-observation-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  color: var(--eyes-ink);
  font-weight: 600;
  cursor: pointer;
}
.dsh-eyes-settings .eyes-observation-toggle:has(input:disabled) {
  color: var(--eyes-muted);
  cursor: default;
}
.dsh-eyes-settings .eyes-observation-toggle input {
  appearance: none;
  flex: none;
  width: 32px;
  height: 18px;
  margin: 0;
  padding: 2px;
  border: 1px solid var(--eyes-border);
  border-radius: 999px;
  background: var(--eyes-input);
  cursor: inherit;
}
.dsh-eyes-settings .eyes-observation-toggle input::before {
  display: block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--eyes-muted);
  content: "";
}
.dsh-eyes-settings .eyes-observation-toggle input:checked {
  border-color: var(--dsw-alias-button-info-fill, #326bce);
  background: var(--dsw-alias-button-info-fill, #326bce);
}
.dsh-eyes-settings .eyes-observation-toggle input:checked::before {
  margin-left: auto;
  background: #fff;
}
.dsh-eyes-settings .eyes-request-interval {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--eyes-border);
}
.dsh-eyes-settings .eyes-request-interval label {
  font-weight: 600;
}
.dsh-eyes-settings .eyes-request-interval .eyes-input {
  width: auto;
  min-width: 115px;
}
.dsh-eyes-settings .eyes-heading {
  margin: 0;
  color: var(--eyes-ink);
  font-size: 16px;
  line-height: 1.35;
  font-weight: 650;
}
.dsh-eyes-settings .eyes-description {
  margin: 5px 0 0;
  color: var(--eyes-muted);
}
.dsh-eyes-settings .eyes-model-status {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border: 1px solid var(--eyes-border);
  border-radius: 999px;
  color: var(--eyes-muted);
  font-size: 11px;
  white-space: nowrap;
}
.dsh-eyes-settings .eyes-model-status::before {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  content: "";
}
.dsh-eyes-settings .eyes-model-status[data-tone="success"] {
  color: var(--eyes-success);
}
.dsh-eyes-settings .eyes-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  margin-top: 15px;
}
.dsh-eyes-settings .eyes-field {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 5px;
  font-weight: 550;
}
.dsh-eyes-settings .eyes-field-wide {
  grid-column: 1 / -1;
}
.dsh-eyes-settings .eyes-optional {
  margin-left: 6px;
  color: var(--eyes-muted);
  font-size: 11px;
  font-weight: 400;
}
.dsh-eyes-settings .eyes-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 6px 10px;
  border: 1px solid var(--eyes-border);
  border-radius: 7px;
  background: var(--eyes-input);
  color: var(--eyes-ink);
  font: inherit;
  font-weight: 400;
}
.dsh-eyes-settings .eyes-input::placeholder {
  color: var(--eyes-muted);
  opacity: .8;
}
.dsh-eyes-settings .eyes-input:focus {
  border-color: var(--eyes-accent);
}
.dsh-eyes-settings .eyes-clear-key {
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 6px;
  color: var(--eyes-muted);
  font-size: 12px;
}
.dsh-eyes-settings .eyes-clear-key input {
  margin: 0;
  accent-color: var(--eyes-accent);
}
.dsh-eyes-settings .eyes-form-footer {
  min-height: 36px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--eyes-border);
}
.dsh-eyes-settings .eyes-button {
  appearance: none;
  flex: none;
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid var(--eyes-border);
  border-radius: 7px;
  background: transparent;
  color: var(--eyes-ink);
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-eyes-settings .eyes-button:hover:not(:disabled) {
  border-color: var(--eyes-accent);
  background: color-mix(in srgb, var(--eyes-accent) 11%, var(--eyes-surface));
}
.dsh-eyes-settings .eyes-button-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-info-fill, #326bce);
  color: #fff;
}
.dsh-eyes-settings .eyes-button-primary:hover:not(:disabled) {
  border-color: transparent;
  background: var(--dsw-alias-button-info-hover, #285bb9);
}
.dsh-eyes-settings .eyes-button:disabled {
  opacity: .58;
  cursor: default;
}
.dsh-eyes-settings :where(.eyes-button, .eyes-input, .eyes-clear-key input, .eyes-observation-toggle input):focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--eyes-accent));
  outline-offset: 2px;
}
.dsh-eyes-settings .eyes-notice {
  min-width: 0;
  margin: 0;
  color: var(--eyes-muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.dsh-eyes-settings .eyes-notice[data-tone="error"] {
  color: var(--eyes-error);
}
.dsh-eyes-settings .eyes-notice[data-tone="success"] {
  color: var(--eyes-success);
}
.dsh-eyes-settings .eyes-preview .eyes-notice:not(:empty) {
  margin-top: 8px;
}

.dsh-eyes-settings .eyes-mode-options {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
  padding: 0;
  margin: 16px 0 0;
  border: 0;
}
.dsh-eyes-settings .eyes-mode-options legend {
  margin-bottom: 6px;
  padding: 0;
  font-weight: 550;
}
.dsh-eyes-settings .eyes-mode-option {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 8px 10px;
  border: 1px solid var(--eyes-border);
  border-radius: 7px;
  background: var(--eyes-input);
  cursor: pointer;
}
.dsh-eyes-settings .eyes-mode-option:hover,
.dsh-eyes-settings .eyes-mode-option:focus-within {
  border-color: var(--eyes-accent);
}
.dsh-eyes-settings .eyes-mode-option[data-selected="true"] {
  border-color: color-mix(in srgb, var(--eyes-accent) 65%, var(--eyes-border));
  background: color-mix(in srgb, var(--eyes-accent) 10%, var(--eyes-input));
}
.dsh-eyes-settings .eyes-mode-option input {
  flex: none;
  margin: 4px 0 0;
  accent-color: var(--eyes-accent);
}
.dsh-eyes-settings .eyes-mode-option strong,
.dsh-eyes-settings .eyes-mode-option small {
  display: block;
}
.dsh-eyes-settings .eyes-mode-option small {
  color: var(--eyes-muted);
  font-size: 11px;
}
.dsh-eyes-settings .eyes-model-details {
  display: grid;
  gap: 3px;
  margin-top: 12px;
  padding: 9px 11px;
  border: 1px solid var(--eyes-border);
  border-radius: 7px;
  background: var(--eyes-input);
}
.dsh-eyes-settings .eyes-model-details .eyes-description {
  margin-top: 0;
}
@container eyes-settings (max-width: 430px) {
  .dsh-eyes-settings .eyes-preview-main {
    flex-wrap: wrap;
  }
  .dsh-eyes-settings .eyes-fields,
  .dsh-eyes-settings .eyes-mode-options {
    grid-template-columns: minmax(0, 1fr);
  }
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
      ready: '已找到 DSH 的官方 API 凭据。单帧会发送到 api.deepseek.com。',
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
      const [clearKey, setClearKey] = useState(false)

      function receive(value) {
        setSettings(value)
        setMode(value.mode ?? (value.endpoint && value.model ? 'custom' : 'default'))
        setEndpoint(value.endpoint)
        setModel(value.model)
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
          if (body.requestIntervalMs !== undefined) {
            setNotice({ section: 'preview', tone: 'success', text: '模型请求间隔已保存。' })
          } else if (body.compareFrames !== undefined) {
            setNotice({ section: 'preview', tone: 'success', text: '画面对比设置已保存。' })
          }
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
          setNotice({ section: 'preview', tone: 'success', text: '本机预览窗口已打开。' })
        } catch (error) {
          setNotice({ section: 'preview', tone: 'error', text: error.message })
        } finally {
          setPending(null)
        }
      }

      async function save(event) {
        event.preventDefault()
        setPending('save')
        setNotice(null)
        try {
          const body = mode === 'default'
            ? { mode }
            : { mode, endpoint, model, apiKey: key, clearKey }
          const result = await request('/vision', { body })
          receive(result.settings)
          setNotice({ section: 'model', tone: 'success', text: '视觉模型已保存。' })
        } catch (error) {
          setNotice({ section: 'model', tone: 'error', text: error.message })
        } finally {
          setPending(null)
        }
      }

      const enabled = observation?.enabled === true
      const savedMode = settings?.mode
      const configured = savedMode === 'custom'
        ? Boolean(settings.endpoint && settings.model)
        : settings?.defaultModel?.status === 'ready'
      const modelStatus = savedMode === 'custom' ? '当前 · 自定义模型'
        : savedMode === 'default' ? '当前 · 默认 DeepSeek'
          : notice?.section === 'model' && notice.tone === 'error' ? '读取失败' : '读取中'

      function feedback(section) {
        const current = notice?.section === section ? notice : null
        let message = current?.text
        if (section === 'preview' && !current) message = observationError
        if (section === 'model' && !message && savedMode && savedMode !== mode) {
          message = '保存后切换模型来源。'
        }
        const tone = current?.tone || (section === 'preview' && observationError ? 'error' : undefined)
        return h('p', { className: 'eyes-notice', role: 'status', 'data-tone': tone }, message)
      }

      function modeOption(value, title, detail) {
        return h('label', { className: 'eyes-mode-option', 'data-selected': mode === value },
          h('input', {
            type: 'radio',
            name: 'dsh-eyes-vision-mode',
            value,
            checked: mode === value,
            onChange: () => {
              setMode(value)
              setNotice(null)
            },
          }),
          h('span', null, h('strong', null, title), h('small', null, detail)),
        )
      }

      const defaultDetails = h('div', { className: 'eyes-model-details' },
        h('strong', null, settings?.defaultModel?.model ?? 'deepseek-flash'),
        h('p', { className: 'eyes-description' },
          defaultStatusText[settings?.defaultModel?.status] || '正在读取 DSH 的 DeepSeek 配置。'),
      )

      return h('section', { className: 'dsh-eyes-settings', 'aria-label': '桌宠观察' },
        h('style', null, styles),
        h('section', { className: 'eyes-card eyes-preview', 'aria-labelledby': 'dsh-eyes-preview-title' },
          h('div', { className: 'eyes-preview-main' },
            h('div', null,
              h('h2', { className: 'eyes-heading', id: 'dsh-eyes-preview-title' }, '窗口预览'),
              h('p', { className: 'eyes-description', id: 'dsh-eyes-observation-description' },
                '开启后可选择要观察的窗口。发起分析时会将所选窗口的画面发送给当前视觉模型。'),
              h('label', { className: 'eyes-observation-toggle' },
                h('input', {
                  type: 'checkbox', role: 'switch', checked: enabled,
                  disabled: !observation || pending !== null,
                  onChange: (event) => updateObservation({ enabled: event.target.checked }),
                  'aria-describedby': 'dsh-eyes-observation-description',
                }),
                '启用桌宠观察',
              ),
            ),
            h('button', {
              type: 'button', className: 'eyes-button eyes-button-primary',
              disabled: !enabled || pending !== null, onClick: openPreview,
            }, pending === 'preview' ? '正在打开…' : '打开窗口预览'),
          ),
          h('div', null,
            h('p', { className: 'eyes-description' },
              '上次观察未手动停止时，重启 DSH 或重新打开目标窗口后会自动接着观察。'),
            observation?.targetTitle && h('p', { className: 'eyes-description' }, '已记住 · ' + observation.targetTitle),
          ),
          h('div', { className: 'eyes-request-interval' },
            h('div', null,
              h('label', { htmlFor: 'dsh-eyes-request-interval' }, '模型请求间隔'),
              h('p', { className: 'eyes-description', id: 'dsh-eyes-request-interval-description' },
                '连续观察时，两次模型请求的最短间隔。'),
            ),
            h('select', {
              id: 'dsh-eyes-request-interval',
              className: 'eyes-input',
              'aria-describedby': 'dsh-eyes-request-interval-description',
              disabled: !observation || pending !== null,
              value: observation?.requestIntervalMs ?? '',
              onChange: (event) => updateObservation({ requestIntervalMs: Number(event.target.value) }),
            },
            (observation?.requestIntervalsMs ?? []).map((interval) => {
              const duration = interval < 60_000 ? (interval / 1000) + ' 秒' : (interval / 60_000) + ' 分钟'
              const label = interval === observation.defaultRequestIntervalMs ? duration + '（默认）' : duration
              return h('option', { key: interval, value: interval }, label)
            })),
          ),
          h('div', null,
            h('label', { className: 'eyes-observation-toggle' },
              h('input', {
                type: 'checkbox', role: 'switch', checked: observation?.compareFrames === true,
                disabled: !observation || pending !== null,
                onChange: (event) => updateObservation({ compareFrames: event.target.checked }),
                'aria-describedby': 'dsh-eyes-compare-description',
              }),
              '对比前后画面',
            ),
            h('p', { className: 'eyes-description', id: 'dsh-eyes-compare-description' },
              '开启后，连续观察每次分析会把所选窗口的前后两帧发给当前模型。'),
          ),
          feedback('preview'),
        ),
        h('form', { className: 'eyes-card', onSubmit: save, 'aria-labelledby': 'dsh-eyes-model-title' },
          h('div', { className: 'eyes-model-heading' },
            h('h2', { className: 'eyes-heading', id: 'dsh-eyes-model-title' }, '视觉模型'),
            h('span', { className: 'eyes-model-status', 'data-tone': configured ? 'success' : undefined }, modelStatus),
          ),
          h('fieldset', { className: 'eyes-mode-options', disabled: pending !== null },
            h('legend', null, '模型来源'),
            modeOption('default', '使用默认 DeepSeek', '复用 DSH 的 DeepSeek 官方配置'),
            modeOption('custom', '自定义模型', '填写支持图片的 OpenAI 兼容接口'),
          ),
          mode === 'default' ? defaultDetails : h('div', { className: 'eyes-fields' },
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
                placeholder: settings?.hasApiKey ? '已保存，留空保留原密钥' : '',
                onChange: (e) => setKey(e.target.value),
              })),
            settings?.hasApiKey && h('label', { className: 'eyes-clear-key eyes-field-wide' },
              h('input', { type: 'checkbox', checked: clearKey, onChange: (e) => setClearKey(e.target.checked) }),
              '清除已保存的密钥',
            ),
          ),
          h('div', { className: 'eyes-form-footer' },
            feedback('model'),
            h('button', {
              className: 'eyes-button', type: 'submit',
              disabled: pending !== null || (mode === 'default' && savedMode === 'default'),
            }, pending === 'save' ? '正在保存…' : '保存模型设置'),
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
