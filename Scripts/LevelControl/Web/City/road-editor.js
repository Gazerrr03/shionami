import {createRoadTools,moveRoadPoint,replaceRoad,sampleRoad} from './road-tools.js'
import {openImport,doubleJunction} from './road-import.js'
import {roadLayer} from './road-layer.js'
import {createDock} from './road-dock.js'
import {createRoadSync} from './road-sync.js'
import {createBlockEditor} from './block-editor.js'
import {createRefineTool} from './refine-tool.js'
import {createDistrictTool,districtDefaults} from './district-tool.js'

const $=id=>document.getElementById(id)
const list=(selector,root=document)=>Array.from(root.querySelectorAll(selector))
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const modes={move:'编辑',draw:'直线',curve:'曲线',stroke:'手绘',branch:'分支'}
const paths={
 move:'M3 3L4 18 9 13 13 21 16 19 12 12 20 11Z',
 draw:'M5 17L19 6M2 16h4v4H2zM18 4h4v4h-4Z',
 curve:'M3 19C9 0 14 25 21 5M2 18h3v3H2zM19 3h3v3h-3Z',
 stroke:'M3 17Q11 0 12 6T9 17Q7 23 15 15L21 10',
 branch:'M12 21V12Q12 6 5 4M12 12Q12 6 19 4M3 3h4v4M21 3h-4v4'
}
const tips={move:'拖动中线、端点或切线柄 · Shift 暂停联动',draw:'点选起终点或拖画 · Shift 正交 · 右键结束',curve:'拖动弧线或终点切线 · Ctrl 暂停吸附',stroke:'按住描线，松开拟合 · Shift 正交',branch:'点选中线接出支路 · Shift 正交'}
const patterns={
 grid:['方格街区',[[-112,-94,112,-94],[112,-94,112,94],[112,94,-112,94],[-112,94,-112,-94],[-112,0,112,0],[0,-94,0,94]]],
 square:['广场环路',[[-136,-122,136,-122],[136,-122,136,122],[136,122,-136,122],[-136,122,-136,-122],[-38,-32,38,-32],[38,-32,38,32],[38,32,-38,32],[-38,32,-38,-32],[-136,0,-38,0],[38,0,136,0],[0,-122,0,-32],[0,32,0,122]]],
 fish:['鱼骨支路',[[-153,94,-153,0],[-153,0,153,0],[153,0,153,94],[-63,-94,-63,0],[39,-94,39,0],[-39,0,-39,94],[63,0,63,94]]]
}
const tpl={widthCm:800,bikeCm:150,walkCm:300,frontCm:1200,depthCm:1200}
const markingNames={arrow:'导向箭头',stop:'停止线',zebra:'人行横道',center:'中心线',lane:'车道线',edge:'边缘线'}
const check=(id,t,on=true)=>`<label><input type="checkbox" id="${id}" ${on?'checked':''}>${t}</label>`
const choice=(id,options)=>`<select id="${id}">${options.map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>`
const numberField=(key,name,lo,hi,step=.1)=>`<label>${name}<input id="rd-${key}" type="number" data-property="${key}" step="${step}" min="${lo}" max="${hi}" required></label>`
const field=(k,t,min,max)=>numberField(k,t,min,max,.01)
const m=cm=>+(cm/100).toFixed(3)
const copy=structuredClone
const unique=()=>crypto.randomUUID().slice(0,8)
function buildPanel(){
 $('display').insertAdjacentHTML('beforebegin','<label id="roadAutoLabel" hidden title="只更新独立 UE 测试图的临时预览。连续修改时合并请求，离开道路工具即关闭。"><input type="checkbox" id="roadAuto">自动预览</label>')
 $('viewport').insertAdjacentHTML('beforebegin',`<div id="roadBar" hidden>
  ${Object.entries(modes).map(([key,title])=>`<button data-rmode="${key}" title="${tips[key]}"><svg class="icon" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>${title}</button>`).join('')}
  <span class="spacer"></span>${check('roadSnap','吸附')}${check('roadOrtho','正交',false)}<button id="endRoad" title="结束本条道路　Enter">结束绘制</button></div>`)
 $('viewport').insertAdjacentHTML('beforeend','<div id="roadOverlay" hidden><b id="roadReadout"></b><span id="roadCount"></span></div><div id="roadScale" hidden></div>')
 $('workspace').insertAdjacentHTML('beforeend',`<aside id="roadInspector" hidden>
 <div class="scroll">
  <div class="row title"><strong>道路编辑</strong><span id="roadState"></span></div>
  <section class="roadGroup">
   <div class="row"><h3>路网</h3><button id="riverTrial" class="text">河岸支路试排</button><button id="roadImport" class="text">导入中心线 ↗</button></div>
   <div class="roadActions"><button id="roadExample">双路口示例</button><button id="roadPresets">路网预设</button><button id="roadClear">清空</button></div>
   <div id="presetOptions" hidden>
    <div class="roadActions">${Object.entries(patterns).map(([k,[t,lines]])=>`<button data-preset="${k}"><svg viewBox="-173 -138 346 276"><path fill="none" stroke="currentColor" stroke-width="12" d="${lines.map(([a,b,c,d])=>`M${a} ${b}L${c} ${d}`).join('')}"/></svg>${t}</button>`).join('')}</div>
    <div class="roadGrid"><label>比例${choice('netScale',[[.75,'75%'],[1,'100%'],[1.25,'125%'],[1.5,'150%']])}</label><label>旋转 °<input type="number" min="-180" max="180" step="1" id="netAngle" value="0"></label></div>
    <button id="placeRoads" class="dark">放在视图中心</button><p>也可缩放视图后点选中心点，Esc 取消。</p>
   </div>
   <div class="row" id="roadList"><select id="roadSelect" aria-label="选择道路"></select><button id="roadFocus" title="聚焦当前路段">定位</button></div>
   <div class="roadActions"><button id="roadExtend">延伸</button><button id="roadConvert">添加切线柄</button><button id="roadLock">锁定</button><button id="roadDelete">删除</button></div>
  </section>
  <section class="roadGroup">
   <div class="row"><h3>道路断面</h3><strong id="totalSpan" class="num"></strong></div>
   <div id="roadSection"></div>
   <div id="typePresets" class="roadActions"><button data-rclass="local">支路</button><button data-rclass="secondary">次干路</button><button data-rclass="arterial">主干路</button></div>
   <div class="roadGrid">${field('widthCm','车行道 / m',3,60)}${field('bikeCm','单侧骑行 / m',0,12)}${field('walkCm','单侧步道 / m',2,20)}${field('radiusCm','转弯半径 / m',0,30)}</div>
   <div class="row roadFlags">${check('allRadius','全网半径')}${check('roadLink','联动贴合建筑',false)}</div>
  </section>
  <section class="roadGroup">
   <details id="pcgDetails"><summary>UE PCG · 行道树</summary>
    <div class="row roadFlags">${check('pcgTrees','沿人行道生成')}<span id="pcgState"></span></div>
    <div class="roadGrid"><label>间距 / m<input id="pcgSpacing" type="number" min="4" max="50" step=".1" required></label>
      <label>随机种子<input id="pcgSeed" type="number" min="0" max="2147483647" step="1" required></label></div>
    <p id="pcgFeedback">点击「UE 预览」后查看实际生成数量。</p>
   </details>
   <details id="roadCoordinates"><summary>端点、切线与标高</summary>
    <div class="roadGrid">${['a','b','c1','c2'].map((k,i)=>['X','Y'].map((a,j)=>field(k+'-'+j,['起点','终点','切线 A','切线 B'][i]+' '+a,-10000,10000)).join('')).join('')}${field('z','全段标高 / m',-1000,1000)}</div><p>现况地形 · 沿轴坡度</p><div class="roadGrid"><label>X %<input type="number" required id="terrainX" step=".1" min="-100" max="100"></label><label>Y %<input type="number" required id="terrainY" step=".1" min="-100" max="100"></label></div><p id="slopeNote"></p></details>
   <details id="roadMarkings"><summary>标线与设施</summary>
    <div class="row roadFlags">${check('markings','标线与斑马线')}${check('fixtures','路灯与信号灯')}</div>
    <label class="row">交通方向${choice('trafficSide',[['inherit','沿用各段方向'],['right','靠右通行'],['left','靠左通行']])}</label>
    <div id="markingFields">${Object.entries(markingNames).map(([k,t])=>`<div class="row">${check('mk-'+k,t)}<span><input type="number" id="ms-${k}" min="50" max="200" step="1" required aria-label="${t}尺度"> %</span></div>`).join('')}</div>
   </details>
   <details id="roadLand"><summary>街坊与临街地块</summary>
    <div class="roadGrid">${field('frontCm','目标面宽 / m',4,80)}${field('depthCm','进深 / m',4,80)}</div><div id="landRows"></div>
   </details>
   <details id="roadLayers" open><summary>图层与检查</summary>
    <div class="row roadFlags">${check('roadLines','中线')}${check('roadLots','地界')}${check('roadFixtures','设施')}</div>
    <button class="text" id="rulesOpen">查看或编辑规则 JSON</button>
   </details>
  </section>
 </div>
 <section id="roadFooter">
  <div class="row"><strong id="roadChange">未修改</strong><button id="roadReview" class="text">查看明细</button></div>
  <div id="roadMessage" role="status"></div>
  <div class="confirm"><button id="roadDiscard">放弃修改</button><button id="roadCommit" class="primary">采纳路网</button></div>
 </section>
</aside>`)
 $('netScale').value='1'
}

export function createRoadEditor(api){

 buildPanel()
 const {scene,post,command,toast,dialog,paint,center,units,focus,status,commit}=api
 const inspector=$('roadInspector'),bar=$('roadBar')
 const presets={local:[600,0,300],secondary:[1000,100,300],arterial:[1800,200,400]}
 let quick='',action='',hoverRoad=-1
 const dock=createDock(presets,quickPick,actionMode)
 const opening=new URLSearchParams(location.search)
 let demo=opening.get('demo'),planning=false,districtMode=false,generating=false,initialPreview=null
 let rules={version:1,network:true,roads:[]},baseline,current,idx=-1,mode='move',template=copy(tpl),overlay=null,active=false
 let old=[],future=[],seq=0,timer,waiting=false,problem='',preset='',pos,comparing=false,baseRevision=-1,draftId
 const chosen=()=>rules.roads[idx]
 const source=()=>chosen()||template
 const dirty=()=>!!baseline&&JSON.stringify(rules)!==JSON.stringify(baseline.rules)
 const blocked=()=>!baseline||status().busy||comparing||generating
 const live=$('roadAuto')
 const blocks=createBlockEditor({
  read:()=>({rules,current,waiting,busy:blocked()}),change:apply,focus,paint,toast,post,liveStatus:status
 })
 const district=createDistrictTool({
  read:()=>({rules,current,waiting:waiting||generating,busy:blocked()}),
  generate:generateDistrict,example:districtExample,focus,paint,toast,units,status
 })
 const refine=createRefineTool({
  read:()=>({rules,current,waiting:waiting||generating,problem,comparing,busy:blocked()}),
  change:apply,applyAuthor,post,command,linked:()=>$('roadLink').checked,focus,paint,toast,scene,status,showView:api.showView
 })
 function focusRequest(){
  const b=refine.selected
  if(!refine.drawing&&!refine.authorOpen||!status().studioEditing||!b)return {}
  if(refine.authorOpen)return {focusBuildingId:b.id,focusView:'facade'}
  const view=refine.sheetName,floor=refine.captureStudio().floor
  const interior=view==='interior'&&!b.detail.fallback&&!!current?.rules?.refine&&(floor===1||b.detail.studio)
  return {focusBuildingId:b.id,focusView:interior?'interior':view==='roof'?'roof':'facade',...(interior?{focusFloor:floor}:{})}
 }
 async function generateDistrict(options,additional=false,details=false){
  const focused=details&&refine.active
  if(blocked()||waiting||!(focused?refine.active:districtMode))return false
  const id=(!additional&&(options.id||rules.districts?.at(-1)?.options.id))||'d_'+unique()
  const request=seq,base=command()
  generating=true
  update()
  try{
   let data=await post('districtplan',{...base,rules,options:{...options,id}})
   if(focused&&['studio','game','modules'].includes(details)){
    const report=await post('refineread',{...base,rules:data.rules})
    const list=report.geometry.frontage.buildings
    const usable=b=>b.envelopeCm[0]>=900&&b.envelopeCm[1]>=900
    const b=list.find(b=>b.id==='b-b93a614fca792-2-2'&&usable(b))||list.find(usable)
    if(!b)throw Error('未找到适合布置样例的楼栋。')
    const prop=(i,floor,kind,x,y,turn=0)=>({id:'p_'+String(i).padStart(8,'0'),floor,kind,x,y,turn})
    const studio={sign:'board',windows:[{floor:2,bay:1,kind:'wide'},{floor:2,bay:3,kind:'balcony'},
     {floor:3,bay:2,kind:'balcony'},{floor:4,bay:3,kind:'wide'}],levels:[{floor:2,use:'office'},{floor:3,use:'residential'}],
     props:[prop(1,0,'ac',26,32),prop(2,0,'tank',75,70),prop(3,0,'vent',26,70),
      prop(4,1,'shelf',18,50,1),prop(5,1,'table',70,62),prop(6,1,'sofa',72,25),prop(7,2,'table',25,32),prop(8,2,'shelf',80,75,1)]}
    data.rules.refine={edits:{[b.id]:{anchor:b.anchor,facade:'brick',floors:4,bays:4,roof:'equipment',interior:'shop',studio}},
     limits:{heightM:40,walkLimitM:150,serviceLimitM:120},defaults:{facade:'mixed',interior:'none',roof:'auto'}}
    if(details!=='studio')delete data.rules.refine.edits[b.id].studio
    if(details==='modules'){
     data.rules.refine.modular=true
     data.rules.refine.edits[b.id].modules={'front/f2/b3':'balcony','front/f3/b2':'balcony','front/f4/b3':'balcony','right/f1/b1':'shop','rear/f2/b1':'solid'}
    }
    data.selected=b.id
   }else if(focused)data=await post('refineexample',{...base,rules:data.rules})
   else if(details){
    // 场景示例使用可重排的样式规则，首次拖动范围不会撞上示例锁。
    data.rules.refine={edits:{},limits:{heightM:40,walkLimitM:150,serviceLimitM:120},
     defaults:{facade:'mixed',interior:'none',roof:'auto'}}
   }
   if(seq!==request||!(focused?refine.active:districtMode)||base.baseRevision!==command().baseRevision)return false
   generating=false
   if(focused)refine.choose(data.selected)
   return apply(data.rules,data.rules.roads.findIndex(r=>r.id.startsWith(id+'_')))
  }catch(e){
   if(seq===request)toast(e.message)
   return false
  }finally{
   if(seq===request){generating=false;update();paint()}
  }
 }
 async function districtExample(){
  const ok=await generateDistrict({...copy(districtDefaults),id:rules.districts?.at(-1)?.options.id||'d_12345678'})
  if(ok)allRoads()
  return ok
 }
 function receipt(result){
  blocks.receipt(result)
  refine.receipt(result)
  if(result.pcgCount!=null)$('pcgFeedback').textContent=`上次 UE 回读 · ${result.pcgCandidates} 个候选，${result.pcgCount} 棵行道树，${result.courtyardTreeCount||0} 棵院树。`
 }
 const sync=createRoadSync({
  send:()=>post('display',{...command(),roads:true,...(draftId?{previewId:draftId}:{})}),
  accept:receipt,refresh:update,
  fail:e=>{live.checked=false;toast('自动预览已停止 · '+e.message)}
 })
 live.onchange=update
 function abandon(){
  clearTimeout(timer)
  sync.update(null)
  seq++
  if(draftId)post('cancel',{...command(),previewId:draftId}).catch(()=>{})
  draftId=null
  waiting=generating=false
  overlay=null
  problem=''
 }
 function setMode(next){
  mode=next
  list('[data-rmode]').forEach(b=>b.setAttribute('aria-pressed',!action&&b.dataset.rmode===mode))
  if(!planning&&!districtMode&&!refine.active)$('hint').textContent=action==='remove'?'点击路段拆除 · 右键返回编辑 · Ctrl + Z 撤销':action==='upgrade'?'选择下方路型，点击路段升级 · 右键返回编辑':tips[mode]
  scene.dataset.mode=action||mode
  dock(active,quick,action,blocked()||!status().plan)
 }
 function cancelPreset(){
  preset=''
  $('presetOptions').hidden=true
  $('roadPresets').setAttribute('aria-pressed','false')
  overlay=null
 }
 const tools=createRoadTools({
  get:()=>({rules,index:idx,mode,template,px:units(),snap:$('roadSnap').checked,ortho:$('roadOrtho').checked,quick:!!quick}),
  onSelect:i=>{idx=i;fields();update();paint()},
  onMode:setMode,onChange:(next,i)=>apply(next,i,true),
  paint:o=>{overlay=o;if(active){if(!planning&&!districtMode&&!refine.active)$('hint').textContent=o?.tip||tips[mode];paint()}},toast
 })
 function toggle(on){
  active=on
  if(!on)planning=districtMode=false
  blocks.toggle(planning)
  district.toggle(districtMode)
  if(!on)refine.toggle(false)
  $('roadAutoLabel').hidden=!on
  if(!on){live.checked=false;sync.update(null)}
  action='';quick='';hoverRoad=-1
  dock(on,quick,action,false)
  $('workspace').classList.toggle('editingRoads',on)
  inspector.hidden=bar.hidden=$('roadOverlay').hidden=$('roadScale').hidden=!on
  if(on){
   $('viewName').textContent='道路总平面'
   $('viewNo').textContent='R'
   setMode(mode)
  }
 }
 function reset(data,keep=false){
  abandon()
  blocks.reset()
  district.reset()
  refine.reset()
  tools.cancel()
  cancelPreset()
  baseline=current=data
  baseRevision=data.baseRevision
  const was=chosen()?.id
  rules=copy(data.rules)
  idx=keep?rules.roads.findIndex(r=>r.id===was):-1
  if(idx<0&&rules.roads.length)idx=0
  old=[];future=[]
  $('roadLink').checked=false
  comparing=false
  action='';quick='';hoverRoad=-1
  if(!keep)setMode(idx===-1?'draw':'move')
  fields();update();paint()
 }
 let pendingGame=false,gameDraft=null,pendingModules=false
 async function load(fit=false){
  abandon()
  const request=seq,rev=command().baseRevision
  baseline=current=null
  waiting=true
  update()
  try{
   const data=await post('roadread',{})
   if(request!==seq||rev!==command().baseRevision||rev!==data.baseRevision)return
   reset(data,!fit)
   if(fit&&active)allRoads()
   api.loaded?.()
   if(demo&&active){
    const kind=demo
    demo=false
    if(kind==='modules'&&refine.active){
     if(gameDraft){
      if(gameDraft.revision===baseRevision)toast('已保留上次试排。请查看差异，恢复后可以继续修改立面。')
     }else if(!rules.roads.length&&command().baseRevision===1){
      pendingModules=await generateDistrict({...copy(districtDefaults),id:'d_12345678'},false,'modules')
     }else{
      const prior=Object.entries(rules.refine?.edits||{}).find(([,r])=>r.modules)
      if(prior)refine.choose(prior[0])
      pendingModules=true
      update();paint()
     }
    }else if(kind==='game'&&refine.active){
     if(gameDraft){
      // 已有试排仍由工作区展示差异，重开示例不覆盖暂存。
      if(gameDraft.revision===baseRevision)toast('已保留上次试排。查看差异并恢复后，可继续修改建筑。')
     }else if(!rules.roads.length&&command().baseRevision===1){
      if(await generateDistrict({...copy(districtDefaults),id:'d_12345678'},false,'game'))pendingGame=true
     }else{
      const prior=Object.entries(rules.refine?.edits||{}).find(([,r])=>r.author)
      if(prior)refine.choose(prior[0])
      pendingGame=true
     }
    }else if(kind==='studio'&&refine.active){
     if(!rules.roads.length&&command().baseRevision===1){
      if(await generateDistrict({...copy(districtDefaults),id:'d_12345678'},false,'studio')){
       refine.setView('studio')
       initialPreview=seq
      }
     }else if(status().street){
      const prior=Object.entries(rules.refine?.edits||{}).find(([,r])=>r.studio)
      if(prior)refine.choose(prior[0])
      refine.setView('studio')
     }
    }else if(!status().street&&rules.roads.length===1&&rules.roads[0].id==='edge-main'){
     if(kind==='scene'&&districtMode){
      if(await generateDistrict({...copy(districtDefaults),id:'d_12345678'},false,true)){
       allRoads()
       initialPreview=seq
      }
     }else if(kind==='refine'&&refine.active){
      if(await generateDistrict({...copy(districtDefaults),id:'d_12345678'},false,true)&&opening.get('preview')==='ue')initialPreview=seq
     }else if(kind==='district'&&districtMode){
      if(await districtExample()&&opening.get('view')==='mass')initialPreview=seq
     }else if(kind==='blocks'&&planning){
      // 专用演示入口只推送初次有效试排，等待 UE 期间若已编辑则交给用户决定。
      if(await blocks.example(true)&&opening.get('view')==='mass')initialPreview=seq
     }else if(kind==='river')riverTrial()
    }
   }
  }catch(e){
   if(request===seq){
    waiting=false
    problem=e.code==='UNKNOWN_ROUTE'?'当前服务需要更新，请通过新版启动器打开。':e.message
    update()
   }
  }
 }
 function start(plan=false,area=false,fine=false){
  planning=plan
  districtMode=area
  if(active){
   tools.cancel();cancelPreset();action='';quick='';hoverRoad=-1
   blocks.toggle(plan)
   district.toggle(area)
   refine.toggle(fine)
   if(area)allRoads()
   setMode('move')
   fields();update();paint()
   return
  }
  toggle(true)
  refine.toggle(fine)
  if(baseline&&baseRevision===command().baseRevision){
   fields();update();paint();allRoads()
  }else load(true)
 }
 function leave(force=false){
  if(!active)return true
  if(!force&&dirty()&&!confirm('放弃当前未采纳的路网与街坊修改并离开？'))return false
  toggle(false)
  abandon()
  tools.cancel()
  cancelPreset()
  comparing=false
  if(baseline)rules=copy(baseline.rules)
  old=[];future=[]
  $('coords').textContent=''
  return true
 }
 function allRoads(){
  if(refine.fit())return
  if(districtMode&&status().plan&&district.fit())return
  const points=rules.roads.flatMap(r=>sampleRoad(r))
  if(districtMode&&points.length){
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
   const [x,y,r,t]=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
   const pad=.18*(t-y)
   return focus([[x-pad,y],[r+pad,t]],false)
  }
  if(current?.geometry&&!planning)for(const lot of current.geometry.lots)points.push(...lot.polygonCm)
  focus(points,!planning||rules.roads.length<2)
 }
 function snapshot(){return {rules,index:idx,linked:$('roadLink').checked}}
 function apply(next,index=idx,fromGesture=false){
  if(blocked())return false
  if(next.roads.length>48){toast('本街坊最多 48 条街段。');return false}
  for(const locked of rules.roads.filter(r=>r.locked)){
   const replacement=next.roads.find(r=>r.id===locked.id)
   if(!replacement||JSON.stringify({...replacement,locked:true})!==JSON.stringify(locked)){
    toast('该操作会改变锁定路段，请先解锁。');fields();return false
   }
  }
  if(!fromGesture)tools.cancel()
  overlay=null
  if(JSON.stringify(next)!==JSON.stringify(rules)){
   old.push(snapshot());future=[];if(old.length>72)old.shift()
  }
  rules=next
  idx=Math.min(index,rules.roads.length-1)
  fields()
  solve()
  return true
 }
 function rewind(redo){
  if(blocked())return true
  if(tools.active){tools.cancel();return true}
  const stack=redo?future:old
  if(!stack.length)return dirty()||future.length>0
  const next=stack.pop()
  const reverse=redo?old:future
  reverse.push(snapshot())
  rules=next.rules;idx=next.index
  $('roadLink').checked=next.linked
  fields()
  solve()
  return true
 }
 // 单栋编辑先在服务端核对整片试排，失败时保留当前草稿、原楼和编辑器中的未保存修改。
 async function applyAuthor(next,preview,initial,canApply){
  if(blocked()||waiting||!refine.active)throw Error('请等待当前试排完成。')
  const before=seq,base=command()
  const req={...base,rules:next,linkBuildings:$('roadLink').checked,releaseIds:refine.releaseIds(next)}
  if(refine.includeRoutes)req.includeRoutes=true
  generating=true;update()
  try{
   const data=await post('roadpreview',req)
   if(!active||before!==seq||base.baseRevision!==command().baseRevision||!canApply())throw Error('当前楼栋或工程已变化，请重新打开建筑。')
   if(JSON.stringify(next)!==JSON.stringify(rules)){
    old.push(snapshot());if(old.length>72)old.shift()
    future=[]
   }
   // 服务端只保留同一工具最新的试排号，此时旧号已经自动失效。
   draftId=null;abandon()
   current=data;rules=next;draftId=data.previewId
   fields()
  }finally{generating=false;update();paint()}
  if(!preview&&!initial)return current
  if(!status().authorEditing)return '已写入本地试排。打开新版 UE 材质测试窗口即可预览。'
  if(current.issues?.length)return '已保留试排，请先处理场景检查项。'
  try{
   const result=await post('display',{...command(),roads:true,previewId:draftId,...(initial?focusRequest():{})})
   receipt(result)
   return 'UE 已回读 '+result.frontageCount+' 栋，原材质建筑 '+result.authorCount+' 栋。'
  }catch(e){return '本地试排已更新。UE 预览未确认，'+e.message}
 }
 function solve(){
  abandon()
  if(!dirty()){current=baseline;update();paint();return}
  const id=seq
  const req={...command(),rules,linkBuildings:$('roadLink').checked}
  if(refine.includeRoutes&&rules.refine)req.includeRoutes=true
  const released=refine.releaseIds(rules)
  if(released.length)req.releaseIds=released
  waiting=true
  current=null
  update();paint()
  timer=setTimeout(async()=>{
   try{
    const data=await post('roadpreview',req)
    if(seq!==id||data.baseRevision!==command().baseRevision){
     post('cancel',{...command(),previewId:data.previewId}).catch(()=>{})
     return
    }
    current=data
    draftId=data.previewId
   }catch(e){
    if(seq!==id)return
    problem=e.message
   }finally{
    if(seq===id){waiting=false;update();paint()}
   }
  },100)
 }


 function needsViewHint(){
  const focus=focusRequest()
  if(!status().studioEditing)return '可在本地试排。通过单栋精修入口连接 UE 近景。'
  if(refine.sheetName==='interior'&&!focus.focusFloor)return '设置本层用途或家具后可预览室内，当前 UE 取景为沿街外观。'
  return 'UE 取景 · '+(focus.focusFloor?focus.focusFloor+' 层室内':focus.focusView==='roof'?'屋顶俯瞰':'临街近景')+'。可开启自动预览。'
 }
 function update(){
  if(!active)return
  const state=status()
  const busy=state.busy||comparing||generating
  const issues=current?.issues||[],bad=problem||issues[0]?.message
  const modified=dirty(),read=!!baseline,g=current?.geometry
  const delta=modified&&current?.addedIds?`新增 ${current.addedIds.length}　修改 ${current.changedIds.length}　删除 ${current.removedIds.length}`:modified?'待检查':'未修改'
  $('roadState').textContent=waiting||generating?'计算中':bad?'需检查':modified?'试排中':'已载入'
  const plan=g?.frontage,stats=plan?.stats
  $('roadMessage').textContent=generating?'正在生成片区…':waiting?'正在计算路网与街坊…':bad||(refine.active?(refine.drawing?(needsViewHint()):g?.inspection?'双击建筑编辑立面模块。可导出整区构件清单。':'选择生成的沿街建筑开始检查。'):current?.warnings?.[0]?.message)||(districtMode?
   (rules.districts?.length?'范围和参数变动会自动试排，采纳后可整笔撤销。':'在空地拖框试排，也可使用六街坊示例。'):planning?
   (stats?(modified?'采纳将同时保存路网、地块规则和单栋手改。':'选择地块或调整参数以重新试排。'):'点「自动分地」或「沿街排楼」开始试排。'):
   modified?'确认后保存道路和联动结果，可整笔撤销。':'点选或拖动道路。选「直线」开始画新路。')
  $('roadMessage').classList.toggle('bad',!!bad)
  $('roadChange').textContent=waiting?'试算中':delta
  $('roadCommit').disabled=busy||!state.connected||waiting||!modified||!draftId||!current?.commitAllowed||!!bad
  $('roadDiscard').disabled=busy||!read||(!modified&&!problem&&!future.length)
  $('roadReview').disabled=!read||waiting
  $('roadReadout').textContent=`${rules.roads.length} 段　${g?.junctions.length??'—'} 路口`
  $('roadCount').textContent=stats?`${districtMode?g.blocks.length:stats.blockCount} 街坊　${stats.parcelCount} 地块　${stats.buildingCount} 栋`:`${g?.blocks?.length??'—'} 街坊　${planning||districtMode?0:g?.lots?.length??'—'} 地块`
  $('roadCommit').textContent=refine.active?'采纳精修':districtMode?'采纳片区':planning?'采纳街坊':rules.frontage?'采纳路网与街坊':'采纳路网'
  if(planning&&stats)$('roadChange').textContent=`${stats.parcelCount} 宗　${stats.buildingCount} 栋　${plan.lanes.length} 巷`
  $('undo').disabled=busy||!read||(!old.length&&!tools.active&&(modified||!state.undo))
  $('redo').disabled=busy||!read||(!future.length&&(modified||!state.redo))
  $('compare').disabled=!read||!modified||state.busy||generating
  $('compare').textContent=comparing?'正在对照':'按住看原状'
  $('compare').classList.toggle('active',comparing)
  const requiresModules=!state.moduleEditing&&!!g?.frontage?.moduleSummary?.moduleCount
  const needsArt=!state.authorEditing&&g?.frontage?.buildings?.some(b=>b.detail?.author)
  const needsStudio=!state.studioEditing&&g?.frontage?.buildings?.some(b=>b.detail?.studio)
  const needsHost=!!stats?.buildingCount&&(!state.frontageEditing||rules.refine&&!state.detailEditing||needsStudio||needsArt||requiresModules)
  live.disabled=!state.ueRoad||!state.connected||needsHost
  if(live.disabled)live.checked=false
  const valid=state.ueRoad&&!needsHost&&state.connected&&read&&!waiting&&!bad&&(!modified||draftId)
  if(!live.checked||!valid)sync.update(null)
  else if(!busy)sync.update(seq)
  $('display').disabled=busy||sync.pending||!valid
  if(initialPreview===seq&&(planning||districtMode||refine.active)&&!$('display').disabled){
   initialPreview=null
   const id=seq
   if(!live.checked)queueMicrotask(()=>{if(active&&(planning||districtMode||refine.active)&&id===seq)$('display').click()})
  }
  $('display').textContent=state.busy?'请稍候…':sync.running?'UE 生成中…':sync.pending?'待预览…':'UE 预览'
  $('display').title=requiresModules||needsStudio||needsArt?'请通过 Start-City-Studio 打开新版 UE 测试图':state.ueRoad?'向 CityPhase1Test 发送当前道路预览':'需连接支持道路的专用 UE 测试窗口'
  bar.inert=!read||busy||!state.plan
  dock(active,quick,action,bar.inert)
  inspector.querySelector('.scroll').inert=!read||busy
  $('pcgState').textContent=state.pcgEditing?'UE 已就绪':'未连接 PCG'
  const slope=current?.slopes?.find(s=>s.id===chosen()?.id)
  $('slopeNote').textContent=slope?`路面纵坡 ${slope.roadPercent}% · 沿线地形最大坡度 ${+slope.maxPercent.toFixed(2)}%`:'同段端点等高，异高交叉分开计算。'
  $('landRows').textContent=g?`${g.connections?.length??'—'} 组连通路网 · ${g.blocks?.length||0} 个围合街坊 · ${current?.crossings?.length||0} 处跨越`:''
  blocks.refresh()
  district.refresh()
  refine.refresh()
  if(pendingModules&&!waiting&&!generating&&!busy&&refine.active&&refine.selected&&!refine.pending){
   const focus=pendingModules===true
   pendingModules=false
   queueMicrotask(()=>refine.openModules(focus))
  }
  if(pendingGame&&!waiting&&!generating&&!busy&&refine.active&&refine.selected&&!refine.pending){
   pendingGame=false
   queueMicrotask(()=>refine.openAuthor(true))
  }
  api.changed?.()
 }
 function fields(){
  const r=source(),locked=!!chosen()?.locked
  if(quick&&!action&&!presets[quick].every((v,i)=>v===[r.widthCm,r.bikeCm||0,r.walkCm][i]))quick=''
  $('roadSelect').innerHTML=rules.roads.map((r,i)=>`<option value="${i}">${r.locked?'▣ ':''}${String(i+1).padStart(2,'0')}　${esc(r.name|| (r.id==='edge-main'?'沿河路':r.id))}${r.c1?' · 曲线':''}</option>`).join('')+'<option value="-1">＋ 新街段参数</option>'
  $('roadSelect').value=String(idx)
  $('roadLock').textContent=locked?'解锁':'锁定'
  $('roadClear').disabled=!rules.roads.length||rules.roads.some(x=>x.locked)
  $('riverTrial').disabled=rules.roads.length!==1||rules.roads[0]?.id!=='edge-main'||rules.roads[0]?.locked===true
  for(const k of ['roadFocus','roadLock','roadExtend','roadConvert','roadDelete'])$(k).disabled=idx<0||(locked&&['roadConvert','roadDelete'].includes(k))
  $('roadConvert').textContent=r.c1?'转为直线':'添加切线柄'
  const profile={...tpl,bikeCm:0,walkCm:350,...r}
  const width=profile.widthCm, bike=profile.bikeCm,walk=profile.walkCm
  const total=width+2*(walk+bike)
  $('totalSpan').textContent=`总宽 ${m(total)} m`
  $('roadSection').innerHTML=[walk,bike,width,bike,walk].map((w,i)=>w?`<span style="width:${w/total*100}%" class="strip${i}" title="${['人行道','非机动车道','车行道','非机动车道','人行道'][i]} ${m(w)} m">${w/total>.095?m(w):''}</span>`:'').join('')
  for(const el of list('[data-property]',inspector)){
   const [k,j]=el.dataset.property.split('-')
   const value=j!=null?r[k]?.[+j]:k==='radiusCm'?r.radiusCm??rules.radiusCm??600:k==='z'?r.a?.[2]:profile[k]
   el.parentElement.hidden=value==null
   el.disabled=locked||value==null
   el.value=value==null?'':m(value)
  }
  for(const id of ['markings','fixtures'])$(id).checked=rules[id]!==false
  $('trafficSide').value=rules.trafficSide||'inherit'
  for(const key of Object.keys(markingNames)){
   const val=rules.markingStyle?.[key]
   $('mk-'+key).checked=val?.enabled??(key!=='arrow')
   $('ms-'+key).value=Math.round((val?.scale??1)*100)
   $('ms-'+key).disabled=$('mk-'+key).disabled=rules.markings===false
  }
  $('terrainX').value=rules.terrainSlope?.xPercent??0
  $('terrainY').value=rules.terrainSlope?.yPercent??0
  $('pcgTrees').checked=rules.pcg?.enabled??true
  $('pcgSpacing').value=(rules.pcg?.spacingCm??1000)/100
  $('pcgSeed').value=rules.pcg?.seed??19
  $('pcgSpacing').disabled=$('pcgSeed').disabled=!$('pcgTrees').checked
  $('allRadius').checked=r.radiusCm==null
  for(const b of list('[data-rclass]')){
   b.disabled=locked
   b.setAttribute('aria-pressed',presets[b.dataset.rclass].every((v,i)=>v===[width,bike,walk][i]))
  }
 }


 function property(name,value){
  const next=copy(rules),r=next.roads[idx]||template
  const [k,j]=name.split('-')
  if(k==='radiusCm'&&$('allRadius').checked){
   next.radiusCm=value
   for(const row of next.roads)if(!row.locked)delete row.radiusCm
  }else if(k==='z'){
   for(const slot of ['a','b','c1','c2'])if(r[slot])r[slot][2]=value
  }else if(j!=null){
   const p=[...r[k]]
   p[j]=value
   return apply(moveRoadPoint(rules,idx,k,p))
  }else r[k]=value
  apply(next)
 }
 inspector.onchange=e=>{
  const el=e.target,id=el.id
  if(blocked())return
  if(!el.validity.valid){
   toast('数值超出范围，请核对单位和步长。')
   fields();return
  }
  try{
   if(el.dataset.property)return property(el.dataset.property,Math.round(el.valueAsNumber*100))
   if(id==='roadSelect'){
    tools.cancel();idx=Number(el.value)
    fields();update();paint()
    if(idx===-1)setMode('draw')
   }else if(['roadLines','roadLots','roadFixtures'].includes(id))paint()
   else if(id==='roadLink')solve()
   else if(id.startsWith('pcg'))apply({...rules,pcg:{enabled:$('pcgTrees').checked,spacingCm:Math.round($('pcgSpacing').valueAsNumber*100),seed:$('pcgSeed').valueAsNumber}})
   else if(id==='allRadius')property('radiusCm',Math.round($('rd-radiusCm').valueAsNumber*100))
   else if(id==='markings'||id==='fixtures')apply({...rules,[id]:el.checked})
   else if(id==='trafficSide')apply({...rules,trafficSide:el.value})
   else if(id==='terrainX'||id==='terrainY')apply({...rules,terrainSlope:{xPercent:$('terrainX').valueAsNumber,yPercent:$('terrainY').valueAsNumber}})
   else if(id.startsWith('mk-')||id.startsWith('ms-')){
    const k=id.slice(3)
    apply({...rules,markingStyle:{...rules.markingStyle,[k]:{enabled:$('mk-'+k).checked,scale:$('ms-'+k).valueAsNumber/100}}})
   }else if(preset&&['netScale','netAngle'].includes(id))previewPreset(pos)
  }catch(e){toast(e.message);fields()}
 }
 inspector.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input[type=number]'))e.target.blur()}
 list('[data-rclass]').forEach(b=>b.onclick=()=>{
  const [widthCm,bikeCm,walkCm]=presets[b.dataset.rclass]
  if(idx<0){Object.assign(template,{widthCm,bikeCm,walkCm});fields();return}
  const next=copy(rules)
  Object.assign(next.roads[idx],{widthCm,bikeCm,walkCm});apply(next)
 })
 list('[data-rmode]').forEach(b=>b.onclick=()=>{
  cancelPreset()
  action='';hoverRoad=-1
  if(b.dataset.rmode==='move')quick=''
  tools.changeMode(b.dataset.rmode)
  paint()
 })
 $('endRoad').onclick=end
 function quickPick(key){
  if(blocked()||!status().plan)return
  const [widthCm,bikeCm,walkCm]=presets[key]
  const keepUpgrade=action==='upgrade'
  if(action||preset)tools.cancel()
  cancelPreset()
  quick=key;action=keepUpgrade?'upgrade':''
  template={...tpl,widthCm,bikeCm,walkCm}
  if(!keepUpgrade){
   idx=-1
   tools.changeMode(['curve','stroke','branch'].includes(mode)?mode:'draw')
   fields()
  }else setMode('move')
  update();paint()
 }
 function actionMode(next){
  if(blocked()||!status().plan)return
  tools.cancel();cancelPreset()
  action=action===next?'':next
  hoverRoad=-1
  if(action==='upgrade'&&!quick)quick='secondary'
  if(action!=='upgrade')quick=''
  setMode('move');update();paint()
 }
 function end(){
  if(refine.active)return
  if(districtMode)return district.cancel()
  if(action)return actionMode('')
  if(preset){cancelPreset();paint();return}
  tools.finish();update()
 }
 function direct(i){
  const row=rules.roads[i]
  if(!row)return
  if(row.locked)return toast('此路段已锁定，无法修改。')
  const next=copy(rules)
  if(action==='upgrade'){
   const [widthCm,bikeCm,walkCm]=presets[quick]
   Object.assign(next.roads[i],{widthCm,bikeCm,walkCm})
   if(JSON.stringify(next)===JSON.stringify(rules))return toast('已是所选路型。')
  }else if(next.roads.length===1){
   try{apply(cleared(),-1)}catch(e){toast(e.message)}
   return
  }else next.roads.splice(i,1)
  hoverRoad=-1
  apply(next,i)
  setMode('move')
 }
 $('roadFocus').onclick=()=>focus(sampleRoad(chosen()),false)
 $('roadExtend').onclick=()=>tools.extend()
 $('roadConvert').onclick=()=>{
  const r=copy(chosen())
  if(r.c1){delete r.c1;delete r.c2}
  else{
   const lerp=t=>r.a.map((v,k)=>v+(r.b[k]-v)*t)
   r.c1=lerp(.32);r.c2=lerp(.68)
  }
  setMode('move')
  apply(replaceRoad(rules,idx,r))
 }
 $('roadLock').onclick=()=>{
  const next=copy(rules)
  next.roads[idx].locked=!next.roads[idx].locked
  apply(next)
 }
 function cleared(){
  const next=copy(rules),groups=new Map(),kept=new Set(),edits=[],levels={}
  for(const step of next.parcelEdits||[]){
   if(step.op==='create'){groups.set(step.id,{hand:[step],ops:[step],street:false});continue}
   const mixed={hand:[],ops:[],street:false}
   for(const key of step.op==='merge'?step.ids:[step.id]){
    const source=groups.get(key)
    if(!source||source.street)mixed.street=true
    if(source){mixed.hand.push(...source.hand);mixed.ops.push(...source.ops)}
    groups.delete(key)
   }
   mixed.ops.push(step)
   groups.set(step.id,mixed)
  }
  for(const [key,g] of groups){
   if(!g.hand.length)continue
   let target=key
   if(g.street){
    const lot=current?.geometry.lots.find(l=>l.id===key)
    if(!lot)throw Error('混合地块缺少精确轮廓，请先完成计算。')
    const ring=lot.polygonCm,i=lot.frontageIndices?.[0]||0
    target=g.hand[0].id
    edits.push({op:'create',id:target,zCm:g.hand[0].zCm||0,polygonCm:ring.slice(i).concat(ring.slice(0,i))})
   }else g.ops.forEach(e=>kept.add(e))
   if(Object.hasOwn(next.terraceLevels||{},key))levels[target]=next.terraceLevels[key]
  }
  next.roads=[]
  if(next.parcelEdits)next.parcelEdits=next.parcelEdits.filter(e=>kept.has(e)).concat(edits)
  if(next.terraceLevels)next.terraceLevels=levels
  delete next.blockPlans
  delete next.districts
  delete next.districtOnly
  return next
 }
 $('roadDelete').onclick=()=>{
  if(rules.roads.length===1)return $('roadClear').click()
  const next=copy(rules)
  next.roads.splice(idx,1)
  apply(next);setMode('move')
 }
 $('roadClear').onclick=()=>{
  if(!confirm('清空试排路网和自动临街地界？保留楼体和独立手画地块，可撤销。'))return
  try{if(apply(cleared(),-1))setMode('draw')}catch(e){toast(e.message)}
 }
 function insert(roads,{replace=false,fit=true}={}){
  if(!active||blocked())return false
  const next=replace?cleared():copy(rules)
  const start=next.roads.length,used=new Set(next.roads.map(r=>r.id))
  for(const r of roads){
   let id=r.id
   while(used.has(id))id='road_'+unique()
   next.roads.push({...r,id})
   used.add(id)
  }
  if(!apply(next,start))return false
  cancelPreset()
  setMode('move')
  if(fit)focus(roads.flatMap(r=>sampleRoad(r)),false)
  return {added:roads.length}
 }
 $('roadExample').onclick=()=>{
  if(rules.roads.length&&!confirm('用双路口示例替换当前试排路网？采纳前可以撤销。'))return
  try{insert(doubleJunction([5400,-9300,0]),{replace:true})}catch(e){toast(e.message)}
 }
 function riverTrial(){
  const next=copy(rules)
  next.roads.push(
   {id:'west-branch',name:'西侧支路',a:[2350,-800,0],b:[2350,-6500,0],widthCm:700,bikeCm:150,walkCm:270},
   {id:'east-branch',name:'东侧弧形支路',a:[7950,-800,0],b:[9230,-6500,0],c1:[7950,-3300,0],c2:[9440,-3900,0],widthCm:740,bikeCm:150,walkCm:270})
  next.markingStyle={...next.markingStyle,arrow:{enabled:true,scale:1}}
  if(apply(next,2)){
   setMode('move')
   focus([[0,3700],[10800,-7200]],false)
   toast('两条河岸支路正在试排，尚未写入工程。')
  }
 }
 $('riverTrial').onclick=riverTrial
 $('roadImport').onclick=()=>{
  cancelPreset();tools.cancel()
  const rev=baseRevision
  openImport({post,rules:copy(rules),toast,center:center(),onApply:(rows,options)=>{
   if(baseRevision!==rev)throw Error('工程已更新，请重新导入。')
   return insert(rows,options)
  }})
 }
 function pattern(p){
  const scale=+$('netScale').value*100,ang=+$('netAngle').value*Math.PI/180
  const point=(x,y)=>[Math.round(p[0]+scale*(Math.cos(ang)*x-Math.sin(ang)*y)),Math.round(p[1]+scale*(Math.sin(ang)*x+Math.cos(ang)*y)),chosen()?.a[2]??0]
  const tag=unique()
  const style=Object.fromEntries(Object.keys(tpl).filter(k=>Number.isFinite(source()[k])).map(k=>[k,source()[k]]))
  return patterns[preset][1].map(([x,y,a,b],i)=>({...style,a:point(x,y),b:point(a,b),id:(preset==='square'&&i>=4&&i<8?'sqpark_':'net_')+tag+'_'+i}))
 }
 function previewPreset(p){
  pos=p
  overlay={roads:rules.roads.concat(pattern(p)),index:-1}
  paint()
 }
 function setPreset(k){
  tools.cancel()
  preset=k
  $('presetOptions').hidden=false
  $('roadPresets').setAttribute('aria-pressed','true')
  list('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.preset===k))
  previewPreset(center())
 }
 list('[data-preset]').forEach(b=>b.onclick=()=>setPreset(b.dataset.preset))
 $('roadPresets').onclick=()=>{if(preset){cancelPreset();paint()}else setPreset('grid')}
 $('placeRoads').onclick=()=>insert(pattern(center()))
 $('roadDiscard').onclick=()=>{reset(baseline);allRoads();toast('道路修改已放弃，工程未改变。')}
 $('roadCommit').onclick=async()=>{
  tools.finish()
  const rev=baseRevision
  await commit(draftId)
  if(command().baseRevision===rev&&active)solve()
 }
 $('rulesOpen').onclick=()=>{
  const rev=baseRevision
  dialog('道路规则 · 厘米',`<textarea id="roadJSON" spellcheck="false" aria-label="道路规则"></textarea><p id="jsonError"></p><div class="row"><button id="roadSaveFile">导出 JSON</button><button class="primary" id="roadParse">应用到试排</button></div>`)
  $('roadJSON').value=JSON.stringify(rules,null,2)
  $('roadSaveFile').onclick=()=>{
   const file=new Blob([$('roadJSON').value],{type:'application/json'})
   const url=URL.createObjectURL(file)
   const a=document.createElement('a')
   a.href=url;a.download='CityPhase1Test-Roads.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  $('roadParse').onclick=async()=>{
   try{
    const next=JSON.parse($('roadJSON').value)
    if(command().baseRevision!==rev)throw Error('工程已更新。')
    $('roadParse').disabled=true
    const checked=await post('roadpreview',{...command(),rules:next,linkBuildings:$('roadLink').checked})
    if($('dialog').open&&command().baseRevision===rev&&apply(checked.rules,0)){
     $('dialog').close();allRoads()
    }
   }catch(e){if($('jsonError'))$('jsonError').textContent=e.message}
   finally{if($('roadParse'))$('roadParse').disabled=false}
  }
 }


 $('roadReview').onclick=()=>{
  const g=current?.geometry
  if(!g)return dialog('道路检查',`<p>${esc(problem)}</p>`)
  const items=[...current.issues,...current.warnings||[]]
  const delta=[['新增','addedIds'],['修改','changedIds'],['移除','removedIds']].map(([k,id])=>{
   const rows=current[id]||[]
   const n=prefix=>rows.filter(key=>key.startsWith('frontage/'+prefix)).length
   const visible=rows.filter(key=>!key.startsWith('frontage/')).map(key=>rules.roads.find(r=>r.id===key)?.name||(key==='street/rules'?'全局规则':key))
   if(n('p-')||n('b-')||n('l-'))visible.push(`${n('p-')} 宗 · ${n('b-')} 栋 · ${n('l-')} 巷`)
   return `<dt>${k}</dt><dd>${esc(visible.join('、')||'—')}</dd>`
  }).join('')
  const warning=items.map((q,i)=>`<p>${esc(q.message)} ${esc(q.remedy||'')} ${q.locationCm?`<button data-problem="${i}">定位</button>`:''}</p>`).join('')
  const rows=g.centerlines.map((line,i)=>`<tr><td>${esc(line.id)}</td><td>${m(line.lengthCm)}</td><td>${m(line.pointsCm[0][2]||0)}</td><td>${+(current.slopes?.find(x=>x.id===line.id)?.maxPercent||0).toFixed(2)}%</td></tr>`).join('')
  const crossing=(current.crossings||[]).map(c=>`<p>${esc(c.roadIds.join(' × '))}　跨越净高差 ${m(c.clearanceCm)} m，路网不相连。</p>`).join('')
  const linked=Object.keys(current.linkedResults||{}).map(k=>k==='zone-east'?'东段':'西段')
  const s=g.frontage?.stats
  const areas=s?`<h3>用地平衡 · m²</h3><dl><dt>街坊净地</dt><dd>${s.blockAreaM2}</dd><dt>临街宗地</dt><dd>${s.parcelAreaM2}</dd><dt>通院巷</dt><dd>${s.laneAreaM2}</dd><dt>其余用地</dt><dd>${s.unassignedM2}</dd><dt>楼体占地</dt><dd>${s.footprintM2}</dd><dt>总楼面</dt><dd>${s.grossFloorAreaM2}</dd></dl>`:''
  dialog(planning?'街坊检查与用地平衡':'道路检查与影响范围',`<p>${esc($('roadReadout').textContent)} · ${esc($('landRows').textContent)} · ${g.components.length} 个构件</p>${warning}${crossing}<dl>${delta}<dt>联动建筑</dt><dd>${linked.join('、')||'保持位置'}</dd><dt>街坊面积</dt><dd>${(g.blocks||[]).map(b=>Math.round(b.areaM2)+' m²').join('、')||'—'}</dd></dl>${areas}
   <p>各段按统一标高铺设。地形坡度根据输入的 X、Y 现况坡度沿中线采样。</p>
   <table><thead><tr><th>道路</th><th>长度 / m</th><th>标高 / m</th><th>地形坡度</th></tr></thead><tbody>${rows}</tbody></table>`)
  list('[data-problem]').forEach(b=>b.onclick=()=>{$('dialog').close();focus([items[+b.dataset.problem].locationCm],false)})
 }
 function model(){
  if(!active){
   if(!baseline||baseRevision!==command().baseRevision||!status().street)return ''
   return roadLayer({data:baseline,editing:false,showLots:false,mass:!status().plan},units())
  }
  const px=units(),length=[.5,1,2,5,10,20,50,100,200,500,1000,2000].find(n=>n*100/px>=52)||2000
  $('roadScale').style.width=length*100/px+'px'
  $('roadScale').textContent=length+' m'
  const detail=refine.active?refine.model(px,comparing):null
  return roadLayer({editing:!districtMode&&!refine.active,selection:idx,data:detail?.data||(comparing?baseline:current||{rules}),overlay:comparing?null:overlay,
   ...blocks.selection,lotId:detail?.lotId||blocks.selection.lotId,planning:planning||districtMode||refine.active,mass:!status().plan,
   action,hoverRoad,profile:presets[quick],baseRules:rules,
   issues:comparing?[]:current?.issues,showLines:$('roadLines').checked,showLots:$('roadLots').checked,
   showFixtures:$('roadFixtures').checked,compare:comparing},px)+(districtMode&&!comparing?district.overlay(px):'')+(detail?.above||'')
 }
 function key(e){
  if(!active||blocked())return false
  const k=e.key.toLowerCase()
  if((e.ctrlKey||e.metaKey)&&k==='enter'){$('roadCommit').click();return true}
  if(refine.active)return refine.key(e)
  if(districtMode)return district.key(e)
  if(planning)return !e.ctrlKey&&!e.metaKey&&!e.altKey&&blocks.key(k)
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
   if(['4','5','6'].includes(k)){quickPick(Object.keys(presets)[+k-4]);return true}
   if(k==='u'||k==='x'){actionMode(k==='u'?'upgrade':'remove');return true}
  }
  if(k==='escape'&&action){actionMode('');return true}
  if(['control','shift','meta'].includes(k))tools.modifiers(e)
  if(k==='delete')$('roadDelete').click()
  else if(k==='enter')end()
  else if(k==='escape'){
   if(preset)cancelPreset()
   else if(tools.active)tools.cancel()
   else tools.changeMode('move')
   paint()
  }else return false
  return true
 }
 function pointer(type,e,p){
  if(blocked())return
  if(refine.active)return refine.pointer(type,e)
  if(districtMode)return district.pointer(type,e,p)
  if(planning)return type==='down'&&blocks.pick(e)
  if(action){
   const i=tools.hit(e,p)
   if(type==='down')direct(i)
   else if(type==='move'&&i!==hoverRoad){hoverRoad=i;paint()}
   return true
  }
  if(preset){
   if(type==='down')insert(pattern(p))
   if(type==='move')previewPreset(p)
   return true
  }
  return tools[type](e,p)
 }
 // 工作区只保留输入和选择。恢复时重新走路网校验，旧试排号永远不复用。
 function capture(){
  if(!active||!baseline||command().baseRevision!==baseRevision)return
  const block=blocks.selection
  const selection={road:chosen()?.id,district:district.selected?.options.id,block:block.blockId,
   parcel:block.lotId,building:refine.active?refine.selected?.id:undefined,sheet:refine.sheetName,studio:refine.drawing?refine.captureStudio():undefined}
  const draft=dirty()?{...snapshot(),releaseIds:refine.releaseIds(rules)}:null
  const g=current?.geometry
  const count={roads:rules.roads.length,blocks:g?.blocks.length,buildings:g?.frontage?.buildings.length,
   added:current?.addedIds?.length,changed:current?.changedIds?.length,removed:current?.removedIds?.length}
  return {selection,draft,count}
 }
 function restoreSelection(s={}){
  if(!active)return
  if(s.road){
   const i=rules.roads.findIndex(r=>r.id===s.road)
   if(i>=0){idx=i;fields()}
  }
  if(districtMode&&s.district)district.choose(s.district)
  if(planning&&s.block)blocks.select(s.block,s.parcel||'')
  if(refine.active)refine.restoreSelection(s.building,s.sheet,s.studio)
 }
 async function restoreDraft(work){
  if(blocked()||waiting||!active)return false
  const {rules:next,index,linked,releaseIds}=work.draft
  // 校验服务器上的完整候选后才替换当前草案。恢复既不提交也不触发 UE 预览。
  const rev=command().baseRevision
  const stamp=seq
  generating=true;update()
  try{
   const data=await post('roadpreview',{...command(),rules:next,linkBuildings:!!linked,releaseIds:releaseIds||[]})
   if(!active||stamp!==seq||rev!==command().baseRevision)return false
   live.checked=false
   old.push(snapshot());future=[]
   abandon()
   draftId=data.previewId
   current=data
   rules=copy(next)
   idx=Math.min(index??0,rules.roads.length-1)
   $('roadLink').checked=!!linked
   refine.restoreReleases(releaseIds)
   tools.cancel();cancelPreset();setMode('move')
   fields();update();paint()
   return true
  }finally{generating=false;update()}
 }
 return {start,leave,load,allRoads,update,model,pointer,key,rewind,capture,restoreSelection,restoreDraft,
  get stage(){return {data:current,district:districtMode?district.selected:null,
   building:refine.active?refine.selected:null,busy:blocked()||waiting||refine.pending,comparing}},
  get drawingDistrict(){return districtMode&&district.armed},
  decorateSelection(){if(refine.active)refine.decorateSelection?.()},
  get multi(){return refine.active&&refine.multi},
  get placing(){return tools.active||!!preset||!!action||!!quick},
  get settled(){return !!baseline&&!waiting&&!generating&&!refine.pending&&baseRevision===command().baseRevision},
  patchDistrict:options=>generateDistrict(options,false),
  patchBuilding:patch=>refine.applyPatch(patch),
  focusRoad(id){
   const i=rules.roads.findIndex(r=>r.id===id)
   if(i<0)return
   idx=i;tools.cancel();action='';quick='';setMode('move')
   fields();update();focus(sampleRoad(chosen()),false)
  },
  generate:mode=>{if(planning&&!blocked())blocks.mode(mode)},
  receipt,
  focusRequest,openModules:()=>refine.openModules(false),
  resumeModules:()=>{if(refine.active){pendingModules='restored';update()}},resumeGame:w=>{gameDraft=w},
  get refining(){return refine.active},get drawing(){return refine.drawing},
  sheet:()=>refine.sheet(comparing),detailView:refine.setView,
  get active(){return active},get planning(){return planning},get districtMode(){return districtMode},get previewId(){return draftId},
  get linked(){return !comparing?current?.linkedResults:null},
  get dirty(){return dirty()},
  sync(){if(active||status().street)load();else baseline=null},
  compare(on){if(on&&$('compare').disabled)return;comparing=on;paint();update()},
  finish:end,cancel:()=>districtMode?district.cancel():tools.cancel(),leavePointer:()=>{hoverRoad=-1;tools.leave()},
  modifiers:e=>tools.modifiers(e)}

}
