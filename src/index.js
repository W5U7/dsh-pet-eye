import { randomBytes } from 'node:crypto'
import { checkPet } from './pet-client.js'
import { createPetActions } from './pet-menu.js'
import { createPreviewLauncher } from './preview-launcher.js'
import { createLook } from './look.js'
import { createObserver, defaultRequestIntervalMs } from './observe.js'
import { describeVision, resolveVision, saveVision, visionDestination } from './vision.js'

export const name = 'dsh-pet-eyes'
export const inject = ['webServer', 'connection', 'credentials']

const routePrefix = '/dsh-pet-eyes'
const settingsBodyLimit = 8192
const observationSlot = 'dsh-pet-eyes/observation'
const controlSlot = 'dsh-pet-eyes/control-channel'
const bindingKeyPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const restoreIntervalMs = 3000
const observationActions = new Map([
  ['开始观察', 'start'],
  ['停止观察', 'stop'],
  ['观察状态', 'status'],
  ['更换观察窗口', 'choose'],
  ['打开窗口预览', 'preview'],
  ['看一下', 'look'],
])
const confirmationMessage = '需要重新确认。请在桌宠菜单选择「更换观察窗口」。'
const observationActionErrors = {
  'selection-required': '请先通过「打开窗口预览」选择要观察的窗口。',
  'vision-required': '请先在 DSH「桌宠观察」中配置视觉模型。',
  'capture-unavailable': '未能采集目标窗口，请重新预览或更换窗口。',
  closed: '目标窗口已关闭，请打开窗口预览重新选择。',
  minimized: '目标窗口已最小化，请恢复后再开始观察。',
  paused: '本次启动已中止，可查看当前观察状态。',
  waiting: '还没找到目标窗口。打开后再试。',
  'confirmation-required': confirmationMessage,
}
const requestIntervalsMs = [10_000, defaultRequestIntervalMs, 120_000, 300_000, 600_000, 1_200_000, 1_800_000]

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

function isLoopback(address = '') {
  return address === '::1' || /^(?:::ffff:)?127(?:\.\d{1,3}){3}$/i.test(address)
}

function allowOnly(request, response, methods) {
  if (methods.includes(request.method)) return true
  response.setHeader('Allow', methods.join(', '))
  sendJson(response, 405, { error: 'method-not-allowed' })
  return false
}

async function readSettingsBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size <= settingsBodyLimit) chunks.push(chunk)
  }
  if (size > settingsBodyLimit) return null
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

function normalizeTarget(value) {
  if (typeof value?.title !== 'string' || !value.title.trim()) return null
  const key = typeof value.key === 'string' && bindingKeyPattern.test(value.key) ? value.key : null
  return { title: value.title, key }
}

function describeObservation(action, result) {
  if (!result.ok) {
    return observationActionErrors[result.reason] ?? '暂时无法操作桌宠观察，请重试。'
  }
  const showTitle = action === 'status'
  const name = result.title?.replace(/\s+/g, ' ').trim().slice(0, 80)
  const title = name ? '「' + name + '」' : '所选窗口'
  if (result.state === 'active') return showTitle ? '正在观察' + title + '。' : '开始观察啦。'
  if (result.state === 'paused') return showTitle ? '观察已暂停，切回' + title + '后继续。' : '切回选中的窗口就开始观察。'
  if (result.state === 'waiting') return showTitle ? '等待目标窗口：' + title + '。' : '等目标窗口打开后就开始观察。'
  if (result.state === 'confirmation-required') return confirmationMessage
  if (result.state === 'vision-required') return observationActionErrors['vision-required']
  if (result.state === 'unavailable') return '暂时无法恢复观察，请打开窗口预览检查。'
  if (result.state === 'idle') return showTitle ? '观察已停止。已选窗口为' + title + '。' : '已停止观察。'
  if (action === 'stop') return '当前没有在观察。'
  return observationActionErrors['selection-required']
}

export function apply(ctx, config = {}) {
  const petId = typeof config.petId === 'string' ? config.petId.trim() || 'main' : 'main'
  const getOrigin = () => ctx.webServer.getOrigin()
  const pet = createPetActions(getOrigin)
  const { credentials } = ctx
  let stopMenu = null
  let disposed = false
  let restoreTimer = null
  let restoreAttempt = null
  let restoreState = null
  let observationSession = null
  let pendingStop = null
  let stopVersion = 0
  let pendingWrite = Promise.resolve()
  const preferences = {
    enabled: false, observing: false, target: null, confirmationRequired: false,
    requestIntervalMs: defaultRequestIntervalMs, compareFrames: false,
  }
  const loadObservationSettings = Promise.resolve().then(() => credentials.readRecord(observationSlot))
    .then((record) => {
      const saved = record?.kind === 'grant' ? record.payload : null
      preferences.enabled = saved?.enabled === true
      preferences.observing = saved?.observing === true
      preferences.confirmationRequired = saved?.confirmationRequired === true
      preferences.target = normalizeTarget(saved?.target)
      if (preferences.target && !preferences.target.key) {
        preferences.observing = false
        preferences.confirmationRequired = true
      }
      if (requestIntervalsMs.includes(saved?.requestIntervalMs)) preferences.requestIntervalMs = saved.requestIntervalMs
      preferences.compareFrames = saved?.compareFrames === true
    }).catch(() => {})
  const resolve = () => resolveVision(ctx)
  let controlToken
  function getControlToken() {
    controlToken ??= (async () => {
      let token
      await credentials.modifyRecord(controlSlot, (record) => {
        const previous = record?.kind === 'grant' ? record.payload?.token : null
        token = typeof previous === 'string' && /^[a-f0-9]{64}$/.test(previous)
          ? previous : randomBytes(32).toString('hex')
        return { kind: 'grant', payload: { token } }
      })
      return token
    })().catch((error) => {
      controlToken = null
      throw error
    })
    return controlToken
  }
  const preview = createPreviewLauncher({
    getToken: getControlToken,
    onTargetLost: (key) => {
      if (disposed || !stopMenu || !key || key !== preferences.target?.key) return
      requireConfirmation()
    },
    onClose: () => {
      look.cancel()
      observer.stop()
      observationSession = null
      scheduleRestore()
    },
    onObservation: updateObservation,
    onPreference: (event) => {
      if (!stopMenu || disposed || pendingStop) return
      if (event.observing === true && (!event.session || event.session !== observationSession)) return
      void rememberObservation(event).catch(() => preview.notify('无法保存观察状态，请重试。'))
    },
  })
  const look = createLook({ resolve, preview, pet })
  const observer = createObserver({
    resolve, preview, pet, petId,
    manualActive: look.isActive,
    enabled: () => Boolean(stopMenu),
    getRequestIntervalMs: () => preferences.requestIntervalMs,
    getCompareFrames: () => preferences.compareFrames,
  })

  function savePreferences(patch) {
    Object.assign(preferences, patch)
    const snapshot = { ...preferences }
    const write = pendingWrite.then(() => credentials.modifyRecord(observationSlot, (current) => ({
      kind: 'grant',
      payload: { ...(current?.kind === 'grant' ? current.payload : {}), ...snapshot },
    })))
    pendingWrite = write.catch(() => {})
    return write
  }

  function rememberObservation(value) {
    const patch = {}
    if (Object.hasOwn(value, 'target')) {
      patch.target = normalizeTarget(value.target)
      look.cancel()
    }
    if (typeof value.observing === 'boolean') {
      patch.observing = value.observing
      patch.confirmationRequired = false
    }
    if (value.observing === false) {
      cancelRestore()
      look.cancel()
    }
    if (!Object.keys(patch).length) return Promise.resolve()
    const saving = savePreferences(patch)
    scheduleRestore()
    return saving
  }

  function cancelRestore() {
    clearTimeout(restoreTimer)
    restoreTimer = null
    restoreAttempt?.abort()
    restoreAttempt = null
    restoreState = null
  }

  function requireConfirmation() {
    cancelRestore()
    look.cancel()
    observer.stop()
    void savePreferences({ observing: false, confirmationRequired: true })
      .catch(() => preview.notify('无法保存观察状态，请重试。'))
  }

  function canRestore() {
    return Boolean(stopMenu && preferences.observing && preferences.target?.key && !preferences.confirmationRequired && !observationSession)
  }

  function scheduleRestore(delay = 0) {
    if (!canRestore()) return
    restoreState ??= 'waiting'
    if (restoreTimer || restoreAttempt) return
    restoreTimer = setTimeout(() => {
      restoreTimer = null
      void restoreObservation(true)
    }, delay)
  }

  async function restoreObservation(wait) {
    if (restoreAttempt || !stopMenu || !preferences.target || (wait && !canRestore())) {
      return { ok: false, reason: 'paused' }
    }
    const controller = new AbortController()
    restoreAttempt = controller
    const { signal } = controller
    const target = preferences.target
    try {
      const destination = visionDestination(await describeVision(ctx))
      if (signal.aborted) return { ok: false, reason: 'paused' }
      const result = destination
        ? await preview.restoreObservation(target, destination, wait, signal)
        : { ok: false, reason: 'vision-required' }
      if (signal.aborted) return { ok: false, reason: 'paused' }
      if (result.ok) {
        if (observationSession) restoreState = null
        if (!wait && (result.state === 'active' || result.state === 'paused')) {
          await rememberObservation({ observing: true })
        }
      } else if (result.reason === 'no-binding' || result.reason === 'confirmation-required') {
        requireConfirmation()
      } else if (wait) {
        const reason = result.reason
        restoreState = ['vision-required', 'waiting'].includes(reason) ? reason : 'unavailable'
      }
      return result
    } catch {
      if (wait && !signal.aborted) restoreState = 'unavailable'
      return { ok: false, reason: 'unavailable' }
    } finally {
      if (restoreAttempt === controller) {
        restoreAttempt = null
        if (wait) scheduleRestore(restoreIntervalMs)
      }
    }
  }

  function updateObservation(event) {
    if (!stopMenu || pendingStop) return
    observer.update(event)
    if (event.state !== 'stopped') {
      observationSession = event.session
      restoreState = null
      clearTimeout(restoreTimer)
      restoreTimer = null
    } else if (observationSession === event.session) {
      observationSession = null
      if (event.reason === 'confirmation-required') look.cancel()
    }
  }

  async function openPreview(session) {
    const destination = visionDestination(await describeVision(ctx))
    if (session !== stopMenu) return { ok: false, error: 'observation-disabled' }
    return preview.configure(destination, true)
  }

  function recoveryStatus() {
    if (preferences.confirmationRequired) return { ok: true, state: 'confirmation-required' }
    return restoreState && { ok: true, state: restoreState, title: preferences.target?.title }
  }

  async function stopFromMenu(signal) {
    stopVersion++
    const stopping = preview.controlObservation('stop', signal)
    pendingStop = stopping
    observationSession = null
    observer.stop()
    look.cancel()
    try {
      const result = await stopping
      if (!result.ok && pendingStop === stopping && !signal.aborted) preview.dismiss()
      return result
    } finally {
      if (pendingStop === stopping) pendingStop = null
    }
  }

  async function runMenu(label, id, session, signal) {
    const action = observationActions.get(label)
    const version = stopVersion
    if (action === 'start' || action === 'choose') {
      while (pendingStop) await pendingStop
      if (session !== stopMenu || version !== stopVersion) return
    }
    if (action === 'look') {
      if (preferences.confirmationRequired) return pet.say(id, confirmationMessage, signal)
      if (!preferences.target?.key) return pet.say(id, observationActionErrors['selection-required'], signal)
      const result = await look.run(id, preferences.target)
      if (result?.reason === 'confirmation-required' || result?.reason === 'no-binding') {
        if (session !== stopMenu || version !== stopVersion) return
        requireConfirmation()
        return pet.say(id, confirmationMessage, signal)
      }
      return
    }

    let message
    if (action === 'choose') {
      const destination = visionDestination(await describeVision(ctx))
      if (session !== stopMenu || version !== stopVersion) return
      if ((await preview.chooseTarget(destination, signal)).ok) return
      message = '暂时无法打开窗口选择，请重试。'
    } else if (action === 'preview') {
      if ((await openPreview(session)).ok) return
      message = '暂时无法打开窗口预览，请重试或检查桌宠设置。'
    } else {
      let result
      if (action === 'stop') {
        const saving = rememberObservation({ observing: false })
        try {
          const [stopped] = await Promise.all([stopFromMenu(signal), saving])
          result = stopped
        } catch {
          if (session === stopMenu) await pet.say(id, '已停止观察，但保存失败，请再试一次。', signal)
          return
        }
      } else {
        const recovery = recoveryStatus()
        result = recovery ?? (action === 'start' && preferences.target?.key
          ? await restoreObservation(false) : await preview.controlObservation(action, signal))
        if (session !== stopMenu || (action === 'start' && version !== stopVersion)) return
        result = recoveryStatus() ?? result
        if (action === 'status' && preferences.target?.key && result.state === 'unselected') {
          requireConfirmation()
          result = { ok: true, state: 'confirmation-required' }
        }
      }
      message = describeObservation(action, result)
    }
    if (session === stopMenu) await pet.say(id, message, signal)
  }

  function setObservation(enabled, { detach = false } = {}) {
    if (enabled === Boolean(stopMenu)) return
    if (enabled) {
      const stop = pet.watch([...observationActions.keys()], (label, id, signal) => {
        if (stopMenu === stop) void runMenu(label, id, stop, signal).catch(() => {})
      })
      stopMenu = stop
      return
    }
    const stop = stopMenu
    stopMenu = null
    stop()
    pendingStop = null
    cancelRestore()
    observationSession = null
    look.cancel()
    observer.stop()
    if (!detach) preview.dismiss()
  }

  ctx.effect(() => {
    void loadObservationSettings.then(() => {
      if (disposed || process.platform !== 'win32') return
      setObservation(preferences.enabled)
      scheduleRestore()
    })
    const unregister = ctx.webServer.register({
      kind: 'prefix',
      path: routePrefix,
      async handler(request, response) {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost')
        if (pathname === routePrefix + '/health') {
          if (!allowOnly(request, response, ['GET'])) return
          const info = await checkPet(getOrigin, petId)
          return sendJson(response, info.available ? 200 : 503, {
            plugin: name,
            pet: info,
          })
        }

        const route = pathname.slice(routePrefix.length)
        if (!['/observation', '/preview', '/vision'].includes(route)) {
          return sendJson(response, 404, { error: 'not-found' })
        }
        if (!isLoopback(request.socket.remoteAddress) || request.headers['x-dsh-pet-eyes'] !== 'preview') {
          return sendJson(response, 403, { error: 'local-preview-required' })
        }
        const admission = ctx.connection.admit(request)
        if (!admission.peer) {
          return sendJson(response, admission.rejection ?? 403, { error: 'local-preview-required' })
        }

        try {
          if (route === '/observation') {
            if (!allowOnly(request, response, ['GET', 'POST'])) return
            await loadObservationSettings
            if (request.method === 'POST') {
              const settings = await readSettingsBody(request)
              const keys = Object.keys(settings ?? {})
              const key = keys[0]
              const value = settings?.[key]
              const valid = key === 'requestIntervalMs' ? requestIntervalsMs.includes(value)
                : ['enabled', 'compareFrames'].includes(key) && typeof value === 'boolean'
              if (keys.length !== 1 || !valid) {
                return sendJson(response, 400, { error: 'invalid-observation-settings' })
              }
              if (key === 'enabled' && value && process.platform !== 'win32') {
                return sendJson(response, 503, { error: 'windows-required' })
              }
              const patch = key === 'enabled' && !value
                ? { enabled: false, observing: false, confirmationRequired: false } : { [key]: value }
              const saving = savePreferences(patch)
              if (key === 'enabled') setObservation(value)
              if (key === 'compareFrames') observer.cancelPending()
              scheduleRestore()
              await saving
            }
            return sendJson(response, 200, {
              ok: true, enabled: Boolean(stopMenu),
              targetTitle: preferences.target?.title.slice(0, 120) ?? null, compareFrames: preferences.compareFrames,
              requestIntervalMs: preferences.requestIntervalMs, requestIntervalsMs, defaultRequestIntervalMs,
            })
          }

          if (route === '/preview') {
            if (!allowOnly(request, response, ['POST'])) return
            await loadObservationSettings
            const enabledSession = stopMenu
            if (!enabledSession) return sendJson(response, 403, { error: 'observation-disabled' })
            const result = await openPreview(enabledSession)
            if (enabledSession !== stopMenu) return sendJson(response, 403, { error: 'observation-disabled' })
            return sendJson(response, result.ok ? 202 : 503, result.ok || result.error ? result : {
              ok: false, error: 'preview-start-failed',
            })
          }

          if (!allowOnly(request, response, ['GET', 'POST'])) return
          if (request.method === 'GET') {
            return sendJson(response, 200, { ok: true, settings: await describeVision(ctx) })
          }
          await loadObservationSettings
          const previous = visionDestination(await describeVision(ctx))
          const result = await saveVision(credentials, await readSettingsBody(request))
          if (!result.ok) return sendJson(response, 400, result)
          look.cancel()
          observer.cancelPending()
          const settings = await describeVision(ctx)
          const destination = visionDestination(settings)
          const changed = previous && (previous.endpoint !== destination?.endpoint || previous.model !== destination?.model)
          const saving = changed ? rememberObservation({ observing: false }) : Promise.resolve()
          void preview.configure(destination)
          scheduleRestore()
          await saving
          return sendJson(response, 200, { ok: true, settings })
        } catch {
          const error = route === '/observation' ? 'observation-settings-unavailable' : 'settings-unavailable'
          return sendJson(response, 503, { error })
        }
      },
    })
    return () => {
      disposed = true
      unregister()
      setObservation(false, { detach: true })
      preview.close()
    }
  })
}
