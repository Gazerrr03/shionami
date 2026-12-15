// Exercise the real game from the top floor to the tideline, with no private
// journal, AI service or microphone. Wait on visible controls, not wall time.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { promenade } from '../../src/game/stroll.ts'

const server = await preview({ secure: false, graphics: true })
let browser
const modes = process.argv.slice(2)
const report = {
  scope: 'Chromium desktop, emulated touch viewport and IWER Quest 3. No real HMD or microphone.',
  tests: {},
}
try {
  for (const folder of ['output/qa', 'output/playwright', '.work/stroll'])
    mkdirSync(folder, { recursive: true })
  browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: [...server.args, '--deny-permission-prompts'],
  })
  for (const mode of modes.length ? modes : ['desktop', 'phone', 'xr', 'reduced']) {
    await server.call('forget', { confirm: true })
    const phone = mode === 'phone',
      headset = mode === 'xr',
      guided = !headset && mode !== 'reduced'
    const p = await browser.newPage(
      phone
        ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
        : { viewport: { width: 1368, height: headset ? 684 : 818 } },
    )
    p.setDefaultTimeout(21000)
    const seen = (report.tests[mode] = { stops: [], events: [], mic: 0, errors: [] })
    const xr = headset ? await emulate(p) : null
    if (mode === 'reduced') await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.addInitScript(() => {
      window.steps = 0
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer?.length === 8640 && this.buffer.sampleRate === 24000) window.steps++
        return start.apply(this, args)
      }
    })
    p.on('pageerror', (e) => seen.errors.push(e.message))
    p.on('request', (r) => {
      if (r.url().endsWith('/api/event')) seen.events.push(r.postDataJSON().name)
      if (r.url().endsWith('/api/hear')) seen.mic++
    })
    const snap = async (id, publish = false) => {
      await p.screenshot({
        path: (publish ? 'output/playwright/' : '.work/stroll/') + 'walk-' + mode + '-' + id + '.png',
      })
    }
    const waitFor = (id, word) =>
      p.waitForFunction(
        ([id, text]) => document.getElementById(id).textContent.includes(text),
        [id, word],
      )
    const talk = async (text) => {
      if (!(await p.isVisible('#message'))) await p.click('#type')
      await p.fill('#message', text)
      await p.press('#message', 'Enter')
    }
    const enter = async () => {
      await p.click('#where')
      await p.getByRole('button', { name: '从客厅散步到海边', exact: true }).click()
    }
    try {
      console.log('Starting', mode)
      await p.goto(server.local)
      await p.waitForSelector('#hud:visible')
      if (!phone) await p.click('#speaker')
      if (xr) {
        await p.click('#vr')
        await p.waitForFunction(() => window.framesRendered > 16)
        await xr.aim(1)
        await xr.trigger()
        await xr.aim(7, 9)
        await snap('menu', true)
        await xr.trigger()
      } else if (phone) await enter()
      else {
        await talk('你能陪我散散步吗？')
        await waitFor('proposal', '从客厅走到海边')
        await waitFor('words', '一直走到海边')
        await snap('invite', true)
        await p.click('#decline')
        await p.waitForSelector('#offer', { state: 'hidden' })
        await enter()
      }
      await waitFor('words', '前面等你')
      await p.waitForTimeout(900)
      await snap('start', true)
      const follow = guided ? '跟着mate走' : '跟上mate'
      for (let i = 0; i < (guided ? 1 : promenade.length); i++) {
        await waitFor('proposal', follow)
        await p.waitForTimeout(670)
        assert.equal(await p.innerText('#proposal'), follow)
        assert.deepEqual(seen.events, [])
        seen.stops.push(await p.innerText('#place'))
        console.log(mode, i, seen.stops[i])
        await snap('wait' + i)
        if (xr && i === 1) await snap('cue', true)
        if (mode === 'desktop' && i === 0) {
          await talk('我们现在要去哪儿呀？')
          await waitFor('words', '接着往海边走')
          await snap('wait', true)
        }
        if (xr) {
          await xr.aim(1, 5)
          await xr.trigger()
        } else await p.click('#accept')
        await p.waitForFunction((s) => document.getElementById('proposal').textContent !== s, follow)
        await p.waitForTimeout(490)
        await snap('step' + i)
        if (xr) {
          // A cut never rotates the wearer. Look towards her and then
          // reorient the controller before operating the head-locked row.
          const { stop, view } = promenade[i]
          const yaw = Math.atan2(view[0] - stop[0], view[2] - stop[2])
          const pitch = Math.atan2(
            stop[1] - view[1] - 0.229,
            Math.hypot(view[0] - stop[0], view[2] - stop[2]),
          )
          await p.evaluate(
            ([a, b]) => {
              const { cos, sin } = Math
              device.quaternion.set(cos(a) * sin(b), sin(a) * cos(b), -sin(a) * sin(b), cos(a) * cos(b))
            },
            [yaw / 2, pitch / 2],
          )
          await xr.frames(7)
          await snap('turn' + i)
          if (i === 1) await snap('stairs', true)
          await p.evaluate(() => device.quaternion.set(0, 0, 0, 1))
          await xr.frames(4)
        }
        if (i === 1 || i === 5 || i === 7) {
          await p.waitForTimeout(1150)
          await snap('along' + i)
        }
      }
      if (guided) {
        await waitFor('proposal', '停下脚步')
        if (mode === 'desktop') {
          await talk('你能走慢一点吗？')
          await waitFor('words', '我走慢一点')
          await p.waitForTimeout(740)
          await snap('pace', true)
          await talk('正常走吧')
          await waitFor('words', '按刚才的步子')
        }
        const views = { 楼梯: 'stairs', 走廊: 'passage', 玄关: 'entry', 庭院: 'path', 海边: 'bay' }
        let checkpoint = 0,
          last = ''
        while (!seen.events.includes('stroll')) {
          const label = await p.innerText('#place')
          if (label !== last) {
            seen.stops.push(label)
            if (views[label]) await snap(views[label], true)
            if (label === '玄关' && !seen.listened) {
              await talk('今天有点累，先听我说完。')
              await waitFor('proposal', '轮到mate说')
              await p.waitForTimeout(900)
              const count = await p.evaluate(() => window.steps)
              await snap('listen', true)
              await p.waitForTimeout(1380)
              assert.equal(await p.evaluate(() => window.steps), count)
              await p.click('#decline')
              await waitFor('proposal', '继续散步')
              assert.equal(await p.innerText('#place'), '玄关')
              await p.click('#accept')
              await waitFor('proposal', '停下脚步')
              seen.listened = true
            }
            if (label === '楼梯' && !seen.paused) {
              await p.waitForTimeout(430)
              if (phone) await p.click('#accept')
              else await talk('等我一下。')
              await waitFor('proposal', '继续散步')
              if (!phone) await waitFor('words', '在这儿等你')
              await p.waitForTimeout(880)
              const count = await p.evaluate(() => window.steps)
              await snap('pause', true)
              await p.waitForTimeout(1630)
              assert.equal(await p.evaluate(() => window.steps), count)
              assert.equal(await p.innerText('#place'), '楼梯')
              if (phone) await p.click('#accept')
              else await talk('接着走吧。')
              await waitFor('proposal', '停下脚步')
              seen.paused = true
            }
          }
          last = label
          if (checkpoint++ > 160) throw Error('DeepSeek did not reach the shore')
          if (process.env.SURVEY) await snap('guided' + String(checkpoint).padStart(3, '0'))
          await p.waitForTimeout(process.env.SURVEY ? 660 : 430)
        }
        assert.ok(seen.stops.includes('庭院'))
        assert.ok(seen.stops.includes('楼梯'))
        assert.ok(seen.stops.includes('玄关'))
        assert.ok(seen.paused)
        assert.ok(seen.listened)
      }
      await waitFor('words', '在楼上')
      await waitFor('proposal', '捡起海玻璃')
      assert.equal(await p.innerText('#place'), '海边')
      assert.deepEqual(seen.events, ['stroll'])
      seen.footsteps = await p.evaluate(() => window.steps)
      if (phone) assert.ok(seen.footsteps >= 65)
      else assert.equal(seen.footsteps, 0)
      await snap('shore', true)
      if (mode === 'desktop') {
        await talk('还记得我们一起散步吗？')
        await waitFor('words', '穿过小院')
        await snap('answer', true)
        await enter()
        await waitFor('proposal', follow)
        await p.getByRole('button', { name: '结束散步', exact: true }).click()
        await p.waitForSelector('#offer', { state: 'hidden' })
        await p.waitForTimeout(1240)
        assert.equal(await p.innerText('#place'), '客厅')
        assert.deepEqual(seen.events, ['stroll'])
      }
      assert.equal(seen.mic, 0)
      assert.deepEqual(seen.errors, [])
      if (xr) await p.evaluate(() => session.end())
    } catch (error) {
      await snap('failed').catch(() => {})
      console.log(mode, seen)
      throw error
    } finally {
      await p.close()
    }
  }
  console.log('Walk checks passed')
  if (!modes.length) writeFileSync('output/qa/stroll.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  await server.close()
}
