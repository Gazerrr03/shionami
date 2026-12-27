import test from 'node:test'
import assert from 'node:assert/strict'
import { Euler, Group, Quaternion, Vector3 } from 'three'
import { HandDrive } from '../src/world/hand-drive.ts'
import { stickYaw } from '../src/world/turn.ts'

function setup(pitch=0,roll=0,height=1.63) {
  const space = {}
  const position = new Vector3(.21,height,-.2)
  const orientation = new Quaternion().setFromEuler(new Euler(pitch,.4,roll))
  const pose = {transform:{orientation,position}}
  const drive = new HandDrive(new Group())
  const make = handedness => {
    const owner = {handedness, gap:.06, index:.08, x:0, up:0, dz:0}
    owner.hand = new Map(['wrist','thumb-tip','middle-finger-tip','index-finger-tip'].map(key=>[key,{key,owner}]))
    return owner
  }
  const left = make('left'), right = make('right')
  const basis = orientation.clone()
  const session = {inputSources:[left,right],visibilityState:'visible'}
  const frame = {
    session, predictedDisplayTime:0,
    getJointPose({key,owner}) {
      if (owner.drop === key) return null
      const offset = key==='middle-finger-tip'?owner.gap:key==='index-finger-tip'?owner.index:0
      const point = new Vector3((owner===left?-.2:.2) + owner.x,-.22 + owner.up + offset, -.35 + owner.dz)
      return {transform:{position:point.applyQuaternion(basis).add(position)},emulatedPosition:!!owner.lost}
    },
  }
  function tick(ms=16,blocked=false) {
    frame.predictedDisplayTime+=ms
    drive.update(frame,space,pose,blocked)
    return [drive.left.x,drive.left.y,drive.right.x]
  }
  return {left,right,session,tick,pose,drive}
}

const zero = [0,0,0]
test('left lift and right continuous turn use local axes at standing, sitting, supine and side-lying heights', () => {
  let reference
  for (const posture of [[0,0,1.72],[0,0,.95],[Math.PI/2,0,.4],[0,Math.PI/2,.38]]) {
    const {left,right,pose,tick} = setup(...posture)
    tick()
    left.gap=right.gap=.012
    tick()
    left.up=.12
    right.x=.08
    assert.deepEqual(tick(110),zero)
    tick(90)
    const result=tick(125)
    assert.ok(result[1]>.9 && result[2]>.7)
    reference ??= result
    result.forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<1e-6))
    const yaw=stickYaw(result[2],1/72)
    assert.ok(yaw<0 && yaw>-.02)
    pose.transform.position.add(new Vector3(.22,-.24,.15))
    pose.transform.orientation.setFromEuler(new Euler(.15,.4,.6))
    right.x=-.093
    assert.ok(stickYaw(tick()[2],1/72)>0)
    left.gap=right.gap=.055
    assert.deepEqual(tick(),zero)
  }
})
test('switching a side, losing tracking, closing a menu or selecting cannot resume a held pinch', () => {
  for (const mode of ['gap','menu','index','emulated','wrist','identity','hidden','viewer']) {
    const {right,session,tick,drive,pose}=setup()
    tick()
    right.gap=.014
    tick()
    right.x=.12
    tick(175)
    assert.ok(tick(80)[2]>.5)
    if (mode==='index') right.index=.017
    if (mode==='emulated') right.lost=true
    if (mode==='wrist') right.drop='wrist'
    if (mode==='viewer') pose.emulatedPosition=true
    if (mode==='identity') session.inputSources=[{...right}]
    if (mode==='hidden') session.visibilityState='visible-blurred'
    assert.deepEqual(tick(mode==='gap'?300:10,mode==='menu'),zero)
    assert.equal(drive.engaged,false)
    right.index=.07
    right.lost=pose.emulatedPosition=false
    right.drop=null
    session.visibilityState='visible'
    tick()
    right.x=-.09
    assert.deepEqual(tick(210),zero)
    right.gap=.053
    tick()
    right.gap=.015
    tick()
    right.x=.01
    assert.ok(tick(200)[2]>.5)
  }
})
test('one Touch and one hand work in either order and do not double-drive a hand', () => {
  for (const side of ['left','right']) for (const extra of [false,true]) {
    const {session,tick,left,right}=setup()
    const pad = {handedness:side,gamepad:{axes:[0,0,.85,0]}}
    const hand = side==='left'?right:left
    session.inputSources=extra?[pad]:[hand,pad]
    session.trackedSources=extra?[hand]:[]
    tick()
    hand.gap=.012
    tick()
    hand.x=.115
    const result=tick(210)
    assert.ok(result[side==='left'?2:0]>.6)
    assert.equal(result[side==='left'?0:2],0)
    session.inputSources=[{...pad,handedness:hand.handedness},hand,pad]
    assert.deepEqual(tick(),zero)
  }
})
test('a resting pinch, index selection, nods and tiny tremors do not drive', () => {
  const {right,tick,pose}=setup()
  right.gap=.012
  tick()
  right.x=.1
  assert.deepEqual(tick(190),zero)
  right.gap=.06
  tick()
  right.index=.017
  right.gap=.012
  tick()
  right.x=0
  assert.deepEqual(tick(180),zero)
  right.index=.07
  right.gap=.06
  tick()
  right.gap=.016
  tick()
  pose.transform.orientation.setFromEuler(new Euler(.65,.2,.4))
  right.x=.008
  assert.deepEqual(tick(175),zero)
})
