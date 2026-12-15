import studies from './studies.json' with { type: 'json' }
import { readFile,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { AnimationMixer, LoopOnce, Vector3, MeshBasicMaterial } from 'three'
import { deinterleaveAttribute } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DeepSeek } from '../../../../src/game/deepseek.ts'
import { Body } from '../../../../src/game/body.ts'

const work = process.argv[2] ?? '.work/deepseek-strands'
const loader = new GLTFLoader()
loader.register(()=>({name:'skip-pixels',loadMaterial:async()=>new MeshBasicMaterial()}))
async function load(path) {
  const data=await readFile(path)
  const asset=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  asset.sha256=createHash('sha256').update(data).digest('hex')
  return asset
}
const old=await load('output/quest3/deepseek/tripo/assembled/DeepSeek.glb')
const rig=await load(join(work,'DeepSeek-Body-V5.glb'))
const sha = a=>createHash("sha256").update(a).digest("hex")
const unpack = attr=>(attr.isInterleavedBufferAttribute ? deinterleaveAttribute(attr) : attr).array
const report={old:old.sha256,current:rig.sha256}
const boneNames = asset=>asset.scene.getObjectByName('Face').skeleton.bones.map(b=>b.name)
assert.equal(boneNames(rig).length,111)
assert.equal(new Set(boneNames(rig)).size,111)
const a=boneNames(old), b=boneNames(rig)
for (const name of ['Body','Body_|_Line','Tail','Tail_|_Line','Face','Head_|_Line']) {
  const [base,next]=[old,rig].map(asset=>asset.scene.getObjectByName(name))
  assert.equal(sha(base.geometry.index.array),sha(next.geometry.index.array),name)
  for(const key of Object.keys(base.geometry.attributes)) {
    const before=unpack(base.geometry.attributes[key]), after=unpack(next.geometry.attributes[key])
    if(key!=='skinIndex') assert.equal(sha(before),sha(after),name+'/'+key)
    else for(let i=0;i<before.length;i++)
      if(base.geometry.attributes.skinWeight.getComponent(i>>2,i%4)) assert.equal(a[before[i]],b[after[i]],name+'/'+i)
  }
  assert.deepEqual(base.morphTargetDictionary,next.morphTargetDictionary)
  for (const [k,attr] of (base.geometry.morphAttributes.position ?? []).entries())
    assert.equal(sha(attr.array),sha(next.geometry.morphAttributes.position[k].array))
}
for (const [i,clip] of old.animations.entries()) {
  const tracks=new Map(rig.animations[i].tracks.map(t=>[t.name,t]))
  for (const t of clip.tracks){
    const other=tracks.get(t.name)
    assert.equal(t.values.length,other.values.length,t.name)
    for(let k=0;k<t.values.length;k++)
      assert(Math.abs(t.values[k]-other.values[k])<1e-5,t.name+' value '+k)
  }
}
function tips(asset) {
  const mesh=asset.scene.getObjectByName('Hairstyle')
  const p=mesh.geometry.attributes.position
  const pts=[[],[]], spread=[]
  for(let i=0;i<p.count;i++) {
    if(p.getY(i)<1.16 && p.getZ(i)<-.06 && Math.abs(p.getX(i))>.038) pts[Number(p.getX(i)>0)].push(i)
  }
  const mixer=new AnimationMixer(asset.scene)
  const run=mixer.clipAction(asset.animations.find(c=>c.name==='DeepSeek | Run'))
  run.setLoop(LoopOnce,1).play()
  const v=new Vector3()
  for(let i=0;i<108;i++) {
    mixer.setTime(i/24)
    asset.scene.updateMatrixWorld(true)
    const [l,r]=pts.map(ids=>ids.reduce((m,id)=>m.add(mesh.getVertexPosition(id,v)),new Vector3()).divideScalar(ids.length))
    spread.push(l.distanceTo(r)*1000)
  }
  mixer.stopAllAction()
  return {minMm:Math.min(...spread),maxMm:Math.max(...spread),variationMm:Math.max(...spread)-Math.min(...spread)}
}
report.runOld=tips(old)
report.runNew=tips(rig)
assert(report.runNew.variationMm>4 && report.runOld.variationMm<.01)
const actor=new DeepSeek(rig,{value:0}), body=new Body(actor)
const viewer=new Vector3(0,1.5,1.7)
const q=name=>actor.bones[name].quaternion.clone()
const wake=q('Wake5')
const increments=[]
let peak=0
for(let i=0;i<480;i++) {
  actor.position.z+=i>59&&i<146?2.5/60:0
  viewer.set(i>190&&i<245?.96:0,1.52,actor.position.z+1.65)
  if(i===256) body.performance.rehearse(studies[0])
  if(i===269) body.performance.release()
  body.patted=i>310&&i<345
  body.update(1/60,viewer)
  actor.updateMatrixWorld(true)
  for(const bone of Object.values(actor.bones))assert(bone.matrixWorld.elements.every(Number.isFinite))
  peak=Math.max(peak,q('Wake5').angleTo(wake))
  if([50,140,147,156,184,228,258,340,479].includes(i))
    increments.push({frame:i,delta:q('Wake5').angleTo(wake)})
}
report.live={peak,increments}
assert(peak>.1)
assert(increments[4].delta < increments[1].delta*.4)
await writeFile(join(work,'qa/rig.json'),JSON.stringify(report,null,2))
console.log(report)
