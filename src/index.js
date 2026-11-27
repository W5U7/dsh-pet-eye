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

export function apply(ctx, config = {}) {
  const petId = typeof config.petId === 'string' ? config.petId.trim() || 'main' : 'main'
  const getOrigin = () => ctx.webServer.getOrigin()
  const pet = createPetActions(getOrigin)
  const { credentials } = ctx
  let stopMenu = null
  let requestIntervalMs = defaultRequestIntervalMs
  let compareFrames = false
  const loadObservationSettings = Promise.resolve().then(() => credentials.readRecord(observationSlot))
    .then((record) => {
      const saved = record?.kind === 'grant' ? record.payload : null
      if (requestIntervalsMs.includes(saved?.requestIntervalMs)) requestIntervalMs = saved.requestIntervalMs
      compareFrames = saved?.compareFrames === true
    }).catch(() => {})
  const resolve = () => resolveVision(ctx)
  const preview = createPreviewLauncher({
    onClose: () => {
      look.cancel()
      observer.stop()
    },
    onObservation: (event) => observer.update(event),
  })
  const look = createLook({ resolve, preview, pet })
  const observer = createObserver({
    resolve, preview, pet, petId,
    manualActive: look.isActive,
    enabled: () => Boolean(stopMenu),
    getRequestIntervalMs: () => requestIntervalMs,
    getCompareFrames: () => compareFrames,
  })

  function setObservation(enabled) {
    if (enabled === Boolean(stopMenu)) return
    if (enabled) {
      const stop = pet.watch((id) => {
        if (stopMenu === stop) void look.run(id)
      })
      stopMenu = stop
      return
    }
    const stop = stopMenu
    stopMenu = null
    stop()
    look.cancel()
    observer.stop()
    preview.dismiss()
  }

  ctx.effect(() => {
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
            if (request.method === 'POST') {
              const settings = await readSettingsBody(request)
              const interval = settings?.requestIntervalMs
              const comparison = settings?.compareFrames
              if (typeof settings?.enabled === 'boolean' && interval === undefined && comparison === undefined) {
                if (settings.enabled && process.platform !== 'win32') {
                  return sendJson(response, 503, { error: 'windows-required' })
                }
                setObservation(settings.enabled)
              } else {
                const preference = interval === undefined && typeof comparison === 'boolean'
                  ? { compareFrames: comparison }
                  : comparison === undefined && requestIntervalsMs.includes(interval) ? { requestIntervalMs: interval } : null
                if (settings?.enabled !== undefined || !preference) {
                  return sendJson(response, 400, { error: 'invalid-observation-settings' })
                }
                await loadObservationSettings
                await credentials.modifyRecord(observationSlot, (current) => ({
                  kind: 'grant',
                  payload: { ...(current?.kind === 'grant' ? current.payload : {}), ...preference },
                }))
                if (interval !== undefined) requestIntervalMs = interval
                if (comparison !== undefined && comparison !== compareFrames) {
                  compareFrames = comparison
                  observer.cancelPending()
                }
              }
            }
            await loadObservationSettings
            return sendJson(response, 200, {
              ok: true, enabled: Boolean(stopMenu), compareFrames, requestIntervalMs, requestIntervalsMs, defaultRequestIntervalMs,
            })
          }

          if (route === '/preview') {
            if (!allowOnly(request, response, ['POST'])) return
            const enabledSession = stopMenu
            if (!enabledSession) return sendJson(response, 403, { error: 'observation-disabled' })
            const destination = visionDestination(await describeVision(ctx))
            if (enabledSession !== stopMenu) return sendJson(response, 403, { error: 'observation-disabled' })
            const result = await preview.configure(destination, true)
            if (enabledSession !== stopMenu) return sendJson(response, 403, { error: 'observation-disabled' })
            return sendJson(response, result.ok ? 202 : 503, result.ok || result.error ? result : {
              ok: false, error: 'preview-start-failed',
            })
          }

          if (!allowOnly(request, response, ['GET', 'POST'])) return
          if (request.method === 'GET') {
            return sendJson(response, 200, { ok: true, settings: await describeVision(ctx) })
          }
          const result = await saveVision(credentials, await readSettingsBody(request))
          if (!result.ok) return sendJson(response, 400, result)
          look.cancel()
          observer.cancelPending()
          const settings = await describeVision(ctx)
          void preview.configure(visionDestination(settings))
          return sendJson(response, 200, { ok: true, settings })
        } catch {
          const error = route === '/observation' ? 'observation-settings-unavailable' : 'settings-unavailable'
          return sendJson(response, 503, { error })
        }
      },
    })
    return () => {
      unregister()
      setObservation(false)
      preview.close()
    }
  })
}
