// 离线词表与可选的 Codex 建议共用白名单、选区保护、差异复核。这里没有写工程的入口。
const names={
 pattern:'路网形态',branches:'补充支路',exit:'边界出口',blockWidthCm:'街坊面宽',blockDepthCm:'街坊进深',
 through:'生成至',form:'沿街组合',floors:'层数',seed:'随机种子',facade:'沿街立面',bays:'开间数',
 interior:'首层用途',roof:'屋顶形式',doorPct:'主入口',servicePct:'后勤门',corridor:'首层穿廊'
}
const values={
 pattern:{grid:'规整网格',skew:'斜交网格',curve:'弧形路网'},branches:{true:'补支路',false:'不补'},
 exit:{north:'北侧',south:'南侧',east:'东侧',west:'西侧',none:'无出口'},
 through:{roads:'路网',parcels:'分地',buildings:'排楼'},form:{mixed:'混合',row:'连续式',detached:'独立式'},
 facade:{auto:'自动',brick:'砖墙',stone:'石材',modern:'现代玻璃'},roof:{auto:'自动',flat:'平屋顶',equipment:'设备屋顶'},
 interior:{none:'空置',shop:'商铺',residential:'住宅',office:'办公'},
 corridor:{closed:'关闭',walk:'步行',service:'后勤',both:'步行和后勤'}
}
const ranges={floors:[1,12],bays:[1,6],doorPct:[10,90],servicePct:[10,90],seed:[0,2147483647],
 blockWidthCm:[5000,30000],blockDepthCm:[5000,30000]}
const fields={
 district:['pattern','blockWidthCm','blockDepthCm','branches','exit','through','form','floors','seed'],
 building:['floors','facade','bays','interior','roof','doorPct','servicePct','corridor']
}
const examples={
 district:['弧形路网，北侧出口，补支路，沿街联排五层','街坊 95 × 80 米，斜交网格，只分地','独栋三层，不补支路，东侧出口'],
 building:['红砖立面，四开间，首层商铺','现代玻璃，设备屋顶，五层','主入口 35%，打开步行穿廊']
}
function check(ok,text){if(!ok)throw Error(text)}
function show(key,v){
 if(v==null)return '—'
 if(values[key])return values[key][v]
 if(key.endsWith('Cm'))return v/100+' m'
 return String(v)+(key.endsWith('Pct')?'%':key==='floors'?' 层':key==='bays'?' 开间':'')
}
function validate(target,raw){
 check(Object.hasOwn(fields,target)&&raw&&typeof raw==='object'&&!Array.isArray(raw),'请先选择已有片区或单栋建筑。')
 const patch={}
 for(const [key,value] of Object.entries(raw)){
  check(fields[target].includes(key),'该建议包含选区之外的参数，请重述要求。')
  if(ranges[key]){
   const [a,b]=ranges[key]
   check(Number.isInteger(value)&&value>=a&&value<=b,names[key]+'请填写 '+show(key,a)+' 至 '+show(key,b)+'。')
  }else{
   check((key==='branches'?typeof value==='boolean':typeof value==='string')&&Object.hasOwn(values[key],value),
    names[key]+'不在可选范围内。')
  }
  patch[key]=value
 }
 check(Object.keys(patch).length,'请写明想调整的参数，或选择一条示例。')
 if(target==='district'&&('form' in patch||'floors' in patch)){
  check(!patch.through||patch.through==='buildings','只修路或只分地时无法同时排楼，请保留一种要求。')
  patch.through='buildings'
 }
 return patch
}

// 数量限于本工具用到的 0–300，不能把无效中文数词部分翻译成数值。
const digits='零一二三四五六七八九'
function numeral(text){
 const t=text.replaceAll('两','二')
 if(/^[零一二三四五六七八九]+$/.test(t))return [...t].map(x=>digits.indexOf(x)).join('')
 const n=/^(?:([一二三])百零?)?(?:([一二三四五六七八九]?)十)?([一二三四五六七八九])?$/.exec(t)
 return n?String((n[1]?digits.indexOf(n[1])*100:0)+(n[2]!=null?(digits.indexOf(n[2])||1)*10:0)+(n[3]?digits.indexOf(n[3]):0)):text
}
const exitName={北:'north',南:'south',东:'east',西:'west'}
const districtRules=[
 [/^(?:取消|关闭|不要|不设|无|去掉)(?:边界)?出入?口/,{exit:'none'}],
 [/^(?:边界)?(?:出入?口(?:设在|放在|改为|改到|向|朝|在)?([东西南北])(?:侧|边|面|向)?|(?:向|朝)?([东西南北])(?:侧|边|面|向)?(?:设|开|开个|留|留个)?出入?口)/,m=>({exit:exitName[m[1]||m[2]]})],
 [/^(?:不要|不加|不补|不设|不|取消|关闭|去掉|移除|无)(?:补充|增加|生成|加|补)?(?:街坊)?支路/,{branches:false}],
 [/^(?:增加|新增|加上|添加|自动补|补充|补上|打开|启用|生成|加|补|要)(?:街坊)?支路/,{branches:true}],
 [/^(?:弧形|弧线|曲线|弯曲|弯)(?:网格|街道|路网|道路|路|街)?/,{pattern:'curve'}],
 [/^(?:斜交|倾斜|斜向)(?:网格|路网|道路|街道)?/,{pattern:'skew'}],
 [/^(?:规整网格|正交网格|方格路网|正交路网|棋盘式|棋盘格|方格网|直线路网|网格路网|规整|网格|正交)/,{pattern:'grid'}],
 [/^(?:目标)?(?:街坊|街区)(?:尺寸|大小|尺度|宽)?(?:为|改为|改成)?(\d+(?:\.\d{1,2})?)(?:米|m)?[×x*乘](\d+(?:\.\d{1,2})?)(?:米|m)/,m=>({blockWidthCm:Math.round(m[1]*100),blockDepthCm:Math.round(m[2]*100)})],
 [/^(?:目标)?(?:街坊|街区)?(面宽|宽度|进深|深度|宽|深)(?:改为|设为|为)?(\d+(?:\.\d{1,2})?)(?:米|m)/,m=>({[/深/.test(m[1])?'blockDepthCm':'blockWidthCm']:Math.round(m[2]*100)})],
 [/^(?:随机)?种子(?:改为|设为|为)?(\d+)/,m=>({seed:+m[1]})],
 [/^(?:只|仅)(?:生成至|生成到|生成|要|保留|修|画|铺)?(?:道路|路网|路)/,{through:'roads'}],
 [/^(?:(?:只|仅)?(?:生成到|生成至|生成|要|保留|做|到)?(?:分地|分宗|划分地块|地块)|不排楼)/,{through:'parcels'}],
 [/^(?:生成到|生成至|生成|继续|到)?(?:排楼|建楼|楼栋|建筑)/,{through:'buildings'}],
 [/^(?:连续式|联排式?|连续)(?:建筑|住宅|楼栋|楼)?/,{form:'row'}],
 [/^(?:独立式|独栋式?|独立)(?:建筑|住宅|楼栋|楼)?/,{form:'detached'}],
 [/^混合(?:式|布局|组合|建筑)?/,{form:'mixed'}]
]
const buildingRules=[
 [/^(?:红砖|砖红|砖墙|砖石|砖)(?:墙面|立面|外墙|墙)?/,{facade:'brick'}],
 [/^(?:石材|石质|石墙)(?:立面|外墙)?/,{facade:'stone'}],
 [/^(?:现代玻璃|玻璃幕墙|玻璃|现代)(?:风格|风)?(?:立面|外墙)?/,{facade:'modern'}],
 [/^自动立面/,{facade:'auto'}],
 [/^(?:首层|底层|底楼|一楼)?(?:做成|改为|改成|设为|做|为|开)?(商铺|商店|店铺|商业|住宅|居住|办公楼|办公室|办公|空置)/,
  m=>({interior:/商|店/.test(m[1])?'shop':/住/.test(m[1])?'residential':/办/.test(m[1])?'office':'none'})],
 [/^(?:平屋顶|平顶|平屋面|屋顶平铺)/,{roof:'flat'}],
 [/^(?:设备屋顶|设备平台|屋顶(?:加|放置|增加|设置|带)?设备|屋面设备)/,{roof:'equipment'}],
 [/^自动屋顶/,{roof:'auto'}],
 [/^(\d+)个?开间/,m=>({bays:+m[1]})],[/^开间数?(?:改为|为)?(\d+)个?/,m=>({bays:+m[1]})],
 [/^(主入口|入口|前门|正门|后勤门|后门|后勤入口)(?:改为|设为|移到|移至|放在|在|为)?(?:居中|中间|(\d+)%|百分之(\d+))/,
  m=>({[m[1].startsWith('后')?'servicePct':'doorPct']:+(m[2]||m[3]||50)})],
 [/^(?:关闭|封闭|取消|去掉|关掉)(?:首层|步行|后勤|共用)?(?:穿廊|通廊|穿楼通道)/,{corridor:'closed'}],
 [/^(?:打开|开放|开启|开通|启用|增加|设置|开)?(?:首层)?(步行和后勤|步行与后勤|步行|行人|后勤|货运|共用|双向)?(?:穿廊|通廊|穿楼通道)/,
  m=>({corridor:['步行','行人'].includes(m[1])?'walk':['后勤','货运'].includes(m[1])?'service':'both'})]
]
const common=[
 [/^(?:基准)?(?:(?:层数|楼层)(?:改成|改为|设为|为)?)?(\d+)层(?:高)?/,m=>({floors:+m[1]})],
 [/^(?:基准)?(?:层数|楼层)(?:改成|改为|设为|为)?(\d+)/,m=>({floors:+m[1]})]
]
export function parseScenePrompt(input,target){
 check(typeof input==='string'&&input.length<=300,'请用 300 字以内的短句描述要求。')
 check(Object.hasOwn(fields,target),'请先选择片区或单栋。')
 let text=input.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
  .replaceAll('百分之','％').replaceAll('一楼','首层').replaceAll('这一个','这个')
  .replace(/[零一二三四五六七八九十百两]+/g,numeral).replaceAll('％','百分之')
 if(target==='district')check(!/片区(?:范围|大小|宽|深|进深|面宽|尺寸|长度|宽度)/.test(text),
  '试排不会改变外框。如需调网格，请写「街坊面宽」或「街坊进深」。')
 const patch={},rules=[...(target==='district'?districtRules:buildingRules),...common]
 while(text){
  const skip=/^(?:[,、。;!]|请|帮我|把|将|并且|然后|还有|同时|再|并|和|改为|改成|设为|设置为|设置|调整为|换成|采用|使用|设计成|做成|的|用)/.exec(text)
   ||(target==='district'?/^(?:当前片区|选中片区|所选片区|这个片区|这片区|片区|沿街楼?|路网(?:形态)?(?=改|用|设|采)|街坊(?=改))/:
    /^(?:这栋楼|这栋|当前楼栋|选中楼栋|所选建筑|这个建筑|单栋|立面(?=改|用|设|采)|屋顶(?=改|用|设为))/).exec(text)
  if(skip){text=text.slice(skip[0].length);continue}
  let found=false
  for(const [re,assign] of rules){
   const match=re.exec(text)
   if(!match)continue
   const row=typeof assign==='function'?assign(match):assign
   for(const [key,value] of Object.entries(row)){
    check(!Object.hasOwn(patch,key)||patch[key]===value,names[key]+'有多种要求，请只保留一种。')
    patch[key]=value
   }
   text=text.slice(match[0].length)
   found=true
   break
  }
  check(found,'未识别「'+text.split(/[,、。;]/)[0].slice(0,16)+'」，请参照示例改写，所有参数暂不应用。')
 }
 return validate(target,patch)
}

function scope(state){
 const {data,district,building}=state
 const target=state.tool==='district'?'district':['building','refine'].includes(state.tool)?'building':''
 const picked=target==='district'?district?.options:target&&building
 check(picked?.id,'先在片区工具中选择已有片区，或按 J 点选一栋沿街建筑。')
 const edit=data?.rules?.refine?.edits?.[picked.id]||{}
 const stamp=JSON.stringify([target,data?.baseRevision,data?.previewId,picked,edit])
 if(target==='district'){
  const [x,y,r,t]=picked.boundsCm
  const size=(r-x)/100+' × '+(t-y)/100+' m'
  return {target,stamp,label:'片区 · '+picked.id+'　'+size,old:picked}
 }
 check(!edit.locked&&!building.locked,'这栋楼已锁定，请在单栋精修里解锁后再试。')
 const d=building.detail||{}
 const old={floors:building.floors,bays:d.bays??edit.bays,interior:d.interior??edit.interior??'none',
  facade:d.facade??edit.facade??'auto',roof:d.roof??edit.roof??'auto',doorPct:edit.doorPct??50,
  servicePct:edit.servicePct??50,corridor:edit.corridor??(d.corridor?'both':'closed')}
 return {target,stamp,label:'单栋 · '+building.id,old,edit,detail:d}
}

/** 由同一份白名单和当前选区重建预览。id 与 boundsCm 只来自页面的现有片区。 */
export function reviewScenePrompt(state,suggestion){
 const {target,old,edit,detail}=scope(state)
 const patch=validate(target,suggestion)
 let note=''
 if(target==='building'){
  check(!((edit.p1||detail.p1)&&'floors' in patch&&patch.floors!==old.floors),'P1 体块的高度已固定，请先在精修中解除体块。')
  check(!((edit.partner||old.roof==='joined')&&('roof' in patch||'floors' in patch&&patch.floors!==old.floors)),
   '这栋楼已与邻楼合顶，调整屋顶或楼层前请先解除合顶。')
  check(!('facade' in patch&&edit.part),'这栋楼已指定立面构件。请先在单栋精修中解除构件键。')
  if((patch.corridor??old.corridor)!=='closed'){
   check(!('servicePct' in patch&&'doorPct' in patch&&patch.doorPct!==patch.servicePct),'穿廊需要对齐前后门，请只写一个门位，或将两个门位设为相同数值。')
   const at=patch.servicePct??patch.doorPct??old.doorPct
   if(old.doorPct!==at||old.servicePct!==at)note='穿廊开启时，主入口与后勤门会对齐。'
   patch.doorPct=patch.servicePct=at
  }
 }else{
  const [x,y,r,t]=old.boundsCm
  const count=(length,key)=>Math.max(1,Math.round((length-1200)/(patch[key]??old[key])))
  const cols=count(r-x,'blockWidthCm'),rows=count(t-y,'blockDepthCm')
  check(cols<=10&&rows<=10,'每个方向最多 10 个街坊，请增大目标街坊尺寸。')
  note='边界保持不变，预计 '+cols+' 列 × '+rows+' 行。'
  if(patch.through&&['roads','parcels','buildings'].indexOf(patch.through)<['roads','parcels','buildings'].indexOf(old.through))
   note+='本次试排会移除所选片区的后续生成结果。'
 }
 const changes=fields[target].filter(k=>k in patch&&patch[k]!==old[k])
 const delta=Object.fromEntries(changes.map(k=>[k,patch[k]]))
 const payload=target==='district'?structuredClone({...old,...delta}):delta
 const diff=changes.map(k=>[target==='district'&&k==='floors'?'基准层数':names[k],show(k,old[k]),show(k,patch[k])])
 return {target,payload,diff,note}
}

export function createScenePrompt({read,district,building,post,toast}){
 const box=document.createElement('dialog')
 box.id='scenePrompt'
 box.setAttribute('aria-labelledby','promptTitle')
 box.innerHTML=`
 <div class="sp-head">
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6l6 6-6 6M12 18h8M16 4v7m-3.5-3.5h7"/></svg>
  <h2 id="promptTitle">中文试排</h2><button id="promptClose" aria-label="关闭">×</button>
 </div>
 <div class="sp-body">
  <div class="sp-scope"><strong id="promptScope"></strong><span>仅限当前选区</span></div>
  <div class="sp-modes" role="group" aria-label="解析方式">
   <button id="promptLocal" aria-pressed="true">离线指令</button><button id="promptAI" aria-pressed="false">Codex AI</button>
  </div>
  <label for="promptText" id="promptGuide"></label>
  <textarea id="promptText" maxlength="300" rows="3" autocomplete="off" spellcheck="false" autocorrect="off" aria-label="试排要求"></textarea>
  <div class="sp-actions"><span id="promptCount"></span><button id="promptAsk" class="dark" hidden>发送给 Codex</button></div>
  <div id="promptExamples" aria-label="指令示例"></div>
  <div class="sp-review"><h3>参数复核</h3><span id="promptChanges"></span></div>
  <div id="promptDiff" role="list"></div>
  <div id="promptStatus" role="status"></div>
 </div>
 <div class="sp-foot"><span>试排后仍需手动采纳</span><button id="promptCancel">取消</button>
 <button class="primary" id="promptApply" disabled>应用到试排</button></div>`
 document.body.append(box)
 const $=name=>box.querySelector('#prompt'+name)
 const input=$('Text')
 let ai=false,initial=null,answer=null,sending=false,applying=false,error='',epoch=0
 function reset(){
  epoch++
  answer=null
  sending=false
  error=''
 }
 function verify(){
  const state=read()
  check(scope(state).stamp===initial.stamp,'选区或试排版本已经改变，请关闭后重新打开。')
  check(!state.busy,'当前试排正在处理，请稍候。')
  return state
 }
 function review(){
  const state=verify()
  if(!input.value.trim()||sending||applying||ai&&!answer)return null
  if(ai)check(answer.target===initial.target,'Codex 返回的对象与当前选区不符。')
  return reviewScenePrompt(state,ai?answer.patch:parseScenePrompt(input.value,initial.target))
 }
 function render(){
  if(!box.open)return
  let reviewed=null,message=error,warning=!!error
  try{
   reviewed=review()
   if(!message)message=applying?'正在试排…':sending?'正在等待 Codex 建议…':
    reviewed?(reviewed.diff.length?reviewed.note:'与当前参数相同。'):
    ai?'点击发送后才会联网。建议返回后，请逐项复核。':'输入明确的参数，或点击示例填入要求。'
  }catch(e){message=e.message;warning=true}
  $('Count').textContent=input.value.length+' / 300'
  $('Local').setAttribute('aria-pressed',String(!ai))
  $('AI').setAttribute('aria-pressed',String(ai))
  $('Guide').textContent=ai?'仅发送下方文字和对象类型。Codex 需要登录及联网，请勿填写坐标、编号或敏感信息。':
   '浏览器使用本地词表识别参数，无需联网或大模型。'
  $('Ask').hidden=!ai
  $('Ask').disabled=sending||applying||!input.value.trim()
  $('Ask').textContent=sending?'正在解析…':'发送给 Codex'
  $('Status').textContent=message
  $('Status').classList.toggle('sp-warning',warning)
  const list=$('Diff')
  list.replaceChildren()
  for(const [name,before,after] of reviewed?.diff||[]){
   const line=document.createElement('div')
   line.setAttribute('role','listitem')
   for(const value of [name,before,'→',after]){
    const span=document.createElement('span')
    span.textContent=value
    line.append(span)
   }
   list.append(line)
  }
  $('Changes').textContent=reviewed?.diff.length?reviewed.diff.length+' 项变化':''
  $('Apply').disabled=!!error||!reviewed?.diff.length
  for(const el of box.querySelectorAll('#promptExamples button,#promptLocal,#promptAI,textarea'))el.disabled=applying||sending
  $('AI').disabled||=typeof post!=='function'
  $('Close').disabled=$('Cancel').disabled=applying
 }
 function mode(useAI){
  if(ai===useAI)return
  reset()
  ai=useAI
  render()
  input.focus()
 }
 function open(){
  if(box.open)return false
  const state=read()
  try{
   initial=scope(state)
   check(!state.busy,'请等待当前试排完成。')
  }catch(e){toast(e.message);return false}
  reset()
  ai=applying=false
  input.value=''
  input.placeholder='例如，'+examples[initial.target][0]
  $('Scope').textContent=initial.label
  $('Examples').replaceChildren()
  for(const text of examples[initial.target]){
   const button=document.createElement('button')
   button.textContent=text
   button.onclick=()=>{reset();input.value=text;render();input.focus()}
   $('Examples').append(button)
  }
  box.showModal()
  render()
  input.focus()
  return true
 }
 $('Local').onclick=()=>mode(false)
 $('AI').onclick=()=>mode(true)
 input.oninput=()=>{reset();render()}
 $('Ask').onclick=async()=>{
  if(!ai||sending||applying||!box.open)return
  reset()
  const run=epoch,request=input.value.trim(),target=initial.target
  try{
   verify()
   check(request&&/[一-鿿]/u.test(request),'请输入中文试排要求。')
   sending=true
   render()
   const result=await post('sceneai',{target,request,allowCodex:true})
   if(run!==epoch||!box.open||request!==input.value.trim())return
   verify()
   check(result?.target===target&&result.patch,'Codex 未提供当前选区的可用建议。')
   answer=result
  }catch(e){if(run===epoch)error=e.message}
  finally{if(run===epoch){sending=false;render()}}
 }
 $('Apply').onclick=async()=>{
  if(!box.open||sending||applying||error)return
  try{
   const plan=review()
   if(!plan?.diff.length)return render()
   applying=true
   render()
   const accepted=await (plan.target==='district'?district:building)(plan.payload)
   if(accepted===false){error='未能试排。请检查保护项和试排条件，或修改指令。';return}
   box.close()
  }catch(e){error=e.message}
  finally{applying=false;render()}
 }
 box.onkeydown=e=>{e.stopPropagation();if(applying&&e.key==='Escape')e.preventDefault()}
 box.oncancel=e=>{if(applying)e.preventDefault()}
 box.onclose=()=>{if(!box.open){reset();input.value=''}}
 $('Close').onclick=$('Cancel').onclick=()=>box.close()
 return {open,render}
}
