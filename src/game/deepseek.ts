import { BodyRig, bindFlukes } from './body-rig.ts'
import { emptyPose, type BodyPose } from './body-profile.ts'
import { Group, MathUtils, MeshBasicMaterial, Object3D, Quaternion, Vector3, type SkinnedMesh } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { bindDeepSeekFace } from './deepseek-face.ts'
import { bindIris } from './deepseek-iris.ts'
import { bindHair, detailBone, type HairCue } from './deepseek-hair.ts'
import { garmentSupport, walkingSkirt } from './deepseek-skirt.ts'
import { bindCharacterRig } from '../../shared/character-rig.js'

// The game authors gestures in chest space with +X on the viewer's right.
// Keep these control points for IK, props and VRM outfits. No old mesh is loaded.
function gestureControls() {
  function joint(parent: Object3D, name: string, x = 0, y = 0, z = 0, keys: string[] = []) {
    const node = Object.assign(new Object3D(), {
      morphTargetDictionary: Object.fromEntries(keys.map((key, index) => [key, index])),
      morphTargetInfluences: keys.map(() => 0),
    })
    node.name = name
    node.position.set(x, y, z)
    parent.add(node)
    return node
  }
  const root = new Group()
  root.name = 'DeepSeek'
  const hips = joint(root, 'Hips', 0, .876)
  const spine = joint(hips, 'Spine', 0, .122)
  const chest = joint(spine, 'Chest', 0, .178)
  const head = joint(joint(chest, 'Neck', 0, .193), 'Head', 0, .109)
  joint(hips, 'Skirt', 0, .042, 0, ['sit'])
  joint(hips, 'Bag')
  joint(head, 'Tidepin')
  joint(head, 'Fringe')
  joint(head, 'Voice', 0, 0, 0, ['aa', 'oh', 'smile', 'sad'])
  for (const s of [-1, 1]) {
    const id = s > 0 ? 'R' : 'L'
    joint(head, 'Tress' + id)
    joint(head, 'Brow' + id, 0, 0, 0, ['concern', 'lift'])
    for (const part of ['Lids', 'Iris', 'Liner']) joint(head, part + id, 0, 0, 0, ['blink', 'cheer'])
    const arm = joint(chest, 'Upper' + id, s * .179, .154, 0, ['lift'])
    const elbow = joint(arm, 'Lower' + id, s * .044, -.276)
    joint(elbow, 'Hand' + id, s * .031, -.264, .062, ['cup', 'tea', 'play', 'pressure'])
    const thigh = joint(hips, 'Thigh' + id, s * .094, .013)
    const calf = joint(thigh, 'Calf' + id, 0, -.428)
    joint(calf, 'Shoe' + id, 0, -.378)
  }
  return root
}

const x = new Vector3(1, 0, 0)
const y = new Vector3(0, 1, 0)
const q = new Quaternion()

// A thin, directional rim for the hair only. The painted colours still
// supply the highlights and the face keeps its unlit material.
function hairLight(mat: MeshBasicMaterial, night: { value: number }) {
  mat.onBeforeCompile = shader => {
    shader.uniforms.deepseekNight = night
    shader.vertexShader = 'varying vec2 hairLight;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec3 N = normalize(transformedNormal);
      float edge = 1.0 - smoothstep(0.04, 0.54, abs(dot(N, normalize(-mvPosition.xyz))));
      float sun = smoothstep(-0.25, 0.76, dot(N, vec3(-0.68,0.73,0.03)));
      float shade = smoothstep(-0.12, 0.39, -N.y) * (1.0 - smoothstep(1.48, 1.65, position.y));
      hairLight = vec2(edge * (0.21 + 0.79 * sun), shade);`,
    )
    shader.fragmentShader = 'varying vec2 hairLight; uniform float deepseekNight;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb *= 1.0 - vec3(0.18,0.16,0.085)*hairLight.y;
      diffuseColor.rgb += hairLight.x * mix(vec3(0.115,0.106,0.129), vec3(0.027,0.08,0.18), deepseekNight);`,
    )
  }
}

// Convert a local gesture to the bind axes of a skinned limb, then layer
// it over the listening clip. Character left is the viewer's right.
function limb(parts: Object3D[], controls: Object3D[], axes: Quaternion[]) {
  const before = axes.slice(0, -1).map(axis => axis.clone().invert())
  return (weight: number) => {
    if (!weight) return
    for (let i = 0; i < parts.length; i++) {
      q.copy(before[i]).multiply(controls[i].quaternion).multiply(axes[i + 1])
      parts[i].quaternion.slerp(q, weight)
    }
  }
}

export class DeepSeek extends Group {
  readonly controls = gestureControls()
  private rig: AvatarRig
  private night: { value: number }
  constructor(data: GLTF, night: { value: number }) {
    super()
    this.night = night
    this.rig = new AvatarRig(data, night, this.controls)
    this.rig.bodyRig.calibrate(this.controls)
    this.add(this.controls)
    this.controls.add(data.scene)
  }
  get bodyRig() { return this.rig.bodyRig }
  get posture() { return this.rig.posture }
  set posture(value: BodyPose | undefined) { this.rig.posture = value }
  get face() { return this.rig.face }
  get bones() { return this.rig.bones }
  get hair() { return this.rig.hair }
  get emotion() { return this.rig.emotion }
  animate(...args: Parameters<AvatarRig['animate']>) { this.rig.animate(...args) }

  // Construct and pose the candidate off-stage before detaching anything.
  // Camera, gait, IK controls, held props and the conversation keep their IDs.
  replaceAvatar(data: GLTF) {
    const next = new AvatarRig(data, this.night, this.controls)
    // Only change the live guides after the candidate has successfully bound.
    next.bodyRig.calibrate(this.controls)
    next.posture = this.posture
    const old = this.rig.scene
    this.controls.remove(old)
    this.controls.add(data.scene)
    this.rig = next
    return old
  }
}

class AvatarRig {
  readonly controls: Group
  readonly scene: Group
  readonly bodyRig: BodyRig
  posture?: BodyPose
  private readonly handLayer = emptyPose()
  readonly bones: Record<string, Object3D> = {}
  readonly face: ReturnType<typeof bindDeepSeekFace>
  readonly emotion: Vector3
  readonly hair: ReturnType<typeof bindHair>
  private sample: ((t: number) => void)[] = []
  private limbs: ((arms: number, legs: number, seated: boolean) => void)[] = []
  private skirt: ReturnType<typeof walkingSkirt>
  private support: ReturnType<typeof garmentSupport>
  private psdMeshes: {
    mesh: SkinnedMesh
    fistL?: number; fistR?: number
    kneeL?: number; kneeR?: number
    hipL?: number; hipR?: number
    shoulderL?: number; shoulderR?: number
    elbowL?: number; elbowR?: number
  }[] = []
  private elapsed = 0
  private duration: number
  constructor(gltf: GLTF, night: { value: number }, controls: Group) {
    this.controls = controls
    // One shared binding entry with the lightweight clients: scene, the single
    // bone contract, Face/outline binding and the named clip index. The game
    // still owns its clip sampling, gesture IK, hair/skirt solvers and the
    // hand-off of `gltf.scene` to the gesture controls.
    const { scene, bones: sharedBones, face: faceObject, faceBinding, clips } =
      bindCharacterRig(gltf, bindDeepSeekFace) as {
        scene: GLTF['scene']
        bones: Record<string, Object3D>
        face: SkinnedMesh
        outline?: SkinnedMesh | null
        faceBinding: ReturnType<typeof bindDeepSeekFace>
        clips: Partial<Record<'idle' | 'dance' | 'kick' | 'run', GLTF['animations'][number]>>
      }
    this.scene = scene
    const face = faceObject
    this.face = faceBinding
    this.emotion = bindIris(face)
    const bones = this.bones
    Object.assign(bones, sharedBones)
    this.bodyRig = new BodyRig(bones)
    bindFlukes(scene.getObjectByName('Tail') as SkinnedMesh)
    const tailLine = scene.getObjectByName('Tail_|_Line') ?? scene.getObjectByName('Tail | Line')
    if (tailLine) bindFlukes(tailLine as SkinnedMesh)
    this.hair = bindHair(bones)
    this.skirt = walkingSkirt(bones)
    this.support = garmentSupport(scene, bones.Chest)
    scene.traverse(node => {
      const mesh = node as SkinnedMesh
      const d = mesh.morphTargetDictionary
      if (!mesh.isSkinnedMesh || !d || !mesh.morphTargetInfluences) return
      const entry = {
        mesh,
        fistL: d.FistL,
        fistR: d.FistR,
        kneeL: d.KneeBendL,
        kneeR: d.KneeBendR,
        hipL: d.HipLiftL,
        hipR: d.HipLiftR,
        shoulderL: d.ShoulderRaiseL,
        shoulderR: d.ShoulderRaiseR,
        elbowL: d.ElbowBendL,
        elbowR: d.ElbowBendR,
      }
      if (
        entry.fistL !== undefined || entry.fistR !== undefined ||
        entry.kneeL !== undefined || entry.kneeR !== undefined ||
        entry.hipL !== undefined || entry.hipR !== undefined ||
        entry.shoulderL !== undefined || entry.shoulderR !== undefined ||
        entry.elbowL !== undefined || entry.elbowR !== undefined
      ) {
        this.psdMeshes.push(entry)
      }
    })
    const clip = clips.idle!
    this.duration = clip.duration
    // Sample before every overlay, even when animation time is frozen.
    // Speech and eyelids always come from the conversation, never the demo.
    for (const track of clip.tracks) {
      const [name, key] = track.name.split('.')
      if (!bones[name] || detailBone.test(name)) continue
      const target = key === 'position' ? bones[name].position : bones[name].quaternion
      const curve = track.InterpolantFactoryMethodLinear()
      this.sample.push(t => target.fromArray(curve.evaluate(t)))
    }
    const colors = new Map<MeshBasicMaterial, number[]>()
    scene.traverse(o => {
      const mat = (o as SkinnedMesh).material
      if (mat instanceof MeshBasicMaterial) colors.set(mat, mat.color.toArray())
      if (bones.Wake1 && mat instanceof MeshBasicMaterial && o.name === 'Hairstyle') hairLight(mat, night)
    })
    this.sample.push(() => {
      for (const [mat, [r, g, b]] of colors) {
        mat.color.setRGB(r * (1 - night.value * .35), g * (1 - night.value * .30), b * (1 - night.value * .08))
      }
    })
    scene.updateMatrixWorld(true)
    const world = (bone: Object3D) => bone.getWorldQuaternion(new Quaternion())
    for (const side of ['L', 'R']) {
      const id = side === 'L' ? 'R' : 'L'
      const node = (name: string) => this.controls.getObjectByName(name + id)!
      const arm = [bones['UpperArm' + side], bones['Forearm' + side], bones['Hand' + side]]
      const guide = [node('Upper'), node('Lower'), node('Hand')]
      const align = (index: number) => {
        const bind = world(arm[index])
        const direction = y.clone().applyQuaternion(bind)
        return bind.premultiply(new Quaternion().setFromUnitVectors(direction, guide[index + 1].position.clone().normalize()))
      }
      const moveArm = limb(arm, guide, [
        arm[0].parent!.quaternion, align(0), align(1), new Quaternion().setFromAxisAngle(x, Math.PI),
      ])
      const leg = [bones['Thigh' + side], bones['Shin' + side], bones['Foot' + side]]
      const moveLeg = limb(leg, [node('Thigh'), node('Calf'), node('Shoe')], [new Quaternion(), ...leg.map(world)])
      this.limbs.push((arms, legs, seated) => {
        moveArm(arms)
        moveLeg(legs)
        if (seated) {
          const swing = Math.min(0, node('Thigh').rotation.x)
          bones['SkirtFront' + side].quaternion.premultiply(q.setFromAxisAngle(x, swing * .88 * legs))
          bones['HemFront' + side].rotateX(1.08)
        }
      })
    }
    scene.name = 'Whale maid'
    this.animate(0, 0, 0, 0, false, 0)
  }
  animate(dt: number, armL: number, armR: number, legs: number, seated: boolean, pat: number, cue: HairCue = {}, wind = false) {
    this.elapsed = (this.elapsed + dt) % this.duration
    for (const run of this.sample) run(this.elapsed)
    const b = this.bones
    const source = (name: string) => this.controls.getObjectByName(name)!
    b.Hips.position.lerp(tiltPosition.copy(source('Hips').position).setY(.947 + source('Hips').position.y - .876), legs)
    b.Hips.quaternion.slerp(source('Hips').quaternion, legs)
    b.Spine.quaternion.multiply(source('Spine').quaternion)
    b.Chest.quaternion.multiply(source('Chest').quaternion)
    b.Neck.quaternion.multiply(source('Neck').quaternion)
    // Aim the eyes at the visitor, retaining a little of the original head turn.
    q.copy(b.Hips.quaternion).multiply(b.Spine.quaternion).multiply(b.Chest.quaternion)
      .multiply(b.Neck.quaternion).invert().multiply(source('Neck').quaternion).multiply(source('Head').quaternion)
    b.Head.quaternion.slerp(q, .89)
    this.limbs[0](armR, legs, seated)
    this.limbs[1](armL, legs, seated)
    if (this.posture) this.bodyRig.apply(this.posture)
    else if (armL || armR) {
      // Screen-space controls use the opposite side from the skinned skeleton.
      const values = this.handLayer.values
      for (const side of ['L', 'R']) {
        const hand = source(side === 'L' ? 'HandR' : 'HandL') as SkinnedMesh
        const [cup, tea, play, pressure] = hand.morphTargetInfluences!
        const grip = (side === 'L' ? armR : armL) *
          MathUtils.clamp(Math.max(cup * .56, tea * .65, play * .27, pressure * .53), 0, 1)
        values[side + '.grip'] = grip * 100
        values[side + '.cup'] = grip * 61
        values[side + '.oppose'] = grip * 55
      }
      if (values['L.grip'] || values['R.grip']) this.bodyRig.apply(this.handLayer)
      else this.bodyRig.clearResults()
    } else this.bodyRig.clearResults()
    this.skirt(dt, legs, seated, this.posture?.targets)
    if (seated) {
      b.SkirtFront.quaternion.premultiply(q.setFromAxisAngle(x, -1.22))
      b.HemFront.rotateX(1.13)
      b.Tail1.quaternion.premultiply(q.setFromAxisAngle(y, 1.2))
    }
    this.hair.update(dt, cue, pat, seated, wind)
    this.support(dt)
    this.updateCorrectives(armL, armR)
  }
  private updateCorrectives(armL: number, armR: number) {
    if (!this.psdMeshes.length) return
    const b = this.bones
    const v = this.posture ? this.posture.values : this.handLayer.values
    const active = this.posture ? 1 : (armL || armR ? 1 : 0)
    const fL = active ? MathUtils.smoothstep((v['L.grip'] ?? 0) / 100, 0.45, 1) : 0
    const fR = active ? MathUtils.smoothstep((v['R.grip'] ?? 0) / 100, 0.45, 1) : 0
    // Measure actual solved world knee flexion angle (independent of Euler order or IK path).
    b.Hips.updateMatrixWorld(true)
    const kneeWeight = (s: 'L' | 'R') => {
      const pHip = b['Thigh' + s].getWorldPosition(psdA)
      const pKnee = b['Shin' + s].getWorldPosition(psdB)
      const pFoot = b['Foot' + s].getWorldPosition(psdC)
      psdU.subVectors(pKnee, pHip).normalize()
      psdV.subVectors(pFoot, pKnee).normalize()
      const deg = MathUtils.radToDeg(Math.acos(MathUtils.clamp(psdU.dot(psdV), -1, 1)))
      return MathUtils.clamp(MathUtils.smoothstep(deg, 20, 90) + MathUtils.smoothstep(deg, 90, 125) * 0.25, 0, 1.25)
    }
    const kL = kneeWeight('L'), kR = kneeWeight('R')
    // Measure actual solved forward thigh flexion relative to Hips (works for lift, walk, sit, and clips).
    const hipInvQ = b.Hips.getWorldQuaternion(psdQ).invert()
    const hipLiftWeight = (s: 'L' | 'R') => {
      const pHip = b['Thigh' + s].getWorldPosition(psdA)
      const pKnee = b['Shin' + s].getWorldPosition(psdB)
      psdU.subVectors(pKnee, pHip).applyQuaternion(hipInvQ).normalize()
      const deg = MathUtils.radToDeg(Math.atan2(psdU.z, -psdU.y))
      return MathUtils.clamp(MathUtils.smoothstep(deg, 18, 80) + MathUtils.smoothstep(deg, 80, 110) * 0.25, 0, 1.25)
    }
    const hL = hipLiftWeight('L'), hR = hipLiftWeight('R')
    // Measure actual solved arm abduction/elevation relative to Chest (works for lift, wave, swing, clips).
    const chestInvQ = b.Chest.getWorldQuaternion(psdQ2).invert()
    const shoulderWeight = (s: 'L' | 'R') => {
      const pSh = b['UpperArm' + s].getWorldPosition(psdA)
      const pEl = b['Forearm' + s].getWorldPosition(psdB)
      psdU.subVectors(pEl, pSh).applyQuaternion(chestInvQ).normalize()
      // Resting arm hangs downward (-Y ~ -0.78); raised horizontal/upward pushes Y toward 0..+1.
      const elev = MathUtils.radToDeg(Math.asin(MathUtils.clamp(psdU.y, -1, 1)))
      return MathUtils.clamp(MathUtils.smoothstep(elev, -35, 18), 0, 1.0)
    }
    const sL = shoulderWeight('L'), sR = shoulderWeight('R')
    // Measure actual solved elbow flexion angle.
    const elbowWeight = (s: 'L' | 'R') => {
      const pSh = b['UpperArm' + s].getWorldPosition(psdA)
      const pEl = b['Forearm' + s].getWorldPosition(psdB)
      const pHd = b['Hand' + s].getWorldPosition(psdC)
      psdU.subVectors(pEl, pSh).normalize()
      psdV.subVectors(pHd, pEl).normalize()
      const deg = MathUtils.radToDeg(Math.acos(MathUtils.clamp(psdU.dot(psdV), -1, 1)))
      return MathUtils.clamp(MathUtils.smoothstep(deg, 25, 105), 0, 1.0)
    }
    const eL = elbowWeight('L'), eR = elbowWeight('R')
    for (const e of this.psdMeshes) {
      const inf = e.mesh.morphTargetInfluences!
      if (e.fistL !== undefined) inf[e.fistL] = fL
      if (e.fistR !== undefined) inf[e.fistR] = fR
      if (e.kneeL !== undefined) inf[e.kneeL] = kL
      if (e.kneeR !== undefined) inf[e.kneeR] = kR
      if (e.hipL !== undefined) inf[e.hipL] = hL
      if (e.hipR !== undefined) inf[e.hipR] = hR
      if (e.shoulderL !== undefined) inf[e.shoulderL] = sL
      if (e.shoulderR !== undefined) inf[e.shoulderR] = sR
      if (e.elbowL !== undefined) inf[e.elbowL] = eL
      if (e.elbowR !== undefined) inf[e.elbowR] = eR
    }
  }
}
const tiltPosition = new Vector3()
const psdA = new Vector3(), psdB = new Vector3(), psdC = new Vector3(), psdU = new Vector3(), psdV = new Vector3()
const psdQ = new Quaternion(), psdQ2 = new Quaternion()
