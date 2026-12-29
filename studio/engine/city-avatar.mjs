import * as T from 'three'

// The GLB is painted for an unlit viewer. Push it toward a crisp, luminous
// Genshin-inspired cel look: almost flat illustration tones with a shallow
// lavender-cool shadow shift, delicate rim highlights, and pixel-consistent
// colored ink contours (including parts missing hulls in the source GLB).
const lighting = /* glsl */ `
  vec3 n = inverseTransformDirection(normal, viewMatrix);
  vec3 viewDir = normalize(cameraPosition - townPosition);
  float facing = max(0., dot(n, viewDir));
  float slope = dot(n, sunDir);
  float fillLum = dot(fill, vec3(.2126, .7152, .0722));
  float nightAmt = 1. - smoothstep(.07, .28, fillLum);
  vec3 sunChroma = sunTint / max(.001, max(sunTint.r, max(sunTint.g, sunTint.b)));
  vec3 fillChroma = fill / max(.001, max(fill.r, max(fill.g, fill.b)));
  vec3 skyTone = mix(vec3(1.), fillChroma, mix(.10, .22, nightAmt));
  vec3 sunTone = mix(vec3(1.), sunChroma, mix(.10, .10, nightAmt));
  // Stay luminous and faithful across daylight and sunset; tint cool only at dusk & night.
  vec3 baseTone = mix(vec3(1.), vec3(.66, .71, .94), nightAmt);
  // Crisp, very shallow 2-tone cel ramp so garments read flat rather than volumetric.
  float cel = smoothstep(-.08, .04, slope);
  vec3 shadeTone = mix(.925, .945, nightAmt) * skyTone;
  vec3 litTone = mix(1.015, 1.00, nightAmt) * sunTone;
  vec3 level = baseTone * mix(shadeTone, litTone, cel);
  float rimMask = smoothstep(.66, .78, 1. - facing) * smoothstep(-.2, .5, slope);
  vec3 glint = sunTone * (.042 * rimMask) * (1. - .55 * nightAmt);
  #ifdef PORTRAIT
    // Radiant, virtually flat face lighting with no heavy cheek or nose shadows.
    float faceCel = smoothstep(-.18, .10, slope);
    vec3 faceShade = mix(vec3(1.), skyTone, .22) * mix(.97, .98, nightAmt);
    vec3 faceLit = mix(vec3(1.), sunTone, .30) * mix(1.01, 1.00, nightAmt);
    level = baseTone * mix(faceShade, faceLit, faceCel);
    glint = vec3(0.);
  #elif defined(LOCKS)
    float hairCel = smoothstep(-.10, .05, slope);
    level = baseTone * mix(mix(.935, .95, nightAmt) * skyTone, mix(1.02, 1.00, nightAmt) * sunTone, hairCel);
    level *= 1. - vec3(.025, .022, .012) * smoothstep(-.12, .39, -n.y);
    float hairRim = smoothstep(.56, .74, 1. - facing) * (.28 + .72 * smoothstep(-.25, .75, slope));
    glint = hairRim * mix(vec3(.095, .090, .112) * sunTone, vec3(.042, .085, .175), nightAmt);
  #elif defined(TRIM)
    float trimRim = smoothstep(.60, .76, 1. - facing);
    float spec = pow(max(0., dot(n, normalize(viewDir + sunDir))), 42.);
    level = baseTone * mix(mix(.95, .96, nightAmt) * skyTone, mix(1.03, 1.01, nightAmt) * sunTone, cel);
    glint = sunTone * (.08 * spec + .048 * trimRim) * (1. - .55 * nightAmt);
  #endif
  if (lamplight > .01) {
    vec3 warmLight = vec3(0.);
    for (int j = 0; j < 10; ++j) {
      vec3 toLight = lamp[j].xyz - townPosition;
      float d2 = dot(toLight, toLight);
      float k = lamp[j].w * max(0., 1. - d2 * .009) / (1.6 + d2);
      vec3 dir = toLight * inversesqrt(max(.001, d2));
      warmLight += warm[j] * k * (.65 + .35 * max(0., dot(n, dir)));
    }
    level += lamplight * min(warmLight, vec3(.8)) * .18;
  }
  vec3 excess = max(vec3(0.), level - .98);
  level -= excess * excess / (.75 + excess);
  outgoingLight = (diffuseColor.rgb * level + glint) * houseLevel;
`

const AUTO_OUTLINES = {
  Bodice: { color: 0x2c2d4a, px: 1.15 },
  Sleeves: { color: 0x22243f, px: 0.95 },
  'Shoulder lace': { color: 0x303556, px: 0.95 },
  Headband: { color: 0x3a4168, px: 0.85 },
}

const smoothCache = new WeakMap()
const signCache = new WeakMap()
const drawBuffer = new T.Vector2()

// Existing | Line hulls are inverted solids whose exported normals point inward
// on every part except Locks | Line. Measure alignment once per geometry.
function outwardNormalSign(geometry) {
  if (signCache.has(geometry)) return signCache.get(geometry)
  const pos = geometry.getAttribute('position')
  const nor = geometry.getAttribute('normal')
  const idx = geometry.getIndex()
  let sign = -1
  if (pos && nor && idx) {
    let vote = 0
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2)
      const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a), uz = pos.getZ(b) - pos.getZ(a)
      const vx = pos.getX(c) - pos.getX(a), vy = pos.getY(c) - pos.getY(a), vz = pos.getZ(c) - pos.getZ(a)
      const fnx = uy * vz - uz * vy, fny = uz * vx - ux * vz, fnz = ux * vy - uy * vx
      vote += (fnx * nor.getX(a) + fny * nor.getY(a) + fnz * nor.getZ(a)) >= 0 ? 1 : -1
    }
    sign = vote >= 0 ? -1 : 1
  }
  signCache.set(geometry, sign)
  return sign
}

// Average vertex normals by quantized position so clip-space expansion stays
// crack-free across UV seams and hard creases.
function ensureSmoothNormals(geometry) {
  if (smoothCache.has(geometry)) return smoothCache.get(geometry)
  const pos = geometry.getAttribute('position')
  const nor = geometry.getAttribute('normal')
  const out = new Float32Array(pos.count * 3)
  const sums = new Map()
  const key = (i) =>
    Math.round(pos.getX(i) * 1e4) + ',' +
    Math.round(pos.getY(i) * 1e4) + ',' +
    Math.round(pos.getZ(i) * 1e4)
  for (let i = 0; i < pos.count; i++) {
    const k = key(i)
    let s = sums.get(k)
    if (!s) sums.set(k, s = [0, 0, 0])
    s[0] += nor.getX(i)
    s[1] += nor.getY(i)
    s[2] += nor.getZ(i)
  }
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(key(i))
    const len = Math.hypot(s[0], s[1], s[2])
    if (len > 1e-6) {
      out[i * 3] = s[0] / len
      out[i * 3 + 1] = s[1] / len
      out[i * 3 + 2] = s[2] / len
    } else {
      out[i * 3] = nor.getX(i)
      out[i * 3 + 1] = nor.getY(i)
      out[i * 3 + 2] = nor.getZ(i)
    }
  }
  geometry.setAttribute('outlineNormal', new T.BufferAttribute(out, 3))
  smoothCache.set(geometry, true)
  return true
}

function opaqueGeometryView(part) {
  const g = part.geometry
  if (!Array.isArray(part.material) || !g.groups.length) return g
  const view = new T.BufferGeometry()
  for (const name of Object.keys(g.attributes)) view.setAttribute(name, g.attributes[name])
  if (g.index) view.setIndex(g.index)
  if (Object.keys(g.morphAttributes || {}).length) {
    view.morphAttributes = g.morphAttributes
    view.morphTargetsRelative = g.morphTargetsRelative
  }
  view.boundingBox = g.boundingBox
  view.boundingSphere = g.boundingSphere
  for (const group of g.groups) {
    const mat = part.material[group.materialIndex]
    if (mat && !mat.transparent) view.addGroup(group.start, group.count, 0)
  }
  return view
}

function attachClipExtrusion(mat, { px, sign = 1, useSmooth = false, zBias = 0.00025 }) {
  const uViewport = { value: new T.Vector2(1280, 720) }
  const uPx = { value: px }
  const uSign = { value: sign }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uViewport = uViewport
    shader.uniforms.uLinePx = uPx
    shader.uniforms.uLineSign = uSign
    shader.vertexShader = (useSmooth ? 'attribute vec3 outlineNormal;\n' : '') +
      'uniform vec2 uViewport;\nuniform float uLinePx, uLineSign;\n' +
      (useSmooth
        ? shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = outlineNormal;')
        : shader.vertexShader
      ).replace('#include <project_vertex>', `#include <project_vertex>
        vec3 clipN = mat3(projectionMatrix) * transformedNormal * uLineSign;
        float clipLen = length(clipN.xy);
        if (clipLen > 1e-4) {
          float viewDist = max(.35, -mvPosition.z);
          float fade = 1. - smoothstep(5.5, 16., viewDist);
          gl_Position.xy += (clipN.xy / clipLen) * (uLinePx * fade * 2. / max(uViewport, vec2(1.))) * gl_Position.w;
          gl_Position.z += ${zBias.toFixed(6)} * gl_Position.w;
        }`)
  }
  mat.customProgramCacheKey = () => `kazemachi/outline/${useSmooth ? 's' : 'n'}/${zBias}`
  return (mesh) => {
    mesh.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(drawBuffer)
      uViewport.value.set(Math.max(1, drawBuffer.x), Math.max(1, drawBuffer.y))
      uPx.value = px * renderer.getPixelRatio()
    }
  }
}

export function lightAvatar(actor, uniforms) {
  const surfaces = new Map()
  const additions = []
  function light(base) {
    if (!base.isMeshBasicMaterial || /\|\s*Line$/i.test(base.name)) return base
    if (surfaces.has(base)) return surfaces.get(base)
    const mat = new T.MeshLambertMaterial()
    T.Material.prototype.copy.call(mat, base)
    mat.color.copy(base.color)
    mat.map = base.map
    mat.alphaMap = base.alphaMap
    const kind = /Porcelain/.test(base.name) ? 'PORTRAIT' : /accents|Headband/.test(base.name) ? 'TRIM'
      : /Hair|Locks/.test(base.name) ? 'LOCKS' : 'FABRIC'
    mat.defines = { [kind]: 1 }
    mat.onBeforeCompile = (shader, renderer) => {
      // Preserve the face rig's gaze and emotional iris overlay. The painted
      // hair's fixed-direction rim is softly aligned with the town sun instead.
      if (kind === 'PORTRAIT') base.onBeforeCompile(shader, renderer)
      for (const key of ['sunDir','sunTint','fill','lamp','warm','lamplight','houseLevel'])
        shader.uniforms[key] = uniforms[key]
      shader.vertexShader = 'varying vec3 townPosition;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\n townPosition = (modelMatrix * vec4(transformed,1.)).xyz;')
      shader.fragmentShader = `
        varying vec3 townPosition;
        uniform vec3 sunDir, sunTint, fill, warm[10];
        uniform vec4 lamp[10];
        uniform float lamplight, houseLevel;
      ` + shader.fragmentShader.replace('#include <opaque_fragment>', lighting + '\n#include <opaque_fragment>')
    }
    mat.customProgramCacheKey = () => 'kazemachi/' + kind
    surfaces.set(base, mat)
    return mat
  }
  actor.traverse(part => {
    if (!part.isMesh) return
    if (/\|\s*Line$/i.test(part.name)) {
      const mat = Array.isArray(part.material) ? part.material[0] : part.material
      if (mat?.isMeshBasicMaterial && part.geometry?.getAttribute('normal') && !/^Head\s*\|/i.test(part.name)) {
        // Keep jaw/lip ink at its exact authored placement; give silhouette hulls
        // a crisp pixel-consistent width across close-ups and mid-range shots.
        const lineMat = mat.clone()
        const bind = attachClipExtrusion(lineMat, {
          px: 1.05,
          sign: outwardNormalSign(part.geometry),
          useSmooth: false,
          zBias: 0.00035,
        })
        part.material = lineMat
        bind(part)
      }
      part.castShadow = false
      part.receiveShadow = false
      return
    }
    part.material = Array.isArray(part.material) ? part.material.map(light) : light(part.material)
    // Keep a grounding shadow on the street without chunky self-shadow maps on the character.
    part.castShadow = true
    part.receiveShadow = false
    const spec = AUTO_OUTLINES[part.name]
    if (spec && part.isSkinnedMesh && part.geometry?.getAttribute('normal') && part.parent) {
      additions.push({ part, spec })
    }
  })
  // Add smoothed inverted-hull ink lines for clothing/headband parts lacking | Line meshes.
  for (const { part, spec } of additions) {
    ensureSmoothNormals(part.geometry)
    const hullMat = new T.MeshBasicMaterial({
      color: spec.color,
      side: T.BackSide,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    })
    const bind = attachClipExtrusion(hullMat, { px: spec.px, sign: 1, useSmooth: true, zBias: 0.00055 })
    const hull = new T.SkinnedMesh(opaqueGeometryView(part), hullMat)
    hull.name = part.name + ' | AutoLine'
    hull.castShadow = false
    hull.receiveShadow = false
    hull.frustumCulled = part.frustumCulled
    hull.renderOrder = part.renderOrder
    hull.position.copy(part.position)
    hull.quaternion.copy(part.quaternion)
    hull.scale.copy(part.scale)
    hull.bind(part.skeleton, part.bindMatrix)
    if (part.morphTargetInfluences) {
      hull.morphTargetDictionary = part.morphTargetDictionary
      hull.morphTargetInfluences = part.morphTargetInfluences
    }
    bind(hull)
    part.parent.add(hull)
  }
}
