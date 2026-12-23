// 独立道路手势，沿用 street_canvas.js 的厘米坐标、三次曲线和连接规则。
// 预览只通过 paint 暴露，手势结束才向上层提交一次规则。
import {fit} from './street-stroke.js'
import {suggest} from './road-guides.js'

const keys = ['a','b','c1','c2']
const defaults = {widthCm:800,bikeCm:150,walkCm:300,depthCm:1200,frontCm:1200}
const length = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const shift = (p,x,y)=>[p[0]+x,p[1]+y,p[2]]
const lerp = (a,b,t)=>shift(a,t*(b[0]-a[0]),t*(b[1]-a[1]))
const near = (a,b)=>a[2]===b[2] && length(a,b)<.05
const handle = k=>k==='a'?'c1':k==='b'?'c2':null

// 贝塞尔曲线在控制点凸包内。先按包围盒排除远处路段，减少鼠标移动时的投影次数。
function nearby(r,p,d){
  for(const k of [0,1]){
    const a=r.a[k],b=r.b[k],c=r.c1?.[k]??a,f=r.c2?.[k]??b
    if(p[k]<Math.min(a,b,c,f)-d||p[k]>Math.max(a,b,c,f)+d)return false
  }
  return true
}

function curveAt({a,b,c1,c2},t){
  if(!c1||!c2)return lerp(a,b,t)
  const u=1-t
  return [0,1].map(i=>u*u*u*a[i]+3*u*u*t*c1[i]+3*u*t*t*c2[i]+t*t*t*b[i]).concat(a[2])
}

export function sampleRoad(seg,n=28){
  if(!seg.c1||!seg.c2)return [seg.a,seg.b]
  return Array.from({length:n+1},(_,i)=>curveAt(seg,i/n))
}

// 先在折线上找最近区间，再回到原始曲线求参数，连接点不依赖视口缩放和绘制精度。
function projection(seg,p){
  const points=sampleRoad(seg,32)
  let best=Infinity,t=0
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i], x=b[0]-a[0], y=b[1]-a[1]
    const f=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
    const d=length(lerp(a,b,f),p)
    if(d<best){best=d;t=(i-1+f)/(points.length-1)}
  }
  if(seg.c1&&seg.c2){
    let lo=Math.max(0,t-.04),hi=Math.min(1,t+.04)
    for(let i=0;i<40;i++){
      const a=(2*lo+hi)/3,b=(lo+2*hi)/3
      if(length(curveAt(seg,a),p)<length(curveAt(seg,b),p))hi=b
      else lo=a
    }
    t=(lo+hi)/2
    if(length(seg.a,p)<length(curveAt(seg,t),p))t=0
    if(length(seg.b,p)<length(curveAt(seg,t),p))t=1
  }
  const q=curveAt(seg,t)
  return {p:q,t,d:length(q,p)}
}

// 直接相连的端点跟随移动。支路按原曲线参数跟随母路变形，平滑接缝保留对侧柄长。
export function replaceRoad(rules,index,next,free=false){
  const old=rules.roads[index]
  if(!old||old.locked)return rules
  // 拖回原位时直接丢弃手势，避免投影误差在未移动的支路上制造历史条目。
  if(keys.every(k=>old[k]===next[k]||old[k]?.every((v,i)=>v===next[k]?.[i])))free=true
  const roads=rules.roads.map((other,j)=>{
    if(j===index)return next
    if(free||other.locked||other.a[2]!==old.a[2])return other
    const copy={...other}
    for(const k of ['a','b']){
      const e=other[k],mate=near(e,old.a)?'a':near(e,old.b)?'b':null
      if(!mate&&!nearby(old,e,.25))continue
      const at=mate?null:projection(old,e)
      if(at&&at.d>.25)continue
      const moved=mate?next[mate]:curveAt(next,at.t)
      copy[k]=[...moved]
      const h=handle(k),v=other[h]
      if(!v)continue
      const a=mate&&old[handle(mate)],b=mate&&next[handle(mate)]
      const smooth=a&&b&&Math.abs((a[0]-e[0])*(v[1]-e[1])-(a[1]-e[1])*(v[0]-e[0]))<.001*length(a,e)*length(v,e)
      copy[h]=smooth?lerp(moved,b,-length(v,e)/Math.max(1,length(b,moved))):shift(v,moved[0]-e[0],moved[1]-e[1])
    }
    return copy
  })
  return {...rules,roads}
}

// 坐标输入与手柄拖动使用相同的联动逻辑，XY 编辑保留原图层高度。
export function moveRoadPoint(rules,index,key,p,free=false){
  const old=rules.roads[index]
  if(!old||!keys.includes(key)||!old[key]||old.locked)return rules
  const prev=old[key],next={...old,[key]:[p[0],p[1],prev[2]]},h=handle(key)
  if(h&&old[h])next[h]=shift(old[h],p[0]-prev[0],p[1]-prev[1])
  return replaceRoad(rules,index,next,free)
}

// 按导数零点划分单调区间，枚举曲线与正交轴的交点，包括相切和多次穿轴。
function crossings(seg,k,h,take){
  const a=seg.a[k]-h,b=seg.b[k]-h
  if(!seg.c1||!seg.c2){
    if(a*b<0)take(lerp(seg.a,seg.b,a/(a-b)))
    return
  }
  const u=seg.c1[k]-h,v=seg.c2[k]-h
  if(Math.min(a,b,u,v)>0||Math.max(a,b,u,v)<0)return
  const A=b-3*v+3*u-a,B=2*(v-2*u+a),C=u-a,D=B*B-4*A*C
  const cuts=[0,1],add=t=>{if(t>0&&t<1)cuts.push(t)}
  if(Math.abs(A)<1e-9){if(Math.abs(B)>1e-9)add(-C/B)}
  else if(D>=0){add((-B-Math.sqrt(D))/(2*A));add((-B+Math.sqrt(D))/(2*A))}
  cuts.sort((x,y)=>x-y)
  for(let i=1;i<cuts.length;i++){
    let lo=cuts[i-1],hi=cuts[i]
    const f=curveAt(seg,lo)[k]-h,q=curveAt(seg,hi),g=q[k]-h
    if(Math.abs(g)<1e-7)take(q)
    if(f*g>=0)continue
    for(let n=0;n<38;n++){
      const mid=(lo+hi)/2
      if(f*(curveAt(seg,mid)[k]-h)>0)lo=mid
      else hi=mid
    }
    take(curveAt(seg,(lo+hi)/2))
  }
}

function nearest({rules,px},p,skip=-1){
  let best
  for(const [i,r] of rules.roads.entries()){
    if(i===skip||r.a[2]!==p[2]||!nearby(r,p,12*px))continue
    const candidate=projection(r,p)
    if(candidate.d<12*px&&(!best||candidate.d<best.d))best={...candidate,i}
  }
  return best
}

function hitTest(s,p,e){
  const {rules:{roads},index,px}=s
  const selected=roads[index]
  if(selected)for(const k of ['c1','c2','a','b']){
    if(selected[k]&&length(selected[k],p)<=10*px)return {i:index,k}
  }
  for(const [i,r] of roads.entries())for(const k of ['a','b']){
    if(length(r[k],p)<=10*px)return {i,k}
  }
  const center=nearest(s,p)
  if(center)return center
  const i=Number(e.target?.closest?.('[data-road-index]')?.dataset.roadIndex)
  if(roads[i])return {i}
}

function grid(s,v){
  if(s.free)return v
  const step=s.gridCm>0?s.gridCm:10
  return Math.round(v/step)*step||0
}

function snapPoint(s,p,skip=-1){
  if(!s.free){
    let target,dist=12*s.px
    for(const [i,r] of s.rules.roads.entries()){
      if(i===skip||r.a[2]!==p[2])continue
      for(const q of [r.a,r.b]){
        const d=length(q,p)
        if(d<dist){dist=d;target=q}
      }
    }
    target=target||nearest(s,p,skip)?.p
    if(target)return {p:[...target],target}
  }
  return {p:[grid(s,p[0]),grid(s,p[1]),p[2]]}
}

function drawPoint(s,start,p){
  if(!s.ortho)return suggest(s,start,p,snapPoint(s,p))
  const axis=Math.abs(p[0]-start[0])>=Math.abs(p[1]-start[1])?0:1
  const fixed=1-axis,end=[...start]
  end[axis]=grid(s,p[axis])
  if(s.free)return {p:end}
  let dist=12*s.px,target
  const take=q=>{
    const d=Math.abs(q[axis]-p[axis])
    if(d>=dist)return
    dist=d;end[axis]=q[axis];target=end
  }
  for(const r of s.rules.roads){
    if(r.a[2]!==start[2])continue
    for(const q of [r.a,r.b])if(Math.abs(q[fixed]-start[fixed])<1e-7)take(q)
    crossings(r,fixed,start[fixed],take)
  }
  return {p:end,target}
}

function profile(s){
  const selected=s.rules.roads[s.index],result={}
  for(const k of [...Object.keys(defaults),'radiusCm']){
    const value=selected?.[k]??s.template?.[k]??defaults[k]
    if(value!=null)result[k]=value
  }
  return result
}

function addSegments(s,pieces){
  const used=new Set(s.rules.roads.map(r=>r.id)),style=profile(s)
  let n=1
  return pieces.map(piece=>{
    while(used.has('road_'+n))n++
    return {...style,...piece,id:'road_'+n++}
  })
}

function segment(s,a,b,tangent,out){
  const r={a,b}
  if(s.ortho||(!tangent&&!out&&s.mode!=='curve'))return r
  const d=length(a,b),start=lerp(a,b,1/3),end=lerp(a,b,2/3)
  if(!tangent&&!out){
    r.c1=shift(start,-(b[1]-a[1])*.2,(b[0]-a[0])*.2)
    r.c2=shift(end,-(b[1]-a[1])*.2,(b[0]-a[0])*.2)
  }else{
    r.c1=tangent?lerp(a,tangent,Math.min(1,.75*d/Math.max(1,length(a,tangent)))):start
    r.c2=out?lerp(b,out,-1):end
  }
  return r
}

function validation(roads){
  if(roads.length>48)return '路网最多包含 48 个街段。'
  for(const r of roads){
    if(keys.some(k=>r[k]?.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)))return '道路坐标须在原点正负 10 公里以内。'
    const d=length(r.a,r.b)
    if(d<400||d>100000)return '街段两端距离须在 4 至 1000 米之间。'
  }
}

function meter(s,segments){
  let total=0
  for(const r of segments){
    const samples=sampleRoad(r)
    for(let i=1;i<samples.length;i++)total+=length(samples[i-1],samples[i])
  }
  const first=segments[0]
  const axis=first&&s.ortho&&s.mode!=='move'?(first.a[1]===first.b[1]?'正交 X · ':'正交 Y · '):''
  return axis+(total/100).toFixed(1)+' m'
}

// 坐标由宿主从 SVG 转成世界厘米，px 是每屏幕像素对应的厘米数。
// 宿主管理指针捕获、平移与历史，所有回调都同步执行。
export function createRoadTools({get,onChange,onSelect,paint,toast,onMode=()=>{}}){
  let gesture=null,anchor=null,hover=null,hoverTarget=null
  const idle=()=>paint(anchor?{anchor:anchor.p,tip:'点击下一点，或按住拖动切线'}:null)
  function state(e){
    const s=get(),selected=s.rules.roads[s.index]
    return {...s,px:s.px>0?s.px:1,z:anchor?.p[2]??selected?.a[2]??0,
      ortho:s.ortho||e.shiftKey,free:s.snap===false||e.ctrlKey||e.metaKey}
  }
  function clear(){
    gesture=anchor=hover=hoverTarget=null
  }
  function cancel(){
    const active=!!(gesture||anchor)
    if(!gesture)anchor=null
    gesture=hover=null
    idle()
    return active
  }
  function finish(){
    clear()
    if(get().mode==='branch')onMode('draw')
    idle()
  }
  function changeMode(mode){
    gesture=hover=null
    if(mode!=='draw'&&mode!=='curve')anchor=null
    if(anchor&&mode==='draw')anchor={p:anchor.p}
    onMode(mode)
    idle()
  }
  function extend(k='b'){
    const {rules,index}=get(),road=rules.roads[index]
    if(!road||!handle(k))return false
    clear()
    const p=road[k],control=road[handle(k)]
    onMode(control?'curve':'draw')
    anchor={p:[...p],tangent:control?lerp(p,control,-1):null}
    idle()
    return true
  }

  function show(s,pieces,extra){
    const roads=s.rules.roads.concat(addSegments(s,pieces))
    paint({roads,index:roads.length-1,tip:meter(s,pieces),...extra})
    return {...s.rules,roads}
  }
  function preview(s,p){
    if(s.mode==='move')return false
    if(anchor){
      const end=drawPoint(s,anchor.p,p)
      if(length(anchor.p,end.p)<1)idle()
      else show(s,[segment(s,anchor.p,end.p,anchor.tangent)],{anchor:anchor.p,target:end.target,guide:end.guide})
    }else{
      const {target}=snapPoint(s.mode==='branch'?{...s,free:false}:s,p)
      if(target||hoverTarget)paint(target?{target}:null)
      hoverTarget=target
    }
    return true
  }

  // 手绘保留未经吸附的中间笔迹。按下、释放正交键都会立即按原样本重算。
  function stroke(s,g,p,final){
    const end=drawPoint(s,g.start,p),points=[...g.points,end.p]
    const style=profile(s),widthCm=style.widthCm+2*(style.walkCm+style.bikeCm)
    let pieces=s.ortho?(length(g.start,end.p)>=400?[{a:g.start,b:end.p}]:[]):
      fit(points,{widthCm,limit:48-s.rules.roads.length,preview:!final})
    if(!final&&length(g.points.at(-1),p)>=2*s.px)g.points.push(p)
    if(!pieces.length){
      if(final)throw Error('请按住并画出至少 4 米的街段。')
      pieces=[{a:g.start,b:end.p}]
    }
    return show(s,pieces,{anchor:g.start,target:end.target,points:s.ortho?[g.start,end.p]:points})
  }

  // 从原路网重新计算每一帧，避免浮点累积或把一次拖动拆成多次撤销。
  function edit(s,g,p,e){
    const before=g.rules,r=before.roads[g.i]
    if(!g.moved||r.locked)return null
    let result,target
    if(g.k){
      const end=handle(g.k)?snapPoint({...s,free:s.free||e.shiftKey},p,g.i):{p}
      target=end.target
      result=moveRoadPoint(before,g.i,g.k,end.p,e.shiftKey)
    }else{
      const dx=grid(s,p[0]-g.p[0]),dy=grid(s,p[1]-g.p[1]),next={...r}
      for(const k of keys)if(r[k])next[k]=shift(r[k],dx,dy)
      result=replaceRoad(before,g.i,next,e.shiftKey)
    }
    paint({roads:result.roads,index:g.i,target,tip:meter(s,[result.roads[g.i]])})
    return result
  }

  function update(e,p,final=false){
    const g=gesture,s={...state(e),rules:g.rules,mode:g.mode}
    g.last=p=[p[0],p[1],g.p[2]]
    if(length(g.p,p)>=3*s.px)g.moved=true
    if(g.mode==='move')return edit(s,g,p,e)
    if(g.mode==='stroke')return stroke(s,g,p,final)
    if(!anchor&&!g.moved){
      paint({anchor:g.start,target:g.target})
      return null
    }
    const a=anchor?.p||g.start
    let end,out
    if(anchor&&g.moved&&!s.ortho){
      // 连续落点时，按下处固定终点，拖出反向控制柄，长度不超过弦长的七成。
      end={p:g.start,target:g.target}
      const reach=.7*length(a,g.start),d=length(g.start,p)
      if(d>0)out=lerp(g.start,p,Math.min(1,reach/d))
    }else end=drawPoint(s,a,g.moved?p:g.p)
    const candidate=segment(s,a,end.p,anchor?.tangent,out)
    return show(s,[candidate],{anchor:a,target:end.target,out,guide:end.guide})
  }

  function down(e,p){
    if(gesture||e.isPrimary===false)return false
    if(e.button===2){finish();return true}
    if(e.button!=null&&e.button!==0)return false
    const s=state(e)
    p=[p[0],p[1],s.z]
    hover=hoverTarget=null
    const g={id:e.pointerId,p,last:p,mode:s.mode,rules:s.rules,moved:false}
    if(s.mode==='move'){
      const hit=hitTest(s,p,e)
      if(!hit)return false
      g.i=hit.i;g.k=hit.k
      // 选中另一标高的道路后，当前拖动的吸附候选也必须切换到目标层。
      g.p[2]=s.rules.roads[g.i].a[2]
      onSelect(hit.i)
      if(s.rules.roads[g.i].locked){toast('街段已锁定，请先解锁。');return true}
      gesture=g
      return true
    }
    if(s.rules.roads.length>=48){toast('路网最多包含 48 个街段。');return true}
    const branch=s.mode==='branch'&&!anchor
    const start=snapPoint(branch?{...s,free:false}:s,p)
    if(branch&&!start.target){toast('请先在已有道路中线上落点。');return true}
    g.start=start.p;g.target=start.target
    if(s.mode==='stroke')g.points=[g.start]
    gesture=g
    update(e,p)
    return true
  }
  function move(e,p){
    if(e.isPrimary===false)return false
    if(!gesture){
      const s=state(e)
      hover=[p[0],p[1],s.z]
      return preview(s,hover)
    }
    if(e.pointerId!==gesture.id)return false
    update(e,p)
    return true
  }
  function up(e,p){
    const g=gesture
    if(!g||e.pointerId!==g.id)return false
    try{
      const next=update(e,p,true)
      gesture=null
      if(!next){
        if(g.mode!=='move')anchor={p:g.start}
      }else if(g.mode!=='move'||JSON.stringify(next.roads)!==JSON.stringify(g.rules.roads)){
        const current=get().rules
        if(current!==g.rules&&JSON.stringify(current)!==JSON.stringify(g.rules)){
          clear()
          throw Error('路网已变更，请重试本次操作。')
        }
        const issue=validation(next.roads)
        if(issue)throw Error(issue)
        const index=g.mode==='move'?g.i:next.roads.length-1
        if(g.mode!=='move'&&g.mode!=='stroke'){
          const r=next.roads[index]
          anchor={p:r.b,tangent:r.c2?lerp(r.b,r.c2,-1):null}
          if(g.mode==='branch')onMode(r.c2?'curve':'draw')
        }
        onChange(next,index)
      }
    }catch(err){
      gesture=null
      toast(err.message)
    }
    idle()
    return true
  }
  function modifiers(e){
    if(gesture)update(e,gesture.last)
    else if(hover)preview(state(e),hover)
  }
  function leave(){
    if(!gesture){hover=null;idle()}
  }
  return {down,move,up,finish,cancel,extend,changeMode,modifiers,leave,
    hit:(e,p)=>hitTest(state(e),p,e)?.i??-1,
    get active(){return !!(gesture||anchor)}}
}
