import * as T from 'three'

// The GLB is painted for an unlit viewer. Keep the ink hull, decals, alpha
// masks and expression rig. Use Lambert's skinned normals and shadow plumbing,
// then grade the diffuse texture with the town's linear-light palette.
const lighting = /* glsl */ `
  vec3 n = inverseTransformDirection(normal, viewMatrix);
  vec3 viewDir = normalize(cameraPosition - townPosition);
  float facing = max(0., dot(n, viewDir));
  float slope = dot(n, sunDir);
  float sun = getShadowMask();
  float band = .27 * smoothstep(-.34, -.08, slope) + .73 * smoothstep(.08, .23, slope);
  float rim = pow(1. - facing, 3.);
  vec3 bounce = mix(vec3(.19,.17,.16), vec3(.044,.045,.067), evening);
  vec3 ambient = bounce + fill * (.79 + .23*n.y);
  vec3 glint = vec3(0.);
  #ifdef PORTRAIT
    // Small nose and mouth triangles shouldn't cut hard bands across the face.
    band = .25 + .72 * smoothstep(-.62, .69, slope);
    ambient += mix(vec3(.091,.068,.064), vec3(.121,.092,.09), evening);
  #elif defined(LOCKS)
    float sheen = pow(max(0.,dot(n,normalize(viewDir + sunDir))), 18.);
    glint = sunTint * sun * (.12 * sheen + .19 * rim * smoothstep(-.5,.35,slope));
  #elif defined(TRIM)
    glint = sunTint * sun * (.52 * pow(max(0.,dot(n,normalize(viewDir + sunDir))), 42.) + .09 * rim);
  #endif
  vec3 warmLight = vec3(0.);
  if (lamplight > .01) {
    for (int j = 0; j < 10; ++j) {
      vec3 toLight = lamp[j].xyz - townPosition;
      float d2 = dot(toLight, toLight);
      float k = lamp[j].w * max(0., 1. - d2 * .009) / (1.6 + d2);
      vec3 dir = toLight * inversesqrt(max(.001,d2));
      warmLight += warm[j] * k * (.23 + .77 * max(0., dot(n,dir)));
    }
  }
  vec3 level = ambient + .71 * sunTint * sun * band + lamplight * min(warmLight,vec3(1.35)) * .77;
  // Roll off the palest parts of the apron and face in direct sunlight.
  vec3 excess = max(vec3(0.),level - .83);
  level -= excess * excess / (.45 + excess);
  outgoingLight = (diffuseColor.rgb * level + glint) * houseLevel;
`

export function lightAvatar(actor, uniforms) {
  const surfaces = new Map()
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
      // hair's old fixed-direction rim is replaced by the sun-dependent one.
      if (kind === 'PORTRAIT') base.onBeforeCompile(shader, renderer)
      for (const key of ['sunDir','sunTint','fill','evening','lamp','warm','lamplight','houseLevel'])
        shader.uniforms[key] = uniforms[key]
      shader.vertexShader = 'varying vec3 townPosition;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\n townPosition = (modelMatrix * vec4(transformed,1.)).xyz;')
      shader.fragmentShader = `
        varying vec3 townPosition;
        uniform vec3 sunDir, sunTint, fill, warm[10];
        uniform vec4 lamp[10];
        uniform float evening, lamplight, houseLevel;
      ` + shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
        .replace('#include <opaque_fragment>', lighting + '\n#include <opaque_fragment>')
    }
    mat.customProgramCacheKey = () => 'kazemachi/' + kind
    surfaces.set(base, mat)
    return mat
  }
  actor.traverse(part => {
    if (!part.isMesh) return
    part.material = Array.isArray(part.material) ? part.material.map(light) : light(part.material)
    part.castShadow = part.receiveShadow = !/Line$/.test(part.name)
  })
}
