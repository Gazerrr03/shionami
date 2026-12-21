import * as T from 'three';
import { OrbitControls } from '../../wardrobe-Z3/vendor/controls/OrbitControls.js';
import { GLTFLoader } from '../../wardrobe-Z3/vendor/loaders/GLTFLoader.js';
import { assemble, frame, pose, pose5, makeCages, prepare, createWash, illuminate } from './core.js';
import { clay, hairParts } from '../../wardrobe-Z3/guide.js';
import { makeMotion } from '../../wardrobe-Z3/physics.js';
import { faceRig } from '../../wardrobe-Z3/dynamics.js';
const $ = (id) => document.getElementById(id),
  q = new URLSearchParams(location.search),
  box = $('stagebox');
const versions = { Z6: '连续外套' };
const cameraNames = {
  handArc: '虎口斜前',
  handFront: '正面手形',
  handSide: '手背',
  handBack: '斜后指根',
  handRear: '背面手形',
  wristLow: '腕下仰视',
  otherHand: '另一只手',
  handPalm: '掌侧仰视',
  socket: '肩顶斜俯',
  socketHigh: '肩顶高俯',
  socketFront: '肩线正面',
  socketSide: '外侧袖山',
  socketBack: '后肩',
  socketLow: '腋下仰视',
  panelFront: '前襟正面',
  panelLeft: '前襟斜侧',
  panelSide: '侧身过渡',
  panelHigh: '领肩俯视',
  panelRear: '后背',
  panelUnder: '下摆仰视',
  sleeveRig: '右臂全景',
  sleeveFront: '正面袖肘',
  sleeveIn: '斜前袖肘',
  sleeveOut: '外侧袖肘',
  armSide: '侧面袖线',
  sleeveBack: '斜后袖肘',
  sleeveUp: '袖口仰视',
  sleeveRear: '背面袖肘',
  pants: '正面长裤',
  trousers3: '斜前裤线',
  legsSide: '外侧裤缝',
  legsRear: '背面长裤',
  rearLeg: '斜后长裤',
  leg90: '正侧长裤',
  kneeFace: '正面膝部',
  knee3: '斜前膝部',
  kneeSide: '膝侧',
  kneeRear: '膝窝',
  kneeLow: '靴口仰视',
  capeFront: '正面披风',
  capeQuarter: '斜前披风',
  capeSide: '侧面披风',
  capeTurn: '斜后折返',
  capeRear: '背面披风',
  capeHigh: '俯视披风',
  capeLow: '低机位披风',
  waist: '腰扣',
  seam: '肩发',
  offset: '腰侧',
  lift: '腰仰',
  rightHigh: '肩俯',
  under: '肩仰',
  flank: '肩侧',
  report: '披风仰角',
  rimA: '143° 仰',
  rimB: '163° 仰',
  rimC: '153° 深仰',
  rimD: '153° 仰',
  front: '正面',
  drift: '18°',
  quarter: '30°',
  check: '胸针 45°',
  sixty: '60°',
  lookside: '77°',
  left: '90°',
  reverse120: '120°',
  elbow: '138°',
  elbowUp: '138° 仰',
  elbowDown: '138° 俯',
  away: '147°',
  underArm: '150° 低机位',
  lowSide: '138° 深仰',
  lowRear: '155° 仰',
  lowDeep: '164° 深仰',
  nearBack: '168°',
  back: '背面',
  pastBack: '−165°',
  farTurn: '−153°',
  backHigh: '后俯',
  backLow: '后仰',
  minus45: '−45°',
  other: '−90°',
  top: '斜俯',
  undertilt: '斜仰',
};
const special = {
  handArc: 'hand',
  handFront: 'hand',
  handSide: 'hand',
  handBack: 'hand',
  handRear: 'hand',
  wristLow: 'hand',
  otherHand: 'hand',
  handPalm: 'hand',
  socket: 'yoke',
  socketHigh: 'yoke',
  socketFront: 'yoke',
  socketSide: 'yoke',
  socketBack: 'yoke',
  socketLow: 'yoke',
  panelFront: 'shell',
  panelLeft: 'shell',
  panelSide: 'shell',
  panelHigh: 'shell',
  panelRear: 'shell',
  panelUnder: 'shell',
  sleeveRig: 'reach',
  sleeveFront: 'sleeve',
  sleeveIn: 'sleeve',
  sleeveOut: 'sleeve',
  armSide: 'sleeve',
  sleeveBack: 'sleeve',
  sleeveUp: 'sleeve',
  sleeveRear: 'sleeve',
  pants: 'crease',
  trousers3: 'crease',
  legsSide: 'crease',
  legsRear: 'crease',
  rearLeg: 'crease',
  leg90: 'crease',
  kneeFace: 'knee',
  knee3: 'knee',
  kneeSide: 'knee',
  kneeRear: 'knee',
  kneeLow: 'knee',
  capeFront: 'capeform',
  capeQuarter: 'capeform',
  capeSide: 'capeform',
  capeTurn: 'capeform',
  capeRear: 'capeform',
  capeHigh: 'capeform',
  capeLow: 'capeform',
  waist: 'waist',
  seam: 'shoulder',
  flank: 'shoulder',
  rightHigh: 'shoulder',
  offset: 'waist',
  lift: 'waist',
  under: 'shoulder',
  check: 'jewel',
  report: 'hem',
};
const families = {
  shell: '外套',
  yoke: '肩袖',
  reach: '抬臂',
  sleeve: '袖子',
  hand: '手套',
  crease: '长裤',
  knee: '膝与靴口',
  capeform: '披风',
  detail: '服饰近景',
  torso: '礼服整体',
};
const groupFor = (a) => {
  const k = special[a];
  return !k ? 'torso' : families[k] ? k : 'detail';
};
const cameraOrder = Object.keys(families).flatMap((f) =>
  Object.keys(cameraNames).filter((a) => groupFor(a) === f),
);
const coatViews = ['shell', 'yoke', 'sleeve', 'reach'];
let angle = Object.hasOwn(cameraNames, q.get('angle')) ? q.get('angle') : 'panelLeft';
let part = q.get('part') || special[angle] || 'torso';
if (![...$('part').options].some((o) => o.value === part)) part = 'torso';
if (q.has('arm')) $('arm').checked = true;
else if (q.has('solo')) $('solo').checked = true;
const slot = 'silver-Wardrobe-Z6:decisions:1';
let decisions = {};
try {
  decisions = JSON.parse(localStorage.getItem(slot) || '{}');
} catch {}
function buttons(id, map, fn) {
  const el = $(id);
  el.replaceChildren();
  for (const [k, label] of Object.entries(map)) {
    const b = document.createElement('button');
    b.dataset.k = k;
    b.append(label);
    b.onclick = () => fn(k);
    el.append(b);
  }
}
function pick(id, k) {
  for (const b of $(id).children) b.setAttribute('aria-pressed', String(b.dataset.k === k));
}
if (q.has('wire')) $('cage').checked = true;
if (q.get('isolate') && [...$('isolate').options].some((o) => o.value === q.get('isolate')))
  $('isolate').value = q.get('isolate');
if (q.has('inner')) $('unit_coat').checked = false;
function tab() {
  if ($('cage').checked) return 'wire';
  if ($('solo').checked) return 'cape';
  if ($('arm').checked) return 'arm';
  if ($('isolate').value) return $('isolate').value;
  if (!$('dress').checked) return 'fit';
  return $('unit_coat').checked ? 'dressed' : 'inner';
}
function syncAddress() {
  const params = new URLSearchParams({ v: 'Z6', angle, part });
  if ($('arm').checked) params.set('arm', 1);
  if ($('solo').checked) params.set('solo', 1);
  if ($('cage').checked) params.set('wire', 1);
  if (!$('unit_coat').checked) params.set('inner', 1);
  if ($('isolate').value) params.set('isolate', $('isolate').value);
  history.replaceState(null, '', '?' + params);
}
function mark() {
  const key = tab() + '-' + angle;
  pick('rating', decisions[key] || 'todo');
  const angles = cameraOrder,
    done = angles.filter((a) => ['pass', 'fix'].includes(decisions[tab() + '-' + a])).length;
  $('status').textContent = done + ' / ' + angles.length + ' 已评';
  $('count').textContent = angles.indexOf(angle) + 1 + ' / ' + angles.length;
}
buttons('rating', { todo: '待确认', pass: '保留', fix: '再调整' }, (k) => {
  decisions[tab() + '-' + angle] = k;
  try {
    localStorage.setItem(slot, JSON.stringify(decisions));
  } catch {
    $('ratingNote').textContent = '本次记录暂存在页面，请导出后保存。';
  }
  mark();
});
$('export').onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ versions, cameraNames, decisions }, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Silver-Z6-review.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};
const scene = new T.Scene(),
  loader = new GLTFLoader(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 16);
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
box.append(renderer.domElement);
renderer.toneMapping = T.ACESFilmicToneMapping;
illuminate(scene);
const lamps = scene.children.filter((o) => o.isDirectionalLight).map((o) => [o, o.position.x, o.intensity]);
const orbit = new OrbitControls(cam, renderer.domElement);
orbit.minZoom = 0.25;
orbit.maxZoom = 9;
orbit.zoomToCursor = true;
const wash = createWash(renderer),
  ceramic = clay();
let current;

// The older FIT body has a strip of chest weights on the inside of both
// upper arms. Lock the two sides of the armpit gap to their own bones, then
// ease back into the existing shoulder and elbow gradients. FIT is a clone.
function fitWeights(base) {
  const { position, skinIndex, skinWeight } = base.geometry.attributes;
  const names = base.skeleton.bones.map((b) => b.name.replaceAll('.', ''));
  const chest = names.indexOf('Chest'),
    arms = ['UpperArmL', 'UpperArmR'].map((n) => names.indexOf(n));
  if (Math.min(chest, ...arms) < 0) throw Error('Missing upper-arm joint');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i);
    if (y < 0.684 || y > 0.788 || Math.abs(x) < 0.045) continue;
    const t = T.MathUtils.smoothstep(y, 0.684, 0.706) * (1 - T.MathUtils.smoothstep(y, 0.746, 0.788));
    const sleeve = T.MathUtils.smoothstep(Math.abs(x), 0.067, 0.073);
    const arm = arms[x > 0 ? 0 : 1];
    const weights = new Map([
      [arm, t * sleeve],
      [chest, t * (1 - sleeve)],
    ]);
    for (let k = 0; k < 4; k++) {
      const id = skinIndex.getComponent(i, k);
      weights.set(id, (weights.get(id) || 0) + (1 - t) * skinWeight.getComponent(i, k));
    }
    const ranked = [...weights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = ranked.reduce((s, p) => s + p[1], 0);
    for (let k = 0; k < 4; k++) {
      const [id, w] = ranked[k] || [0, 0];
      skinIndex.setComponent(i, k, id);
      skinWeight.setComponent(i, k, w / sum);
    }
  }
}

// The dressed waistcoat covers only the opening between the lapels.
// For the coat-off fitting view, reuse the skinned fitting body from collar
// to waist and tuck it into the trousers and gauntlets in rest space.
function fittingTop(base, waistcoat) {
  const geo = base.geometry.clone(),
    pos = geo.attributes.position;
  const indices = [],
    source = geo.index.array;
  const keep = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const arm = Math.abs(x) > 0.09;
    const edge = arm ? 0.596 : 0.544;
    if (y < edge) continue;
    keep[i] = 1;
    if (y > 0.631) continue;
    const blend = arm ? T.MathUtils.smoothstep(y, 0.596, 0.623) : T.MathUtils.smoothstep(y, 0.544, 0.592);
    const cx = arm ? Math.sign(x) * 0.121 : 0,
      cz = arm ? -0.012 : 0.017;
    const scale = T.MathUtils.lerp(0.49, 1, blend);
    pos.setXYZ(i, cx + (x - cx) * scale, y, cz + (z - cz) * scale);
  }
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i],
      b = source[i + 1],
      c = source[i + 2];
    if (keep[a] && keep[b] && keep[c]) indices.push(a, b, c);
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return { geometry: geo, material: waistcoat.material };
}

async function load() {
  const [g, fit, raw] = await Promise.all([
    loader.loadAsync('Silver-DRESS-Z6.glb'),
    loader.loadAsync('../../wardrobe-Z3/source/Silver-FIT-A.glb'),
    fetch('cages.json').then((r) => r.json()),
  ]);
  const d = assemble(g.scene, fit.scene, { hair: 87, dress: 263, cape: 19, tails: 11 });
  const coat = d.model.getObjectsByProperty('isMesh', true).filter((o) => o.userData.unit === 'coat');
  if (coat.length !== 1 || Array.isArray(coat[0].material)) throw Error('Expected one coat, one draw unit');
  d.hair = [];
  d.rest = new Map();
  d.model.traverse((o) => {
    if (o.isMesh && o.userData.part === 'cape') d.rest.set(o, o.material);
    if (o.isMesh && hairParts.includes(o.userData.part)) {
      d.hair.push(o);
      if (o.material.userData.silverK) o.material.userData.coverage = true;
    }
  });
  prepare(d.model);
  fitWeights(d.base);
  d.fit = { geometry: d.base.geometry, material: d.base.material };
  d.inner = fittingTop(
    d.base,
    d.model.getObjectsByProperty('isMesh', true).find((o) => o.material?.name === 'A · Indigo waistcoat'),
  );
  d.guide = makeCages(d.model, raw);
  // The import map supplies the updated cloth solver for this rig.
  d.motion = makeMotion(d.model, 'Z3');
  d.drive = faceRig(d.model);
  return d;
}
const coatAccessories = ['lapel', 'epaulet', 'badge', 'cuffs', 'harness'];
const pieces = Array.from(document.querySelectorAll('#units input'), (el) => el.id.slice(5));
const sets = {
  waistSet: ['belt', 'harness', 'metal', 'chain', 'tassels'],
  upperSet: ['coat', 'lapel', 'epaulet', 'locks', 'cravat', 'badge'],
};
function cancelSolo() {
  $('solo').checked = $('arm').checked = $('cage').checked = false;
  $('isolate').value = '';
}
function resetBend() {
  for (const key of ['curl', 'raise']) $(key).value = $(key).nextElementSibling.value = 0;
}
$('relax').onclick = () => {
  resetBend();
  draw();
};
function setView(mode) {
  cancelSolo();
  if (mode === 'wire') $('cage').checked = true;
  else if (mode === 'coat') $('isolate').value = 'coat';
  else {
    $('dress').checked = true;
    $('unit_coat').checked = mode !== 'inner';
  }
  if (mode === 'wire' && part === 'hand') return update(false);
  if (!coatViews.includes(part) && mode !== 'dressed') return choose('panelLeft');
  update(false);
}
buttons('modes', { dressed: '整装', coat: '单看外套', inner: '脱下外套', wire: '四边面布线' }, setView);
$('toggle').onclick = () => setView(tab() === 'coat' ? 'dressed' : 'coat');
$('cage').onchange = () => setView($('cage').checked ? 'wire' : 'dressed');
$('allpieces').onclick = () => {
  cancelSolo();
  for (const k of pieces) $('unit_' + k).checked = true;
  $('dress').checked = $('hair').checked = true;
  update(false);
};
for (const k of pieces)
  $('unit_' + k).onchange = () => {
    cancelSolo();
    if ($('unit_' + k).checked) {
      $(k === 'locks' ? 'hair' : 'dress').checked = true;
      if (coatAccessories.includes(k)) $('unit_coat').checked = true;
    }
    update(false);
  };
$('isolate').onchange = () => {
  const k = $('isolate').value;
  cancelSolo();
  $('isolate').value = k;
  if (!k) return update(false);
  if (k === 'coat') return setView('coat');
  if (k === 'gloves') return choose('handArc');
  part = ['chain', 'tassels', 'waistSet'].includes(k)
    ? 'hardware'
    : ['belt', 'harness', 'metal'].includes(k)
      ? 'waist'
      : k === 'epaulet'
        ? 'shoulder'
        : k === 'badge'
          ? 'jewel'
          : 'torso';
  angle =
    part === 'shoulder'
      ? 'seam'
      : part === 'jewel'
        ? 'check'
        : part === 'waist' || part === 'hardware'
          ? 'waist'
          : 'front';
  update();
};
function choose(k) {
  angle = k;
  part = special[k] || 'torso';
  if (!coatViews.includes(part) && part !== 'hand') $('cage').checked = false;
  if ($('isolate').value === 'coat' && !coatViews.includes(part) && part !== 'torso') cancelSolo();
  if ($('isolate').value === 'gloves' && !['reach', 'hand'].includes(part)) cancelSolo();
  if (($('solo').checked || $('arm').checked) && !['capeform', 'hem', 'torso'].includes(part)) cancelSolo();
  update();
}
buttons('groups', families, (k) => choose(cameraOrder.find((a) => groupFor(a) === k)));
function layers() {
  const dress = $('dress').checked,
    coat = $('unit_coat').checked;
  current.showParts({ hair: $('hair').checked, dress, cape: $('cape').checked, tails: $('tails').checked });
  const solo = $('isolate').value;
  const selected = sets[solo] || [solo];
  const inner = solo === 'waistcoat' || (dress && !coat && !solo);
  Object.assign(current.base, inner ? current.inner : current.fit);
  const showBand = dress && $('unit_belt').checked && !solo;
  const bare = part === 'clear' || part === 'collar',
    alone = $('solo').checked;
  for (const [o, x, intensity] of lamps) {
    o.position.x = x * ($('relight').checked ? -1 : 1);
    o.intensity = intensity * ($('relight').checked ? 0.76 : 1);
  }
  current.model.traverse((o) => {
    const { part: p, unit } = o.userData;
    if (!p) return;
    if (p === 'base') o.visible = !dress || !coat;
    if (p === 'head') o.visible = part !== 'collar';
    if (p === 'hands') o.visible = true;
    if (hairParts.includes(p)) o.visible = $('hair').checked && !bare;
    if (!hairParts.includes(p) && p !== 'head' && (part === 'clear' || part === 'eyes')) o.visible = false;
    if (p === 'cape' && o.isMesh) o.material = $('clay').checked ? ceramic : current.rest.get(o);
    if (o.material?.userData.beltOcclusion) o.material.userData.beltOcclusion.value = showBand ? 1 : 0;
    if (unit && pieces.includes(unit) && !$('unit_' + unit).checked) o.visible = false;
    if (!coat && (coatAccessories.includes(unit) || /^Sleeve/.test(o.name))) o.visible = false;
    if (solo) o.visible = selected.includes(unit) || (solo === 'gloves' && p === 'hands');
    if (inner) {
      if (unit === 'waistcoat') o.visible = false;
      if (solo === 'waistcoat') o.visible = p === 'base';
    }
    if (alone) o.visible = p === 'cape';
    if ($('arm').checked)
      o.visible =
        p === 'cape' ||
        unit === 'coat' ||
        (/Sleeve|Cuff|Gauntlet|Glove|Wrist|Bracer/.test(o.name) && o.name.includes('L'));
  });
}
let ready = false,
  anim = 0,
  last = 0,
  blinkAt = -1000,
  pt = [0, 0],
  look = [0, 0];
let test = 'still',
  paused = false,
  elapsed = 0,
  side = 1,
  autoStart = q.has('play') && !q.has('still') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function draw() {
  if (!ready || box.hidden || !current) return;
  const a = cam.position.clone().sub(orbit.target).normalize();
  const yaw = (Math.atan2(a.x, a.z) * 180) / Math.PI,
    pitch = (Math.asin(a.y) * 180) / Math.PI;
  if (current.guide) {
    pose5(current.model, +$('curl').value / 100, +$('raise').value / 100);
    const study = $('cage').checked;
    current.model.visible = !study;
    current.guide.group.visible = study;
    if (study) {
      current.guide.update(part);
      renderer.render(scene, cam);
      $('bearing').textContent = Math.round(yaw) + '°　俯仰 ' + Math.round(pitch) + '°';
      return;
    }
  }
  pose(current.eyes, yaw, pitch);
  if (current.drive) {
    const now = performance.now();
    const cycle = (now - blinkAt) / 325;
    const b = cycle >= 0 && cycle < 1 ? Math.pow(Math.sin(Math.PI * cycle), 1.65) : 0;
    const s = +$('smile').value / 100;
    current.drive(
      {
        x: look[0],
        y: look[1],
        blink: Math.max(+$('shut').value / 100, b),
        smile: Math.max(s, 0),
        concern: Math.max(-s, 0),
      },
      yaw,
    );
    if (part === 'collar' || $('solo').checked || $('arm').checked || $('isolate').value)
      current.model.traverse((o) => {
        if (o.userData.part === 'head') o.visible = false;
      });
  }
  const hair = current.hair.some((o) => o.visible);
  if ($('ink').checked && !$('solo').checked) wash(scene, cam, hair, true, false, hair, hair);
  else renderer.render(scene, cam);
  $('bearing').textContent = Math.round(yaw) + '°　俯仰 ' + Math.round(pitch) + '°';
}
function resize() {
  if (box.hidden || !current || box.clientWidth < 1) return;
  const w = box.clientWidth,
    h = box.clientHeight,
    a = w / h;
  const center = frame(cam, angle, part === 'loose' ? 'fall' : part, a);

  if (part === 'collar' && a < 1.22) {
    cam.zoom = Math.max(a, 0.83) / 1.22;
    cam.updateProjectionMatrix();
  }
  if (part === 'eyes') {
    cam.zoom = Math.min(1.42, 0.94 * Math.max(a, 0.83));
    cam.updateProjectionMatrix();
  }
  const dpr = Math.min(
    2,
    Math.max(1.4, devicePixelRatio),
    Math.sqrt(3170000 / (w * h)),
    renderer.capabilities.maxTextureSize / (2 * Math.max(w, h)),
  );
  renderer.setDrawingBufferSize(w, h, dpr);
  ready = false;
  orbit.target.copy(center);
  orbit.update();
  ready = true;
  draw();
}
orbit.addEventListener('change', draw);
new ResizeObserver(() => {
  if (ready) resize();
}).observe(box);
function info() {
  const looping = test === 'loop',
    d = test === 'still' ? '' : elapsed.toFixed(2) + ' s';
  $('pause').textContent = test === 'still' ? '播放' : paused ? '继续' : '暂停';
  $('demo').setAttribute('aria-pressed', String(looping));
  $('drop').disabled = !current?.motion;
  const dir = side === 1 ? '顺风' : '逆风';
  const label = { still: '重力平衡', air: '持续风', drop: '重力下落', fade: '回摆', pulse: dir, loop: dir }[
    test
  ];
  const phase = (test === 'pulse' || looping) && elapsed > 0.36 ? (elapsed < 0.9 ? '回摆' : '静置') : label;
  $('phase').textContent = (paused ? '暂停 · ' : '') + phase + (d ? '  /  ' + d : '');
}
function integrate(dt) {
  if (test === 'still') return;
  let dt0 = dt;
  if (test === 'loop' && elapsed + dt >= 1.65) {
    const tail = Math.max(0, 1.65 - elapsed);
    current.motion.advance(tail);
    dt0 -= tail;
    elapsed = 0;
    side = -side;
    current.motion.push(side);
  }
  current.motion.advance(dt0);
  elapsed += dt0;
  if (test !== 'loop' && test !== 'air' && elapsed >= 2.2) test = 'still';
  info();
}
function tick(now) {
  anim = 0;
  if (!current?.motion || box.hidden || !ready) return;
  const dt = Math.max(0, Math.min(0.072, (now - last) / 1000));
  last = now;
  const b = $('look').checked,
    follow = b || look.some((a) => Math.abs(a) > 0.001);
  for (let i = 0; i < 2; i++) look[i] += ((b ? pt[i] : 0) - look[i]) * (1 - Math.exp(-dt * 13));
  if ($('auto').checked && now - blinkAt > 3500) blinkAt = now;
  if (!paused) integrate(dt * ($('slow').checked ? 0.5 : 1));
  draw();
  if (
    (test !== 'still' && !paused) ||
    now - blinkAt < 370 ||
    (follow && look.some((v, i) => Math.abs(v - (b ? pt[i] : 0)) > 0.001))
  )
    run();
}
function run() {
  if (!anim && current?.motion && !box.hidden) {
    last = performance.now();
    anim = requestAnimationFrame(tick);
  }
}
setInterval(() => {
  if ($('auto').checked && performance.now() - blinkAt > 3500) run();
}, 280);
function start(kind, dir = 1) {
  if (!current?.motion) return;
  if (anim) cancelAnimationFrame(anim);
  anim = 0;
  test = kind;
  side = dir;
  elapsed = 0;
  paused = false;
  $('air').value = $('air').nextElementSibling.value = 0;
  current.motion.reset(kind === 'drop');
  if (kind === 'pulse' || kind === 'loop') current.motion.push(dir);
  info();
  draw();
  run();
}
function reset() {
  start('still');
}
$('reset').onclick = reset;
$('blink').onclick = () => {
  blinkAt = performance.now();
  run();
};
$('backwind').onclick = () => start('pulse', -1);
$('gust').onclick = () => start('pulse');
$('drop').onclick = () => start('drop');
$('demo').onclick = () => start(test === 'loop' ? 'still' : 'loop');
$('pause').onclick = () => {
  if (test === 'still') {
    start('loop');
    return;
  }
  paused = !paused;
  info();
  run();
};
$('step').onclick = () => {
  if (test === 'still') start('pulse');
  paused = true;
  integrate(1 / 90);
  info();
  draw();
};
box.addEventListener('pointermove', (e) => {
  if (!$('look').checked) return;
  const r = box.getBoundingClientRect();
  pt = [((e.clientX - r.left) * 2) / r.width - 1, ((e.clientY - r.top) * 2) / r.height - 1];
  run();
});
box.addEventListener('pointerleave', () => {
  pt = [0, 0];
  run();
});
$('look').onchange = run;

for (const el of document.querySelectorAll('input[type=range]'))
  el.oninput = () => {
    el.nextElementSibling.value = el.value;

    if (el.id === 'raise' && +$('raise').value && part === 'hand') {
      angle = 'sleeveRig';
      part = 'reach';
      $('isolate').value = '';
      cancelSolo();
      update();
      return;
    }
    if (el.id === 'air' && current) {
      const v = +el.value / 100;
      if (test !== 'air') current.motion.reset();
      current.motion.air(v);
      test = v ? 'air' : 'fade';
      elapsed = 0;
      paused = false;
      info();
    }
    draw();
    run();
  };
for (const el of document.querySelectorAll('#layers input[type=checkbox]'))
  el.onchange = () => {
    if (['relight', 'ink', 'clay'].includes(el.id)) return update(false);
    $('isolate').value = '';
    $('cage').checked = false;
    if (el.id === 'arm' && el.checked) {
      $('solo').checked = false;
      $('cape').checked = true;
      part = 'hem';
      return update();
    }
    if (el.id === 'cape' && !el.checked) $('solo').checked = $('arm').checked = false;
    if (el.id === 'solo' && el.checked) {
      $('arm').checked = false;
      $('cape').checked = true;
      if (!['lining', 'bend', 'hem'].includes(part)) part = 'mantle';
      return update();
    }
    update(false);
  };
$('restore').onclick = () => {
  for (const el of document.querySelectorAll('#layers input[type=checkbox]'))
    el.checked = el.defaultChecked;
  resetBend();
  $('allpieces').click();
};
function update(reframe = true) {
  if (part === 'hand' && angle === 'otherHand' && +$('raise').value) {
    $('raise').value = $('raise').nextElementSibling.value = 0;
  }
  const state = tab();
  for (const key of coatAccessories) {
    const field = $('unit_' + key);
    field.disabled = state === 'inner';
    field.closest('label').title = field.disabled ? '穿上外套后可调整' : '';
  }
  pick('modes', state);
  const family = groupFor(angle);
  pick('groups', family);
  buttons(
    'angles',
    Object.fromEntries(Object.entries(cameraNames).filter(([id]) => groupFor(id) === family)),
    choose,
  );
  pick('angles', angle);
  const bar = $('angles'),
    a = bar.querySelector('[aria-pressed=true]');
  if (a) {
    bar.scrollLeft = a.offsetLeft - bar.offsetLeft - bar.clientWidth * 0.45;
    bar.scrollTop = a.offsetTop - bar.offsetTop - bar.clientHeight * 0.45;
  }
  mark();
  $('part').value = part;
  $('badge').textContent =
    'Z6  ·  ' +
    ({
      coat: '单件外套',
      inner: '脱下外套',
      wire: '四边面布线',
      dressed: '整装',
      fit: '体型',
      cape: '披风',
      arm: '袖臂与披风',
    }[state] || $('isolate').selectedOptions[0].textContent);
  $('toggle').textContent = state === 'coat' ? '回到整装' : '单看外套';
  $('note').textContent =
    {
      coat: '从门襟转到背后，检查肩头、侧缝和袖窿。拖动抬臂滑杆看形变。',
      wire: '当前显示细分前的控制网格。切换到肩袖机位检查袖窿。',
      inner: '用贴身网格预览内搭。翻领、肩章、胸饰、斜带和袖饰随外套收起。',
    }[state] || '空格切换整装和单件外套。左右方向键切换机位。';
  syncAddress();
  if (!current) return;
  layers();
  if (reframe || !ready) resize();
  else draw();
}
$('part').onchange = () => {
  const k = $('part').value;
  if (Object.hasOwn(families, k) && k !== 'torso')
    return choose(cameraOrder.find((a) => groupFor(a) === k));
  part = k;
  if ($('isolate').value === 'coat' && !['torso', 'bust', 'full', 'collar', 'belt'].includes(part))
    cancelSolo();
  if (!['capeform', 'mantle', 'lining', 'bend', 'hem', 'pin', 'full', 'bust'].includes(part))
    $('solo').checked = $('arm').checked = false;
  $('cage').checked = false;
  update();
};
$('recenter').onclick = resize;
for (const [k, dir] of [
  ['prev', -1],
  ['next', 1],
])
  $(k).onclick = () => {
    const a = cameraOrder;
    choose(a[(a.indexOf(angle) + dir + a.length) % a.length]);
  };
window.onkeydown = (e) => {
  if (e.target.matches('input,select,textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    $('toggle').click();
  }
  if (e.key === 'ArrowRight') $('next').click();
  if (e.key === 'ArrowLeft') $('prev').click();
};
update();
try {
  current = await load();
  scene.add(current.model, current.guide.group);
  current.motion.reset();
  update();
  info();
  $('load').hidden = true;
  if (autoStart) start('loop');
} catch (err) {
  console.error(err);
  $('load').textContent = '载入失败，请从 silver 目录启动本地 HTTP 服务并检查模型文件。';
}
