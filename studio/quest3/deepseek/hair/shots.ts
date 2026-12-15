import studies from './studies.json' with { type: 'json' }
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DeepSeek } from '../../../../src/game/deepseek.ts'
import { Body } from '../../../../src/game/body.ts'
import { checkSkill, samplePerformance } from '../../../../src/game/performance.mjs'
import { layerFace } from '../../../../src/game/deepseek-performance.ts'

export async function createReview(path,drafts) {
  let seed = 1389
  Math.random = () => ((seed = (seed*1664525 + 1013904223)>>>0) / 4294967296)
  const loader = new GLTFLoader()
  const renderer = new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true})
  renderer.setClearColor(0xe8effa)
  const camera = new T.PerspectiveCamera(32,1,.01,12)
  const rig = await loader.loadAsync(path)
  const old = await loader.loadAsync('/output/quest3/deepseek/tripo/assembled/DeepSeek.glb')
  const actors = [old,rig].map(asset=>new DeepSeek(asset,{value:0}))
  const bodies = actors.map(actor=>new Body(actor))
  const viewer = new T.Vector3(0,1.5,1.63)
  for(const body of bodies) for(let i=0;i<54;i++)body.update(1/60,viewer)
  const board = document.createElement('canvas')
  board.width = 1440
  board.height = 840
  const ctx = board.getContext('2d')
  const clips = [old,rig].map(asset=>{
    // Run moves the root joint eleven metres away from the bind-pose bounds.
    asset.scene.traverse(o=>{ if(o.isSkinnedMesh)o.frustumCulled=false })
    const mixer = new T.AnimationMixer(asset.scene)
    const run = mixer.clipAction(asset.animations.find(a=>a.name==='DeepSeek | Run'))
    return {mixer,run}
  })
  const takes = (drafts.length ? drafts : studies).map(s => checkSkill({release:.18, ...s}))
  const people = []
  for(const study of takes) people.push(new DeepSeek(await loader.loadAsync(path),{value:0}))
  function finish(title, sub, labels) {
    ctx.drawImage(renderer.domElement,0,0)
    ctx.fillStyle='#18233f'
    ctx.fillRect(0,732,1440,108)
    ctx.textAlign='left'
    ctx.fillStyle='#aedff9'
    ctx.font='600 17px Helvetica Neue, sans-serif'
    ctx.fillText('DEEPSEEK     /     HAIR STUDY      +      '+title,36,770)
    ctx.fillStyle='white'
    ctx.font='500 27px PingFang SC, sans-serif'
    ctx.fillText(sub,36,813)
    const width=1440/labels.length
    ctx.font='500 21px PingFang SC, sans-serif'
    labels.forEach((label,i)=>{
      ctx.fillStyle='#ffffff'
      if(i)ctx.fillRect(i*width-1,0,2,732)
      const left=i*width+18
      ctx.fillStyle='rgba(245,250,255,.94)'
      ctx.beginPath()
      ctx.roundRect(left,17,ctx.measureText(label).width+32,42,21)
      ctx.fill()
      ctx.fillStyle='#263e6a'
      ctx.fillText(label,left+16,45)
    })
    return board.toDataURL('image/jpeg',.97)
  }
  function portrait(actor, x, y, width,height, theta, distance, base, rise=0, targetX=0, targetZ=0) {
    camera.aspect = width/height
    camera.updateProjectionMatrix()
    camera.position.set(targetX+Math.sin(theta)*distance, base+rise,targetZ+Math.cos(theta)*distance)
    camera.lookAt(targetX,base,targetZ)
    renderer.setViewport(x,y,width,height)
    renderer.render(actor,camera)
  }
  return (mode,index) => {
    renderer.autoClear=false
    if(mode==='film') {
      if(index===0)renderer.setSize(1440,732)
      renderer.clear()
      const now=index/24
      const actor=actors[1], body=bodies[1]
      if(index<72) {
        if(index===10) {
          body.mood='smile'
          body.performance.rehearse(studies[2])
        }
        body.amplitude = index>10&&index<26 ? .22+.18*Math.sin(index*.91) : 0
        viewer.set(.45*Math.sin(now*2.4),1.51-.17*Math.sin(now*1.38),1.63)
        for(let j=0;j<3;j++)body.update(1/72,viewer)
        portrait(actor,0,0,720,732,0,.99,1.479,.015,0,.035)
        portrait(actor,720,0,720,732,1.01,1.04,1.464,.025,0,.035)
        return finish('01   /   RESPONSE','「你的新发型好看，你真可爱！」     「真的吗？」     先垂眸，鳍耳收低，回看时呆毛轻轻弹起。',['正面','斜侧'])
      }
      if(index<156){
        clips.forEach(({mixer,run},i)=>{
          if(index===72)run.play()
          const t=now-3+.24
          mixer.setTime(t)
          const target=actors[i].bones.Hips.getWorldPosition(new T.Vector3())
          portrait(actors[i],720*i,0,720,732,Math.PI-.42-.58*Math.sin((now-3)*.8),1.51,1.334,.04,target.x,target.z-.1)
        })
        return finish('02   /   RUN','同一段跑步动作  ·  原速     观察两肩外侧的细发和后发下沿，五区发梢在落脚时依次回摆。',['原版','新版'])
      }
      if(index<216) {
        if(index===156) {
          for(const {mixer} of clips)mixer.stopAllAction()
          actor.hair.reset()
          body.relocate()
          body.mood='soft'
        }
        for(let j=0;j<3;j++){
          const t=now-6.5+j/72
          actor.position.z=2.5*Math.min(.94,t)
          viewer.set(t<1.14?0:t<1.65?1.1:-.7,1.53,actor.position.z+1.3)
          body.update(1/72,viewer)
        }
        const pos=actor.position.z
        portrait(actor,0,0,720,732,2.04,1.36,1.374,.013,0,pos-.085)
        portrait(actor,720,0,720,732,3.17,1.32,1.393,.08,0,pos-.115)
        return finish('03   /   BRAKE & TURN','实时响应测试  ·  模拟以 2.5 米每秒前移后急停，再跟随视线转头。观察发尾的滞后和回落。',['侧后','背面'])
      }
      const n=people.length
      for(let i=0;i<n;i++){
        const skill=takes[i], actor=people[i]
        for(let j=0;j<3;j++){
          const t=now-9+j/72-.24
          const phase=t/skill.duration[1]
          const pose=samplePerformance(skill,phase,skill.strength[1])
          actor.animate(1/72,0,0,0,false,0,pose)
          actor.face.apply(layerFace({'Lip.Smile.L':.14,'Lip.Smile.R':.14},pose,true))
        }
        portrait(actor,i*1440/n,0,1440/n,732,0,1.095,1.46,.04,0,.02)
      }
      return finish('04   /   EXPRESSION STUDIES',drafts.length ? '本机模型编排的草稿  ·  按各版允许的最大强度播放。草稿不进入日常对话。' : '发型审片用草稿  ·  按各自的最大强度播放。',
        takes.map(skill=>'V'+skill.version+'    '+skill.intent+'   ·   '+Math.round(skill.strength[1]*100)+'%'))
    }
    if(mode==='views'||mode==='rear') {
      renderer.setSize(1800,760)
      renderer.clear()
      for(let i=0;i<3;i++){
        const back = mode==='rear'
        portrait(actors[i?1:0],600*i,0,600,760,(back?Math.PI:0)+(i===2?.93:0),
          back?1.24:.851,back?1.392:1.493,back?.07:.015,0,back?-.12:.03)
      }
    }
    return renderer.domElement.toDataURL('image/png')
  }
}
