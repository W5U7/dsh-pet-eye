import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import foreground from '../preview/foreground.cjs'

function setup(resolveSource, delay = 5) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(), stdin: new PassThrough(), exitCode: null,
    kill() { this.exitCode = 0 },
  })
  const changed = []
  let failed = 0
  let identity
  const monitor = foreground.watchForeground({
    child, resolveSource, delay, onChange: (value, reason) => changed.push(value || reason),
    onFailure: () => failed++,
  })
  child.stdin.on('data', id => {
    const line = 'check:' + id.toString().trim() + ':' + identity + '\n'
    setImmediate(() => child.stdout.write(line))
  })
  return {
    child, monitor, changed,
    emit(value) { identity = value; child.stdout.write('active:' + value + '\n') },
    failed: () => failed,
  }
}
const source = async handle => ({ id: 'window:' + handle + ':0', key: handle })

test('brief changes never activate, owner changes invalidate outstanding verification', async t => {
  const { monitor, emit, changed } = setup(source)
  t.after(monitor.close)
  emit('1:11:111')
  emit('2:22:222')
  await wait(35)
  const target = changed.at(-1)
  assert.equal(target.key, '2')
  assert.equal(changed.filter(x => x?.id).length, 1)
  assert.equal(await monitor.verify(target), true)
  const pending = monitor.verify(target)
  emit('2:33:333')
  assert.equal(await pending, false)
  assert.equal(await monitor.verify(target), false)
  await wait(35)
  assert.equal(changed.at(-1).owner, '33:333')
  emit('none')
  assert.equal(changed.at(-1), 'excluded')
})

test('discard a late window lookup and never fall back to another window', async t => {
  let resolve
  const slow = new Promise(done => { resolve = done })
  const { monitor, emit, changed } = setup(async handle => handle === '5' ? slow : null)
  t.after(monitor.close)
  emit('5:11:111')
  await wait(20)
  emit('6:12:123')
  resolve(await source('5'))
  await wait(25)
  assert.deepEqual(changed, ['switching', 'switching', 'excluded'])
})

test('stopping during debounce cancels pending activation, watcher exit fails closed', async () => {
  const stopped = setup(source)
  stopped.emit('9:99:999')
  stopped.monitor.close()
  await wait(20)
  assert.equal(stopped.child.exitCode, 0)
  assert.deepEqual(stopped.changed, ['switching'])
  const broken = setup(source)
  broken.child.emit('close')
  broken.child.emit('close')
  assert.equal(broken.failed(), 1)
  assert.equal(await broken.monitor.verify({}), false)
})
