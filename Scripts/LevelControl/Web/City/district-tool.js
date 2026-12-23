// 片区工具编辑一份局部选框。只有松手、明确改参或重生成才请求一次试排。
const $=id=>document.getElementById(id)
const buttons=(root,attr)=>[...root.querySelectorAll('['+attr+']')]
const copy=structuredClone
const meter=cm=>+(cm/100).toFixed(2)
const num=v=>Math.round(v*100)/100
const pxPoint=([x,y])=>num(x)+' '+num(-y)
const corners=([x,y,X,Y])=>[[x,y],[X,y],[X,Y],[x,Y]]
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const gates={north:'北',east:'东',south:'南',west:'西'}
const levels={roads:'路网',parcels:'分地',buildings:'排楼'}
const profiles={grid:'规整网格',skew:'斜交网格',curve:'弧形路网'}
const forms={mixed:'混合',row:'连续式',detached:'独立式'}
const initial={boundsCm:[-9800,-21800,20600,-3000],blockWidthCm:9600,blockDepthCm:8200,
 pattern:'grid',branches:true,exit:'north',seed:19,through:'buildings',form:'mixed',floors:4}
export {initial as districtDefaults}
const fields={
 Width:['东西宽度 / m',60,1000,.01],Depth:['南北长度 / m',60,1000,.01],
 X:['西南角 X / m',-10000,10000,.01],Y:['西南角 Y / m',-10000,10000,.01],
 BlockWidth:['目标面宽 / m',50,300,.01],BlockDepth:['目标进深 / m',50,300,.01],
 Seed:['随机种子',0,2147483647,1],Floors:['基准层数',1,12,1]
}
function numberField(key){
 const [label,min,max,step]=fields[key]
 return `<label>${label}<input type="number" id="district${key}" required step="${step}" min="${min}" max="${max}"></label>`
}
const select=(id,title,values)=>`<label>${title}<select id="district${id}">${Object.entries(values).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>`
const icon=d=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
function install(){
 $('roadBar').insertAdjacentHTML('afterend',`<div id="districtBar" hidden>
  <button id="districtDraw" title="按住左键拖框，将当前片区调整到新范围">${icon('M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 7h10v10H7z')}框选</button>
  <button id="districtNew" title="保留已有片区，在空地上另画一个片区">${icon('M4 12h16M12 4v16')}新增</button>
  <button id="districtFit" title="聚焦当前范围　F">${icon('M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M9 12h6m-3-3v6')}定位</button>
  <span class="spacer"></span><span>生成至</span>
  ${Object.entries(levels).map(([k,v])=>`<button data-through="${k}">${v}</button>`).join('<i>›</i>')}
 </div>`)
 $('roadDock').insertAdjacentHTML('afterend','<div id="districtDock" hidden><div id="districtStats"></div></div>')
 $('roadInspector').querySelector('.title').insertAdjacentHTML('afterend',`<div id="districtBody" hidden>
  <section class="roadGroup">
   <div class="row"><h3>生成范围</h3><button class="text" id="districtExample">六街坊示例</button></div>
   <div class="row" id="districtPicker"><select id="districtChoose" aria-label="当前片区"></select><b id="districtArea"></b></div>
   <div class="roadGrid">${numberField('Width')}${numberField('Depth')}</div>
   <details id="districtCoordinates"><summary>范围起点</summary><div class="roadGrid">${numberField('X')}${numberField('Y')}</div></details>
  </section>
  <section class="roadGroup">
   <div class="row"><h3>边界出入口</h3><span id="districtGateName"></span></div>
   <div id="districtGates">${Object.entries({...gates,none:'无'}).map(([k,name])=>`<button data-exit="${k}" aria-label="${name}${k==='none'?'出入口':'侧出入口'}">${name}</button>`).join('')}</div>
  </section>
  <section class="roadGroup">
   <div class="row"><h3>街坊尺度</h3><b id="districtGrid"></b></div>
   <div class="roadGrid">
    ${select('Pattern','路网形态',profiles)}${numberField('Seed')}
    ${numberField('BlockWidth')}${numberField('BlockDepth')}
   </div>
   <label class="districtCheck"><input type="checkbox" id="districtBranches">补充街坊支路</label>
  </section>
  <section class="roadGroup" id="districtBuilding">
   <div class="row"><h3>沿街建筑</h3></div>
   <div class="roadGrid">${select('Form','建筑组合',forms)}${numberField('Floors')}</div>
  </section>
  <section class="roadGroup" id="districtTrees"></section>
  <div class="row" id="districtRun"><button id="districtGenerate" class="dark"></button><span id="districtSource"></span></div>
  <p id="districtNote" role="status"></p>
 </div>`)
}

const light='#ffe300'
const dark='#20282a'
const emphasis='#16645b'
const handlePositions={nw:[0,1],ne:[1,1],sw:[0,0],se:[1,0],n:[.25,1],s:[.25,0],w:[0,.25],e:[1,.25]}
const gatePositions={north:[.5,1],east:[1,.5],south:[.5,0],west:[0,.5]}
const at=([x,y,X,Y],[u,v])=>[x+(X-x)*u,y+(Y-y)*v]
function label(p,caption,px,flag=false,vertical=false){
 const width=(caption.length*7.3+14)*px
 return `<g transform="translate(${pxPoint(p)}) rotate(${vertical?-90:0})" pointer-events="none">
  <rect x="${-width/2}" y="${-10*px}" width="${width}" height="${20*px}" fill="${flag?light:dark}"/>
  <text font-size="${11.5*px}" font-weight="600" text-anchor="middle" y="${4*px}" fill="${flag?dark:'white'}">${caption}</text>
 </g>`
}
function outline(box,px,selected){
 const [x,y,X,Y]=box
 return `<rect x="${x}" y="${-Y}" width="${X-x}" height="${Y-y}" stroke="${selected?dark:'#687d79'}" stroke-width="${(selected?2.4:1.2)*px}" fill="none" pointer-events="none"/>`+
   `<rect x="${x}" y="${-Y}" width="${X-x}" height="${Y-y}" stroke="${selected?light:'#e6eee9'}" stroke-width="${(selected?1.7:1.1)*px}" stroke-dasharray="${7*px} ${5*px}" fill="none" pointer-events="none"/>`
}
function handle(key,point,px){
 const corner=key.length===2
 return `<g transform="translate(${pxPoint(point)}) scale(${px})" data-handle="${key}">
  <rect x="-10" y="-10" width="20" height="20" fill="transparent"/>
  <rect x="-5" y="-5" width="10" height="10" fill="${corner?light:'white'}" stroke="${dark}" stroke-width="1.7"/>
 </g>`
}
function marker(key,point,px,selected){
 const angle={north:0,east:90,south:180,west:-90}[key]
 return `<g transform="translate(${pxPoint(point)}) scale(${px})" data-gate="${key}">
  <title>${gates[key]}侧出入口</title>
  <circle r="13" fill="transparent"/>
  <circle r="10.5" stroke="white" stroke-width="4" fill="white"/>
  <circle r="10.5" stroke="${dark}" stroke-width="1.7" fill="${selected?emphasis:'#fff'}"/>
  <path d="M0 6V-5M-4 0L0 -5L4 0" transform="rotate(${angle})" fill="none" stroke="${selected?'#fff':dark}" stroke-width="2" stroke-linecap="round"/>
 </g>`
}

// 交互草框按厘米坐标绘制。网格虚线仅作比例参考，正式街道始终来自求解器。
function frame(options,px,draft,dragging,outlet){
 const box=options.boundsCm,[x,y,X,Y]=box,w=X-x,h=Y-y
 const positions={...gatePositions},side=options.exit
 if(outlet&&positions[side]){
  // 求解后，已选箭头指向实际接入位置。其他方向仍可点边中点试算。
  const [u,v]=positions[side]
  positions[side]=u===.5?[clamp((outlet[0]-x)/w,0,1),v]:[u,clamp((outlet[1]-y)/h,0,1)]
 }
 const invalid=w<6000||h<6000||w>100000||h>100000
 let out=`<rect data-handle="move" x="${x}" y="${-Y}" width="${w}" height="${h}" fill="${invalid?'#c34c1b18':draft?'#ffe30016':'transparent'}"/>`
 if(draft&&!invalid){
  const count=(d,b)=>clamp(Math.round((d-1200)/b),1,10)
  const cols=count(w,options.blockWidthCm),rows=count(h,options.blockDepthCm)
  let lines=''
  for(let i=1;i<cols;i++)lines+='M'+pxPoint([x+600+(w-1200)*i/cols,y])+'V'+(-Y)
  for(let i=1;i<rows;i++)lines+='M'+pxPoint([x,y+600+(h-1200)*i/rows])+'H'+X
  out+=`<path d="${lines}" fill="none" stroke="#557675" stroke-width="${px}" stroke-dasharray="${6*px} ${5*px}" pointer-events="none"/>`
 }
 out+=outline(box,px,true)
 const caption=(span,gate)=>Math.abs(gate-.74)*span<46*px ? .45 : .74
 if(w>180*px||dragging)out+=label([x+caption(w,positions.north[0])*w,Y+14*px],meter(w)+' m',px,dragging)
 if(h>180*px||dragging)out+=label([X+14*px,y+caption(h,positions.east[1])*h],meter(h)+' m',px,dragging,true)
 if(!dragging){
  for(const [key,t] of Object.entries(handlePositions)){
   if(key.length===1&&Math.min(w,h)<100*px)continue
   const p=at(box,t)
   if(key===side[0]&&positions[side]){
    const a=at(box,positions[side])
    if(Math.hypot(a[0]-p[0],a[1]-p[1])<24*px){
     if(t[0]===.25)p[0]=x+.75*w
     else p[1]=y+.75*h
    }
   }
   out+=handle(key,p,px)
  }
  for(const [key,t] of Object.entries(positions)){
   const span=gatePositions[key][0]===.5?w:h
   if(span<54*px)continue
   out+=marker(key,at(box,t),px,key===options.exit)
  }
 }
 return '<g id="districtFrame">'+out+'</g>'
}

function validate(options){
 const [x,y,X,Y]=options.boundsCm
 if([x,y,X,Y].some(v=>!Number.isFinite(v)||Math.abs(v)>1000000))return '范围须在原点东西、南北各 10 公里以内。'
 if(X-x<6000||X-x>100000||Y-y<6000||Y-y>100000)return '每边应为 60 至 1000 米，请缩放视图后调整范围。'
 return ''
}
function movedBox(g,p,e){
 const snap=v=>Math.round(v/(e.ctrlKey||e.metaKey?1:100))*(e.ctrlKey||e.metaKey?1:100)||0
 const [x,y,X,Y]=g.start,[a,b]=g.point
 if(g.kind==='move'){
  const dx=snap(p[0]-a),dy=snap(p[1]-b)
  return [x+dx,y+dy,X+dx,Y+dy]
 }
 const newBox=g.kind==='draw'
 let i=snap(p[0]),j=snap(p[1])
 if(newBox){
  const left=snap(a),bottom=snap(b)
  if(e.shiftKey){
   const d=Math.max(Math.abs(i-left),Math.abs(j-bottom))
   i=left+(i<left?-d:d);j=bottom+(j<bottom?-d:d)
  }
  return [Math.min(left,i),Math.min(bottom,j),Math.max(left,i),Math.max(bottom,j)]
 }
 const k=g.kind
 return [k.includes('w')?Math.min(i,X-100):x,k.includes('s')?Math.min(j,Y-100):y,
  k.includes('e')?Math.max(i,x+100):X,k.includes('n')?Math.max(j,y+100):Y]
}

const area=([x,y,X,Y])=>((X-x)*(Y-y)/1e8).toFixed(2)
const districtName=i=>'片区 '+String(i+1).padStart(2,'0')
const metric=(key,n)=>`<div><span>${key}</span><b>${n??'—'}</b></div>`
const districtById=(key,list)=>list.find(item=>item.options.id===key)
function numbers(o){
 const [x,y,X,Y]=o.boundsCm
 return {X:meter(x),Y:meter(y),Width:meter(X-x),Depth:meter(Y-y),BlockWidth:meter(o.blockWidthCm),
  BlockDepth:meter(o.blockDepthCm),Seed:o.seed,Floors:o.floors}
}

export function createDistrictTool({read,generate,focus,paint,toast,units,status,example}){
 install()
 const bar=$('districtBar'),body=$('districtBody'),dock=$('districtDock'),workspace=$('workspace')
 const choose=$('districtChoose'),note=$('districtNote'),run=$('districtGenerate')
 let active=false,options=copy(initial),observed=null,drawing=false,additional=false,gesture=null,pending=false
 const districts=()=>read().rules.districts||[]
 const selected=()=>districtById(options.id,districts())
 const unavailable=()=>pending||read().busy||read().waiting
 const message=(v='',bad=false)=>{note.textContent=v;note.classList.toggle('bad',bad)}
 function setFrom(row){
  options=row?copy(row.options):copy(initial)
  additional=false
  drawing=false
  gesture=null
  observed=read().rules
  message()
  fill()
 }
 function reset(){
  observed=null
  gesture=null
  options=copy(initial)
  additional=drawing=false
  message()
 }
 function fill(){
  for(const [key,value] of Object.entries(numbers(options)))$('district'+key).value=value
  $('districtPattern').value=options.pattern
  $('districtForm').value=options.form
  $('districtBranches').checked=options.branches
 }
 function toggle(on){
  active=on
  workspace.classList.toggle('planningDistrict',on)
  body.hidden=bar.hidden=dock.hidden=!on
  const inspector=$('roadInspector')
  if(on){
   inspector.querySelector('.title strong').textContent='片区生成'
   inspector.querySelector('.scroll').scrollTop=0
   $('districtTrees').append($('pcgDetails'))
   refresh()
  }else{
   workspace.classList.remove('drawingDistrict')
   if($('districtTrees').contains($('pcgDetails')))$('roadCoordinates').before($('pcgDetails'))
   if(inspector.querySelector('.title strong').textContent==='片区生成')inspector.querySelector('.title strong').textContent='道路编辑'
   if(gesture||drawing)setFrom(selected()||districts().at(-1))
  }
 }
 function refresh(){
  if(!active)return
  const data=read(),list=districts()
  if(observed!==data.rules&&!pending)setFrom(selected()||list.at(-1))
  const row=selected()
  const drafting=!!gesture?.moved,box=gesture?.box||options.boundsCm
  workspace.classList.toggle('drawingDistrict',drawing||!row)
  const state=status(),blocked=unavailable(),available=state.plan
  const prompt=drawing||!row
  const picks=list.map((item,i)=>[item.options.id,districtName(i)])
  if(!row)picks.push(['',list.length?'新增片区':'待框选'])
  if(choose.dataset.picks!==JSON.stringify(picks)){
   choose.replaceChildren(...picks.map(([id,label])=>new Option(label,id)))
   choose.dataset.picks=JSON.stringify(picks)
  }
  choose.value=options.id||''
  choose.disabled=blocked||picks.length<2
  $('districtArea').textContent=area(box)+' 公顷'
  $('districtGateName').textContent=options.exit==='none'?'不设出口':gates[options.exit]+'侧接出'
  for(const b of buttons(bar,'data-through'))b.setAttribute('aria-pressed',options.through===b.dataset.through)
  for(const b of buttons(body,'data-exit'))b.setAttribute('aria-pressed',options.exit===b.dataset.exit)
  $('districtDraw').setAttribute('aria-pressed',prompt&&!additional)
  $('districtNew').setAttribute('aria-pressed',additional)
  $('districtBuilding').hidden=options.through!=='buildings'
  for(const b of [...bar.querySelectorAll('button'),...body.querySelectorAll('input,button,select:not(#districtChoose)')]){
   if(!b.closest('#pcgDetails'))b.disabled=blocked
  }
  $('districtTrees').inert=blocked
  $('districtFit').disabled=blocked
  const counts=row&&!drafting?data.current?.geometry?.districts?.find(v=>v.id===options.id):undefined
  const grid=row&&!drafting&&row.grid
  $('districtGrid').textContent=grid?grid.cols+' 列 × '+grid.rows+' 行':''
  $('districtSource').textContent=row?.source==='pcg'?'UE PCG':row?'本地试排':state.districtEditing?'UE PCG 可用':'本地试排'
  run.textContent=pending?'正在试排…':row?'重新生成片区':'生成片区'
  if(!note.classList.contains('bad'))message(!available?'点「框选」或「新增」可直接回到总平面绘制。':pending?'正在核对新路网和周围街道。':
   prompt?'拖框后自动试排，也可输入尺寸和起点。按 Esc 取消。':'拖角点调整范围，拖框内平移。点边界箭头切换出入口。')
  dock.classList.toggle('calculating',blocked)
  $('districtStats').innerHTML=[
   metric('范围 / 公顷',area(box)),metric('区内新增 / 段',drafting?null:row?.roadIds.length),metric('街坊 / 个',counts?.blockIds.length),
   metric('地块 / 宗',counts?.parcelCount),metric('建筑 / 栋',counts?.buildingCount)
  ].join('')
 }
 function draw(){refresh();paint()}
 function reject(text){
  const row=selected()
  if(row)setFrom(row)
  else fill()
  message(text,true)
  toast(text)
  draw()
 }
 async function submit(next=options){
  if(unavailable())return
  const error=validate(next)
  if(error){reject(error);return}
  pending=true
  const previous=selected(),append=additional
  options=copy(next)
  if(append)delete options.id
  drawing=false
  gesture=null
  message()
  fill()
  draw()
  let ok=false
  try{ok=await generate(copy(options),append)}
  catch(err){toast(err.message)}
  finally{
   pending=false
   const list=districts()
   setFrom(ok?list.at(-1):districtById(previous?.options.id,list)||list.at(-1))
   if(!ok)message('未替换原试排，请检查范围、路口间距或构件数量。',true)
   draw()
  }
 }
 function edit(patch){
  const next={...options,...patch}
  if(drawing||!selected()){
   const error=validate(next)
   if(error){reject(error);return}
   options=next
   message()
   fill()
   draw()
  }else submit(next)
 }
 function input(key,input){
  const [,min,max,step]=fields[key],v=input.valueAsNumber
  if(!Number.isFinite(v)||v<min||v>max||step===1&&!Number.isInteger(v)){
   reject('请输入 '+min+' 至 '+max+' 之间的'+(step===1?'整数。':'数值。'))
   return
  }
  const [x,y,X,Y]=options.boundsCm,c=Math.round(v*100)
  const patch={
   Width:{boundsCm:[x,y,x+c,Y]},Depth:{boundsCm:[x,y,X,y+c]},
   X:{boundsCm:[c,y,c+X-x,Y]},Y:{boundsCm:[x,c,X,c+Y-y]},
   BlockWidth:{blockWidthCm:c},BlockDepth:{blockDepthCm:c},Seed:{seed:v},Floors:{floors:v}
  }
  edit(patch[key])
 }
 function arm(append){
  if(!status().plan)document.querySelector('[data-view=plan]').click()
  if(!status().plan)return
  additional=append
  drawing=true
  gesture=null
  if(append){options=copy(options);delete options.id}
  else if(!selected()&&districts().length)setFrom(districts().at(-1))
  drawing=true
  message()
  draw()
  $('viewport').focus({preventScroll:true})
 }
 function cancel(){
  if(!gesture&&!drawing)return false
  gesture=null
  if(drawing)setFrom(selected()||districts().at(-1))
  draw()
  return true
 }
 function pointer(type,e,p){
  if(!active||unavailable()||!status().plan)return false
  if(type==='down'){
   const target=e.target.closest('[data-handle],[data-gate]')
   if(target?.dataset.gate&&!drawing){
    const exit=target.dataset.gate
    edit({exit:options.exit===exit?'none':exit})
    return true
   }
   const handle=target?.dataset.handle
   const kind=drawing||(!selected()&&(!handle||handle==='move'))?'draw':handle
   if(!kind)return false
   gesture={kind,point:p,start:options.boundsCm}
   message()
   return true
  }
  if(type==='cancel')return cancel()
  if(!gesture)return false
  const g=gesture
  if(!g.moved&&Math.hypot(g.point[0]-p[0],g.point[1]-p[1])>3*units())g.moved=true
  if(g.moved)g.box=movedBox(g,p,e)
  if(type==='up'){
   gesture=null
   if(g.moved)submit({...options,boundsCm:g.box})
   else draw()
  }else if(g.moved){
   // 手势只改框线和读数，避免每一帧重建全部路网、地块及建筑。
   refresh()
   const layer=$('districtOverlay')
   if(layer)layer.outerHTML=overlay()
   else paint()
  }
  return true
 }
 function overlay(px=units()){
  if(!active||!status().plan)return ''
  let out=''
  for(const {options:other} of districts()){
   if(other.id!==options.id||gesture?.moved||drawing)out+=outline(other.boundsCm,px,false)
  }
  if(gesture?.box)out+=frame({...options,boundsCm:gesture.box},px,true,true)
  else if(!drawing){
   const outlet=options.id&&read().rules.roads.find(r=>r.id===options.id+'_out')
   out+=frame(options,px,!selected(),false,outlet?.a)
  }
  return '<g id="districtOverlay" transform="translate(68 450) scale(.08)">'+out+'</g>'
 }
 function fit(){
  if(!active||!status().plan)return false
  // 保留北侧接出的道路与底部手柄，避免与视口内的路网读数重叠。
  const [x,y,X,Y]=options.boundsCm
  focus(corners([x,y-1300,X,Y+3500]),false)
  return true
 }
 function key(e){
  if(!active)return false
  if(e.key==='Escape')return cancel()
  if(e.key==='Enter'&&!e.repeat&&!gesture&&!e.target.closest('button')){submit();return true}
  return false
 }
 choose.onchange=()=>{setFrom(districtById(choose.value,districts()));draw()}
 for(const key of Object.keys(fields)){
  const field=$('district'+key)
  field.onchange=()=>input(key,field)
  field.onkeydown=e=>{
   if(e.key==='Escape'){e.stopPropagation();fill();field.blur()}
   if(e.key==='Enter'){e.stopPropagation();field.blur()}
  }
 }
 $('districtPattern').onchange=e=>edit({pattern:e.target.value})
 $('districtForm').onchange=e=>edit({form:e.target.value})
 $('districtBranches').onchange=e=>edit({branches:e.target.checked})
 for(const b of buttons(bar,'data-through'))b.onclick=()=>edit({through:b.dataset.through})
 for(const b of buttons(body,'data-exit'))b.onclick=()=>edit({exit:b.dataset.exit})
 $('districtDraw').onclick=()=>arm(false)
 $('districtNew').onclick=()=>arm(true)
 $('districtFit').onclick=()=>{
  if(!status().plan)document.querySelector('[data-view=plan]').click()
  else fit()
 }
 $('districtExample').onclick=async()=>{
  if(unavailable())return
  message()
  await example()
  if(active)draw()
 }
 run.onclick=()=>submit()
 return {toggle,reset,refresh,pointer,key,cancel,overlay,fit,
  get selected(){return selected()},
  get armed(){return drawing||!!gesture},
  choose(id){const row=districtById(id,districts());if(row){setFrom(row);refresh()}},
  get active(){return active}}
}
