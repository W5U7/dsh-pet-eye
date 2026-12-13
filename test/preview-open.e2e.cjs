// Windows-only integration test. Use the installed Electron, an isolated profile and no real capture sources.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

if (process.versions.electron) {
  const { app, BrowserWindow, desktopCapturer } = require('electron')
  app.setPath('userData', process.env.EYES_TEST_PROFILE)
  const { nativeImage } = require('electron')
  desktopCapturer.getSources = async ({ thumbnailSize, fetchWindowIcons }) => {
    if (thumbnailSize.width || thumbnailSize.height) throw Error('Unexpected thumbnail request')
    const appIcon = fetchWindowIcons ? nativeImage.createFromPath(join(__dirname, '../preview/assets/whale-glasses.png')) : null
    return [{ id: 'window:123:0', name: 'Synthetic window', appIcon }]
  }
  let dropped = 0
  let attempts = 0
  app.on('browser-window-created', (_, win) => {
    win.setOpacity(0)
    const show = win.show.bind(win)
    win.show = () => {
      attempts++
      if (dropped > 0) dropped--
      else show()
    }
  })
  process.on('message', async action => {
    const [win] = BrowserWindow.getAllWindows()
    if (action === 'workspace') {
      const result = await win.webContents.executeJavaScript(`(async () => {
        const bridge = window.windowPreview
        const withIcon = await bridge.list(null, null, true)
        const basic = await bridge.list(null, null, false)
        const page = document.querySelector('.titlebar')
        const settings = document.querySelector('#settings')
        settings.click()
        const opened = document.querySelector('#settings-panel').matches(':popover-open')
        settings.click()
        return [withIcon.windows[0]?.icon?.startsWith('data:image/png;base64,'),
          !basic.windows[0]?.icon, page.scrollWidth <= page.clientWidth, opened]
      })()`)
      process.send(result)
      return
    }
    if (action === 'persona') {
      const result = await win.webContents.executeJavaScript(`(async () => {
        const data = await window.windowPreview.personas()
        const changed = await window.windowPreview.personas({ action: 'select', id: 'lazy' })
        const read = await window.windowPreview.personas()
        return [data.activeId, changed.ok, read.activeId]
      })()`)
      process.send(result)
      return
    }
    if (action === 'minimize') win.minimize()
    if (action === 'tray') {
      win.close()
      await win.webContents.executeJavaScript(
        'document.querySelector("#close-preview-dialog [value=minimize]").click()')
    }
    if (action === 'drop-one' || action === 'drop-all') {
      win.hide()
      dropped = action === 'drop-one' ? 1 : Infinity
      attempts = 0
    }
    process.send({ visible: win.isVisible(), minimized: win.isMinimized(), attempts })
  })
  require('../preview/main.cjs')
} else {
  run().catch(error => { console.error(error); process.exitCode = 1 })
}

async function run() {
  assert.equal(process.platform, 'win32')
  const profile = mkdtempSync(join(tmpdir(), 'eyes-window-test-'))
  const cp = require('node:child_process')
  const spawn = cp.spawn
  let child
  // Preserve the launcher's Windows startup flags while substituting this test bootstrap.
  cp.spawn = (exe, args, options) => {
    child = spawn(exe, [__filename], {
      ...options, env: { ...options.env, EYES_TEST_PROFILE: profile },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    return child
  }
  const { syncBuiltinESMExports } = require('node:module')
  syncBuiltinESMExports()
  const { createPreviewLauncher } = await import('../src/preview-launcher.js')
  const { managePersonas } = await import('../src/personas.js')
  let persona
  const credentials = {
    readRecord: async () => persona,
    modifyRecord: async (_, apply) => { persona = apply(persona) },
  }
  const preview = createPreviewLauncher({
    onRequest: async (action, data) => {
      if (action === 'personas') return managePersonas(credentials, data)
      return action === 'shortcuts' ? { ok: true, shortcuts: {} } : { ok: false }
    },
  })
  async function inspect(action = 'status') {
    const response = once(child, 'message', { signal: AbortSignal.timeout(3000) })
    child.send(action)
    return (await response)[0]
  }
  async function open(expectedAttempts) {
    assert.equal((await preview.configure(null, true)).ok, true)
    const status = await inspect()
    assert.equal(status.visible, true, 'Window still hidden after one request')
    assert.equal(status.minimized, false)
    if (expectedAttempts) assert.equal(status.attempts, expectedAttempts)
  }
  try {
    await open(1)
    assert.deepEqual(await inspect('workspace'), [true, true, true, true])
    assert.equal((await preview.menuSnapshot('not-bound')).ok, false)
    assert.deepEqual(await inspect('persona'), ['original', true, 'lazy'])
    for (const action of ['minimize', 'tray']) {
      await inspect(action)
      for (let i = 0; i < 40 && (await inspect()).visible; i++) await delay(25)
      assert.equal((await inspect()).visible, false, action)
      await open()
    }
    await inspect('drop-one')
    await open(2)
    await inspect('drop-all')
    assert.equal((await preview.configure(null, true)).ok, false)
    assert.equal((await inspect()).attempts, 2)
    console.log('Window icons, menu, persona IPC, one-click launch, minimize, tray, retry and failed reveal checks passed')
  } finally {
    cp.spawn = spawn
    syncBuiltinESMExports()
    const exited = child && child.exitCode === null && child.signalCode === null
      ? once(child, 'exit', { signal: AbortSignal.timeout(5000) }) : null
    preview.close()
    await exited
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
  }
}
