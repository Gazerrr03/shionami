import * as Three from 'three'

const scale = 0.01
const { PI, cos, sin, sqrt, abs, max, min } = Math
const clamp = value => min(1, max(0, value))
const smooth = value => clamp(value) ** 2 * (3 - 2 * clamp(value))
const mix = (first, last, weight) => first + (last - first) * weight
const color = value => new Three.Color(value)
const point = coords => new Three.Vector3(...coords)
const positions = [], colors = [], indices = [], joints = [], weights = []
const names = ['blink', 'avert', 'bashful', 'blush', 'smile', 'aa', 'oh']
const deltas = Object.fromEntries(names.map(name => [name, new Map()]))
const bones = [], origins = {}, chains = []
const scene = new Three.Scene()
const fixed = { Head: 1 }
function bone(name, parent, location) {
  const node = new Three.Bone()
  node.name = name
  origins[name] = point(location).multiplyScalar(scale)
  node.position.copy(origins[name])
  if (parent) node.position.sub(origins[parent])
  const base = parent ? bones.find(item => item.name === parent) : scene
  base.add(node)
  bones.push(node)
}

bone('Base', null, [0,-14,0])
bone('Head', 'Base', [0,-7.8,0])
for (const sign of [-1,1]) {
  const side = sign > 0 ? 'L' : 'R'
  bone('Fin'+side, 'Head', [sign*9.1,1.25,1.3])
  bone('FinSoft'+side, 'Fin'+side, [sign*12.7,-.95,.25])
  bone('FinEnd'+side, 'FinSoft'+side, [sign*17.65,-2.45,-1.3])
  bone('Lock'+side, 'Head', [sign*7.5,-4,5.1])
  bone('LockMid'+side, 'Lock'+side, [sign*7.6,-9.3,5.4])
  bone('LockEnd'+side, 'LockMid'+side, [sign*6.05,-15.4,6.3])
  chains.push([['FinSoft'+side,'FinEnd'+side],.95,.31], [['Lock'+side,'LockMid'+side,'LockEnd'+side],1.55,.42])
}
bone('Curl', 'Head', [2.7,11.9,0])
bone('CurlMid', 'Curl', [2.65,16.55,.25])
bone('CurlSoft', 'CurlMid', [-1.7,18.1,1.3])
bone('CurlEnd', 'CurlSoft', [-5.85,14.5,2.3])
chains.push([['CurlMid','CurlSoft','CurlEnd'],.85,.29])

function vertex(location, tint, skin = fixed, changes = {}) {
  const index = positions.length / 3
  positions.push(...location.map(value => value * scale))
  colors.push(...color(tint).toArray())
  const active = Object.entries(skin).filter(([,weight]) => weight > 0)
  for (let slot=0; slot<4; slot++) {
    const [name,weight] = active[slot] || ['Base',0]
    joints.push(bones.findIndex(item => item.name === name))
    weights.push(weight)
  }
  for (const [name,delta] of Object.entries(changes)) deltas[name].set(index,delta)
}

function surface(columns, rows, draw, reverse = false, wrap = true) {
  const offset = positions.length / 3
  const stride = wrap ? columns : columns+1
  for (let row=0; row<=rows; row++) {
    for (let column=0; column<stride; column++) {
      draw(column/columns,row/rows)
      if (row === rows || column === columns) continue
      const start = offset+row*stride+column, next = offset+row*stride+(column+1)%stride
      if (reverse) indices.push(start,start+stride,next,next,start+stride,next+stride)
      else indices.push(start,next,start+stride,next,next+stride,start+stride)
    }
  }
}

function ball(center, radii, tint, skin = fixed, tilt = 0) {
  surface(20,12,(around,vertical) => {
    const longitude = around*2*PI, latitude = (vertical-.5)*(PI-.001)
    const horizontal = radii[0]*cos(latitude)*sin(longitude), height = radii[1]*sin(latitude)
    vertex([center[0]+horizontal*cos(tilt)-height*sin(tilt),center[1]+horizontal*sin(tilt)+height*cos(tilt),center[2]+radii[2]*cos(latitude)*cos(longitude)],tint,skin)
  })
}

function sweep(stations, paint, bind = () => fixed, steps = 24, sides = 12) {
  const path = new Three.CatmullRomCurve3(stations.map(sample => point(sample)), false, 'catmullrom', .5)
  const sizes = new Three.CatmullRomCurve3(stations.map(sample => point([sample[3],sample[4],0])), false, 'catmullrom', .5)
  surface(sides,steps,(around,along) => {
    const tangent = path.getTangent(along)
    const normal = point([tangent.y,-tangent.x,0]).normalize()
    const front = normal.clone().cross(tangent).normalize()
    const radius = sizes.getPoint(along), angle = around*PI*2
    const where = path.getPoint(along).addScaledVector(normal,max(.003,radius.x)*sin(angle)).addScaledVector(front,max(.003,radius.y)*cos(angle))
    vertex(where.toArray(),typeof paint==='function'?paint(along,angle):paint,bind(along,where))
  })
}

const shade = (start,end,weight) => color(start).lerp(color(end),clamp(weight))
const strand = (top,tip,highlight=.36) => (along,angle) => {
  const base = shade(top,tip,smooth((along-.36)/.66))
  const glint = Math.exp(-(((along-highlight+.012*cos(angle*4))/.047)**2))
  return base.multiplyScalar(.68+.32*max(0,cos(angle))).lerp(color(0xbcd6ff),glint*.27*max(0,cos(angle)))
}
const headWidth = height => 8.35*sqrt(max(.0001,1-((height-1)/10.2)**2))*(1-.31*smooth((-height-2)/7.2))
const depth = height => 8.12*sqrt(max(.0001,1-((height-1)/10.2)**2))
const face = (horizontal,height) => depth(height)*sqrt(max(.001,1-(horizontal/headWidth(height))**2))+.72*smooth(-height/8)
surface(80,48,(around,vertical) => {
  const height = 1+10.2*sin((vertical-.5)*(PI-.001)), angle = around*2*PI
  const horizontal = headWidth(height)*sin(angle)
  const flush = Math.exp(-(((abs(horizontal)-4.25)/2.5)**2+((height+3.65)/1.6)**2))
  vertex([horizontal,height,depth(height)*cos(angle)+.72*smooth(-height/8)],shade(0xffe4d4,0xffab9c,flush*.56))
})
const baseSkin = {Base:1}
sweep([[0,-14,0,2.8,3.1],[0,-10.3,0,2.55,2.9],[0,-6.3,0,3.1,3.4]],0xfad1be,along=>({Base:1-smooth(along),Head:smooth(along)}),12,36)
sweep([[0,-29,0,13,6],[0,-19,0,13.3,5.67],[0,-16,0,10.8,5.2],[0,-13.5,0,4.5,3.7],[0,-13.1,0,3,3]],0x29365e,()=>baseSkin,18,56)
sweep([[0,-29,5.53,5.12,1.04],[0,-20,5.3,5.11,1.21],[0,-16,4.96,3.89,.84],[0,-13.85,3.65,1.97,.63]],0xf5f4fa,()=>baseSkin,16,40)
sweep([[0,-14,0,4.1,3.95],[0,-12.3,0,3.37,3.5],[0,-10.75,0,3.08,3.35]],0xf4f4fc,()=>baseSkin,8,36)
for (const sign of [-1,1]) {
  ball([sign*2.15,-13.7,4.03],[2.2,1.25,.79],0x303f71,baseSkin,sign*.14)
  sweep([[sign*1.3,-14.3,4.83,1,.36],[sign*1.85,-15.6,6.1,1.13,.31],[sign*2.46,-18.75,6.65,1.21,.32]],0x222c4f,()=>baseSkin,10)
  sweep([[sign*8.65,-15.03,3.3,1.71,.86],[sign*11.2,-16.2,3.58,2.1,1.41],[sign*13.4,-19.43,3.58,2.7,1.78],[sign*13.42,-23.07,3.21,2.35,1.42]],0x354571,()=>baseSkin,15,28)
  sweep([[sign*7.69,-14.65,3.67,1.42,.85],[sign*9.34,-15.63,4.18,1.29,1.06],[sign*9.12,-17.64,4.23,1.58,1.37],[sign*9.3,-19.85,4.39,1.19,1.39],[sign*9.7,-23.8,4.48,1.74,1.13]],0xe9edfc,()=>baseSkin,24,24)
}
ball([0,-13.67,5],[1.08,1.32,.64],0xeac881,baseSkin)
ball([0,-13.67,5.4],[.87,1.11,.58],0x5cadde,baseSkin)
ball([-.26,-13.22,5.95],[.27,.29,.08],0xeefaff,baseSkin)

const ink = 0x241b37
function disk(centerX,centerY,wide,high,paint,draw,segments=40) {
  surface(segments,7,(around,radial) => {
    const angle=around*2*PI, ratio=.001+.999*radial
    const horizontal=sin(angle)*ratio, vertical=cos(angle)*ratio
    const tint=typeof paint==='function'?paint(vertical,ratio):paint
    draw(centerX+horizontal*wide,centerY+vertical*high,tint,ratio)
  })
}
for (const sign of [-1,1]) {
  const eyeCenter = sign*3.43
  const blinkHeight = horizontal => -1.76+.49*((horizontal-eyeCenter)/2.2)**2
  function eyePoint(horizontal,height,tint,lift,looks=false) {
    const across = (horizontal-eyeCenter)*sign/2.12
    const closed = blinkHeight(horizontal)
    const down = looks ? -.25 : -.055
    const shift = looks ? -.48 : 0
    vertex([horizontal,height,face(horizontal,height)+lift],tint,fixed,{
      blink:[0,closed-height,face(horizontal,closed)-face(horizontal,height)],
      avert:[shift,down,face(horizontal+shift,height+down)-face(horizontal,height)],
      bashful:[0,.045-.08*across,.018]
    })
  }
  disk(eyeCenter,-1.44,2.12,1.55,(vertical,ratio)=>shade(0xfffcfa,0x9f91a8,smooth((vertical-.25)/.8)*.68+ratio**8*.1),
    (horizontal,height,tint)=>eyePoint(horizontal,height+sign*(horizontal-eyeCenter)*.07,tint,.058))
  const iris = eyeCenter-sign*.105
  disk(iris,-1.355,1.26,1.38,(vertical,ratio) => {
    const blue = shade(0x87eaff,0x28286b,smooth((vertical+.98)/1.5))
    return blue.lerp(color(0x18193e),smooth((ratio-.76)/.24)*.94)
  },(horizontal,height,tint)=>eyePoint(horizontal,height,tint,.144,true))
  disk(iris,-1.23,.455,.765,vertical=>shade(0x3362ba,0x171536,vertical+.65),
    (horizontal,height,tint)=>eyePoint(horizontal,height,tint,.209,true),24)
  for (const [offset,high,radius,tint] of [[-.44,.62,.32,0xffffff],[.58,-.59,.139,0xffffff],[.25,.72,.103,0xcbdfff],[-.18,-.98,.205,0xbdf3ff]]) {
    disk(iris+offset,-1.355+high,radius,radius,tint,(horizontal,height,white)=>eyePoint(horizontal,height,white,.258,true),18)
  }
  surface(36,3,(along,across) => {
    const unit=along*2-1, horizontal=eyeCenter+sign*unit*2.17
    const arch=sqrt(max(0,1-unit*unit)), width=(.24+.41*along)*(.42+.58*arch)
    const height=-1.44+unit*.15+1.405*arch+across*width
    const closed=blinkHeight(horizontal)+(across-.5)*width*.64
    vertex([horizontal,height,face(horizontal,height)+.275],ink,fixed,{
      blink:[0,closed-height,face(horizontal,closed)-face(horizontal,height)],
      avert:[0,-.065,0],bashful:[0,-.055*unit,.018]
    })
  },sign<0,false)
  for(const [start,finish,heightTop] of [[1.83,2.83,-.57],[1.45,2.29,.06]]) {
    surface(8,1,(along,across)=>{
      const distance=mix(start,finish,along), horizontal=eyeCenter+sign*distance
      const height=mix(start===1.83?-.51:-.08,heightTop,along)-.13*sin(along*PI)+(.45*across-.22)*(1-along)
      const closed=mix(blinkHeight(eyeCenter+sign*start),-.985,along)+(.27*across-.13)*(1-along)
      vertex([horizontal,height,face(horizontal,height)+.31],ink,fixed,{
        blink:[0,closed-height,face(horizontal,closed)-face(horizontal,height)],avert:[0,-.065,0],bashful:[0,-.05,.018]
      })
    },sign<0,false)
  }
  surface(26,2,(along,across)=>{
    const horizontal=sign*(1.6+4.05*along), height=1.6+.66*sin(PI*along)-.12*along+.212*across*sin(PI*along)
    const rise=.67-1.19*along+sign*.1
    vertex([horizontal,height,face(horizontal,height)+.14],0x45355a,fixed,{bashful:[0,rise,face(horizontal,height+rise)-face(horizontal,height)],smile:[0,.18,0]})
  },sign<0,false)
  disk(sign*4.35,-3.65,1.9,.73,(vertical,ratio)=>shade(0xff8f95,0xffc9bd,ratio),
    (horizontal,height,tint,ratio)=>vertex([horizontal,height,face(horizontal,height)-.074],tint,fixed,{blush:[0,0,.163-.068*ratio]}))
  for (let hatch=0;hatch<5;hatch++) {
    const center=sign*4.35+(hatch-2)*.45
    surface(6,1,(along,across)=>{
      const horizontal=center+.34*(along-.5)+.045*across, height=-3.62+(along-.5)*.55
      vertex([horizontal,height,face(horizontal,height)-.03],0xdf777a,fixed,{blush:[0,0,.17]})
    },true,false)
  }
}
ball([0,-4.07,face(0,-4.07)],[.135,.22,.19],0xffdac2)
disk(0,-4.26,.068,.113,0xae6765,(horizontal,height,tint)=>vertex([horizontal,height,face(horizontal,height)+.19],tint),10)
surface(36,4,(along,across)=>{
  const unit=2*along-1, horizontal=1.11*unit, high=-5.85+.12*unit**2
  const arc=sqrt(max(0,1-unit**2)), height=high+(across-.5)*(.051+.055*arc)
  const closed=.065*sin(PI*2*unit)-.07*arc+.055*unit
  const part=arc*(1.03*across-.71), round=arc*(1.17*across-.54)
  const offset=(shift,rise)=>[shift,rise,face(horizontal+shift,height+rise)-face(horizontal,height)]
  vertex([horizontal,height,face(horizontal,height)+.166],across===0||across===1?0x702e3d:0xb9585a,fixed,{
    bashful:offset(-horizontal*.17,closed),smile:offset(.26*horizontal,.32*unit**2),aa:offset(0,part),oh:offset(-.55*horizontal,round)
  })
},false,false)

const hairBlue=0x677bb4, hairShade=0x405382, ice=0x9edafa
surface(64,22,(around,vertical)=>{
  const angle=PI*2*around, bottom=-6+10.6*smooth((cos(angle)+.2)/1.1)
  const height=mix(bottom,12.49,vertical), radius=sqrt(max(.0001,1-((height-1)/11.5)**2))
  vertex([9.82*sin(angle)*radius,height,9.23*cos(angle)*radius],shade(hairShade,hairBlue,vertical))
})
for(let lock=-6;lock<=6;lock++) {
  const spread=lock/6, edge=abs(spread), forward=-8.1+edge**2*7.75
  const length=23.6-4.2*edge**3+.85*cos(lock*3)
  sweep([[spread*3.9,8.5,-2,.04,.03],[spread*8.4,4,forward+.45,2.16,1.65],[spread*8.6,-3.1,forward,2.36,1.8],
    [spread*9.25,-10,forward-.32,2.4,1.7],[spread*12.4+sin(lock)*.7,-16.2,forward-.4,1.71,1.32],
    [spread*11.3+sin(lock*5),-length,forward+.7,.012,.008]],strand(lock%2?0x526398:0x6277ad,lock%2?0x81bddf:ice,.24),undefined,32)
}
for(const sign of [-1,1]) {
  const side=sign>0?'L':'R'
  const mirror=stations=>stations.map(([horizontal,...rest])=>[horizontal*sign,...rest])
  sweep(mirror([[1.1,10.53,2.1,.15,.18],[5.1,8.8,4.53,2.41,1.95],[8.07,5.07,4.3,2.12,1.75],[8.18,-1.2,4.61,1.7,1.64],[7.09,-4.7,5,1.18,.84],[4.55,-6.02,5.5,.01,.01]]),strand(0x6578b3,0x6076ab,.32))
  sweep(mirror([[2.2,10.3,4.7,1.34,1.3],[5.05,7.13,6.95,1.85,1.18],[6.72,3.5,6.47,1.23,.98],[7.05,-2.97,5.82,.77,.8],[5.64,-4.53,6.31,.01,.005]]),strand(0x7185c3,0x596da3,.32))
  sweep(mirror([[7.45,.48,3.54,1.37,1.29],[7.61,-4.58,4.28,1.41,1.27],[7.5,-7.2,5.3,1.19,.93],[7.04,-9.38,5.53,1.01,.89],[5.78,-12.79,6.65,.95,.73],[6.08,-14.97,6.79,.63,.44],[7.38,-15.68,6.71,.01,.01]]),strand(0x4c6097,0xa6ecff,.72),along=>{
    const move=smooth((along-.18)/.21), tip=smooth((along-.435)/.24)
    return {Head:1-move,['Lock'+side]:move-tip,['LockMid'+side]:tip}
  },36)
  sweep(mirror([[8.1,2.3,1.25,1.32,1.09],[9.53,-4,1.79,1.32,1.1],[10.29,-8.88,1.86,.49,.61],[13.1,-13.2,2.05,.39,.36],[13.69,-16.7,3.05,.57,.61],[11.65,-19.55,2.8,.015,.012]]),strand(0x516799,ice,.68))
}
for (const stations of [
  [[-1.2,11,3.4,2,1.88],[-3.5,8.55,6.77,2.31,1.7],[-4.86,4.26,7.72,1.72,1.2],[-5.55,1.51,7.07,.79,.73],[-6.27,.42,6.8,.006,.01]],
  [[-.3,10.86,3.7,1.26,1.78],[-2.35,7.56,7.08,1.34,1.43],[-2.64,3.94,8.62,1.28,.94],[-1.85,1.21,8.9,.02,.02]],
  [[.55,11.53,3.4,1.94,1.33],[3.62,8.96,6.56,2.13,1.86],[4.42,5,7.93,1.54,1.45],[5.23,2.42,7.81,1.12,.81],[6.12,1.06,7.13,.013,.01]],
  [[.47,11.46,3.84,1.33,1.22],[1.77,8.2,7.09,1.75,1.77],[2.52,4.52,8.54,1.48,1.38],[2.11,1.85,8.89,.24,.25],[1.77,1.27,8.94,.01,.01]],
  [[-.4,11.39,3.59,1.31,1.01],[-.68,9.25,6.7,2.15,1.88],[-.26,5.36,8.81,2.31,1.4],[.26,2.51,9.17,1.53,1.04],[1.39,-.21,8.77,.014,.01]]
]) sweep(stations,strand(0x7184bf,0x506299,.55),undefined,26,14)

surface(160,8,(around,across)=>{
  const angle=(around-.5)*2.91, fold=.5+.5*cos(33*angle)
  const lift=across*(1.74+.53*fold)
  vertex([(9.92+lift)*sin(angle),1.7+(10.28+lift)*cos(angle),6.33+.41*fold+.28*across],shade(0xc5cce4,0xffffff,fold*.81+.16))
},false,false)
for(const [level,radius,tint] of [[0,.37,0xe9f1ff],[-.34,.112,0x3b4974]]) {
  sweep(Array.from({length:17},(_,index)=>{const angle=(index/16-.5)*2.91;return [(9.93+level)*sin(angle),1.7+(10.3+level)*cos(angle),6.96,radius,radius]}),tint,undefined,60,8)
}

for(const sign of [-1,1]) {
  const side=sign>0?'L':'R'
  const finBind=along=>{
    const root=smooth(along/.19), soft=smooth((along-.27)/.42)
    return {Head:1-root,['Fin'+side]:root-soft,['FinSoft'+side]:soft}
  }
  surface(24,34,(around,along)=>{
    const angle=2*PI*around, wave=.095*cos(10*PI*along)
    const center=mix(.79,-2.58,along**.64)-.91*sin(along*PI)
    const radius=(1-along)**.64*(2.28+wave+.42*sin(along*PI))+.012
    const edge=sin(angle), trim=edge<-.39+wave
    const tint=trim?shade(0xd8e8ff,0xffffff,along):shade(0x26365e,0x536797,.61+.35*edge)
    vertex([sign*(8.7+8.97*along),center+radius*edge,1.32-2.5*along+cos(angle)*(.1+.91*(1-along))],tint,finBind(along))
  },sign>0)
  for(const wing of [-1,1]) {
    sweep([[sign*9.43,1.54,6.53,.23,.34],[sign*9.43+wing*.97,1.61,6.57,.79,.46],[sign*9.43+wing*1.56,1.69,6.57,.91,.39],[sign*9.43+wing*1.79,1.7,6.58,.06,.02]],0x5db8dc,undefined,14)
  }
  ball([sign*9.43,1.63,6.89],[.51,.55,.41],0x418bbd)
  ball([sign*9.43-.12,1.79,7.24],[.19,.113,.087],0xbdebff)
}
sweep([[2.64,11.7,0,.46,.32],[2.99,14.45,.12,.57,.4],[2.56,16.54,.29,.55,.37],[.77,17.87,.67,.52,.34],[-1.87,18.11,1.25,.48,.33],[-4.68,17,1.74,.41,.27],[-6.12,15.42,2.36,.32,.24],[-5.83,14.5,2.41,.015,.01]],strand(0x5c73b5,0x788fca,.42),along=>{
  const root=smooth(along/.18), middle=smooth((along-.18)/.24), tip=smooth((along-.44)/.27)
  return {Head:1-root,Curl:root-middle,CurlMid:middle-tip,CurlSoft:tip}
},48)

const geometry=new Three.BufferGeometry()
geometry.setIndex(indices)
geometry.setAttribute('position', new Three.Float32BufferAttribute(positions,3))
geometry.setAttribute('color', new Three.Float32BufferAttribute(colors,3))
geometry.setAttribute('skinIndex', new Three.Uint16BufferAttribute(joints,4))
geometry.setAttribute('skinWeight', new Three.Float32BufferAttribute(weights,4))
geometry.computeVertexNormals()
geometry.morphTargetsRelative=true
geometry.morphAttributes.position=names.map(name=>{
  const offsets=new Float32Array(positions.length)
  for (const [index,delta] of deltas[name]) offsets.set(delta.map(value=>value*scale),index*3)
  const result=new Three.BufferAttribute(offsets,3)
  result.name=name
  return result
})
const material=new Three.MeshStandardMaterial({vertexColors:true,side:Three.DoubleSide,roughness:.83})
material.name='MioInk'
const mesh = new Three.SkinnedMesh(geometry,material)
mesh.name='MioStudy'
mesh.updateMorphTargets()
scene.add(mesh)
scene.updateMatrixWorld(true)
mesh.bind(new Three.Skeleton(bones))
export {scene,mesh,bones,chains,names}
