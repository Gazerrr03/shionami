// Real game in Chromium. Observe Web Audio nodes and the ordinary talk API.
// No in-game debug API, model, capture permission, or personal save is used.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { length, score } from '../../src/game/recital.ts'

const server = await preview({ secure: false, graphics: true })
let browser
try {
  for (const folder of ['qa', 'playwright']) mkdirSync('output/' + folder, { recursive: true })
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...server.args, '--deny-permission-prompts', '--autoplay-policy=no-user-gesture-required'],
  })
  const results = {},
    errors = []
  for (const mode of ['phone', 'xr', 'desktop']) {
    await server.call('forget', { confirm: true })
    const phone = mode === 'phone',
      headset = mode === 'xr'
    const p = await browser.newPage(
      phone
        ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1440, height: headset ? 720 : 862 } },
    )
    p.setDefaultTimeout(20000)
    p.on('pageerror', (e) => errors.push(e.message))
    const xr = headset ? await emulate(p) : null
    const count = (results[mode] = { recitals: 0, voiceInputs: 0, queries: [] })
    p.on('request', (r) => {
      if (r.url().endsWith('/api/hear')) count.voiceInputs++
      if (r.url().endsWith('/api/event') && r.postDataJSON().name === 'recital') count.recitals++
      if (r.url().endsWith('/api/talk')) {
        const { invite, playing, seated, recital } = r.postDataJSON()
        count.queries.push({ invite, playing, seated, recital })
      }
    })
    await p.addInitScript(() => {
      window.songs = []
      const original = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (at, ...options) {
        if (!this.loop && this.buffer?.numberOfChannels === 2) {
          const play = { at, duration: this.buffer.duration, stop: null, node: this }
          songs.push(play)
          this.addEventListener('ended', () => (play.stop = this.context.currentTime))
        }
        return original.call(this, at, ...options)
      }
    })
    const snap = async (suffix) =>
      p.screenshot({ path: 'output/playwright/recital-' + mode + suffix + '.png' })
    const say = async (line) => {
      if (!(await p.isVisible('#message'))) await p.click('#type')
      await p.fill('#message', line)
      await p.press('#message', 'Enter')
    }
    const choose = async (title) => {
      await p.click('#moments')
      await p.getByRole('button', { name: title, exact: true }).click()
    }
    const at = async (seconds, index = 0) =>
      p.waitForFunction(
        ([s, i]) => songs[i] && songs[i].node.context.currentTime - songs[i].at >= s,
        [seconds, index],
      )
    console.log('starting', mode)
    try {
      await p.goto(server.local)
      await p.waitForSelector('#hud:visible')
      if (headset) {
        await p.click('#vr')
        await p.waitForFunction(() => window.framesRendered > 16)
        for (const [index, n] of [
          [2, 7],
          [5, 7],
          [1, 3],
        ]) {
          await xr.aim(index, n)
          if (n === 3) await snap('-menu')
          await xr.trigger()
        }
        await p.evaluate(() => {
          device.controllers.right.position.set(0.41, 1.01, -0.32)
          device.controllers.right.quaternion.set(0, 0, 0, 1)
        })
      } else if (phone) await choose('坐下听mate弹琴')
      else {
        await say('可以给我弹一段吉他吗？')
        await p.waitForSelector('#accept:visible')
        assert.equal(await p.innerText('#proposal'), '坐下听mate弹琴')
        await p.waitForTimeout(600)
        assert.equal(await p.evaluate(() => songs.length), 0)
        await snap('-invite')
        await p.click('#decline')
        assert.equal(await p.evaluate(() => songs.length), 0)
        await say('我想听你弹琴')
        await p.waitForSelector('#accept:visible')
        await p.click('#accept')
      }
      await at(2.914)
      await snap('')
      const measure = await p.evaluate(
        (notes) => {
          const buffer = songs[0].node.buffer
          let quiet = 0
          const wave = buffer.getChannelData(0)
          for (const t of notes) {
            let peak = 0
            const start = Math.round(buffer.sampleRate * t)
            for (const v of wave.subarray(start, start + Math.round(0.076 * buffer.sampleRate)))
              peak = Math.max(peak, Math.abs(v))
            if (peak < 0.038) quiet++
          }
          return { seconds: buffer.duration, quiet, channels: buffer.numberOfChannels }
        },
        score.map((n) => n.time),
      )
      count.sound = measure
      assert.ok(Math.abs(length - measure.seconds) < 0.05)
      assert.equal(measure.quiet, 0)
      if (headset) {
        await p.evaluate(() => {
          device.position.y = 1.32
          device.quaternion.set(-0.085, 0, 0, 0.996381)
        })
        await xr.frames(12)
        await snap('-seated')
        await xr.aim(2, 7)
        await xr.trigger()
        await xr.aim(4, 5)
        await snap('-stop')
        await xr.trigger()
      } else if (phone) {
        await p.setViewportSize({ width: 844, height: 390 })
        await at(4.15)
        await snap('-wide')
        await p.setViewportSize({ width: 390, height: 844 })
        await p.click('#day')
        await at(5.899)
        await snap('-night')
        await choose('停下弹奏')
      } else {
        await say('你弹的这首叫什么？')
        await p.waitForFunction(() =>
          document.querySelector('#words').textContent.includes('给窗留一条缝'),
        )
        await snap('-answer')
        assert.equal(count.queries.at(-1).recital, 'playing')
        assert.equal(count.queries.at(-1).seated, true)
        await p.waitForSelector('#stop', { state: 'hidden' })
        assert.equal(await p.evaluate(() => songs[0].stop), null)
        await p.click('#speaker')
        await p.waitForTimeout(350)
        await p.click('#speaker')
        await say('你手里是什么？')
        await p.waitForFunction(() => document.querySelector('#words').textContent.includes('吉他'))
        assert.equal(await p.evaluate(() => songs.length), 1)
        await say('先别弹了')
      }
      await p.waitForFunction(() => !!songs[0].stop)
      count.stopped = await p.evaluate(() => songs[0].stop - songs[0].at)
      assert.ok(count.stopped < length - 1)
      if (!headset) {
        await choose('再弹一遍')
        await at(1.44, 1)
        if (phone) {
          await choose('先听我说完')
          await p.waitForFunction(() => !!songs[1].stop)
          assert.equal(await p.innerText('#proposal'), '轮到mate说')
          await snap('-listen')
          await p.click('#decline')
          await p.waitForTimeout(660)
          assert.equal(await p.evaluate(() => songs.length), 2)
          count.listened = true
          await choose('再弹一遍')
          await at(1.44, 2)
          await choose('回到窗边')
          await p.waitForFunction(() => !!songs[2].stop)
          await p.waitForTimeout(650)
          await snap('-stand')
        } else {
          await p.waitForFunction(() => !!songs[1].stop, undefined, { timeout: 30000 })
          count.fullLength = await p.evaluate(() => songs[1].stop - songs[1].at)
          await say('你还在弹吉他吗？')
          await p.waitForFunction(() => document.querySelector('#words').textContent.includes('没弹'))
          assert.equal(count.queries.at(-1).recital, 'rest')
          await choose('放下吉他喝杯茶')
          await p.waitForTimeout(1340)
          await say('你手里是什么？')
          await p.waitForFunction(() => document.querySelector('#words').textContent.includes('蓝色杯子'))
          assert.equal(count.queries.at(-1).recital, undefined)
        }
      }
      console.log(mode, JSON.stringify(count))
      assert.equal(count.voiceInputs, 0)
      assert.equal(count.recitals, headset ? 1 : phone ? 3 : 2)
    } catch (e) {
      await snap('-failed')
      console.error(
        mode,
        errors,
        count,
        await p.evaluate(() => [
          document.querySelector('#words')?.textContent,
          songs.map(({ at, stop }) => ({ at, stop })),
        ]),
      )
      throw e
    } finally {
      await p.close()
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync('output/qa/recital.json', JSON.stringify(results, null, 2) + '\n')
} finally {
  await browser?.close()
  await server.close()
}
