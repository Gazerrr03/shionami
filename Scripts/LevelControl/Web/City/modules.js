// 仅从最终楼体装配立面槽，不加载建筑参数编辑器，也不改变城市道路与楼栋轮廓。
;(()=>{
 'use strict'
 const $=id=>document.getElementById(id)
 const faces=['front','right','rear','left'],names=['正面','右侧','背面','左侧']
 const types={window:'窗墙',solid:'实墙',shop:'店面',balcony:'阳台',door:'主门',service:'后门'}
 const colors={window:'#72b5dc',solid:'#b4bfc6',shop:'#f39e62',balcony:'#60c6af',door:'#ec7084',service:'#b699de'}
 const paint={
  brick:{material:'brick',color:'#995B43',accent:'#C29260'},
  modern:{material:'metal',color:'#617785',accent:'#C09763'},
  stone:{material:'stone',color:'#C7BBAB',accent:'#876C53'},
  auto:{material:'concrete',color:'#C3C1B8',accent:'#805F45'}
 }
 const floorH=330,thick=20,rad=180/Math.PI
 const num=v=>+v.toFixed(6),short=v=>+v.toFixed(2)
 const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const diff=(a,b)=>a.map((x,i)=>x-b[i])
 function geometry(b){
  const [a,c,d,left]=b.footprintCm
  return {id:b.id,anchorId:b.id,frontage:b,positionCm:[(a[0]+d[0])/2,(a[1]+d[1])/2,b.zCm??0],
   sizeCm:[dist(a,c),dist(a,left),b.floors*floorH],yawDegrees:Math.atan2(c[1]-a[1],c[0]-a[0])*rad}
 }
 // 与 facade_modules.py 的端口和门位使用同一约定。世界端点在墙厚中轴，视口原点在整栋楼底面中心。
 function slots(b){
  const ring=b.footprintCm,{columns}=b.detail.modules,items=[]
  const [w,d]=geometry(b).sizeCm
  columns.forEach((count,i)=>{
   const a=ring[i],c=ring[(i+1)%4],length=dist(a,c),width=length/count
   const dx=(c[0]-a[0])/length,dy=(c[1]-a[1])/length
   const side=faces[i],du=[1,0,-1,0][i],dv=[0,1,0,-1][i],depth=(i%2?w:d)/2
   const door=i===0?b.doorCm:i===2?b.detail.serviceDoorCm:null
   const pct=door?((door[0]-a[0])*dx+(door[1]-a[1])*dy)/length:0
   const lockedBay=door?Math.min(count,Math.max(1,Math.floor(pct*count+1e-6)+1)):0
   const yaw=Math.atan2(dy,dx)*rad
   for(let floor=1;floor<=b.floors;floor++){
    const z=(floor-1)*floorH
    const point=t=>[num(a[0]+dx*width*t-dy*thick/2),num(a[1]+dy*width*t+dx*thick/2),num((b.zCm??0)+z)]
    for(let bay=1;bay<=count;bay++){
     const key=side+'/f'+floor+'/b'+bay,fixed=floor===1&&bay===lockedBay
     const kind=fixed?(i===0?'door':'service'):i===0&&floor===1?'shop':'window'
     const offset=door&&floor===1?pct*length-(bay-1)*width:null
     const centerCm=point(bay-.5)
     centerCm[2]=num((b.zCm??0)+z+floorH/2)
     items.push({key,id:b.id+'/'+key,side,i,bay,floor,fixed,kind,width,yaw,du,dv,depth,count,z,offset,centerCm,
      ...(fixed?{doorCm:door,doorOffsetCm:num(Math.max(0,Math.min(width,offset)))}:{}),
      normal:[+dy.toFixed(9),+(-dx).toFixed(9),0],inCm:point(bay-1),outCm:point(bay)})
    }
   }
  })
  return items
 }
 // 分解只改变显示坐标。每槽沿外墙轴推进，外皮贴边，局部负 Y 朝街道。
 function frame(s,split){
  const center=(s.bay-(s.count+1)/2)*(s.width+(split?30:0))
  const outward=s.depth+(split?128:0)
  return [s.du*center+s.dv*outward,s.dv*center-s.du*outward,s.z+(split?44*(s.floor-1):0)]
 }
 function rows(b,items,edits,split=false,simple=false){
  const out=[],[w,d,h]=geometry(b).sizeCm
  if(!split)out.push(['roof','roof','box',0,0,h-10,w-20,d-20,20,0,0])
  for(const s of items){
   const [x,y,z]=frame(s,split),u=s.du,v=s.dv,W=s.width
   const kind=edits[s.key]||s.kind
   let serial=0
   const box=(role,t,inset,base,width,depth,height)=>{
    if(width<=0||height<=0)return
    out.push([s.key+'/'+serial++,role,'box',x+t*u-inset*v,y+t*v+inset*u,
     z+base+height/2,width,depth,height,s.i*90,s.floor,role==='glass'])
   }
   const shop=kind==='shop',door=kind==='door',service=kind==='service',balcony=kind==='balcony'
   const wall=s.floor===1?'env_stone_978B7A':'wall'
   // 简化远邻，主楼保留窗框、玻璃凹口、窗台、门楣、阳台和收边。
   // 对齐 CityFrontagePcg 的墙头梁、窗洞和阳台尺度。门中心可能刚好在两格交界，
   // 邻槽也需剪去门宽。门仅由所属的固定槽装配一次，穿廊保留净空。
   const corridor=b.detail.corridor
   const doorW=Math.min(corridor?275:s.i===2?205:175,w*.14)
   const entry=s.offset==null?null:s.offset-W/2
   box(wall,0,10,266,W,20,64)
   if(s.floor===1&&s.i===0)box('trim',0,-1,289.5,W*.95,3,9)
   if(s.fixed){
    const H=corridor?255:door?232:221
    if(!corridor){
     box('frame',entry,10,H,doorW,20,266-H)
     if(door){
      box('glass',entry,10,0,doorW,4,H)
      box('frame',entry,0,0,doorW*.04,5,H)
      for(const dir of [-1,1]){
       box('frame',entry+dir*(doorW-6)/2,4,0,6,10,H)
       box('trim',entry+dir*doorW*.08,-3,86,4,6,36)
      }
     }else{
      box('frame',entry,10,0,doorW,20,H)
      for(let j=0;j<5;j++)box('rail',entry,-1,27.5+j*36,doorW*.94,2,5)
     }
    }else box('frame',entry,10,H,doorW,20,11)
    box(door?'light':'trim',entry,-2,H+3.5,doorW*1.06,6,11)
   }
   const fill=(l,r)=>{
    const span=r-l,mid=(l+r)/2
    if(span<=.005)return
    if(s.fixed||kind==='solid'||span<32){
     box(wall,mid,10,0,span,20,266)
     box('base',mid,-1,11.5,span,2,15)
     return
    }
    const aperture=span*(shop?.89:balcony?.78:.61),pier=(span-aperture)/2
    const low=shop?14:balcony?22:70,high=246
    for(const dir of [-1,1]){
     box(wall,mid+dir*(span-pier)/2,10,0,pier,20,266)
     if(!simple)box('frame',mid+dir*(aperture-5)/2,6,low,5,12,high-low)
    }
    box(wall,mid,10,0,aperture,20,low)
    box(shop?'frame':'base',mid,10,high,aperture,20,20)
    box('base',mid,4,low-4,aperture,15,8)
    const bar=Math.min(6,aperture*.045)
    for(const dir of [-1,1])box('glass',mid+dir*(aperture+bar)/4,12,low,(aperture-bar)/2,4,high-low)
    box('frame',mid,7,low,bar,6,high-low)
    if(shop){
     box('frame',mid,6,201.5,aperture,8,7)
     box('frame',mid,-12,250,span-6,28,33)
     box('light',mid,-18,246,span*.78,9,5)
    }else if(!simple)box('frame',mid,5,high-48,aperture,10,6)
    if(balcony){
     const bal=span*.91
     box('base',mid,-34,2.5,bal,72,15)
     box('frame',mid,-66,106,bal,7,8)
     for(let j=-3;j<=3;j++)box('rail',mid+j*bal*.15,-66,14,4,6,94)
     for(const dir of [-1,1])box('frame',mid+dir*(bal-5)/2,-34,106,5,66,8)
    }
   }
   if(entry==null)fill(-W/2,W/2)
   else{
    fill(-W/2,Math.min(W/2,entry-doorW/2))
    fill(Math.max(-W/2,entry+doorW/2),W/2)
   }
   box('base',0,-2,314,W,6,15)
   if(s.floor===b.floors)box('frame',0,6,319,W,35,11)
  }
  return out
 }
 window.CityStreetModules={parts:b=>rows(b,slots(b),b.detail.modules.overrides,false,true).map(row=>row.slice(1,10))}

 const view=new CityView($('ceModel'),$('ceLabels'),null,true)
 const canvas=view.canvas,ctx=$('ceLabels').getContext('2d')
 const send=(type,options={})=>parent.postMessage({type:'modules:'+type,...options},location.origin)
 let scene,items=[],selected,edits={},saved={},scope='slot',split=false,context=true,locked=false
 let targets=[],hitRegions=[],hover,down,pending='',noticeTimer
 let neighbors=[],included=[],frontage,fitOnce=false
 const undo=[],redo=[]
 const kind=s=>edits[s.key]||s.kind
 const dirty=()=>items.some(s=>edits[s.key]!==saved[s.key])
 function notice(text,error=false){
  const el=$('modFeedback')
  clearTimeout(noticeTimer)
  el.hidden=!text
  el.textContent=text||''
  el.classList.toggle('problem',error)
  if(text)noticeTimer=setTimeout(()=>el.hidden=true,error?7600:4200)
 }
 // 邻楼只承担街景衬托。当相机转到相邻楼之间，剔除穿过主楼视线的邻楼，避免隔墙点选。
 function visibleNeighbors(eye){
  const b=geometry(scene.building),[w,d]=b.sizeCm
  const angle=b.yawDegrees/rad,c=Math.cos(angle),s=Math.sin(angle)
  const origin=[eye[0]*100,eye[1]*100]
  const corners=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[0,0]]
  return neighbors.filter(n=>{
   const [x,y]=diff(n.positionCm,b.positionCm)
   const center=[x*c+y*s,y*c-x*s]
   if(Math.hypot(...center)>4600||center[1]<-d/2-50)return false
   const a=(n.yawDegrees-b.yawDegrees)/rad,u=Math.cos(a),v=Math.sin(a)
   const local=([x,y])=>[(x-center[0])*u+(y-center[1])*v,(y-center[1])*u-(x-center[0])*v]
   const from=local(origin)
   return !corners.some(p=>{
    const to=local(p)
    let lo=0,hi=1
    for(let j=0;j<2;j++){
     const extent=n.sizeCm[j]/2,delta=to[j]-from[j]
     if(Math.abs(delta)<1e-8){
      if(Math.abs(from[j])>extent)return false
      continue
     }
     const left=(-extent-from[j])/delta,right=(extent-from[j])/delta
     lo=Math.max(lo,Math.min(left,right))
     hi=Math.min(hi,Math.max(left,right))
     if(lo>=hi)return false
    }
    return true
   })
  })
 }
 function sceneRows(){
  const b=scene.building
  view.style=paint[b.detail.facade]||paint.auto
  view.context=context&&!split
  view.load({params:{floors:b.floors,floorCm:330,groundCm:330,use:'mixed',facadeFinish:'street'},
   parts:rows(b,items,edits,split)},geometry(frontage),[],null,included)
 }
 function look(i,street=false){
  view.reset('orbit')
  fitOnce=true
  if(i!=null)view.az=i*Math.PI/2
  if(street){
   view.eyeLevel=view.autoEye=true
   view.az=-.17
   view.zoom=1.12
  }else{
   if(split)view.tilt=.19
   view.zoom=split?1.12:1.25
  }
  view.request(true)
 }
 function choose(s,orient=false){
  if(!s)return
  selected=s
  hover=null
  if(orient)look(s.i)
  refresh()
 }
 function toggleSplit(value){
  if(value!==split){
   split=value
   fitOnce=!view.pan.some(Boolean)&&view.zoom<=1.25
   sceneRows()
   refresh()
  }
 }
 // 使用 CityView 当前帧投影。只接受外法线面向镜头的槽，沿视线取最近交点。
 view.overlay=(width,height,dpr,pixels,projection,project)=>{
  const {focus,eyeVec,perspective}=projection
  const eye=focus.map((n,i)=>n+eyeVec[i]/perspective)
  if(view.context&&neighbors.length){
   const list=visibleNeighbors(eye)
   if(list.length!==included.length||list.some((n,i)=>n!==included[i])){
    included=list
    frontage={...scene.building}
    sceneRows()
   }
  }
  const batch=new Set(targets)
  hitRegions=[]
  for(const s of items){
   const [x,y,z]=frame(s,split),u=s.du,v=s.dv
   const pt=(t,h)=>[(x+t*u)/100,(y+t*v)/100,(z+h)/100]
   const center=pt(0,165),normal=[v,-u,0],depth=dot(diff(eye,center),normal)
   if(depth<.002)continue
   const q=s.width/2,points=[pt(-q,0),pt(q,0),pt(q,330),pt(-q,330)].map(p=>project(...p))
   const path=new Path2D()
   for(const p of points)path.lineTo(...p)
   path.closePath()
   hitRegions.push({s,path,depth,normal,center,points})
  }
  // 只在要求复位时校正取景，留出底部图例空间。拖转、缩放、换件均不追踪镜头。
  if(fitOnce&&hitRegions.length){
   fitOnce=false
   const mx=width/2,my=height/2+5
   let scale=1
   for(const {points} of hitRegions)for(const [x,y] of points){
    const sy=y<my?my-25:height-my-49
    scale=Math.min(scale,(mx-30)/Math.abs(x-mx),sy/Math.abs(y-my))
   }
   if(scale>0&&scale<.999){view.zoom*=scale;view.request()}
  }
  ctx.save()
  ctx.lineJoin='round'
  for(const {s,path,points} of hitRegions){
   const hot=s===hover,active=s===selected,inScope=scope!=='slot'&&batch.has(s)
   if(split||hot||active||inScope){
    ctx.fillStyle=active||inScope?'#ffe300':hot?'#fff':colors[kind(s)]
    ctx.globalAlpha=active?.29:hot?.2:inScope?.15:.32
    ctx.fill(path)
    ctx.globalAlpha=1
   }
   ctx.lineWidth=hot||inScope?1.6:1
   ctx.strokeStyle=hot?'white':inScope?'#ffe300cd':split?colors[kind(s)]:'#ffffff52'
   ctx.stroke(path)
   if(split&&dist(points[0],points[1])>50&&dist(points[0],points[3])>29){
    const [x,y]=project(...frame(s,true).map((n,i)=>(n+(i===2?165:0))/100))
    ctx.fillStyle=active?'#ffe300':'#15191cd9'
    ctx.fillRect(x-24,y-9,48,18)
    ctx.fillStyle=active?'#17191a':'white'
    ctx.font='bold 11px Consolas,monospace'
    ctx.fillText('F'+s.floor+' B'+s.bay,x,y)
   }
  }
  const focusPath=hitRegions.find(r=>r.s===selected)
  if(focusPath){
   const {path,points}=focusPath
   ctx.strokeStyle='#171a1cb0'
   ctx.lineWidth=4.5
   ctx.stroke(path)
   ctx.strokeStyle='#ffe300'
   ctx.lineWidth=2.6
   ctx.stroke(path)
   for(const [x,y] of points){
    ctx.fillStyle='#171a1c'
    ctx.fillRect(x-3.5,y-3.5,7,7)
    ctx.fillStyle='#ffe300'
    ctx.fillRect(x-2.5,y-2.5,5,5)
   }
  }
  ctx.restore()
  $('modMaterial').textContent=canvas.dataset.cpu?'平面着色':canvas.dataset.pbr==='ready'?'PBR 材质':canvas.dataset.pbr==='fallback'?'基础材质':'载入材质…'
  const camera=projection
  hitRegions.camera={camera,width,height,pixels}
 }
 function hit(e){
  const {camera,width,height,pixels}=hitRegions.camera||{}
  if(!camera)return
  const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
  const {rightVec,upVec,offset,eyeVec,perspective}=camera
  const dx=(x-width/2)/pixels-offset[0],dy=(height/2-y)/pixels-offset[1]
  const ray=eyeVec.map((n,i)=>n-perspective*(rightVec[i]*dx+upVec[i]*dy))
  let distance=Infinity,found
  ctx.save();ctx.resetTransform()
  for(const {s,path,depth,normal} of hitRegions){
   if(!ctx.isPointInPath(path,x,y))continue
   const t=depth/dot(normal,ray)
   if(t>0&&t<distance){distance=t;found=s}
  }
  ctx.restore()
  return found
 }
 canvas.addEventListener('pointerdown',e=>{
  down=e.button===0&&!e.shiftKey?[e.clientX,e.clientY]:null
  hover=null
  view.request()
 })
 canvas.addEventListener('pointermove',e=>{
  if(e.buttons){
   if(down&&dist(down,[e.clientX,e.clientY])>4)down=null
   return
  }
  const next=hit(e)
  canvas.style.cursor=next?'pointer':'grab'
  if(next!==hover){hover=next;view.request()}
 })
 canvas.addEventListener('pointerleave',()=>{hover=null;view.request()})
 canvas.addEventListener('pointercancel',()=>down=null)
 canvas.addEventListener('pointerup',e=>{
  if(down&&dist(down,[e.clientX,e.clientY])<=4)choose(hit(e))
  down=null
 })

 const slotsByKey=new Map()
 const faceButtons=[...faces].map((face,i)=>{
  const section=document.createElement('section')
  section.innerHTML='<button data-face="'+face+'">'+names[i]+'<small></small></button><div class="modGrid"></div>'
  $('modFaces').append(section)
  const button=section.firstChild
  button.onclick=()=>choose(items.find(s=>s.i===i&&s.floor===selected.floor&&s.bay===Math.min(selected.bay,s.count)),true)
  return button
 })
 function setupMaps(){
  slotsByKey.clear()
  faceButtons.forEach((button,i)=>{
   const grid=button.nextSibling,n=scene.building.detail.modules.columns[i]
   button.querySelector('small').textContent=n+' × '+scene.building.floors
   grid.replaceChildren()
   grid.style.setProperty('--cols',n)
   for(const s of items.filter(s=>s.i===i).sort((a,b)=>b.floor-a.floor||a.bay-b.bay)){
    const el=document.createElement('button')
    el.dataset.slot=s.key
    el.onclick=()=>choose(s,true)
    grid.append(el)
    slotsByKey.set(s.key,el)
   }
  })
 }
 function swatch(type){
  const shop=type==='shop',balcony=type==='balcony'
  const x=shop?16:24,y=shop?21:14,w=100-2*x,h=shop?40:balcony?43:34
  const glass=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#49768b" stroke="#293b45" stroke-width="3"/>
   <path d="M${x+2} ${y+2}h${w-4}l-${w-4} ${h-4}Z" fill="#9dc2d0"/>
   <path d="M50 ${y}v${h}M${x} ${y+10}h${w}" stroke="#233844" stroke-width="2"/>`
  const body={
   window:glass+'<path d="M20 50h60" stroke="#765b44" stroke-width="4"/>',
   shop:glass+'<path d="M13 6h74v15H13Z" fill="#2b393e"/><path d="M14 17h72" stroke="#fab04a" stroke-width="4"/><path d="M33 22v39m34-39v39" stroke="#273a42" stroke-width="2"/>',
   solid:'<path d="M10 24h80M10 42h80M36 5v19m26 0v18M36 42v20" stroke="#9c9489" stroke-width="1.4"/>',
   balcony:glass+'<path d="M14 57h72v6H14Z" fill="#736962"/><path d="M16 57V38h68v19M27 38v19m12-19v19m11-19v19m11-19v19m12-19v19" stroke="#26353a" stroke-width="2.4" fill="none"/>'
  }
  return `<svg viewBox="0 0 100 68" aria-hidden="true"><path d="M10 6h80v56H10z" fill="#c6bcb0"/>
   <path d="M90 6l5-4v56l-5 4Z" fill="#908b83"/><path d="M10 6l5-4h80l-5 4Z" fill="#e1dace"/>
   <path d="M10 6h80v4H10z" fill="#a49c91"/>${body[type]}</svg>`
 }
 const brushes=['window','solid','shop','balcony']
 $('modPalette').innerHTML=brushes.map(k=>`<button data-kind="${k}">${swatch(k)}<span><i class="slotDot" style="--slot:${colors[k]}"></i>${types[k]}<b></b></span></button>`).join('')
 const pressed=(el,yes)=>el.setAttribute('aria-pressed',String(yes))
 const label=s=>names[s.i]+' · '+s.floor+' 层 · 第 '+s.bay+' 间'
 const describe=s=>({id:s.id,key:s.key,face:s.side,floor:s.floor,bay:s.bay,kind:kind(s),unit:'cm',
  centerCm:s.centerCm,
  ...(s.fixed?{doorCm:s.doorCm,doorOffsetCm:s.doorOffsetCm}:{}),
  sizeCm:[num(s.width),20,330],yawDegrees:num(s.yaw),normal:s.normal,inCm:s.inCm,outCm:s.outCm})
 const covers=s=>scope==='slot'?s===selected:scope==='face'?s.i===selected.i:scope==='floor'?s.floor===selected.floor:kind(s)===kind(selected)
 const eligible=(s,k)=>k!=='balcony'||s.floor>1
 function refresh(){
  const s=selected,k=kind(s),changed=dirty(),usage={}
  for(const item of items)usage[kind(item)]=(usage[kind(item)]||0)+1
  targets=items.filter(item=>covers(item)&&!item.fixed&&!locked)
  const group=new Set(targets)
  for(const item of items){
   const el=slotsByKey.get(item.key)
   const hint=label(item)+' · '+types[kind(item)]+(item.fixed?'（固定）':'')
   el.title=hint
   el.setAttribute('aria-label',hint)
   el.style.setProperty('--slot',colors[kind(item)])
   el.classList.toggle('edited',!!edits[item.key])
   el.classList.toggle('batch',scope!=='slot'&&group.has(item))
   pressed(el,s===item)
  }
  faceButtons.forEach((btn,i)=>pressed(btn,i===s.i))
  pressed($('modReal'),!split);pressed($('modSplit'),split)
  pressed($('modContext'),context&&!split)
  pressed($('modNight'),view.night)
  $('modContext').disabled=split
  $('modLabel').textContent=label(s)
  $('modId').textContent=s.id
  $('modSize').textContent=short(s.width)+' × 330 × 20'
  $('modYaw').textContent=short(s.yaw)+'° / '+short((s.yaw+270)%360)+'°'
  $('modCoords').textContent='入端  '+s.inCm.map(short).join(', ')+'\n出端  '+s.outCm.map(short).join(', ')+'\n外法线  '+s.normal.map(short).join(', ')
  if(s.fixed)$('modCoords').textContent+='\n门位  '+s.doorCm.map(short).join(', ')+'\n沿边偏移  '+short(s.doorOffsetCm)+' cm'
  $('modKind').innerHTML=`<i class="slotDot" style="--slot:${colors[k]}"></i>${types[k]}${s.fixed?' · 固定':''}`
  $('modAffected').textContent=targets.length+' 槽可替换'
  $('modState').textContent=locked?'楼栋已锁定':changed?'有未应用修改':'已同步'
  $('modState').classList.toggle('dirty',changed)
  $('modHint').textContent=locked?'楼栋已锁定，请返回街区解锁。':!targets.length?'主门与后门的位置固定，不能替换。':
   targets.some(t=>t.floor===1)?'保留主门与后门，阳台仅适用于二层及以上。':'点击类型即可替换，保留主门与后门。'
  for(const el of document.querySelectorAll('[data-scope]'))pressed(el,el.dataset.scope===scope)
  for(const el of document.querySelectorAll('[data-kind]')){
   const type=el.dataset.kind,count=targets.filter(t=>eligible(t,type)&&type!==kind(t)).length
   pressed(el,k===type)
   el.querySelector('b').textContent=usage[type]||0
   el.disabled=!targets.some(t=>eligible(t,type))
   el.title=el.disabled?'当前范围不适用':count?'替换 '+count+' 个槽位为'+types[type]:'选区中已使用'+types[type]
  }
  $('modUndo').disabled=!undo.length
  $('modRedo').disabled=!redo.length
  $('modReset').disabled=!targets.some(t=>edits[t.key])
  $('modResetAll').disabled=locked||!Object.keys(edits).length
  $('modCount').textContent=scene.name+'　'+items.length+' 槽 · 已换型 '+Object.keys(edits).length
  $('modKey').innerHTML=Object.keys(types).filter(t=>usage[t]).map(t=>`<span><i style="--slot:${colors[t]}"></i>${types[t]} ${usage[t]}</span>`).join('')
  $('modTotal').textContent=scene.buildings.length+' 栋 · '+scene.total+' 槽'
  for(const id of ['modSave','modPreview','modFocus','modBuilding','modJson','modCsv','modSpecs'])$(id).disabled=!!pending||id==='modSave'&&locked
  view.request()
 }
 function change(next){
  if(locked||!items.some(s=>edits[s.key]!==next[s.key]))return
  undo.push(edits)
  if(undo.length>100)undo.shift()
  redo.length=0
  edits=next
  sceneRows();refresh()
 }
 function restore(from,to){
  if(!from.length)return
  to.push(edits);edits=from.pop()
  sceneRows();refresh()
 }
 function replace(type){
  const next={...edits}
  let changed=0
  for(const s of targets){
   if(!eligible(s,type))continue
   if(!type||type===s.kind)delete next[s.key]
   else next[s.key]=type
   if(edits[s.key]!==next[s.key])changed++
  }
  change(next)
  if(changed)notice((type?'已替换 ':'已恢复 ')+changed+' 个槽位'+(type?' · '+types[type]:''))
 }
 async function copy(text){
  try{await navigator.clipboard.writeText(text);notice('已复制到剪贴板')}
  catch{prompt('请复制所选内容',text)}
 }
 function leave(){
  if(pending){notice('正在处理，请稍后再试。');return false}
  return !dirty()||confirm('本栋有未应用的模块修改，确定要放弃吗？')
 }
 function submit(task){
  if(!scene||pending||task==='save'&&locked)return
  pending=task
  savedRequest=edits
  refresh()
  const exporting=['csv','json','specs'].includes(task)
  notice(exporting?'正在导出全区详单…':task==='save'?'正在应用到街区…':'正在发送到 UE…')
  if(exporting)send('export',{format:task,overrides:edits})
  else send('save',{preview:task!=='save',focus:task==='focus',overrides:edits})
 }
 let savedRequest
 function open(message){
  scene=message
  const b=scene.building
  scene.neighbors??=[]
  neighbors=scene.neighbors.map(geometry)
  included=neighbors
  frontage=b
  scene.buildings??=[{id:b.id,name:scene.name}]
  locked=!!scene.buildings.find(t=>t.id===b.id)?.locked
  $('modBuilding').replaceChildren(...scene.buildings.map(t=>new Option(t.name+' · '+t.count+' 槽'+(t.locked?' · 锁定':''),t.id)))
  $('modBuilding').value=b.id
  items=slots(b)
  selected=items.find(t=>t.i===0&&t.floor===Math.min(2,b.floors)&&t.bay===Math.ceil(t.count/2)&&!t.fixed)||items.find(t=>t.i===0&&!t.fixed)||items[0]
  saved=edits=b.detail.modules.overrides||{}
  undo.length=redo.length=0
  scope='slot'
  pending=''
  hover=null
  notice('')
  setupMaps()
  sceneRows()
  look()
  refresh()
 }
 $('modId').onclick=()=>copy(selected.id)
 $('modCopy').onclick=()=>copy(JSON.stringify(describe(selected),null,2))
 $('modReal').onclick=()=>toggleSplit(false)
 $('modSplit').onclick=()=>toggleSplit(true)
 $('modFit').onclick=()=>look()
 $('modStreet').onclick=()=>{context=true;toggleSplit(false);view.context=true;look(null,true);refresh()}
 $('modContext').onclick=()=>{view.context=context=!context;view.request(true);refresh()}
 $('modNight').onclick=()=>{view.night=!view.night;refresh()}
 $('modUndo').onclick=()=>restore(undo,redo)
 $('modRedo').onclick=()=>restore(redo,undo)
 $('modReset').onclick=()=>replace(null)
 $('modResetAll').onclick=()=>change({})
 $('modBuilding').onchange=e=>{
  const id=e.target.value
  e.target.value=scene.building.id
  if(leave())send('select',{id})
 }
 $('modClose').onclick=()=>{if(leave())send('close')}
 $('modPreview').onclick=()=>submit('preview')
 $('modFocus').onclick=()=>submit('focus')
 $('modSave').onclick=()=>submit('save')
 $('modJson').onclick=()=>submit('json')
 $('modCsv').onclick=()=>submit('csv')
 $('modSpecs').onclick=()=>submit('specs')
 for(const btn of document.querySelectorAll('[data-scope]'))btn.onclick=()=>{scope=btn.dataset.scope;refresh()}
 for(const btn of document.querySelectorAll('[data-kind]'))btn.onclick=()=>replace(btn.dataset.kind)
 window.addEventListener('keydown',e=>{
  if(!scene||e.altKey)return
  const key=e.key.toLowerCase()
  const id=e.ctrlKey||e.metaKey?({z:e.shiftKey?'modRedo':'modUndo',y:'modRedo',s:'modSave'})[key]:
   ({escape:'modClose',f:'modFit',n:'modNight',x:split?'modReal':'modSplit'})[key]
  if(id){e.preventDefault();$(id).click()}
 })
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||!e.data)return
  const {type,message,preview}=e.data
  if(type==='modules:open'){
   try{open(e.data)}
   catch(err){notice('无法打开本栋立面。'+err.message,true);console.error(err)}
  }else if(scene&&['modules:status','modules:done','modules:error'].includes(type)){
   if(type==='modules:done'&&!preview&&pending==='save')saved=savedRequest
   if(type!=='modules:status'||['csv','json','specs'].includes(pending))pending=''
   refresh();notice(message,type==='modules:error')
  }
 })
 if(parent===window)notice('请从城市编辑器选择楼栋，打开立面模块。')
 else send('ready')
})()
