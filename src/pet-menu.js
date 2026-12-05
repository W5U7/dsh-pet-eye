import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const prefix = '/dsh-pet-7340'

function loopback(url) {
  return /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(url.hostname)
}

export function createPetActions(getOrigin) {
  async function call(path, { method, body, signal, timeout = 3000 } = {}) {
    const url = new URL(prefix + path, getOrigin())
    if (!loopback(url)) throw new Error('The pet API must run on the local host')
    const deadline = AbortSignal.timeout(timeout)
    const response = await fetch(url, {
      method,
      ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
      redirect: 'error',
    })
    if (!response.ok) {
      response.body?.cancel().catch(() => {})
      throw new Error('The pet API is unavailable')
    }
    return response.json()
  }

  async function isBusy(petId, signal) {
    const state = await call('/state', { signal })
    const lock = Object.hasOwn(state.pets ?? {}, petId) ? state.pets[petId]?.lock?.data : null
    return lock?.locked === true && (typeof lock.expiresAt !== 'number' || lock.expiresAt > Date.now())
  }

  async function say(petId, text, signal) {
    const query = new URLSearchParams({ pet: petId, surface: 'desktop' })
    return call('/broadcast?' + query, { method: 'POST', body: { text, anim: false }, signal })
  }

  function watch(labels, onClick) {
    const owner = 'dsh-pet-eyes-' + randomUUID().slice(0, 8)
    const controller = new AbortController()
    const { signal } = controller
    let registered = false
    const pollQuery = new URLSearchParams({ owner, wait: '5000' })

    async function run() {
      while (!signal.aborted) {
        try {
          if (!registered) {
            const response = await call('/menu/item', {
              method: 'POST',
              body: { owner, labels, target: 'desktop' },
              signal,
            })
            if (!response.ok) throw new Error('The pet menu could not be registered')
            registered = true
          }
          const response = await call('/menu/events?' + pollQuery, { signal, timeout: 7500 })
          if (!response.ok) throw new Error('The pet menu is no longer registered')
          for (const label of labels) {
            if (signal.aborted) break
            const petId = response.events?.[label]
            if (typeof petId === 'string' && petId) onClick(label, petId, signal)
          }
        } catch {
          registered = false
          await delay(1500, undefined, { signal }).catch(() => {})
        }
      }
    }

    const running = run()
    return () => {
      controller.abort()
      void running.then(() => call('/menu/item?' + new URLSearchParams({ owner }), {
        method: 'DELETE',
      })).catch(() => {})
    }
  }

  return { isBusy, say, watch }
}
