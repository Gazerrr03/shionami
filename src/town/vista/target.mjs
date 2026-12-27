import * as T from 'three'
import { skyColor, skyRay } from '../../../studio/engine/city-art.mjs'
import { resources } from './stream.mjs'

// WebXR owns the final layer. Never keep a compositor texture between frames.
// Both paths write to our own array. A desktop WebXR implementation or an older
// headset can submit two independent eyes without OVR_multiview2.
export function target(gl, width, height, count, mv) {
  const { create, dispose } = resources(gl)
  try {
    const textures = []
    gl.activeTexture(gl.TEXTURE8)
    for (const format of [gl.RGBA8, gl.DEPTH_COMPONENT24]) {
      const texture = create('Texture')
      textures.push(texture)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, width, height, count)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null)
    const fb = []
    for (let i = 0; i < (mv ? 1 : count); i++) {
      const f = create('Framebuffer')
      fb.push(f)
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      for (const [k, attachment] of [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT].entries()) {
        if (mv) {
          // Sample both attachments directly. A separate multisample depth
          // resolve must never decide which parts of a moving view are sky.
          mv.framebufferTextureMultiviewOVR(gl.DRAW_FRAMEBUFFER, attachment, textures[k], 0, 0, 2)
        } else gl.framebufferTextureLayer(gl.FRAMEBUFFER, attachment, textures[k], 0, i)
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('无法创建風待町双眼缓冲')
    }
    let active = -1
    return {
      width,
      height,
      count,
      pair: !!mv,
      textures,
      dispose,
      clear() {
        gl.depthMask(true)
        gl.clearDepth(1)
        // Zero alpha is reserved for sky, including behind cut-out foliage.
        gl.colorMask(true, true, true, true)
        gl.clearColor(0, 0, 0, 0)
        for (const f of fb) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, f)
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        }
        active = fb.length - 1
      },
      bind(i) {
        if (i !== active) gl.bindFramebuffer(gl.FRAMEBUFFER, fb[(active = i)])
      },
    }
  } catch (error) {
    dispose()
    if (mv) return target(gl, width, height, count, null)
    throw error
  }
}

// Resolve the two precision bands into the camera's actual depth convention.
// A wall must occlude the character, a sleeve can occlude a counter, and the
// sky boundary travels in the same texel as the street colour, never in Z.
export function backdrop(scene, views, signal, sky) {
  const uniform = value => ({ value })
  const u = {
    sora: sky.sora, yoizora: sky.yoizora, cloudMap: sky.cloudMap, seaWind: sky.seaWind,
    sunDir: sky.sunDir, evening: sky.evening, exposureSky: sky.exposureSky,
    source: uniform(new T.ExternalTexture()),
    surface: uniform(new T.ExternalTexture()),
    layer: uniform(0),
    crop: uniform(new T.Matrix4()),
    clip: uniform(new T.Vector2()),
    depth: uniform(new T.Vector2()),
    filtered: uniform(false),
  }
  const material = new T.ShaderMaterial({
    uniforms: u,
    depthFunc: T.AlwaysDepth,
    depthWrite: true,
    toneMapped: false,
    vertexShader: `${skyRay}
      varying vec3 eye;
      uniform mat4 crop;
      varying vec3 projected;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        eye=worldRay(position.xy);
        projected=(crop*vec4(position.xy,.5,1.)).xyw;
      }`,
    fragmentShader: `${skyColor}
      varying vec3 eye;
      uniform highp sampler2DArray source,surface;
      uniform int layer;
      uniform vec2 clip,depth;
      uniform bool filtered;
      varying vec3 projected;
      mediump float brightness(mediump vec3 v){return dot(v,vec3(.25,.625,.125));}
      vec3 resolve(ivec3 p,ivec2 hi,mediump vec4 c){
        if(!filtered||c.a>.98)return c.rgb;
        mediump vec3 a=texelFetch(source,ivec3(max(0,p.x-1),p.y,p.z),0).rgb;
        mediump vec3 b=texelFetch(source,ivec3(min(hi.x,p.x+1),p.y,p.z),0).rgb;
        mediump vec3 d=texelFetch(source,ivec3(p.x,max(0,p.y-1),p.z),0).rgb;
        mediump vec3 e=texelFetch(source,ivec3(p.x,min(hi.y,p.y+1),p.z),0).rgb;
        mediump vec4 q=vec4(brightness(a),brightness(b),brightness(d),brightness(e))-brightness(c.rgb);
        mediump vec2 peak=max(vec2(0.),abs(q.xz+q.yw)-abs(q.xz-q.yw));
        mediump vec2 w=smoothstep(vec2(.014),vec2(.158),peak);
        mediump vec3 correction=w.x*(a+b-2.*c.rgb)+w.y*(d+e-2.*c.rgb);
        return c.rgb+.148*(1.-c.a)*correction/max(1.,w.x+w.y);
      }
      void main(){
        vec2 xy=.5+.5*projected.xy/projected.z;
        ivec2 size=textureSize(source,0).xy;
        ivec3 p=ivec3(clamp(ivec2(xy*vec2(size)),ivec2(0),size-1),layer);
        mediump vec4 c=texelFetch(source,p,0);
        if(c.a==0.){
          gl_FragDepth=1.;
          gl_FragColor=vec4(paintSky(eye),1.);
        }else{
          float z=texelFetch(surface,p,0).r;
          float invZ=z<.34?mix(1./clip.x,1./8.,z/.34):mix(1./7.999,1./clip.y,(z-.34)/.66);
          gl_FragDepth=depth.x-depth.y*invZ;
          gl_FragColor=sRGBTransferEOTF(vec4(resolve(p,size-1,c),1.));
        }
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  mesh.name = 'KazemachiVista'
  mesh.frustumCulled = false
  mesh.renderOrder = -100000
  mesh.onBeforeRender = (_renderer, _scene, cam) => {
    const i = cam === views[1].camera ? 1 : 0
    const view = views[i]
    u.layer.value = i
    u.clip.value.set(view.near, view.far)
    const proj = cam.projectionMatrix.elements
    u.depth.value.set(0.5 - 0.5 * proj[10], -0.5 * proj[14])
    if (view.camera === cam) u.crop.value.identity()
    else {
      // Off-axis wrist glass/photo crop, using the last submitted street.
      u.crop.value.multiplyMatrices(view.vpMat, cam.matrixWorld)
      u.crop.value.setPosition(0, 0, 0)
      u.crop.value.elements[15] = 0
      u.crop.value.multiply(cam.projectionMatrixInverse)
    }
    material.uniformsNeedUpdate = true
  }
  scene.add(mesh)
  signal.addEventListener(
    'abort',
    () => {
      scene.remove(mesh)
      mesh.geometry.dispose()
      material.dispose()
      u.source.value.dispose()
      u.surface.value.dispose()
    },
    { once: true },
  )
  return output => {
    u.source.value.sourceTexture = output.textures[0]
    u.surface.value.sourceTexture = output.textures[1]
    u.filtered.value = output.pair
  }
}
