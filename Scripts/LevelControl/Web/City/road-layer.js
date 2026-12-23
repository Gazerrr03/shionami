import {sampleRoad} from './road-tools.js'
import {blockLayer} from './block-layer.js'

const n=v=>Math.round(v*100)/100
const fmt=([x,y])=>n(x)+','+n(-y)
const path=pts=>pts?.length?'M'+pts.map(fmt).join('L'):''
const circle=([x,y],r,c,s='none',w=0)=>`<circle cx="${x}" cy="${-y}" r="${r}" fill="${c}" stroke="${s}" stroke-width="${w}"/>`
const label=([x,y],s,px,fill='#405259',font=12)=>`<text x="${x}" y="${-y}" text-anchor="middle" fill="${fill}" stroke="#fff" stroke-width="${px*3}" paint-order="stroke" font-size="${font*px}" font-weight="600">${s}</text>`
function polygon(c){
 const [x,y]=c.positionCm,[sx,sy]=c.sizeCm, angle=c.yawDegrees*Math.PI/180
 const a=Math.cos(angle),b=Math.sin(angle)
 const shapes=c.planFootprintsCm||[[[-sx/2,-sy/2],[sx/2,-sy/2],[sx/2,sy/2],[-sx/2,sy/2]]]
 return shapes.map(pts=>path(pts.map(([u,v])=>[x+u*a-v*b,y+u*b+v*a]))+'Z').join('')
}
function partColor(c){
 if(c.role==='marking')return c.streetPart==='center'||c.materialPath?.includes('Yellow')?'#f8d35e':'#fafaf4'
 return {road:'#858e91',walk:'#e1dfd6',bike:'#c98d7b',curb:'#a6a69b',fixture:'#353e40'}[c.role]||'#b6bcb0'
}
const rank={walk:1,road:2,bike:3,curb:4,marking:5,fixture:6}
const roadCache=new WeakMap()
// 采用求解器的局部构件轮廓和转角。按图层合并路径，减少弯道和标线的 DOM 数量。
function paved(g){
 if(!g)return ''
 if(roadCache.has(g))return roadCache.get(g)
 const paths=new Map(),fixtures=[]
 const sorted=[...g.components].sort((a,b)=>(rank[a.role]||0)-(rank[b.role]||0))
 for(const c of sorted){
  if(c.role==='fixture'){
   fixtures.push(circle(c.positionCm,c.streetPart==='signal'?39:27,'#314749','#fdfdfa',8))
   continue
  }
  const color=partColor(c),key=c.role+color
  if(!paths.has(key))paths.set(key,{color,role:c.role,d:[]})
  paths.get(key).d.push(polygon(c))
 }
 let out=''
 for(const {color,role,d} of paths.values())out+=`<path data-surface="${role}" d="${d.join('')}" fill="${color}" stroke="${color}" stroke-width="${role==='marking'?1:3}" stroke-linejoin="round"/>`
 out='<g data-scene-layer="roads">'+out+'</g><g data-furniture data-scene-layer="fixtures">'+fixtures.join('')+'</g>'
 roadCache.set(g,out)
 return out
}
function land(g,px,showLots){
 let s=''
 for(const b of g?.blocks||[]){
  const ring=b.polygonCm||b.boundaryCm
  if(ring?.length)s+=`<path data-scene-layer="ground" d="${path(ring)}Z" fill="#d5e4cf" stroke="#84a081" stroke-width="${1.2*px}"/>`
 }
 if(showLots)for(const lot of g?.lots||[]){
  const pts=lot.polygonCm
  if(!pts?.length)continue
  s+=`<path data-scene-layer="parcels" d="${path(pts)}Z" fill="#f3efe185" stroke="#9aa699" stroke-width="${.9*px}" stroke-dasharray="${px*4} ${px*3}"/>`
 }
 return s
}
function diagram(roads,idx,px,showHandles){
 let out=''
 for(const [i,r] of roads.entries()){
  const points=sampleRoad(r)
  if(points.length<2)continue
  const selected=i===idx
  const col=r.locked?'#ae4d20':selected?'#ffe300':'#f5f5ed'
  const d=path(points)
  out+=`<path d="${d}" fill="none" data-road-index="${i}" stroke="transparent" stroke-width="${Math.max(20*px,(r.widthCm||800)+2*(r.bikeCm||0))}" pointer-events="stroke"/>`
  if(selected)out+=`<path d="${d}" fill="none" stroke="#242629" stroke-width="${5*px}" pointer-events="none"/>`
  out+=`<path d="${d}" fill="none" stroke="${col}" stroke-width="${px*(selected?2.6:1.5)}" ${selected?'':`stroke-dasharray="${7*px} ${6*px}"`} pointer-events="none"/>`
  if(showHandles&&!selected)for(const p of [r.a,r.b])out+=circle(p,3.6*px,'#fff','#323d40',1.4*px)
 }
 const r=roads[idx]
 if(r&&showHandles){
  if(r.c1&&r.c2){
   out+=`<path d="${path([r.a,r.c1])}${path([r.b,r.c2])}" stroke="#135b87" stroke-width="${px*1.6}" stroke-dasharray="${px*5} ${px*3}" fill="none"/>`
   for(const t of [r.c1,r.c2])out+=circle(t,6*px,'#fff','#145783',2*px)
  }
  for(const [which,p] of [['A',r.a],['B',r.b]]){
   out+=circle(p,8*px,'#ffe300','#17191b',2.3*px)+circle(p,2.5*px,'#17191b')
   out+=label([p[0],p[1]+14*px],which,px,'#1b1b1a')
  }
 }
 return out
}
function sketch(roads){
 let outer='',inner=''
 for(const r of roads){
  const d=path(sampleRoad(r))
  const road=(r.widthCm||800)+2*(r.bikeCm||0)
  outer+=`<path d="${d}" stroke="#c5baa2" stroke-width="${road+2*(r.walkCm??350)}"/>`
  inner+=`<path d="${d}" stroke="#787f83" stroke-width="${road}"/>`
 }
 return '<g data-scene-layer="roads" fill="none" opacity=".86">'+outer+inner+'</g>'
}
export function roadLayer(model,px=12){
 const {data,selection,overlay,issues,editing,showLots=true,showLines=true,showFixtures=true,compare}=model
 const g=data?.geometry
 const roads=overlay?.roads||data?.rules?.roads||[]
 const draft=!!overlay?.roads||!g
 const idx=overlay?.index??selection
 const blocks=blockLayer(model,px)
 let s=blocks?.ground??land(g,px,showLots&&!model.planning)
 s+=draft?sketch(roads):paved(g)
 if(blocks)s+=blocks.above
 if(editing&&!compare){
  if(!model.planning){
  if(showLines||model.action)s+=diagram(roads,model.action?-1:idx,px,!model.action)
  s+=construction(model,roads,px)
  for(const node of g?.junctions||[])if(node.point&&showLines)s+=circle(node.point,4.5*px,'white','#1f3b49',1.6*px)
  for(const cross of data?.crossings||[])if(cross.pointCm)s+=circle(cross.pointCm,8*px,'#fff','#166594',2.5*px)+label([cross.pointCm[0],cross.pointCm[1]+14*px],'跨越',px,'#165d95')
  if(overlay?.points?.length)s+=`<path d="${path(overlay.points)}" fill="none" stroke="#1c6481" stroke-width="${px*3}"/>`
  if(overlay?.anchor)s+=circle(overlay.anchor,5*px,'#161718','#ffe300',3*px)
  if(overlay?.target)s+=circle(overlay.target,10*px,'none','#007fa6',2.5*px)
  }
  for(const q of issues||[])if(q.locationCm){
   const p=q.locationCm
   s+=circle(p,13*px,'#d14818','#fff',2*px)+label([p[0],p[1]-5*px],'!',px,'#a83004',16)
  }
 }
 return `<g class="roadLayer${showFixtures?'':' hideFurniture'}" transform="translate(68 450) scale(.08)">${s}</g>`
}

// 交互时只绘制临时轮廓及就地量测信息。提交资格始终来自服务端的完整校验。
function construction(model,roads,px){
 const {overlay,action,hoverRoad,profile,baseRules}=model
 let out=''
 const badge=(p,text,failed=false)=>{
  const w=px*(text.length*7.9+20)
  return `<g pointer-events="none"><rect x="${p[0]-w/2}" y="${-p[1]-49*px}" width="${w}" height="${25*px}" fill="${failed?'#aa3714':'#18191a'}" stroke="${failed?'white':'#ffe300'}" stroke-width="${px}"/><text x="${p[0]}" y="${-p[1]-32*px}" font-size="${12*px}" text-anchor="middle" font-weight="600" fill="white">${text}</text></g>`
 }
 if(action&&roads[hoverRoad]){
  const r=roads[hoverRoad],pts=sampleRoad(r)
  const remove=r.locked||action==='remove'
  const width=remove?(r.widthCm??800)+2*((r.bikeCm||0)+(r.walkCm??350)):profile[0]+2*(profile[1]+profile[2])
  const mid=pts.length>2?pts[Math.floor(pts.length/2)]:[(r.a[0]+r.b[0])/2,(r.a[1]+r.b[1])/2]
  return `<path d="${path(pts)}" pointer-events="none" fill="none" stroke="${remove?'#ce4522':'#1b9b83'}" opacity=".72" stroke-width="${width}"/>`+
   badge(mid,r.locked?'已锁定':remove?'拆除街段':`升级至 ${width/100} m`,remove)
 }
 const road=overlay?.roads?.[overlay.index]
 if(!road||!overlay.tip)return ''
 const pts=sampleRoad(road),end=road.b
 const angle=(Math.atan2(end[1]-road.a[1],end[0]-road.a[0])*180/Math.PI+360)%360
 const distance=pts.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0)
 const under=distance<400
 const width=(road.widthCm??800)+2*((road.bikeCm??0)+(road.walkCm??350))
 if(overlay.guide){
  const {a,b}=overlay.guide
  out+=`<path d="${path([a,b])}" stroke="#136093" stroke-dasharray="${px*6} ${px*4}" stroke-width="${px*1.8}"/>`
 }
 if(overlay.out)out+=`<path d="${path([end,overlay.out])}" stroke="#135b87" stroke-width="${2*px}"/>`+circle(overlay.out,6*px,'white','#135b87',2*px)
 const extra=overlay.guide?.label|| (overlay.target?'已吸附':'')
 const title=under?'至少 4 m':`${(distance/100).toFixed(1)} m　${Math.round(angle)%360}°　宽 ${n(width/100)} m${extra?'　'+extra:''}`
 if(under||overlay.roads.length>baseRules.roads.length){
  out+=`<path d="${path(pts)}" stroke="${under?'#cf4826':'#178780'}" stroke-width="${width}" opacity=".36" fill="none" pointer-events="none"/>`
 }
 return out+badge(end,title,under)
}
