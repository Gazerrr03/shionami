// 立面工作区只持有一份临时选择。所有保存走街区试排，临时 UE 取景与清单不占用采纳号。
const $=id=>document.getElementById(id)
const count=b=>b.detail.modules.columns.reduce((s,n)=>s+n,0)*b.floors
const label=i=>'楼栋 '+String(i+1).padStart(2,'0')
const mounted=data=>data?.geometry?.frontage?.buildings||[]
const protectedDetail=b=>b.detail?.author||b.detail?.studio||b.detail?.fallback
export function moduleCsv(doc){
 const lines=[['楼栋ID','槽位ID','面','层','开间','类型','宽cm','厚cm','高cm','中心X','中心Y','中心Z','朝向°','外法线X','外法线Y','外法线Z','入口X','入口Y','入口Z','出口X','出口Y','出口Z','门中心X','门中心Y','门中心Z','门沿边偏移cm']]
 for(const b of doc.buildings)for(const s of b.slots)
  lines.push([b.id,s.id,s.face,s.floor,s.bay,s.kind,...s.sizeCm,...s.centerCm,s.yawDegrees,...s.normal,...s.inCm,...s.outCm,...(s.doorCm||['','','']),s.doorOffsetCm??''])
 return '\uFEFF'+lines.map(r=>r.join(',')).join('\r\n')+'\r\n'
}
export function specsCsv(doc){
 const kindName={window:'窗墙',solid:'实墙',shop:'店面',balcony:'阳台',door:'主门',service:'后门'}
 const lines=[['顺序','模块','类型键','宽cm','高cm','厚cm','用量','占全区比例','样例槽位ID','门位说明']]
 doc.fabricationTypes.forEach(({kind,sizeCm:[w,d,h],count,sampleId},i)=>{
  lines.push([i+1,kindName[kind],kind,w,h,d,count,(100*count/doc.moduleCount).toFixed(2)+'%',sampleId,
   kind==='door'||kind==='service'?'核对详单门中心与偏移，门洞可跨槽':''])
 })
 return '\uFEFF'+lines.map(r=>r.join(',')).join('\r\n')+'\r\n'
}
function download(manifest,format){
 const specs=format==='specs',csv=specs||format==='csv'
 const content=specs?specsCsv(manifest):csv?moduleCsv(manifest):JSON.stringify(manifest,null,2)
 const blob=new Blob([content],{type:csv?'text/csv;charset=utf-8':'application/json'})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob)
 a.download=(specs?'FacadeSpecs-':'FacadeModules-')+manifest.buildingCount+'-'+manifest.moduleCount+(csv?'.csv':'.json')
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function contextRoads(b,g){
 return g.components.filter(c=>Math.hypot(c.positionCm[0]-b.doorCm[0],c.positionCm[1]-b.doorCm[1])<5200+Math.hypot(...c.sizeCm)*.5)
  .map(({role,streetPart,positionCm,sizeCm,yawDegrees,id})=>({role,streetPart,positionCm,sizeCm,yawDegrees,lens:id.endsWith('/lens')}))
}
export function createModuleHost({read,pick,post,command,toast,request,apply}){
 const host=document.createElement('dialog')
 host.id='moduleHost';host.setAttribute('aria-label','游戏街景 · 立面模块')
 document.body.append(host)
 let ctx=null
 const send=(type,rest={})=>ctx?.frame.contentWindow?.postMessage({type:'modules:'+type,...rest},location.origin)
 const message=text=>send('status',{message:text})
 const same=c=>ctx===c&&read().active&&c.revision===command().baseRevision&&read().id===c.id
 function close(){
  if(!ctx)return
  if(ctx.writing){ctx.leaving=true;return}
  clearTimeout(ctx.timer);ctx=null
  host.close();host.replaceChildren()
  $('viewport').focus({preventScroll:true})
 }
 host.oncancel=e=>{e.preventDefault();if(!ctx?.ready)close()}
 function openBuilding(c,id){
  const list=mounted(c.data),building=list.find(b=>b.id===id)
  if(!building?.detail?.modules)return message('该楼栋保留已有的手工编辑。')
  if(c.id!==id){pick(id);c.id=id}
  const buildings=list.flatMap((b,i)=>b.detail?.modules?
   [{id:b.id,name:label(i),count:count(b),locked:!!c.rules.refine.edits[b.id]?.locked}]:[])
  const neighbors=list.filter(v=>v.id!==id&&v.blockId===building.blockId)
  send('open',{building:{...building,contextRoads:contextRoads(building,c.data.geometry)},name:label(list.indexOf(building)),
   neighbors,buildings,total:buildings.reduce((s,b)=>s+b.count,0)})
 }
 async function open(initial=false){
  if(ctx)return
  const {id,active,blocked,data,rules,config}=read(),b=mounted(data).find(v=>v.id===id)
  if(!active||!b||blocked)return toast('请选择楼栋并等待试排完成。')
  if(protectedDetail(b))return toast('这栋楼保留了原编辑，未替换立面。可选其他楼或先恢复自动。')
  const next={...rules,refine:{...config,modular:true}}
  const frame=document.createElement('iframe')
  frame.title='立面模块 · 透视街景'
  const c=ctx={id,rules:next,data,frame,initial,revision:command().baseRevision,writing:false}
  const wait=document.createElement('div')
  wait.className='authorLoading'
  wait.innerHTML='<strong>正在拆分街区立面…</strong><button>返回街区</button>'
  wait.querySelector('button').onclick=close
  host.replaceChildren(wait);host.showModal()
  try{
   if(!b.detail?.modules)c.data=await post('refineread',request(next))
   if(!same(c))throw Error('街区已变化，请重新选择。')
   if(!mounted(c.data).some(v=>v.id===id&&v.detail?.modules))throw Error('当前楼未生成模块，请核对手工保护状态。')
   frame.src='/modules.html'
   host.prepend(frame)
   c.timer=setTimeout(()=>{if(ctx===c&&!c.ready)wait.querySelector('strong').textContent='仍在加载，请检查本机城市工作台。'},12000)
  }catch(e){if(ctx===c){close();toast(e.message)}}
 }
 function revised(c,overrides){
  if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw Error('请核对模块选项。')
  const next=structuredClone(c.rules),edits=next.refine.edits,b=mounted(c.data).find(v=>v.id===c.id)
  const row=edits[c.id]
  if(row?.locked&&JSON.stringify(row.modules||{})!==JSON.stringify(overrides))throw Error('请先解锁楼栋。')
  if(row?.modules||Object.keys(overrides).length)edits[c.id]={...row,anchor:b.anchor,modules:overrides}
  return next
 }
 async function preview(c,next,focus){
  const payload=request(next)
  if(focus)payload.focusBuildingId=c.id
  const result=await post('modulepreview',payload)
  return `UE 已核对 ${result.moduleCount} 个立面模块 · ${result.moduleInstances} 个构件实例`
 }
 window.addEventListener('message',async e=>{
  const c=ctx,m=e.data
  if(!c||e.origin!==location.origin||e.source!==c.frame.contentWindow||!m?.type?.startsWith?.('modules:'))return
  if(m.type==='modules:close')return close()
  if(!same(c))return send('error',{message:'街区已经更新，返回街区后请重新选楼。'})
  try{
   if(m.type==='modules:ready'){
    if(c.ready)return
    c.ready=true;clearTimeout(c.timer);host.querySelector('.authorLoading')?.remove()
    openBuilding(c,c.id)
    if(c.initial){
     const first=c.id
     if((await post('capabilities')).moduleEditing&&same(c)&&first===c.id&&!c.edited){
      const msg=await preview(c,c.rules,true)
      if(same(c)&&first===c.id&&!c.edited)message(msg)
     }
    }
    return
   }
   if(c.writing)throw Error('正在校验，稍后再试。')
   if(m.type==='modules:select')return openBuilding(c,m.id)
   if(!['modules:export','modules:save'].includes(m.type))return
   c.edited=true
   const next=revised(c,m.overrides)
   c.writing=true
   try{
    if(m.type==='modules:export'){
     const manifest=await post('modulemanifest',request(next))
     if(!same(c))throw Error('街区版本已变化，请重新导出。')
     download(manifest,m.format)
     if(m.format==='specs')message(`已按用量排序，导出 ${manifest.fabricationTypes.length} 条制作规格（按 0.1 毫米归并）`)
     else message(`已导出 ${manifest.buildingCount} 栋 · ${manifest.moduleCount} 个立面槽位（厘米）`)
    }else if(m.preview){
     const result=await preview(c,next,m.focus===true)
     if(same(c))send('done',{preview:true,message:result})
    }else{
     const data=await apply(next,()=>same(c))
     if(!same(c))return
     c.rules=next;c.data=data
     send('done',{preview:false,message:'模块修改已写入街区试排，可返回街区撤销或采纳。'})
    }
   }finally{c.writing=false;if(c.leaving&&ctx===c)close()}
  }catch(error){if(ctx===c)send(m.type==='modules:ready'?'status':'error',{message:error.message})}
 })
 return {open,close,get active(){return !!ctx}}
}

