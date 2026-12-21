import * as T from 'three';
import { prepare as prepareBase } from '../../wardrobe-Z3/core.js';
export { createWash, illuminate, pose } from '../../wardrobe-Z3/core.js';

// FIT was exported for shoulder inspection and contains a cropped hair copy.
// Take only the body from it. Keep the face, hands, all of V08 and the rig in DRESS.
export function assemble(dress, fit, expected) {
  const groups = { hair: [], dress: [], cape: [], tails: [] };
  const layerFor = {
    coif: 'hair',
    bangs: 'hair',
    flow: 'hair',
    core: 'dress',
    wear: 'dress',
    foot: 'dress',
    cape: 'cape',
    tails: 'tails',
  };
  const eyes = [];
  let rig;
  dress.traverse((o) => {
    const part = o.userData.part;
    if (part === 'cut' || part === 'base') throw Error('Unexpected duplicate in DRESS: ' + o.name);
    const layer = layerFor[part];
    if (layer) groups[layer].push(o);
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) rig ??= o.skeleton;
    if (o.morphTargetDictionary) eyes.push(o);
    if (o.material.isMeshBasicMaterial) o.material.toneMapped = false;
  });
  const [base, duplicate] = fit
    .getObjectsByProperty('isSkinnedMesh', true)
    .filter((o) => o.userData.part === 'base');
  if (!base || duplicate || rig?.bones.length !== 52 || base.skeleton.bones.length !== 22)
    throw Error('Missing or duplicate base skeleton');
  const remap = base.skeleton.bones.map((b) => rig.bones.findIndex((k) => k.name === b.name));
  if (
    remap.some(
      (id, i) =>
        id < 0 ||
        rig.boneInverses[id].elements.some(
          (x, k) => Math.abs(x - base.skeleton.boneInverses[i].elements[k]) > 1e-5,
        ),
    )
  )
    throw Error('Body and clothing bind poses differ');
  if (remap.some((v, i) => v !== i)) {
    base.geometry = base.geometry.clone();
    const ids = base.geometry.attributes.skinIndex;
    for (let i = 0; i < ids.count; i++)
      for (let j = 0; j < 4; j++) ids.setComponent(i, j, remap[ids.getComponent(i, j)]);
    ids.needsUpdate = true;
  }
  for (const [id, count] of Object.entries(expected)) {
    if (groups[id].length !== count)
      throw Error('Missing or duplicate parts in ' + id + ' (' + groups[id].length + ')');
  }
  // The two exports have identical bind matrices. Use one shared skeleton.
  base.bind(rig, base.bindMatrix);
  dress.attach(base);
  function showParts(flags) {
    for (const [id, nodes] of Object.entries(groups)) {
      for (const node of nodes) node.visible = flags[id];
    }
    base.visible = !flags.dress;
  }
  return { eyes, base, showParts, model: dress };
}

export function prepare(model) {
  prepareBase(model, true);
  // Retain the Z4 response for damask, trouser twill and cape lining.
  const seen = new Set();
  model.traverse((o) => {
    if (!o.isMesh || seen.has(o.material)) return;
    const mat = o.material;
    seen.add(mat);
    if (mat.userData.drape4 && mat.isMeshStandardMaterial) {
      const silk = mat.userData.drape4 === 'Organza';
      mat.customProgramCacheKey = () => 'Silver Z4 / ' + mat.userData.drape4;
      mat.toneMapped = false;
      mat.userData.beltOcclusion = { value: 1 };
      mat.onBeforeCompile = (s) => {
        s.uniforms.hasBelt = mat.userData.beltOcclusion;
        s.vertexShader =
          'attribute float _relief; attribute float _seam; attribute float _press; varying vec2 stitch; varying float relief; varying vec3 fiberPos;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n relief=_relief; stitch=vec2(_seam,_press); fiberPos=position*971.;',
          );
        s.fragmentShader =
          'varying vec2 stitch; varying float relief; varying vec3 fiberPos; uniform float hasBelt;\n' +
          s.fragmentShader;
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec3 N=normalize(normal);
          float height=985.-fiberPos.y;
          float l=dot(N,normalize(vec3(-.43,.80,.72)));
          float band=.47*smoothstep(-.60,.94,l)+.28*smoothstep(.11,.20,l)+.16*smoothstep(.59,.68,l);
          float edge=1.-smoothstep(.08,.44,abs(N.z));
          float crown=smoothstep(.6,3.15,relief);
          float occl=1.-smoothstep(-1.5,.1,relief);
          float sheen=pow(clamp(dot(N,normalize(vec3(-.28,.43,.88))),0.,1.),19.);
          bool silk=${silk ? 'true' : 'false'};
          vec3 ink=silk?vec3(.465,.435,.638):vec3(.519,.477,.655);
          vec3 paper=silk?vec3(.932,.909,1.):vec3(.958,.933,.99);
          vec3 c=mix(ink,paper,clamp(band+.038*crown-.16*occl,0.,1.));
          // Keep the original woven damask in the sleeve. The twill has
          // a softer lobe and a narrow pressed fold in the geometry.
          if(silk){
            c+=.84*(diffuseColor.rgb-vec3(.803,.783,.945));
            c+=sheen*vec3(.092,.089,.11)*(.53+.63*crown);
            c*=1.-.16*smoothstep(317.,333.,height-.20*(abs(fiberPos.x)-100.));
          }else{
            c+=sheen*vec3(.019,.017,.021);
            float dart=abs(stitch.y);
            float pressed=(1.-smoothstep(.16,.84+fwidth(dart)*.47,dart))*smoothstep(499.,560.,height)*(1.-smoothstep(709.,729.,height))*smoothstep(18.,31.,fiberPos.z);
            c*=1.-.202*pressed;
            float belt=abs(height+.222*fiberPos.x-412.);
            c*=1.-.22*hasBelt*(1.-smoothstep(9.,23.,belt));
            c*=1.-.088*smoothstep(713.,735.,height);
          }
          float seam=stitch.x;
          float zone=silk?smoothstep(.55,.87,stitch.y)*smoothstep(189.,219.,height)*(1.-smoothstep(315.,335.,height)):smoothstep(49.,58.,abs(fiberPos.x))*smoothstep(526.,553.,height)*(1.-smoothstep(710.,727.,height));
          float w=clamp(fwidth(seam),.25,2.);
          float hem=1.-smoothstep(.12,.41+.55*w,abs(seam));
          float lip=1.-smoothstep(.23,.57+.59*w,abs(seam-.88));
          c+=zone*vec3(.93,.98,.75)*(.073*lip-.172*hem)*min(1.,.66/w);
          // Resolve yarn only in a macro view. Integrate to a uniform
          // reflectance below the Nyquist limit instead of flickering.
          float phase=dot(fiberPos, silk?vec3(.61,.88,.13):vec3(-.8,1.,.36));
          float thread=(1.-smoothstep(.16,.46,fwidth(phase)))*sin(6.283185*phase);
          c+=(silk?.005:.008)*thread;
          c+=vec3(.026,.030,.059)*edge;
          c*=mix(vec3(1.),vec3(.68,.64,.79),1.-smoothstep(.015,.18,abs(N.z)));
          outgoingLight=mix(c,outgoingLight,.067);
          #include <opaque_fragment>`,
        );
      };
      return;
    }
    if (mat.userData.shade4 && mat.isMeshStandardMaterial) {
      mat.toneMapped = false;
      mat.customProgramCacheKey = () => 'Z4 / Bias';
      mat.onBeforeCompile = (s) => {
        s.vertexShader =
          'varying vec3 drapePosition;\n' +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n drapePosition=position*971.;',
          );
        s.fragmentShader =
          'varying vec3 drapePosition;\n' +
          s.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          vec3 N=normalize(normal);
          vec3 sun=normalize(vec3(-.38,.76,.81));
          float d=dot(N,sun);
          float band=.57*smoothstep(-.61,.91,d)+.17*smoothstep(.12,.22,d)+.26*smoothstep(.64,.91,d);
          float rim=1.-smoothstep(.04,.28,abs(N.z));
          vec3 base=diffuseColor.rgb;
          float pearl=smoothstep(.424,.602,base.g);
          float h=985.-drapePosition.y;
          float spread=drapePosition.x;
          float fold=292.+.435*(spread-58.);
          float occlusion=(1.-smoothstep(0.,46.,abs(h-fold)))*(1.-pearl);
          float bottom=smoothstep(356.,479.,h);
          vec3 outer=base*mix(vec3(.823,.796,.942),vec3(1.072,1.062,1.08),band);
          vec3 shade=base*mix(vec3(.813,.782,.915),vec3(1.133,1.14,1.13),band);
          shade*=mix(vec3(1.),vec3(.665,.615,.798),occlusion*.87);
          shade+=bottom*vec3(.025,.021,.044)+vec3(.043,.043,.068)*rim;
          vec3 c=mix(shade,outer,pearl);
          c+=vec3(.042,.039,.047)*pearl*pow(max(d,0.),10.);
          c*=1.-.119*rim;
          outgoingLight=mix(c,outgoingLight,.084);
          #include <opaque_fragment>`,
          );
      };
      return;
    }
  });
}

export const poses = {
  handFront: [0, 0],
  handArc: [32, 6],
  handSide: [85, 2],
  handBack: [145, 7],
  handRear: [180, 0],
  wristLow: [60, -33],
  otherHand: [-38, 8],
  socket: [-47, 58],
  socketHigh: [-20, 74],
  socketFront: [-4, 10],
  socketSide: [-90, 18],
  socketBack: [-142, 33],
  socketLow: [-52, -28],
  panelFront: [0, 0],
  panelLeft: [32, 3],
  panelSide: [-67, 2],
  panelHigh: [-36, 41],
  panelRear: [180, 0],
  panelUnder: [-35, -20],
  handPalm: [-55, -24],
  sleeveRig: [-36, -9],
  sleeveIn: [30, 0],
  sleeveRear: [180, 0],
  trousers3: [30, 0],
  leg90: [90, 0],
  kneeFace: [0, 0],
  kneeSide: [90, 0],
  kneeRear: [180, 0],
  kneeLow: [-29, -19],
  capeTurn: [138, 0],
  capeLow: [156, -49],
  sleeveOut: [-38, 3],
  sleeveBack: [-129, 0],
  sleeveUp: [-52, -24],
  knee3: [34, 0],
  rearLeg: [142, 0],
  capeSide: [90, 0],
  capeQuarter: [30, 0],
  capeRear: [180, 0],
  capeHigh: [134, 21],
  capeFront: [0, 0],
  sleeveFront: [0, 0],
  pants: [0, 0],
  armSide: [-90, 0],
  legsSide: [-90, 0],
  legsRear: [180, 0],
  angleBack: [-151, 0],
  waist: [-7, 8],
  seam: [-47, 4],
  rightHigh: [-32, 26],
  flank: [-72, 0],
  offset: [33, 7],
  lift: [0, -18],
  under: [-28, -19],
  report: [156.5, -59.4],
  rimA: [143, -60],
  rimB: [163, -60],
  rimC: [153, -67],
  rimD: [153, -53],
  underArm: [150, -49],
  lowSide: [138, -41],
  lowRear: [155, -35],
  lowDeep: [164, -55],
  drift: [18, 0],
  farTurn: [-153, 0],
  elbow: [138, 0],
  elbowUp: [138, -12],
  elbowDown: [138, 16],
  lookside: [77, 0],
  backHigh: [164, 23],
  backLow: [173, -20],
  nearBack: [168, 0],
  pastBack: [-165, 0],
  reverse120: [120, 0],
  undertilt: [52, -19],
  sixty: [60, 0],
  mid: [-30, 15],
  diveR: [-38, 62],
  diveL: [38, 62],
  peak: [0, 81],
  above52: [0, 52],
  other: [-90, 0],
  minus30: [-30, 0],
  minus45: [-45, 0],
  minus60: [-60, 0],
  minus72: [-72, 0],
  above: [0, 36],
  over: [0, 68],
  highL: [45, 37],
  highR: [-45, 37],
  away: [147, 0],
  awayR: [-147, 0],
  yaw15: [15, 0],
  yaw24: [24, 0],
  yaw35: [35, 0],
  yaw52: [52, 0],
  yaw72: [72, 0],
  yawMinus21: [-21, 0],
  yawMinus43: [-43, 0],
  front: [0, 0, 0, 263, 120 / 524, 25],
  quarter: [30, 0, -4, 223.5, 120 / 522, 21.5],
  left: [90, 0, 0, 250, 120 / 509, 35],
  check: [45, 0],
  top: [24, 18],
  reverse: [-35, 0],
  lower: [-26, -12],
  side: [62, 0],
  level: [30, 0],
  back: [180, 0],
};
export function frame(camera, angle, part, aspect) {
  let [yaw, pitch, roll = 0, cx = 259.5, q = 120 / 524, y0 = 25] = poses[angle],
    a = (yaw * Math.PI) / 180,
    h = (pitch * Math.PI) / 180;
  if (['full', 'bust', 'collar', 'lowerBody', 'belt', 'uniform'].includes(part)) roll = 0;
  const axis = new T.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
  const right = new T.Vector3(Math.cos(a), 0, -Math.sin(a)),
    up = axis.clone().cross(right);
  right.applyAxisAngle(axis, (roll * Math.PI) / 180);
  up.applyAxisAngle(axis, (roll * Math.PI) / 180);
  let centre = new T.Vector3(0, (985 - 14) / 971, 0)
    .addScaledVector(right, ((259.5 - cx) * q) / 971)
    .addScaledVector(up, ((y0 - 309.5) * q) / 971);
  let height = (620 * q) / 971;
  if (!poses[angle][2] && angle !== 'front' && angle !== 'left') {
    centre.set(0, (985 - 79 + 9 * Math.sin(h)) / 971, 0.006);
    height = 151 / 971;
  }
  if (part === 'collar' || part === 'look') {
    centre.set(0.01, part === 'look' ? 0.816 : 0.762, 0);
    height = part === 'look' ? 0.384 : 0.265;
  }
  if (part === 'eyes') {
    centre.addScaledVector(up, -0.009);
    height = 0.078;
  }
  if (part === 'fall') {
    centre.set(0, 0.655, -0.05);
    height = 0.751;
  }
  if (part === 'whole') {
    centre.set(0, 0.5, 0);
    height = 1.09;
  }
  if (['full', 'bust', 'uniform', 'belt', 'lowerBody'].includes(part)) {
    let [cy, sz] = {
      full: [473.5, 1024],
      bust: [776, 347],
      uniform: [692, 536],
      belt: [540, 350],
      lowerBody: [217, 475],
    }[part];
    centre.set(0, cy / 971, 0);
    height = sz / 971;
  }
  if (part === 'hem') {
    centre.set(107 / 971, (985 - 351) / 971, -66 / 971);
    height = 263 / 971;
  }
  if (part === 'hem' && angle === 'report') {
    height = 224 / 971;
    centre.addScaledVector(right, -3.45 / 971).addScaledVector(up, -22.6 / 971);
  }
  if (part === 'bend') {
    centre.set(113 / 971, (985 - 303) / 971, -54 / 971);
    height = 244 / 971;
  }
  if (part === 'lining') {
    centre.set(116 / 971, (985 - 383) / 971, -65 / 971);
    height = 218 / 971;
  }
  if (part === 'mantle' || part === 'pin') {
    const detail = part === 'pin';
    const centerX = detail ? 87 : 90,
      depth = detail ? 13 : 30;
    const high = detail ? 226 : 336;
    centre.set(centerX / 971, (985 - high) / 971, -depth / 971);
    height = (detail ? 170 : 432) / 971;
  }
  if (part === 'hand') {
    centre.set((angle === 'otherHand' ? -133 : 139) / 971, (985 - 505) / 971, 10 / 971);
    height = 122 / 971;
  }
  if (part === 'yoke') {
    centre.set(-73 / 971, (985 - 200) / 971, -8 / 971);
    height = 140 / 971;
  }
  if (part === 'shell') {
    centre.set(0, (985 - 301) / 971, 13 / 971);
    height = 369 / 971;
  }
  if (part === 'reach') {
    centre.set(-81 / 971, (985 - 338) / 971, -6 / 971);
    height = 478 / 971;
  }
  if (part === 'sleeve') {
    centre.set(-96 / 971, (985 - 284) / 971, -12 / 971);
    height = 248 / 971;
  }
  if (part === 'crease') {
    centre.set(0, (985 - 585) / 971, 15 / 971);
    height = 355 / 971;
  }
  if (part === 'knee') {
    centre.set(0, (985 - 670) / 971, 11 / 971);
    height = 190 / 971;
  }
  if (part === 'backleg') {
    centre.set(0, (985 - 598) / 971, 13 / 971);
    height = 286 / 971;
  }
  if (part === 'capeform') {
    centre.set(108 / 971, (985 - 346) / 971, -40 / 971);
    height = 398 / 971;
  }
  if (part === 'waist') {
    centre.set(-3 / 971, (985 - 403) / 971, 47 / 971);
    height = 164 / 971;
  }
  if (part === 'shoulder') {
    centre.set(-56 / 971, (985 - 213) / 971, 33 / 971);
    height = 158 / 971;
  }
  if (part === 'torso') {
    centre.set(0, (985 - 321) / 971, 43 / 971);
    height = 389 / 971;
  }
  if (part === 'jewel') {
    centre.set(45 / 971, (985 - 243) / 971, 54 / 971);
    height = 151 / 971;
  }
  if (part === 'hardware') {
    centre.set(0, (985 - 434) / 971, 45 / 971);
    height = 247 / 971;
  }
  if (part === 'pinch') {
    centre.set(-27 / 971, (985 - 417) / 971, 73 / 971);
    height = 87 / 971;
  }
  const factor =
    part === 'full'
      ? Math.max(1, 0.4218 / aspect)
      : Math.max(
          1,
          (part === 'hand'
            ? 0.68
            : part === 'yoke'
              ? 1.06
              : part === 'pin'
                ? 1.14
                : part === 'sleeve' || part === 'capeform'
                  ? 0.65
                  : part === 'crease'
                    ? 0.74
                    : part === 'knee'
                      ? 1.1
                      : 0.83) / aspect,
        );
  height *= factor;
  camera.zoom = 1;
  camera.position.copy(centre).addScaledVector(axis, 3);
  camera.up.copy(up);
  Object.assign(camera, {
    left: (-height * aspect) / 2,
    right: (height * aspect) / 2,
    top: height / 2,
    bottom: -height / 2,
  });
  camera.lookAt(centre);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return centre;
}

const poseCache = new WeakMap();
export function pose5(model, curl = 0, lift = 0) {
  if (!poseCache.has(model)) {
    const joints = [];
    model.traverse((o) => {
      if (!o.isBone) return;
      const name = o.name.replaceAll('.', ''),
        digit = name.match(/^(Thumb|Index|Middle|Ring|Little)0([123])[LR]$/);
      if (digit || ['ClavicleR', 'UpperArmR'].includes(name))
        joints.push({ o, rest: o.quaternion.clone(), digit, name });
    });
    poseCache.set(model, joints);
  }
  const q = new T.Quaternion(),
    axis = new T.Vector3(),
    rad = Math.PI / 180;
  for (const { o, rest, digit, name } of poseCache.get(model)) {
    o.quaternion.copy(rest);
    if (digit) {
      const k = { Thumb: 0.32, Index: 0.81, Middle: 0.91, Ring: 0.985, Little: 1 }[digit[1]];
      const a =
        -rad * curl * k * (digit[1] === 'Thumb' && digit[2] === '1' ? 0.49 : 1) * [0, 19, 27, 14][digit[2]];
      o.quaternion.multiply(q.setFromAxisAngle(axis.set(1, 0, 0), a));
    } else if (lift) {
      // The right sleeve passes just behind the loose ear lock.
      axis
        .set(name === 'UpperArmR' ? 0.106 : 0, 0, -1)
        .normalize()
        .applyQuaternion(o.parent.getWorldQuaternion(q).invert());
      o.quaternion.premultiply(q.setFromAxisAngle(axis, rad * lift * (name === 'ClavicleR' ? 4 : 22)));
    }
  }
}

// The modeling cage is independently skinned to the same bind pose.
// Keep quads for the line pass. Triangles are only used for depth.
export function makeCages(model, raw) {
  const group = new T.Group(),
    rig = model
      .getObjectsByProperty('isSkinnedMesh', true)
      .find((o) => o.userData.unit === 'coat').skeleton;
  const ids = rig.bones.map((o) => o.name.replaceAll('.', ''));
  const fill = new T.MeshStandardMaterial({
    color: 0xeeeaff,
    roughness: 0.76,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1.2,
    side: T.DoubleSide,
  });
  const edge = new T.LineBasicMaterial({
    color: 0x665c90,
    toneMapped: false,
    transparent: true,
    opacity: 0.83,
  });
  const charts = raw.map(({ name, p, q, edges, groups, weights }) => {
    const bones = groups.map((g) => ids.indexOf(g));
    if (bones.includes(-1)) throw Error('Missing cage joint');
    const obj = new T.BufferGeometry(),
      lines = new T.BufferGeometry(),
      pos = new T.Float32BufferAttribute(p, 3);
    obj.setAttribute('position', pos);
    lines.setAttribute('position', pos);
    obj.setIndex(q.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]));
    lines.setIndex(edges);
    const surface = new T.Mesh(obj, fill),
      wire = new T.LineSegments(lines, edge);
    wire.frustumCulled = surface.frustumCulled = false;
    surface.name = name;
    group.add(surface, wire);
    return { obj, p, pos, bones, weights, wire, surface };
  });
  const src = new T.Vector3(),
    target = new T.Vector3(),
    tmp = new T.Vector3(),
    matrix = rig.bones.map(() => new T.Matrix4());
  const update = (part) => {
    model.updateMatrixWorld(true);
    rig.bones.forEach((o, i) => matrix[i].multiplyMatrices(o.matrixWorld, rig.boneInverses[i]));
    for (const { obj, p, pos, bones, weights, wire, surface } of charts) {
      const glove = surface.name.includes('Glove');
      const keep = part === 'hand' ? glove : ['shell', 'yoke', 'sleeve'].includes(part) ? !glove : true;
      wire.visible = surface.visible = keep;
      if (!keep) continue;
      for (let i = 0; i < weights.length; i++) {
        src.fromArray(p, i * 3);
        target.set(0, 0, 0);
        let w = 0;
        for (const [n, k] of weights[i]) {
          target.addScaledVector(tmp.copy(src).applyMatrix4(matrix[bones[n]]), k);
          w += k;
        }
        target.multiplyScalar(1 / w);
        pos.setXYZ(i, target.x, target.y, target.z);
      }
      pos.needsUpdate = true;
      obj.computeVertexNormals();
    }
  };
  return { group, update };
}
