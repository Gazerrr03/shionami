import { scene as homeScene } from '../game/scene.mjs'
import { Euler, Quaternion, Vector3, type Object3D } from 'three'
import type { Body } from '../game/body'

// One mug, one coaster. The animation moves the original Blender prop.
export function followHands(house: Object3D, actor: Object3D) {
  const mug = house.getObjectByName(homeScene.nodes.cup)!
  const table = mug.position.clone(),
    chest = actor.getObjectByName('Chest')!
  const off = new Vector3(),
    dir = new Quaternion(),
    turn = new Euler()
  let held = false
  return (body: Body) => {
    const tea = body.tea
    if (!tea || body.costume) {
      if (held) {
        mug.position.copy(table)
        mug.quaternion.identity()
        held = false
      }
      return
    }
    held = true
    chest.localToWorld(mug.position.copy(tea.center))
    chest.getWorldQuaternion(mug.quaternion)
    mug.quaternion.multiply(dir.setFromEuler(turn.set(tea.tilt, -2.39, 0)))
    mug.position.add(off.set(0, -0.061, 0).applyQuaternion(mug.quaternion))
  }
}
