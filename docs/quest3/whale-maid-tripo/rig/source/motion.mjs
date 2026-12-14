import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import * as Three from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { VRMSpringBoneLoaderPlugin } from '@pixiv/three-vrm'
import validator from 'gltf-validator'
import { scene, mesh, bones, chains, names } from './head.mjs'

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result=await blob.arrayBuffer()
    this.onloadend()
  }
}
const output = filename => new URL('../'+filename,import.meta.url)
const radians = Three.MathUtils.degToRad
const smooth = Three.MathUtils.smoothstep
const drivers=['Head','FinL','FinR','Curl']
const fps=60, duration=6
const times=Array.from({length:duration*fps+1},(_,frame)=>frame/fps)
function performanceAt(time) {
  const window=(start,peak,hold,end)=>smooth(time,start,peak)-smooth(time,hold,end)
  const solo=window(.22,.43,.71,1.04)
  const answer=window(1.13,1.34,1.61,1.93)
  const lift=window(2.07,2.25,2.45,2.74)
  const shy=window(2.52,3.09,3.98,4.67)
  const glance=window(2.49,2.68,3.86,4.09)
  const smile=window(3.88,4.34,5.18,5.87)
  const blink=window(1.89,1.957,2.006,2.114)+window(3.75,3.833,3.89,4.008)+window(5.327,5.4,5.45,5.56)
  const round=window(2.09,2.24,2.39,2.62)+.36*window(4.51,4.6,4.66,4.79)
  const open=.47*window(4.35,4.44,4.5,4.63)+.56*window(4.74,4.84,4.89,5.04)
  const nod=window(4.53,4.74,4.78,5.12)
  const pose={
    Head:[9*shy-3*lift+4*nod,-16*shy+6*smile,-4*shy+3*smile],
    FinL:[0,0,27*solo+15*lift-18*shy+8*smile],
    FinR:[0,0,-27*answer-13*lift+21*shy-7*smile],
    Curl:[0,0,-13*lift+11*window(2.52,2.73,2.78,3.03)-6*shy+6*nod]
  }
  const shape={blink,avert:glance*(1-blink),bashful:shy,blush:window(2.65,3.19,4.76,5.65),smile,aa:open,oh:round}
  return {pose,shape}
}

function clipFor(traces, expressions) {
  const tracks=Object.entries(traces).map(([name,values])=>new Three.QuaternionKeyframeTrack(name+'.quaternion',times,values))
  tracks.push(new Three.NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',times,expressions))
  return new Three.AnimationClip('Mio_Reaction',duration,tracks)
}
function exporter(withSprings) {
  const writer = new GLTFExporter()
  if (withSprings) writer.register(target=>({
    afterParse(){
      target.extensionsUsed.VRMC_springBone=true
      target.json.extensions={VRMC_springBone:{specVersion:'1.0',springs:chains.map(([jointNames,stiffness,dragForce])=>({
        name:jointNames[0],joints:jointNames.map(name=>({node:target.nodeMap.get(bones.find(bone=>bone.name===name)),stiffness,dragForce,gravityPower:0,hitRadius:.003}))
      }))}}
    }
  }))
  return writer
}
async function save(filename,clip,withSprings) {
  const data=await exporter(withSprings).parseAsync(scene,{binary:true,animations:[clip],trs:true})
  const result=await validator.validateBytes(new Uint8Array(data),{maxIssues:15})
  console.log(filename,result.issues.numErrors,'errors,',result.issues.numWarnings,'warnings',result.issues.messages.slice(0,3))
  assert.equal(result.issues.numErrors,0)
  assert.equal(result.issues.numWarnings,0)
  await writeFile(output(filename),new Uint8Array(data))
  return data
}
const driverTraces=Object.fromEntries(drivers.map(name=>[name,[]]))
const expressions=[]
for(const time of times){
  const {pose,shape}=performanceAt(time)
  for(const name of drivers) {
    const rotation=new Three.Quaternion().setFromEuler(new Three.Euler(...pose[name].map(radians)))
    driverTraces[name].push(...rotation.toArray())
  }
  expressions.push(...names.map(name=>shape[name]))
}
const live=await save('Mio-live.glb',clipFor(driverTraces,expressions),true)
const loader=new GLTFLoader().register(parser=>new VRMSpringBoneLoaderPlugin(parser))
const parsed=await loader.parseAsync(live,'')
const springs=parsed.userData.vrmSpringBoneManager
parsed.scene.updateMatrixWorld(true)
springs.setInitState()
const model=parsed.scene.getObjectByName('MioStudy')
const getBone=name=>parsed.scene.getObjectByName(name)
const skinned=[]
parsed.scene.traverse(node=>{ if(node.isSkinnedMesh) skinned.push(node.name) })
assert.deepEqual(skinned,['MioStudy'])
assert.equal(springs.joints.size,8)
assert.equal(model.skeleton.bones.length,18)
assert.deepEqual(Object.keys(model.morphTargetDictionary),names)
const motion=new Three.AnimationMixer(parsed.scene)
motion.clipAction(parsed.animations[0]).setLoop(Three.LoopOnce,1).play().clampWhenFinished=true
const allNames=[...drivers,...Array.from(springs.joints,joint=>joint.bone.name)]
const recorded=Object.fromEntries(allNames.map(name=>[name,[]]))
const stats={skinnedMeshes:skinned.length,vertices:model.geometry.attributes.position.count,triangles:model.geometry.index.count/3,bones:model.skeleton.bones.length,expressions:names,springs:chains.length,simulatedJoints:springs.joints.size,fps,duration}
const samplePoints={}
const vertices=model.geometry.attributes.position
const baseline=(name,axis,direction)=>{
  const slot=model.skeleton.bones.indexOf(getBone(name))
  let best=-Infinity, chosen=-1
  for(let index=0;index<vertices.count;index++) {
    const score=vertices.getComponent(index,axis)*direction
    if (model.geometry.attributes.skinIndex.getX(index)===slot && model.geometry.attributes.skinWeight.getX(index)>.99 && score>best) {
      best=score
      chosen=index
    }
  }
  assert(chosen>=0)
  samplePoints[name]=chosen
}
baseline('FinSoftL',0,1);baseline('FinSoftR',0,-1);baseline('CurlSoft',0,-1);baseline('LockMidL',1,-1);baseline('Head',1,1)
const samples=[]
const deflection={}
for (const time of times) {
  motion.setTime(time)
  parsed.scene.updateMatrixWorld(true)
  springs.update(time===0?0:1/fps)
  parsed.scene.updateMatrixWorld(true)
  model.skeleton.update()
  const row={}
  for(const name of allNames) recorded[name].push(...getBone(name).quaternion.toArray())
  for (const joint of springs.joints) {
    const angle=joint.bone.quaternion.angleTo(new Three.Quaternion())
    deflection[joint.bone.name]=Math.max(deflection[joint.bone.name]||0,Three.MathUtils.radToDeg(angle))
  }
  for (const [name,index] of Object.entries(samplePoints)) {
    const location=model.getVertexPosition(index,new Three.Vector3())
    row[name]=getBone('Head').worldToLocal(model.localToWorld(location)).multiplyScalar(1000)
  }
  samples.push(row)
}
const peak=(name,start,end)=>Math.max(...samples.slice(Math.round(start*fps),Math.round(end*fps)+1).map(row=>row[name].distanceTo(samples[0][name])))
const round=value=>Number(value.toFixed(3))
stats.springPeakDegrees=Object.fromEntries(Object.entries(deflection).map(([name,value])=>[name,round(value)]))
assert(Object.values(deflection).every(value=>value>.1&&value<60))
stats.displacementMmInHeadSpace={}
for(const [label,start,end] of [['leftOnly',.22,1.03],['rightOnly',1.32,1.92],['shy',2.51,4.54],['settled',5.95,6]]){
  stats.displacementMmInHeadSpace[label]=Object.fromEntries(Object.keys(samplePoints).map(name=>[name,round(peak(name,start,end))]))
}
console.log(JSON.stringify(stats,null,2))
assert(peak('FinSoftL',.22,1.03)>10 && peak('FinSoftR',.22,1.03)<.1)
assert(peak('FinSoftR',1.32,1.92)>10 && peak('FinSoftL',1.32,1.92)<1)
assert(peak('CurlSoft',2.51,4.54)>3 && peak('Head',2.51,4.54)<.1)
assert(Math.max(...Object.keys(samplePoints).map(name=>peak(name,5.95,6)))<1)
const baked=await save('Mio-baked.glb',clipFor(recorded,expressions),false)
const reloaded=await new GLTFLoader().parseAsync(baked,'')
const replay=new Three.AnimationMixer(reloaded.scene)
replay.clipAction(reloaded.animations[0]).setLoop(Three.LoopOnce,1).play().clampWhenFinished=true
const skin=reloaded.scene.getObjectByName('MioStudy')
const head=reloaded.scene.getObjectByName('Head')
let maximumError=0
for(const [index,time] of times.entries()) {
  replay.setTime(time)
  reloaded.scene.updateMatrixWorld(true)
  skin.skeleton.update()
  for (const [name,vertexIndex] of Object.entries(samplePoints)) {
    const where=head.worldToLocal(skin.localToWorld(skin.getVertexPosition(vertexIndex,new Three.Vector3()))).multiplyScalar(1000)
    maximumError=Math.max(maximumError,where.distanceTo(samples[index][name]))
  }
}
stats.replayPeakErrorMm=maximumError
assert(maximumError<.01)
await writeFile(output('measurements.json'),JSON.stringify(stats,null,2)+'\n')
