// Four refracted lobes share the phase of the Fresnel turntable. Draw
// the integral across each beam on its camera-facing axial plane. Depth
// testing keeps the landward shaft behind the tower and the foreground.
import * as T from 'three'

export function beacon(world, group, uniforms, signal) {
  const lamp = world.instances.find(r => r[10] === 'fresnel')
  if (!lamp) return
  const [,x,y,z,zero] = lamp
  const rotor = new T.Group()
  rotor.name = '沖の島灯台・四面レンズ'
  rotor.position.set(x,z,-y)
  const size = 174
  const geo = new T.PlaneGeometry(size,17,12,2)
  geo.translate(size/2+2,0,0)
  const mat = new T.ShaderMaterial({
    uniforms: { evening: uniforms.evening, tide: uniforms.tide },
    transparent: true, blending: T.AdditiveBlending,
    depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      varying vec2 ray;
      varying float bore;
      void main() {
        vec3 source = modelMatrix[3].xyz;
        vec3 axis = normalize(modelMatrix[0].xyz);
        vec3 eye = normalize(cameraPosition - source);
        bore = dot(eye,axis);
        vec3 side = cross(eye,axis);
        // For an almost axial view the length projected on screen tends
        // to zero. Let the small round flash on the lens take over.
        side *= inversesqrt(max(.000001, dot(side,side)));
        ray = vec2(uv.x,2.*uv.y-1.);
        float radius = .691 + 7.331*uv.x;
        vec3 p = source + position.x*axis + side*ray.y*radius;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float evening, tide;
      varying vec2 ray;
      varying float bore;
      void main() {
        float d = ray.x;
        float core = .41*exp(-26.*ray.y*ray.y) + .59*exp(-5.*ray.y*ray.y);
        float fall = exp(-2.4*d) * (1.-smoothstep(.63,1.,d));
        float axial = .47 + .84*pow(max(bore,0.),5.3);
        float fog = .912+.047*sin(d*53.+tide*.94)+.046*sin(d*13.3-tide*.614);
        float a = smoothstep(.41,.98,evening)*core*fall*axial*fog;
        gl_FragColor = vec4(1.,.916,.64,.37*a);
      }
    `,
  })
  for (let j=0; j<4; ++j) {
    const ray = new T.Mesh(geo,mat)
    ray.rotation.y = j*Math.PI/2
    ray.frustumCulled = false
    ray.renderOrder = 66
    rotor.add(ray)
  }
  const shine = new T.Points(
    new T.BufferGeometry().setFromPoints([new T.Vector3()]),
    new T.ShaderMaterial({
      uniforms: { evening: uniforms.evening },
      transparent: true, blending: T.AdditiveBlending, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float evening;
        varying float exposure;
        void main() {
          vec3 eye = normalize(cameraPosition - modelMatrix[3].xyz);
          float a = dot(eye,normalize(modelMatrix[0].xyz));
          float b = dot(eye,normalize(modelMatrix[2].xyz));
          float focus = pow(max(abs(a),abs(b)),151.);
          vec4 p = modelViewMatrix*vec4(position,1.);
          float d = max(1.,length(p.xyz));
          p.xyz *= 1. - min(2.36/d,.489);
          gl_Position = projectionMatrix*p;
          gl_PointSize = clamp((.61+.82*focus)*projectionMatrix[1][1]*3741./d,8.,123.);
          exposure = (.58+1.92*focus)*smoothstep(.41,.92,evening)*smoothstep(4.,12.,d);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float exposure;
        void main() {
          vec2 d = gl_PointCoord - .5;
          float r = dot(d,d);
          gl_FragColor = vec4(1.,.914,.674,exposure*(exp(-121.*r)+.574*exp(-23.*r)));
        }
      `,
    }))
  shine.renderOrder = 67
  rotor.add(shine)
  group.add(rotor)
  signal.addEventListener('abort', () => {
    group.remove(rotor)
    mat.dispose()
    geo.dispose()
    shine.geometry.dispose()
    shine.material.dispose()
  },{once:true})
  return () => {
    rotor.visible = uniforms.evening.value > .4
    rotor.rotation.y = zero + Math.PI*uniforms.tide.value/12
  }
}
