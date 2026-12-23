// 快速画路辅助。指针偏差按屏幕像素衡量，落点仍使用工程厘米坐标。
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
const vector=(a,b)=>[b[0]-a[0],b[1]-a[1]]
const point=(a,u,t)=>[a[0]+t*u[0],a[1]+t*u[1],a[2]]
const horizontal=[1,0],vertical=[0,1]
const maxTurn=Math.sin(5*Math.PI/180)

// 从任一端续画时沿该端的外向切线。重合的控制柄按贝塞尔的下一有效导数处理。
function outward(road,key){
  const a=road[key]
  for(const k of key==='a'?['c1','c2','b']:['c2','c1','a']){
    const b=road[k]
    if(b&&distance(a,b)>.001)return vector(b,a)
  }
}

export function suggest(s,start,p,normal){
  if(!s.quick||s.free||s.snap===false||s.ortho||s.mode==='stroke'||s.mode==='move'||normal.target)return normal
  const px=s.px
  if(!(px>0&&Number.isFinite(px))||!start||start[2]!==p[2])return normal
  const limit=7*px, span=distance(start,p)
  if(span<12*px)return normal
  let direction,alignment

  // 沿引导线投影网格落点，按原始指针位置判断是否应吸附。很短的线还需满足角度限制。
  function take(a,u,label,local,ray=false,bias=0){
    const squared=u[0]*u[0]+u[1]*u[1]
    if(!squared)return
    const v=vector(a,p),d=Math.abs(cross(v,u))/Math.sqrt(squared)
    if(d>limit||((local||ray)&&d>distance(a,p)*maxTurn))return
    const w=vector(a,normal.p),t=(w[0]*u[0]+w[1]*u[1])/squared
    if(ray&&t<=0)return
    const q=point(a,u,t)
    if(distance(q,normal.p)>limit)return
    const score=d/px+bias
    const candidate={a,u,label,q,score}
    if(local){
      if(!direction||score<direction.score)direction=candidate
    }else if(!alignment||score<alignment.score)alignment=candidate
  }

  take(start,horizontal,'水平',true,false,.4)
  take(start,vertical,'垂直',true,false,.4)
  for(const [i,r] of s.rules.roads.entries()){
    if(r.a[2]!==p[2])continue
    for(const key of ['a','b']){
      const a=r[key],connected=distance(a,start)<.05
      const reach=distance(a,p)/px
      if(!connected&&(reach>240||reach<12))continue
      const tangent=outward(r,key)
      if(connected){
        if(!tangent)continue
        const [x,y]=tangent,bias=i===s.index?0:.2
        take(start,tangent,'延长线',true,true,bias)
        take(start,[-y,x],'90°',true,false,bias)
        take(start,[x-y,y+x],'45°',true,true,bias)
        take(start,[x+y,y-x],'45°',true,true,bias)
      }else{
        // 远处端点不参与对齐，以免在密集街区频繁跳线。
        const bias=reach/240
        take(a,horizontal,'水平对齐',false,false,bias)
        take(a,vertical,'垂直对齐',false,false,bias)
        if(tangent)take(a,tangent,'延长线',false,true,bias-.1)
      }
    }
  }
  if(!direction&&!alignment)return normal
  let best=direction&&(!alignment||direction.score<=alignment.score)?direction:alignment
  // 矩形收口同时满足当前方向和邻路端点对齐。近平行线或远交点不拉动落点。
  if(direction&&alignment){
    const u=direction.u,v=alignment.u,det=cross(u,v)
    if(Math.abs(det)>.5*Math.hypot(...u)*Math.hypot(...v)){
      const q=point(start,u,cross(vector(start,alignment.a),v)/det)
      if(distance(q,p)<=limit&&distance(q,normal.p)<=limit){
        best={...alignment,q,label:direction.label+' · '+alignment.label}
      }
    }
  }
  const {q,a,label}=best,d=distance(start,q)
  if(q.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)||(span>=400&&d<400)||(span<=1e5&&d>1e5))return normal
  return {p:q,target:q,guide:{a:[...a],b:[...q],label}}
}
