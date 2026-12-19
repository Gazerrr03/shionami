import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
const [, , source, destination] = process.argv
assert(source && destination, 'Expected V4+ input and V5.1 output paths')
const raw=readFileSync(source)
assert.equal(createHash('sha256').update(raw).digest('hex'),'c48404bab180ce556f02e709a1ad44a0f11520bd86b0936f645c464222090107')
const doc=await io.readBinary(raw),root=doc.getRoot()
const node=name=>root.listNodes().find(n=>n.getName()===name)
const face=node('Face'), mesh=face.getMesh(), p=mesh.listPrimitives()[0]
const names=mesh.getExtras().targetNames.slice(),count=p.getAttribute('POSITION').getCount()
assert.equal(count,13425);assert.equal(names.length,46)
const attrs=Object.fromEntries(p.listSemantics().map(s=>[s,[...p.getAttribute(s).getArray()]]))
const pos=attrs.POSITION,color=attrs.COLOR_0,idx=[],groups={}
const mod={},extras=['Lip.UpperUp','Lip.LowerDown','Lip.Width','Lip.RollUpper','Lip.RollLower','Lip.Press','Teeth.Show','Teeth.Drop','Tongue.Lift','Tongue.Out','Tongue.Curl','Tongue.RestLow','Tongue.Guide']
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
const ramp=(x,lo,hi)=>{const t=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));return t*t*(3-2*t)}
const add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,f)=>a.map(v=>v*f)
const vec=i=>mul(pos.slice(i*3,i*3+3),1e3)
const set=(i,v)=>pos.splice(3*i,3,...mul(v,.001))
const paint=(i,c)=>color.splice(3*i,3,...c)
function delta(n,i,v){(mod[n]??=new Map()).set(i,mul(v,.001))}
function vertex(v,c){
 const j=pos.length/3
 pos.push(...mul(v,.001));color.push(...c);attrs.NORMAL.push(0,0,1)
 for(const att of ['JOINTS_0','WEIGHTS_0'])attrs[att].push(...attrs[att].slice(4146*4,4146*4+4))
 return j
}
function quad(a,b,c,d){idx.push(a,b,c,a,c,d)}
const old=p.getIndices().getArray()
for(let i=0;i<old.length;i+=3){
 const a=old.slice(i,i+3)
 if(!a.some(v=>v>=4188&&v<4308))idx.push(...a)
}
// Sculpt the 120 former paint samples into a flared cup. Four concentric sections:
// the mobile lip edge, a rounded chamber around both arches, a rear loop and a deep cap.
groups.cavity=[4188,4308]
for(let k=0;k<42;k++){
 const a=k*Math.PI/21,x=Math.sign(Math.cos(a))*Math.abs(Math.cos(a))**.65
 const y=Math.sign(Math.sin(a))*Math.abs(Math.sin(a))**.66
 const X=(y>0?20.9:20.9+y*1.8)*x, Y=1421+(y>0?11.6:22.9)*y
 const Z=(y>0?96.7:91.35)-(.019*X*X)-Math.max(0,-y)*1.96
 set(4188+k,[X,Y,Z])
 set(4230+k,[X*.97,1417+(Y-1417)*.98,73-2*y])
 paint(4188+k,mix([.41,.078,.093],[.144,.022,.046],.5+.5*y))
 paint(4230+k,mix([.353,.064,.078],[.132,.018,.038],.5+.5*y))
 const n=(k+1)%42
 quad(4188+k,4188+n,4230+n,4230+k)
}
for(let i=0;i<36;i++){
 const a=i*Math.PI/18
 set(4272+i,[11*Math.cos(a),1415+10*Math.sin(a),67]);paint(4272+i,mix([.313,.054,.075],[.147,.021,.047],.5+.5*Math.sin(a)))
}
for(let i=0,j=0;i<42||j<36;){
 const u=4230+i%42,v=4272+j%36
 if((i+1)*36<=(j+1)*42){idx.push(u,4230+(i+1)%42,v);i++}
 else {idx.push(u,4272+(j+1)%36,v);j++}
}
for(let i=2;i<36;i++)idx.push(4272,4272+i-1,4272+i)
// Sculpt independent controls through the nine lip support loops.
const band=[0,.085,.23,.42,.6,.773,.9,.974,1]
for(let r=1;r<=8;r++)for(let k=0;k<42;k++){
 const v=3810+42*r+k, upper=k<=21,u=Math.cos(k*Math.PI/21), s=Math.max(0,1-u*u)
 const w=band[r], lift=s**.84, pull=s**.95
 const put=(key,xyz)=>delta('Lip.'+key,v,mul(xyz,w))
 put('Width',[3.45*u,0,-.78*u*u])
 put('UpperUp',upper?[0,3.65*lift,.72*lift]:[0,0,0])
 put('LowerDown',upper?[0,0,0]:[0,-4.25*pull,-.98*pull])
 put('RollUpper',upper?[0,-.105*lift,-.38*lift]:[0,0,0])
 put('RollLower',upper?[0,0,0]:[0,.105*lift,-.36*lift])
 put('Press',[0,(upper?-.332:.332)*s,-.13*s])
}
// The lower-lip glint follows the lower vermilion. V4+ already carries its legacy targets.
for(let i=13356;i<=13388;i++){pos[3*i+2]+=.00042;
 const t=1-(vec(i)[0]/16)**2
 delta('Lip.LowerDown',i,[0,-3.25*t,-.75*t]);delta('Lip.RollLower',i,[0,.09*t,-.29*t])
 delta('Lip.Press',i,[0,.21*t,-.23*t]);delta('Lip.Width',i,[.19*vec(i)[0],0,0])
}
// Short dark inner edge. The aperture stays open, so teeth and tongue can appear through it.
const cuff=pos.length/3
groups.cuff=[cuff,cuff+42]
for(let k=0;k<42;k++){
 const i=4146+k,j=vertex(add(vec(i),[0,0,-.72]),[.227,.04,.054])
 const m=(k+1)%42
 quad(i,4146+m,cuff+m,j);quad(j,cuff+m,4188+m,4188+k)
 for(const n of extras.slice(0,6))mod[n].set(j,mod[n].get(i))
}
// Rounded dental arches. Smooth enamel, no individual tooth seams.
for(const upper of [true,false]){
 const start=pos.length/3, seg=36, rings=8
 for(let j=0;j<=seg;j++){
   const x=2*j/seg-1,a=x*Math.PI*.5,h=upper?1:-1
   for(let k=0;k<rings;k++){
     const [back,dy,shade]=[[.62,0,.77],[.13,.17,1],[0,.42,1],[0,1.85,.98],[.14,upper?6.6:3.15,.85],[.52,upper?7.15:3.9,.61],[1.31,upper?6.8:3.6,.47],[1.38,.48,.58]][k]
     const X=(upper?17.45:15.6)*Math.sin(a)
     const edge=Math.abs(Math.sin(a))
     const y=(upper?1421.95:1419.23)+(upper?1.21:.42)*edge**2+h*dy*(upper?1-.56*x*x:1)+(upper?1.48:-.57)*edge**5
     const z=(upper?94.45:92.85)-(upper?8.85:7.9)*(1-Math.cos(a))-back
     // Paint a cool root shadow and let the lateral enamel disappear into the cheek.
     const light=upper?[1,.922,.845]:[.85,.63,.60]
     const base=mix([.53,.28,.315],light,Math.max(0,1-.72*ramp(dy,1.1,4.1)-.31*(1-shade)))
     const v=vertex([X,y,z],mix(base,[.213,.034,.055],ramp(edge,.42,.975)**1.35))
     if(upper)delta('Teeth.Show',v,[0,-2.62*(1-.32*x*x),-.44])
     else delta('Teeth.Drop',v,[0,-13.95,-4.9])
     if(j){const b=start+j*rings+(k+1)%rings;quad(v-rings,v,b,b-rings)}
   }
 }
 for(const first of [start,start+seg*rings])for(let k=2;k<rings;k++)idx.push(first,first+k-1,first+k)
 groups[upper?'upper':'lower']=[start,pos.length/3]
}
// A single closed tongue with a wide root and rounded tip. Sculpt each lengthwise section.
// At rest it sits behind both arches. The protrusion passes through their gap.
const start=pos.length/3,sections=20,around=24
for(let j=0;j<=sections;j++){
 const t=j/sections, s=Math.sin(Math.PI*(t*.975+.0125))**.47
 const xRadius=11.85*s*(1-.18*t),yRadius=3.48*s, baseY=1412.6-.7*t+.35*Math.sin(Math.PI*t)
 for(let k=0;k<around;k++){
   const a=k*2*Math.PI/around, x=Math.sin(a),y=Math.cos(a)
   // Deep lower body, broad upper plane and a narrow guide pose for passing the incisors.
   const guide=[x*xRadius,baseY+y*yRadius-2.65*s*Math.max(0,-y)**1.3*(1-ramp(t,.55,.82)),74.4+12.35*t]
   const point=[x*14.0*s*(1-.016*y),1408.72+.48*s+7.13*y*s,74.4+12.35*t]
   // Soft shadow beneath the dental arch and a lit forward plane.
   const light=(.41+.59*ramp(t,.28,.87))*(.72+.28*ramp(y,-.96,.44))*(1-.25*ramp(Math.abs(x),.56,.98))
   const c=mix([.32,.051,.075],[1,.314,.315],light)
   const v=vertex(point,c)
   delta('Tongue.Guide',v,add(guide,mul(point,-1)))
   delta('Tongue.Lift',v,[0,4.5*(.64+.36*t),.15*t])
   delta('Tongue.RestLow',v,[0,-5.25*(.4+.6*t),-1.9*t])
   delta('Tongue.Curl',v,[0,4.6*t**3,-1.15*t**3])
   const extended=[x*(7.5*s+1.16*ramp(t,.68,.94)*s),1416.45+.4*Math.sin(t*Math.PI)-5.4*t**8+y*2.57*s,74.4+35.6*t]
   delta('Tongue.Out',v,add(extended,mul(point,-1)))
   if(j){const b=start+j*around+(k+1)%around;quad(v-around,v,b,b-around)}
 }
}
for(const first of [start,start+sections*around])for(let k=2;k<around;k++)idx.push(first,first+k-1,first+k)
groups.tongue=[start,pos.length/3]
for(const [n,a] of Object.entries(attrs)){
 const attr=p.getAttribute(n)
 attr.setArray(new (attr.getArray().constructor)(a))
}
p.getIndices().setArray(new Uint16Array(idx))
const total=pos.length/3
for(const [ti,target] of p.listTargets().entries()){
 const att=target.getAttribute('POSITION'),buf=new Float32Array(3*total)
 buf.set(att.getArray());buf.fill(0,4188*3,4308*3);buf.copyWithin(3*cuff,4146*3,4188*3)
 // Transport the small glint rigidly instead of shearing its edges.
 for(let k=0;k<3;k++){
   let v=0
   for(let j=13356;j<13389;j++)v+=buf[3*j+k]/33
   for(let j=13356;j<13389;j++)buf[3*j+k]=v
 }
 // Keep the upper teeth behind rounded vowels. A separate smile can expose them again.
 const tuck=names[ti]==='Lip.Round'?6.68:names[ti]==='Lip.Open.Tall'?.74:0
 if(tuck)for(let j=groups.upper[0];j<groups.upper[1];j++){
   const x=vec(j)[0]/17.45
   buf[3*j+1]=.001*tuck*(1-.85*x*x)*(1-.62*ramp(vec(j)[1],1422,1429))
 }
 att.setArray(buf)
}
function extend(o,more,values){
 const m=o.getMesh(),prim=m.listPrimitives()[0], keys=m.getExtras().targetNames.slice(), before=keys.length
 for(const name of more){
  const array=new Float32Array(prim.getAttribute('POSITION').getCount()*3)
  for(const [i,v] of values[name])array.set(v,i*3)
  const attr=doc.createAccessor().setBuffer(root.listBuffers()[0]).setType('VEC3').setArray(array).setSparse(true)
  prim.addTarget(doc.createPrimitiveTarget(name).setAttribute('POSITION',attr));keys.push(name)
 }
 m.setExtras({...m.getExtras(),targetNames:keys}).setWeights([...m.getWeights(),...Array(more.length).fill(0)])
 if(o.getWeights().length)o.setWeights([...o.getWeights(),...Array(more.length).fill(0)])
 for(const anim of root.listAnimations())for(const ch of anim.listChannels()){
  if(ch.getTargetNode()!==o||ch.getTargetPath()!=='weights')continue
  const att=ch.getSampler().getOutput(),src=att.getArray(),dst=new Float32Array(src.length/before*keys.length)
  for(let j=0;j<src.length/before;j++)dst.set(src.subarray(j*before,(j+1)*before),j*keys.length)
  att.setArray(dst)
 }
}
extend(face,extras,mod)
mesh.setExtras({...mesh.getExtras(),mouthV5:groups})
const line=node('Head | Line'), lp=line.getMesh().listPrimitives()[0].getAttribute('POSITION').getArray()
const sync=Object.fromEntries(extras.slice(0,6).map(k=>[k,new Map()]))
for(let i=15508;i<16600;i++){
 let closest=null,dist=Infinity
 for(let j=3810;j<4188;j++){
  let dd=0
  for(let q=0;q<3;q++)dd+=(pos[3*j+q]-lp[3*i+q])**2
  if(dd<dist){dist=dd;closest=j}
 }
 for(const n in sync)if(mod[n].has(closest))sync[n].set(i,mod[n].get(closest))
}
extend(line,Object.keys(sync),sync)
// The inverted outline hull used to draw black spurs inside the cheek
// when that surface folded away. Its lip area is inked by the aperture itself.
const hull=line.getMesh().listPrimitives()[0].getIndices()
const ids=hull.getArray(), keep=[]
for(let k=0;k<ids.length;k+=3){
 const tri=ids.slice(k,k+3)
 if(!tri.every(i=>i>=15508&&i<16600))keep.push(...tri)
}
hull.setArray(new Uint16Array(keep))
// Ease the outline thickness away on the inner muzzle. The chin, nose and outer jaw
// retain the original ink weight. The inverted shell normals point into the face.
const normals=line.getMesh().listPrimitives()[0].getAttribute('NORMAL').getArray()
for(let j=0;j<lp.length;j+=3){
 const dx=Math.abs(lp[j]*1e3),dy=Math.abs(lp[j+1]*1e3-1420)
 if(dx>=51||dy>=28||lp[j+2]<.069)continue
 const thin=(1-ramp(dx,35,51))*(1-ramp(dy,13,28))
 for(let k=0;k<3;k++)lp[j+k]+=.00093*normals[j+k]*thin
}
await io.write(destination,doc)
console.log({total,groups,extras})
