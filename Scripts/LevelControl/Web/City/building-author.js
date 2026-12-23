// 让原建筑编辑器在自己的文档运行。双方只交换选中建筑的快照和经校验的配方。
const $=id=>document.getElementById(id)
export function createBuildingAuthor({read,accept,toast}){
 const host=document.createElement('dialog')
 host.id='buildingAuthor'
 host.setAttribute('aria-label','街景建筑修改')
 document.body.append(host)
 let context=null,frame=null,saving=false,timeout=null
 const send=(type,extra={})=>frame?.contentWindow?.postMessage({type:'author:'+type,...extra},location.origin)
 function close(){
  if(saving)return
  clearTimeout(timeout)
  context=null;frame=null
  host.close();host.replaceChildren()
  $('viewport').focus({preventScroll:true})
 }
 host.oncancel=e=>{e.preventDefault();if(!context?.ready)close()}
 function open(initial=false){
  if(host.open)return
  const {building:b,row,blocked,name,context:getContext,revision}=read()
  if(!b||blocked)return toast('请先选择一栋楼，等待当前试排结束。')
  if(row.locked)return toast('请先解锁当前楼栋。')
  if(row.partner)return toast('请先解除合顶，再修改单栋。')
  if(b.detail.fallback)return toast('请先解除缺失的构件键。')
  const [a,c,,d]=b.footprintCm
  if(Math.min(...[c,d].map(v=>Math.hypot(v[0]-a[0],v[1]-a[1])))<500)return toast('原建筑修改系统要求面宽和进深至少 5 米。')
  const {neighbors,roads}=getContext()
  context={building:{...b,contextRoads:roads},name,neighbors,author:row.author||null,initial,revision}
  frame=document.createElement('iframe')
  frame.title='建筑修改 · 自由透视'
  frame.src='/author.html'
  const wait=document.createElement('div')
  wait.className='authorLoading'
  wait.innerHTML='<strong>正在加载建筑与原版材质…</strong><button>返回街区</button>'
  wait.querySelector('button').onclick=close
  host.replaceChildren(frame,wait)
  host.showModal()
  timeout=setTimeout(()=>{if(context&&!context.ready)wait.querySelector('strong').textContent='加载时间较长，请检查本机工作台连接。'},12000)
 }
 const same=ctx=>{
  const {building:b,revision}=read()
  return context===ctx&&b?.id===ctx.building.id&&b.anchor===ctx.building.anchor&&revision===ctx.revision
 }
 window.addEventListener('message',async e=>{
  if(!context||e.origin!==location.origin||e.source!==frame?.contentWindow)return
  const {data}=e,ctx=context
  if(!data||typeof data!=='object')return
  if(data.type==='author:ready'){
   if(ctx.ready)return
   ctx.ready=true;clearTimeout(timeout)
   host.querySelector('.authorLoading')?.remove()
   const {building,name,author,neighbors}=ctx
   send('open',{building,name,author,neighbors})
   return
  }
  if(data.type==='author:close'){ctx.closeRequested=true;return close()}
  if(data.type==='author:error'){
   close();toast(String(data.message||'加载建筑失败。'));return
  }
  const initial=data.type==='author:initial'
  if(initial&&(!ctx.initial||ctx.author||ctx.started))return
  if(!initial&&data.type!=='author:save')return
  if(saving)return send('error',{message:'正在验证上一次修改，请稍后重试。'})
  saving=true;ctx.started=true
  try{
   if(!same(ctx))throw Error('街区版本或选中建筑已变，请重新打开建筑。')
   const message=await accept(data,initial,()=>same(ctx))
   ctx.author=data.author
   if(initial)send('status',{message})
   else send('done',{message})
  }catch(error){
   send(initial?'status':'error',{message:error.message})
  }finally{saving=false;if(ctx.closeRequested)close()}
 })
 return {open,close,get active(){return !!context}}
}
