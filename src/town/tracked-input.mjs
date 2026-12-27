import { HemisphereLight } from 'three'
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js'
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js'

// Town geometry uses its own lighting pass. Light the glTF hands and grips
// in Three's pass, including when the baked town sun is disabled.
export function trackedInput(xr, rig) {
  const light = new HemisphereLight(0xfff8ef, 0xaebed4, 2.15)
  rig.add(light)
  const prepare = model => model.traverse(o => {
    if (o.isMesh) o.castShadow = o.receiveShadow = false
  })
  const hands = new XRHandModelFactory(null, prepare).setPath('/models/xr/generic-hand/')
  const controllers = new XRControllerModelFactory(null, prepare).setPath('/models/xr')
  const slots = []
  // Register before setSession. Slots are assigned at connection, not by
  // handedness, and may be reused after switching between Touch and hands.
  for (let i = 0; i < 2; i++) {
    const grip = xr.getControllerGrip(i), hand = xr.getHand(i)
    const mesh = hands.createHandModel(hand, 'mesh')
    mesh.name = 'Town hand'
    const device = controllers.createControllerModel(grip)
    device.name = 'Town grip'
    grip.add(device)
    hand.add(mesh)
    rig.add(grip, hand)
    slots.push({hand,mesh})
  }
  return () => {
    for (const {hand,mesh} of slots) {
      // Three can keep a hand space visible with *no* tracked joints.
      mesh.visible = !!hand.joints.wrist?.visible && !!hand.joints['index-finger-metacarpal']?.visible
    }
  }
}
