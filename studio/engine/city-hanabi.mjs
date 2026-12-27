// 白砂花火 ・ authored positions in metres, shared by every viewpoint.
// Absolute time keeps each tail fixed to its curved path across frame drops.
import * as T from 'three'

const TAU = 2*Math.PI
const sat = x => Math.max(0, Math.min(1,x))
const cream = [1, .83, .48], peach = [1, .235, .116], gold = [1,.436,.085]
const jade = [.048, 1, .61], ink = [.087,.34,1], mauve = [.526,.209,1]
const rose = [1,.103,.307], silver = [.754,.887,1], plum = [1,.138,.736]

// Centre (east, up, offshore), radius at bloom, pigment, changing tip colour.
const evening = [
  [0,'yae', 188,139,337,86, rose, gold],
  [2.41,'peony',52,83,293,51, jade,silver],
  [3.09,'peony',331,91,296,53, ink,rose],
  [6.52,'willow',156,155,318,108,cream,gold],
  [10.36,'peony',289,104,373,56, rose,plum],
  [11.83,'ring',90,115,305,71, jade,gold],
  [13.28,'peony',331,74,251,48, gold,peach],
  [16.13,'yae',204,117,287,84, ink,cream],
  [19.42,'willow',86,127,332,85, mauve,silver],
  [20.04,'willow',296,135,341,89, rose,gold],
  [24.65,'peony',20,81,311,51, gold,jade],
  [25.34,'peony',88,97,307,57, rose,cream],
  [26.03,'peony',177,116,293,68, silver,ink],
  [26.71,'peony',249,94,317,59, plum,cream],
  [27.42,'peony',327,73,316,46, jade,gold],
  [31.61,'ring',191,142,325,91, rose,silver],
  [36.01,'kiku',271,129,267,76, plum,gold],
  [37.16,'kiku',87,111,300,79, jade,peach],
  [40.61,'willow',184,158,339,125, gold,cream],
  [46.16,'peony',289,97,278,57, ink,jade],
  [46.91,'peony',135,88,277,62, plum,rose],
  [49.64,'yae',201,131,348,101, jade,rose],
  [53.83,'ring',333,94,298,68, peach,ink],
  [54.32,'ring',75,95,294,71, ink,rose],
  [57.10,'kiku',218,124,328,90, silver,gold],
  [59.08,'peony',12,91,285,51, plum,cream],
  [59.21,'peony',355,86,257,54, rose,silver],
  [61.05,'willow',77,128,282,87, gold,peach],
  [61.22,'willow',315,133,313,91, gold,peach],
  [62.56,'yae',182,181,329,120, gold,silver],
]
const period = 70.12
const age = (clock,start) => (clock - start + 6 + period) % period - 6

function flowers() {
  let seed = 86235
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296
  return evening.map(([start,kind,x,y,z,radius,tint,tip],index)=>{
    const stars=[]
    function row(n,size,color,last,life,tail,ring=0) {
      for(let i=0;i<n;i++) {
        const a = i * (ring ? TAU/n : 2.399963) + index*.539 + (rand()-.5)*.062
        const vertical = ring ? Math.sin(a) : (i+.5)*2/n-1
        const r = ring ? Math.cos(a) : Math.sqrt(Math.max(0,1-vertical**2))
        const phi = ring ? .448+(ring===2?-.284:.117) : a
        const u = size*radius*(.732+.094*rand())
        const drift = ring ? (rand()-.5)*.075 : 0
        stars.push({
          vx: Math.cos(phi)*r*u, vy: vertical*u,
          vz:(Math.sin(phi)*r + drift)*u, tint:color, tip:last,
          phase:rand()*TAU, wait:.065*rand(), life:life*(.837+.271*rand()),
          tail:tail*(.81+.31*rand()), scale:.679+rand()*.621,
        })
      }
    }
    if(kind==='yae') {
      row(233,1,tint,tip,3.16,1.104)
      row(106,.644,cream,tint,2.48,.613)
      row(64,.36,jade,silver,1.876,.422)
    } else if (kind==='kiku') {
      row(254,1,tint,tip,3.636,1.438)
      row(89,.433,gold,cream,2.54,.822)
    } else if (kind==='ring') {
      row(77,1,tint,tip,2.88,.524,1)
      row(53,.688,tip,tint,2.542,.266,2)
      row(45,.307,cream,silver,1.54,.344)
    } else if(kind==='willow'){
      row(194,1,tint,tip,5.289,2.386)
      row(104,.691,tip,gold,4.318,1.99)
    } else {
      row(167,1,tint,tip,2.28,.237)
      row(60,.512,cream,tip,1.802,.127)
    }
    return { start, kind, x,y,z,radius, tint, tip, stars, rise:1.971+radius*.0147, lean:(rand()-.5)*27. }
  })
}

// Air resistance is proportional to velocity. Integrating it analytically
// keeps every moving star and its delayed ember stream in the same space.
const drag = .617
const distance = t => -Math.expm1(-drag*t)/drag
const gravity = t => 9.81 * (t-distance(t))/drag
const glow = [1,.663,.26]
const white = [1,.95,.69]

export function summerSky() {
  const program = flowers()
  // Feed either the game geometry or a higher-resolution tracing pass.
  function expose(clock, point, streak) {
    for(const shell of program) {
      const { start, kind, x,y,z, rise, lean, stars } = shell
      const t = age(clock, start)
      if(t < -rise || t>6.) continue
      if(t<.501) {
        const f = Math.min(1,t/rise+1)
        const remaining = 1-sat(Math.max(t,0)*2)
        const flame = t < 0 ? 1 : sat(1-t*9)
        let lastX,lastY,lastZ
        for(let j=0;j<=24;j++) {
          const p=f-.246*j/24
          if(p<0)break
          const u=x+lean*(1-p)+1.1*(1-p)*Math.sin(14*p)
          const v=1.7+(y-1.7)*p*(1.61-.61*p)
          const w=z+(1-p)*lean*.739
          const level=(1-j/25)*remaining
          if(!j && flame>0)point(u,v,w,white,3.25*flame,2.31)
          if(j) streak(lastX,lastY,lastZ,u,v,w,glow,level*.768)
          point(u+Math.sin(2+j*7.734)*.263,v,w,gold,level*.743,.831)
          lastX=u; lastY=v; lastZ=w
        }
      }
      if(t<=0)continue
      // A soft, short central core. No full-sky flash.
      const light = Math.exp(-5*t)
      if(light>.006)point(x,y,z,cream,1.91*light,8.35)
      const willow = kind==='willow'
      for(const star of stars) {
        const {vx,vy,vz,phase,life,tail,scale,tint,tip} = star
        const dt = t-star.wait
        if(dt<=0 || dt>=life) continue
        const a=dt/life
        const change=sat((a-.42)*5.73 + .123*Math.sin(phase))
        const dusk=sat((1.-a)*3.6)
        const fade=sat(dt*6)*dusk*dusk
        const bright=fade*scale*(.983+.194*Math.sin(phase+7.5*dt))
        const ink=star.ink ??= [0,0,0]
        for(let j=0;j<3;j++)ink[j]=tint[j]+change*(tip[j]-tint[j])
        const n=tail<.482?4:willow?15:9
        const span=Math.min(tail,dt)
        const intensity = Math.min(1.21, .049 + .769*dt)
        let px,py,pz
        for(let j=0;j<=n;j++) {
          const u=j/n
          const f=dt-span*u
          // The sea breeze carries older sparks to the east.
          const wind=1.54*f+f*f*.217
          const along=distance(f)
          const drop=gravity(f)
          const tx=x+vx*along + wind + u*span*(1.93+.39*Math.cos(phase))
          const ty=y+vy*along - drop - 1.54*u*u*span*span
          const tz=z+vz*along - .46*wind
          if(ty<1.4)break
          if(!j)point(tx,ty,tz,ink,bright*(willow?1.49:2.51),1.195*scale)
          else {
            const power = bright*(1.-.959*u)**1.52*intensity
            const warm=willow && u>.256
            const hue=warm ? gold : ink
            if(kind!=='peony'||j<3)streak(px,py,pz,tx,ty,tz,hue,power*(willow?.497:.319))
            // Irregular fine embers at the end of the brocade.
            if((willow||j%3===1)&&power>.009){
              const q=phase+5.74*j+dt*2.
              const size=warm ? .88 : .63
              const glint=.544+.345*Math.sin(q+dt*4.3)
              point(tx+size*u*Math.sin(q),ty+u*Math.cos(q),tz,hue,power*glint,size)
            }
          }
          px=tx; py=ty; pz=tz
        }
      }
    }
  }
  return { program, period, expose }
}

// A second, low-resolution angular survey below the water plane. Each
// bright particle occupies the direction seen from the mirrored eye.
// The ocean shader samples it with its own moving wave normals.
const W = 512, H = 128
function mirror() {
  const data = new Uint8Array(W*H*4)
  const texture = new T.DataTexture(data,W,H)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.wrapS=T.RepeatWrapping
  const eye = new T.Vector3()
  function add(x,y,z,color,value) {
    const dx=x-eye.x, dy=y+eye.y, dz=z-eye.z
    if(dy<=0 || value<.09)return
    const u=(.5+Math.atan2(dz,dx)/TAU)*W
    const v=Math.atan2(dy,Math.sqrt(dx*dx+dz*dz))*(H*4/TAU)
    const ix=u|0, iy=v|0
    const load=Math.min(86,value*37)
    for(let j=iy-1;j<iy+3;j++) {
      if(j<0||j>=H)continue
      const k=j*W
      for(let i=ix-1;i<ix+3;i++) {
        const r2=(j-v)**2+(i-u)**2
        if(r2>3.99)continue
        const w=load/(1+r2*1.7)
        const base=(k+(i & (W-1)))*4
        for(let b=0;b<3;b++)data[base+b]=Math.min(255,data[base+b]+w*color[b])
      }
    }
  }
  return { texture, add, begin(p) { eye.copy(p); data.fill(0) } }
}

function layer(group,points,capacity) {
  // Reuse the same two geometry buffers for the entire night. Disabled
  // scenes allocate neither of them.
  const geometry = new T.BufferGeometry()
  const xyz = new T.BufferAttribute(new Float32Array(capacity*3),3)
  const colors = new T.BufferAttribute(new Float32Array(capacity*4),4)
  geometry.setAttribute('position',xyz.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('starlight',colors.setUsage(T.DynamicDrawUsage))
  const shader = new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{ raster:{value:720} }, defines:points?{SPARKS:1}:{},
    vertexShader: /* glsl */ `
      attribute vec4 starlight;
      uniform float raster;
      varying vec3 tint;
      void main(){
        vec4 view = viewMatrix * vec4(position,1.);
        float range = max(1.,-view.z);
        tint = starlight.rgb * exp(-.00117 * max(0.,range - 220.));
        #ifdef SPARKS
          float span = starlight.a * raster * projectionMatrix[1][1] / range;
          gl_PointSize = clamp(2.11*span,3.,78.);
          tint *= min(1.,.39*span);
        #endif
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 tint;
      void main(){
        float power = 1.;
        #ifdef SPARKS
          vec2 uv=gl_PointCoord-.5;
          float d=dot(uv,uv);
          power = exp(-89.*d)+.138*exp(-19.*d);
        #endif
        gl_FragColor=vec4(tint*power,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const object=points?new T.Points(geometry,shader):new T.LineSegments(geometry,shader)
  object.name=points?'白砂・星':'白砂・引き'
  object.frustumCulled=false
  object.renderOrder=1
  group.add(object)
  let count=0
  function put(x,y,z,color,value,size) {
    if(count>=capacity)return
    xyz.setXYZ(count,x,y,z)
    colors.setXYZW(count++,color[0]*value,color[1]*value,color[2]*value,size)
  }
  function send(raster) {
    geometry.setDrawRange(0,count)
    for(const attr of [xyz,colors]) {
      attr.clearUpdateRanges()
      if(count) {
        attr.addUpdateRange(0,count*attr.itemSize)
        attr.needsUpdate=true
      }
    }
    object.visible=!!count
    count=0
    shader.uniforms.raster.value=raster
  }
  return {put,send, dispose(){
    object.removeFromParent()
    geometry.dispose()
    shader.dispose()
  }}
}

export function hanabi(st, group, uniforms, audio, signal) {
  const {camera,canvas}=st
  let sequence, sparks, lines, sea
  let origin=0, previous=0, live=false
  function start(){
    sequence=summerSky()
    sparks=layer(group,true,21120)
    lines=layer(group,false,44544)
    sea=mirror()
    uniforms.celebration.value=sea.texture
    signal.addEventListener('abort',()=>{
      sparks.dispose(); lines.dispose(); sea.texture.dispose()
    },{once:true})
  }
  function point(x,y,z,color,power,size) {
    sparks.put(x,y,z,color,power,size)
    sea.add(x,y,z,color,power)
  }
  function streak(x,y,z,u,v,w,color,power) {
    lines.put(x,y,z,color,power,1)
    lines.put(u,v,w,color,power*.73,1)
  }
  function update(t) {
    if(!live)return
    const now=t-origin, dt=now-previous
    const listener=camera.position
    if(dt>0 && dt<.74) {
      for(const shell of sequence.program){
        const {start,x,y,z,rise,radius}=shell
        const passed=age(now,start)
        // Use the travelling wavefront to time the echo at the viewer's
        // actual location. Entering the show late won't queue stale sounds.
        const range=Math.hypot(x-listener.x, y-listener.y,z-listener.z)
        const arrival=passed-range/343.
        if(arrival>=0 && arrival<dt && (shell.reported==null || now>shell.reported+.76)) {
          audio.report(x,y,z,radius,false)
          shell.reported=now
        }
        const lift=passed+rise-range/343.
        if(lift>=0 && lift<dt && (shell.lifted==null || now>shell.lifted+.76)) {
          audio.report(x,y*.24,z,radius,true)
          shell.lifted=now
        }
      }
    }
    previous=now
    sea.begin(listener)
    sequence.expose(now,point,streak)
    sparks.send(canvas.height)
    lines.send(canvas.height)
    sea.texture.needsUpdate=true
  }
  return {
    update,
    get live(){return live},
    set(on,t) {
      if(on===live)return
      if(on && !sequence)start()
      live=on
      uniforms.hanabi.value=on?1:0
      if(on){
        previous=1.367
        origin=t-previous
        for(const shell of sequence.program) shell.reported=shell.lifted=null
      } else {
        sparks.send(0)
        lines.send(0)
      }
    }
  }
}
