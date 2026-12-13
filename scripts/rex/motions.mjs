import { Euler, Quaternion, MathUtils } from 'three'
import { humanoid, vec, spin, turn } from './rig.mjs'
import { document, write } from './format.mjs'

const rotation = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z))
const local = (parent, world) => parent.clone().invert().multiply(world)
const { smoothstep } = MathUtils

function pose(kind, t, duration, bones) {
  const swell = Math.sin((2 * Math.PI * t) / duration)
  const pulse = (name) => (kind === name ? smoothstep(t, 0, 0.46) * smoothstep(duration - t, 0, 0.52) : 0)
  const greet = pulse('wave'),
    nod = pulse('listen'),
    pat = pulse('pat')
  const result = {
    head: rotation(
      0.019 * swell + nod * (0.079 + 0.042 * Math.cos(t * 7)) + 0.268 * pat,
      -0.056 * nod,
      0.032 * swell + 0.143 * pat + 0.105 * greet,
    ),
    spine: rotation(0.063 * nod + 0.06 * pat, 0, 0),
    chest: rotation(-0.016 * swell, 0.026 * swell, 0),
  }
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'left' : 'right'
    const align = (key) =>
      bones
        .get(side + key)
        .rotation.clone()
        .invert()
    const hi = s < 0 ? greet : 0
    const upper = rotation(-0.019 - 0.32 * hi, 0.077 * s, s * (0.096 + 0.766 * hi))
    const lower = upper.clone().multiply(rotation(-0.081 - 0.025 * swell, -0.072 * s, -0.059 * s))
    const hand = lower.clone().multiply(rotation(-0.103, -0.092 * s, 0))
    if (hi > 0) {
      const target = vec(0.047 + 0.044 * Math.sin(t * 7.43), 0.245, 0.079)
      lower.slerp(turn(vec(-0.031, -0.264, 0.062), target), hi)
      const palm = spin(2, 0.19 * Math.sin(t * 7.43))
        .multiply(spin(1, Math.PI / 2 + 0.28))
        .multiply(spin(2, Math.PI))
      hand.slerp(palm, hi)
    }
    upper.multiply(align('UpperArm'))
    lower.multiply(align('LowerArm'))
    hand.multiply(align('Hand'))
    result[side + 'UpperArm'] = upper
    result[side + 'LowerArm'] = local(upper, lower)
    result[side + 'Hand'] = local(lower, hand)
  }
  return {
    result,
    faces: {
      happy: Math.max(pat, greet),
      blink: Math.max(pat, Math.max(0, 1 - Math.abs(t - 1.33) * 8.91)),
    },
  }
}

export async function animations(source) {
  for (const [kind, duration] of Object.entries({ idle: 5.6, wave: 2.35, listen: 3.04, pat: 1.89 })) {
    const file = document()
    const { doc, scene, attr } = file
    const { bones, definition } = humanoid(source, file, true)
    const anim = doc.createAnimation(kind)
    const frames = Math.ceil(duration * 24)
    const times = Float32Array.from({ length: frames + 1 }, (_, i) => (duration * i) / frames)
    const samples = Array.from(times, (t) => pose(kind, t, duration, bones))
    const input = attr(times, 'SCALAR')
    function channel(node, data, path) {
      const output = attr(new Float32Array(data), path === 'rotation' ? 'VEC4' : 'VEC3')
      const sampler = doc
        .createAnimationSampler()
        .setInput(input)
        .setOutput(output)
        .setInterpolation('LINEAR')
      const channel = doc
        .createAnimationChannel()
        .setSampler(sampler)
        .setTargetNode(node)
        .setTargetPath(path)
      anim.addSampler(sampler).addChannel(channel)
    }
    for (const key of Object.keys(samples[0].result)) {
      let prev
      const values = samples.flatMap(({ result }) => {
        const q = result[key]
        if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
        prev = q
        return q.toArray()
      })
      channel(bones.get(key).node, values, 'rotation')
    }
    const names = kind === 'idle' || kind === 'listen' ? ['blink'] : ['blink', 'happy']
    for (const face of names) {
      const node = doc.createNode(face)
      scene.addChild(node)
      channel(
        node,
        samples.flatMap(({ faces }) => [faces[face], 0, 0]),
        'translation',
      )
    }
    await write(kind + '.vrma', doc, (gltf, index) => {
      gltf.extensionsUsed = ['VRMC_vrm_animation']
      const preset = Object.fromEntries(names.map((name) => [name, { node: index(name) }]))
      gltf.extensions = {
        VRMC_vrm_animation: { specVersion: '1.0', humanoid: definition(index), expressions: { preset } },
      }
    })
  }
}
