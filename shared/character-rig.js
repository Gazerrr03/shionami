// Shared character binding core.
//
// The room (src/game/deepseek.ts AvatarRig) and the lightweight presentation
// layer (shared/presentation-rig.js PresentationRig, specialised by
// shared/rig.js PetRig and reused by the phone stage) consume the same formal
// GLB binding contract. Only the parts that must stay identical live here:
//
//   * one entry that accepts an already-parsed GLTF and resolves the scene,
//     the single name -> bone contract, the Face mesh, the outline mesh under
//     either node-name spelling, and the named animation clip index;
//   * the Face + outline slot binding built on the game's tested binder.
//
// Everything experience-specific stays outside: the game owns gesture
// controls, IK axes, clip sampling, hair/skirt/contact solvers and night
// materials; the lightweight layer owns its AnimationMixer, blink/gaze/speech
// composition and preview reset; the desk pet owns drag/carry, touch zones and
// gesture triggers. This module deliberately imports no three.js runtime and
// no scene/camera/WebXR/DOM/Electron API, so it runs behind the bundled game
// and the type-stripping `/shared/` + `/game/` browser mounts.

// The four authored clips every experience reads. Names are the GLB contract;
// keep them here so the game's sampler and the lightweight mixer index the
// same strings instead of each hard-coding its own table.
export const CHARACTER_CLIPS = Object.freeze({
  idle: 'DeepSeek | Listening',
  dance: 'DeepSeek | Charleston Side',
  kick: 'DeepSeek | Charleston Kick',
  run: 'DeepSeek | Run',
})

// GLTFLoader strips dots/spaces from node names ("Head | Line" becomes
// "Head_|_Line"). Accept both spellings so the authored GLB names and the
// runtime names resolve to the same outline mesh.
export function findOutline(root) {
  return root.getObjectByName?.('Head | Line') ?? root.getObjectByName?.('Head_|_Line') ?? null
}

// Single skeleton naming contract. Collect every bone once in stable GLB
// order into a name -> bone object map. The shipped skeleton has unique names;
// callers that need a Map can wrap the returned object. Neither the game nor
// a lightweight client walks the scene for bones on its own anymore.
export function collectBones(root) {
  const bones = {}
  root.traverse?.((object) => {
    if (object.isBone) bones[object.name] = object
  })
  return bones
}

// Index the parsed animation clips by their stable role keys. Missing clips
// are absent from the map rather than throwing: each host decides whether a
// missing optional clip is fatal (the game requires its idle clip) or skips
// the action (the lightweight mixer).
export function resolveClips(animations = []) {
  const byName = new Map(animations.map((clip) => [clip.name, clip]))
  const clips = {}
  for (const [role, name] of Object.entries(CHARACTER_CLIPS)) {
    const clip = byName.get(name)
    if (clip) clips[role] = clip
  }
  return clips
}

// Bind the Face + outline controls through the game's tested binder. The
// binder validates the 59-slot V5.1 inventory (with the 21-key studio asset
// fallback) and mirrors only the morphs the outline actually owns. Both
// clients must call this with the same resolved nodes so a binding fix reaches
// the room, the pet, the phone and the console together.
//
// `bindFace` is injected rather than imported here to keep this core free of
// the game's TypeScript module graph; callers pass bindDeepSeekFace from
// src/game/deepseek-face.ts (served with types stripped to the clients).
export function bindCharacterControls(root, bindFace) {
  const face = root.getObjectByName?.('Face') ?? null
  if (!face?.morphTargetDictionary) throw new Error('没有找到表情网格 Face')
  const outline = findOutline(root)
  const faceBinding = bindFace(face, outline)
  return { face, outline, faceBinding }
}

// The one binding entry shared by the game AvatarRig and the lightweight
// presentation rig. It accepts a parsed GLTF ({ scene, animations }) and
// returns every contract object the hosts need, without loading, mounting or
// playing anything: each host keeps its own GLB request, load timing,
// AnimationMixer/sampling and resource hand-off.
export function bindCharacterRig(gltf, bindFace) {
  const scene = gltf?.scene
  if (!scene) throw new Error('角色绑定需要已解析的 GLTF scene')
  const bones = collectBones(scene)
  const { face, outline, faceBinding } = bindCharacterControls(scene, bindFace)
  const clips = resolveClips(gltf.animations)
  return { scene, bones, face, outline, faceBinding, clips }
}
