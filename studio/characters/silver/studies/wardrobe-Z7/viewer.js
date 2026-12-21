import * as T from 'three';
import { OrbitControls } from '../../wardrobe-Z3/vendor/controls/OrbitControls.js';
import { GLTFLoader } from '../../wardrobe-Z3/vendor/loaders/GLTFLoader.js';
import { prepare, illuminate, pose, pose5, createWash } from '../wardrobe-Z6/core.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const shots = {
  front: ['正面', 0, 0, -83, 232, 5, 165],
  slant: ['前斜', -36, 8, -83, 230, 0, 165],
  outer: ['外侧', -90, 4, -84, 228, -13, 163],
  back: ['后斜', -139, 10, -82, 228, -8, 163],
  rear: ['背面', 180, 2, -88, 235, -10, 168],
  low: ['腋下仰视', -28, -35, -76, 255, 0, 130],
  high: ['肩顶俯视', -40, 61, -74, 210, 0, 150],
  reach: ['抬臂全景', -28, -2, -100, 330, 5, 430],
  inner: ['腋下后仰', 138, -34, -80, 253, -8, 130],
  portrait: ['半身', -29, 2, -25, 239, 7, 514],
};
const byKey = (param, options, fallback) =>
  Object.hasOwn(options, query.get(param)) ? query.get(param) : fallback;
const versionModes = { both: '并排对照', Z6: 'Z6', Z7: 'Z7' };
const looks = { cloth: '织物', clay: '白模', heat: '拉伸' };
const contexts = { coat: '单看外套', dress: '整装', clear: '去遮挡' };
let angle = byKey('angle', shots, 'front'),
  version = byKey('v', versionModes, 'both'),
  look = byKey('mode', looks, 'cloth'),
  context = byKey('wear', contexts, 'coat');
let lift = Math.min(100, Math.max(0, Number(query.get('lift') ?? 100) || 0)),
  running = false,
  started = 0,
  request = 0;

const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 16);
const orbit = new OrbitControls(camera, $('stage'));
orbit.minZoom = 0.38;
orbit.maxZoom = 6;
orbit.enablePan = true;
const options = (id, labels, click) => {
  for (const [k, name] of Object.entries(labels)) {
    const button = document.createElement('button');
    button.dataset.key = k;
    button.textContent = name;
    button.onclick = () => click(k);
    $(id).append(button);
  }
};
function mark(id, key) {
  for (const b of $(id).children) b.setAttribute('aria-pressed', String(b.dataset.key === String(key)));
}
function link() {
  history.replaceState(
    null,
    '',
    '?' + new URLSearchParams({ v: version, angle, mode: look, wear: context, lift: Math.round(lift) }),
  );
}
function move(k) {
  angle = k;
  if (k === 'portrait' && context === 'coat') {
    context = 'dress';
    refresh();
  }
  mark('angles', angle);
  center();
  link();
  const target = $('angles').querySelector('[aria-pressed=true]');
  $('angles').scrollLeft =
    target.offsetLeft - $('angles').offsetLeft - ($('angles').clientWidth - target.offsetWidth) / 2;
}
const loader = new GLTFLoader();
const models = new Map();
const clothOnly = () => context === 'coat';
const cells = ['Z6', 'Z7'].map((id) => {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  $(id).append(renderer.domElement);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  return { id, renderer, wash: createWash(renderer), slot: $(id) };
});
const clay = new T.MeshStandardMaterial({ color: 0xeeeefa, roughness: 0.81, side: T.DoubleSide });
const heat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: T.DoubleSide });
async function load(id, solo) {
  const key = id + solo;
  if (!models.has(key)) {
    models.set(
      key,
      (async () => {
        const root = id === 'Z7' ? './' : '../wardrobe-Z6/';
        const file = 'Silver-' + (solo ? 'Coat' : 'DRESS') + '-' + id + '.glb';
        const { scene: model } = await loader.loadAsync(root + file);
        const objects = model.getObjectsByProperty('isMesh', true);
        const coats = objects.filter((o) => o.userData.unit === 'coat');
        if (coats.length !== 1 || !coats[0].isSkinnedMesh) throw Error('Missing continuous coat');
        const coat = coats[0];
        if (id === 'Z7' && coat.morphTargetInfluences.length !== 4)
          throw Error('Missing sleeve correctives');
        const eyes = objects.filter((o) => o.userData.part === 'head' && o.morphTargetDictionary);
        for (const o of objects) {
          if (o.material.isMeshBasicMaterial) o.material.toneMapped = false;
          if (o.material.userData.silverK) o.material.userData.coverage = true;
        }
        prepare(model);
        const scene = new T.Scene();
        illuminate(scene);
        scene.add(model);
        return { scene, model, objects, coat, eyes, fabric: coat.material, solo };
      })(),
    );
  }
  return models.get(key);
}

// Use only the four perimeter edges of each outer quad. Do not include
// triangle diagonals or edges passing through the lining thickness.
function gauge(coat) {
  const g = coat.geometry,
    attr = g.attributes,
    base = attr.position.array;
  const outer = attr.position.count / 2,
    v = g.index.array;
  const xyz = new Float32Array(3 * outer),
    peak = new Float32Array(outer);
  const colors = new T.BufferAttribute(new Float32Array(base.length), 3);
  g.setAttribute('color', colors);
  const pairs = [],
    rest = [],
    pit = [];
  function edge(a, b) {
    if (a > b) return;
    const i = a * 3,
      j = b * 3;
    pairs.push(a, b);
    rest.push(Math.hypot(base[i] - base[j], base[i + 1] - base[j + 1], base[i + 2] - base[j + 2]));
    const x = -(base[i] + base[j]) * 485.5,
      y = 985 - (base[i + 1] + base[j + 1]) * 485.5;
    pit.push(x > 54 && x < 88 && y > 228 && y < 285);
  }
  for (let i = 0; i < v.length; i += 6) {
    const a = v[i],
      b = v[i + 1],
      c = v[i + 2],
      d = v[i + 5];
    if (Math.max(a, b, c, d) >= outer) continue;
    edge(a, b);
    edge(b, c);
    edge(c, d);
    edge(d, a);
  }
  const vec = new T.Vector3(),
    color = new T.Color(),
    low = new T.Color(0xe5eafd),
    mid = new T.Color(0xf7b35d),
    high = new T.Color(0xc63840);
  let last, reading;
  return (value) => {
    if (value === last) return reading;
    last = value;
    peak.fill(0);
    for (let i = 0; i < outer; i++) coat.getVertexPosition(i, vec).toArray(xyz, i * 3);
    let max = 0;
    for (let n = 0; n < rest.length; n++) {
      const a = pairs[n * 2],
        b = pairs[n * 2 + 1],
        i = a * 3,
        j = b * 3;
      const stretch =
        Math.hypot(xyz[i] - xyz[j], xyz[i + 1] - xyz[j + 1], xyz[i + 2] - xyz[j + 2]) / rest[n] - 1;
      peak[a] = Math.max(peak[a], stretch);
      peak[b] = Math.max(peak[b], stretch);
      if (pit[n]) max = Math.max(max, stretch);
    }
    for (let i = 0; i < outer; i++) {
      const a = Math.min(1, peak[i] / 0.3);
      if (a < 0.5) color.lerpColors(low, mid, 2 * a);
      else color.lerpColors(mid, high, 2 * a - 1);
      colors.setXYZ(i, color.r, color.g, color.b);
      colors.setXYZ(i + outer, color.r, color.g, color.b);
    }
    colors.needsUpdate = true;
    reading = '腋下最大伸长 ' + (100 * max).toFixed(1) + '%';
    return reading;
  };
}

function render() {
  const dir = camera.position.clone().sub(orbit.target).normalize();
  for (const cell of cells) {
    const { asset, renderer, slot, id } = cell;
    if (!asset || slot.hidden) continue;
    const { model, scene, coat, eyes, objects, fabric } = asset;
    pose5(model, 0, lift / 100);
    if (id === 'Z7')
      for (let i = 0; i < 4; i++)
        coat.morphTargetInfluences[i] = Math.max(0, 1 - Math.abs(lift / 25 - i - 1));
    pose(eyes, (Math.atan2(dir.x, dir.z) * 180) / Math.PI, (Math.asin(dir.y) * 180) / Math.PI);
    if (!asset.solo) {
      for (const obj of objects) {
        const { part, unit } = obj.userData;
        obj.visible =
          context !== 'clear' ||
          (!['flow', 'coif', 'bangs', 'cape', 'tails'].includes(part) &&
            !['epaulet', 'badge', 'cravat', 'lapel'].includes(unit));
      }
    }
    coat.material = look === 'heat' ? heat : look === 'clay' ? clay : fabric;
    if (look === 'heat') {
      model.updateMatrixWorld(true);
      asset.measure ??= gauge(coat);
      slot.querySelector('.reading').textContent = asset.measure(lift);
    }
    if (look === 'cloth') {
      const hair = context === 'dress';
      cell.wash(scene, camera, hair, true, false, hair, hair);
    } else renderer.render(scene, camera);
  }
}
function center() {
  const [, yaw, pitch, x, y, z, height] = shots[angle];
  const w = cells.find((c) => !c.slot.hidden)?.slot;
  if (!w || !w.clientWidth) return;
  const aspect = w.clientWidth / w.clientHeight;
  const r = (height / 1942) * Math.max(1, 0.95 / aspect);
  const a = (yaw * Math.PI) / 180,
    h = (pitch * Math.PI) / 180;
  orbit.target.set(x / 971, (985 - y) / 971, z / 971);
  camera.position
    .set(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h))
    .multiplyScalar(3)
    .add(orbit.target);
  Object.assign(camera, { zoom: 1, left: -r * aspect, right: r * aspect, top: r, bottom: -r });
  camera.up.set(0, 1, 0);
  camera.lookAt(orbit.target);
  camera.updateProjectionMatrix();
  orbit.update();
  render();
}
let framed = false;
function resize() {
  for (const { slot, renderer } of cells) {
    if (slot.hidden) continue;
    const w = slot.clientWidth,
      h = slot.clientHeight;
    if (w && h)
      renderer.setDrawingBufferSize(
        w,
        h,
        Math.min(2, Math.max(1.3, devicePixelRatio), Math.sqrt(1800000 / (w * h))),
      );
  }
  if (!framed) {
    center();
    framed = true;
    return;
  }
  const slot = cells.find((c) => !c.slot.hidden).slot;
  const half = (camera.top * slot.clientWidth) / slot.clientHeight;
  if (half > 0 && isFinite(half)) {
    camera.left = -half;
    camera.right = half;
    camera.updateProjectionMatrix();
  }
  render();
}
async function refresh() {
  const serial = ++request,
    solo = clothOnly();
  mark('versions', version);
  mark('context', context);
  mark('material', look);
  mark('angles', angle);
  $('legend').hidden = look !== 'heat';
  $('stage').classList.toggle('heat', look === 'heat');
  $('hint').textContent =
    look === 'heat'
      ? '颜色取每个顶点相邻布边的最大伸长率。读数只统计右侧腋下。'
      : 'Z6 与 Z7 共用机位、灯光和右臂动作。100% 对应锁骨 4°、上臂 22°。';
  for (const c of cells) c.slot.hidden = version !== 'both' && version !== c.id;
  const visible = cells.filter((c) => !c.slot.hidden);
  const needs = visible.some((c) => !c.asset || c.asset.solo !== solo);
  if (needs) {
    $('loading').hidden = false;
    $('loading').textContent = solo ? '正在载入外套…' : '正在载入整装…';
    try {
      const assets = await Promise.all(visible.map((c) => load(c.id, solo)));
      if (serial !== request) return;
      visible.forEach((c, i) => (c.asset = assets[i]));
    } catch (e) {
      console.error(e);
      $('loading').textContent = '载入失败，请从 silver 目录启动本地服务。';
      return;
    }
  }
  $('loading').hidden = true;
  resize();
  link();
}

function update(value) {
  lift = value;
  $('amount').value = Math.round(value);
  $('number').value = Math.round(value) + '%';
  mark('steps', Math.round(value));
  render();
}
function pause() {
  running = false;
  $('play').textContent = '播放抬臂';
}
function tick(now) {
  if (!running) return;
  update(50 * (1 - Math.cos(((now - started) * Math.PI) / 2100)));
  requestAnimationFrame(tick);
}
$('play').onclick = () => {
  if (running) {
    pause();
    link();
    return;
  }
  running = true;
  $('play').textContent = '暂停';
  started = performance.now() - (Math.acos(1 - lift / 50) * 2100) / Math.PI;
  requestAnimationFrame(tick);
};
$('amount').oninput = (e) => {
  pause();
  update(+e.target.value);
};
$('amount').onchange = link;
$('reset').onclick = center;
options('angles', Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, v[0]])), move);
options('versions', versionModes, (v) => {
  version = v;
  framed = false;
  refresh();
});
options('context', contexts, (v) => {
  context = v;
  refresh();
});
options('material', looks, (v) => {
  look = v;
  refresh();
});
options('steps', { 0: '垂臂', 25: '25%', 50: '半抬', 75: '75%', 100: '最高' }, (k) => {
  pause();
  update(+k);
  link();
});
orbit.addEventListener('change', render);
new ResizeObserver(resize).observe($('stage'));
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    const a = Object.keys(shots),
      delta = e.key === 'ArrowLeft' ? -1 : 1;
    move(a[(a.indexOf(angle) + delta + a.length) % a.length]);
  }
});
update(lift);
await refresh();
