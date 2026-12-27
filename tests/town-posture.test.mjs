import test from 'node:test'
import assert from 'node:assert/strict'
import { Euler, Quaternion, Vector3 } from 'three'
import { townOrigin, streetHeading } from '../src/town/standing.mjs'
import { eye } from '../studio/engine/walk.mjs'

const close = (x,y) => assert.ok(Math.abs(x-y)<1e-6,`${x} differs from ${y}`)
const floor = {
  point: p => p.clone(),
  getOffsetReferenceSpace(transform) {
    const inverse = transform.orientation.clone().invert()
    return { point: p => p.clone().sub(transform.position).applyQuaternion(inverse) }
  },
}
const sample = (y,pitch=0,roll=0) => ({transform:{
  position: new Vector3(.31,y,-.4),
  orientation: new Quaternion().setFromEuler(new Euler(pitch,.56,roll,'YXZ')),
}})

test('standing, seated, supine and side-lying start at one height, with intact eye and wrist spacing', () => {
  for (const [y,pitch,roll,reclined] of [
    [1.92,.01,0,false], [1.55,0,0,false], [1.03,-.12,0,false],
    [.61,Math.PI/2,0,true], [.26,1.34,.23,true], [.78,.07,-1.42,true],
  ]) {
    const raw = sample(y,pitch,roll)
    const {space,lift} = townOrigin(floor,raw)
    assert.equal(space!==floor,reclined)
    const {position,orientation} = raw.transform
    const fromHead = (x,y,z) => space.point(new Vector3(x,y,z).applyQuaternion(orientation).add(position))
    close(fromHead(-.032,0,0).distanceTo(fromHead(.032,0,0)),.064)
    close(fromHead(0,0,0).y+lift,eye)
    const wrist = new Vector3(.16,-.23,-.36)
    const local = fromHead(...wrist).sub(fromHead(0,0,0))
    close(local.length(),wrist.length())
    if (reclined) close(local.distanceTo(wrist),0)
    const delta = new Vector3(0,-.22,0)
    if (reclined) delta.applyQuaternion(orientation)
    close(space.point(position.clone().add(delta)).y+lift,eye-.22)
  }
})

test('looking overhead while standing preserves the horizon and the last walk heading', () => {
  const raw = sample(1.67,1.48)
  assert.equal(townOrigin(floor,raw).space,floor)
  assert.notEqual(townOrigin(floor,raw,true).space,floor)
  close(streetHeading({x:.001,z:-.004},.78),.78)
  close(streetHeading({x:-.002,z:.001},.78),.78)
  close(streetHeading({x:0,z:-1},.78),Math.PI/2)
})
