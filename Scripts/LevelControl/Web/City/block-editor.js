const $=id=>document.getElementById(id)
const defaults={mode:'buildings',frontCm:1200,depthCm:1200,setbackCm:200,yardCm:400,gapCm:100,floors:4,variation:1,seed:19,blockIds:[],overrides:{}}
const descriptors=[
 ['Front','frontCm','目标面宽 / m',6,30],['Depth','depthCm','楼体进深 / m',6,30],
 ['Setback','setbackCm','临街退界 / m',0,12],['Yard','yardCm','后院进深 / m',0,16],
 ['Gap','gapCm','楼间距 / m',0,10],['Floors','floors','基准层数',1,12],
 ['Variation','variation','层数浮动 ±',0,3],['Seed','seed','随机种子',0,2147483647]]
const buttons={off:'blockOff',parcels:'blockParcels',buildings:'blockBuild'}
const fmt=n=>Math.round(n||0).toLocaleString('zh-CN')
const m=v=>+(v/100).toFixed(2)
const num=i=>String(i+1).padStart(2,'0')
const field=([suffix,key,title,min,max])=>`<label>${title}<input id="block${suffix}" type="number" min="${min}" max="${max}" step="${key.endsWith('Cm')?.1:1}" required></label>`
function install(){
 $('roadBar').after(Object.assign(document.createElement('div'),{id:'blockBar',hidden:true,innerHTML:`
  <button id="blockOff" title="撤下自动生成的宗地与建筑，保留路网">仅路网</button><i>›</i>
  <button id="blockParcels" title="按步道外缘切分宗地　P">自动分地</button><i>›</i>
  <button id="blockBuild" title="从临街地块生成楼体　G">沿街排楼</button><span class="spacer"></span>
  <button id="blockRoads" title="切换至道路工具并保留试排　R">编辑道路</button>`}))
 $('roadDock').after(Object.assign(document.createElement('div'),{id:'blockDock',hidden:true,innerHTML:`
  <div id="blockStats"></div>`}))
 $('roadInspector').querySelector('.title').insertAdjacentHTML('afterend',`
  <div id="blockBody" hidden>
   <section class="roadGroup">
    <div class="row"><h3>生成范围</h3><button class="text" id="blockExample">四街坊示例</button></div>
    <div class="row" id="blockPicker"><select id="blockScope" aria-label="生成范围"></select><button id="blockFocus">定位</button></div>
    <div id="blockSummary"></div>
   </section>
   <section id="blockPick" class="roadGroup" hidden>
    <div class="row"><h3 id="lotName"></h3><button id="lotClear" class="text">取消选择</button></div>
    <div id="lotInfo"></div>
    <div class="row" id="lotActions">
     <label>层数 <input type="number" id="lotFloors" min="1" max="12" step="1" required></label>
     <button id="lotOmit">留空</button><button id="lotReset">随街坊</button>
    </div>
    <div id="sideActions" class="row">
     <button id="lotSide" title="只保留本街坊朝向所选道路的一排建筑，不改其他街坊">本坊仅排此侧</button>
     <button id="lotSideOpen" title="清空本街坊沿该道路的自动建筑">此侧留空</button>
    </div>
    <p id="sideInfo"></p>
   </section>
   <section class="roadGroup">
    <div class="row"><h3>临街规则</h3><button class="text" id="blockReset">恢复默认</button></div>
    <div class="roadGrid">${descriptors.map(field).join('')}</div>
    <p id="blockRuleNote">沿步道留出入口。调整道路后，重新计算围合范围与建筑。</p>
   </section>
   <section class="roadGroup">
    <div class="row"><h3>UE PCG · 沿街建筑</h3><span id="blockUE"></span></div>
    <p id="blockFeedback">预览时按楼体轮廓生成楼层和立面。</p>
    <div id="blockTrees"></div>
   </section>
  </div>`)
}
function center(b,k){return b.polygonCm.reduce((a,p)=>a+p[k]/b.polygonCm.length,0)}
const ordered=g=>[...g?.blocks||[]].sort((a,b)=>Math.round((center(b,1)-center(a,1))/100)||center(a,0)-center(b,0))
function metric(k,v){return `<div><span>${k}</span><b>${v}</b></div>`}

export function createBlockEditor({read,change,focus,paint,toast,post,liveStatus}){
 install()
 let active=false,blockId='',lotId='',lastGeometry=null,offlineConfig,observedRules,scopeGeometry
 const body=$('blockBody')
 const get=()=>read().rules.frontage||offlineConfig||defaults
 const selected=()=>lastGeometry?.frontage?.parcels.find(p=>p.id===lotId)
 const keyFor=lot=>'b-'+lot.id.slice(2)
 function toggle(on){
  active=on
  $('workspace').classList.toggle('planningBlocks',on)
  body.hidden=$('blockBar').hidden=$('blockDock').hidden=!on
  $('roadInspector').querySelector('.title strong').textContent=on?'街坊生成':'道路编辑'
  if(on)$('blockTrees').append($('pcgDetails'))
  else $('roadCoordinates').before($('pcgDetails'))
  $('roadInspector').querySelector('.scroll').scrollTop=0
 }
 function apply(patch){
  const {rules}=read()
  const opts={...get(),...patch}
  const next={...rules,frontage:opts}
  if(rules.districts){
   if(patch.blockIds)next.districtOnly=false
   next.districts=rules.districts.map(row=>{
    const options={...row.options}
    if(patch.mode)options.through=patch.mode
    if(patch.floors!=null)options.floors=patch.floors
    return {...row,options}
   })
  }
  change(next)
 }
 function mode(key){
  if(key==='off'){
   const {rules}=read()
   if(!rules.frontage)return
   const {frontage,...without}=rules
   offlineConfig=frontage
   if(without.districts)without.districts=without.districts.map(row=>({...row,options:{...row.options,through:'roads'}}))
   change(without)
   return
  }
  apply({mode:key})
 }
 function fields(){
  const opts=get()
  for(const [suffix,key] of descriptors){
   const el=$('block'+suffix)
   el.value=key.endsWith('Cm')?m(opts[key]):opts[key]
  }
 }
 function select(b='',l=''){
  blockId=b;lotId=l
  refresh()
  paint()
 }
 function pick(e){
  const target=e.target.closest('[data-lot-id],[data-block-id],[data-building-id],[data-lane-id]')
  if(!target)return false
  const d=target.dataset
  select(d.ownerBlock||d.blockId,d.lotId||d.parcelId)
  return true
 }
 function editLot(patch){
  const lot=selected()
  if(!lot)return
  const k=keyFor(lot),edits={...get().overrides}
  if(patch===null)delete edits[k]
  else edits[k]={...edits[k],...patch}
  apply({overrides:edits})
 }
 function streetSide(only){
  const lot=selected()
  if(!lot||read().waiting||read().busy)return
  const {rules}=read(),plan=lastGeometry.frontage
  const edits={...get().overrides}
  const lots=plan.parcels.filter(p=>p.blockId===lot.blockId)
  // 每宗只改变留空标志。受保护的楼和其他街坊不参加此次修改。
  let changed=0
  for(const p of lots){
   const id=keyFor(p),same=p.roadId===lot.roadId
   if(rules.refine?.edits[id]||(!only&&!same))continue
   const omit=only?!same:true
   if(!!edits[id]?.omit===omit)continue
   if(!omit&&!edits[id].floors)delete edits[id]
   else edits[id]={...edits[id],omit}
   changed++
  }
  if(!changed&&get().mode==='buildings')return toast('没有需要调整的自动建筑，已精修楼栋保持原样。')
  apply(get().mode==='parcels'?{mode:'buildings',overrides:edits}:{overrides:edits})
 }
 $('lotSide').onclick=()=>streetSide(true)
 $('lotSideOpen').onclick=()=>streetSide(false)
 function summary(g,opts){
  const all=ordered(g),scope=$('blockScope'),key=opts.blockIds[0]||''
  if(g!==scopeGeometry){
   scopeGeometry=g
   const values=[new Option('全部围合街坊  ·  '+all.length,'')]
   all.forEach((b,i)=>values.push(new Option(`仅街坊 ${num(i)}  ·  ${fmt(b.areaM2)} m²`,b.id)))
   if(key&&!all.some(b=>b.id===key))values.push(new Option('原街坊已变化 · 请重新选择',key))
   scope.replaceChildren(...values)
   scope.value=key
  }
  if(blockId&&!all.some(b=>b.id===blockId))blockId=''
  if(lotId&&!selected())lotId=''
  const selectedBlock=all.find(b=>b.id===(blockId||key))
  $('blockFocus').disabled=!all.length
  $('blockSummary').textContent=selectedBlock?
   `选中街坊 ${num(all.indexOf(selectedBlock))} · ${fmt(selectedBlock.areaM2)} m² · ${g.frontage?.parcels.filter(p=>p.blockId===selectedBlock.id).length||0} 宗`:
   !all.length?'将道路首尾接成闭环，或载入四街坊示例。':
   '点选图上建筑可单独调层数。范围下拉框决定本次保留哪些街坊。'
  const s=g.frontage?.stats
  const metrics=s?[['街坊',s.blockCount],['地块',s.parcelCount],['楼栋',s.buildingCount],['总楼面 / m²',fmt(s.grossFloorAreaM2)],['覆盖率',(s.coverage*100).toFixed(1)+'%'],['容积率',s.far.toFixed(2)]]:
    [['围合街坊',all.length],['净地 / m²',fmt(all.reduce((a,b)=>a+b.areaM2,0))],['道路',read().rules.roads.length],['路口',g.junctions.length]]
  $('blockStats').innerHTML=metrics.map(row=>metric(...row)).join('')
 }
 function refresh(){
  if(!active)return
  const {rules,current,waiting,busy}=read(),g=current?.geometry
  const opts=get(),mode=rules.frontage?.mode||'off'
  if(observedRules!==rules){
   observedRules=rules
   if(rules.frontage)offlineConfig=null
   fields()
  }
  for(const [k,id] of Object.entries(buttons))$(id).setAttribute('aria-pressed',mode===k)
  $('blockBar').inert=busy
  $('blockDock').classList.toggle('calculating',waiting)
  $('blockUE').textContent=liveStatus().frontageEditing?'已就绪':'未连接'
  if(g){
   lastGeometry=g
   summary(g,opts)
  }else if(!waiting){
   lastGeometry=null
   $('blockStats').textContent='调整参数后重新试排'
  }
  const lot=selected()
  $('blockPick').hidden=!lot
  $('blockPick').inert=waiting
  if(!lot)return
  const plan=lastGeometry.frontage,building=plan.buildings.find(b=>b.parcelId===lot.id),edit=opts.overrides[keyFor(lot)]
  const lotNumber=plan.parcels.filter(p=>p.blockId===lot.blockId).indexOf(lot)
  $('lotName').textContent=`地块 ${num(lotNumber)}${edit?' · 手改':''}`
  $('lotInfo').textContent=`面宽 ${m(lot.frontCm)} m　用地 ${fmt(lot.areaM2)} m²${building?'　高 '+m(building.heightCm)+' m':''}`
  $('lotActions').hidden=mode!=='buildings'
  const canSide=mode==='buildings'||(mode==='parcels'&&plan.stats.blockCount===1&&!rules.districts?.length)
  $('sideActions').hidden=$('sideInfo').hidden=!canSide
  $('lotSideOpen').hidden=mode!=='buildings'
  const count=plan.parcels.filter(p=>p.blockId===lot.blockId&&p.roadId===lot.roadId).length
  $('sideInfo').textContent='本侧 '+count+' 宗 · 保留精修楼，其他街坊不变。'
  if(document.activeElement!==$('lotFloors'))$('lotFloors').value=building?.floors??edit?.floors??opts.floors
  $('lotFloors').disabled=!building
  $('lotReset').disabled=!edit
  $('lotOmit').textContent=edit?.omit?'恢复建筑':'留空'
 }
 async function example(silent=false){
  const original=read().rules
  if(!silent&&original.roads.length&&!confirm('将路网和自动分地试排切换为四街坊示例？采纳前可撤销，河岸已有地块保持原样。'))return
  try{
   const data=await post('blockexample')
   if(!active||read().rules!==original)return
   if(change(data.rules,0)){
    lotId=blockId=''
    focus(data.rules.roads.flatMap(r=>[r.a,r.b]),false)
    toast('四个街坊正在试排，尚未写入工程。')
    return true
   }
  }catch(e){toast(e.message)}
 }
 for(const [key,id] of Object.entries(buttons))$(id).onclick=()=>mode(key)
 $('blockRoads').onclick=()=>document.querySelector('[data-tool=road]').click()
 $('blockExample').onclick=()=>example()
 $('blockFocus').onclick=()=>{
  const target=blockId||get().blockIds[0]
  const points=ordered(lastGeometry).filter(b=>!target||b.id===target).flatMap(b=>b.polygonCm)
  if(points.length)focus(points,false)
 }
 $('lotClear').onclick=()=>select()
 $('lotReset').onclick=()=>editLot(null)
 $('lotOmit').onclick=()=>{
  const k=keyFor(selected()),edit=get().overrides[k]
  editLot(edit?.omit?(edit.floors?{omit:false}:null):{omit:true})
 }
 $('blockReset').onclick=()=>apply({...defaults,mode:get().mode,blockIds:get().blockIds,overrides:get().overrides})
 body.onchange=e=>{
  if(e.target.closest('#pcgDetails'))return
  e.stopPropagation()
  const el=e.target
  if(!el.validity.valid){
   toast('请按当前范围和单位输入数值。')
   fields();refresh();return
  }
  if(el.id==='blockScope'){
   blockId=el.value;lotId=''
   apply({blockIds:blockId?[blockId]:[]})
  }else if(el.id==='lotFloors')editLot({floors:el.valueAsNumber})
  else{
   const key=descriptors.find(([id])=>'block'+id===el.id)?.[1]
   if(key)apply({[key]:Math.round(el.valueAsNumber*(key.endsWith('Cm')?100:1))})
  }
 }
 return {toggle,pick,refresh,example,mode,select,
  get selection(){return {planning:active,blockId:active?blockId:'',lotId:active?lotId:''}},
  reset(){lotId=blockId='';offlineConfig=null;lastGeometry=null},
  key(k){
   if(k==='p')mode('parcels')
   else if(k==='g')mode('buildings')
   else if(k==='escape')select()
   else return false
   return true
  },
  receipt(r){
   if(r.frontageCount!=null)$('blockFeedback').textContent=`上次 UE 回读 · ${r.frontageCount} 栋 · ${fmt(r.frontageInstances)} 个实例 · ${r.pcgCount||0} 棵树`
  }}
}
