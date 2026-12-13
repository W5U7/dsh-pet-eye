const actions = ['show', 'look', 'start', 'pause', 'stop']
const combo = /^(?:Ctrl\+(?:Alt\+)?|Alt\+)(?:Shift\+)?(?:[A-Z0-9]|F[1-9]|F10|F11)$/

function validShortcuts(entries) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return false
  const keys = Object.values(entries)
  return new Set(keys).size === keys.length && Object.entries(entries).every(([action, key]) =>
    actions.includes(action) && typeof key === 'string' && combo.test(key))
}

// Acquire new keys first. Leave existing bindings intact if registration or storage fails.
function createShortcuts(registry, dispatch) {
  let current = {}
  let saving = false
  async function apply(next, persist) {
    if (saving || !validShortcuts(next)) return { ok: false, reason: 'invalid-shortcuts' }
    saving = true
    const acquired = []
    const oldKeys = Object.values(current)
    let committed = false
    try {
      for (const key of Object.values(next)) {
        if (oldKeys.includes(key)) continue
        const registered = registry.register(key, () => {
          const action = actions.find((id) => current[id] === key)
          if (action) dispatch(action)
        })
        if (!registered) return { ok: false, reason: 'occupied', key }
        acquired.push(key)
      }
      if (persist && !(await persist(next))?.ok) return { ok: false, reason: 'storage' }
      current = { ...next }
      committed = true
      for (const key of oldKeys) if (!Object.values(next).includes(key)) registry.unregister(key)
      return { ok: true, shortcuts: current }
    } catch {
      return { ok: false, reason: 'unavailable' }
    } finally {
      if (!committed) for (const key of acquired) registry.unregister(key)
      saving = false
    }
  }
  return { apply }
}

module.exports = { createShortcuts, validShortcuts }
