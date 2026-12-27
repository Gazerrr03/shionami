// Integrate a thin volume of drifting vapour above each trough. The same
// surveyed spring rectangles drive both the water mesh and the warm air.
import * as T from 'three'

export function springs(world, group, uniforms, signal) {
  const pools = [...world.shiomi?.springs ?? [], ...world.sento ?? []]
  if (!pools.length) return
  const objects = pools.map(([x,y,z,length,width=1.228,angle=0]) => {
    const radius = new T.Vector3(width/2, .421, length/2 + .096)
    const center = new T.Vector3(x, z + radius.y,-y)
    const shader = new T.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { evening: uniforms.evening, tide: uniforms.tide, mist: uniforms.swell,
        radius: { value: radius }, origin: { value: center },
        toBasin: { value: new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(-angle)) } },
      vertexShader: /* glsl */ `
        varying vec3 point;
        void main() {
          point = (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D mist;
        uniform vec3 radius, origin;
        uniform mat3 toBasin;
        uniform float evening, tide;
        varying vec3 point;
        void main() {
          vec3 dir = toBasin * normalize(point-cameraPosition);
          vec3 p = toBasin * (point-origin);
          vec3 d = (radius - sign(dir)*p)/max(abs(dir),vec3(.00001));
          float stride = clamp(min(d.x,min(d.y,d.z)),0.,2.93)/11.;
          p += dir*stride*.5;
          float cloud = 0.;
          for (int j=0; j<11; j++, p+=dir*stride) {
            float h = p.y + radius.y;
            vec2 uv = p.xz + vec2(sin(4.3*p.z + 5.*h + .834*tide)*.116+h*.19,h*.28);
            float a = texture2D(mist,uv*.426 - vec2(h*.73 - .061*tide,.052*tide)).r;
            float b = texture2D(mist,uv.yx*.196 - vec2(.015*tide,h*.47 - .097*tide)).g;
            float plume = smoothstep(.31,.782,a*.56+b*.44);
            float mask = (1.-smoothstep(.47,.966,abs(p.x)/radius.x)) * smoothstep(.04,.44,radius.z-abs(p.z));
            cloud += plume * mask * exp(-3.54*h) * smoothstep(.0,.067,h);
          }
          float alpha = (1.-exp(-cloud*stride*2.32))*(1.-smoothstep(10.,20.,distance(cameraPosition,origin)));
          gl_FragColor = vec4(mix(vec3(.969,.996,1.),vec3(1.,.794,.606),evening),alpha);
          #include <colorspace_fragment>
        }
      `,
    })
    const volume = new T.Mesh(new T.BoxGeometry(2*radius.x,2*radius.y,2*radius.z), shader)
    volume.position.copy(center)
    volume.rotation.y = angle
    volume.name = angle ? '汐の湯 · 湯気' : '硝子の湯 · 湯気'
    volume.renderOrder = 4
    volume.visible = false
    group.add(volume)
    return volume
  })
  signal.addEventListener('abort', () => {
    for (const m of objects) {
      m.removeFromParent()
      m.geometry.dispose()
      m.material.dispose()
    }
  }, { once: true })
  return camera => {
    for (const m of objects) m.visible = camera.position.distanceToSquared(m.position) < 400
  }
}

// The wheel, the mossy bank and the crossing all share a measured water
// level. Two independent time scales: ballistic spray at the tailrace, and
// small evening lights floating slowly up and down between the iris beds.
export function riverLife(st, river, parent, lights, signal) {
  if (!river) return
  const { reach: [a,b,h], wheel: [x,y,z] } = river
  let seed = 17363
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296
  const positions=[]
  const seeds=[]
  for (const [i,j,count,span] of [
    [44.97,205.53,42,2.874],[42.906,209.31,19,2.414],
    [46.14,200.364,19,2.011],[50.304,207.885,17,2.348],[39.839,204.355,14,1.508],
    [52.748,206.965,13,1.825],[48.49,212.468,23,2.114],
  ]) {
    for (let k=0;k<count;k++) {
      const theta = k*2.39996, r = span*Math.sqrt(rand())
      const p = [i+r*Math.cos(theta),h+.42+rand()**1.372*2.086+Math.max(0,(j-207.9)*.424),-j+r*Math.sin(theta)]
      positions.push(...p)
      seeds.push(rand(),rand(),rand(),rand())
    }
  }
  const droplets = 650
  for (let j=0;j<droplets;j++) {
    positions.push(x,z,-y)
    seeds.push(1+rand(),rand(),rand(),rand())
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('phase',new T.Float32BufferAttribute(seeds,4))
  const uniforms = {
    tide: lights.tide, evening: lights.evening, level: { value:h }, height: { value:720 },
  }
  const material = new T.ShaderMaterial({
    blending: T.AdditiveBlending, transparent: true, depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float tide, evening, height, level;
      attribute vec4 phase;
      varying vec4 ink;
      varying float bug;
      void main() {
        vec3 p=position;
        float angle = phase.y*6.2831853;
        float width, size;
        bug = step(phase.x,1.);
        if (phase.x < 1.) {
          float u = angle + tide * (.384+phase.x*.337);
          p += vec3(.425*sin(2.14*u)+.44*cos(.727*u),.292*sin(u+phase.z*6.)+.141*cos(3.*u),.613*cos(1.223*u));
          float lamp = .5+.5*cos((2.297+.491*phase.z)*tide+angle+1.566*sin(phase.w*7.1+tide*.27));
          float pulse = pow(lamp,2.786);
          ink = vec4(mix(vec3(.647,1.,.17),vec3(1.,.828,.244),phase.w),(.091+pulse)*smoothstep(.647,.98,evening));
          width = .077+.093*phase.z+.056*pulse;
        } else {
          float t = mod(tide+phase.w*.998,.463);
          // Discharge from the bottom cells. A small sheet of water follows
          // each paddle, then separates into beads in the free fall.
          float cell = (tide-t)*6.;
          float opening = .5+.5*cos(6.283185*cell);
          float r = 1.568+.121*phase.y;
          float a = phase.y*.694-.098;
          p.x += .719*(phase.x-1.5)+t*.314*cos(angle);
          p.z -= r*sin(a);
          p.y -= r*cos(a);
          p.z += t*(.925+phase.z*.734);
          p.y -= t*(.46+1.12*sin(a)) + 4.905*t*t;
          float flash = .27+.73*opening;
          if (phase.w>.715) {
            p.z -= .046+.662*phase.w;
            p.y = level+.013+t*(2.64*phase.z-4.905*t);
            p.z += .637*sin(angle)*t;
            p.x += t*1.17*cos(angle);
          }
          width = .019+.049*phase.z;
          ink = vec4(mix(vec3(.83,1.,1.),vec3(.286,.402,.596),evening),(.49+.347*phase.z)*flash*step(level,p.y));
        }
        vec4 point=viewMatrix*vec4(p,1.);
        size=width*projectionMatrix[1][1]*height*.5/max(.17,-point.z);
        gl_PointSize=clamp(size,2.,52.);
        ink.a*=smoothstep(.1,1.62,size)*(1.-smoothstep(20.,36.,-point.z));
        gl_Position=projectionMatrix*point;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 ink;
      varying float bug;
      void main() {
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        if (r>1.) discard;
        float glow = bug>.5 ? (exp(-r*61.)+.387*exp(-r*7.23)) : .46*exp(-r*3.1);
        gl_FragColor=vec4(ink.rgb,ink.a*glow);
        #include <colorspace_fragment>
      }
    `,
  })
  const points=new T.Points(geometry,material)
  points.name = '蛍川 · 瀬音'
  points.renderOrder = 6
  points.visible=false
  geometry.boundingSphere = new T.Sphere(new T.Vector3(a,h+1.7,-b),14)
  parent.add(points)
  signal.addEventListener('abort',()=>{
    points.removeFromParent()
    geometry.dispose()
    material.dispose()
  }, { once:true })
  return camera => {
    points.visible = camera.position.distanceToSquared(geometry.boundingSphere.center)<45**2
    uniforms.height.value=st.canvas.height
  }
}
