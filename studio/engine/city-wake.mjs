// A ferry sheds a wave at its old positions. Keeping samples on the sailing
// clock lets the foam bend through the channel and decay at either berth,
// even when the visitor skips the voyage, accelerates or swaps decks.
import * as T from 'three'
import { sample } from './city-motion.mjs'

const vertexShader = /* glsl */ `
  #include <common>
  #include <clipping_planes_pars_vertex>
  attribute vec4 trail;
  varying vec4 flow;
  varying vec2 sea;
  void main() {
    vec4 mvPosition = modelViewMatrix*vec4(position,1.);
    gl_Position = projectionMatrix*mvPosition;
    flow = trail;
    sea = position.xz;
    #include <clipping_planes_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <clipping_planes_pars_fragment>
  uniform sampler2D swell;
  uniform float tide, evening;
  varying vec4 flow;
  varying vec2 sea;
  void main() {
    #include <clipping_planes_fragment>
    float x = flow.x, r = flow.y;
    float u = abs(x), t = flow.z, speed = flow.w;
    float power = smoothstep(1.15,5.97,speed);
    float shear = texture2D(swell, sea*.033 + vec2(.021*tide,0.)).r;
    float boil = texture2D(swell, sea.yx*.079 - vec2(0.,.043*tide)).r;
    float spray = texture2D(swell, sea*.205 + vec2(-.047,.033)*tide).r;
    float lace = .51*boil + .28*spray + .21*shear;
    float ripple = r + 1.16*shear - .26*tide;
    float edge = u - 3.51 - r*.216 - .61*sin(.443*ripple) - 2.17*(shear-.48);
    float A = 1. - smoothstep(.026,.89,abs(edge+.55*(boil-.67)));
    float B = 1. - smoothstep(.034,.671,abs(edge-1.78-1.24*(boil-.44)));
    float fold = .5+.5*sin(ripple*2.13 + boil*5.74 - 2.17*u);
    float current = smoothstep(.27,.816,lace+.184*fold);
    float roll = clamp(A + .49*B,0.,1.)*(.15+.87*current);
    float reach = 3.54 + r*.104;
    float inboard = (1.-smoothstep(.063, reach, abs(u-1.49-.46*shear)));
    float prop = inboard * (.176+current*.91) * (1.-.38*t);
    float opacity = clamp(.91*roll + .86*prop,0.,.93)*smoothstep(.12,3.9,r);
    opacity *= power*(1.-smoothstep(.22,1.,t));
    vec3 tint = mix(vec3(.084,.44,.635),vec3(1.,1.31,1.34),.68*current+.32*roll);
    tint *= mix(vec3(1.),vec3(.127,.122,.17),evening);
    gl_FragColor = vec4(tint,opacity);
    #include <colorspace_fragment>
  }
`

export function sternWake(boat, world, group, art, signal) {
  if (!boat) return
  const path = world.routes[world.actors.find(r => r.id === boat.line.driver).path]
  const count = 72, rings = (count+1)*2, length = 10.63
  const geometry = new T.BufferGeometry(), ix = []
  const position = new T.BufferAttribute(new Float32Array(rings*3),3).setUsage(T.DynamicDrawUsage)
  const trail = new T.BufferAttribute(new Float32Array(rings*4),4).setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < 2*count; i+=2) ix.push(i,i+1,i+3,i,i+3,i+2)
  geometry.setAttribute('position',position)
  geometry.setAttribute('trail',trail)
  geometry.setIndex(ix)
  const water = art.material.uniforms
  const material = new T.ShaderMaterial({ vertexShader, fragmentShader, depthWrite: false,
    uniforms: { swell: water.swell, tide: water.tide, evening: water.evening },
    transparent: true, side: T.DoubleSide, clipping: true })
  material.forceSinglePass = true
  const foam = new T.Mesh(geometry,material)
  foam.frustumCulled = false
  foam.name = '風待丸 ・ 航跡'
  group.add(foam)
  signal.addEventListener('abort',() => {
    foam.removeFromParent()
    geometry.dispose()
    material.dispose()
  },{once:true})
  const now = [], point = []
  return function update(camera) {
    const time = boat.time
    const [x,y] = sample(path,time,now)
    const p = camera.position
    foam.visible = Math.hypot(x-p.x,y+p.z,p.y) < 715 && group.visible
    if (!foam.visible) return
    let lively = false
    for (let i = 0; i <= count; ++i) {
      const t = i/count
      const [px,py,,a,travel,speed] = sample(path,Math.max(0,time-length*t),point)
      const age = now[4]-travel
      const width = 8.717 + .241*age
      if (speed>1.15) lively = true
      const c = Math.cos(a), s = Math.sin(a)
      for (let j = 0; j < 2; j++) {
        const v = j ? width : -width
        position.setXYZ(i*2+j,px-15.12*c-v*s,.054,-py+15.12*s-v*c)
        trail.setXYZW(i*2+j,v,age,t,speed)
      }
    }
    foam.visible = lively
    position.needsUpdate = trail.needsUpdate = true
  }
}
