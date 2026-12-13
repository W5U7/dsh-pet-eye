import { analyzeWindow, modelErrors, validJpeg, visionDestination } from './vision.js'

const intervalMs = 1600
export const defaultRequestIntervalMs = 60_000

export function createObserver({
  preview, resolve, pet, petId, manualActive, enabled,
  getRequestIntervalMs = () => defaultRequestIntervalMs,
  getCompareFrames = () => false,
}) {
  let session = null
  let focus = null
  let active = null
  let timer = null

  function cancelPending() {
    active?.abort()
  }

  function setFocus(next) {
    if (focus === next) return
    focus = next
    clearTimeout(timer)
    cancelPending()
    if (focus && !active) timer = setTimeout(tick, 0)
  }

  function stop() {
    setFocus(null)
    session = null
  }

  function update(event) {
    if (!enabled()) return
    if (event.state === 'stopped') {
      if (session?.id === event.session) stop()
      return
    }
    if (session?.id !== event.session) {
      setFocus(null)
      session = { id: event.session, lastRequest: null, sentFrame: null }
    }
    setFocus(event.state === 'active' ? event.focus : null)
  }

  async function tick() {
    const expectedFocus = focus
    const current = session
    if (!expectedFocus || !current) return

    const controller = new AbortController()
    const { signal } = controller
    const compareFrames = getCompareFrames()
    active = controller
    let finish
    let replyText
    let replyAt
    const canContinue = () => !signal.aborted && !manualActive() && enabled() && compareFrames === getCompareFrames()
    const requestDue = () => current.lastRequest === null
      || performance.now() - current.lastRequest >= getRequestIntervalMs()

    async function stillForeground() {
      return canContinue() && (await preview.confirmObservation(expectedFocus, signal)).ok && canContinue()
    }

    try {
      if (!canContinue()) return
      const frame = await preview.sampleObservation(expectedFocus, {
        sendImage: requestDue(), sentFrame: current.sentFrame, compareFrames,
      }, signal)
      if (!canContinue() || !frame.ok || typeof frame.frameId !== 'string' || !validJpeg(frame.jpeg)) return
      const matchesScope = (scope) => scope?.session === current.id && scope.focus === expectedFocus
      if (!matchesScope(frame.scope)) return
      const beforeJpeg = compareFrames ? frame.beforeJpeg : undefined
      if (compareFrames && (!validJpeg(beforeJpeg) || !matchesScope(frame.beforeScope))) return
      const { settings } = await resolve()
      const destination = visionDestination(settings)
      if (!destination
        || destination.endpoint !== frame.destination?.endpoint
        || destination.model !== frame.destination?.model) return
      if (!(await stillForeground()) || !requestDue()) return

      current.lastRequest = performance.now()
      current.sentFrame = frame.frameId
      finish = preview.beginObservation(frame.frameId, 'continuous')
      const result = await analyzeWindow(settings, frame.jpeg, signal, beforeJpeg)
      if (!canContinue()) return
      replyAt = Date.now()
      if (!result.ok) {
        finish('error', modelErrors[result.error] || modelErrors['model-failed'], replyAt)
        return
      }
      replyText = result.text
      if (!(await stillForeground())) return

      finish('received', replyText, replyAt)
      const displayed = await pet.say(petId, replyText, signal)
      if (!canContinue()) return
      finish(displayed.ok ? 'reply' : 'not-delivered', replyText, replyAt)
    } catch {
      if (!signal.aborted) {
        const message = replyText || '这次无法完成观察，请确认桌宠和视觉模型已就绪。'
        finish?.(replyText ? 'not-delivered' : 'error', message, replyAt)
      }
    } finally {
      finish?.('cancelled')
      active = null
      if (focus) timer = setTimeout(tick, focus === expectedFocus ? intervalMs : 0)
    }
  }

  return { update, stop, cancelPending }
}
