import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seating } from '../studio/engine/city-cinema.mjs'
import { stickYaw } from '../src/world/turn.ts'
import { walkingFloor } from '../src/town/standing.mjs'
import { clickLatch } from '../src/town/point.mjs'
import { townQuality, vegetation } from '../src/town/quality.mjs'
import { configureEyes, eyeResolution } from '../src/world/xr-resolution.mjs'

test('house and town use a uniform projection, with density selected before every entry', () => {
  const memory = new Map()
  const storage = { localStorage: { getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v) } }
  const query = new URLSearchParams()
  const house = eyeResolution(query,.72,storage)
  const events = []
  const xr = {
    setFoveation(n) { events.push(['foveation',n]) },
    setFramebufferScaleFactor(n) { events.push(['scale',n]) },
  }
  function enter(setting, expected) {
    configureEyes(xr,setting)
    assert.deepEqual(events.splice(0),[['foveation',0],['scale',expected]])
  }
  enter(house,1)
  house.toggle()
  enter(house,.72)
  const street = eyeResolution(query,.82,storage)
  enter(street,.82)
  street.toggle()
  enter(eyeResolution(query,.72,storage),1)
  for (const [preset,scale] of [['fast',.82],['pc',1]]) {
    const selected = townQuality(new URLSearchParams({ quality:preset }),true).resolution
    selected.toggle()
    enter(selected,scale)
  }
  const denied = eyeResolution(query,.72,{ get localStorage() { throw Error('unavailable') } })
  enter(denied,1)
  denied.toggle()
  enter(denied,.72)
})

test('turn is continuous across refresh rates, with a centre dead zone and no hitch jump', () => {
  for (const axis of [-.17,0,.05,.18]) assert.ok(stickYaw(axis,.02) === 0)
  for (const hz of [30,60,72,90,120]) {
    assert.ok(Math.abs(stickYaw(1,1/hz)*hz + Math.PI*.42) < 1e-6)
    assert.ok(stickYaw(-.56,1/hz)>0 && stickYaw(-.56,1/hz)<stickYaw(-.95,1/hz))
    assert.ok(stickYaw(.56,1/hz)<0)
  }
  assert.ok(Math.abs(stickYaw(1,.31)) < .07)
})

test('stair response settles without bouncing and teleports reset the floor', () => {
  const step = walkingFloor()
  assert.equal(step(11,.01),11)
  let previous = 11
  for (let i=0;i<90;i++) {
    const y = step(11.17,1/90)
    assert.ok(y>=previous && y-previous<.015 && y<=11.17)
    previous=y
  }
  assert.ok(previous>11.169)
  assert.equal(step(3,.02),3)
  assert.equal(step(3.13,.02,true),3.13)
})

test('a pointed seat must be the actual reachable instance', () => {
  const bench = x=>['prop/bench',x,0,0,0,1,1,1,'props']
  const a=bench(0), b=bench(1), occupied=bench(9)
  const locals=[8.5,9,9.5].map(x=>['people/seated',x,0,0,0,1,1,1,'people'])
  const s=seating({precincts:[],instances:[a,b,occupied,...locals]})
  const feet = [0,0,1]
  assert.equal(s.near(feet).record,a)
  assert.equal(s.near(feet,b).record,b)
  for (const p of [[0,0,2.41],[0,3,1],[0,0,-1]]) assert.equal(s.near(p,a),undefined)
  assert.equal(s.near([9,0,1],occupied),undefined)
  const saved={position:feet}
  s.take(s.near(feet,b),saved,1)
  assert.equal(s.current.record,b)
  assert.equal(s.leave(),saved)
  assert.ok(!s.current)
})

test('release cannot click through tracking loss, watch, hand swap or target change', () => {
  const click=clickLatch(), right={}, left={}, key={}
  click(right,false,key)
  click(right,true,key)
  assert.ok(click(right,false,key))
  assert.ok(!click(right,false,key))
  click(right,true,key)
  click(right,true,{})
  assert.ok(!click(right,false,key))
  click(right,true,key)
  assert.ok(!click(left,false,key))
  click(left,true,key)
  click(null,false)
  click(left,true,key)
  assert.ok(!click(left,false,key))
})

test('PC rendering is explicit, every tree has one representation at each boundary', () => {
  const q = new URLSearchParams('quality=pc')
  assert.ok(townQuality(q,false).original && !townQuality(q,true).original)
  for (const mode of ['fast','balanced','pc']) {
    const bands = vegetation(mode)
    for (const levels of [['trees','medium','treeFar','outline','canopy'],['woods','thicket','grove']]) {
      for (let d=0;d<=250;d+=.25) {
        const matches = levels.filter(k=>d>=bands[k][0] && d<(bands[k][1]??Infinity))
        assert.equal(matches.length,1)
      }
    }
  }
})
