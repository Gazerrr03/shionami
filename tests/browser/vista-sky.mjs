// Run in Chromium and directly on a headset in a separate, small GL context.
// An XR readback can force a tile resolve, so also inject a frozen depth image.
import * as T from 'three'
import { cityArt } from '../../studio/engine/city-art.mjs'
import { backdrop, target } from '../../src/town/vista/target.mjs'

export function testVistaSky() {
  const w = 256, h = 128, canvas = new OffscreenCanvas(w,h)
  const renderer = new T.WebGLRenderer({canvas, antialias:false})
  const gl = renderer.getContext()
  const life = new AbortController(), scene = new T.Scene()
  const views = [-1,1].map(sign => {
    const camera = new T.PerspectiveCamera(86,w/h,.05,6000)
    camera.position.set(sign*.032,42,10)
    camera.projectionMatrix.elements[8] = sign*.18
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    return {camera,near:camera.near,far:camera.far}
  })
  const tint = rgb => {
    const tex = new T.DataTexture(Uint8Array.of(...rgb,255),1,1)
    tex.needsUpdate = true
    return tex
  }
  const art = cityArt({scene,renderer,camera:views[0].camera,vista:true},
    {lights:[],interiors:[]}, {sora:tint([22,110,232]),yoizora:tint([16,36,87])},
    life.signal,{address:()=>null},{actors:new Map()})
  const present = backdrop(scene,views,life.signal,art.material.uniforms)
  const mv = gl.getExtension('OVR_multiview2')
  // In multiview draw a different colour into each eye in one call.
  const draw = gl.createProgram()
  if (mv) {
    for (const [stage,text] of [
      [gl.VERTEX_SHADER,`#version 300 es
        #extension GL_OVR_multiview2 : require
        layout(num_views=2) in;
        flat out highp float red;
        void main(){
          red=gl_ViewID_OVR==0u?.9:.5;
          gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
        }`],
      [gl.FRAGMENT_SHADER,`#version 300 es
        flat in highp float red; out highp vec4 col;
        void main(){col=vec4(red,.11,.05,1.);}`],
    ]) {
      const shader = gl.createShader(stage)
      gl.shaderSource(shader,text)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(draw,shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(draw)
    if (!gl.getProgramParameter(draw,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(draw))
  }
  const results = []
  for (const extension of mv ? [null,mv] : [null]) {
    renderer.resetState()
    const out = target(gl,w,h,2,extension)
    present(out)
    let tested = 0, lostSky = 0, leakedSky = 0, wrongEye = 0
    const pixels = new Uint8Array(w*h*4)
    for (const stale of [false,true]) {
      for (let frame = 0; frame < 6; frame++) {
        renderer.resetState()
        out.clear()
        const wall = [0,96,184,32,160,64][frame]
        // The occluder moves, the old silhouette stays at the left edge.
        gl.enable(gl.SCISSOR_TEST)
        for (let i = 0; i < (out.pair ? 1 : 2); i++) {
          out.bind(i)
          gl.scissor(wall,0,64,h)
          if (out.pair) {
            gl.useProgram(draw)
            gl.viewport(0,0,w,h)
            gl.disable(gl.DEPTH_TEST)
            gl.drawArrays(gl.TRIANGLES,0,3)
          } else {
            gl.clearColor(i ? .5 : .9,.11,.05,1)
            gl.clear(gl.COLOR_BUFFER_BIT)
          }
          gl.scissor(stale ? 0 : wall,0,64,h)
          gl.clearDepth(.25)
          gl.clear(gl.DEPTH_BUFFER_BIT)
        }
        gl.disable(gl.SCISSOR_TEST)
        gl.clearDepth(1)
        renderer.resetState()
        art.update(frame*.25,true,views[0].camera.position,false,false)
        for (let i=0; i<2; i++) {
          const { camera } = views[i]
          camera.rotation.set([.05,.6,1.32,1.56,.27,-.15][frame],frame*.76,0,'YXZ')
          renderer.render(scene,camera)
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
          for (let y=2;y<h;y+=4) for (let x=2;x<w;x+=4) {
            tested++
            const j = 4*(y*w+x)
            const r = pixels[j], g = pixels[j+1], b = pixels[j+2]
            if (x>=wall && x<wall+64) {
              if (b>36 || g>65 || r<90) leakedSky++
              else if ((r>180)!==(i===0)) wrongEye++
            } else if (b<75) lostSky++
          }
        }
      }
      results.push({pair:out.pair,stale,tested,lostSky,leakedSky,wrongEye,error:gl.getError()})
      tested = lostSky = leakedSky = wrongEye = 0
    }
    out.dispose()
  }
  gl.deleteProgram(draw)
  life.abort()
  renderer.dispose()
  renderer.forceContextLoss()
  return results
}
