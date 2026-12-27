// Distant street lighting for the overhead viewer and long views from the cape.
// A single metre-grid texture stores irradiance and emitter height. The nearest
// luminaires are still shaded individually on the actual building surfaces.
import * as T from 'three'

export function lanternField(world) {
  const width = 2048, height = 2048
  const bytes = new Uint8Array(width * height * 4)
  const lamp = new T.Color()
  for (const [x,y,z,hex,power] of world.lights) {
    const u = 1170 + 1.5*x, v = 1080 + 1.5*y
    lamp.set('#' + hex)
    const energy = .058*power
    for (let j = Math.max(0, Math.floor(v-16)); j < Math.min(height,v+16); ++j) {
      for (let i = Math.max(0, Math.floor(u-16)); i < Math.min(width,u+16); ++i) {
        const d = ((u-i-.5)**2 + (v-j-.5)**2) / 2.25
        if (d > 110) continue
        const a = 255*energy*(1-d/110)/((10.5 + d) * Math.sqrt(1 + d*.1))
        const k = (j*width+i)*4
        if (a > bytes[k]*.56) bytes[k+3] = Math.max(0,Math.min(255,Math.round(z*2)))
        bytes[k] = Math.min(255,bytes[k]+Math.round(a*lamp.r))
        bytes[k+1] = Math.min(255,bytes[k+1]+Math.round(a*lamp.g))
        bytes[k+2] = Math.min(255,bytes[k+2]+Math.round(a*lamp.b))
      }
    }
  }
  const texture = new T.DataTexture(bytes, width, height)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function lightPoints(scene, world, uniforms) {
  const g = new T.BufferGeometry()
  const points = [], colors = []
  for (const [x,y,z,hex,power] of world.lights) {
    points.push(x,z,-y)
    const tint = new T.Color('#' + hex)
    colors.push(tint.r,tint.g,tint.b,Math.sqrt(power/88))
  }
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('tint',new T.Float32BufferAttribute(colors,4))
  const mat = new T.ShaderMaterial({
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `
      uniform float evening;
      attribute vec4 tint;
      varying vec4 light;
      void main() {
        vec4 at = modelViewMatrix*vec4(position,1.);
        float d = max(1., length(at.xyz));
        // Bias a few centimetres to the viewer, just past the glass cover.
        at.xyz *= 1. - min(.19/d, .012);
        gl_Position = projectionMatrix * at;
        gl_PointSize = clamp(.93*projectionMatrix[1][1]*310./d, 3.34, 20.);
        float strength = smoothstep(.48, .93, evening)*smoothstep(6., 26., d);
        light = vec4(sqrt(tint.rgb), strength*min(1.2, tint.a)*mix(.58,.89,smoothstep(350.,1150.,d)));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 light;
      void main(){
        vec2 delta = gl_PointCoord-.5;
        float r2 = dot(delta,delta);
        float amount = .95*exp(-77.*r2) + .38*exp(-21.*r2);
        gl_FragColor=vec4(light.rgb, light.a*amount);
      }
    `,
  })
  const dots = new T.Points(g,mat)
  dots.name = '町灯'
  dots.visible = false
  dots.renderOrder = 65
  scene.add(dots)
  return dots
}
