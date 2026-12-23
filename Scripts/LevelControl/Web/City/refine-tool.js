import {refineOverlay} from './refine-view.js'
import {createModuleHost} from './module-host.js'
import {createBuildingAuthor} from './building-author.js'
import {createStudio,studioConflict} from './studio-editor.js'
const $=id=>document.getElementById(id)
const defaults={limits:{heightM:20,walkLimitM:150,serviceLimitM:120},defaults:{facade:'auto',roof:'auto',interior:'none'},edits:{}}
const copy=structuredClone
const pad=n=>String(n).padStart(2,'0')
const opts=(items)=>Object.entries(items).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')
const choice=(key,text,items)=>`<label>${text}<select id="refine${key}">${opts(items)}</select></label>`
const number=(key,text,min,max,step=1)=>`<label>${text}<input type="number" id="refine${key}" min="${min}" max="${max}" step="${step}" required></label>`
const styles={auto:'自动',modern:'现代玻璃',brick:'砖墙',stone:'石材'}
const views={map:'街区',studio:'快调',facade:'立面',roof:'屋顶',interior:'室内',section:'剖面'}
const looks={
 modern:{name:'玻璃商铺',interior:'shop',roof:'equipment',bays:3},
 brick:{name:'红砖住宅',interior:'residential',roof:'flat',bays:4},
 stone:{name:'石材办公',interior:'office',roof:'equipment',bays:5}
}
const paths={both:'全部',walk:'步行',service:'后勤'}
const segment=(name,set)=>Object.entries(set).map(([id,t])=>`<button data-${name}="${id}">${t}</button>`).join('')
const metres=r=>r?.reachable?`${r.lengthM.toFixed(1)} m`:'不可达'
function install(){
 $('roadBar').insertAdjacentHTML('afterend',`<div id="refineBar" hidden>
  <button id="editBuilding" class="primary" title="按建筑、面、层、开间拆分，导出模块清单 · Enter">立面模块</button>
  <div>${segment('inspect',views)}</div><span class="spacer"></span>
  <div id="refinePaths">${segment('path',paths)}</div>
  <button id="refinePin" title="把当前试排保留为 A 方案。再修改后按住 B 对照">固定 A</button>
 </div>`)
 $('roadDock').insertAdjacentHTML('afterend','<div id="refineDock" hidden></div>')
 $('roadInspector').querySelector('.title').insertAdjacentHTML('afterend',`<div id="refineBody" hidden>
 <div id="refineEmpty"><h3>选择沿街建筑</h3><p>先在片区或街坊工具中生成楼栋，再回到这里调整建筑外观。</p><button id="refineGo" class="primary">进入片区</button></div>
 <div id="refineEditor">
  <section class="roadGroup">
    <div class="row"><h3>单栋精修</h3><button id="refineReset" class="text">恢复自动</button></div>
    <div class="row" id="refineSelect"><select id="refinePick" aria-label="选择楼栋"></select><button id="refineFocus">定位</button><button id="refineLock">锁定</button></div>
    <p id="refineSize"></p>
    <div class="row"><button id="hudsonGenerate" title="按当前试排的地块和层数重新装配全部建筑。保留工程中的原立面编辑。需先启动 Hudson 街区测试图。">用 Hudson 重组街区</button></div>
    <div id="authorInfo" hidden><div class="row"><button class="primary" id="editAgain">修改建筑</button><button id="releaseAuthor">转回快调</button></div><p id="authorSummary"></p></div>
    <div class="roadGrid">${number('Floors','层数',1,12)}${choice('Interior','首层用途',{none:'空置',shop:'商铺',office:'办公',residential:'住宅'})}</div>
  </section>
  <section class="roadGroup">
   <div class="row"><h3>立面与屋顶</h3><span id="refineProtection"></span></div>
   <div id="refineMulti" hidden>
    <div class="row"><strong id="refineMultiCount" role="status"></strong><button id="refineMultiClear" title="取消多选，保留主选楼栋 (Esc)">取消多选</button></div>
    <p id="refineMultiNote"></p>
   </div>
   <div id="refineLooks">${Object.entries(looks).map(([key,o])=>`<button data-look="${key}" title="同时更新立面、开间、首层和独立屋顶"><i aria-hidden="true"></i>${o.name}</button>`).join('')}</div>
   <div class="roadGrid">${choice('Facade','沿街立面',styles)}${number('Bays','开间数',1,6)}
   ${choice('Roof','屋顶形式',{auto:'自动',flat:'平屋顶',equipment:'设备屋顶'})}<label>相邻屋顶<button id="refineJoin">与邻楼合顶</button></label></div>
   <details id="refineAssets"><summary>构件与 P1 体块</summary>
    <label>立面构件键<input list="refineCatalog" id="refinePart" maxlength="80" placeholder="留空使用参数立面"></label>
    <datalist id="refineCatalog"><option value="metro_facade/grid_400"></option><option value="aurelle/Brick"></option><option value="aurelle/Ashlar"></option></datalist>
    <p>按构件键匹配预览风格。缺件保留白模。</p>
    <input type="file" id="refineFile" accept=".obj,.stl,.glb,.3dm" hidden>
    <div class="row"><button id="refineImport">导入 P1 体块</button><button id="refineRelease">解除体块</button></div>
    <p id="refineP1"></p>
   </details>
  </section>
  <section class="roadGroup">
    <div class="row"><h3>批量样式</h3><span id="refineSafe"></span></div>
    <div class="row refineInline"><label for="refineBulk">全区默认立面</label><select id="refineBulk">${opts({...styles,mixed:'街景混搭'})}</select></div>
    <p>手改立面优先。锁定、合顶和 P1 体块均保留。</p>
  </section>
  <section class="roadGroup">
   <details id="refineExtras"><summary>门位与穿廊</summary>
   <div class="roadGrid">${number('Door','主入口位置 / %',10,90)}${number('Service','后门位置 / %',10,90)}</div>
   <div class="row refineInline"><label for="refineCorridor">穿廊权限</label><select id="refineCorridor">${opts({closed:'关闭',walk:'仅步行',service:'仅后勤',both:'步行与后勤'})}</select></div>
    <label class="refineCheck"><input id="refineRoutes" type="checkbox">显示通行路线与距离提示</label>
    <div id="refineAccess" hidden>
     <span id="refineVia"></span>
     <div id="refineDistances"></div>
     <div class="roadGrid">${number('Walk','步行 / m',1,3000,.1)}${number('Freight','后勤 / m',1,3000,.1)}</div>
    </div>
   </details>
  </section>
  <section class="roadGroup">
   <div class="row"><h3>场景检查</h3><button class="text" id="refineNext">下一项</button></div>
   <div class="row refineInline"><label for="refineHeight">楼高上限 / m</label><input type="number" id="refineHeight" min="1" max="100" step="0.1" required></div>
   <div id="refineIssues"></div>
  </section>
  <p id="refineFeedback"></p>
 </div></div>`)
}
function readBytes(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(Error('无法读取体块文件。'))
  reader.readAsDataURL(file)
 })
}
export function createRefineTool({read,change,applyAuthor,post,command,linked,focus,paint,toast,scene,status,showView}){
 install()
 let active=false,view='map',path='both',id='',source=null,base=null,latest=null,requested=null,reading=false,uploading=false
 let cursor=-1,lastPick='',lastModel=null,lastIssues=null,autoFit=false
 let hudsonBusy=false
 const releases=new Set()
 const extras=new Set()
 const buttons=attr=>[...$('refineBar').querySelectorAll(`[data-${attr}]`)]
 const rows=data=>data?.geometry?.frontage?.buildings||[]
 const selected=data=>rows(data).find(b=>b.id===id)
 const config=()=>read().rules.refine||defaults
 const edit=key=>config().edits[key]||{}
 function protectedLook(b){
  const row=edit(b.id),d=b.detail
  return !!(row.locked||row.partner||row.p1||row.part||row.author||row.modules||row.studio||d.roofGroup||d.p1||d.fallback)
 }
 const lookTargets=list=>list.filter(b=>(b.id===id||extras.has(b.id))&&!protectedLook(b))
 const blocked=()=>read().busy||read().waiting||reading||uploading
 const current=()=>source||latest
 const studio=createStudio({scene,change:changeOne,refresh,paint,toast,setView,
  read:()=>({active,view:active?view:'map',b:selected(current()),row:edit(id),blocked:!!(blocked()||read().problem),compare:read().comparing})})
 const author=createBuildingAuthor({toast,
  read:()=>{
   const list=rows(current()),building=selected(current())
   return {building,name:building?selectedName(building,list):'',revision:command().baseRevision,row:edit(id),
    blocked:!active||blocked()||!!read().problem,context:()=>({
     neighbors:list.filter(v=>v.id!==id&&v.blockId===building?.blockId),
     roads:current().geometry.components.filter(c=>Math.hypot(c.positionCm[0]-building.doorCm[0],
      c.positionCm[1]-building.doorCm[1])<5200+Math.hypot(...c.sizeCm)*.5)
      .map(({role,streetPart,positionCm,sizeCm,yawDegrees,id})=>({role,streetPart,positionCm,sizeCm,yawDegrees,lens:id.endsWith('/lens')}))
    })}
  },
  async accept(data,initial,canApply){
   const b=selected(current()),next=copy(config()),row=next.edits[id]||{anchor:b.anchor}
   if(!b||row.locked||row.partner)throw Error('当前楼栋不可改，请核对锁定与合顶状态。')
   const {author,floors,bays,doorPct,facade,interior,roof}=data
   if(!author||!author.parts?.length)throw Error('请先生成有效建筑。')
   if(row.p1&&floors!==b.floors)throw Error('请先解除 P1 体块，再改层数。')
   delete row.part
   Object.assign(row,{author,floors,bays,doorPct,facade,interior,roof})
   if(row.corridor&&row.corridor!=='closed')row.servicePct=doorPct
   next.edits[id]=row
   if(view!=='map')setView('map')
   return applyAuthor({...read().rules,refine:next},data.preview===true,initial,canApply)
  }
 })
 const modules=createModuleHost({toast,post,command,pick,
  read:()=>({active,id,blocked:blocked()||!!read().problem,data:current(),rules:read().rules,config:config()}),
  request:rules=>({...command(),rules,releaseIds:releaseIds(rules),linkBuildings:linked()}),
  apply:(rules,check)=>applyAuthor(rules,false,false,check)
 })
 function openModules(initial=false){
  if(edit(id).author)return author.open()
  if(edit(id).studio&&selected(current())?.detail.studio)return setView('studio')
  extras.clear()
  if(view!=='map')setView('map')
  return modules.open(initial)
 }
 const routing=()=>active&&$('refineRoutes').checked
 const showRoutes=report=>routing()&&report?.includeRoutes===true
 const visibleIssues=report=>showRoutes(report)?report.issues:report.issues.filter(i=>!['NO_ACCESS','DISTANCE'].includes(i.code))
 const releaseIds=rules=>[...releases].filter(key=>!rules.refine?.edits[key]?.author)
 const disabled=(key,on)=>{$('refine'+key).disabled=!!on}
 const value=(key,val)=>{const el=$('refine'+key);if(document.activeElement!==el||key==='Pick')el.value=val}
 const selectedName=(b,list)=>'楼栋 '+pad(list.indexOf(b)+1)
 const currentBox=()=>{const {x,y,width,height}=scene.viewBox.baseVal;return [x,y,width,height]}
 function toggle(on){
  active=on
  $('workspace').classList.toggle('refining',on)
  $('refineBar').hidden=$('refineBody').hidden=$('refineDock').hidden=!on
  if(!on){modules.close();author.close();studio.close();$('workspace').classList.remove('refineSheetOpen');extras.clear();view='map';$('refineRoutes').checked=false;$('refineExtras').open=false;lastIssues=null;return}
  $('roadInspector').querySelector('.title strong').textContent='场景精修'
  $('roadInspector').querySelector('.scroll').scrollTop=0
  autoFit=true
 }
 function reset(){
  extras.clear()
  source=base=latest=lastModel=lastIssues=requested=null
  lastPick='';cursor=-1;reading=false;releases.clear();autoFit=true
  $('refineFeedback').textContent=''
 }
 function fit(){
  const data=current(),b=selected(data)
  if(!active||!b)return false
  if(view!=='map'){studio.fit();return true}
  const block=data.geometry.blocks.find(x=>x.id===b.blockId)
  focus(block?.polygonCm||b.footprintCm,false)
  return true
 }
 function pick(key,locate=false){
  if(!key||blocked())return
  extras.clear()
  id=key
  if(locate)view='map'
  refresh()
  if(locate)fit()
  paint()
 }
 function clearMulti(){
  if(!extras.size)return
  extras.clear()
  refresh();paint()
 }
 function decorateSelection(){
  if(!active||view!=='map'||read().comparing||!extras.size)return
  const selectedExtras=new Map(rows(current()).filter(b=>extras.has(b.id)).map(b=>[b.id,b]))
  for(const node of scene.querySelectorAll('[data-building-id]')){
   const b=selectedExtras.get(node.dataset.buildingId)
   if(!b)continue
   node.dataset.multiSelected='true'
   node.dataset.multiProtected=String(protectedLook(b))
  }
 }
 function pointer(type,e){
  if(view!=='map')return true
  if(type!=='down')return false
  const target=e.target.closest('[data-building-id],[data-lot-id]')
  const listing=rows(current())
  const key=target&&(target.dataset.buildingId||listing.find(b=>b.parcelId===target.dataset.lotId)?.id)
  if(!key){if(!e.shiftKey)clearMulti();return false}
  if(e.shiftKey){
   if(blocked()||!listing.some(b=>b.id===key))return true
   if(key===id){
    if(!extras.size)return true
    id=extras.values().next().value
    extras.delete(id)
   }else if(!extras.delete(key))extras.add(key)
   refresh();paint()
   return true
  }
  pick(key)
  return true
 }
 function setView(next,fromApp=false){
  if(next!=='map'&&edit(id).author)return author.open()
  if(!fromApp&&next!=='map'&&!status().plan)showView('plan')
  if(next!=='map')extras.clear()
  view=next
  if(next!=='map')$('roadInspector').querySelector('.scroll').scrollTop=0
  refresh();paint()
 }
 function record(mutator){
  if(blocked()||!selected(current()))return
  const next=copy(config())
  const b=selected(current())
  const row=next.edits[id]||{anchor:b.anchor}
  if(mutator(next,row,b)===false)return
  for(const target of rows(current())){
   const candidate=next.edits[target.id]
   if(!candidate?.studio)continue
   const error=studioConflict(target,candidate)
   if(error){
    document.activeElement?.blur();lastPick='';refresh();paint();toast(error)
    return
   }
  }
  change({...read().rules,refine:next})
 }
 function changeOne(patch){
  record((next,row,b)=>{
   if(row.locked)return false
   if(row.author&&patch.author!==null){toast('请在「修改建筑」中调整原版配方。');return false}
   for(const [k,v] of Object.entries(patch))if(v==null)delete row[k];else row[k]=v
   if('facade' in patch)delete row.part
   if(row.corridor&&row.corridor!=='closed'){
    const t=patch.servicePct??row.doorPct??50
    row.doorPct=row.servicePct=t
   }
   next.edits[id]=row
  })
 }
 function freeze(b,row){
  return {...row,anchor:b.anchor,floors:b.floors,facade:b.detail.facade,interior:b.detail.interior,
   roof:row.roof||config().defaults.roof,bays:b.detail.bays}
 }
 const partner=b=>b?.mates?.find(k=>!edit(k).locked&&!edit(k).partner&&!edit(k).author&&!edit(k).p1)
 function join(){
  record((next,row,b)=>{
   const key=row.partner||partner(b)
   if(!key||row.locked||edit(key).locked)return false
   if(row.partner){
    delete row.partner
    delete next.edits[key].partner
   }else{
    const other=rows(current()).find(v=>v.id===key)
    next.edits[key]={...freeze(other,edit(key)),partner:id,roof:'flat',floors:b.floors}
    next.edits[id]={...freeze(b,row),partner:key,roof:'flat'}
   }
  })
 }
 function restore(){
  record((next,row)=>{
   if(row.locked||row.partner&&edit(row.partner).locked)return false
   if(row.partner)delete next.edits[row.partner].partner
   releases.add(id)
   delete next.edits[id]
  })
 }
 async function upload(file){
  if(!file||blocked())return
  if(!file.size||file.size>32*1024*1024)return toast('请选择 32 MiB 以内的封闭体块。')
  const b=selected(current()),rules=read().rules
  uploading=true;refresh()
  try{
   const {p1}=await post('p1mass',{...command(),format:file.name.split('.').pop().toLowerCase(),data:await readBytes(file)})
   if(!active||read().rules!==rules||id!==b.id)return
   if(p1.widthCm>b.envelopeCm[0]+.05||p1.depthCm>b.envelopeCm[1]+.05)throw Error('体块超出原楼可建范围，请缩小模型。')
   uploading=false
   changeOne({...freeze(b,edit(id)),p1,floors:Math.round(p1.heightCm/330)})
  }catch(e){toast(e.message)}
  finally{uploading=false;refresh()}
 }
 function populate(data,list,b,report){
  const row=edit(id),d=b.detail
  if(lastModel!==data){
   $('refinePick').replaceChildren(...list.map((v,i)=>new Option(`${selectedName(v,list)} · ${v.floors} 层${edit(v.id).locked?' · 锁定':v.detail.p1?' · P1':''}`,v.id)))
  }
  if(lastPick!==id||lastModel!==data){
   const values={Pick:id,Floors:b.floors,Interior:d.interior,Facade:d.facade,Bays:d.bays,
    Door:row.doorPct??50,Service:row.servicePct??50,Corridor:row.corridor||'closed',Roof:row.roof||config().defaults.roof,Part:row.part||'',
    Bulk:config().defaults.facade,Height:report.limits.heightM,Walk:report.limits.walkLimitM,Freight:report.limits.serviceLimitM}
   for(const [key,v] of Object.entries(values))value(key,v)
   lastPick=id;lastModel=data
  }
  $('refineSize').textContent=`楼高 ${(b.heightCm/100).toFixed(1)} m　面宽 ${(Math.hypot(...b.footprintCm[1].map((v,i)=>v-b.footprintCm[0][i]))/100).toFixed(1)} m　${b.detail.p1?'P1 重点楼':row.anchor?'手工精修':'自动生成'}`
  const other=list.find(x=>x.id===(row.partner||partner(b)))
  $('refineProtection').textContent=d.fallback?'缺件 · 白模':row.locked?'已锁定':row.partner?'手工合顶':row.part?'手工构件':row.facade?'手改立面':'随批量样式'
  $('refineLock').textContent=row.locked?'解锁':'锁定'
  $('refineLock').setAttribute('aria-pressed',!!row.locked)
  $('refineJoin').textContent=row.partner?'解除合顶':other?'合顶 · '+pad(list.indexOf(other)+1):'无共墙邻楼'
  $('refineP1').textContent=uploading?'正在解析体块…':row.p1?`${row.p1.format.toUpperCase()} · 原高 ${row.p1.heightCm/100} m · 对齐到 ${b.floors} 层`:
   '单个矩形体块，按前墙居中。支持 OBJ、GLB、STL、3DM，按 3.3 米层高取整。'
  $('refineSafe').textContent=`${report.protectedCount} 栋有手改`
  for(const key of ['Door','Service','Bays','Corridor','Interior','Facade','Roof','Part','Import','Release','Floors','Join','Reset'])disabled(key,row.locked)
  disabled('Reset',!row.anchor||row.locked||row.partner&&edit(row.partner).locked)
  disabled('Floors',row.locked||row.p1||row.partner)
  disabled('Roof',row.locked||row.partner)
  disabled('Join',row.locked||row.p1||d.fallback||!other||other&&edit(other.id).locked)
  disabled('Import',row.locked||row.partner)
  disabled('Release',row.locked||!row.p1)
  disabled('Part',row.locked||row.partner)
  $('studioKit').disabled=$('refinePart').disabled
  $('studioKit').value=Array.from($('studioKit').options).some(o=>o.value===(row.part||''))?row.part||'':'custom'
  disabled('Corridor',row.locked||d.fallback)
  const authored=!!row.author
  $('authorInfo').hidden=!authored
  $('editAgain').disabled=$('releaseAuthor').disabled=!!row.locked
  if(authored){
   $('authorSummary').textContent=row.author.state.name+' · '+row.author.parts.length+' 件 · 使用原建筑材质'
   $('refineProtection').textContent='原版配方'
   for(const key of ['Floors','Interior','Door','Service','Bays','Corridor','Facade','Roof','Part','Import','Release','Join'])disabled(key,true)
   $('studioKit').disabled=true
  }
  const batch=extras.size>0,targets=batch?lookTargets(list):[b]
  $('refineMulti').hidden=!batch
  if(batch){
   const count=extras.size+1,skipped=count-targets.length
   $('refineMultiCount').textContent=`已选 ${count} 栋 · 可改 ${targets.length} 栋`
   $('refineMultiNote').textContent=`下方三套外观可批量套用，单项参数仅改主选楼栋 ${pad(list.indexOf(b)+1)}。`+
    (skipped?`跳过 ${skipped} 栋受保护建筑。`:'')
  }
  for(const el of $('refineLooks').children){
   const look=looks[el.dataset.look]
   el.disabled=batch?!targets.length:!!row.locked||authored
   el.setAttribute('aria-pressed',targets.length>0&&targets.every(v=>{
    const detail=v.detail
    return !detail.fallback&&detail.facade===el.dataset.look&&detail.interior===look.interior&&detail.bays===look.bays&&(edit(v.id).partner||detail.roof===look.roof)
   }))
  }
 }

 function listIssues(data,list,report){
  if(lastIssues===report)return
  lastIssues=report;cursor=-1
  const items=visibleIssues(report)
  $('refineIssues').replaceChildren(...items.map((v,i)=>{
   const item=document.createElement('button'),index=list.findIndex(x=>x.id===v.buildingId)
   item.className=v.blocking?'blocking':v.code==='MISSING_PART'?'missing':''
   item.dataset.issue=v.code
   item.textContent=`${pad(index+1)}　${v.message}`
   item.onclick=()=>{cursor=i;pick(v.buildingId,true)}
   return item
  }))
  disabled('Next',!items.length)
  if(!items.length)$('refineIssues').textContent='未发现需要处理的场景问题。'
 }
 function measure(report,list,b){
  const links=report.routes.filter(r=>r.buildingId===b?.id)
  const a=links.find(r=>r.mode==='walk'),c=links.find(r=>r.mode==='service')
  const via=report.routes.filter(r=>r.via.includes(b?.id)).length
  $('refineVia').textContent=via?`${via} 条路线经此穿廊`:'从本坊巷口出发'
  $('refineDistances').innerHTML=`<span>步行 <b>${metres(a)}</b></span><span>后勤 <b>${metres(c)}</b></span>`
  const items=visibleIssues(report)
  const metrics=showRoutes(report)?
   [['主入口可达',report.stats.walkReachable+' / '+list.length],['后勤可达',report.stats.serviceReachable+' / '+list.length],['超距',report.stats.overLimitCount]]:
   [['沿街建筑',list.length+' 栋'],['已精修',report.protectedCount+' 栋'],['合顶',list.filter(t=>t.detail.roofGroup).length+' 栋'],['P1 体块',list.filter(t=>t.detail.p1).length+' 栋']]
  if(report&&current()?.geometry?.frontage?.moduleSummary)metrics.splice(1,1,['立面模块',current().geometry.frontage.moduleSummary.moduleCount+' 件'])
  metrics.push(['缺件白模',items.filter(i=>i.code==='MISSING_PART').length])
  const over=items.filter(i=>i.code==='HEIGHT_LIMIT').length
  if(over)metrics.push(['超高',over])
  $('refineDock').innerHTML=metrics.map(([title,v])=>`<div><span>${title}</span><b>${v}</b></div>`).join('')+
   `<button id="refineFind">场景检查 ${items.length} 项　↗</button>`
  $('refineFind').onclick=()=>{$('refineIssues').scrollIntoView({block:'center'});$('refineIssues').querySelector('button')?.focus({preventScroll:true})}
 }
 function refresh(){
  if(!active)return
  const {current:data,rules,waiting,busy,problem}=read()
  if(data!==requested&&!waiting&&data){
   requested=data
   const report=data.geometry?.inspection
   if(report&&(!routing()||report.includeRoutes)){source=data;reading=false}
   else if(rows(data).length){
    reading=true
    const includeRoutes=routing()
    post('refineread',{...command(),rules,includeRoutes,releaseIds:releaseIds(rules)}).then(result=>{
     if(requested!==data)return
     if(base===source&&source?.rules===data.rules)base=result
     source=result;reading=false;refresh();paint()
    }).catch(e=>{
     if(requested!==data)return
     reading=false;toast(e.message)
     if(includeRoutes){$('refineRoutes').checked=false;requested=null;lastIssues=null}
     refresh();paint()
    })
   }else{source=null;latest=null;reading=false}
  }
  if(source)latest=source
  const compare=read().comparing
  const use=(compare&&base)||current()
  const list=rows(use),report=use?.geometry?.inspection
  const has=!!(list.length&&report)
  if(has&&!base)base=use
  $('workspace').classList.toggle('refineSheetOpen',view!=='map')
  $('refineBody').inert=blocked()||!!problem
  $('refineEditor').hidden=!has
  $('refineEmpty').hidden=has
  if(!has)$('refineDock').textContent=waiting||reading?'正在生成建筑体量…':'尚未生成沿街建筑'
  $('editBuilding').disabled=!has||blocked()||!!problem
  $('hudsonGenerate').disabled=hudsonBusy||$('editBuilding').disabled
  $('hudsonGenerate').textContent=hudsonBusy?'UE 正在重组街区…':'用 Hudson 重组街区'
  $('editBuilding').textContent=edit(id).author?'原版建筑':selected(current())?.detail?.studio?'单栋快调':'立面模块'
  for(const el of buttons('inspect')){
   el.hidden=!!edit(id).author&&el.dataset.inspect!=='map'
   el.setAttribute('aria-pressed',el.dataset.inspect===view)
   el.disabled=!has||busy||waiting
  }
  for(const el of buttons('path'))el.setAttribute('aria-pressed',el.dataset.path===path)
  $('refinePaths').hidden=!showRoutes(report)||view!=='map'||!status().plan
  $('refineAccess').hidden=!showRoutes(report)
  $('refineRoutes').disabled=reading||waiting||busy
  disabled('Pin',!has||blocked())
  $('refinePin').textContent=base&&base===use?'已固定 A':'固定 A'
  $('compare').disabled=!has||!base||waiting||reading||base===current()&&!compare
  $('compare').textContent=compare?'A · 对照中':'按住看 A'
  $('viewName').textContent=view==='map'?(status().plan?(showRoutes(report)?'通行辅助':'街区平面'):'街区体量'):views[view]+'详图'
  if(!compare&&!waiting&&!reading&&!has&&!busy){extras.clear();view='map'}
  if(!compare&&has){
   if(!selected(use)){id=list[0].id;extras.clear()}
   else if(extras.size){
    const ids=new Set(list.map(b=>b.id))
    for(const key of extras)if(!ids.has(key)||key===id)extras.delete(key)
   }
  }
  $('hint').textContent=view!=='map'?'按 2 返回体量 · B 同视角对照':extras.size?
   'Shift 点楼增减 · Esc 取消多选 · 参数仅改主选':'双击或 Enter 拆立面 · Shift 多选 · F 定位 · B 对照'
  if(!has){studio.sync();return}
  const b=selected(use)||list[0]
  if(!compare){
   if(edit(id).author&&view!=='map'){view='map';$('workspace').classList.remove('refineSheetOpen')}
   populate(use,list,b,report);listIssues(use,list,report)
  }
  measure(report,list,b)
  studio.sync()
  if(view==='map')$('zoom').textContent=Math.round(100000/currentBox()[2])+'%'
  if(autoFit&&!compare&&!waiting&&source){autoFit=false;fit()}
 }
 function args(data,comparison){
  const geometry=data?.geometry
  const building=selected(data)
  return {building,geometry,inspection:geometry?.inspection,comparison,road:data?.rules.roads.find(x=>x.id===building?.roadId)}
 }
 function model(px,comparison){
  const data=comparison?base:current(),a=args(data,comparison)
  return {data,lotId:a.building?.parcelId,above:showRoutes(a.inspection)&&status().plan&&view==='map'?
    refineOverlay({...a,route:path,px,viewBox:currentBox()}):''}
 }
 function sheet(comparison){
  if(!active||view==='map')return ''
  return studio.sheet({...args(comparison?base:current(),comparison),view},currentBox())
 }
 $('refineRoutes').onchange=()=>{
  lastIssues=null
  if(routing()){
   if(!current()?.geometry?.inspection?.includeRoutes)requested=null
   showView('plan')
  }else{refresh();paint()}
 }
 $('refineMultiClear').onclick=clearMulti
 for(const el of $('refineLooks').children)el.onclick=()=>{
  const facade=el.dataset.look,{interior,roof,bays}=looks[facade]
  if(!extras.size)return changeOne({facade,interior,bays,...(edit(id).partner?{}:{roof})})
  record(next=>{
   const targets=lookTargets(rows(current()))
   if(!targets.length)return false
   for(const b of targets)next.edits[b.id]={anchor:b.anchor,...next.edits[b.id],facade,interior,roof,bays}
  })
 }
 $('editBuilding').onclick=()=>openModules()
 $('hudsonGenerate').onclick=async()=>{
  if(hudsonBusy||blocked()||read().problem)return
  const rules=read().rules
  const preview=window.open('about:blank','_blank')
  if(!preview){toast('请允许本机工作台打开新窗口。');return}
  preview.document.title='Hudson · 地块装配'
  preview.document.body.style.cssText='background:#171819;color:#efefef;padding:7vh 6vw;font:16px system-ui'
  preview.document.body.textContent='UE 正在按当前地块重组街区…'
  hudsonBusy=true;refresh()
  try{
   const result=await post('hudsongenerate',{...command(),rules,releaseIds:releaseIds(rules),linkBuildings:linked()})
   if(!preview.closed)preview.location.replace('/hudson.html?district=1')
   toast(`UE 已回读 ${result.buildingCount} 栋 · ${result.variantCount} 种组合，原工程未改动。`)
  }catch(error){
   if(!preview.closed)preview.close()
   toast(error.message)
  }finally{hudsonBusy=false;refresh()}
 }
 $('editAgain').onclick=()=>{extras.clear();author.open(false)}
 $('releaseAuthor').onclick=()=>{
  if(!confirm('移除本栋原版建筑配方，恢复参数快调？可撤销。'))return
  releases.add(id);changeOne({author:null})
 }
 $('refineGo').onclick=()=>document.querySelector('[data-tool=district]').click()
 $('refinePick').onchange=e=>pick(e.target.value,view==='map')
 $('refineFocus').onclick=()=>pick(id,true)
 $('refineNext').onclick=()=>{
  const list=$('refineIssues').querySelectorAll('button')
  if(list.length)list[(cursor+1)%list.length].click()
 }
 $('refinePin').onclick=()=>{base=current();refresh();toast('已固定 A 方案，修改后按住 B 对照。')}
 $('refineLock').onclick=()=>record((next,row,b)=>{
  next.edits[id]=row.locked?{...row,locked:false}:{...freeze(b,row),locked:true}
 })
 $('refineJoin').onclick=join
 $('refineReset').onclick=restore
 $('refineImport').onclick=()=>$('refineFile').click()
 $('refineFile').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
 $('refineRelease').onclick=()=>changeOne({p1:null})
 $('refineBulk').onchange=e=>record(next=>{next.defaults.facade=e.target.value})
 for(const b of buttons('inspect'))b.onclick=()=>setView(b.dataset.inspect)
 for(const b of buttons('path'))b.onclick=()=>{path=b.dataset.path;refresh();paint()}
 for(const [name,field] of Object.entries({Door:'doorPct',Service:'servicePct',Floors:'floors',Bays:'bays',
  Facade:'facade',Interior:'interior',Corridor:'corridor',Roof:'roof',Part:'part',Height:'heightM',Walk:'walkLimitM',Freight:'serviceLimitM'})){
  const node=$('refine'+name)
  let previous
  node.onfocus=()=>{previous=node.value}
  node.onchange=()=>{
   const v=node.type==='number'?node.valueAsNumber:node.value.trim()
   if(!node.checkValidity()||field==='part'&&!/^[A-Za-z0-9_.:/-]{0,80}$/.test(v)){
    toast('请输入范围内的有效数值或构件键。');node.value=previous;node.blur();lastPick='';refresh();return
   }
   if(field in defaults.limits)record(next=>{next.limits[field]=v})
   else changeOne({[field]:v===''?null:v})
  }
  node.onkeydown=e=>{
   if(e.key==='Enter'){e.preventDefault();node.blur()}
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();node.value=previous;node.blur();lastPick='';refresh()}
  }
 }
 return {toggle,reset,refresh,model,sheet,pointer,fit,setView,decorateSelection,
  choose(key,fit=true){extras.clear();id=key;autoFit=fit},
  get multi(){return active&&extras.size>0},
  get selected(){return selected(current())},
  get sheetName(){return view},
  get pending(){return uploading||reading},
  openModules,openAuthor:author.open,get authorOpen(){return author.active},
  captureStudio:studio.capture,
  restoreSelection(key,detail,detailState){
   extras.clear()
   if(key)id=key
   autoFit=false
   view=Object.hasOwn(views,detail)?detail:'map'
   studio.restore(id,detailState)
   refresh()
  },
  applyPatch(patch){
   if(blocked()||!selected(current())||edit(id).locked||edit(id).author)return false
   changeOne(patch)
  },
  restoreReleases(keys){for(const key of keys||[])releases.add(key)},
  releaseIds,get includeRoutes(){return routing()},
  get active(){return active},get drawing(){return active&&view!=='map'},
  receipt(result){if(result.detailCount!=null)$('refineFeedback').textContent=`UE 已核对 ${result.detailCount} 栋 · ${result.frontageInstances} 个实例 · ${result.joinedRoofCount} 栋合顶 · ${result.fallbackCount} 栋白模`},
  key(e){
   if(studio.key(e))return true
   if(e.key==='Enter'&&view==='map'&&!e.target.closest('button')&&selected(current())){openModules();return true}
   if(e.key==='Escape'){if(extras.size)clearMulti();else setView('map');return true}
   return false
  }
 }

}
