model.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false})
const mix=new T.AnimationMixer(model), fixed=[]
model.traverse(o=>{if(o.isBone||o.morphTargetInfluences)fixed.push([o,o.quaternion.clone(),o.morphTargetInfluences?.slice()])})
renderer.setSize(720,816,false)
const hh=935/4240,ww=hh*720/816
Object.assign(camera,{left:-ww/2,right:ww/2,top:hh/2,bottom:-hh/2,zoom:1})
camera.position.set(0,3817/4240,3);camera.lookAt(0,3817/4240,0);camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
layers(model,'head')
const flat=document.createElement('canvas');flat.width=720;flat.height=816
const ctx=flat.getContext('2d'),gradient=ctx.createLinearGradient(0,0,560,816)
gradient.addColorStop(0,'#f3f4fd');gradient.addColorStop(.65,'#dce0f2');gradient.addColorStop(1,'#c0c9e4')
window.sample=(j,i,base)=>{
 mix.stopAllAction()
 const act=mix.clipAction(gltf.animations[15+j])
 act.reset().setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.play();mix.setTime(i/30)
 if(base)for(let [o,q,s] of fixed){
  if(o.isBone)o.quaternion.copy(q)
  if(s)for(let [name,k] of Object.entries(o.morphTargetDictionary)){
   if(['VoiceOpen','VoiceRound','VoiceBreath'].includes(name))continue
   if((o.morphTargetDictionary.VoiceOpen!=null)&&['StillEyes','QuietSmile','LevelLine','FirmLine','Worry','Resolve'].includes(name))continue
   o.morphTargetInfluences[k]=s[k]
  }
 }
 model.updateMatrixWorld(true);wash(scene,camera,true,true,false,true,true)
 ctx.fillStyle=gradient;ctx.fillRect(0,0,720,816);ctx.drawImage(renderer.domElement,0,0);return flat.toDataURL('image/jpeg',.971).split(',')[1]
}
