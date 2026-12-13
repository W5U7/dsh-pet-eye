import { managePersonas } from '../src/personas.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 780, height: 590 } })
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.setDefaultTimeout(3500)
  let personaRecord
  const credentials = {
    readRecord: async () => personaRecord,
    modifyRecord: async (_, apply) => { personaRecord = apply(personaRecord) },
  }
  await page.exposeFunction('managePersonas', change => managePersonas(credentials, change))
  const petImage = 'data:image/png;base64,' + readFileSync(process.env.EYES_PET_ICON || 'preview/assets/whale-glasses.png').toString('base64')
  await page.addInitScript(petImage => {
    const sample = document.createElement('canvas')
    sample.width = 800
    sample.height = 430
    const ctx = sample.getContext('2d')
    const events = {}
    const mock = window.mock = { calls: 0, sent: [], events, counter: 0, override: null, invalid: false }
    const config = { requestIntervalMs: 600000, compareFrames: true }
    function icon(color, glyph) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 44
      const c = canvas.getContext('2d')
      c.fillStyle = color
      c.beginPath()
      c.roundRect(2, 2, 40, 40, 10)
      c.fill()
      c.fillStyle = 'white'
      c.font = 'bold 22px sans-serif'
      c.textAlign = 'center'
      c.fillText(glyph, 22, 30)
      return canvas.toDataURL()
    }
    window.windowPreview = {
      artwork: async () => ({ok:true, image:petImage}),
      personas: change => window.managePersonas(change),
      shortcuts: async (value = {}) => ({ ok: true, shortcuts: value }),
      list: async (_, __, icons) => ({ ok: true, windows: [
        { id: 'one', title: mock.subtitle || '海风来信 · 浏览器', icon: icons ? icon('#116bc7','◎') : null }, { id: 'two', title: '项目开发 · 编辑器', icon: icons ? icon('#4a52b3','<>') : null }, { id: 'bad', title: '失效窗口' },
      ] }),
      authorize: async id => id === 'bad' ? { ok: false, reason: 'unavailable' } : { ok: true, owner: id },
      bind: async (id, owner) => ({ ok: true, id, owner, target: { key: id } }),
      selectionChanged: async key => { mock.key = key; mock.override = null; return { ok: true } },
      defaults: async value => {
        if (value) Object.assign(config, value)
        return window.windowPreview.options(mock.key)
      },
      options: async (key, value) => {
        if (value) {
          mock.override = value.requestIntervalMs === config.requestIntervalMs && value.compareFrames === config.compareFrames
            ? null : value
        }
        return { ok: true, key, ...config, ...mock.override, followsDefault: !mock.override, defaults: {...config}, intervals: [10000,60000,120000,600000] }
      },
      capture: async (id, owner, key, focus) => {
        mock.calls++
        ctx.fillStyle = mock.calls % 2 ? '#23334f' : '#406ca8'
        ctx.fillRect(0,0,800,430)
        ctx.font = '34px sans-serif'
        ctx.fillStyle = '#ffffff'
        ctx.fillText('本机测试画面  ' + mock.calls, 250,200)
        const png = await (await new Promise(done => sample.toBlob(done))).arrayBuffer()
        if (mock.delay) await new Promise(done => setTimeout(done, mock.delay))
        return { ok: true, png, key, scope: { focus, session: mock.session } }
      },
      look: async (key, snapshotId) => {
        const data = await window.captureForPet(key, mock.model, snapshotId)
        if (!data.ok) return data
        mock.sent.push(data.jpeg)
        const record = { mode: 'manual', frameId: data.frameId, at: Date.now() }
        events.ObservationRecord({ ...record, state: 'requesting' })
        if (mock.pending) await new Promise(resolve => {mock.done = resolve})
        events.ObservationRecord({ ...record, state: 'reply', text: '回复 ' + mock.sent.length })
        return { ok:true }
      },
      follow: async (session, ids) => {
        mock.session = session
        mock.allowed = ids
        events.Observation({ session, following:true, state:'paused', focus:null })
        return { ok:true }
      },
      observe: async session => {
        mock.session = session
        events.Observation({ session, state:'paused', focus:null })
        return { ok:true }
      },
      pause: async (session, held) => {
        events.Observation({ session, state:'paused', reason:held?'manual':null, focus:null })
        return { ok:true }
      },
      stopObservation: async () => { mock.session = null; return {ok:true} },
      manualStop: async () => ({}),
      reveal: async () => ({}),
      chooseCloseAction: async () => ({}),
    }
    for (const name of ['Observation','Defaults','Shortcut','ObservationRecord','LookStatus','CloseRequest','TargetLost']) {
      window.windowPreview['on'+name] = handler => {events[name]=handler}
    }
  }, petImage)
  await page.goto(pathToFileURL(resolve('preview/index.html')).href)
  const screenshot = async name => {
    assert.equal(await page.evaluate(() => {
      const inBounds = el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight
      return [...document.querySelectorAll('body, main, #tools, #actions, #persona-dialog[open], #persona-form footer')].every(inBounds)
    }), true, 'layout overflow in '+name)
    if (await page.isVisible('#empty.home')) {
      assert.ok(await page.evaluate(() => {
        const art = document.querySelector('.illustration img').getBoundingClientRect()
        const title = document.querySelector('#status').getBoundingClientRect()
        const bottom = document.querySelector('#local-note').getBoundingClientRect()
        return art.bottom <= title.top && bottom.bottom <= innerHeight
      }), 'home overlap in '+name)
    }
    if (process.env.EYES_SNAP) await page.screenshot({ animations: 'disabled', path: resolve(process.env.EYES_SNAP, name+'.png') })
  }
  const text = id => page.locator('#'+id).innerText()
  const pick = async id => {
    await page.click(await page.isVisible('#pick') ? '#pick' : '#target')
    await page.click('#windows [data-id="'+id+'"]')
  }
  const choose = async id => {
    await pick(id)
    await page.waitForSelector('#frame:visible')
  }
  await page.evaluate(() => {
    mock.model = { endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-flash' }
    window.setVisionDestination(mock.model)
  })
  await page.waitForSelector('#empty.has-pet')
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('主人'))
  await screenshot('empty')
  await page.click('#settings')
  await screenshot('settings')
  await page.click('#privacy')
  assert.match(await text('privacy-dialog'), /api.deepseek.com/)
  await page.keyboard.press('Escape')
  await page.click('#pick-follow')
  assert.equal(await page.isChecked('#only-selected'), true)
  assert.equal(await page.isDisabled('#follow-start'), true)
  await page.check('#all-windows')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 530, height: 390 })
  await screenshot('empty-small')
  await page.evaluate(() => window.setVisionDestination(null))
  await page.click('#setup-help')
  assert.equal(await page.isVisible('#model-path'), true)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.setVisionDestination(mock.model))
  await page.setViewportSize({ width: 780, height: 590 })
  await page.click('#personas')
  await page.waitForSelector('#persona-heading:visible')
  assert.equal(await text('persona-heading'), '乖巧')
  assert.deepEqual(await page.locator('#persona-list button').allTextContents(), ['乖巧', '傲娇', '黏人', '慵懒', '调皮'])
  assert.match(await text('persona-description'), /Q版蓝发小女仆/)
  assert.match(await text('persona-example-label'), /美食视频/)
  await screenshot('persona')
  await page.click('#persona-list [data-id=tsundere]')
  assert.equal(await text('persona-heading'), '傲娇')
  await page.emulateMedia({colorScheme:'dark'})
  await screenshot('persona-tsundere')
  await page.click('#persona-list [data-id=witty]')
  assert.equal(personaRecord, undefined)
  await page.click('#persona-edit')
  assert.equal(await page.inputValue('#persona-name'), '调皮 副本')
  await page.keyboard.press('Escape')
  await page.click('#persona-new')
  await page.fill('#persona-name', '黏人')
  await page.fill('#persona-address', '同桌')
  await page.fill('#persona-style', '住在键盘角落的小猫。遇到好消息时，喜欢用猫的视角夸我两句。')
  await page.selectOption('#persona-limit', '32')
  await page.fill('#persona-example', '同桌，这个绿灯能分我一盏吗？')
  await page.click('#persona-form [type=submit]')
  await page.waitForSelector('#persona-error:visible')
  assert.equal(personaRecord, undefined)
  await page.fill('#persona-name', '小满')
  await page.click('#persona-form [type=submit]')
  await page.waitForSelector('#persona-dialog', { state: 'hidden' })
  assert.equal(await text('persona-current'), '小满')
  assert.equal(personaRecord.payload.custom[0].limit, 32)
  await page.click('#personas')
  await page.click('#persona-edit')
  await page.emulateMedia({colorScheme:'dark'})
  await screenshot('persona-edit')
  await page.fill('#persona-style', '看到进展就轻轻喵一声。')
  await page.click('#persona-form [type=submit]')
  await page.waitForSelector('#persona-dialog', { state: 'hidden' })
  assert.equal(personaRecord.payload.custom.length, 1)
  await page.click('#personas')
  await page.waitForSelector('#persona-heading:visible')
  assert.equal(await text('persona-description'), '看到进展就轻轻喵一声。')
  assert.equal(await text('persona-example-label'), '口吻示例')
  await screenshot('persona-custom')
  await page.setViewportSize({width:530,height:390})
  await page.click('#persona-list [data-id=original]')
  await screenshot('persona-small')
  assert.ok(await page.locator('#persona-list').evaluate(el => el.scrollHeight <= el.clientHeight))
  await page.click('#persona-use')
  await page.waitForSelector('#persona-dialog', { state: 'hidden' })
  assert.equal(personaRecord.payload.activeId, 'original')
  await page.click('#personas')
  await page.click('#persona-list button:last-child')
  await page.click('#persona-edit')
  await screenshot('persona-edit-small')
  await page.click('#persona-cancel')
  await page.click('#persona-delete')
  await page.click('#persona-keep')
  assert.equal(personaRecord.payload.custom.length, 1)
  await page.click('#persona-delete')
  await page.click('#persona-remove')
  await page.waitForSelector('#persona-delete', { state: 'hidden' })
  assert.equal(personaRecord.payload.custom.length, 0)
  await page.click('#persona-close')
  assert.equal(await page.evaluate(() => !mock.calls && !mock.sent.length), true)
  await page.setViewportSize({width:780,height:590})
  await page.emulateMedia({colorScheme:'light'})
  await page.click('#settings')
  await page.click('#options')
  assert.equal(await page.isVisible('#scopes'),false)
  assert.equal(await page.inputValue('#interval'),'600000')
  assert.equal(await page.isChecked('#compare'),true)
  await page.selectOption('#interval','60000')
  await page.uncheck('#compare')
  await page.click('#options-form [type=submit]')
  await page.click('#pick')
  await page.waitForSelector('#windows [data-id=one] img')
  assert.equal(await page.locator('#windows img').count(),2)
  await screenshot('picker')
  await page.fill('#search','未匹配')
  assert.equal(await page.locator('#windows button').count(),0)
  await page.fill('#search','海风')
  await page.press('#search','Enter')
  await page.waitForSelector('#frame:visible')
  assert.match(await text('scope'), /1 分钟/)
  await page.click('#settings')
  await page.click('#options')
  await page.click('#global')
  await page.selectOption('#interval','600000')
  await page.check('#compare')
  await page.click('#options-form [type=submit]')
  assert.match(await text('scope'), /10 分钟/)
  await page.click('#zoom')
  assert.equal(await page.getAttribute('#zoom','aria-pressed'),'true')
  await page.keyboard.press('Escape')
  assert.equal(await page.getAttribute('#zoom','aria-pressed'),'false')
  assert.deepEqual(await page.evaluate(()=>[mock.calls, mock.sent.length]),[1,0])
  await page.mouse.move(0,0)
  await page.click('#frame')
  await screenshot('selected')
  assert.equal(await page.evaluate(async () => {
    const id = mock.key
    const original = document.querySelector('#frame').src
    const missing = await window.captureForPet(id, mock.model)
    const pin = window.beginMenuLook(id)
    const wrong = await window.captureForPet(id, {...mock.model, model:'different'}, pin.snapshotId)
    const ok = await window.captureForPet(id, mock.model, pin.snapshotId)
    window.finishMenuLook(pin.snapshotId)
    const expired = await window.captureForPet(id, mock.model, pin.snapshotId)
    return !missing.ok && !wrong.ok && ok.jpeg === original && !expired.ok && mock.calls === 1
  }), true)
  await page.click('#destination')
  assert.match(await text('transfer-info'), /deepseek-flash/)
  await page.keyboard.press('Escape')
  await page.click('#look')
  await page.waitForFunction(()=>document.getElementById('recent-reply-text').textContent==='回复 1')
  assert.equal(await page.evaluate(()=>mock.sent[0] === document.getElementById('frame').src && mock.calls===1),true)
  await page.evaluate(() => mock.subtitle='另一个标签页')
  await page.evaluate(() => loadWindows(true))
  assert.match(await text('observe-status'), /标题已变化/)
  await page.evaluate(() => mock.subtitle='')
  await page.evaluate(() => loadWindows(true))
  await page.click('#preview')
  await page.waitForFunction(()=>!document.querySelector('#look').disabled)
  await page.evaluate(()=>{ mock.pending = true })
  await page.click('#look')
  await page.waitForFunction(()=>mock.sent.length===2)
  assert.match(await text('recent-reply-text'),/正在分析/)
  assert.equal(await page.evaluate(()=>mock.sent[1] !== mock.sent[0] && mock.calls===2),true)
  await screenshot('requesting')
  await page.evaluate(()=>mock.done())
  await page.click('#show-recent')
  assert.equal(await page.isDisabled('#look'),true)
  assert.equal(await page.evaluate(() => window.beginMenuLook(mock.key).ok), false)
  await page.click('#show-preview')
  await page.click('#scope')
  await page.selectOption('#interval','120000')
  await page.check('#compare')
  assert.equal(await page.locator('#options-dialog [role=switch]').count(),1)
  assert.doesNotMatch(await text('options-dialog'), /记住|\.exe/)
  await screenshot('options')
  await page.click('#options-form [type=submit]')
  assert.deepEqual(await page.evaluate(()=>mock.override),{ requestIntervalMs:120000, compareFrames:true })
  await page.click('#observe')
  assert.equal(await text('state'),'等待切回')
  await page.evaluate(()=>mock.events.Observation({session:mock.session,state:'active',focus:'a'}))
  assert.equal(await text('state'),'陪看中')
  await page.click('#pause')
  assert.equal(await text('state'),'已暂停')
  assert.equal(await page.evaluate(async()=> (await window.captureForObservation('a',{})).ok),false)
  await page.setViewportSize({width:530,height:390})
  await screenshot('small')
  await page.click('#pause')
  assert.equal(await text('state'),'自动暂停')
  await page.evaluate(()=>mock.events.Observation({session:mock.session,state:'active',focus:'b'}))
  assert.equal(await page.evaluate(async()=>{
    const first = await window.captureForObservation('b',{sendImage:true,compareFrames:true})
    const pair = await window.captureForObservation('b',{sendImage:true,compareFrames:true})
    mock.events.ObservationRecord({ frameId:pair.frameId,state:'requesting',mode:'continuous',at:Date.now() })
    return !first.jpeg && !!pair.beforeJpeg && pair.jpeg !== pair.beforeJpeg
  }),true)
  await page.click('#show-recent')
  await page.click('#compare-view')
  assert.match(await text('frame-size'),/变化前/)
  await screenshot('comparison')
  await page.click('#stop')
  assert.equal(await page.isVisible('#reply'), false)
  await pick('bad')
  await page.waitForSelector('#retry')
  assert.equal(await page.isDisabled('#look'),true)
  await page.setViewportSize({width:780,height:590})
  await page.emulateMedia({colorScheme:'dark'})
  await choose('two')
  await page.click('#observe')
  await choose('one')
  assert.equal(await page.evaluate(()=>mock.session),null)
  assert.match(await text('scope'),/10 分钟/)
  await screenshot('dark')
  await page.click('#settings')
  await page.click('#options')
  await page.selectOption('#interval','120000')
  await page.click('#options-form [type=submit]')
  await page.click('#settings')
  await page.click('#options')
  await page.click('#global')
  await page.selectOption('#interval','60000')
  await page.click('#options-form [type=submit]')
  assert.match(await text('scope'),/2 分钟/)
  await page.click('#settings')
  await page.click('#options')
  await page.click('#defaults')
  assert.equal(await page.inputValue('#interval'),'60000')
  await page.click('#options-form [type=submit]')
  assert.match(await text('scope'),/1 分钟/)
  await page.click('#settings')
  await page.click('#keys')
  await page.locator('#key-fields input').first().press('Control+Shift+Y')
  assert.equal(await page.locator('#key-fields input').first().inputValue(),'Ctrl+Shift+Y')
  await screenshot('keys')
  await page.click('#keys-form [type=submit]')
  await page.evaluate(()=>{ mock.delay=300 })
  await pick('two')
  await page.waitForTimeout(60)
  await page.evaluate(()=>{ mock.delay=0 })
  await choose('one')
  await page.waitForTimeout(350)
  assert.equal(await page.evaluate(()=>mock.key),'one')
  await page.evaluate(()=>mock.events.TargetLost(mock.key))
  assert.equal(await page.isDisabled('#look'),true)
  assert.equal(await page.isVisible('#frame'),false)
  await choose('one')
  await page.click('#target')
  await page.click('#unbind')
  assert.equal(await page.isVisible('#pick'),true)
  assert.equal(await page.evaluate(()=>mock.key),null)
  await page.click('#pick')
  await page.click('#follow')
  await page.mouse.move(0,0)
  assert.equal(await page.isChecked('#only-selected'),true)
  await screenshot('follow')
  await page.check('#only-selected')
  assert.equal(await page.isDisabled('#follow-start'),true)
  await page.click('#windows [data-id=one]')
  await page.click('#windows [data-id=two]')
  await page.mouse.move(0,0)
  assert.match(await text('follow-disclosure'), /每次 2 张 · 最短间隔 1 分钟/)
  await screenshot('follow-limit')
  await page.setViewportSize({width:530,height:390})
  await screenshot('follow-small')
  await page.click('#follow-start')
  await page.waitForFunction(()=>window.mock.allowed?.length===2)
  assert.deepEqual(await page.evaluate(()=>mock.allowed),['one','two'])
  assert.equal(await page.isVisible('#look'),false)
  assert.equal(await text('state'),'等待前台')
  await page.setViewportSize({width:780,height:590})
  await screenshot('follow-waiting')
  const switchTo = async id => page.evaluate(async id=>{
    mock.events.Observation({session:mock.session,state:'paused',focus:null,following:true})
    mock.events.Observation({session:mock.session,state:'active',focus:id,following:true,
      source:{id,owner:id,key:id,title:id==='one'?'海风来信 · 浏览器':'项目开发 · 编辑器'}})
    const sample=await window.captureForObservation(id,{sendImage:true,compareFrames:true})
    return sample.ok && !sample.jpeg
  },id)
  assert.equal(await switchTo('one'),true)
  assert.equal(await text('state'),'跟随中')
  assert.match(await text('target-name'),/海风来信/)
  await page.evaluate(()=>{mock.delay=240; mock.stale=window.captureForObservation('one',{sendImage:true,compareFrames:true})})
  await page.waitForTimeout(50)
  await page.evaluate(()=>{mock.delay=0})
  assert.equal(await switchTo('two'),true)
  assert.equal(await page.evaluate(async()=>(await mock.stale).ok),false)
  assert.match(await text('target-name'),/项目开发/)
  assert.equal(await page.evaluate(async()=>{
    const sample=await window.captureForObservation('two',{sendImage:true,compareFrames:true})
    return sample.beforeScope?.focus==='two' && sample.scope.focus==='two' && !!sample.jpeg
  }),true)
  await screenshot('following')
  await page.click('#pause')
  assert.equal(await text('state'),'已暂停')
  assert.equal(await page.evaluate(async()=> (await window.captureForObservation('two',{})).ok),false)
  await page.click('#pause')
  assert.equal(await switchTo('one'),true)
  await page.click('#stop')
  assert.equal(await page.isVisible('#frame'),false)
  assert.equal(await page.isVisible('#pick'),true)
  await page.click('#pick')
  await page.click('#follow')
  assert.equal(await page.isChecked('#only-selected'), true)
  await page.check('#all-windows')
  assert.equal(await page.getAttribute('#follow','aria-pressed'),'true')
  await screenshot('follow-all')
  await page.click('#follow-start')
  await page.waitForFunction(()=>mock.allowed===null && !!mock.session)
  await page.click('#target')
  await page.click('#fixed')
  await page.click('#windows [data-id=one]')
  await page.waitForSelector('#frame:visible')
  assert.equal(await page.evaluate(()=>mock.session),null)
  assert.equal(await page.isVisible('#look'),true)
  await page.evaluate(async () => {
    mock.pending = false
    await mock.events.Shortcut('look')
  })
  assert.ok(await page.evaluate(() => mock.sent.at(-1) === document.querySelector('#frame').src))
  await page.evaluate(() => { snapshot.at = Date.now() - 9 * 60_000; frameAge() })
  assert.match(await text('frame-size'), /9 分钟前/)
  assert.equal(await page.locator('#frame-size.aged').count(), 1)
  await page.keyboard.press('Control+,')
  await page.waitForSelector('#settings-panel:visible')
  await page.keyboard.press('Escape')
  await page.setViewportSize({width:530,height:390})
  await page.evaluate(() => {
    mock.subtitle = 'A'.repeat(80)
    window.setVisionDestination({ endpoint: 'https://long-subdomain-for-a-local-test-only.example.invalid/chat/completions', model: 'mock' })
  })
  await page.click('#retry')
  await page.waitForSelector('#frame:visible')
  await page.evaluate(() => loadWindows(true))
  await screenshot('long-title')
  assert.equal(await page.locator('#destination').evaluate(el => el.scrollHeight <= el.clientHeight), true)
  await page.click('#destination')
  await screenshot('privacy-small')
  await page.keyboard.press('Escape')
  await page.click('#target')
  await page.click('#unbind')
  await page.setViewportSize({width:780,height:590})
  await screenshot('empty-dark')
  assert.deepEqual(errors,[])
  console.log('Browser interaction checks passed')
} finally {
  await browser.close()
}
