// 仅持久化编辑输入、视角和选择，不存临时票据、UE 输出或服务凭据。
const $=id=>document.getElementById(id)
const labels={district:'片区',road:'道路',blocks:'街坊',refine:'精修',plan:'平面',mass:'体量',front:'立面'}
const number=n=>Number.isFinite(n)?n:0
const value=(t,v)=>'<dt>'+t+'</dt><dd>'+v+'</dd>'
const info=work=>[labels[work.tool],labels[work.view],Math.round(number(work.camera?.scale)*100)+'%'].filter(Boolean).join(' · ')
const totals=w=>number(w.count?.roads)+' 段道路　'+number(w.count?.blocks)+' 街坊　'+number(w.count?.buildings)+' 栋楼'
const route=key=>'/?project='+encodeURIComponent(key)
export function createSceneHome({post,dialog,renderRiver}){
 let selected,turn=0
 function create(importing){
  dialog(importing?'导入图纸到新场景':'新建空场',`<p>创建独立的本机工程，从空白路网开始。单位为米。UE 预览共用 CityPhase1Test，保留测试图的河岸参照底板。</p>
   <form id="makeCity"><label>场景名称<input id="newCityName" required maxlength="48" autocomplete="off" value="${importing?'图纸场景':'新场景'}"></label>
   <p id="newNote" role="alert"></p><button class="primary" id="createCity">${importing?'创建并选择图纸':'创建并进入片区'}</button></form>`)
  $('newCityName').select()
  $('makeCity').onsubmit=async e=>{
   e.preventDefault()
   const name=$('newCityName').value.trim(),btn=$('createCity')
   if(!name){$('newNote').textContent='请填写场景名。';return}
   btn.disabled=true
   try{
    const row=await post('projectcreate',{name,opId:crypto.randomUUID()})
    location.assign(route(row.key)+(importing?'&tool=roads&import=1':'&tool=district'))
   }catch(err){$('newNote').textContent=err.message;btn.disabled=false}
  }
 }
 async function choose(item){
  const id=++turn
  selected=item
  for(const b of $('cityList').children)b.setAttribute('aria-pressed',b.dataset.city===item.key)
  $('recentName').textContent=item.name
  $('recentNote').textContent='读取场景…'
  $('homeFacts').replaceChildren()
  $('open').disabled=true
  try{
   const [{work},data]=await Promise.all([post('workread',{},item.key),post('roadread',{},item.key)])
   if(turn!==id)return
   const roads=data.rules.roads, points=roads.flatMap(r=>[r.a,r.b])
   const size=i=>points.length?(Math.max(...points.map(p=>p[i]))-Math.min(...points.map(p=>p[i])))/100:0
   const g=data.geometry
   if(item.key==='river'&&roads.length<=1)renderRiver()
   else{
    const box=points.length?[Math.min(...points.map(p=>p[0]))-1800,-Math.max(...points.map(p=>p[1]))-1800,size(0)*100+3600,size(1)*100+3600]:[-8000,-5000,16000,10000]
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox',box.join(' '))
    const poly=(tag,row,color,width=0)=>{
     const el=document.createElementNS(svg.namespaceURI,tag)
     el.setAttribute('points',row.map(([x,y])=>[x,-y].join(',')).join(' '))
     el.setAttribute('fill',width?'none':color)
     if(width){el.setAttribute('stroke',color);el.setAttribute('stroke-width',width);el.setAttribute('stroke-linecap','round')}
     svg.append(el)
    }
    for(const b of g.blocks)poly('polygon',b.polygonCm,'#ccdcbc')
    for(const r of g.centerlines)poly('polyline',r.pointsCm,'#646e73',750)
    for(const b of g.frontage?.buildings||[])poly('polygon',b.footprintCm,'#fbf9f1')
    $('thumbnail').replaceChildren(svg)
    if(!points.length)$('thumbnail').textContent='空白场景　/　未采纳路网'
   }
   const valid=work?.revision===data.baseRevision
   $('recentNote').textContent=valid&&work.draft?'待恢复试排 · '+totals(work):'上次视角　'+(work?info(work):'暂无')
   $('homeFacts').innerHTML=value('已采纳路网',roads.length+' 段')+value('道路跨度',Math.round(size(0))+' × '+Math.round(size(1))+' m')+value('工程修订','R'+data.baseRevision)
   $('open').textContent=valid&&work.draft?'继续编辑　→':'进入编辑器　→'
   $('open').disabled=false
  }catch(e){if(id===turn)$('recentNote').textContent=e.message}
 }
 return async (items,key)=>{
  $('blankCity').onclick=()=>create(false)
  $('importCity').onclick=()=>create(true)
  $('demoCity').onclick=()=>location.assign('/?project=river&tool=district&demo=scene&view=mass')
  $('open').onclick=()=>location.assign(route(selected.key))
  $('cityCount').textContent=items.length+' 个场景'
  $('cityList').replaceChildren(...items.map(item=>{
   const b=document.createElement('button')
   b.dataset.city=item.key;b.textContent=item.name+'　R'+item.revision
   b.onclick=()=>choose(item)
   b.ondblclick=()=>location.assign(route(item.key))
   return b
  }))
  await choose(items.find(v=>v.key===key)||items[0])
 }
}

export function createSceneWork({post,command,capture,toast,dialog,restore}){
 let enabled=false,version=0,old=null,pending=null,writing=null,timer,last='',blocked=false
 const message=text=>$('stash').textContent=text
 const status=()=>{if(!pending&&!blocked)message('已暂存')}
 const request=async(keepalive=false)=>{
  const work=capture()
  if(!work||blocked||pending||!enabled)return false
  const serialized=JSON.stringify(work)
  if(last===serialized){status();return true}
  const payload={...command(),work,version}
  message('暂存中')
  try{
   const saved=await post('worksave',payload,undefined,keepalive&&serialized.length<48000)
   last=serialized;version=saved.version
   status();return true
  }catch(e){
   if(e.code==='WORK_CONFLICT'){blocked=true;toast(e.message)}
   if(e.code==='STALE_BASE'&&capture()?.revision!==work.revision)return false
   message('暂存失败')
   if(!blocked)$('stash').title=e.message
   return false
  }
 }
 async function flush(keepalive=false){
  clearTimeout(timer)
  if(writing)await writing
  if(writing)return writing
  writing=request(keepalive)
  try{return await writing}finally{writing=null}
 }
 function changed(){
  if(!enabled||blocked||pending)return
  clearTimeout(timer)
  timer=setTimeout(()=>flush(),350)
 }
 function review(){
  if(!pending)return
  const w=pending,c=w.count||{},stale=command().baseRevision!==w.revision
  dialog('恢复暂存试排',`<p>来自 R${number(w.revision)} · ${info(w)}<br>${totals(w)}</p>
   <dl>${value('新增',number(c.added))}${value('修改',number(c.changed))}${value('移除',number(c.removed))}</dl>
   <p id="restoreNote">${stale?'工程版本已变化。为避免覆盖新修改，请导出旧规则留存或放弃这份暂存。':'将重新校验暂存规则，恢复后仍可撤销。工程版本和 UE 地图保持不变。'}</p>
   <div id="resumeActions"><button id="exportWork">导出规则</button><button id="clearWork">放弃暂存</button><button id="resumeWork" class="primary" ${stale?'disabled':''}>恢复试排</button></div>`)
  $('exportWork').onclick=()=>{
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([JSON.stringify(w.draft.rules,null,2)],{type:'application/json'}))
   a.download='city-draft-R'+number(w.revision)+'.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  const finish=()=>{pending=null;$('workRestore').hidden=true;$('dialog').close();changed()}
  $('clearWork').onclick=async()=>{
   if(!confirm('删除这份未采纳的暂存？当前画布和已采纳的工程都会保留。'))return
   finish();await flush()
  }
  $('resumeWork').onclick=async()=>{
   if(capture()?.draft&&!confirm('用暂存替换当前试排？可按 Ctrl + Z 回到当前试排。'))return
   const btn=$('resumeWork')
   btn.disabled=true
   try{
    if(!await restore(w))throw Error('仍在计算，请稍后再试。')
    finish();toast('已恢复试排和视角，尚未采纳。')
   }catch(e){$('restoreNote').textContent=e.message;btn.disabled=false}
  }
 }
 $('workReview').onclick=review
 $('stash').onclick=async()=>{
  if(pending)return review()
  toast(await flush()?'视角与试排已暂存。工程修订未改变。':blocked?'此页暂存已停止，其他页面有更新。':'暂存未完成，请等试排结束或检查连接。')
 }
 return {changed,flush,get pending(){return !!pending},get blocked(){return blocked},
  init(data){version=data.version;old=data.work},
  ready(demo){
   enabled=true
   if(old?.draft){
    pending=old
    $('workRestore').hidden=false
    $('workSummary').textContent='R'+number(old.revision)+'　'+totals(old)
    message('待恢复')
   }else if(!demo&&old&&old.revision===command().baseRevision)restore(old)
   old=null
   changed()
  },
  saved(){return !writing&&!pending&&!blocked&&last===JSON.stringify(capture())},
  pause(){enabled=false;clearTimeout(timer)}
 }
}
