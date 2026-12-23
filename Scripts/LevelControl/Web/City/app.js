import {renderScene,fromPlan,nameOf,guide} from './viewport.js'
import {createRoadEditor} from './road-editor.js'

import {createSceneTools} from './scene-tools.js'
import {createScenePrompt} from './scene-prompt.js'
import {createSceneWork,createSceneHome} from './scene-work.js'
const query=new URLSearchParams(location.search)
const cityKey=query.get('project')||'river'
const blank=cityKey!=='river'
const projectUrl='/?project='+encodeURIComponent(cityKey)
let projectName='河岸街坊'
const $=id=>document.getElementById(id)
const all=sel=>[...document.querySelectorAll(sel)]
const scene=$('scene')
const icons={
 refine:'M3 20h18M5 20V6l7-3 7 3v4M9 9h2m-2 4h2m3 6 1-4 5-5 2 2-5 5z',
 district:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M7 7h10v10H7zM7 12h10m-5-5v10',
 blocks:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 road:'M4 21 8 3M20 21 16 3M12 20v-4m0-4V9m0-3V3',
 folder:'M2 6h7l2 3h11v11H2zM2 6v-2h7l2 2h9v3',
 mass:'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',
 plan:'M3 3h18v18H3zM10 3v18m0-11h11M3 14h7',
 front:'M2 21h20M4 21V9h8v12M12 21V3h8v18M7 12h2m-2 4h2m6-9h2m-2 5h2m-2 4h2',
 undo:'M9 5 3 11l6 6M4 11h9q8 0 8 8', redo:'M15 5l6 6-6 6M20 11h-9q-8 0-8 8',
 help:'M12 22a10 10 0 1 1 .01 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
 cursor:'M4 2 20 13l-7 1 4 6-3 2-4-7-5 5z',
 path:'M2 16h4v4H2zm8-12h4v4h-4zm8 9h4v4h-4zM5 16l6-8m3-1 5 6',
 lots:'M2 6h20v13H2zM8 6v13m8-13v13M2 3h20',
 build:'M2 21h20M4 21V4h10v17m0-11h6v11M7 8h1m3 0h.1M7 12h1m3 0h.1M8 21v-5h3v5',
 check:'M6 5H3v16h17V5h-3M8 3h8v4H8zM7 13l3 3 6-6',
 fit:'M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5M8 8h8v8H8z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 unlock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0m-4 7v3'
}
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
all('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)))
const fields={
 minFrontageCm:['最小面宽',5,14],depthCm:['建筑进深',8,18],
 streetSetbackCm:['沿街退界',0,6],floors:['建筑层数',1,8]
}
const factor=k=>k==='floors'?1:100
for(const [key,[title,min,max]] of Object.entries(fields)){
 const attr=`min="${min}" max="${max}" step="${key==='floors'?1:.1}"`
 $('fields').insertAdjacentHTML('beforeend',`<div class="control" id="row-${key}">
  <div class="row"><label for="${key}">${title}</label><input id="${key}" type="number" ${attr}><small>${key==='floors'?'层':'m'}</small></div>
  <input type="range" id="s-${key}" aria-label="${title}" ${attr}></div>`)
}
const state={project:null,zone:'zone-east',trial:null,tool:'select',view:'plan',selected:null,
 comparing:false,points:[],pointer:null,split:null}
const area=()=>state.project.areas.find(x=>x.id===state.zone)
const saved=()=>state.project.results[state.zone]
const current=()=>state.comparing?saved():state.trial||saved()
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const meters=cm=>+(cm/100).toFixed(2)
const facts=rows=>rows.map(([label,value])=>`<dt>${label}</dt><dd>${value}</dd>`).join('')
let sn,params,open=false,busy='',connected=false,ue=false,displaying=false,calculating=false
let ueRoad=false,spaceHeld=false,pcgEditing=false,frontageEditing=false,districtEditing=false,detailEditing=false,studioEditing=false,authorEditing=false,moduleEditing=false
let notice,serial=0,timer,request,drag,finished=false,surveyId=0,lastError=''
const token=location.hash.slice(1)||sessionStorage.getItem('city-key')
if(location.hash){
 sessionStorage.setItem('city-key',token)
 history.replaceState(null,'',location.pathname+location.search)
}
async function post(route,data={},project=cityKey,keepalive=false){
 const response=await fetch('/city/v1/'+route,{method:'POST',keepalive,headers:{'X-City-Project':project,'Content-Type':'application/json','X-Layout-Token':token},body:JSON.stringify(data)})
 const result=await response.json()
 if(!response.ok)throw Object.assign(new Error(result.message||'请求未通过'),{code:result.code})
 return result
}
const command=()=>{
 const {protocol,projectId,scope,revision}=state.project
 return {protocol,projectId,scope,baseRevision:revision,opId:crypto.randomUUID()}
}
function toast(text){
 clearTimeout(notice)
 $('toast').hidden=false
 $('toast').textContent=text
 notice=setTimeout(()=>$('toast').hidden=true,3400)
}
function dialog(title,html){
 $('dialogTitle').textContent=title
 $('dialogBody').innerHTML=html
 $('dialog').showModal()
}
$('close').onclick=()=>$('dialog').close()
$('help').onclick=()=>dialog('操作说明',`<p>在片区或街坊中双击建筑进入精修，按 Esc 返回原视角。L 开图层，/ 查找楼栋，T 打开中文试排。Ctrl + S 暂存不采纳，离开后从项目首页继续。</p><p>按 R 进入道路编辑。点底部路型可以直接铺路，沿路点选接支路，右键或回车结束。U 切换升级，X 切换拆路，点路段即可试改。Ctrl + Enter 采纳整批路网。UE 预览会按当前设置重新生成行道树。</p>
<p>按 4 / 5 / 6 选支路、次干路、主干路。道路同高闭合后按 H 进入街坊，按 P 自动分地，按 G 沿街排楼。点地块可单改楼层或留空。按 R 回到画路，已选的生成方式会跟随路网更新。</p>
<p>按 J 进入精修。在精修页双击楼栋或按 Enter 打开立面模块。拖动环绕，中键平移，滚轮缩放。按楼面、楼层和开间选模块，导出 JSON 或 CSV 供制作构件。可在街区选择「快调」，拉动黄色手柄调楼高和入口，点上层窗格换窗型，可套用至同层或全部上层。固定 A 后按住 B 对照。楼高超限会阻止采纳。</p>
<p>Page Up / Down 换层，滚轮缩放，中键平移，F 复位。室内和屋顶可点击或拖入物件，方向键微调，Shift 加速，Q 旋转，Ctrl + D 复制，Delete 删除，Esc 取消拖动。先按 Esc 退出详图，再返回原场景。</p>
<p>UE 预览跟随楼栋、屋顶或室内楼层取景。室内请先设置用途或放置家具。需要路线时展开「门位与穿廊」。</p>
<p>按 D 进入片区，按 1 回总平面。左键拖框松开试排，拖边或角点调整范围，点箭头选择出口。用「新增」保留当前片区，按 2 看体量。可只生成路网或地块。</p>
<p>勾选「自动预览」，停笔后自动更新独立 UE 测试图。道路、街坊与片区共用一笔试排，离开后自动预览关闭。</p>
<p>选择东段或西段，点「分地」划分宗地，或点「排楼」直接试排。黄色手柄可调进深与层数。老铺与通河巷始终保留。</p>
<dl>${facts([['总平面 / 体量 / 立面','1 / 2 / 3'],['选择 / 测线 / 分地 / 排楼 / 检查','V / M / P / G / C'],['对照原状 / 全图','按住 B / F'],['缩放 / 平移','滚轮 / 中键拖动'],['测线约束 / 结束','Shift / Enter'],['放弃预览或测线','Esc'],['撤销 / 重做','Ctrl + Z / Ctrl + Y']])}</dl>
<p>采纳写入本机城市工程，锁定操作同样可撤销。切换地段会放弃未采纳的试排。点「UE 预览」可单独更新 CityPhase1Test 临时楼体，地图不会保存这些楼体。放弃试排后再次发送可恢复已采纳的体量。</p>`)
function resetParams(){
 if(blank)return
 const r=saved()?.rules||state.project.rules[0]
 params=Object.fromEntries(Object.keys(fields).map(k=>[k,r[k]]))
 $('allow').checked=false
 lastError=''
}
function updateFields(){
 for(const k of Object.keys(fields)){
  const v=params[k]/factor(k)
  if(document.activeElement!==$(k))$(k).value=v
  $('s-'+k).value=v
  $('row-'+k).hidden=state.tool==='parcel'&&k!=='minFrontageCm'
 }
}
function stats(){
 const a=area(),p=current(), m=p?.metrics,rule=state.project.rules[0]
 const [[x0],[x1,y0],[,y1]]=a.polygonCm
 const lot=(x1-x0)*(y1-y0)/10000
 $('selection').textContent=`沿河路 · ${nameOf(state.zone)}`
 $('area').textContent=`${lot.toLocaleString()} m²`
 $('state').textContent=state.comparing?'原状':a.locked?'已锁定':calculating?'计算中':state.trial?'试排中':saved()?'已采纳':'现状'
 $('statsTitle').textContent=state.tool==='check'?'规划检查':'用地指标'
 $('type').textContent=m?`${m.parcelCount} 宗 · ${m.buildingCount} 栋`:'尚未分地'
 const metrics=[['容积率',m?.far?.toFixed(2)??'—',''],['建筑密度',m?+(m.coverage*100).toFixed(1):'—','%'],
  ['总建筑面积',m?Math.round(m.grossFloorAreaM2).toLocaleString():'—','m²'],['建筑高度',m?meters(m.heightCm):'—','m']]
 $('metrics').innerHTML=metrics.map(([t,v,u])=>`<div><small>${t}</small><b>${v}</b>${u}</div>`).join('')
 const bad=p?.issues?.length
 const note=`容积率上限 ${rule.maxFar.toFixed(2)}　密度上限 ${rule.maxCoverage*100}%`
 $('reason').className=bad||lastError?'bad':''
 $('reason').textContent=lastError||(a.locked?'已锁定本段，解锁后可继续编辑。':bad?
  p.issues.map(i=>i.message).join(' ')+ ' 请减小进深或减少层数。':
  !p?'点「分地」或「排楼」开始试排。':p.through==='parcel'?'已划分临街宗地。点「排楼」继续生成建筑。':
  `每宗面宽 ${meters(p.generated[0].parcelCm[1][0]-p.generated[0].parcelCm[0][0])} m　后院 ${meters(m.backYardDepthCm)} m`)+
  '\n'+note
 const inspect=state.tool==='select'||state.tool==='check'
 $('details').hidden=!inspect
 if(inspect){
  const row=p?.generated.find(x=>x.parcelId===state.selected)
  let content=`<h3>${row?'选中宗地':'范围与保护'}</h3>`
  content+=`<dl>${facts(row?[['宗地',row.parcelId],['楼体',row.buildingId||'—'],['临街宽度',meters(row.parcelCm[1][0]-row.parcelCm[0][0])+' m'],['入口坐标 / m',row.doorCm?.slice(0,2).map(meters).join(', ')||'—']]:
   [['临街长度',meters(x1-x0)+' m'],['用地进深',meters(y1-y0)+' m'],['老铺 / 通河巷','保护中'],['相邻地段','保留'],['规则版本',rule.id+' · '+rule.version]])}</dl>`
  if(p)content+='<ul>'+p.generated.map((r,i)=>`<li><button data-pick="${r.parcelId}" aria-pressed="${r.parcelId===state.selected}">宗地 ${i+1}<span>${r.buildingId||r.parcelId}</span></button></li>`).join('')+'</ul>'
  if(p){
   const changed=Object.keys(fields).filter(k=>p.rules[k]!==rule[k])
   if(changed.length)content+='<h3>本段手改</h3><dl>'+facts(changed.map(k=>[fields[k][0],p.rules[k]/factor(k)+(k==='floors'?' 层':' m')]))+'</dl>'
  }
  $('details').innerHTML=content
 }
}
function actions(){
 if(roads.active){roads.update();return}
 if(blank)return
 const p=state.trial,changed=p&&p.addedIds.length+p.changedIds.length+p.removedIds.length
 const permit=!!(p&&saved()&&changed)
 const blocked=!!(busy||calculating||state.comparing||!connected||displaying)
 $('undo').disabled=!open||!sn.canUndo||blocked
 $('redo').disabled=!open||!sn.canRedo||blocked
 $('cancel').disabled=!!busy||(!p&&!calculating&&!lastError)
 $('permit').hidden=!permit
 $('commit').disabled=blocked||!p?.commitAllowed||!changed||(permit&&!$('allow').checked)
 $('compare').disabled=!p||calculating||!!busy
 $('more').disabled=!current()
 $('delta').textContent=calculating?'正在计算…':!p?'未修改':!changed?'与原结果一致':`新增 ${p.addedIds.length}　修改 ${p.changedIds.length}　移除 ${p.removedIds.length}`
 const line=state.tool==='line'
 $('display').disabled=!ue||blocked||!!p?.issues.length||!!lastError||(line&&!state.split)
 $('display').title=ue?(line?'仅核对折线切点，不改变楼体':'向独立测试图发送当前体量，替换所有临时预览'):'未连接独立的 CityPhase1Test 测试图'
 $('display').textContent=displaying?'等待 UE 回读…':line?'UE 核对切点':'UE 预览'
 $('lock').disabled=blocked||!!p
 $('lock').innerHTML=icon(area().locked?'lock':'unlock')
 $('lock').title=p?'放弃或采纳后可锁定':area().locked?'解锁选区':'锁定选区'
 $('lock').setAttribute('aria-label',$('lock').title)
 $('lock').setAttribute('aria-pressed',area().locked)
}
function draw(){
 if(roads.active){
  const project=roads.linked?{...state.project,results:{...state.project.results,...roads.linked}}:state.project
  scene.innerHTML=roads.sheet()||renderScene({...state,project,zone:null,network:roads.model()})
  sceneTools.render();roads.decorateSelection();work.changed()
  return
 }
 if(blank)return
 const waiting=calculating&&state.tool==='building'&&state.trial?.through==='building'
 scene.innerHTML=renderScene({...state,tool:waiting?'select':state.tool,network:roads.model()})+
  (waiting?guide(area(),state.view,params,state.project.rules[0]):'')
}
function render(){
 $('rev').textContent='R'+state.project.revision
 $('map').textContent=state.project.mapName
 $('homeMap').textContent=state.project.mapName
 $('start').hidden=open
 $('workspace').hidden=!open
 $('views').hidden=!open
 $('projectTitle').textContent=open?projectName:'项目'
 $('stash').hidden=!open||!roads.active
 $('scenePromptBtn').hidden=!open||!roads.active
 $('sceneTrail').hidden=!open||!roads.active||!drill
 $('workspace').classList.toggle('blankScene',blank)
 actions()
 if(!open){
  scene.innerHTML=''
  return
 }
 if(blank&&!roads.active)return
 $('thumbnail').innerHTML=''
 for(const key of ['view','tool','zone'])for(const b of all(`[data-${key}]`)){
  b.setAttribute('aria-pressed',b.dataset[key]===state[key])
  b.disabled=!!busy||displaying||(key==='tool'&&!roads.active&&area().locked&&['parcel','building'].includes(b.dataset.tool))
 }
 if(roads.active){
  $('viewName').textContent=roads.districtMode?(state.view==='plan'?'片区总平面':'片区体量'):roads.planning?(state.view==='plan'?'街坊总平面':'街坊体量'):(state.view==='plan'?'道路总平面':'道路体量')
  $('viewNo').textContent=roads.refining?'J':roads.districtMode?'D':roads.planning?'H':'R'
  $('hint').textContent=roads.districtMode?(state.view==='plan'?'左键框选 · 拖边调整 · 双击楼栋精修 · F 定位':'双击楼栋精修 · T 中文试排 · 1 调整范围 · / 搜索'):roads.planning?'点选地块 · 双击楼栋精修 · F 全览 · R 画路':state.view==='plan'?'左键编辑 · Shift 正交 · Ctrl 暂停吸附 · F 全览':'体量预览 · 按 1 回到平面继续编辑'
  $('roadBar').inert=state.view!=='plan'||!!busy
  roads.update()
  draw()
  return
 }
 const line=state.tool==='line'
 $('viewNo').textContent={plan:'01',mass:'02',front:'03'}[state.view]
 $('viewName').textContent={plan:'总平面',mass:'体量',front:'沿街立面'}[state.view]
 $('controls').querySelector('h3').textContent=state.tool==='parcel'?'临街分地':'临街排楼'
 $('controls').querySelector('.label').textContent=state.tool==='parcel'?'PARCEL':'BUILDING'
 $('compare').classList.toggle('active',state.comparing)
 $('compare').textContent=state.comparing?'正在对照':'按住看原状'
 $('hint').textContent=line?'单击加点 · Shift 正交 · Enter 结束 · Esc 退出':state.tool==='building'&&state.view!=='mass'?
  '拖动黄点调整'+(state.view==='front'?'层数':'进深')+'　·　按住 B 对照　·　滚轮缩放':'单击选择　·　中键平移　·　滚轮缩放　·　F 全图'
 for(const id of ['target','stats','commitArea'])$(id).hidden=line
 $('controls').hidden=!['parcel','building'].includes(state.tool)
 $('linePanel').hidden=!line
 scene.dataset.mode=state.tool
 updateFields()
 stats()
 draw()
}


// 异步求解只保留最后一次操作。放弃、切区和外部修订都会使正在返回的旧结果失效。
function discard(){
 clearTimeout(timer)
 serial++
 const ref=request?{previewOpId:request}:state.trial?{previewId:state.trial.previewId}:null
 if(ref)post('cancel',{...command(),...ref}).catch(()=>{})
 request=null
 calculating=false
 state.trial=null
 state.comparing=false
 lastError=''
 $('allow').checked=false
}
function readSnapshot(snapshot,remote=false){
 if(sn&&snapshot.project.revision<=sn.project.revision)return
 if(sn)discard()
 sn=snapshot
 state.project=sn.project
 roads.sync()
 if(!blank&&!state.road){
  const edge=state.project.edges.find(r=>r.id==='edge-main')
  const node=id=>state.project.nodes.find(n=>n.id===id).xyz
  state.road={id:edge.id,...edge.profile,aCm:node(edge.from),bCm:node(edge.to)}
 }
 if(state.tool!=='line'&&!roads.active)state.tool='select'
 state.selected=null
 resetParams()
 render()
 if(remote){
  $('dialog').close()
  toast(`已同步到 R${state.project.revision}，请按新版本继续编辑。`)
 }
}
async function problem(e){
 if(e.code==='STALE_BASE'){
  try{readSnapshot(await post('snapshot'),true)}catch{toast('连接中断，请重新打开城市编辑器。')}
 }else{
  if(['INVALID_PREVIEW','EXPIRED_PREVIEW','SUPERSEDED'].includes(e.code)){
   discard()
   lastError='试排已过期或被替换。点「排楼」或「分地」重新计算。'
   render()
  }
  toast(e.code?e.message:'本机服务连接异常，请检查启动窗口。')
 }
}
function preview(delay=0){
 if(area().locked||busy||displaying)return
 clearTimeout(timer)
 const id=++serial, rule=state.project.rules[0],zone=state.zone
 const data={...command(),action:'generate',targetIds:[zone],through:state.tool,ruleId:rule.id,ruleVersion:rule.version,
  seed:19,overrides:{...params},protectIds:state.project.areas.filter(a=>a.id!==zone).map(a=>a.id),
  replaceIds:(saved()?.generated||[]).flatMap(r=>[r.parcelId,r.buildingId].filter(Boolean))}
 calculating=true
 lastError=''
 state.selected=null
 state.comparing=false
 $('allow').checked=false
 render()
 timer=setTimeout(async()=>{
  request=data.opId
  try{
   const p=await post('preview',data)
   if(id!==serial){
    post('cancel',{...command(),previewId:p.previewId}).catch(()=>{})
    return
   }
   state.trial=p
   request=null
   calculating=false
   render()
  }catch(e){
   if(id!==serial)return
   discard()
   lastError=e.code?e.message:'试排失败，请检查本机服务。'
   render()
   await problem(e)
  }
 },delay)
}
function edit(k,v){
 if(busy||displaying||!['building','parcel'].includes(state.tool)||!Number.isFinite(v))return
 const [,min,max]=fields[k]
 const adjusted=clamp(v,min,max)
 const num=k==='floors'?Math.round(adjusted):Math.round(adjusted*10)*10
 if(params[k]===num)return
 params[k]=num
 preview(70)
}
for(const k of Object.keys(fields)){
 const input=$(k)
 $('s-'+k).oninput=e=>edit(k,e.target.valueAsNumber)
 input.oninput=()=>{if(input.validity.valid)edit(k,input.valueAsNumber)}
 input.onchange=()=>{edit(k,input.valueAsNumber);input.value=params[k]/factor(k)}
 input.onblur=()=>input.value=params[k]/factor(k)
}
async function persist(route,extra={},msg){
 if(busy||displaying||!connected)return
 const data={...command(),...extra}
 busy=data.opId
 render()
 try{
  const snapshot=await post(route,data)
  readSnapshot(snapshot)
  toast(msg)
 }catch(e){await problem(e)}
 finally{busy='';render()}
}
$('lock').onclick=()=>persist('lock',{targetIds:[state.zone],locked:!area().locked},area().locked?'已解锁':'已锁定本段')
$('undo').onclick=()=>{if(!roads.active||!roads.rewind(false))persist('undo',{},'已撤销上一步')}
$('redo').onclick=()=>{if(!roads.active||!roads.rewind(true))persist('redo',{},'已重做')}
$('commit').onclick=()=>persist('commit',{previewId:state.trial.previewId,targetIds:[state.zone]},'已采纳并保存到本机城市工程')
$('allow').onchange=actions
$('cancel').onclick=()=>{
 discard()
 state.tool='select'
 resetParams()
 render()
 toast('已放弃试排，工程修订未改变。')
}
$('display').onclick=async()=>{
 const data=command()
 if(roads.active){
  data.roads=true
  if(roads.previewId)data.previewId=roads.previewId
  Object.assign(data,roads.focusRequest())
 }else if(state.tool==='line')data.survey={pointsCm:state.points,atCm:state.split.atCm}
 else if(state.trial)data.previewId=state.trial.previewId
 const started=performance.now()
 displaying=true
 render()
 try{
  const result=await post('display',data)
  if(result.survey){
   const message='UE 回读切点误差 '+Number(result.survey.errorCm.toFixed(4))+' cm，往返 '+Math.round(performance.now()-started)+' ms'
   $('surveyStatus').textContent=message
   toast(message)
   return
  }
  if(roads.active)roads.receipt(result)
  if(result.focusBuildingId){
   const taken=result.focusView==='interior'?result.focusFloor+' 层室内':result.focusView==='roof'?'屋顶俯瞰':'临街近景'
   return toast(`UE 已定位 · ${taken}　${result.frontageCount} 栋 · ${result.frontageInstances} 个 PCG 实例`)
  }
  toast(`CityPhase1Test 已回读 ${result.roadCount!=null?result.roadCount+' 个道路构件，':''}${result.buildingCount+(result.frontageCount||0)} 栋楼${result.pcgCount==null?'':'，'+result.pcgCount+' 棵行道树'}${result.courtyardTreeCount?'，'+result.courtyardTreeCount+' 棵院树':''} · R${result.revision}`)
 }catch(e){await problem(e)}
 finally{displaying=false;render()}
}
$('more').onclick=()=>{
 const p=current()
 const row=r=>`<tr><td>${r.parcelId}</td><td>${meters(r.parcelCm[1][0]-r.parcelCm[0][0])} m</td><td>${r.buildingId||'—'}</td><td>${r.doorCm?.slice(0,2).map(meters).join(', ')||'—'}</td></tr>`
 dialog(nameOf(state.zone)+' · '+(p.previewId?'变更明细':'已采纳结果'),`<p>选区 ${p.areaId}　·　规则 ${p.rules.id} v${p.rules.version}　·　种子 ${p.seed}</p>
 <table><thead><tr><th>宗地</th><th>面宽</th><th>建筑</th><th>入口 / m</th></tr></thead><tbody>${p.generated.map(row).join('')}</tbody></table>
 ${p.previewId?`<dl>${facts([['新增',p.addedIds.join(' / ')||'—'],['修改',p.changedIds.join(' / ')||'—'],['移除',p.removedIds.join(' / ')||'—']])}</dl>`:''}
 <p>仅修改${nameOf(state.zone)}。老铺、通河巷与相邻地段保留。</p>`)
}
function choose(zone,item){
 if(busy||displaying||state.comparing)return
 const changed=state.zone!==zone
 if(changed){
  const explain=!!state.trial
  discard()
  state.zone=zone
  resetParams()
  if(explain)toast('已切换地段，上一段的试排未采纳。')
 }
 state.selected=item||null
 if(area().locked||item)state.tool='select'
 if(changed&&['building','parcel'].includes(state.tool))preview()
 else render()
}
function tool(value){
 if(busy||displaying||state.comparing)return
 if(value==='check'&&roads.active)value='refine'
 if(blank&&value==='line')return
 if((blank||roads.active&&roads.dirty)&&value==='select')value='blocks'
 if(roads.active&&['parcel','building'].includes(value)){
  if(!roads.planning)tool('blocks')
  roads.generate(value==='building'?'buildings':'parcels')
  return
 }
 if(['road','blocks','district','refine'].includes(value)){
  if(roads.active&&state.tool===value)return
  const p=state.trial
  const changed=p&&(p.addedIds.length||p.changedIds.length||p.removedIds.length)
  if((changed||calculating)&&!confirm('切换道路会放弃尚未采纳的分地或排楼试排，是否继续？'))return
  const fromBlock=value==='refine'&&roads.planning?roads.capture()?.selection.parcel:null
  const target=fromBlock&&roads.stage.data?.geometry.frontage?.buildings.find(b=>b.parcelId===fromBlock)
  if(target&&!drill)drill={camera:camera(),view:state.view,tool:state.tool,selection:roads.capture().selection}
  discard()
  state.tool=value;state.view=value==='refine'?'mass':'plan';state.selected=null
  roads.start(value==='blocks',value==='district',value==='refine')
  if(target){roads.restoreSelection({building:target.id});roads.allRoads()}
  if(roads.active&&readyOnce)frame()
  history.replaceState(null,'',projectUrl+'&tool='+(value==='road'?'roads':value))
  render();return
 }
 if(roads.active){
  if(!roads.leave())return
  drill=null
  history.replaceState(null,'',projectUrl)
  state.tool='select';state.view='plan'
  fit();render()
 }
 if(area().locked&&['building','parcel'].includes(value))return toast('请先解锁本段。')
 if(value==='line'){
  if(state.trial||calculating)return toast('请先采纳或放弃试排，再开始测线。')
  state.view='plan'
  resetLine()
  fit()
 }
 if(calculating&&!['building','parcel'].includes(value))return
 if(lastError){discard();resetParams()}
 state.tool=value
 state.selected=null
 document.querySelector('.scroll').scrollTop=0
 if(['building','parcel'].includes(value))preview()
 else render()
}
function view(value){
 if(roads.active){
  if(roads.refining){
   state.view=value==='mass'?'mass':'plan'
   roads.detailView(value==='front'?'facade':'map',true)
   frame();render();return
  }
  if(value==='front')return toast('沿街立面在建筑工具中查看。道路试排不会被改动。')
  roads.finish()
  state.view=value
  if(roads.districtMode)roads.allRoads()
  else frame()
  render()
  return
 }
 if(state.tool==='line'&&value!=='plan')state.tool='select'
 state.view=value
 fit()
 render()
}
function navigate(value,roadStart=false){
 if(!sn||busy||displaying)return
 if(roads.active&&!roads.leave())return
 discard()
 open=value
 state.tool='select'
 state.view='plan'
 state.selected=null
 resetParams()
 resetLine()
 fit()
 history.replaceState(null,'',open?projectUrl:'/')
 render()
 if(open&&roadStart)tool(roadStart==='roads'?'road':roadStart)
 else if(open&&!Object.keys(state.project.results).length&&!area().locked&&!state.project.street)tool('building')
}

$('assets').onclick=()=>window.open('/assets.html','_blank')
$('open').onclick=()=>navigate(true)
all('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view))
all('[data-tool]').forEach(b=>b.onclick=()=>tool(b.dataset.tool))
all('[data-zone]').forEach(b=>b.onclick=()=>choose(b.dataset.zone))
$('details').onclick=e=>{
 const pick=e.target.closest('[data-pick]')
 if(pick)choose(state.zone,pick.dataset.pick)
}
function compare(on){
 if(roads.active)return roads.compare(on)
 if(on&&$('compare').disabled||on===state.comparing)return
 state.comparing=on
 render()
}
$('compare').onpointerdown=e=>{$('compare').setPointerCapture(e.pointerId);compare(true)}
$('compare').onlostpointercapture=()=>compare(false)
window.addEventListener('blur',()=>compare(false))


// 视口变换以当前鼠标位置为缩放中心，测线和拖动都走 SVG 的逆矩阵。
let cx=500,cy=320,scale=1
const roads=createRoadEditor({
 scene,post,command,toast,dialog,showView:view,loaded,changed:sceneState,paint:()=>{if(open)draw()},
 center:()=>[...fromPlan(cx,cy),0],
 units:()=>12.5/(scene.getScreenCTM()?.a||1),
 status:()=>({busy:!!busy||displaying,connected,ueRoad,pcgEditing,frontageEditing,districtEditing,detailEditing,studioEditing,authorEditing,moduleEditing,plan:state.view==='plan',undo:sn?.canUndo,redo:sn?.canRedo,street:state.project?.street}),
 commit:previewId=>persist('commit',{previewId},roads.refining?'已采纳精修与路网，可整笔撤销':roads.districtMode?'已采纳片区，可整笔撤销':roads.planning?'已采纳街坊方案和路网，可撤销':'已采纳路网，可撤销'),
 focus(points,context){
  if(!points.length)points=[[0,0],[10800,-800]]
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const [x,y] of points){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  if(context){
   x0=Math.min(x0,0);x1=Math.max(x1,10800)
   y0=Math.min(y0,-5100);y1=Math.max(y1,3700)
  }
  cx=68+.04*(x0+x1);cy=450-.04*(y0+y1)
  scale=Math.min(3,1000/(.08*(x1-x0+3400)),640/(.08*(y1-y0+3100)))
  frame()
 }
})
// 路网、片区、街坊和精修共用同一试排，切换层级只记录相机与选择。
let drill=null,readyOnce=false,leaving=false
const camera=()=>({cx,cy,scale})
function moveCamera(c){
 if(!c||![c.cx,c.cy,c.scale].every(Number.isFinite))return
 cx=c.cx;cy=c.cy;scale=clamp(c.scale,.004,24);frame()
}
function remember(){
 if(!open||!roads.active||!roads.settled||state.comparing||busy||roads.stage.comparing)return
 const snap=roads.capture()
 if(!snap)return
 return {...snap,revision:state.project.revision,tool:state.tool,view:state.view,camera:camera(),
  controls:sceneTools.snapshot(),drill}
}
const safeTool=v=>['district','road','blocks','refine'].includes(v)
function setPosition(pos){
 if(!safeTool(pos?.tool))return
 if(pos.tool!==state.tool)tool(pos.tool)
 if(['plan','mass'].includes(pos.view))view(pos.view)
 roads.restoreSelection(pos.selection)
 moveCamera(pos.camera)
 render()
}
async function restore(work){
 if(!work||work.revision!==state.project.revision)return false
 if(work.draft&&!await roads.restoreDraft(work))return false
 if(work.controls)sceneTools.restore(work.controls)
 if(work.draft||!query.has('tool')||work.tool===state.tool&&!query.has('view')){
  drill=safeTool(work.drill?.tool)?work.drill:null
  setPosition(work)
  if(query.get('demo')==='modules'&&work.tool==='refine'&&work.draft?.rules?.refine?.modular&&work.selection?.building)
   setTimeout(()=>roads.resumeModules(),0)
 }
 return true
}
function returnUp(){
 if(!drill||roads.stage.busy)return
 const pos=drill
 drill=null
 setPosition(pos)
 $('viewport').focus({preventScroll:true})
}
function locate({type,id}){
 if(!roads.active||roads.stage.busy)return false
 const {data}=roads.stage,g=data?.geometry
 if(!g)return false
 const save=()=>{if(!drill)drill={camera:camera(),view:state.view,tool:state.tool,selection:roads.capture()?.selection}}
 if(type==='building'){
  const b=g.frontage?.buildings.find(v=>v.id===id)
  if(!b)return false
  if(!roads.refining)save()
  tool('refine')
  view('mass')
  roads.restoreSelection({building:id})
  roads.allRoads()
 }else if(type==='block'||type==='parcel'){
  if(!roads.planning)save()
  const parcel=type==='parcel'?g.frontage?.parcels.find(v=>v.id===id):null
  tool('blocks');view('plan')
  roads.restoreSelection({block:parcel?.blockId||id,parcel:parcel?.id})
  $('blockFocus').click()
 }else if(type==='district'){
  if(!roads.districtMode)save()
  tool('district');view('plan');roads.restoreSelection({district:id});roads.allRoads()
 }else if(type==='road'){
  if(state.tool!=='road')save()
  tool('road');view('plan');roads.focusRoad(id)
 }
 render()
 $('viewport').focus({preventScroll:true})
}
const sceneTools=createSceneTools({read:()=>({tool:state.tool,view:state.view,data:roads.stage.data}),locate,toast,
 changed:()=>{work.changed();draw()}})
const promptTool=createScenePrompt({read:()=>({...roads.stage,tool:state.tool}),post,toast,
 district:options=>roads.patchDistrict(options),building:patch=>roads.patchBuilding(patch)})
const work=createSceneWork({post,command,capture:remember,toast,dialog,restore})
const showHome=createSceneHome({post,dialog,renderRiver:()=>{
 $('thumbnail').innerHTML=`<svg viewBox="0 0 1000 640">${renderScene({...state,view:'mass',zone:null,trial:null})}</svg>`
}})
function sceneState(){
 if(!open||!roads.active)return
 const stage=roads.stage
 $('sceneTrail').hidden=!drill
 if(drill){
  $('sceneBack').textContent='← 返回'+({road:'道路',blocks:'街坊',district:'片区',refine:'精修'}[drill.tool])
  $('sceneFocus').textContent='Esc'
 }
 $('scenePromptBtn').hidden=!roads.refining&&!roads.districtMode
 $('scenePromptBtn').disabled=!!stage.busy
 promptTool.render?.()
 work.changed()
}
function loaded(){
 if(!open||!roads.active||readyOnce)return
 readyOnce=true
 // 首次路网读取后再恢复相机，避免被初始的全图定位覆盖。
 queueMicrotask(()=>{
  work.ready(query.has('demo')||query.has('import'))
  if(query.get('demo')==='modules'&&work.pending)$('workReview').click()
  if(query.has('import'))$('roadImport').click()
  if(blank&&!query.has('import')&&!['studio','game','modules'].includes(query.get('demo')))toast('独立路网 · UE 测试图保留河岸参照底板')
 })
}
$('sceneBack').onclick=returnUp
$('scenePromptBtn').onclick=()=>promptTool.open()
async function home(){
 if(!open||busy||displaying)return
 if(roads.active){
  if(roads.dirty&&!roads.settled)return toast('请等本次试排完成后再返回。')
  if(!await work.flush()&&roads.dirty&&!confirm('这份试排未能暂存，离开将丢失本页修改。仍要离开吗？'))return
 }else if(state.trial&&!confirm('离开会放弃当前临街地段试排，是否继续？'))return
 leaving=true;work.pause()
 sessionStorage.setItem('city-recent',cityKey)
 location.assign('/')
}
$('home').onclick=$('projects').onclick=home
function hitOnMap(e){
 // 片区的移动手柄盖住街区内部，按原鼠标位置读取其下层的建筑。
 for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
  const d=el.closest('[data-building-id],[data-lot-id],[data-block-id]')?.dataset
  if(d)return d.buildingId?{type:'building',id:d.buildingId}:d.lotId?{type:'parcel',id:d.lotId}:{type:'block',id:d.blockId}
 }
}
let lastDown=null
function drillDown(e){
 if(!roads.active||(!roads.districtMode&&!roads.planning&&!roads.refining)||e.shiftKey||roads.stage.busy||roads.drawingDistrict||e.button!==0)return false
 const hit=hitOnMap(e)
 const prior=lastDown
 lastDown=hit?{...hit,time:e.timeStamp,x:e.clientX,y:e.clientY}:null
 if(!hit||!prior||e.timeStamp-prior.time>420||Math.hypot(prior.x-e.clientX,prior.y-e.clientY)>6||prior.id!==hit.id)return false
 lastDown=null
 if(roads.refining){
  if(hit.type!=='building')return false
  e.preventDefault();roads.openModules();return true
 }
 e.preventDefault();locate(hit);return true
}
function frame(){
 const expanded=roads.active||state.project?.street
 cx=clamp(cx,expanded?-82000:-120,expanded?82000:1120)
 cy=clamp(cy,expanded?-82000:-80,expanded?82000:760)
 const mass=roads.active&&state.view==='mass'
 const x=mass?cx+.36*cy-121.68:cx,y=mass?.61*cy+188:cy
 scene.setAttribute('viewBox',[x-500/scale,y-320/scale,1000/scale,640/scale].join(' '))
 $('zoom').textContent=Math.round(scale*100)+'%'
 if(roads.active)draw()
}
function fit(){if(roads.active)return roads.allRoads();cx=500;cy=320;scale=1;frame()}
function zoom(f,x=cx,y=cy){
 const next=roads.active||state.project?.street?clamp(scale*f,.004,24):clamp(scale*f,.75,6)
 cx=x+(cx-x)*scale/next
 cy=y+(cy-y)*scale/next
 scale=next
 frame()
}
$('zoom').onclick=$('fit').onclick=fit
$('plus').onclick=()=>zoom(1.2)
$('minus').onclick=()=>zoom(1/1.2)
const local=e=>{
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse())
 if(roads.active&&state.view==='mass'){p.y=(p.y-188)/.61;p.x=p.x-.36*p.y+121.68}
 return p
}
scene.onwheel=e=>{
 e.preventDefault()
 const {x,y}=local(e)
 zoom(e.deltaY<0?1.12:1/1.12,x,y)
}
function position(e){
 const {x,y}=local(e)
 const p=fromPlan(x,y),q=state.points.at(-1)
 if(e.shiftKey&&q&&state.tool==='line'){
  const axis=Math.abs(q[0]-p[0])>Math.abs(q[1]-p[1])?1:0
  p[axis]=q[axis]
 }
 return p
}
function roadProfile(){
 const r=state.road
 const widths=[r.sidewalkLeftCm,r.carriagewayCm,r.sidewalkRightCm]
 const total=widths.reduce((a,b)=>a+b,0)
 let x=0
 const section=widths.map((width,i)=>{
  const w=width/total*440
  const label=i===1?'车行道':'人行道'
  const part=`<rect x="${x}" y="0" width="${w}" height="70" fill="${i===1?'#313537':'#e5e6de'}"/>
    <text x="${x+w/2}" y="27" fill="${i===1?'white':'#171819'}" text-anchor="middle">${label}</text>
    <text x="${x+w/2}" y="50" fill="${i===1?'#ffe300':'#171819'}" text-anchor="middle">${meters(width)} m</text>`
  x+=w
  return part
 }).join('')
 dialog('沿河路 · 道路断面',`<p>从西向东看，左侧为河岸街坊。</p><svg viewBox="0 0 440 70">${section}</svg>
 <dl>${facts([['道路编号',r.id],['中心线长度',r.lengthCm?meters(r.lengthCm)+' m':'见原始中心线'],['总宽',meters(total)+' m'],
 ['路面标高',meters(r.aCm[2])+' m'],['数据来源',r.outerCm?'现有道路系统':'工程断面参数']])}</dl>
 <p>当前道路只读。分地和排楼会保留道路与两侧人行道。</p>`)
}
scene.onpointerdown=e=>{
 if(roads.active&&e.button===2){e.preventDefault();roads.finish();return}
 if(e.button>1||state.comparing)return
 const {x,y}=local(e)
 if(roads.active&&roads.drawing)return
 if(drillDown(e))return
 if(roads.active&&(state.view==='plan'||roads.planning||roads.refining)&&e.button===0&&!e.altKey&&!spaceHeld){
  e.preventDefault()
  $('viewport').focus({preventScroll:true})
  if(roads.pointer('down',e,[...fromPlan(x,y),0])){
   scene.setPointerCapture(e.pointerId)
   drag={kind:'road'}
   return
  }
 }
 if(e.button===1||roads.active){
  e.preventDefault()
  drag={kind:'pan',x,y}
  scene.classList.add('panning')
 }else if(state.tool==='line'){
  if(finished)resetLine()
  const p=position(e),q=state.points.at(-1)
  if(q&&p[0]===q[0]&&p[1]===q[1])return
  if(state.points.length>=512)return toast('单条测线最多 512 个点。')
  state.points.push(p)
  survey()
  return
 }else{
  if(e.target.closest('[data-road]'))return roadProfile()
  const k=e.target.closest('[data-drag]')?.dataset.drag
  const id=e.target.closest('[data-area]')?.dataset.area
  const protect=e.target.closest('[data-protect]')?.dataset.protect
  if(k)drag={kind:k,y,value:params[k]}
  else if(id)return choose(id,e.target.closest('[data-item]')?.dataset.item)
  else if(protect)return toast(protect+'为保护范围，不能重新分地。')
  else return
 }
 scene.setPointerCapture(e.pointerId)
}
scene.onpointermove=e=>{
 const {x,y}=local(e)
 if(drag?.kind==='pan'){
  cx+=drag.x-x
  cy+=drag.y-y
  frame()
  return
 }
 if(roads.active){
  const p=fromPlan(x,y)
  $('coords').textContent=`X ${meters(p[0])}　Y ${meters(p[1])} m`
  if(state.view==='plan'&&!e.altKey&&!spaceHeld)roads.pointer('move',e,[...p,0])
  return
 }
 if(drag){
  const dy=(drag.y-y)/.08
  edit(drag.kind,drag.kind==='floors'?drag.value+dy/330:(drag.value+dy)/100)
  return
 }
 if(state.view==='plan'){
  const p=position(e)
  $('coords').textContent=`X ${meters(p[0])}　Y ${meters(p[1])}　Z 0.00 m`
  if(state.tool==='line'&&!finished&&state.points.length){state.pointer=p;draw()}
 }else $('coords').textContent=''
}
scene.onpointerup=e=>{
 if(roads.active&&drag?.kind==='road'){
  const {x,y}=local(e)
  roads.pointer('up',e,[...fromPlan(x,y),0])
  drag=null
 }
}
scene.onpointercancel=()=>{if(roads.active)roads.cancel()}
scene.oncontextmenu=e=>{if(roads.active)e.preventDefault()}
scene.onpointerleave=()=>{$('coords').textContent='';if(roads.active)roads.leavePointer()}
scene.onlostpointercapture=()=>{drag=null;scene.classList.remove('panning')}
function lineUI(){
 const p=state.split
 $('lengths').innerHTML=facts([['控制点',state.points.length],['总长',p?meters(p.lengthCm)+' m':'—'],
  ['前段 / 后段',p?`${meters(p.atCm)} / ${meters(p.lengthCm-p.atCm)} m`:'—'],
  ['切分坐标 / m',p?p.pointCm.map(meters).join(', '):'—']])
 $('station').disabled=$('fraction').disabled=!p
 $('pointBack').disabled=!state.points.length
 $('lineFinish').disabled=finished||!p
 $('lineReset').disabled=!state.points.length
 $('station').value=p?meters(p.atCm):''
 $('fraction').value=p?100*p.atCm/p.lengthCm:50
 $('surveyStatus').textContent=finished?'已结束，蓝色与橙色分别为前后两段。':'测线仅用于定位，不生成道路。'
 if(sn)actions()
 draw()
}
async function survey(atCm=null){
 const id=++surveyId
 state.pointer=null
 state.split=null
 if(sn)actions()
 if(state.points.length<2)return lineUI()
 try{
  const split=await post('polyline',{pointsCm:state.points,atCm})
  if(id!==surveyId)return
  state.split=split
 }catch(e){if(id===surveyId)toast('测线无效，请检查切分里程或撤回重画。')}
 if(id===surveyId)lineUI()
}
function resetLine(){state.points=[];finished=false;survey()}
$('lineReset').onclick=resetLine
$('pointBack').onclick=()=>{state.points.pop();finished=false;survey()}
$('lineFinish').onclick=()=>{finished=true;state.pointer=null;lineUI()}
$('fraction').onchange=e=>{if(state.split)survey(state.split.lengthCm*e.target.valueAsNumber/100)}
$('station').onchange=e=>{
 const cm=e.target.valueAsNumber*100
 if(cm>0&&cm<state.split?.lengthCm)survey(cm)
 else{toast('请输入测线总长以内的里程。');lineUI()}
}
window.addEventListener('keydown',e=>{
 if(!open||document.querySelector('dialog[open]'))return
 if(roads.active&&sceneTools.key(e)){e.preventDefault();return}
 if(roads.active&&e.target.matches('input,textarea,select'))return
 if(e.target.matches('input[type=number]')&&e.key==='Enter'){e.target.blur();return}
 if(e.target.matches('input[type=number]')||e.altKey)return
 const k=roads.active?sceneTools.remap(e):e.key.toLowerCase()
 if(roads.active&&(e.metaKey||e.ctrlKey)&&k==='s'){e.preventDefault();if(!e.repeat)$('stash').click();return}
 if(roads.active&&!e.ctrlKey&&!e.metaKey&&k==='t'){e.preventDefault();if(!e.repeat&&!$('scenePromptBtn').hidden)$('scenePromptBtn').click();return}
 if(roads.active&&k==='escape'&&drill&&!roads.multi&&!roads.drawing&&!roads.drawingDistrict&&!roads.placing){e.preventDefault();returnUp();return}
 if(roads.active&&k===' '){e.preventDefault();spaceHeld=true;return}
 if(roads.active&&roads.key(e)){e.preventDefault();return}
 if(e.ctrlKey||e.metaKey){
  if(k==='z'||k==='y'){e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click()}
  return
 }
 if(e.repeat)return
 if(k==='b')compare(true)
 if(k==='f')fit()
 if(['1','2','3'].includes(k))view(['plan','mass','front'][Number(k)-1])
 const t={r:'road',j:'refine',d:'district',h:'blocks',v:'select',m:'line',p:'parcel',g:'building',c:'check'}[k]
 if(t)tool(t)
 if(state.tool==='line'){
  if(k==='backspace'){e.preventDefault();$('pointBack').click()}
  if(k==='enter')$('lineFinish').click()
  if(k==='escape'){resetLine();tool('select')}
 }else if(k==='escape'){
  if(!$('cancel').disabled)$('cancel').click()
  else tool('select')
 }
})
window.addEventListener('keyup',e=>{
 if((roads.active?sceneTools.remap(e):e.key.toLowerCase())==='b')compare(false)
 if(e.key===' ')spaceHeld=false
 if(roads.active&&['Shift','Control','Meta'].includes(e.key))roads.modifiers(e)
})
window.addEventListener('blur',()=>{spaceHeld=false})
window.addEventListener('beforeunload',e=>{
 if(!leaving&&roads.active&&roads.dirty&&!work.saved()){e.preventDefault();e.returnValue=''}
})
window.addEventListener('pagehide',()=>{if(!leaving&&roads.active)work.flush(true)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!leaving&&roads.active)work.flush()})
function connection(ok){
 connected=ok
 $('connection').className=ok?'online':'offline'
 $('connection').textContent=ok?(ue?'● 本机与测试图已连接':'● 本机已连接'):'● 正在重连'
 if(sn)actions()
}
async function capabilities(){
 try{
  const cap=await post('capabilities')
  ue=cap.ueConnected
  ueRoad=cap.ueRoadConnected===true
  pcgEditing=cap.pcgEditing===true
  frontageEditing=cap.frontageEditing===true
  districtEditing=cap.districtEditing===true
  detailEditing=cap.detailEditing===true
  studioEditing=cap.studioEditing===true
  authorEditing=cap.authorEditing===true
  moduleEditing=cap.moduleEditing===true
  const road=cap.roadContext?.find(r=>r.id==='edge-main')
  if(!blank&&road&&!state.road.outerCm){
   state.road=road
   if(open)draw()
   else render()
  }
  $('kernel').textContent=cap.kernel.backend==='cpp'?'C++ 几何内核':'Python 几何回退'
 }catch{ue=false;ueRoad=false;districtEditing=false;detailEditing=false;studioEditing=false;authorEditing=false;moduleEditing=false}
 connection(connected)
}
async function start(){
 try{
  if(query.get('demo')==='modules'&&!query.has('project')){
   const item=await post('projectcreate',{name:'立面模块 · 临街街区',opId:'city-facade-modules-v1'})
   location.replace('/?project='+encodeURIComponent(item.key)+'&tool=refine&demo=modules')
   return
  }
  if(query.get('demo')==='game'&&!query.has('project')){
   const item=await post('projectcreate',{name:'街角商铺 · 游戏场景',opId:'city-game-demo-v1'})
   location.replace('/?project='+encodeURIComponent(item.key)+'&tool=refine&demo=game')
   return
  }
  if(query.get('demo')==='studio'&&!query.has('project')){
   const item=await post('projectcreate',{name:'街角商铺 · 单栋精修',opId:'city-studio-demo-v1'})
   location.replace('/?project='+encodeURIComponent(item.key)+'&tool=refine&demo=studio')
   return
  }
  const [snapshot,items,workspace]=await Promise.all([post('snapshot'),post('projectlist'),post('workread')])
  projectName=items.projects.find(p=>p.key===cityKey)?.name||'城市场景'
  work.init(workspace)
  if(['game','modules'].includes(query.get('demo'))&&workspace.work?.draft)roads.resumeGame(workspace.work)
  readSnapshot(snapshot)
  const requested=query.get('tool')
  const previous=workspace.work?.tool
  const toolName=requested||(!query.has('demo')&&safeTool(previous)?previous:blank?'district':null)
  const wantsProject=query.has('project')
  navigate(wantsProject,['roads','road','blocks','district','refine'].includes(toolName)?toolName:blank?'district':false)
  if(query.get('view')==='mass'&&(roads.planning||roads.districtMode))view('mass')
  if(!wantsProject)await showHome(items.projects,sessionStorage.getItem('city-recent')||'river')
  else sessionStorage.setItem('city-recent',cityKey)
  const stream=new EventSource('/city/v1/events?'+new URLSearchParams({token,scope:state.project.scope,project:cityKey}))
  stream.onopen=()=>connection(true)
  stream.onerror=()=>connection(false)
  stream.onmessage=e=>{
   const frame=JSON.parse(e.data)
   if(frame.scope===state.project.scope&&frame.projectId===state.project.projectId&&frame.opId!==busy)readSnapshot(frame.snapshot,true)
  }
  await capabilities()
  setInterval(capabilities,4000)
 }catch(e){
  $('open').textContent='重新连接'
  $('open').disabled=false
  $('open').onclick=()=>location.reload()
  $('homeNote').textContent='无法读取工程，请通过 Start-City.cmd 打开有效的本机会话。'
  connection(false)
  console.error(e.message)
 }
}
start()
