import test from 'node:test'
import assert from 'node:assert/strict'
import { createControlSettings } from '../src/control-settings.js'
import { createPetActions } from '../src/pet-menu.js'
import { createLook } from '../src/look.js'
import { createObserver } from '../src/observe.js'
import shortcuts from '../preview/shortcuts.cjs'

const defaults = { requestIntervalMs: 60000, compareFrames: false }
const custom = { requestIntervalMs: 120000, compareFrames: true }
function storage() {
  let record
  return {
    readRecord: async () => record,
    modifyRecord: async (_, apply) => { record = apply(record) },
  }
}

test('legacy app preferences are ignored and window changes never persist overrides', async () => {
  const store = storage()
  const shortcuts = { stop: 'Ctrl+Alt+S' }
  const legacy = { kind: 'grant', payload: { apps: { 'code.exe': custom }, shortcuts } }
  await store.modifyRecord(null, () => legacy)
  const controls = createControlSettings(store, defaults)
  controls.select('first')
  assert.deepEqual(controls.effective(), defaults)
  assert.deepEqual(await controls.shortcuts(), shortcuts)
  assert.equal(controls.save('first', custom).ok, true)
  assert.deepEqual(controls.effective(), custom)
  assert.equal(await store.readRecord(), legacy)
  controls.select('next')
  assert.deepEqual(controls.effective(), defaults)
  assert.equal(controls.save('first', custom).ok, false)
  controls.select('first')
  assert.deepEqual(controls.effective(), defaults)
  await controls.saveShortcuts({ show: 'Ctrl+Alt+P' })
  assert.deepEqual(await createControlSettings(store, defaults).shortcuts(), { show: 'Ctrl+Alt+P' })
})

test('window preferences need a valid binding and a supported interval', () => {
  const controls = createControlSettings(storage(), defaults)
  assert.equal(controls.save(null, custom).ok, false)
  controls.select('a')
  assert.equal(controls.save('a', { ...custom, requestIntervalMs: 0 }).ok, false)
  assert.equal(controls.save('a', custom).ok, true)
  controls.select(null)
  assert.equal(controls.save('a', custom).ok, false)
  assert.deepEqual(controls.effective(), defaults)
})

test('global defaults follow the active profile without replacing current window overrides', () => {
  const profile = { ...defaults, enabled: true }
  const controls = createControlSettings(storage(), profile)
  assert.deepEqual(controls.describe().defaults, defaults)
  controls.select('a')
  assert.equal(controls.describe().followsDefault, true)
  profile.requestIntervalMs = 600000
  assert.equal(controls.effective().requestIntervalMs, 600000)
  controls.save('a', custom)
  profile.requestIntervalMs = 300000
  assert.equal(controls.describe().followsDefault, false)
  assert.equal(controls.describe().defaults.requestIntervalMs, 300000)
  assert.equal(controls.effective().requestIntervalMs, 120000)
  controls.save('a', controls.describe().defaults)
  assert.equal(controls.describe().followsDefault, true)
  profile.compareFrames = true
  assert.equal(controls.effective().compareFrames, true)
})

test('shortcut updates reject conflicts, roll back failed saves, and dispatch the reassigned action', async () => {
  const bindings = new Map()
  const events = []
  const registry = {
    register: (key, cb) => key === 'Alt+F4' ? false : bindings.set(key, cb),
    unregister: key => bindings.delete(key),
  }
  const keys = shortcuts.createShortcuts(registry, action => events.push(action))
  assert.equal((await keys.apply({ look:'Ctrl+Alt+Q' })).ok, true)
  assert.equal((await keys.apply({ look:'Ctrl+X', pause:'Alt+F4' })).reason,'occupied')
  assert.equal((await keys.apply({ look:'Alt+A' },async()=>({ok:false}))).reason,'storage')
  assert.deepEqual([...bindings.keys()],['Ctrl+Alt+Q'])
  assert.equal((await keys.apply({ stop:'Ctrl+Alt+Q' })).ok,true)
  bindings.get('Ctrl+Alt+Q')()
  assert.deepEqual(events,['stop'])
  await keys.apply({})
  assert.equal(bindings.size,0)
  assert.equal(shortcuts.validShortcuts({ look:'A' }),false)
  assert.equal(shortcuts.validShortcuts({ look:'Ctrl+Q', show:'Ctrl+Q' }),false)
  assert.equal(shortcuts.validShortcuts({ unexpected:'Ctrl+Q' }),false)
})

test('manual look forwards the snapshot id and rechecks binding before model access', async () => {
  const calls = []
  const look = createLook({
    resolve: async () => ({settings:{endpoint:'https://test.invalid/chat/completions',model:'test'}}),
    pet:{isBusy:async()=>false},
    preview:{
      capture:async(key,_,signal,id)=>{
        calls.push([key,id])
        return {ok:true,key,jpeg:'data:image/jpeg;base64,/9j/AAAA'}
      },
      notify:async()=>({ok:true}),
      confirmCapture:async()=>({ok:false,reason:'confirmation-required'}),
      beginObservation:()=>{calls.push('sent')},
    },
  })
  assert.equal((await look.run('main','bound','snapshot')).reason,'confirmation-required')
  assert.deepEqual(calls,[['bound','snapshot']])
})

test('pausing aborts the pending sample and stays paused until a fresh focus event', async () => {
  let count = 0
  let started
  const first = new Promise(done => { started = done })
  const observer = createObserver({
    enabled: () => true, manualActive: () => false,
    preview:{ sampleObservation: async (_,policy,signal) => {
      count++
      started(signal)
      return {ok:false}
    } },
  })
  try {
    observer.update({session:'s',state:'active',focus:'f'})
    const signal = await first
    observer.update({session:'s',state:'paused',reason:'manual'})
    assert.equal(signal.aborted,true)
    await new Promise(done => setTimeout(done,20))
    assert.equal(count,1)
  } finally {
    observer.stop()
  }
})

test('a manual request with no pinned snapshot never captures a fresh frame', async () => {
  const calls = []
  const look = createLook({
    resolve: async () => { calls.push('resolve') },
    preview: { capture: () => calls.push('capture'), notify: async message => calls.push(message) },
  })
  await look.run('main', 'key')
  assert.equal(calls.length, 1)
  assert.match(calls[0], /本机快照/)
})

test('pet art uses local avatar or stock sticker, without passing settings, oversized data or markup to the preview', async t => {
  let avatar = 'standard'
  let type = 'image/png'
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'http://127.0.0.1:8000')
    assert.equal(options.redirect, 'error')
    calls.push(url.pathname)
    if (url.pathname.endsWith('/config')) return Response.json({ main: { pets: [{ id:'main', whisperPrompt:'private' }] } })
    const payload = url.search ? avatar : url.pathname.endsWith('/logo') ? 'standard' : 'sticker'
    return new Response(payload, { headers: { 'content-type': type } })
  })
  const pet = createPetActions(() => 'http://127.0.0.1:8000')
  assert.deepEqual(await pet.artwork('main'), { ok:true, image:'data:image/png;base64,' + Buffer.from('sticker').toString('base64') })
  avatar = 'mine'
  assert.deepEqual(await pet.artwork('main'), { ok:true, image:'data:image/png;base64,' + Buffer.from('mine').toString('base64') })
  avatar = 'x'.repeat(600_000)
  type = 'image/svg+xml'
  assert.equal((await pet.artwork('main')).ok, false)
  type = 'image/png'
  // Oversized custom image falls back to a safe local sticker.
  assert.equal((await pet.artwork('main')).image.length < 100, true)
  const count = calls.length
  await assert.rejects(createPetActions(() => 'https://example.invalid').artwork('main'), /local host/)
  assert.equal(calls.length, count)
})
