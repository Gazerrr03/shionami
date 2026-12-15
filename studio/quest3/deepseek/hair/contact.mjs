import studies from './studies.json' with { type: 'json' }
import { MeshBVH } from 'three-mesh-bvh'
import { BufferGeometry, Float32BufferAttribute, Matrix4, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFile,writeFile } from 'node:fs/promises'
import { Body } from '../../../../src/game/body.ts'
import { DeepSeek } from '../../../../src/game/deepseek.ts'
import { departure, Stroll, Trail } from '../../../../src/game/stroll.ts'
import { join } from 'node:path'

const work=process.argv[2]??'.work/deepseek-strands'
const bytes=await readFile(process.argv[3]??join(work,'DeepSeek-Body-V5.glb'))
const loader=new GLTFLoader()
loader.register(()=>({name:'omit-images',loadMaterial:async()=>new MeshBasicMaterial()}))
const rig=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
const actor=new DeepSeek(rig,{value:0}),body=new Body(actor)
const point=new Vector3(), eye=new Vector3(), id=new Matrix4()
function patch(name, test) {
  const mesh=actor.getObjectByName(name)
  if(!mesh)return
  const src=mesh.geometry, position=src.attributes.position, indices=src.index.array
  const mask=Array.from({length:position.count},(_,i)=>test(point.fromBufferAttribute(position,i)))
  const geometry=new BufferGeometry(), remap=new Map(), tris=[]
  for (let i=0;i<indices.length;i+=3){
    if(!mask[indices[i]]&&!mask[indices[i+1]]&&!mask[indices[i+2]])continue
    for(let j=i;j<i+3;j++){
      const v=indices[j]
      if(!remap.has(v))remap.set(v,remap.size)
      tris.push(remap.get(v))
    }
  }
  const coords=new Float32BufferAttribute(new Float32Array(remap.size*3),3)
  geometry.setIndex(tris)
  geometry.setAttribute('position',coords)
  for(const [v,i] of remap)point.fromBufferAttribute(position,v).toArray(coords.array,i*3)
  geometry.boundsTree=new MeshBVH(geometry)
  return ()=>{
    for (const [v,i] of remap)mesh.getVertexPosition(v,point).toArray(coords.array,i*3)
    geometry.boundsTree.refit()
    geometry.boundingBox=null
    return geometry
  }
}
const collar=patch('Body',p=>p.y>1.08&&Math.abs(p.x)<.28)
const eyes=patch('Face',p=>p.y>1.452&&p.y<1.492&&Math.abs(p.x)>.03&&Math.abs(p.x)<.065&&p.z>.09)
const check=Object.entries({hair:patch('Hairstyle',p=>p.y<1.52),silk:patch('Hair_|_Silk',p=>p.y<1.52)}).filter(([,get])=>get)
const results={}
function sample(test,i) {
  actor.updateMatrixWorld(true)
  const c=collar(), e=eyes()
  const r=results[test]??={count:0,errors:{}}
  r.count++
  for(const [label,get] of check) {
    const geometry=get()
    for(const [name,part] of [['collar',c],['eyes',e]]){
      if (geometry.boundsTree.intersectsGeometry(part,id)) (r.errors[label+'-'+name]??=[]).push(i)
    }
  }
}
for(let i=0;i<60*9;i++){
  const t=i/60
  actor.position.z=Math.min(2.7,Math.max(0,(t-5)*2.5))
  eye.set(t<1.8?0:Math.sin(t*3)*1.05,1.52+Math.sin(t*2.3)*.24,1.4+actor.position.z)
  if(i===65)body.performance.rehearse(studies[2])
  if(i===238)body.performance.rehearse(studies[0])
  body.patted=i>185 && i<220
  body.update(1/60,eye)
  sample('conversation',i)
}
body.relocate()
actor.position.fromArray(departure.partner)
actor.rotation.y=0
eye.fromArray(departure.feet)
eye.y+=1.532
const route=body.gait.stroll=new Stroll()
let wait=0
for(let i=0;i<72*90&&!route.finished;i++) {
  if (route.trail) {eye.fromArray(route.trail.advance(actor.position.toArray()));eye.y+=1.532}
  body.update(1/72,eye,false,undefined,eye.y-1.532)
  if(!(i%6))sample('stroll',i)
  if (route.waiting&&++wait>2.19*72) {
    route.trail=new Trail(route.waiting,actor.position.toArray())
    eye.fromArray(route.waiting)
    eye.y+=1.532
    wait=0
  }
}
await writeFile(join(work,'qa',process.argv[3]?'old-live.json':'live.json'),JSON.stringify(results,null,2))
for(const [test,r] of Object.entries(results)){
 console.log(test,r.count)
 for(const [label,frames] of Object.entries(r.errors)) console.log(label,frames.length,frames.slice(0,10))
 if(!process.argv[3] && Object.keys(r.errors).length) process.exitCode=1
}
if(!route.finished)throw Error('Stroll did not complete')
