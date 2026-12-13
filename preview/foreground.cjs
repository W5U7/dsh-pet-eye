const { createInterface } = require('node:readline')

// One native event stream per running session. Every foreground change invalidates
// outstanding checks, even if the same window comes back before a capture finishes.
function watchForeground({ child, resolveSource, onChange, onFailure, delay = 1200 }) {
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  const checks = new Map()
  let closed = false
  let active = null
  let candidate = null
  let timer
  let serial = 0

  function invalidate() {
    clearTimeout(timer)
    candidate = null
    active = null
    for (const finish of checks.values()) finish(null)
  }

  function close() {
    if (closed) return
    closed = true
    invalidate()
    lines.close()
    if (child.exitCode === null) child.kill()
  }

  function failed() {
    if (closed) return
    close()
    onFailure()
  }

  function check() {
    if (closed || !child.stdin.writable) return Promise.resolve(null)
    return new Promise(resolve => {
      const id = ++serial
      const timeout = setTimeout(() => finish(null), 1200)
      function finish(identity) {
        clearTimeout(timeout)
        checks.delete(id)
        resolve(identity)
      }
      checks.set(id, finish)
      child.stdin.write(id + '\n', error => { if (error) finish(null) })
    })
  }

  async function activate(next) {
    const source = await resolveSource(next.handle, next.owner).catch(() => null)
    if (candidate !== next) return
    if (!source) {
      onChange(null, 'excluded')
      return
    }
    const confirmed = await check()
    if (candidate !== next) return
    if (confirmed !== next.identity) {
      onChange(null, 'unavailable')
      return
    }
    active = { ...source, owner: next.owner, identity: next.identity }
    onChange(active)
  }

  lines.on('line', line => {
    if (closed) return
    const reply = /^check:(\d+):(.+)$/.exec(line)
    if (reply) {
      checks.get(Number(reply[1]))?.(reply[2])
      return
    }
    const match = /^active:(-?\d+):(\d+:\d+)$/.exec(line)
    if (!match && line !== 'active:none') return failed()
    invalidate()
    onChange(null, match ? 'switching' : 'excluded')
    if (!match || closed) return
    const next = candidate = { identity: line.slice(7), handle: match[1], owner: match[2] }
    timer = setTimeout(() => void activate(next), delay)
  })
  child.on('error', failed)
  child.on('close', failed)
  child.stdin.on('error', failed)
  lines.on('error', failed)
  return {
    close,
    async verify(binding) {
      if (!binding || binding !== active) return false
      const actual = await check()
      return binding === active && actual === binding.identity
    },
  }
}

module.exports = { watchForeground }
