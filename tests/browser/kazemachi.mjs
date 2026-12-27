// Standalone, local integration test. No game saves or existing user browser data.
// Run after generating the town. Screenshots go to the ignored QA folder.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { browse } from '../../studio/engine/cli.mjs'
import { workspace } from '../../studio/engine/files.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const output = 'output/playwright/kazemachi/'
mkdirSync(output, { recursive: true })
const work = workspace(root)
if (process.argv.includes('--pilot')) {
  // Tests can mount a short, locally printed shot while the film is rendering.
  const location = new URL('../../.work/kaze/dev/lighthouse.mp4', import.meta.url)
  const demo = { size: statSync(location).size, path: fileURLToPath(location), type: 'video/mp4' }
  const asset = work.cityFile
  work.cityFile = name => name === 'Kazemachi.mp4' ? demo : asset(name)
}
const server = browse(work)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.setDefaultTimeout(90000)
  page.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
  page.on('console', line => {
    if (line.type() === 'error' && !line.location().url.endsWith('/favicon.ico')) errors.push(line.text().slice(0, 210))
  })
  page.on('response', r => { if (r.url().includes('/kazemachi/') && !r.ok()) errors.push(r.url()) })
  const url = 'http://127.0.0.1:' + server.address().port + '/?walk=1#worlds/kazemachi.json@windroad'
  const shot = async name => {
    console.log('View', name, await page.locator('.townTheater .vpHudBadge').textContent())
    await page.screenshot({ path: output + name + '.png', timeout: 60000 })
  }
  const key = s => page.keyboard.press(s)
  const tap = name => page.locator('.townTheater').getByRole('button', { name, exact: true }).click()
  const visible = css => page.locator(css).waitFor({ state: 'visible' })
  await page.goto(url)
  await visible('.townTheater[open] .townTools')
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles) > 1000)
  await shot('cape')
  if (process.argv.includes('--halls')) {
    const street = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas[data-triangles]')
      const frames = [performance.now()]
      for (let i = 0; i < 48; ++i) frames.push(await new Promise(requestAnimationFrame))
      return { draws: canvas.dataset.draws, triangles: canvas.dataset.triangles,
        hz: Math.round(47000 / (frames.at(-1) - frames[1])) }
    })
    console.log('Cape', street)
  }
  await key('n')
  if (await page.locator('.townHomes').isVisible()) await key('m')
  else {
    await visible('.townTrip:not(.townHint):not([hidden])')
    await shot('passerby')
    await key('n')
    await visible('.townTheater .vpHudBadge:has-text("風鈴坂")')
  }
  await key('o')
  await visible('.townTools button[aria-pressed="true"]')
  await key('m')
  await visible('.townHomes')
  await tap('5 · 10 分钟')
  assert.equal(await page.locator('.townList button').count(), 7)
  await shot('circle')
  await tap('住户的一天')
  assert.equal(await page.locator('.townList button').count(), 4)
  await shot('resident')
  if (await page.locator('.townPerson button').textContent() === '本人视角') {
    const at = await page.locator('.townHomes select:nth-of-type(2)').inputValue()
    await tap('本人视角')
    await visible('.townTrip:not(.townHint):not([hidden])')
    await shot('eyes')
    await key('m')
    assert.equal(await page.locator('.townHomes select:nth-of-type(2)').inputValue(), at)
  }
  await tap('全町索引')
  await tap('从这里')
  assert.equal(await page.locator('.townSearch button').getAttribute('aria-pressed'), 'true')
  assert.ok(await page.locator('.townList button').count() > 260)
  await page.locator('.townSearch input').fill('電車 station')
  await page.locator('.townSearch input').fill('站台')
  assert.equal(await page.locator('.townList button').count(), 4)
  await tap('到目的地')
  await key('v')
  await visible('.townTicket')
  await shot('tickets')
  const line = page.locator('.townBus .townTransit select')
  assert.equal(await line.locator('option').count(), 6)
  let stops = 0
  for (let i = 0; i < 6; i++) {
    await line.selectOption({ index: i })
    stops += await page.locator('.townBus .townLine button').count()
  }
  assert.equal(stops, 36)
  await tap('靠窗坐')
  await visible('.townTrip:not(.townHint):not([hidden])')
  await page.waitForTimeout(2290)
  await shot('train')
  await key('v')
  await key('r')
  await page.keyboard.down('Shift')
  await page.waitForTimeout(3060)
  await page.keyboard.up('Shift')
  await shot('cable')
  await key('r')
  await page.locator('.townView').selectOption('windroad')
  await visible('.townTheater .vpHudBadge:has-text("風鈴坂")')
  await key('v')
  assert.equal(await line.inputValue(), '岬　風鈴坂')
  assert.equal(await page.locator('.townBus .townStations select').first().inputValue(), '風鈴坂')
  for (const [i, name] of [[0, 'windbus'], [1, 'beachbus'], [3, 'shuttle']]) {
    if (i) { await key('v'); await line.selectOption({ index: i }) }
    await tap('乘巴士')
    await visible('.townTrip:not(.townHint):not([hidden])')
    await page.keyboard.down('Shift')
    await page.waitForTimeout(1720)
    await page.keyboard.up('Shift')
    await shot(name)
    await tap('直接到站')
    assert.equal(await page.locator('.townTools button').filter({ hasText: '下车' }).count(), 0)
  }
  if (process.argv.includes('--sea')) {
    const wait = label => page.locator('.townTrip:not([hidden])')
      .getByRole('button',{name:label,exact:true}).waitFor({state:'visible'})
    await page.locator('.townView').selectOption('minato')
    await visible('.townTheater .vpHudBadge:has-text("風待港")')
    await shot('minato')
    await key('v')
    await visible('.townTicket')
    await tap('搭船')
    await wait('去后甲板')
    await shot('bow')
    await key('e')
    await wait('去船头')
    await shot('stern')
    await page.keyboard.down('Shift')
    await page.waitForTimeout(4700)
    await shot('wake')
    await tap('去船头')
    await wait('去后甲板')
    await page.waitForTimeout(4500)
    await shot('island')
    await wait('进分校')
    await shot('ferry')
    for (const [button, next, name] of [
      ['进分校','听课','schoolgate'], ['听课','看鱼群','register'],
      ['看鱼群','看水母','amamo'], ['看水母','去海边','kurage'],
      ['去海边','去看海龟','ramp'], ['去看海龟','回码头','pool'], ['回码头','搭船回町','gate'],
    ]) {
      await tap(button)
      await wait(next)
      await page.waitForTimeout(218)
      await shot(name)
    }
    await page.keyboard.up('Shift')
    await tap('搭船回町')
    await wait('直接靠岸')
    await key('e')
    await wait('去船头')
    await shot('homebound')
    await tap('直接靠岸')
    await visible('.townTheater .vpHudBadge:has-text("風待港")')
    await shot('berth')
    await key('f')
    await wait('去后甲板')
    await key('f')
    await wait('进分校')
    await key('f')
    await wait('去后甲板')
    await key('f')
    await visible('.townTheater .vpHudBadge:has-text("風待港")')
  }
  if (process.argv.includes('--trail')) {
    await page.locator('.townView').selectOption('okishima')
    await visible('.townTheater .vpHudBadge:has-text("沖の島")')
    await key('v')
    await visible('.townTicket')
    await shot('islandfare')
    await page.keyboard.down('Shift')
    for (const [label, next, name] of [
      ['走灯塔线','到栈桥','trailstart'], ['到栈桥','绕过海崖','ties'], ['绕过海崖','上山','pines'],
      ['上山','登灯塔','white'], ['登灯塔','看全景','north'], ['看全景','下灯塔','compass'],
      ['下灯塔','看花海','bluff'], ['看花海','去潮间带','flowers'], ['去潮间带','回分校','flats'],
      ['回分校','回码头','eastgate'], ['回码头','搭船回町','homepier'],
    ]) {
      await tap(label)
      await page.locator('.townTrip:not([hidden])').getByRole('button',{name:next,exact:true}).waitFor({state:'visible'})
      await page.waitForTimeout(224)
      await shot(name)
    }
    await page.keyboard.up('Shift')
    await tap('搭船回町')
    await tap('直接靠岸')
    await visible('.townTheater .vpHudBadge:has-text("風待港")')
  }
  await key('k')
  await visible('.townScreen')
  await shot('house')
  if (process.argv.includes('--pilot') || (await (await fetch('http://127.0.0.1:' + server.address().port +
      '/kazemachi/now.json')).json()).showing) {
    await tap('放映')
    await page.waitForFunction(() => {
      const v = document.querySelector('.townProjection video')
      return v.currentTime > .15 && v.readyState >= 2
    })
    await page.locator('.townProjection video').evaluate(v => { v.pause(); v.currentTime = 2 })
    await page.waitForFunction(() => !document.querySelector('.townProjection video').seeking)
    await page.waitForTimeout(310)
    await shot('projection')
    await tap('全幅')
    await visible('.townProjection:not([hidden])')
    await page.waitForFunction(() => document.querySelector('.townProjection video').currentTime > 2.05)
    await shot('theater')
    await tap('回到座位')
  }
  await key('e')
  await page.locator('.townScreen').waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.townProjection video').getAttribute('src'), null)
  await key('j')
  await visible('.townAlbum')
  assert.equal(await page.locator('.townAlbum section button').count(), 8)
  await shot('album')
  await page.locator('.townAlbum section button').first().click()
  await visible('.townHint')
  await key('m')
  await tap('进屋看看')
  await shot('entrance')
  if (work.cityData('world').keepsakes) {
    const inspect = page.locator('.townInspect:not(.townWrite)')
    await inspect.waitFor({state:'hidden'})
    await key('m')
    await key('i')
    await visible('.townLetter')
    await shot('keepsake')
    await key('i')
    await inspect.waitFor({state:'hidden'})
    await key('m')
    await key('i')
    await tap('出门走走')
    await visible('.townTrip:not(.townHint):not([hidden])')
    await page.waitForTimeout(530)
    await shot('fromshelf')
    await tap('结束')
  }
  await key('m')
  await tap('5 · 10 分钟')
  await tap('跟着走')
  await page.waitForTimeout(620)
  await key('w')
  await shot('onfoot')
  await tap('结束')
  await page.locator('.townView').selectOption('moon')
  await key('m')
  await tap('全町索引')
  await tap('从这里')
  await page.locator('.townSearch input').fill('星の座')
  assert.equal(await page.locator('.townList button').count(), 2) // The cinema and its bus stop
  await page.locator('.townList button').filter({ has: page.getByText('星の座', { exact: true }) }).click()
  await shot('route')
  await tap('到目的地')
  await tap('入场')
  await page.waitForTimeout(3410)
  await shot('ticketgate')
  await tap('结束')
  if (process.argv.includes('--halls')) {
    for (const [where, action, capture] of [
      ['售票机','进站','ekiInside'], ['榻榻米茶室','喝茶','teahouse'],
      ['临窗阅览室','上楼','reading'], ['四楼教室','上楼','class'],
      ['鲜鱼竞拍台','进场','fresh'], ['行星仪展厅','上楼','starsInside'],
    ]) {
      await key('m')
      await tap('全町索引')
      await page.locator('.townSearch input').fill(where)
      assert.equal(await page.locator('.townList button').count(), 1)
      await tap('到目的地')
      await tap(action)
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("' + where + '")')
      await page.keyboard.up('Shift')
      await page.waitForTimeout(410)
      await shot(capture)
      if (capture === 'teahouse') {
        await tap('回入口')
        await page.keyboard.down('Shift')
        await visible('.townTrip:has(button:has-text("喝茶")):has-text("抵达")')
        await page.keyboard.up('Shift')
      }
      await tap('结束')
    }
  }
  await page.locator('.townView').selectOption('ginza')
  for (let i = 0; i < 3; ++i) await tap(['晴昼','午后','夕照'][i])
  await key('p')
  await shot('evening')
  await key('p')
  await page.locator('.townView').selectOption('windroad')
  await shot('streetlights')
  await key('g')
  await shot('overview')
  await tap('暮色')
  await tap('夜航')
  await tap('早雾')
  await shot('dayview')
  await key('h')
  await visible('.viewportHost .townTools')
  if (process.argv.includes('--stairs')) {
    await page.goto(url.replace('?walk=1', '?walk=1&parcel=stair-tsuki&visit=1&sky=indigo'))
    await visible('.townTheater[open] .townTools')
    await page.keyboard.down('Shift')
    await visible('.townTrip:has(button:has-text("回入口")):has-text("月兔")')
    await page.keyboard.up('Shift')
    await shot('tsuki')
    await tap('结束')
    await key('m')
    await tap('全町索引')
    await page.locator('.townSearch input').fill('坂道与小景')
    assert.equal(await page.locator('.townList button').count(), 14)
    await page.locator('.townSearch input').fill('金鱼')
    assert.equal(await page.locator('.townList button').count(), 1)
    await tap('到目的地')
    await tap('看金鱼')
    await visible('.townTrip:has(button:has-text("回入口")):has-text("金鱼钵")')
    await shot('kingyo')
  }
  if (process.argv.includes('--shiomi')) {
    const { default: sharp } = await import('sharp')
    const testGlass = async enabled => {
      await page.goto(url.replace('walk=1','walk=1&mirrors='+(enabled?'on':'off')).replace('@windroad','@mirror'))
      await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles) > 1000)
      await visible('.townTheater[open] .townTools')
      assert.equal(await page.locator('.townView option[value="mirror"]').count(), 1)
      await key('p')
      await page.evaluate(async () => { for (let n=0;n<5;++n) await new Promise(requestAnimationFrame) })
      const file = await page.screenshot({ path: output+(enabled?'mirror':'mirror-sky')+'.png' })
      await key('p')
      return sharp(file).extract({ left: 584, top: 310, width: 100, height: 100 }).removeAlpha().raw().toBuffer()
    }
    const sky = await testGlass(false)
    const road = await testGlass(true)
    let diff = 0
    for (let i=0;i<sky.length;i++) diff += Math.abs(sky[i]-road[i])
    console.log('Mirror mean absolute difference',diff/sky.length)
    assert.ok(diff/sky.length > 8)
    await page.locator('.townView').selectOption('madobe')
    await shot('nagi')
    await key('o')
    for (const [where, action, capture] of [
      ['吹竿与熔炉','看吹制','kobo'],['竹筒下的琴声','过桥','suikinkutsu'],['临海足汤','进门','ashiyu'],
    ]) {
      await key('m')
      await tap('全町索引')
      await page.locator('.townSearch input').fill(where)
      assert.equal(await page.locator('.townList button').count(), 1)
      await tap('到目的地')
      await tap(action)
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("' + where + '")')
      await page.keyboard.up('Shift')
      await page.waitForTimeout(328)
      await shot(capture)
      await tap('结束')
    }
    await visible('.townTheater :text("泡脚看海")')
    await key('e')
    await visible('.townTheater :text("硝子の湯　·　拖动环顾")')
    await shot('seat')
    await key('e')
    await visible('.townTheater :text("泡脚看海")')
  }
  if (process.argv.includes('--ginza')) {
    await page.goto(url.replace('?walk=1','?walk=1&sky=indigo').replace('windroad','tanabata'))
    await visible('.townTheater[open] .townTools')
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles) > 1000)
    await shot('seven')
    await page.locator('.townView').selectOption('pianola')
    await visible('.townSit:has-text("弹街角钢琴")')
    await shot('school-piano')
    await key('e')
    const label = page.locator('.townScreen span')
    await visible('.townScreen:has-text("黑键")')
    const value = async () => (await label.textContent()).split('　')[0]
    assert.equal(await value(), 'C4')
    await page.keyboard.down('Space')
    await page.keyboard.down('g')
    assert.equal(await value(), 'F♯4')
    assert.ok((await label.textContent()).includes('延音'))
    await shot('black-key')
    await page.keyboard.up('g')
    await page.keyboard.up('Space')
    await key('ArrowLeft')
    await page.keyboard.down('c')
    assert.equal(await value(),'E3')
    await page.keyboard.up('c')
    await shot('keys')
    // The playable surface is part of the upright, not a HUD keyboard.
    const box = await page.locator('canvas[data-triangles]').first().boundingBox()
    const px = x => box.x + box.width * x
    const y = box.y + box.height * .637
    await page.mouse.move(px(.518),y)
    await page.mouse.down()
    const note = await value()
    assert.notEqual(note,'C3')
    await page.mouse.move(px(.556),y,{ steps: 6 })
    assert.notEqual(await value(),note)
    await page.mouse.up()
    assert.equal(await value(),'C3')
    await key('e')
    await visible('.townSit:has-text("弹街角钢琴")')
  }
  if (process.argv.includes('--hanabi')) {
    const { default: sharp } = await import('sharp')
    await page.goto(url.replace('walk=1', 'walk=1&sky=night&hanabi=1').replace('windroad','hanabi'))
    await visible('.townTheater[open] .townTools')
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles) > 1000)
    await visible('.townTheater .vpHudBadge:has-text("夕涼み桟敷")')
    const show = page.locator('.townTools button:has-text("花火")')
    const active = async state => assert.equal(await show.getAttribute('aria-pressed'), String(state))
    await active(true)
    await tap('暂停')
    await key('y')
    await active(false)
    // Compare the same frozen sky and sea before/after the initial double shell.
    const exposure = async label => {
      await key('p')
      await page.evaluate(async () => { for (let n=0;n<5;++n) await new Promise(requestAnimationFrame) })
      const file = await page.screenshot({ path: output+label+'.png' })
      await key('p')
      return sharp(file).removeAlpha().raw().toBuffer()
    }
    const base = await exposure('hanabi-sea')
    await tap('花火')
    await active(true)
    const stars = await exposure('hanabi-stars')
    let sky = 0, sea = 0
    for (let i=0; i<stars.length; i+=3) {
      if (stars[i] > base[i]+8) {
        const y = Math.floor(i / (1280*3))
        if (y < 474) ++sky
        if (y >= 521 && y < 636) ++sea
      }
    }
    console.log('Hanabi illuminated pixels', { sky, sea })
    assert.ok(sky > 600 && sea > 80)
    await tap('继续')
    await key('t')
    await active(false)
    await visible('.townTools button:has-text("早雾")')
    await key('y')
    await visible('.townTools button:has-text("夜航")')
    await key('y')
    await visible('.townTools button:has-text("早雾")')
    await key('o')
    await visible('.townTools button:has-text("静音")')
    await key('y')
    await page.locator('.townView').selectOption('matsuri')
    await shot('yatai')
    const freq = await page.evaluate(async () => {
      const frames = []
      for (let i=0;i<48;++i) frames.push(await new Promise(requestAnimationFrame))
      return Math.round(47000 / (frames.at(-1)-frames[0]))
    })
    console.log('Summer festival Hz', freq)
    for (const [where, action, capture] of [
      ['海风与刨冰','逛夜市','kori'], ['祭太鼓','登楼','taiko'], ['花火見物','观海','sajiki'],
    ]) {
      await key('m')
      await tap('全町索引')
      await page.locator('.townSearch input').fill(where)
      assert.equal(await page.locator('.townList button').count(), 1)
      await tap('到目的地')
      await tap(action)
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("' + where + '")')
      await page.keyboard.up('Shift')
      await shot(capture)
      await tap('结束')
    }
    await visible('.townSit:has-text("坐一会儿")')
    await key('e')
    await shot('summer-seat')
    await key('e')
    await key('o')
    await key('y')
    await active(false)
  }
  if (process.argv.includes('--brook')) {
    await page.goto(url.replace('@windroad','@tobiishi'))
    await visible('.townTheater[open] .townTools')
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles)>1000)
    await visible('.townTheater .vpHudBadge:has-text("蛍の河原")')
    await shot('crossing')
    await key('o')
    await visible('.townTools button:has-text("静音")')
    for(const [where, action, capture] of [
      ['水轮与二连杵','看水车','mortar'],['飞石与萤火','渡溪','hokke'],
    ]) {
      await key('m')
      await tap('全町索引')
      await page.locator('.townSearch input').fill(where)
      assert.equal(await page.locator('.townList button').count(), 1)
      await tap('到目的地')
      await tap(action)
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("' + where + '")')
      await page.keyboard.up('Shift')
      await shot(capture)
      await tap('回入口')
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("' + action + '"))')
      await page.keyboard.up('Shift')
      await tap('结束')
    }
    await page.locator('.townView').selectOption('hotaru')
    for(let j=0;j<3;j++) await key('t')
    await visible('.townTools button:has-text("暮色")')
    await key('p')
    await page.waitForTimeout(747)
    await shot('fireflies')
    await key('p')
    await key('o')
  }
  if (process.argv.includes('--post')) {
    await page.goto(url)
    await visible('.townTheater[open] .townTools')
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles)>1000)
    await page.waitForTimeout(920)
    await key('j')
    await tap('留影')
    await visible('.townAlbum small:has-text("留影已收好")')
    await key('j')
    const card=page.locator('.townPost')
    const save=async name=>{
      const download=page.waitForEvent('download')
      await card.locator('.townGo').click()
      const file=await download
      assert.match(file.suggestedFilename(),/風待町.*\.png$/)
      await file.saveAs(output+name+'.png')
      assert.ok(statSync(output+name+'.png').size>75000)
    }
    const branches=['風待郵便局','青葉郵便局','西岬分室']
    for (const [i,name] of branches.entries()) {
      await key('m')
      if (!await page.locator('.townSearch input').isVisible()) await tap('全町索引')
      await page.locator('.townSearch input').fill(name)
      assert.equal(await page.locator('.townList button').count(),1)
      await tap('到目的地')
      await tap('写明信片')
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("书写台")')
      await page.keyboard.up('Shift')
      await visible('.townWrite')
      await key('i')
      await visible('.townPost b:has-text("'+name+'")')
      if (i===0) await card.locator('textarea').fill('沿着坡往海边走的时候，风铃一直响。')
      await tap('盖邮戳')
      await visible('.townPost small:has-text("风景印 '+(i+1)+' / 3")')
      if (!i) await save('tegami-day')
      await tap('换成版画')
      await save('tegami-'+i)
      await shot('letter-'+i)
      await card.locator('textarea').focus()
      await key('Escape')
      await card.waitFor({state:'hidden'})
      await tap('回入口')
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("写明信片"))')
      await page.keyboard.up('Shift')
      await tap('结束')
    }
  }
  if (process.argv.includes('--neighbourhood')) {
    await page.goto(url)
    await visible('.townTheater[open] .townTools')
    await page.waitForFunction(() => Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles)>1000)
    const tour=async (name,label,title,stamp)=>{
      await key('m')
      if (!await page.locator('.townSearch input').isVisible()) await tap('全町索引')
      await page.locator('.townSearch input').fill(name)
      assert.equal(await page.locator('.townList button').count(),1, name)
      await tap('到目的地')
      await tap(label)
      await page.keyboard.down('Shift')
      await visible('.townTrip:has(button:has-text("回入口")):has-text("'+title+'")')
      await page.keyboard.up('Shift')
      await page.waitForTimeout(736)
      if (stamp.startsWith('tea-')) {
        await visible('.townSit:has-text("窗边喝茶")')
        await key('e')
        await visible('.townScreen:has-text("窗边茶席")')
        await page.waitForTimeout(233)
      }
      await key('p')
      await page.waitForTimeout(527)
      await shot(stamp)
      await key('p')
      if (stamp.startsWith('tea-')) {
        await key('e')
        await visible('.townSit:has-text("窗边喝茶")')
      } else {
        await tap('回入口')
        await page.keyboard.down('Shift')
        await visible('.townTrip:has(button:has-text("'+label+'"))')
        await page.keyboard.up('Shift')
        await tap('结束')
      }
    }
    await tour('ゆき動物','看柴犬','柴犬','shiba')
    await tour('山手道場','上剑道场','剑道服','keikogi')
    await tour('汐の湯','看浴场壁画','富士山','yuzu')
    for(const [i,name] of ['旅館 凪','浜辺の宿','御宿 夕映'].entries())
      await tour(name,'楼上喝茶',i===1?'客室':'和室','tea-'+i)
  }
  if (errors.length) throw new Error(errors.slice(0, 5).join('\n'))
  console.log('Kazemachi viewport OK')
} finally {
  await browser?.close()
  server.close()
}
