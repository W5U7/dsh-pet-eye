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

  // Only the local artwork crosses the bridge. The rest of the pet configuration stays here.
  async function artwork(id) {
    const signal = AbortSignal.timeout(4000)
    const entries = await call('/config', { signal })
    const root = Object.keys(entries).find(key => Array.isArray(entries[key]?.pets)
      && entries[key].pets.some(pet => pet?.id === id))
    if (!root) return { ok: false }

    async function image(path) {
      const url = new URL(prefix + path, getOrigin())
      if (!loopback(url)) return null
      const res = await fetch(url, { redirect: 'error', signal })
      const mime = res.headers.get('content-type')?.split(';')[0]
      const limit = 512 * 1024
      if (!res.ok || !res.body || !/^image\/(png|jpeg|webp|gif)$/.test(mime)
        || Number(res.headers.get('content-length')) > limit) {
        await res.body?.cancel()
        return null
      }
      const chunks = []
      let size = 0
      for await (const chunk of res.body) {
        size += chunk.length
        if (size > limit) return null
        chunks.push(chunk)
      }
      return size ? 'data:' + mime + ';base64,' + Buffer.concat(chunks).toString('base64') : null
    }

    const avatar = await image('/logo?root=' + encodeURIComponent(root))
    // For the stock pet, prefer the transparent sticker to the logo with embedded text.
    if (root === 'main' && (!avatar || avatar === await image('/logo'))) {
      const sticker = await image('/pic/notify-done.png')
      if (sticker) return { ok: true, image: sticker }
    }
    return avatar ? { ok: true, image: avatar } : { ok: false }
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

  return { isBusy, say, watch, artwork }
}
