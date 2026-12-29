import test from 'node:test'
import assert from 'node:assert/strict'
import { forward, waitForUsb } from '../scripts/quest.mjs'

// Test commands only. Do not query an installed adb or a real device.
function headset({
  model = 'Quest 3',
  serial = 'VR3_TEST',
  occupied = false,
  different = false,
  check = false,
  town = false,
  open = true,
} = {}) {
  const commands = [],
    notes = []
  function run(...args) {
    commands.push(args.join(' '))
    if (args[0] === '-d') return serial
    assert.deepEqual(args.slice(0, 2), ['-s', serial])
    if (args[3] === 'getprop') return model
    if (args[3] === '--no-rebind' && occupied) throw Error()
    if (args[3] === '--list') {
      const otherPort = check ? '5175' : '5174'
      return (
        'UsbFfs tcp:5174 tcp:' +
        (different && !check ? '7654' : '5174') +
        (check ? '\nUsbFfs tcp:5175 tcp:' + (different ? '4321' : otherPort) : '')
      )
    }
    return ''
  }
  const undo = forward(run, (line) => notes.push(line), check ? 'check' : town ? 'town' : 'play', open)
  undo?.()
  return { commands: commands.join('\n'), notes: notes.join('\n') }
}

test('relaunch reuses an identical forward, opens the town and leaves its owner connected', () => {
  const { commands } = headset({ occupied:true, town:true })
  assert.match(commands, /android.intent.action.VIEW -d http:\/\/localhost:5174\/\?town=1/)
  assert.doesNotMatch(commands, /--remove/)
})

test('--no-open forwards only the game port without replacing a headset page', () => {
  const { commands } = headset({ open: false })
  assert.match(commands, /reverse --no-rebind tcp:5174 tcp:5174/)
  assert.doesNotMatch(commands, /am start|5175/)
})

test('the paired USB player can go directly into the installed town', () => {
  assert.match(headset({ town: true }).commands, /android.intent.action.VIEW -d http:\/\/localhost:5174\/\?town=1\n/)
})

test('the Mac helper forwards only the paired port and opens a URL without a pairing code', () => {
  const { commands, notes } = headset()
  assert.match(commands, /^-d get-serialno\n-s VR3_TEST shell getprop ro.product.model/)
  assert.match(commands, /reverse --no-rebind tcp:5174 tcp:5174/)
  assert.match(commands, /android.intent.action.VIEW -d http:\/\/localhost:5174\/\n/)
  assert.match(commands, /reverse --remove tcp:5174$/)
  assert.doesNotMatch(commands, /5173|--remove-all|kill-server/)
  assert.doesNotMatch(notes, /VR3_TEST/)
})

test('a graphics check keeps the household connection intact, including on cleanup', () => {
  const { commands } = headset({ check: true })
  assert.match(commands, /reverse --no-rebind tcp:5175 tcp:5175/)
  assert.match(commands, /android.intent.action.VIEW -d http:\/\/localhost:5175\/\n/)
  assert.match(commands, /reverse --remove tcp:5175$/)
  assert.doesNotMatch(commands, /5173|5174|--remove-all|kill-server/)
  assert.doesNotMatch(headset({ check: true, different: true }).commands, /--remove/)
  assert.doesNotMatch(headset({ check: true, occupied: true, different: true }).commands, /--remove|am start/)
})

test('do not replace another mapping, target a phone, or remove a changed route', () => {
  assert.doesNotMatch(headset({ occupied: true, different: true }).commands, /--remove|am start/)
  assert.doesNotMatch(headset({ model: 'Pixel' }).commands, /reverse|am start/)
  assert.doesNotMatch(headset({ different: true }).commands, /--remove/)
  assert.doesNotMatch(headset({ serial: 'unknown' }).commands, /shell|reverse/)
  let advice
  forward(
    () => {
      throw Object.assign(Error(), { code: 'ENOENT' })
    },
    (msg) => {
      advice = msg
    },
  )
  assert.match(advice, /Chrome/)
})

test('a late confirmation waits without changing the device, and no device falls through immediately', async () => {
  let polls = 0,
    waits = 0
  const run = (...args) => {
    assert.deepEqual(args, ['-d', 'get-state'])
    if (++polls < 4) throw Object.assign(Error(), { stderr: 'error: device unauthorized.' })
    return 'device'
  }
  await waitForUsb(
    run,
    () => false,
    () => {},
    async () => waits++,
  )
  assert.deepEqual([polls, waits], [4, 3])
  await waitForUsb(
    () => {
      throw Error('missing')
    },
    () => false,
    () => {},
    async () => waits++,
  )
  assert.equal(waits, 3)
})
