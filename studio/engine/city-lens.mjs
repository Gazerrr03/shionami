// Near-field shade and the small, soft reflections around sunlit white edges.
// Sample the *resolved* perspective depth after drawing the town once. This
// also grounds a bicycle, a cat or a passing foot that cannot be in a lightmap.
import * as T from 'three'

const screen = /* glsl */ `
  varying vec2 uvScreen;
  void main() {
    gl_Position = vec4(position.xy, 0., 1.);
    uvScreen = position.xy * .5 + .5;
  }
`

const common = /* glsl */ `
  uniform sampler2D colour, surface;
  uniform vec2 px, lens, clips;
  varying vec2 uvScreen;
  float depthAt(vec2 p) {
    // Preserve precision in the first 30m even with a 6km horizon.
    float d = texture2D(surface, p).r;
    return clips.x / max(1.-d*clips.y, 1.e-6);
  }
`

const occlusion = /* glsl */ `
  vec3 pointAt(vec2 p) {
    return vec3((p*2.-1.)*lens, -1.) * depthAt(p);
  }
  float contact() {
    vec2 uv = (floor(uvScreen/px)+.5)*px;
    vec3 p = pointAt(uv);
    float z = -p.z;
    if (z > 95.) return 0.;
    vec2 dx = vec2(px.x,0.);
    vec2 dy = vec2(0.,px.y);
    vec3 a = pointAt(uv+dx)-p;
    vec3 b = p-pointAt(uv-dx);
    vec3 c = pointAt(uv+dy)-p;
    vec3 d = p-pointAt(uv-dy);
    vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir = vec2(cos(noise*6.2832),sin(noise*6.2832));
    float radius = min(2.28, min(z*.26,.641+.048*z));
    float extent = min(.109/px.y,radius / (z*2.*lens.y*px.y));
    float occ = 0.;
    for(int i=0;i<18;i++) {
      float r = (float(i)+noise+.53)/18.;
      vec3 u = pointAt(uv + round(dir*(1.4+extent*r*r))*px) - p;
      float r2 = dot(u,u);
      float facing = max(0., (dot(u,n)-max(.00041,z*.000153))*inversesqrt(max(r2,.0000001))-.045);
      float falloff = max(0., 1.-r2/(radius*radius));
      occ += facing*falloff;
      dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    return min(.77, occ*.241) * (1.-smoothstep(51.,95.,z));
  }
  void main() {
    vec3 c = texture2D(colour,uvScreen).rgb;
    float light = dot(c,vec3(.32,.563,.117));
    vec3 bright = min(c,vec3(3.7))*smoothstep(.412,1.072,light);
    gl_FragColor = vec4(bright,contact());
  }
`

const glow = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 stepSize;
  varying vec2 uvScreen;
  void main() {
    vec3 c = vec3(0.);
    for(int j=-2;j<=2;j++) {
      for (int i=-2;i<=2;i++) {
        vec2 a = vec2(i,j);
        c += texture2D(source,uvScreen+stepSize*a).rgb * exp(-.297*dot(a,a));
      }
    }
    gl_FragColor = vec4(c*.104344,1.);
  }
`

const develop = /* glsl */ `
  uniform sampler2D shade, halo, air;
  uniform float dark;
  vec2 tap(vec2 d,float base) {
    vec2 uv = uvScreen + px*d;
    float z = depthAt(uv);
    float delta = 37.*(z-base)/max(.67,base);
    float w = 1./(1.+delta*delta);
    return vec2(texture2D(shade,uv).a*w,w);
  }
  void main() {
    vec3 c = texture2D(colour,uvScreen).rgb;
    float z = depthAt(uvScreen);
    float contact = 0.;
    if (z < 95.) {
      vec2 s = tap(vec2(0.),z)*1.47;
      s += tap(vec2(2.13,.37),z) + tap(vec2(.37,-2.13),z);
      s += tap(vec2(-2.13,-.37),z) + tap(vec2(-.37,2.13),z);
      s += (tap(vec2(1.78,2.39),z) + tap(vec2(2.39,-1.78),z)
         + tap(vec2(-1.78,-2.39),z) + tap(vec2(-2.39,1.78),z))*.69;
      contact = s.x / s.y;
    }
    vec3 close = texture2D(halo,uvScreen).rgb;
    vec3 wide = texture2D(air,uvScreen).rgb;
    c *= 1. - vec3(1.04,.985,.815) * contact;
    c = max(vec3(0.),c + .111*(c-.036)*smoothstep(.026,.22,c)*vec3(1.,.877,.567));
    c *= 1.047;
    c += (close*.103 + wide*.039) * mix(vec3(1.,.969,.932),vec3(1.29,1.19,1.314),dark);
    c += vec3(.0011,.0022,.0043) * (1. - .72*dark);
    // A gentle shoulder protects the white of the clouds and paper lamps.
    vec3 excess = max(vec3(0.), c-.687);
    c = min(c,vec3(.687)) + .313*excess/(.313+excess);
    gl_FragColor = vec4(c,1.);
    #include <colorspace_fragment>
  }
`

export function lensPass(st, signal, uniforms, playing) {
  const { camera, renderer, scene } = st
  const gl = renderer.getContext()
  if (new URLSearchParams(location.search).get('lens') === 'off' ||
      !renderer.extensions.has('EXT_color_buffer_float') ||
      !gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)?.includes(4)) return
  const grade = new T.WebGLRenderTarget(1,1,{ type:T.HalfFloatType, samples:4,
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType) })
  const [shade,halo,air] = Array.from({length:3}, () => new T.WebGLRenderTarget(1,1,{
    depthBuffer:false, type:T.HalfFloatType }))
  const camera2D = new T.Camera()
  const triangle = new T.BufferGeometry().setAttribute('position',
    new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3))
  const frame = new T.Mesh(triangle,null)
  frame.frustumCulled = false
  const make = value => ({ value })
  const props = { colour:make(grade.texture), surface:make(grade.depthTexture),
    shade:make(shade.texture), halo:make(halo.texture), air:make(air.texture),
    px:make(new T.Vector2()), lens:make(new T.Vector2()), clips:make(new T.Vector2()),
    dark:uniforms.evening, source:make(shade.texture), stepSize:make(new T.Vector2()) }
  const pass = fragmentShader => new T.ShaderMaterial({
    uniforms:props, vertexShader:screen, fragmentShader, depthWrite:false, depthTest:false })
  const sample = pass(common + occlusion), blur = pass(glow), finish = pass(common + develop)
  const pixels = new T.Vector2()
  const targets = [grade,shade,halo,air]
  const sizes = [1,2,8,24]
  signal.addEventListener('abort', () => {
    for (const object of [...targets,triangle,sample,blur,finish]) object.dispose()
  }, { once:true })
  function draw(target, mat) {
    frame.material = mat
    renderer.setRenderTarget(target)
    renderer.render(frame,camera2D)
  }
  st.setDraw(() => {
    renderer.getDrawingBufferSize(pixels)
    const { x:w, y:h } = pixels
    if (!w || !h || w*h>4608000 || playing()) {
      renderer.render(scene,camera)
      return
    }
    if (grade.width!==w || grade.height!==h) {
      for (const [i,k] of sizes.entries())
        targets[i].setSize(Math.ceil(w/k),Math.ceil(h/k))
      props.px.value.set(1/w,1/h)
    }
    const m = camera.projectionMatrix.elements
    props.lens.value.set(1/m[0],1/m[5])
    props.clips.value.set(camera.near,1-camera.near/camera.far)
    renderer.setRenderTarget(grade)
    renderer.render(scene,camera)
    // Preserve the town's real draw statistics for the viewport inspector.
    const reset = renderer.info.autoReset
    renderer.info.autoReset = false
    const clear = renderer.autoClear
    renderer.autoClear = false
    try {
      draw(shade,sample)
      props.source.value = shade.texture
      props.stepSize.value.set(3.95/w,3.95/h)
      draw(halo,blur)
      props.source.value = halo.texture
      props.stepSize.value.set(14.94/w,14.94/h)
      draw(air,blur)
      draw(null,finish)
    } finally {
      renderer.setRenderTarget(null)
      renderer.autoClear = clear
      renderer.info.autoReset = reset
    }
  })
}
