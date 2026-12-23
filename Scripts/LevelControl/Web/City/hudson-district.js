// 街区模式和四栋总装共用 Hudson 的原件网格。只对街区远景做顶点聚类。
// 聚类仅改变上传给 WebGL 的远景副本，不改变真实装配、拾取编号和近景资源。
export const districtMode=new URLSearchParams(location.search).get('district')==='1'
const $=id=>document.getElementById(id)
export function districtRows(plan,header){
 const rows=[]
 for(const b of plan.buildings){
  b.yaw=(b.yawDegrees||0)*Math.PI/180
  for(const [i,r] of b.components.entries()){
   const p=header.parts[r.key]
   if(!p&&r.key!=='__slab')throw Error('缺少对应的 Hudson 母件，请刷新预览缓存。')
   rows.push({...r,b,id:r.id||b.id+'/'+i,sourceOriginCm:p?p.base.map((x,j)=>x+p.span[j]/2):[0,0,0],
    recipe:p?'hudson/'+r.key:'__slab',assetPath:p?.assetPath,slots:p?.slots,sizeCm:p?.span||r.sizeCm})
  }
 }
 return rows
}

export function compactMesh(mesh,vertices,indices){
 const count=vertices.byteLength/14
 const cells=new Map(),cell=new Int32Array(count)
 const step=indices.length<4500?18:26
 const units=mesh.span.map(a=>Math.max(1,Math.round(a/step)))
 const read=new Uint16Array(vertices.buffer,vertices.byteOffset,vertices.length/2)
 // 同一网格空间重合的不同材质槽、硬边、UV 重复点共用位置，保留原角点属性。
 for(let i=0;i<count;i++){
  const k=i*7,x=read[k],y=read[k+1],z=read[k+2]
  const key=Math.round(x/65535*units[0])+Math.round(y/65535*units[1])*512+Math.round(z/65535*units[2])*262144
  if(!cells.has(key))cells.set(key,{n:0,x:0,y:0,z:0})
  const c=cells.get(key)
  c.x+=x;c.y+=y;c.z+=z;c.n++
  cell[i]=key
 }
 const target=new Uint8Array(vertices.byteLength),words=new Uint16Array(target.buffer)
 const out=new indices.constructor(indices.length)
 const mapping=new Int32Array(count).fill(-1)
 let next=0,n=0,offset=0
 function mapped(i){
  if(mapping[i]>=0)return mapping[i]
  const c=cells.get(cell[i]),j=next++,s=j*7
  target.set(vertices.subarray(i*14,i*14+14),j*14)
  words[s]=Math.round(c.x/c.n);words[s+1]=Math.round(c.y/c.n);words[s+2]=Math.round(c.z/c.n)
  mapping[i]=j
  return j
 }
 const counts=mesh.counts.map(num=>{
  const begin=n,end=offset+num
  for(;offset<end;offset+=3){
   const a=indices[offset],b=indices[offset+1],c=indices[offset+2]
   if(cell[a]===cell[b]||cell[a]===cell[c]||cell[b]===cell[c])continue
   out[n++]=mapped(a);out[n++]=mapped(b);out[n++]=mapped(c)
  }
  return n-begin
 })
 return {vertices:target.subarray(0,next*14),indices:out.subarray(0,n),counts}
}

// 路网和封板以底心或中心的世界变换绘制，不冒用 Hudson 库键。
export function simpleGeometry(path=[[0,0],[1,0],[1,1],[0,1]]){
 const n=path.length,idx=[]
 const buf=new Uint8Array(n*6*14),bytes=new DataView(buf.buffer)
 function vertex(i,[x,y],z,nx,ny,nz){
  const pos=i*14
  for(const [axis,value] of [x,y,z].entries())bytes.setUint16(pos+axis*2,Math.round(value*65535),true)
  for(const [axis,value] of [nx,ny,nz].entries())bytes.setInt8(pos+10+axis,Math.round(value*127))
 }
 // 试验区的矩形和转角处的直角楔块共用同一套挤出方式。
 for(let i=0;i<n;i++){
  const a=path[i],b=path[(i+1)%n],j=n*2+i*4
  vertex(i,a,0,0,0,-1);vertex(n+i,a,1,0,0,1)
  if(i>=2)idx.push(0,i,i-1,n,n+i-1,n+i)
  const x=b[1]-a[1],y=a[0]-b[0],d=Math.hypot(x,y)||1
  for(let k=0;k<4;k++)vertex(j+k,k%2?b:a,k>>1,x/d,y/d,0)
  idx.push(j,j+1,j+2,j+1,j+3,j+2)
 }
 return {vertices:buf,indices:new Uint16Array(idx),counts:[idx.length],slots:['__plain'],width:2,plain:true,
  title:'楼板与收边',group:'程序化构件',base:[-.5,-.5,-.5],span:[1,1,1],uv0:[0,0],uvspan:[1,1]}
}
export function streets(plan){
 const out=[]
 const colors={road:[.061,.069,.081],walk:[.49,.45,.38],curb:[.4,.39,.35],fixture:[.045,.05,.055],
  marking:[.77,.76,.66],center:[.94,.54,.06],red:[.7,.04,.015],bike:[.22,.11,.09],
  lane:[.17,.17,.16],green:[.085,.138,.064],paving:[.36,.335,.29]}
 function plate(pos,angle,w,d,role){
  const key=role==='paving'?'__slabSidewalk':role==='lane'?'__slabAsphalt':'__slab'
  out.push({key,index:0,angle,pos,sizeCm:[w,d,14],color:colors[role]})
 }
 for(const r of plan.roads||[]){
  const [x,y,z]=r.positionCm,[w,d,h]=r.sizeCm
  const color=r.id.endsWith('/lens')?colors.red:r.streetPart==='center'?colors.center:colors[r.role]
  if(!color)continue
  const key=(r.kind==='asset_mesh'?'__wedge':'__slab')+(r.role==='road'?'Asphalt':r.role==='walk'?'Sidewalk':'')
  out.push({key,index:0,angle:(r.yawDegrees||0)*Math.PI/180,pos:[x,y,z+h*.5],sizeCm:[w,d,h],color})
 }
 // 与 UE 预览的分层地坪保持同一位置和尺寸。地块原点在临街边中点，向局部 -Y 延伸。
 for(const b of plan.buildings){
  if(!b.originCm||!b.frontCm||!b.depthCm)continue
  const [x,y,z]=b.originCm,d=b.depthCm
  plate([x+Math.sin(b.yaw)*d/2,y-Math.cos(b.yaw)*d/2,z-7.1],b.yaw,b.frontCm,d,'paving')
 }
 for(const b of plan.blocks||[]){
  const poly=b.polygonCm
  const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),left=Math.min(...xs),bottom=Math.min(...ys)
  const w=Math.max(...xs)-left,d=Math.max(...ys)-bottom
  if(Math.min(w,d)<380)continue
  const x=left+w/2,y=bottom+d/2,z=b.zCm||0
  plate([x,y,z-8.5],0,w-310,d-310,'green')
  // 低于门前铺装 3 mm，填满街坊边缘至人行道之间的空隙，并保留路口转角。
  for(const sign of [-1,1]){
   plate([x,y+sign*(d/2-77.5),z-7.4],0,w-310,155,'paving')
   plate([x+sign*(w/2-77.5),y,z-7.4],0,155,d-310,'paving')
  }
 }
 for(const lane of plan.lanes||[]){
  const poly=lane.polygonCm
  if(poly.length!==4)continue
  const [x,y]=[0,1].map(i=>poly.reduce((s,p)=>s+p[i],0)/4)
  const [a,b,c]=poly,angle=Math.atan2(b[1]-a[1],b[0]-a[0])
  const length=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])
  plate([x,y,lane.zCm-7.6],angle,length(a,b),length(b,c),'lane')
 }
 return out
}

export const cameraNames={street:'街面',brickView:'砖墙',roadView:'路面',escapeView:'侧梯'}
export function districtUI(plan,all,choose,reroll,show){
 document.body.classList.add('district')
 document.title='Hudson 片区 · 城市编辑器'
 document.querySelector('header h1').lastChild.textContent='片区总装'
 $('views').innerHTML='<button id="hudAll" data-id="all">全区</button><button id="hudPrev" title="上一栋　←" aria-label="上一栋">‹</button><select id="hudBuildings" aria-label="切换楼栋"></select><button id="hudNext" title="下一栋　→" aria-label="下一栋">›</button>'
 const select=$('hudBuildings')
 const detail=document.createElement('select')
 detail.id='hudDetail'
 detail.setAttribute('aria-label','切换近景机位')
 detail.add(new Option('近看',''))
 for(const key of ['brickView','roadView','escapeView']){
  const view=plan.cameras?.[key]
  if(view?.eyeCm?.length===3&&view?.aimCm?.length===3)detail.add(new Option(cameraNames[key],key))
 }
 if(detail.length>1){
  $('walk').after(detail)
  detail.onchange=()=>show(detail.value||'street')
 }
 select.add(new Option('选择楼栋 · '+plan.buildings.length+' 栋','all'))
 const groups=new Map()
 for(const b of plan.buildings){
  if(!groups.has(b.blockId)){
   const opt=document.createElement('optgroup')
   opt.label='街坊 '+String(groups.size+1).padStart(2,'0')
   select.append(opt);groups.set(b.blockId,opt)
  }
  b.districtLabel=groups.get(b.blockId).label
  groups.get(b.blockId).append(new Option(b.title+'　'+b.floors+' 层 · '+b.bays+' 开间',b.id))
 }
 const buildings=[all,...plan.buildings]
 const move=step=>{
  const i=plan.buildings.findIndex(b=>b.id===select.value),n=plan.buildings.length
  choose(plan.buildings[i<0?(step>0?0:n-1):(i+step+n)%n])
 }
 $('hudAll').onclick=()=>choose(all)
 $('hudPrev').onclick=()=>move(-1)
 $('hudNext').onclick=()=>move(1)
 select.onchange=()=>choose(buildings.find(b=>b.id===select.value))
 window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select'))return
  if(e.key==='ArrowLeft')move(-1)
  if(e.key==='ArrowRight')move(1)
 })
 const controls=document.createElement('div')
 controls.id='hudSeedTools'
 controls.innerHTML='<label>种子 <input id="hudSeed" type="number" min="1" max="2147483646" step="1" aria-label="生成种子"></label><button id="hudRoll" title="修改种子后生成指定版本，种子不变则换一个版本">换一版</button><button id="hudReset">恢复原版</button>'
 $('stage').append(controls)
 const field=$('hudSeed')
 field.value=plan.seed||19
 const revise=()=>{
  const v=field.valueAsNumber
  $('hudRoll').textContent=v===(plan.seed||19)?'换一版':'生成此版'
  $('hudRoll').disabled=!field.checkValidity()||!Number.isInteger(v)
 }
 field.oninput=revise
 field.onkeydown=e=>{if(e.key==='Enter')$('hudRoll').click()}
 $('hudRoll').onclick=()=>reroll(field.valueAsNumber===(plan.seed||19)?field.valueAsNumber%2147483646+1:field.valueAsNumber)
 $('hudReset').disabled=(plan.seed||19)===(plan.initialSeed||19)
 $('hudReset').title='恢复种子 '+(plan.initialSeed||19)
 $('hudReset').onclick=()=>reroll(plan.initialSeed||19)
 $('ops').insertAdjacentHTML('beforebegin','<button id="hudIsolate" class="primary">查看本栋</button>')
 $('stage').insertAdjacentHTML('beforeend','<div id="hudLot" hidden></div>')
 return (current,chosen,solo,split)=>{
  const overview=current===all
  select.value=current.id
  $('hudIsolate').hidden=!overview||!chosen||solo
  $('hudIsolate').onclick=()=>choose(chosen.b)
  const b=chosen?.b||current
  const active=!!chosen&&!solo
  $('hudLot').hidden=solo||b===all||active
  if(!overview&&!active&&!solo){
   const poly=b.parcelCm
   const size=b.frontCm&&b.depthCm?[b.frontCm,b.depthCm]:poly&&poly.length>=4?[1,3].map(i=>Math.hypot(poly[i][0]-poly[0][0],poly[i][1]-poly[0][1])):[]
   const dim=size.length?'　地块 '+size.map(x=>(x/100).toFixed(1)).join(' × ')+' m':''
   $('hudLot').textContent=b.districtLabel+dim+'　'+b.floors+' 层 · '+b.bays+' 开间'+(b.swapCount?' · 置换 '+b.swapCount+' 件':'')
  }
  if(chosen){
   $('copy').disabled=chosen.key==='__slab'
   if(chosen.key==='__slab')$('key').textContent='按地块生成'
  }
  $('totals').textContent='构件库 '+plan.meshCount+' 种　·　本次使用 '+plan.usedMeshCount+' 种　·　'+plan.materialCount+' 种材质'
  if(plan.formCount)$('totals').title='全区 '+plan.formCount+' 种楼体，置换 '+plan.swapCount+' 个构件。另有 '+plan.slabCount+' 个楼板与收边件。'
  $('name').textContent=solo?'单件查看':overview?'Hudson 片区':b.title
  const variants=plan.variantCount?'　'+plan.variantCount+' 种组合':''
  if(!solo)$('count').textContent=overview?plan.blocks.length+' 街坊　'+plan.buildings.length+' 栋'+variants+'　'+plan.instanceCount.toLocaleString('zh-CN')+' 个实例':b.meshCount+' 种构件　'+b.instanceCount+' 个实例'
  $('mode').textContent=overview&&!solo?'UE PCG · 远景简化':'WebGL · '+(solo?'母件':split?'拆分':'原件')
 }
}
