import { BufferAttribute, MeshBasicMaterial, Vector3, type SkinnedMesh } from 'three'

// Head V3 has no face UVs. Only the iris and its glints move with LookSide.
// Encode coordinates on that surface in its rest pose, before gaze, eyelid
// morphs and skinning. The eyelids occlude the actual mesh in both XR views.
export function bindIris(face: SkinnedMesh) {
  const mesh = face.geometry
  const slot = face.morphTargetDictionary?.LookSide
  const gaze = slot === undefined ? undefined : mesh.morphAttributes.position?.[slot]
  const value = new Vector3()
  if (!gaze || !(face.material instanceof MeshBasicMaterial)) return value
  const pos = mesh.getAttribute('position')
  const detail = new Float32Array(pos.count * 3)
  let minX = Infinity, maxX = 0, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(gaze.getX(i)) < .0001) continue
    const x = Math.abs(pos.getX(i)), y = pos.getY(i)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  if (!(minX < maxX && minY < maxY)) return value
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i)
    const iris = Math.abs(gaze.getX(i)) > .0001
    detail[3*i] = iris ? (2*x-maxX-minX)/(maxX-minX) : (x-.043)/.034
    detail[3*i+1] = iris ? (2*y-maxY-minY)/(maxY-minY) : (y-1.453)/.013
    detail[3*i+2] = iris ? 1 : pos.getZ(i) > .055 ? 0 : -1
  }
  mesh.setAttribute('deepseekDetail', new BufferAttribute(detail, 3))
  face.material.onBeforeCompile = shader => {
    shader.uniforms.deepseekEmotion = { value }
    shader.vertexShader = 'attribute vec3 deepseekDetail; varying vec3 vDetail;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vDetail = deepseekDetail;')
    shader.fragmentShader = 'uniform vec3 deepseekEmotion; varying vec3 vDetail;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      vec2 uv = vDetail.xy;
      float presence = deepseekEmotion.x + deepseekEmotion.y;
      if (vDetail.z > .99 && presence > .001) {
        bool heart = deepseekEmotion.x > 0.;
        vec2 h = (uv - vec2(0.,.07)) / vec2(.62,.53);
        h.y += .30 - .56*sqrt(abs(h.x));
        float lobes = dot(h,h) - 1.;
        float a = abs(mod(atan(uv.x,uv.y + .00001) + .628319,1.256637) - .628319);
        float ray = length(uv) * (.89*sin(a) + .46*cos(a)) - .365;
        float d = heart ? lobes*.27 : ray;
        float aa = clamp(.55*fwidth(d),.009,.07);
        float shape = 1.-smoothstep(-aa,aa,d);
        float rim = 1.-smoothstep(.018-aa,.05+aa,d);
        float gleam = smoothstep(.67,.98,diffuseColor.g) * smoothstep(-.37,.1,uv.y);
        vec3 pigment = heart ? vec3(.55,.035,.19) : vec3(.10,.25,.55);
        vec3 jewel = mix(diffuseColor.rgb, pigment*(.47 + uv.y*-.27), heart ? .78 : .48);
        vec3 edge = heart ? vec3(1.,.085,.30) : vec3(1.,.42,.04);
        vec3 core = mix(edge, heart ? vec3(1.,.77,.83) : vec3(1.,1.,.78), .60+.30*uv.y);
        jewel = mix(jewel,edge,rim);
        jewel = mix(jewel,core,shape);
        jewel += .17 * edge * exp(-7.*abs(d));
        diffuseColor.rgb = mix(diffuseColor.rgb, jewel, presence * (1.-gleam));
      } else if (vDetail.z > -.01 && vDetail.z < .01 && deepseekEmotion.z > .001) {
        float flush = 1.-smoothstep(.04,1.,dot(uv,uv));
        flush *= smoothstep(.5,.8,diffuseColor.r);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(1.,.115,.16),deepseekEmotion.z*flush*.54);
      }`)
  }
  return value
}
