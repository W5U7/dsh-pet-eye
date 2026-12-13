import { analyzeWindow, modelErrors, validJpeg, visionDestination } from './vision.js'

const captureErrors = {
  closed: '窗口已关闭，请重新选择。',
  minimized: '窗口已最小化，请恢复后再试。若刚选中此窗口，请重新选择。',
  'selection-required': '请先在观察窗中选择窗口并确认本机快照。',
  'capture-unavailable': '未能无边框采集所选窗口，请重试或选择其他窗口。',
  'stale-snapshot': '快照或图片接收方已改变，请重新确认后再发送。',
  'image-too-large': '快照过大，请缩小窗口并刷新快照。',
  unavailable: '未能取得所选窗口的画面，请重试。',
}

const visionErrors = {
  'missing-key': '请在 DSH「设置 → 模型」配置 DeepSeek 官方 API 密钥，或切换到自定义模型。',
  'route-unavailable': 'DSH 的 DeepSeek 官方路线暂不可用，请检查模型设置或切换到自定义模型。',
  'custom-route': 'DSH 的 DeepSeek 路线指向自定义服务。请在「桌宠观察」里指定自定义模型。',
  'custom-unconfigured': '请在「桌宠观察」里保存自定义视觉模型。',
}

export function createLook({ resolve, preview, pet }) {
  let active = null

  async function run(petId, key, snapshotId) {
    if (!snapshotId) {
      await preview.notify(captureErrors['selection-required'], true)
      return
    }
    if (active) {
      void preview.notify('正在分析上一张截图，请稍等。', true)
      return
    }
    const controller = new AbortController()
    active = controller
    const { signal } = controller
    let finish
    let replyText
    let replyAt

    async function inform(message, reveal = true) {
      if (signal.aborted) return null
      return preview.notify(message, reveal)
    }

    try {
      const { settings, error } = await resolve()
      const destination = visionDestination(settings)
      if (!destination) {
        await inform(visionErrors[error] || visionErrors['custom-unconfigured'])
        return
      }
      if (await pet.isBusy(petId, signal)) {
        await inform('桌宠目前被占用，请等它空闲后再试。')
        return
      }

      const captured = await preview.capture(key, destination, signal, snapshotId)
      if (signal.aborted) return
      if (captured.reason === 'confirmation-required') {
        await inform('原窗口已失效，请重新选择。')
        return captured
      }
      const jpeg = captured.jpeg
      if (!captured.ok || !validJpeg(jpeg)) {
        await inform(captureErrors[captured.reason] || captureErrors.unavailable)
        return
      }

      const waiting = await inform('正在准备这张快照…', false)
      if (!waiting?.ok || signal.aborted) return
      const confirmed = await preview.confirmCapture(captured.key, signal)
      if (signal.aborted) return
      if (!confirmed.ok) {
        await inform('未能确认观察窗口，未发送图片。请重新选择。')
        return confirmed
      }
      finish = preview.beginObservation(captured.frameId, 'manual')
      const result = await analyzeWindow(settings, jpeg, signal)
      if (signal.aborted) return
      replyAt = Date.now()
      if (!result.ok) {
        const message = modelErrors[result.error] || modelErrors['model-failed']
        finish('error', message, replyAt)
        await inform('')
        return
      }

      replyText = result.text
      finish('received', replyText, replyAt)
      const displayed = await pet.say(petId, replyText, signal)
      if (signal.aborted) return
      finish(displayed.ok ? 'reply' : 'not-delivered', replyText, replyAt)
      if (displayed.ok) {
        await inform('', false)
      } else if (['locked', 'lock-required', 'lock-lost'].includes(displayed.reason)) {
        await inform('桌宠目前被占用，稍后可以再点「看一下」。')
      } else {
        await inform('桌宠暂时无法显示气泡，请确认它在桌面上。')
      }
    } catch {
      const message = '这次无法完成观察，请确认桌宠和视觉模型已就绪。'
      if (!signal.aborted) finish?.(replyText ? 'not-delivered' : 'error', replyText || message, replyAt)
      await inform(message)
    } finally {
      finish?.('cancelled')
      if (active === controller) active = null
    }
  }

  function cancel() {
    active?.abort()
  }

  return { run, cancel, isActive: () => active !== null }
}
