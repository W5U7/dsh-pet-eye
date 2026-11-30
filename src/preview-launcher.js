import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import control from '../preview/control-channel.cjs'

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

export function createPreviewLauncher({ getToken, onClose = () => {}, onObservation = () => {},
  onPreference = () => {}, onTargetLost = () => {} }) {
  let opening = null
  let channel = null
  let disposed = false
  let generation = 0
  const pending = new Map()

  function disconnect(socket, notify = true) {
    if (channel !== socket) return
    channel = null
    for (const reply of pending.values()) reply(unavailable)
    if (notify) onClose()
  }

  async function connect(token, attempt) {
    const socket = createConnection(control.addressFor(token))
    const authenticated = await control.connectPeer(socket, token, { receive(reply) {
      if (channel !== socket) return
      if (reply?.event === 'observation' && typeof reply.session === 'string'
        && ['active', 'paused', 'stopped'].includes(reply.state)
        && (reply.state !== 'active' || typeof reply.focus === 'string')) {
        onObservation(reply)
      } else if (reply?.event === 'observation-preference') {
        onPreference(reply)
      } else if (reply?.event === 'target-lost') {
        onTargetLost(reply.key)
      } else {
        pending.get(reply?.id)?.(reply.result ?? unavailable)
      }
    } })
    if (!authenticated || socket.destroyed || disposed || attempt !== generation) {
      socket.destroy()
      return false
    }
    channel = socket
    socket.once('close', () => disconnect(socket))
    return true
  }

  async function openExistingOrStart(launch, attempt) {
    const token = await getToken()
    if (!control.tokenPattern.test(token) || attempt !== generation || disposed) return startFailed
    if (await connect(token, attempt)) return { ok: true, alreadyOpen: true }
    if (attempt !== generation || disposed) return startFailed
    if (!launch) return { ok: false, reason: 'no-binding' }

    const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
    const electron = [
      process.env.DSH_PET_ELECTRON_PATH,
      join(dshHome, 'electron', 'electron.exe'),
    ].find((path) => path && isFile(path))
    if (!electron) return { ok: false, error: 'electron-missing' }
    if (!isFile(windowState) || !isFile(windowCapture)) return { ok: false, error: 'window-state-missing' }

    const env = { ...process.env, DSH_PET_EYES_CHANNEL: token }
    for (const key of Object.keys(env)) {
      if (key.toUpperCase() === 'ELECTRON_RUN_AS_NODE') delete env[key]
    }
    const child = spawn(electron, [previewApp], { env, detached: true, windowsHide: true, stdio: 'ignore' })
    let spawnFailed = false
    child.once('error', () => { spawnFailed = true })
    child.unref()
    const deadline = Date.now() + 8000
    while (!spawnFailed && Date.now() < deadline && attempt === generation && !disposed) {
      await delay(100)
      if (attempt === generation && !disposed && await connect(token, attempt)) {
        return { ok: true, alreadyOpen: false }
      }
    }
    return startFailed
  }

  async function open(launch) {
    if (disposed || process.platform !== 'win32') return { ok: false, error: 'windows-required' }
    if (channel && !channel.destroyed) return { ok: true, alreadyOpen: true }
    if (opening) {
      const result = await opening
      return launch && result.reason === 'no-binding' ? open(true) : result
    }
    const attempt = openExistingOrStart(launch, generation).catch(() => startFailed)
    opening = attempt
    try {
      return await attempt
    } finally {
      if (opening === attempt) opening = null
    }
  }

  async function command(type, data, signal, connection) {
    if (signal?.aborted || disposed) return unavailable
    const attempt = generation
    if (connection) {
      const opened = await open(connection === 'launch')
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

  function detach() {
    generation++
    opening = null
    const socket = channel
    if (!socket) return
    disconnect(socket, false)
    socket.destroy()
  }

  function dismiss() {
    const socket = channel
    if (socket && !socket.destroyed) {
      socket.end(JSON.stringify({ id: randomUUID(), type: 'shutdown' }) + '\n')
      disconnect(socket, false)
    }
    detach()
  }

  function beginObservation(frameId, mode) {
    const send = (state, text, at) => {
      void command('observation-record', { record: { frameId, mode, state, text, at } })
    }
    send('sent', '', Date.now())
    let finished = false
    return (state, text = '', at = Date.now()) => {
      if (finished) return
      finished = true
      send(state, text, at)
    }
  }

  return {
    dismiss,
    beginObservation,
    close() {
      disposed = true
      detach()
    },
    capture: (target, destination, signal) => command('capture', { target, destination }, signal, 'existing'),
    confirmCapture: (key, signal) => command('capture-confirm', { key }, signal),
    restoreObservation: (target, destination, wait, signal) =>
      command('observe-restore', { target, destination, wait }, signal, 'existing'),
    async controlObservation(action, signal) {
      const result = await command('observe-control', { action }, signal, 'existing')
      return result.reason === 'no-binding' ? { ok: true, state: 'unselected' } : result
    },
    sampleObservation: (focus, policy, signal) => command('observe-sample', { focus, policy }, signal),
    confirmObservation: (focus, signal) => command('observe-confirm', { focus }, signal),
    configure: (destination, reveal = false) => command('configure', { destination, reveal }, undefined, reveal ? 'launch' : undefined),
    chooseTarget: (destination, signal) => command('choose-target', { destination }, signal, true),
    notify: (message, reveal) => command('notify', { message, reveal }),
  }
}
