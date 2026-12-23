// 仅向当前道路编辑会话提交中心线。原文件随对话框销毁，不写入草案。
const batchLimit=16, networkLimit=48, maxFile=32*1024*1024
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const metres=n=>+(n/100).toFixed(2)

// 复用 street_canvas.js 的独立双路口样例。三段原断面彼此独立，不需要任何雨夜宿主。
export function doubleJunction([x,y,z=0]=[0,0,0]){
 return [
  {id:'main',a:[x-6900,y-500,z],b:[x+6100,y-500,z],widthCm:1400,bikeCm:240,walkCm:400},
  {id:'side',a:[x+400,y-500,z],b:[x+1800,y+5500,z],widthCm:740,bikeCm:150,walkCm:310},
  {id:'road_1',a:[x-3881.4,y-500,z],b:[x-3881.4,y+3800,z],widthCm:840,bikeCm:240,walkCm:400}
 ]
}

const field=(key,label,value,min=-10000,max=10000)=>`<label>${label}<input type="number" id="rv${key}" value="${value}" step="any" min="${min}" max="${max}"></label>`
const select=(key,label,options)=>`<label>${label}<select id="rv${key}">${Object.entries(options).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label>`

function template(){
 return `<div class="ri-title"><h2 id="rvTitle">导入中心线</h2><span>道路规划　/　图纸</span><button id="rvClose" aria-label="关闭导入">×</button></div>
 <div class="ri-picker">
  <input type="file" id="rvFile" hidden accept=".dwg,.dxf,.svg,.3dm,.geojson,.json,.gpx,.kml,.shp,.zip">
  <button id="rvDrop" class="dark">选择或拖入图纸</button>
  <div><b id="rvName">从本机读取中心线</b><small>DWG · DXF · SVG · 3DM · GeoJSON · GPX · KML · SHP / ZIP　≤ 32 MiB</small></div>
  <button id="rvExample">双路口示例</button>
 </div>
 <div id="rvControls" hidden>
   <div class="ri-preview">
    <div class="ri-tools"><strong>定位预览</strong><button id="rvFocus">对齐所选</button><button id="rvFit">全图</button></div>
    <canvas id="rvLines" aria-label="定位预览，单击切换选线，滚轮缩放，拖动平移"></canvas>
    <div class="ri-key"><span>选中</span><span>未选</span><span>现有道路</span><span>锚点</span></div>
    <div id="rvBounds"></div>
   </div>
   <div class="ri-options">
    <div class="ri-tools"><strong>选线 <b id="rvCount"></b></strong><button id="rvAll">全选</button><button id="rvNone">清空</button></div>
    <div id="rvLayers"></div><small id="rvMarks"></small>
    <details id="rvPicker"><summary>逐条选线</summary><input type="search" id="rvQuery" placeholder="搜索线名、图层或编号" aria-label="搜索线名、图层或编号"><div id="rvFeatures"></div></details>
    <div class="ri-grid" id="rvSource">
      ${select('Unit','源单位',{auto:'自动',m:'米',cm:'厘米',mm:'毫米',ft:'英尺',in:'英寸',km:'千米',dm:'分米',yd:'码',mi:'英里',px:'像素'})}
      ${select('Coordinates','坐标类型',{auto:'自动',local:'平面',geo:'经纬度'})}
    </div>
    <div class="ri-grid">
      ${select('Origin','对齐点',{center:'所选中心',first:'首线起点',source:'图纸原点'})}
      ${field('Yaw','旋转 / °',0,-36000,36000)}
      ${field('X','锚点 X / m',0)}${field('Y','锚点 Y / m',0)}
      ${field('Scale','比例',1,.000001,1e6)}${field('Z','标高 / m',0)}
    </div>
    <button id="rvAnchor">取当前视图中心</button>
    <details id="rvProfile"><summary>吸附与横断面</summary><div class="ri-grid">
     ${field('Snap','吸附 / cm',5,0,500)}${field('Simplify','简化 / cm',10,0,1000)}
     ${field('Width','车行道 / m',8,3,60)}${field('Bike','单侧非机 / m',1.5,0,12)}
     ${field('Walk','单侧人行 / m',3,2,20)}${field('Radius','转弯半径 / m',6,0,30)}
    </div></details>
   </div>
 </div>
 <div id="rvStatus" role="status">仅在本机解析图纸。请先展开块参照。也可用双路口示例练习选线和定位。</div>
 <div class="ri-bottom" hidden><div><label><input type="checkbox" id="rvReplace">替换现有绘制路网</label><div id="rvSummary"></div></div>
   <button class="primary" id="rvAdd" disabled>加入路网</button>
 </div>`
}

function bounds(rows){
 const b=[Infinity,Infinity,-Infinity,-Infinity]
 for(const f of rows)for(const p of f.points)for(let i=0;i<2;i++){
  b[i]=Math.min(b[i],p[i]);b[i+2]=Math.max(b[i+2],p[i])
 }
 return b
}

// 与旧图纸预览同样按选线范围、源单位和锚点变换。实际分段和吸附仍由原解析器完成。
function placement(doc,selected,options){
 const rows=doc.features.filter(f=>selected.has(f.id))
 const [x,y,X,Y]=bounds(rows.length?rows:doc.features)
 const base=options.originMode==='source'?[0,0]:options.originMode==='first'?
  (rows[0]||doc.features[0]).points[0]:[(x+X)/2,(y+Y)/2]
 const k=doc.unitCm*options.scale, angle=options.yawDegrees*Math.PI/180
 const u=k*Math.cos(angle),v=k*Math.sin(angle),[ox,oy]=options.anchorCm
 const position=([a,b])=>[ox+u*(a-base[0])-v*(b-base[1]),oy+v*(a-base[0])+u*(b-base[1])]
 return doc.features.map(f=>({id:f.id,points:f.points.map(position)}))
}

// 只有图层、名称明确属于交通标识时才默认排除，用户可逐条改选。
function marking(f,cm){
 const api=window.StreetMarkings
 if(api?.classifyFeature)return api.classifyFeature(f,cm,api.settings?.()).matched
 const label=(f.layer+' '+f.name).replace(/[_/.-]/g,' ')
 return /斑马线|人行横道|停止线|箭头|车道线|边缘线|道路标识|地面标识|\b(zebra|cross ?walk|stop(?: bar| line)?|arrows?|lane (line|stripe)|edge line)\b/i.test(label)
}

function assignIds(roads,existing){
 const used=new Set(existing.map(r=>r.id))
 return roads.map(r=>{
  let id=r.id,n=2
  while(used.has(id))id=r.id+'_'+n++
  used.add(id)
  return {...r,id}
 })
}

export function openImport({post,rules,onApply,toast,center=[0,0,0]}){
 if(document.getElementById('rvPanel'))return
 if(!document.getElementById('rvStyle')){
  const style=document.createElement('link')
  style.rel='stylesheet';style.id='rvStyle';style.href=new URL('./road-import.css',import.meta.url).href
  document.head.append(style)
 }
 const box=document.createElement('dialog')
 box.id='rvPanel';box.setAttribute('aria-labelledby','rvTitle');box.innerHTML=template()
 document.body.append(box)
 const $=key=>box.querySelector('#rv'+key)
 const cv=$('Lines'),ctx=cv.getContext('2d'),foot=box.querySelector('.ri-bottom')
 const current=()=>typeof rules==='function'?rules():rules
 const before=JSON.stringify(current()),existing=current()?.roads||[]
 const available=()=>networkLimit-($('Replace').checked?0:existing.length)
 let source,doc,epoch=0,busy=false,view,drag,hot,paths=[],drawing=[],selected=new Set(),marks=new Set()
 const ready=n=>box.open&&n===epoch
 function status(text,bad=false){$('Status').textContent=text;$('Status').classList.toggle('ri-error',bad)}
 function lock(enabled){
  busy=enabled
  for(const el of box.querySelectorAll('input,button,select'))if(el!==$('Close'))el.disabled=enabled
 }
 function num(key){
  const el=$(key)
  if(!Number.isFinite(el.valueAsNumber)||!el.validity.valid)throw Error(el.parentNode.firstChild.textContent+' 超出允许范围')
  return el.valueAsNumber
 }
 function options(){
  const out={
   anchorCm:['X','Y','Z'].map(k=>Math.round(num(k)*1000000)/10000),
   yawDegrees:num('Yaw'),scale:num('Scale'),originMode:$('Origin').value
  }
  if(source){
   Object.assign(out,{unit:$('Unit').value,coordinates:$('Coordinates').value,
    toleranceCm:num('Snap'),simplifyCm:num('Simplify'),widthCm:num('Width')*100,
    bikeCm:num('Bike')*100,walkCm:num('Walk')*100,radiusCm:num('Radius')*100})
   if(out.bikeCm>0&&out.bikeCm<50)throw Error('非机动车道宽度至少 0.5 m，关闭时填 0。')
  }
  return out
 }
 function setCenter(){
  for(const [i,k] of ['X','Y','Z'].entries())$(k).value=(center[i]||0)/100
 }
 function fit(onlySelected=false){
  if(!drawing.length)return
  const rows=drawing.filter(f=>!onlySelected||selected.has(f.id))
  if(!onlySelected&&!$('Replace').checked)for(const r of existing)rows.push({points:[r.a,r.b,r.c1,r.c2].filter(Boolean)})
  const [a,b,A,B]=bounds(rows.length?rows:drawing)
  view={x:(a+A)/2,y:(b+B)/2,s:Math.min((cv.clientWidth-62)/Math.max(A-a,1),(cv.clientHeight-62)/Math.max(B-b,1))}
  draw()
 }
 function draw(){
  if(!box.open||!view||!drawing.length||!cv.clientWidth)return
  const w=cv.clientWidth,h=cv.clientHeight,dpi=Math.min(devicePixelRatio,2)
  cv.width=w*dpi;cv.height=h*dpi;ctx.scale(dpi,dpi);paths=[]
  const xy=([x,y])=>[(x-view.x)*view.s+w/2,(view.y-y)*view.s+h/2]
  if(!$('Replace').checked){
   ctx.strokeStyle='#858e98';ctx.lineWidth=3;ctx.setLineDash([7,5])
   for(const r of existing){
    ctx.beginPath();ctx.moveTo(...xy(r.a))
    if(r.c1&&r.c2)ctx.bezierCurveTo(...xy(r.c1),...xy(r.c2),...xy(r.b))
    else ctx.lineTo(...xy(r.b))
    ctx.stroke()
   }
   ctx.setLineDash([])
  }
  for(const f of drawing){
   const path=new Path2D()
   f.points.forEach((p,i)=>path[i?'lineTo':'moveTo'](...xy(p)))
   const active=selected.has(f.id)
   ctx.strokeStyle=f.id===hot?'#fff':active?'#ffe300':'#5ba8b6'
   ctx.lineWidth=f.id===hot?4:active?2.7:1.5;ctx.stroke(path)
   paths.push([f.id,path])
  }
  const [x,y]=xy([Number($('X').value)*100,Number($('Y').value)*100])
  ctx.fillStyle='#ff9362';ctx.fillRect(x-7,y-1,14,2);ctx.fillRect(x-1,y-7,2,14)
  const unit=10**Math.floor(Math.log10(100/view.s))
  const length=[5,2,1].find(k=>k*unit*view.s<=100)*unit
  ctx.fillStyle='#fff';ctx.font='12px Consolas, monospace'
  ctx.fillText('N ↑',14,23);ctx.fillText(+(length/100).toPrecision(3)+' m',14,h-19)
  ctx.fillRect(14,h-12,length*view.s,2)
 }
 const layerLine=(id,label,count,attr)=>`<label><input type="checkbox" data-${attr}="${id}"><span title="${escape(label)}">${escape(label)}</span><b>${count}</b></label>`
 function listLines(){
  if(!doc||!$('Picker').open)return
  const term=$('Query').value.trim().toLowerCase()
  const rows=doc.features.filter(f=>(f.id+' '+f.name+' '+f.layer).toLowerCase().includes(term))
  $('Features').innerHTML=rows.slice(0,150).map(f=>layerLine(f.id,f.name+(marks.has(f.id)?' · 标线':''),f.id,'rvf')).join('')+
    (rows.length>150?'仅显示前 150 条，请搜索细化范围。':'')
  for(const el of $('Features').querySelectorAll('input'))el.checked=selected.has(el.dataset.rvf)
 }
 function selections(){
  const counts=new Map()
  for(const f of doc.features)if(selected.has(f.id))counts.set(f.layer,1+(counts.get(f.layer)||0))
  for(const input of $('Layers').querySelectorAll('input')){
   const layer=doc.layers[+input.dataset.rvl],count=counts.get(layer.name)||0
   input.checked=count===layer.count;input.indeterminate=count>0&&!input.checked
  }
  $('Count').textContent=selected.size+' / '+doc.features.length
  $('Marks').textContent=marks.size?'识别到 '+marks.size+' 条标线，默认排除。可在逐条选线中更改。':''
  listLines()
 }
 function update(){
  if(!doc||busy)return
  $('Add').disabled=true
  selections()
  const n=available()
  $('Summary').textContent=($('Replace').checked?'将替换 '+existing.length+' 段。':'追加到当前路网。')+
     '剩余 '+n+' 段，本批最多 '+Math.min(n,batchLimit)+' 段。'
  try{
   drawing=placement(doc,selected,options());fit()
   if(!selected.size){$('Bounds').textContent='';return status('请选择图层，或单击图中的一条线。')}
   const [a,b,A,B]=bounds(drawing.filter(f=>selected.has(f.id)))
   $('Bounds').textContent=`所选范围　${metres(A-a)} × ${metres(B-b)} m　　X ${metres(a)} ~ ${metres(A)}　Y ${metres(b)} ~ ${metres(B)}`
   if(n<=0)throw Error('路网没有剩余额度，请先移除部分道路。')
   if(Math.max(Math.abs(a),Math.abs(A),Math.abs(b),Math.abs(B))>1e6)throw Error('导入位置超出工作区，请调整对齐点或源单位。')
   status(source?['源单位 '+doc.unit+'（每单位 '+Number(doc.unitCm.toPrecision(6))+' cm）',...doc.warnings,'单击图中线条可切换选择，滚轮缩放，拖动平移。'].join('　'):
    '独立双路口示例，保留三条道路各自的断面。可调整位置、方向和比例。')
   $('Add').disabled=false
  }catch(e){status(e.message,true)}
 }
 function show(data,preserve=false){
  doc=data
  const old=marks
  marks=new Set(doc.features.filter(f=>source&&marking(f,doc.unitCm*Number($('Scale').value))).map(f=>f.id))
  selected=new Set(doc.features.filter(f=>preserve&&old.has(f.id)===marks.has(f.id)?selected.has(f.id):!marks.has(f.id)).map(f=>f.id))
  $('Layers').innerHTML=doc.layers.map((l,i)=>layerLine(i,l.name,l.count,'rvl')).join('')
  $('Controls').hidden=foot.hidden=false
  $('Source').hidden=$('Profile').hidden=!source
  $('Name').textContent=source?.name||'双路口示例'
  lock(false);update()
 }
 async function inspect(preserve=false){
  const action=++epoch
  status('正在本机解析图层和中心线…');lock(true)
  try{
   const result=await post('road-import',{...source,action:'inspect',coordinates:$('Coordinates').value,unit:$('Unit').value})
   if(ready(action))show(result,preserve)
  }catch(e){
   if(ready(action)){doc=null;lock(false);$('Add').disabled=true;status(e.message,true)}
  }
 }
 function reset(){
  source=doc=hot=drag=view=null;drawing=[];paths=[]
  $('Replace').checked=false
  $('Yaw').value=0;$('Scale').value=1;$('Query').value=''
  $('Unit').value=$('Coordinates').value='auto'
  $('Origin').value='center';$('Picker').open=false;setCenter()
  foot.hidden=$('Controls').hidden=true
 }
 async function choose(file){
  if(!file||busy)return
  const action=++epoch
  reset()
  if(!file.size||file.size>maxFile)return status('请选择非空图纸，大小不超过 32 MiB。',true)
  status('正在读取 '+file.name);lock(true)
  try{
   const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('读取图纸失败'))
    reader.readAsDataURL(file)
   })
   if(!ready(action))return
   source={name:file.name,file:data}
   await inspect()
  }catch(e){if(ready(action)){lock(false);status(e.message,true)}}
 }
 $('Example').onclick=()=>{
  reset()
  $('Origin').value='source'
  const features=doubleJunction().map((r,i)=>({id:r.id,layer:i?'支路':'主街',name:['主街','斜支路','直支路'][i],points:[r.a,r.b]}))
  show({unitCm:1,features,layers:[{name:'主街',count:1},{name:'支路',count:2}]})
 }
 $('Add').onclick=async()=>{
  if(!doc||busy||!selected.size)return
  const action=++epoch, replace=$('Replace').checked
  lock(true);status('正在检查选线、吸附和路口…')
  try{
   const opt=options()
   let roads
   if(source){
    const result=await post('road-import',{...source,...opt,action:'build',ids:[...selected],limit:Math.min(batchLimit,available())})
    if(!ready(action))return
    if(result.overLimit)throw Error(result.warnings.at(-1))
    roads=result.roads
   }else{
    const placed=placement(doc,selected,opt)
    roads=doubleJunction().flatMap((r,i)=>{
     if(!selected.has(r.id))return []
     const [a,b]=placed[i].points,z=opt.anchorCm[2]
     return [{...r,a:[...a,z],b:[...b,z]}]
    })
   }
   if(before!==JSON.stringify(current()))throw Error('路网已变化，请关闭图纸后重新载入。')
   if(!roads?.length||roads.length>available())throw Error('选线数量超出可用额度。')
   const result=await onApply(assignIds(roads,replace?[]:existing),{replace})
   if(!ready(action))return
   if(result===false){lock(false);update();return}
   box.close()
   toast?.('已加入 '+roads.length+' 段中心线，请核对路口与道路断面。')
  }catch(e){if(ready(action)){lock(false);update();status(e.message,true)}}
 }
 $('File').onchange=e=>{choose(e.target.files[0]);e.target.value=''}
 $('Drop').onclick=()=>$('File').click()
 box.ondragover=e=>{e.preventDefault();$('Drop').classList.add('ri-hover')}
 box.ondragleave=()=>$('Drop').classList.remove('ri-hover')
 box.ondrop=e=>{e.preventDefault();box.ondragleave();choose(e.dataTransfer.files[0])}
 $('Anchor').onclick=()=>{setCenter();update()}
 $('Focus').onclick=()=>fit(true)
 $('Fit').onclick=()=>fit()
 $('All').onclick=()=>{selected=new Set(doc.features.map(f=>f.id));update()}
 $('None').onclick=()=>{selected.clear();update()}
 $('Replace').onchange=update
 $('Picker').ontoggle=listLines;$('Query').oninput=listLines
 $('Controls').onchange=e=>{
  if(busy||e.target===$('Query'))return
  const el=e.target
  if(source&&(el===$('Unit')||el===$('Coordinates')))return inspect(true)
  if(!doc)return
  const {rvl,rvf}=el.dataset,method=el.checked?'add':'delete'
  if(rvl!==undefined){
   const layer=doc.layers[Number(rvl)].name
   for(const f of doc.features)if(f.layer===layer)selected[method](f.id)
  }else if(rvf)selected[method](rvf)
  update()
 }
 $('Controls').oninput=e=>{if(e.target.type==='number')update()}
 function pick(e){
  ctx.lineWidth=10
  return paths.find(([,path])=>ctx.isPointInStroke(path,e.offsetX*cv.width/cv.clientWidth,e.offsetY*cv.height/cv.clientHeight))?.[0]
 }
 cv.onpointerdown=e=>{
  if(!view||busy||e.button!==0)return
  drag={x:e.clientX,y:e.clientY,view:{...view}};cv.setPointerCapture(e.pointerId)
 }
 cv.onpointermove=e=>{
  if(drag){
   const {x,y,view:v}=drag
   view={x:v.x-(e.clientX-x)/v.s,y:v.y+(e.clientY-y)/v.s,s:v.s};draw()
  }else{
   const id=pick(e)
   if(id!==hot){hot=id;draw()}
  }
 }
 cv.onpointerup=e=>{
  if(!drag)return
  const {x,y}=drag;drag=null
  if(Math.hypot(e.clientX-x,e.clientY-y)>4)return
  const id=pick(e)
  if(id){selected[selected.has(id)?'delete':'add'](id);update()}
 }
 cv.onpointerleave=()=>{hot=null;draw()}
 cv.onpointercancel=()=>{drag=null}
 cv.onwheel=e=>{
  if(!view||busy)return
  e.preventDefault()
  const s=view.s,k=Math.min(1e8,Math.max(1e-13,s*(e.deltaY>0?.8:1.25)))
  view.x+=(e.offsetX-cv.clientWidth/2)*(1/s-1/k)
  view.y-=(e.offsetY-cv.clientHeight/2)*(1/s-1/k)
  view.s=k;draw()
 }
 const observer=new ResizeObserver(()=>fit())
 observer.observe(cv)
 $('Close').onclick=()=>box.close()
 box.onkeydown=e=>e.stopPropagation()
 box.onclose=()=>{++epoch;observer.disconnect();box.remove();source=doc=null}
 box.showModal()
 return box
}
