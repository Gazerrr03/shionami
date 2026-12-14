import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  MathUtils,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three'
import paint from './hands.frag?raw'

// Joint order follows the WebXR Hand Input skeleton. The thumb has no
// intermediate phalanx, so all five four-point chains end at a fingertip.
const starts = [1, 6, 11, 16, 21]
const sides = 12,
  rings = 9
const circle = Array.from({ length: sides }, (_, i) => [
  Math.cos((i * 2 * Math.PI) / sides),
  Math.sin((i * 2 * Math.PI) / sides),
])
const vertices = rings * sides
const maxVertices = 2 * (starts.length + 1) * vertices
function dynamic(size: number) {
  return new BufferAttribute(new Float32Array(maxVertices * size), size).setUsage(DynamicDrawUsage)
}

// Sweep the palm and fingers directly through the measured joints. Both
// hands share one dynamic draw. Tracked coordinates stay in the XR rig.
export function hands(rig: Group, night: { value: number }) {
  const position = dynamic(3),
    normal = dynamic(3),
    tint = dynamic(2)
  // Every tube has the same topology. Missing fingers shorten the draw
  // range, so only the attributes need updating on a new tracking frame.
  const faces: number[] = []
  for (let i = 0; i < maxVertices; i++) {
    if (i % vertices < sides) continue
    const b = i % sides === sides - 1 ? i + 1 - sides : i + 1
    faces.push(i - sides, b - sides, i, i, b - sides, b)
  }
  const shape = new BufferGeometry()
  shape.setAttribute('position', position)
  shape.setAttribute('normal', normal)
  shape.setAttribute('uv', tint)
  shape.setIndex(faces)
  const material = new ShaderMaterial({
    uniforms: { night },
    transparent: true,
    vertexShader: `
      varying vec3 n,eye;
      varying vec2 shade;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        n=mat3(modelMatrix)*normal;
        eye=cameraPosition-p.xyz;
        shade=uv;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: paint,
  })
  const mesh = new Mesh(shape, material)
  mesh.name = 'TrackedHands'
  mesh.frustumCulled = false
  mesh.visible = false
  rig.add(mesh)

  const joint = Array.from({ length: 25 }, () => new Vector3())
  const r = new Float32Array(25)
  const up = new Vector3(),
    across = new Vector3(),
    axis = new Vector3()
  const x = new Vector3(),
    y = new Vector3(),
    p = new Vector3(),
    n = new Vector3()
  let count = 0,
    contact = 0

  // The same cross section can describe the flat back of the hand or
  // the rounded pad of a finger. Tilt normals only at the ends of a tube.
  function ring(center: Vector3, w: number, h: number, t: number, tilt = 0) {
    y.crossVectors(axis, across)
    if (y.lengthSq() < 0.0001) y.crossVectors(up, axis)
    y.normalize()
    x.crossVectors(y, axis)
    for (let i = 0; i < sides; i++) {
      const [u, v] = circle[i]
      p.copy(center)
        .addScaledVector(x, u * w)
        .addScaledVector(y, v * h)
      n.copy(x)
        .multiplyScalar(u * h)
        .addScaledVector(y, v * w)
        .normalize()
        .addScaledVector(axis, tilt)
        .normalize()
      position.setXYZ(count, p.x, p.y, p.z)
      normal.setXYZ(count, n.x, n.y, n.z)
      tint.setXY(count, t, contact)
      count++
    }
  }

  const at = new Vector3(),
    mid = new Vector3(),
    dir = new Vector3()
  function palm() {
    const wrist = joint[0],
      first = joint[6],
      last = joint[21]
    across.subVectors(first, last).normalize()
    mid.lerpVectors(first, last, 0.5).lerp(joint[11], 0.22)
    axis.subVectors(mid, wrist).normalize()
    up.crossVectors(axis, across).normalize()
    const w = first.distanceTo(last) * 0.5 + r[6]
    const h = r[0]
    ring(at.copy(wrist).addScaledVector(axis, -0.035), w * 0.83, h * 1.12, 0)
    ring(at.copy(wrist).addScaledVector(axis, -0.018), w * 0.85, h * 1.1, 0.07)
    ring(at.copy(wrist).addScaledVector(axis, -0.006), w * 0.81, h * 1.06, 0.12)
    ring(wrist, w * 0.73, h * 0.89, 0.16)
    ring(at.lerpVectors(wrist, mid, 0.4), w * 0.9, h * 0.945, 0.34)
    ring(at.lerpVectors(wrist, mid, 0.74), w * 1.01, h * 0.78, 0.42)
    ring(mid, w * 0.99, h * 0.565, 0.48)
    ring(at.copy(mid).addScaledVector(axis, 0.012), w * 0.73, h * 0.4, 0.55, 0.55)
    ring(at.copy(mid).addScaledVector(axis, 0.015), 0.0001, 0.0001, 0.57, 5)
  }

  function finger(i: number) {
    const base = joint[i],
      a = joint[i + 1],
      b = joint[i + 2],
      tip = joint[i + 3]
    axis.subVectors(a, base).normalize()
    ring(at.copy(base).addScaledVector(axis, -r[i] * 1.23), 0.0001, 0.0001, 0.4, -5)
    ring(base, r[i], r[i] * 0.98, 0.52)
    ring(at.lerpVectors(base, a, 0.54), r[i] * 0.89, r[i] * 0.875, 0.6)
    axis.add(dir.subVectors(b, a).normalize()).normalize()
    ring(a, r[i + 1], r[i + 1], 0.71)
    axis.subVectors(tip, b).normalize().add(dir).normalize()
    ring(b, r[i + 2], r[i + 2], 0.81)
    axis.subVectors(tip, b).normalize()
    const pad = r[i + 3]
    ring(at.lerpVectors(b, tip, 0.67), pad * 1.07, pad * 1.09, 0.9)
    ring(tip, pad, pad, 0.955, 0.15)
    ring(at.copy(tip).addScaledVector(axis, pad * 0.67), pad * 0.73, pad * 0.7, 0.99, 0.84)
    ring(at.copy(tip).addScaledVector(axis, pad * 0.96), 0.0001, 0.0001, 1, 6)
  }

  let tracked = 0
  function track(
    hand: XRHand,
    frame: XRFrame,
    ref: XRReferenceSpace,
    touch: (p: Vector3, joint: number, radius: number, offset: Vector3) => boolean,
    sample: (palm: Vector3, index?: Vector3, thumb?: Vector3) => boolean,
  ) {
    if (tracked >= 2 || !frame.getJointPose) return
    r.fill(0)
    let j = 0
    for (const space of hand.values()) {
      if (j >= joint.length) break
      const pose = frame.getJointPose(space, ref)
      if (pose && !pose.emulatedPosition) {
        const { x, y, z } = pose.transform.position
        if (Number.isFinite(x + y + z)) {
          joint[j].set(x, y, z)
          r[j] = MathUtils.clamp(pose.radius || (j === 0 ? 0.021 : 0.009), 0.004, 0.024)
        }
      }
      j++
    }
    if (!r[0] || !r[6] || !r[11] || !r[21]) return
    tracked++
    const touching = sample(
      at.lerpVectors(joint[0], joint[11], 0.61),
      r[9] ? joint[9] : undefined,
      r[4] ? joint[4] : undefined,
    )
    contact = Number(touching)
    // Keep valid fingertips interactive when a different finger is lost.
    palm()
    for (const i of starts) {
      if (!r[i] || !r[i + 1] || !r[i + 2] || !r[i + 3]) continue
      const offset = mid.setScalar(0)
      contact = Number(touch(joint[i + 3], i + 3, r[i + 3], offset) || (touching && i < 10))
      // sample() already copied the unmodified joints. Split the visual
      // correction over two links so the last knuckle cannot double back.
      joint[i + 3].add(offset)
      joint[i + 2].addScaledVector(offset, .56)
      joint[i + 1].addScaledVector(offset, .19)
      finger(i)
    }
    return joint[0]
  }
  function finish(visible = true) {
    mesh.visible = visible && count > 0
    shape.setDrawRange(0, (count / vertices) * (rings - 1) * sides * 6)
    if (count) position.needsUpdate = normal.needsUpdate = tint.needsUpdate = true
    tracked = count = 0
  }
  return { track, finish }
}
