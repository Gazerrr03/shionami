import { makeFist } from './fist.js'
import { relaxedArms, dailyKeys } from './daily.js'
import { Vector3, Quaternion, Euler } from 'three'
import { library } from './motions.js'
import { makeMotionPlayer, followBody, followCurve } from './motion-player.js'
import { BodyRig, bindFlukes } from '../../../src/game/body-rig.ts'
import { surfaceMarks, contactPosition } from '../../../src/game/body-contacts.ts'
import { emptyPose, groups } from '../../../src/game/body-profile.ts'
import { walkingSkirt } from '../../../src/game/deepseek-skirt.ts'

export function bindActor({ scene: root, animations }) {
  const get = (k) => root.getObjectByName(k)
  const body = get('Body'),
    tail = get('Tail'),
    face = get('Face'),
    line = get('Head_|_Line')
  const bones = Object.fromEntries(body.skeleton.bones.map((o) => [o.name, o]))
  const rig = new BodyRig(bones)
  bindFlukes(tail)
  const marks = surfaceMarks(rig, body, tail)
  const skirt = walkingSkirt(bones)
  const boneList = Object.values(bones)
  const links = Object.entries(line.morphTargetDictionary).map(([name, i]) => [
    face.morphTargetDictionary[name],
    i,
  ])
  const native = ['Listening', 'Charleston Side', 'Charleston Kick', 'Run'].map((label) => {
    const clip = animations.find((a) => a.name === 'DeepSeek | ' + label)
    const curves = clip.tracks.map((track) => {
      const [id, prop] = track.name.split('.')
      const target = (id === 'Face' ? face : bones[id])[prop]
      const curve = track.createInterpolant()
      if (prop === 'morphTargetInfluences')
        return (t) => {
          const weights = curve.evaluate(t)
          for (let j = 0; j < target.length; j++) target[j] = weights[j]
        }
      return (t) => target.fromArray(curve.evaluate(t))
    })
    const hipPos = clip.tracks.find((t) => t.name === 'Hips.position').createInterpolant()
    const hipQ = clip.tracks.find((t) => t.name === 'Hips.quaternion').createInterpolant()
    const zTravel = clip.tracks.find((t) => t.name === 'Hips.position').values.at(-1)
    return {
      duration: clip.duration,
      load(t) {
        const [x, y] = hipPos.evaluate(t)
        const yaw = new Euler().setFromQuaternion(new Quaternion().fromArray(hipQ.evaluate(t)), 'YXZ').y
        return { x, y, yaw, flick: 0, raise: 0, droop: 0, nod: 0 }
      },
      zTravel,
      sample(t) {
        for (const f of curves) f(t)
      },
    }
  })
  const player = makeMotionPlayer(rig, face, marks)
  const clips = library.map((info, id) => ({ ...info, id, ...native[id] }))
  const names = boneList.map((o) => o.name)
  const position = (k) => bones[k].getWorldPosition(new Vector3())
  function capture() {
    return {
      hips: bones.Hips.position.clone(),
      rotation: boneList.map((b) => b.quaternion.clone()),
      pads: body.morphTargetInfluences.slice(),
      weights: face.morphTargetInfluences.slice(),
    }
  }
  function mix(a, b, t) {
    bones.Hips.position.lerpVectors(a.hips, b.hips, t)
    for (const [i, o] of boneList.entries()) o.quaternion.slerpQuaternions(a.rotation[i], b.rotation[i], t)
    a.pads.forEach((w, i) => (body.morphTargetInfluences[i] = w + (b.pads[i] - w) * t))
    a.weights.forEach((w, i) => (face.morphTargetInfluences[i] = w + (b.weights[i] - w) * t))
    rig.clearResults()
    update()
  }
  function update() {
    for (const [i, k] of links) line.morphTargetInfluences[k] = face.morphTargetInfluences[i]
    root.updateMatrixWorld(true)
    for (const m of marks) contactPosition(m, m.current)
  }
  const rest = capture()
  // Use distinct objects so a cached follow curve never crosses takes.
  const revised = clips.map((c) => (dailyKeys.has(c.key) || c.key === 'cheer' ? { ...c, refined: true } : null))
  const fist = makeFist(rig, body, get('Body_|_Line'))
  boneList.forEach((o, i) => o.quaternion.copy(rest.rotation[i]))
  native[0].sample(0)
  const arms = relaxedArms(rig)
  const plain = emptyPose()
  // The baked trajectories clear this specific apron. Only use the generic
  // walking envelope after a manual change to the corresponding body chain.
  const movesArm = new Set(groups.arm.map((c) => c.id))
  function pins(edits) {
    const pinned = { ...edits.targets }
    for (const side of ['L', 'R']) {
      const changed = Object.keys(edits.values).some(
        (k) =>
          edits.values[k] &&
          (groups.torso.some((c) => c.id === k) ||
            (k.startsWith(side + '.') && movesArm.has(k.slice(2))) ||
            groups.leg.some((c) => k.endsWith('.' + c.id))),
      )
      if (!changed && !pinned['Hand' + side]) pinned['Hand' + side] = position('Hand' + side).toArray()
    }
    return pinned
  }
  for (const m of marks) m.current = new Vector3()
  function sample({ clip, time, pose, tailMotion = 1, legacy = false }, original = false) {
    // Restore every joint even for repeated reads of the exact same time.
    // This prevents held poses and partial tracks accumulating every frame.
    bones.Hips.position.copy(rest.hips)
    boneList.forEach((o, i) => o.quaternion.copy(rest.rotation[i]))
    face.morphTargetInfluences.fill(0)
    body.morphTargetInfluences.fill(0)
    let grip = {}
    const action = (!legacy && revised[clip]) || clips[clip]
    const hasArms = action?.refined && dailyKeys.has(action.key)
    const authored = action && !action.sample
    if (action) {
      if (authored) {
        const p = player.primary(action, time / action.duration)
        if (hasArms) arms(action, time, p)
        if (action.refined && action.key === 'cheer') grip = p.v
      } else action.sample(time)
      if (clip === 3) bones.Hips.position.z -= (time / action.duration) * action.zTravel
      if (authored || (!original && tailMotion > 0)) {
        action.follow ??= followCurve(action, action.load)
        followBody(rig, action.follow(time), original ? 0 : tailMotion, !authored)
      }
    }
    const edits = original ? plain : pose
    rig.apply(edits)
    if (!legacy)
      for (const s of ['L', 'R']) {
        const id = s + '.grip'
        const custom = Object.keys(edits.values).some(
          (k) =>
            k.startsWith(s + '.') &&
            /\.(?:cup|spread|oppose|Thumb|Ring|Index|Pinky|Middle)/.test(k) &&
            edits.values[k],
        )
        if (!custom) fist(s, edits.values[id] || grip[id] || 0)
      }
    if (
      authored ||
      (!original &&
        (pose.values.drop ||
          Object.keys(pose.targets).some((k) => k.startsWith('Foot')) ||
          Object.keys(pose.values).some((k) => /\.(knee|apart|stride|ankle|bank|thigh)$/.test(k))))
    )
      skirt(0, 1, false, hasArms ? pins(edits) : edits.targets)
    update()
  }
  sample({ clip: -1, time: 0, pose: plain })
  return { root, bones, names, marks, position, clips, sample, mix, capture, rig }
}
