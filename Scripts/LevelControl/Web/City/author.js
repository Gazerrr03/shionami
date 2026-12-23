/* 单栋页面的离线宿主。只与嵌入本页的同源城市编辑器交换当前一栋，不连接旧关卡服务。 */
'use strict'
const $=id=>document.getElementById(id)
const clone=structuredClone,round=x=>Math.round(x*1000)/1000,clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const uid=()=>crypto.randomUUID().slice(0,12)
const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const draft={draftId:'single-building',revision:0,versions:{}},pending=false,online=false
const api=async()=>{throw Error('单栋页面仅支持本地编辑。')}
const note=(message,error=false)=>window.CityAuthor.feedback(message,error)
window.CityAuthor=(()=>{
 const origin=location.origin
 const send=(type,data={})=>parent.postMessage({type:'author:'+type,...data},origin)
 const length=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
 const palette={brick:'brick',stone:'stone',modern:'metal',auto:'concrete'}
 const facade={brick:'brick',stone:'stone',metal:'modern',concrete:'auto'}
 const purposes={shop:'mixed',office:'office',residential:'home',none:'mixed'}
 let frame=null,waiting=null,timer
 function feedback(message,error=false){
  const el=$('authorFeedback')||$('authorWaiting')
  el.textContent=message
  el.hidden=false
  el.classList.toggle('problem',error)
  clearTimeout(timer)
  if(el.id==='authorFeedback')timer=setTimeout(()=>{el.hidden=true},error?7500:4600)
 }
 function geometry(b,name){
  const [a,c,d,left]=b.footprintCm
  const w=length(a,c),depth=length(a,left)
  return {id:b.id,anchorId:b.id,ids:[],source:'param',name,group:'沿街建筑',frontage:b,
   positionCm:[(a[0]+d[0])/2,(a[1]+d[1])/2,b.zCm??0],
   sizeCm:[w,depth,b.heightCm],yawDegrees:Math.atan2(c[1]-a[1],c[0]-a[0])*180/Math.PI,
   params:{...CityForm.defaults,corner:'square',widthCm:w,depthCm:depth,floors:b.floors,annex:'none'}}
 }
 function prepare({building:b,name,neighbors=[],author}){
  const target=geometry(b,name||'沿街建筑'),[w,d]=target.sizeCm
  if(w<499.999||d<499.999)throw Error('原建筑工具要求面宽、进深都至少为 5 米。')
  const detail=b.detail||{},[a,c]=b.footprintCm,old=author?.state
  const entry=b.doorCm?((b.doorCm[0]-a[0])*(c[0]-a[0])+(b.doorCm[1]-a[1])*(c[1]-a[1]))/w-w/2:0
  const appearance=detail.facade||'brick'
  const seed=old?.params||{
   priority:'P1',use:purposes[detail.interior]||'mixed',interior:detail.interior==='shop'?'shop':'lobby',
   window:appearance==='modern'?'curtain':'grid',facadeFinish:'street',bays:detail.bays||4,
   entryWidthCm:170,entryOffsetCm:entry,signType:'fascia',signText:'街角商店',canopy:true
  }
  const params=CityForm.normalize({
   ...seed,widthCm:w,depthCm:d,corner:'square',annex:'none',floors:b.floors,
   groundCm:330,floorCm:330,parapetCm:0
  })
  target.params=params
  const state=CityRecipe.init(target,[])
  state.style=clone(author?.style||CityRecipe.style(palette[appearance]||'brick'))
  state.name=old?.name||target.name
  state.nightPercent=old?.nightPercent??52
  if(old?.plan)state.plan=clone(old.plan)
  if(old?.envelope)state.envelope=clone(old.envelope)
  if(!old&&detail.roof==='equipment')state.envelope={version:1,faces:[],roof:CityRoof.defaults('equipment')}
  // 楼底中心、位置和朝向永远取自当前街区，换面材不移动楼栋。
  return {target,state,fresh:!old,neighbors:neighbors.filter(x=>x.id!==b.id).map((v,i)=>geometry(v,'邻楼 '+(i+1)))}
 }
 // 对齐 city_building.unreal_lettering。网页仍按原笔画显示，只有发给 UE 的九列副本改变阅读轴。
 function unrealParts(rows){
  const signs=new Map()
  for(const [key,,,x,y,,,,,yaw] of rows){
   if(!key.includes('/priority/sign/')||!key.endsWith('/case')&&!key.endsWith('/blade'))continue
   const angle=(yaw+(key.endsWith('/blade')?90:0))*Math.PI/180
   signs.set(key.slice(0,key.lastIndexOf('/')),[x,y,Math.cos(angle),Math.sin(angle)])
  }
  return rows.map(row=>{
   const part=row.slice(1,10),i=row[0].indexOf('/letter')
   const frame=i<0?null:signs.get(row[0].slice(0,i))
   if(frame){
    const [x,y,u,v]=frame,delta=2*((part[2]-x)*u+(part[3]-y)*v)
    part[2]=Number((part[2]-delta*u).toFixed(5))
    part[3]=Number((part[3]-delta*v).toFixed(5))
   }
   return part
  })
 }
 function packet(s,model){
  const p=model.params,[w,d]=frame.target.sizeCm
  if(Math.abs(p.widthCm-w)>.1||Math.abs(p.depthCm-d)>.1||p.corner!=='square'||p.annex!=='none'||
     p.groundCm!==330||p.floorCm!==330||p.parapetCm!==0||p.floors>12||p.bays>6)
   throw Error('请保留原街区轮廓与 3.3 米层高，最多 12 层、6 开间。')
  const state={name:s.name.trim(),params:p,nightPercent:s.nightPercent}
  if(s.plan)state.plan=s.plan
  if(s.envelope)state.envelope=s.envelope
  const parts=unrealParts(model.parts)
  const author={state,style:s.style,parts}
  if(parts.length>2048||new TextEncoder().encode(JSON.stringify(author)).length>512*1024)
   throw Error('本栋共有 '+parts.length+' 个模块。请减少立面或室内构件后再试，单栋上限 2048 件、512 KiB。')
  const interior=p.interior==='shop'?'shop':p.use==='home'?'residential':p.use==='office'?'office':p.interior==='facade'?'none':'shop'
  return {author,floors:p.floors,bays:p.bays,doorPct:clamp(Math.round(50+100*p.entryOffsetCm/p.widthCm),10,90),
   facade:facade[s.style.material],interior,roof:s.envelope?.roof?.mode==='equipment'?'equipment':'flat'}
 }
 function save(state,model,preview){
  const next=packet(state,model)
  return new Promise((resolve,reject)=>{
   waiting={resolve,reject}
   feedback(preview?'正在发送当前楼栋到 UE…':'正在写入街区试排…')
   send('save',{...next,preview})
  })
 }
 function mount(open){
  if(parent===window){feedback('请从城市编辑器选中楼栋，再打开单栋编辑。');return}
  $('cityEditor').addEventListener('close',()=>{
   $('authorWaiting').textContent='正在返回街区…'
   $('authorWaiting').hidden=false
   send('close')
  })
  window.addEventListener('message',e=>{
   if(e.origin!==origin||e.source!==parent||!e.data)return
   const {type,message}=e.data
   if(type==='author:open'&&!frame){
    try{
     frame=prepare(e.data)
     const model=open(frame)
     if(!model)throw Error('建筑装配未完成，请检查楼栋尺寸。')
     if(frame.fresh){
      try{send('initial',packet(frame.state,model))}
      catch(error){feedback(error.message,true)}
     }
    }catch(err){feedback(err.message,true);send('error',{message:err.message})}
   }else if(type==='author:status'){
    if(waiting)waiting.message=message
    feedback(message)
   }
   else if(type==='author:error'||type==='author:done'){
    const result=waiting
    waiting=null
    if(type==='author:error'){
     feedback(message||'街区试排未通过。',true)
     result?.reject(Error(message||'街区试排未通过。'))
    }else{feedback(message||result?.message||'预览已更新。');result?.resolve()}
   }
  })
  send('ready')
 }
 return Object.freeze({mount,save,feedback,get state(){return frame.state}})
})()
