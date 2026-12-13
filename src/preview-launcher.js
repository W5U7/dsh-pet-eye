import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const previewApp = fileURLToPath(new URL('../preview/', import.meta.url))
const windowState = fileURLToPath(new URL('../native/bin/window-state.exe', import.meta.url))
const windowCapture = fileURLToPath(new URL('../native/bin/window-capture.exe', import.meta.url))
const unavailable = { ok: false, reason: 'unavailable' }
const startFailed = { ok: false, error: 'preview-start-failed' }

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

export function createPreviewLauncher({
  onClose = () => {}, onObservation = () => {}, onSelection = () => {}, onTargetLost = () => {},
  onManualStop = () => {}, onRequest = async () => unavailable,
} = {}) {
  let child = null
  let starting = null
  let channel = null
  let disposed = false
  let cancelStart = null
  let generation = 0
  const pending = new Map()

  function start(electron) {
    const address = '\\\\.\\pipe\\dsh-pet-eyes-' + randomUUID()
    const token = randomBytes(24).toString('hex')
    let launched = null
    let cancelled = false

    return new Promise((resolve) => {
      const server = createServer((peer) => {
        peer.setTimeout(6000, () => peer.destroy())
        peer.on('error', () => peer.destroy())
        const lines = createInterface({ input: peer, crlfDelay: Infinity })
        lines.on('error', () => peer.destroy())
        let authenticated = false
        lines.on('line', (line) => {
          try {
            const reply = JSON.parse(line)
            if (!authenticated) {
              if (cancelled || disposed || channel || reply?.token !== token) {
                peer.destroy()
                return
              }
              authenticated = true
              peer.setTimeout(0)
              channel = peer
              settle({ ok: true, alreadyOpen: false })
              return
            }
            if (channel !== peer) return
            if (reply?.event === 'observation' && typeof reply.session === 'string'
              && ['active', 'paused', 'stopped'].includes(reply.state)
              && (reply.state !== 'active' || typeof reply.focus === 'string')) {
              onObservation(reply)
            } else if (reply?.event === 'preview-request' && typeof reply.requestId === 'string') {
              const respond = (result) => {
                if (peer === channel && !peer.destroyed) {
                  peer.write(JSON.stringify({ replyTo: reply.requestId, result }) + '\n')
                }
              }
              void onRequest(reply.action, reply.payload).then(respond, () => respond(unavailable))
            } else if (reply?.event === 'target-selection') {
              onSelection(reply.key)
            } else if (reply?.event === 'target-lost') {
              onTargetLost(reply.key)
            } else if (reply?.event === 'manual-stop') {
              onManualStop()
            } else {
              pending.get(reply?.id)?.(reply.result ?? unavailable)
            }
          } catch {
            peer.destroy()
          }
        })
        peer.once('close', () => {
          lines.close()
          if (channel === peer && child === launched) {
            launched?.kill()
            stop()
          }
        })
      })

      function settle(result) {
        if (cancelStart === cancel) cancelStart = null
        clearTimeout(deadline)
        if (server.listening) server.close()
        resolve(result)
      }

      function cancel() {
        cancelled = true
        settle(startFailed)
      }

      function stop() {
        if (launched && child === launched) {
          child = null
          channel?.destroy()
          channel = null
          for (const reply of pending.values()) reply(unavailable)
          onClose()
        }
        settle(startFailed)
      }

      const deadline = setTimeout(() => {
        launched?.kill()
        stop()
      }, 8000)

      cancelStart = cancel
      server.once('error', stop)
      server.listen(address, () => {
        if (cancelled || disposed) {
          stop()
          return
        }
        const env = { ...process.env, DSH_PET_EYES_PIPE: address, DSH_PET_EYES_CHANNEL: token }
        for (const key of Object.keys(env)) {
          if (key.toUpperCase() === 'ELECTRON_RUN_AS_NODE') delete env[key]
        }
        try {
          // SW_HIDE from windowsHide can suppress the first show() of the Electron window.
          launched = spawn(electron, [previewApp], { env, stdio: 'ignore' })
          child = launched
          launched.once('exit', stop)
          launched.once('error', stop)
        } catch {
          stop()
        }
      })
    })
  }

  async function open() {
    if (disposed || process.platform !== 'win32') {
      return { ok: false, error: 'windows-required' }
    }
    if (starting) return starting
    if (child && channel) return { ok: true, alreadyOpen: true }

    const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
    const electron = [
      process.env.DSH_PET_ELECTRON_PATH,
      join(dshHome, 'electron', 'electron.exe'),
    ].find((path) => path && isFile(path))

    if (!electron) return { ok: false, error: 'electron-missing' }
    if (!isFile(windowState) || !isFile(windowCapture)) return { ok: false, error: 'window-state-missing' }

    const attempt = start(electron)
    starting = attempt
    try {
      return await attempt
    } finally {
      if (starting === attempt) starting = null
    }
  }

  async function command(type, data, signal, launch = false) {
    if (signal?.aborted || disposed) return unavailable
    const attempt = generation
    if (launch) {
      const opened = await open()
      if (!opened.ok) return opened
    }
    const socket = channel
    if (!socket || generation !== attempt || signal?.aborted || disposed) return unavailable

    return new Promise((resolve) => {
      const id = randomUUID()
      const abort = () => settle(unavailable)
      const timer = setTimeout(abort, type === 'capture' || type === 'observe-sample' ? 12_000 : 6000)
      function settle(result) {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        pending.delete(id)
        resolve(result)
      }
      pending.set(id, settle)
      signal?.addEventListener('abort', abort, { once: true })
      try {
        socket.write(JSON.stringify({ id, type, ...data }) + '\n', (error) => {
          if (error) settle(unavailable)
        })
      } catch {
        settle(unavailable)
      }
    })
  }

  function dismiss() {
    generation++
    const socket = channel
    const launched = child
    channel = null
    child = null
    cancelStart?.()
    starting = null
    if (socket && launched) {
      const deadline = setTimeout(() => launched.kill(), 1500)
      deadline.unref()
      launched.once('exit', () => clearTimeout(deadline))
      socket.destroy()
    } else {
      launched?.kill()
    }
    for (const reply of pending.values()) reply(unavailable)
  }

  function beginObservation(frameId, mode) {
    const send = (state, text, at) => {
      void command('observation-record', { record: { frameId, mode, state, text, at } })
    }
    send('requesting', '', Date.now())
    let finished = false
    return (state, text = '', at = Date.now()) => {
      if (finished) return
      if (state !== 'received') finished = true
      send(state, text, at)
    }
  }

  return {
    dismiss,
    beginObservation,
    close() {
      disposed = true
      dismiss()
    },
    menuSnapshot: (key, signal) => command('menu-snapshot', { key }, signal),
    finishMenuLook: (snapshotId) => command('menu-finished', { snapshotId }),
    capture: (key, destination, signal, snapshotId) => command('capture', { key, destination, snapshotId }, signal),
    updateDefaults: (options) => command('defaults', { options }),
    confirmCapture: (key, signal) => command('capture-confirm', { key }, signal),
    controlObservation: (action, signal) => channel
      ? command('observe-control', { action }, signal)
      : Promise.resolve({ ok: true, state: 'unselected' }),
    sampleObservation: (focus, policy, signal) => command('observe-sample', { focus, policy }, signal),
    confirmObservation: (focus, signal) => command('observe-confirm', { focus }, signal),
    configure: (destination, reveal = false) => command('configure', { destination, reveal }, undefined, reveal),
    chooseTarget: (destination, signal) => command('choose-target', { destination }, signal, true),
    notify: (message, reveal) => command('notify', { message, reveal }),
  }
}
