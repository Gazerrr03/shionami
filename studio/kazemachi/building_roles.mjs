// Sample moving hardware and a swivel-wheel stretcher against the published
// walk geometry. A rejected sample retains its parcel / pose for inspection.
import {readFileSync,writeFileSync} from 'node:fs'
import {cityWalk,entrance} from '../engine/city-walk.mjs'
import {cityMotion} from '../engine/city-motion.mjs'
import {houseViews,canReadShelf,shelfView} from '../engine/city-keepsakes.mjs'
const [dir='.work/kaze/town',dest]=process.argv.slice(2)
const load=k=>JSON.parse(readFileSync(dir+'/'+k+'.json'))
const world=load('world'),nav=load('navigation'),walk=cityWalk(world,nav)
const motion=cityMotion(world)
const report={revision:load('map').revision,counts:{},failures:[],tracks:[],photos:houseViews(world,walk)}
const {counts,failures,tracks}=report
const check=(k,id,ok,detail)=>{
  const v=counts[k]??=[0,0]
  v[1]++
  if(ok)v[0]++
  else failures.push([k,id,detail])
}
const homes=new Set(world.houses.map(h=>h.id))
const byLot=new Map(world.houses.filter(h=>h.use==='home').map(h=>[h.id,h]))
const veranda=new Map()
for(const h of byLot.values()){
  const {position:p,target:q}=shelfView(h)
  const dx=q[0]-p[0],dz=q[2]-p[2],d=Math.hypot(dx,dz,q[1]-p[1]-1.61)
  const at=walk.address(p[0],p[2])
  const read=k=>canReadShelf(at,p,{x:k*dx/d,z:k*dz/d},walk,world.keepsakes[at?.id])
  check('life/read',h.id,at?.id===h.id&&read(1)&&!read(-1))
}
for(const r of world.instances){
  const [id,x,y,z,a,s,,,layer,lot,tag]=r
  if(!homes.has(lot)||!tag.startsWith('slide')&&!tag.startsWith('partition'))continue
  if(id==='panel/veranda'){
    const key=lot+'/'+z
    if(!veranda.has(key))veranda.set(key,[])
    veranda.get(key).push(r)
  }
  const h=byLot.get(lot)
  if(h&&z-h.origin[2]<.51){
    const v=tag.startsWith('slide')?1.08:-.72
    const X=x-v*Math.sin(a),Y=y+v*Math.cos(a),H=walk.ground(X,-Y,z)
    if(H!=null&&Math.abs(H-z)<.22){
      const at=walk.address(X,-Y)
      const look={x:(x-X)/Math.abs(v),z:(Y-y)/Math.abs(v)}
      check('life/door-prompt',lot,!canReadShelf(at,[X,H,-Y],look,walk,world.keepsakes[at?.id]),id)
    }
  }
  const actuate=motion.bind(r)
  const delta=tag.startsWith('slide')?s*1.54*(tag.endsWith('#right')?1:-1):Number(tag.split('#')[1])
  let last=0,ok=true
  for(let i=0;i<110;i++){
    const v=actuate(i/120,i<36?[x,z,-y]:[x+5,z,-y],1/120)
    const t=((v[0]-x)*Math.cos(a)+(v[1]-y)*Math.sin(a))/delta
    if(Math.abs((v[0]-x)*Math.sin(a)-(v[1]-y)*Math.cos(a))>1e-5||Math.abs(v[2]-z)>1e-5||
       t<-1e-5||t>1.00001||(i<36?t<last-1e-5:t>last+1e-5)||(i===35&&t<.99999))ok=false
    last=t
  }
  check('A01/'+(layer==='doors'?'street':'partition'),lot,ok&&last<.0001,id)
}
// Reconstruct expected doorways from the shell, including stores that
// otherwise have no leaves to exercise in the motion loop above.
for(const h of world.houses){
  if(!h.terrace||!byLot.has(h.id)&&!h.staffWC)continue
  for(let floor=1;floor<h.levels;floor++){
    const z=h.origin[2]+floor*3.04+.12
    const rows=veranda.get(h.id+'/'+Number(z.toFixed(4)))??[]
    check('A01/veranda-pair',h.id,rows.length===2,floor)
  }
}
for(const [key,rows] of veranda){
  if(rows.length!==2)continue
  const [left,right]=rows.toSorted((u,v)=>Number(u[10].split('#')[1])-Number(v[10].split('#')[1]))
  const [,,,z,a]=left,c=Math.cos(a),s=Math.sin(a)
  const x=(left[1]+right[1])/2,y=(left[2]+right[2])/2
  for(const side of [-1,1])for(const edge of [-1,1])for(const speed of [3.2,6.5]){
    const at=v=>{
      const u=edge*(.17+.32*v)
      return [x+c*u-s*side*v,z,-y-s*u-c*side*v]
    }
    const start=at(1.05),g=walk.ground(start[0],start[2],z)
    if(g==null||Math.abs(g-z)>.15){report.blockedStarts=(report.blockedStarts??0)+1;continue}
    let feet=[start[0],g,start[2]],clear=true,arrived=true
    const acts=rows.map(row=>motion.bind(row)),dt=1/60
    const step=speed*dt/Math.hypot(1,.32)
    for(let k=0;k<=Math.ceil(1.32/step);k++){
      const v=1.05-k*step,p=at(v)
      feet=walk.move(feet,p[0]-feet[0],p[2]-feet[2])
      if(Math.hypot(feet[0]-p[0],feet[2]-p[2])>.005){arrived=false;break}
      const offsets=acts.map((act,i)=>{
        const q=act(0,feet,dt),r=rows[i]
        const u=(feet[0]-q[0])*c-(feet[2]+q[1])*s
        const bounds=world.meshes[r[0]][4]
        const dx=Math.max(bounds[0]*r[5]-u,u-bounds[3]*r[5],0)
        const dy=Math.max(bounds[1]*r[6]-v*side,v*side-bounds[4]*r[6],0)
        if(Math.hypot(dx,dy)<.184)clear=false
        return (q[0]-r[1])*c+(q[1]-r[2])*s
      })
      if(Math.abs(offsets[0]+offsets[1])>.001)clear=false
    }
    check('A01/oblique-'+speed,key,clear&&arrived,{side,edge,arrived})
  }
}
for(const v of report.photos){
  const [x,z,y]=v.position
  check('life/photo',v.id,Math.abs(walk.ground(x,y,z)-z)<.02)
}
const clinic=world.precincts.find(h=>h.kind==='clinic')
const C=Math.cos(clinic.yaw),S=Math.sin(clinic.yaw)
const spot=(x,y,i)=>[clinic.center[0]+C*x-S*y,clinic.center[2]+.121+i*3.816,-clinic.center[1]-S*x-C*y]
// The 2.05 m x 0.78 m cart is covered by overlapping samples, including
// four corner probes. Each sample advances through the engine in both
// directions. At a change of heading rotate in place before translating.
function carry(way,i,role){
  const probes=[]
  for(let j=-4;j<=4;j++)for(let k=-1;k<=1;k++)probes.push([j*.21,k*.205])
  const track=[]
  for(let j=1;j<way.length;j++){
    const a=way[j-1],b=way[j]
    const steps=Math.ceil((Math.hypot(b[0]-a[0],b[1]-a[1])+Math.abs(b[2]-a[2])*1.6)/.049)
    for(let k=0;k<=steps;k++)track.push(a.map((x,n)=>x+(b[n]-x)*k/steps))
  }
  tracks.push({role,level:i,path:way})
  for(const [u,v] of probes){
    let prev
    for(const [x,y,q] of [...track,...track.toReversed()]){
      const a=q*Math.PI/2
      const p=spot(x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a),i)
      const g=walk.ground(p[0],p[2],p[1])
      const next=prev?walk.move(prev,p[0]-prev[0],p[2]-prev[2]):p
      if(g==null||Math.abs(g-p[1])>.16||Math.hypot(p[0]-next[0],p[2]-next[2])>.002){
        check('P03/'+role,i,false,{u,v,x,y,q,blocker:walk.obstruction(...p)?.id})
        return
      }
      prev=next
    }
  }
  check('P03/'+role,i,true)
}
carry([[17.831,-1,1],[17.831,3,1],[17.831,6.148,1],[17.831,6.148,0],
  [12.503,6.148,0],[12.503,6.148,1],[12.503,11.836,1],[12.503,11.836,0],[15.38,12.02,0]],0,'bed-lift')
for(const f of [1,2])carry([[15.38,12.02,0],[11.926,12.02,0],[11.926,10.117,0],[7.096,9.812,0],[7.096,9.812,1],
 [7.096,6.026,1],[6.861,5.01,1],[6.861,4.011,1],[6.861,2.281,1]],f,'bed-ward')
for(const h of world.houses)if(h.use==='home'){
 const p=world.plans[h.id]
 const kitchen=p.uses.filter(x=>x[0]==='sink'||x[0]==='cook').map(x=>x[2])
 const distance=Math.hypot(...kitchen[0].map((x,i)=>x-kitchen[1][i]))
 check('life/cooks',h.id,distance>.60,distance)
 const entry=entrance(h,0,-3.62),hall=entrance(h,0,-2.29)
 const tile=walk.ground(entry[0],entry[2],entry[1]),deck=walk.ground(hall[0],hall[2],hall[1])
 check('life/doma',h.id,deck>tile+.002&&deck-tile<=.095,deck-tile)
}
console.log(counts,failures.length,failures.slice(0,4))
if(dest)writeFileSync(dest,JSON.stringify(report))
if(failures.length&&process.argv.includes('--strict'))process.exitCode=1
