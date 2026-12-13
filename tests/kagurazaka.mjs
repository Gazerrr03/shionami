// Canonical full geometry, not the collision sample from the source ZIP.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {surface,levels,shaft} from '../studio/quest3/home/support.mjs'
import {source} from '../scripts/rex/format.mjs'
import {stairSample} from '../src/game/spiral.ts'
import {locations} from '../src/game/home.ts'
import {promenade,departure} from '../src/game/stroll.ts'
import {ground,routeTo,clearLine} from '../src/game/walk.ts'
import {reachable} from '../src/game/landing.ts'
const dir='output/quest3/home/'
const provenance=JSON.parse(readFileSync(dir+'collision.json'))
for(const [file,hash] of Object.entries(provenance.hashes))assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),hash,'stale '+file)
const [old,home]=await Promise.all(['house','quest3/kagurazaka'].map(source))
const preserved=[]
const raw=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
for(const m of old.children){
 if(!/^(Town|Garden|Bay|Furin|Guitar|BlueMug)/.test(m.name))continue
 const o=home.getObjectByName(m.name)
 assert.ok(o,m.name)
 const a=m.geometry,b=o.geometry
 assert.ok(m.matrixWorld.equals(o.matrixWorld))
 assert.ok(raw(a.index.array).equals(raw(b.index.array)))
 for(const key of Object.keys(a.attributes)){
  const src=a.attributes[key],dest=b.attributes[key]
  assert.equal(src.itemSize,dest.itemSize)
  assert.ok(raw(src.array).equals(raw(dest.array)),m.name+' '+key)
 }
 preserved.push(m.name)
}
const {height,wall,ceiling}=await surface()
const result={engine:'CPU geometry queries on decoded WebGL mesh',preserved,flights:[],anchors:{},crossings:{},pairs:0}
const violations=[]
function check(condition,detail){if(!condition)violations.push(detail)}
for(let k=0;k<shaft.treads.length;k++){
 let min=12,dist=0,holes=0,head=0,body=0,sweep=0
 for(let i=0;i<=360;i++){
  const [x,y,z]=stairSample(k,i/360)
  const h=height(x,y,z)
  if(h===null)holes++
  else dist=Math.max(dist,Math.abs(h-y))
  const c=ceiling(x,y,z)
  min=Math.min(min,c)
  if(c<1.77)head++
  if(wall(x,y,z,.22,1.77,.164))body++
  if(wall(x,y,z,.32,1.65,.245))sweep++
 }
 result.flights.push({level:k,steps:shaft.treads[k],samples:361,holes,body,sweep,head,minClearance:min,maxTreadDelta:dist})
 check(!holes&&!sweep&&!body&&!head&&dist<.096,result.flights.at(-1))
}
for(const [key,spot] of Object.entries({...locations,departure})){
 if(spot.feet[2]>5.2)continue
 const hits=[]
 for(const role of ['feet','partner']){
   const [x,y,z]=spot[role]
   const h=height(x,y,z),c=ceiling(x,y,z),obstacle=wall(x,y,z,.22,1.77)
   const skirt=role==='partner'?wall(x,y,z,.29,.982,.21):null
   hits.push({role,x,y,z,floor:h,ceiling:Number.isFinite(c)?c:null,obstacle,skirt})
   check(h!==null&&Math.abs(h-y)<.066&&c>1.77&&!obstacle&&!skirt,{key,...hits.at(-1)})
 }
 result.anchors[key]=hits
}
function trace(name,points,robe=true){
 let bad=0,tight=0,n=0,max=0,min=15
 let sample
 for(let k=1;k<points.length;k++){
   const a=points[k-1],b=points[k]
   const steps=Math.ceil(Math.hypot(b[0]-a[0],b[2]-a[2])/.032)
   let prev=a[1]
   for(let j=1;j<=steps;j++){
    const x=a[0]+(b[0]-a[0])*j/steps,z=a[2]+(b[2]-a[2])*j/steps
    if(z>4.23)continue
    const y=ground(x,z,prev,robe)
    if(y===null){bad++;sample??={x,z,y,prev};continue}
    prev=y;n++
    const floor=height(x,y,z),head=ceiling(x,y,z),high=wall(x,y,z,.215,1.77,.166)
    const cloth=robe&&wall(x,y,z,.273,1.017,.238)
    min=Math.min(min,head)
    if(floor===null||Math.abs(floor-y)>.149||head<1.77||high){bad++;sample??={x,y,z,floor,head,high}}
    if(cloth){tight++;sample??={x,y,z,cloth}}
    if(floor!==null)max=Math.max(max,Math.abs(floor-y))
   }
 }
 const details={name,n,bad,tight,min,max,sample}
 result.crossings[name]=details
 check(!bad&&!tight,details)
}
trace('house to existing yard',[departure.partner,...promenade.flatMap(x=>[...(x.via??[]),x.stop])])
trace('landing to kitchen',[[2.983,2.94,-.73],[3.197,2.94,-1.723],[2.717,2.94,-2.351]])
trace('kitchen to table',[[2.832,2.94,-2.237],[3.22,2.94,-1.483],[3.02,2.94,.422],[2.016,2.94,.852],locations.room.partner])
trace('around table',[[1.255,2.94,.702],[2.39,2.94,.748],[3.622,2.94,.797],[3.72,2.94,1.735],[3.77,2.94,2.267]],false)
trace('balcony',[[-2.082,2.94,1.265],[-2.082,2.94,4.199]])
trace('behind her',[[.131,2.94,.477],[-.702,2.94,1.723],[-1.067,2.94,2.484]],false)
trace('workshop',[[2.934,0,-.933],[2.915,0,-2.324],[.046,0,-2.12],[-2.477,0,-2.082]],false)
for(const a of Object.values(locations))for(const b of Object.values(locations)){
 const path=routeTo(a.partner,b.feet)
 check(!!path,a.label+' to '+b.label)
 if(path)result.pairs++
}
for(const h of levels)for(const other of levels)if(h!==other){
 check(!reachable([2.997,h,-.73],[3.161,other,-.123],[-9,0,4]),'cross-floor')
}
result.violations=violations
writeFileSync(dir+'passage.json',JSON.stringify(result,null,2)+'\n')
console.log('island',preserved.length,'anchors',Object.keys(result.anchors).length,'routes',result.pairs,'faults',violations.length)
for (const error of violations)console.log(JSON.stringify(error,(k,x)=>typeof x==='number'?+x.toFixed(3):x))
if(violations.length)process.exitCode=1
