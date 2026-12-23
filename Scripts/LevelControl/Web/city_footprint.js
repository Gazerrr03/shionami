/* 地块和建筑共用厘米坐标。在临街坐标系内对每一条边做等距退界，
 * 保留斜边、切角和圆弧弦段。保存原始边界，反复调节退距没有累积误差。 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(root)root.CityFootprint=api;
  if(typeof module!=='undefined' && module.exports)module.exports=api;
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const digits=n=>Math.round(n*1e5)/1e5||0;
  const mm=n=>Math.round(n*1000)/1000||0;
  const area=ring=>ring.reduce((a,[x,y],i)=>a+x*ring[(i+1)%ring.length][1]-y*ring[(i+1)%ring.length][0],0)/2;
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  function bounds(points){
    const x=points.map(p=>p[0]), y=points.map(p=>p[1]);
    const x0=Math.min(...x),x1=Math.max(...x),y0=Math.min(...y),y1=Math.max(...y);
    return {widthCm:mm(x1-x0),depthCm:mm(y1-y0),center:[digits((x1+x0)/2),digits((y1+y0)/2)]};
  }
  function clean(points,epsilon=.002){
    const ring=points.slice();
    for(let i=0;ring.length>2 && i<ring.length;){
      const p=ring[i], a=ring.at(i-1), b=ring[(i+1)%ring.length];
      const height=((p[0]-a[0])*(b[1]-p[1])-(p[1]-a[1])*(b[0]-p[0]))/Math.max(.0001,distance(a,b));
      if(height < -epsilon)throw Error('地界不是凸多边形，请重新划分这块用地。');
      if(distance(a,p)<epsilon || Math.abs(height)<epsilon){ring.splice(i,1);i=Math.max(0,i-1);}
      else ++i;
    }
    return ring;
  }
  function edges(ring){
    const list=ring.map(([x,y],i)=>{
      const [x1,y1]=ring[(i+1)%ring.length], dx=x1-x,dy=y1-y,len=Math.hypot(dx,dy);
      const u=dx/len,v=dy/len;
      return {x,y,u,v,len,index:i,angle:Math.atan2(dy,dx)*180/Math.PI,
        at(t,s){return [x+u*t-v*s,y+v*t+u*s];},
        inside([px,py]){return (py-y)*u-(px-x)*v;}};
    });
    list.forEach((e,i)=>{
      const f=list.at(i-1);
      e.inset=Math.max(0,(f.u*e.v-f.v*e.u)/Math.max(1e-8,1+f.u*e.u+f.v*e.v));
    });
    for(const e of list){e.from=e.inset*20;e.to=e.len-list[(e.index+1)%list.length].inset*20;}
    return list;
  }
  // 按半平面逐个裁剪。退距超过短弧半径时，多余边自动消失，不能折回成尖刺。
  function offset(source,cm){
    let ring=source;
    for(const e of edges(source)){
      const next=[];
      for(let i=0;i<ring.length;++i){
        const a=ring.at(i-1),b=ring[i],sa=e.inside(a)-cm,sb=e.inside(b)-cm;
        if((sa>=0)!==(sb>=0)){
          const t=sa/(sa-sb);
          next.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
        }
        if(sb>=0)next.push(b);
      }
      ring=next;
      if(ring.length<3)return [];
    }
    ring=clean(ring,.025);
    // 20 cm 墙体的内角线不可交叉。只舍去不足以容纳切口的极短边。
    while(ring.length>3){
      const es=edges(ring),e=es.find(e=>e.to-e.from<.6 || e.len<1);
      if(!e)break;
      const k=e.from>e.len-e.to?(e.index+1)%ring.length:e.index;
      ring.splice(k,1);
    }
    return ring;
  }
  function checkSource(poly){
    if(!Array.isArray(poly)||poly.length<3||poly.length>128||poly.some(p=>!Array.isArray(p)||
        p.length!==2||p.some(v=>!Number.isFinite(v)||Math.abs(v)>1000000)) || area(poly)<1)
      throw Error('地块边界无效，请先重新生成街段。');
  }
  function source(lot){
    const [w,d]=lot.sizeCm;
    if(!lot.polygonCm?.length)return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
    const a=(lot.yawDegrees||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    let points=(lot.buildPolygonCm||lot.polygonCm).map(([x,y])=>{
      x-=lot.positionCm[0];y-=lot.positionCm[1];
      return [digits(c*x+s*y),digits(c*y-s*x)];
    });
    if(area(points)<0)points.reverse();
    checkSource(points);
    return clean(points);
  }
  function limit(poly){
    checkSource(poly);
    const good=cm=>{
      const pts=offset(poly,cm);
      if(pts.length<3)return false;
      const {widthCm,depthCm}=bounds(pts);
      return Math.min(widthCm,depthCm)>=500 && edges(pts).some(e=>e.u>.55 && e.to-e.from>=173);
    };
    if(!good(0))throw Error('这块用地没有足够的临街面或 5 米进深，请放宽分区。');
    let lo=0,hi=Math.min(5000,Math.floor(Math.min(bounds(poly).widthCm,bounds(poly).depthCm)/2));
    while(lo<hi){
      const mid=Math.ceil((hi+lo)/2);
      if(good(mid))lo=mid;
      else hi=mid-1;
    }
    return lo;
  }
  function fitLot(lot,retreat){
    const sourceCm=source(lot),max=limit(sourceCm);
    // 小半径转角处适当缩短默认退距，给弧形幕墙留出余量。
    // 街坊排楼已经按临街、共墙和后院分别退让。
    let preferred=lot.blockId?0:100;
    if(retreat==null && lot.curved){
      const es=edges(sourceCm);
      for(const e of es){
        const trim=e.inset+es[(e.index+1)%es.length].inset;
        if(e.len<180 && trim>.015 && e.len/trim>35)
          preferred=Math.min(preferred,Math.floor(.62*e.len/trim));
      }
    }
    return {version:1,sourceCm,setbackCm:Math.max(0,Math.min(max,mm(retreat??preferred)))};
  }
  function frame(fit){
    const {sourceCm,setbackCm}=fit;
    checkSource(sourceCm);
    if(fit.survey){
      const {ring,front,sections}=fit.survey;
      checkSource(ring);
      const box=bounds(ring),faces=edges(ring),edge=faces[front];
      if(!edge || edge.len<173 || !Array.isArray(sections) || !sections.length || sections.length>80 ||
         fit.version!==1 || setbackCm!==0)throw Error('实测建筑轮廓或入口有误');
      for(const e of faces){
        // 凹角两端的回墙只延伸到夹角顶点，短临街面预留门洞净宽。
        const limit=Math.max(0,(e.len-(e===edge?173:1))/2);
        e.from=Math.max(0,Math.min(limit,e.from));
        e.to=e.len-Math.max(0,Math.min(limit,e.len-e.to));
      }
      // 两个不相交多边形间的最短距离在顶点与对侧边上。约束薄饰面，给坐标取整留余量。
      function gap(points,sides){
        let best=Infinity;
        for(const [x,y] of points)for(const e of sides){
          const t=Math.min(e.len,Math.max(0,(x-e.x)*e.u+(y-e.y)*e.v));
          best=Math.min(best,Math.hypot(x-e.x-e.u*t,y-e.y-e.v*t));
        }
        return best;
      }
      const maxPanelCm=Math.min(gap(ring,edges(sourceCm)),gap(sourceCm,faces))-.075;
      return {...box,ring,faces,edge,sections,maxPanelCm,areaM2:mm(area(ring)/10000),setbackCm:0};
    }
    if(fit.version!==1||!Number.isFinite(setbackCm)||setbackCm<0||setbackCm>5000)
      throw Error('建筑退距无效。');
    const raw=offset(sourceCm,setbackCm);
    if(raw.length<3)throw Error('退距过大，地块内没有剩余空间。');
    const box=bounds(raw);
    if(Math.min(box.widthCm,box.depthCm)<500||Math.max(box.widthCm,box.depthCm)>15000)
      throw Error('楼体宽度或进深须在 5 至 150 米之间，请调整退距或分区。');
    const ring=raw.map(p=>p.map((x,i)=>digits(x-box.center[i])));
    const faces=edges(ring);
    const score=e=>(e.to-e.from)*e.u*e.u*e.u;
    const edge=faces.filter(e=>e.u>.55 && e.to-e.from>=173)
      .sort((a,b)=>score(b)-score(a))[0];
    if(!edge)throw Error('临街边过短，无法设置入口。请减小退距。');
    return {...box,ring,faces,edge,areaM2:mm(area(ring)/10000),setbackCm};
  }
  // 入口和阳台用同一条临街边。内收时检查两端回墙与斜边的净空。
  function frontage(site,inset){
    const e=site.edge;
    let left=e.from,right=e.to;
    if(inset>0){
      for(const side of site.faces){
        if(e===side)continue;
        const slope=side.u*e.v-side.v*e.u;
        for(const depth of [20,inset+20]){
          const h=side.inside(e.at(0,depth))-20;
          if(Math.abs(slope)<1e-8){if(h<-.01)return null;}
          else if(slope>0)left=Math.max(left,-h/slope);
          else right=Math.min(right,-h/slope);
        }
      }
      left+=20;right-=20;
    }
    const mid=(left+right)/2,half=Math.min((right-left)/2,site.maxPanelCm!=null?site.widthCm/2:site.widthCm/2-20);
    if(half<86.1)return null;
    return {name:'front',angle:e.angle,from:-half,to:half,start:mid-half,end:mid+half,
      at(t,d){return e.at(mid+t,d);}};
  }
  // 按水平带分割楼板，矩形用共享方块，梯形余量用共享直角楔块。
  // 大斜率使梯形上下边无交叠时，以最长边的垂足将三角形拆成直角三角形。
  function floorPieces(ring){
    const pieces=[];
    function put(shape,x,y,w,d,angle){
      if(w>.201 && d>.201)pieces.push({shape,x,y,w,d,angle});
    }
    function triangle(a,b,c){
      const pts=[a,b,c],es=edges(pts);
      const e=es.reduce((a,b)=>a.len>b.len?a:b),p=pts[(e.index+2)%3];
      const t=(p[0]-e.x)*e.u+(p[1]-e.y)*e.v,h=e.inside(p);
      if(!Number.isFinite(h)||h<.201)return;
      put('wedge',...e.at(t/2,h/2),h,t,e.angle+90);
      put('wedge',...e.at((t+e.len)/2,h/2),e.len-t,h,e.angle);
    }
    const levels=[...new Set(ring.map(p=>p[1]))].sort((a,b)=>a-b);
    const es=edges(ring);
    for(let i=1;i<levels.length;i++){
      const y0=levels[i-1],y1=levels[i],d=y1-y0,y=(y0+y1)/2;
      if(d<=.201)continue;
      const hits=es.filter(e=>Math.abs(e.v)>1e-9 && (y-e.y)/e.v>0 && (y-e.y)/e.v<e.len);
      if(hits.length!==2)throw Error('地块轮廓无法拆分成楼板。');
      const at=y=>hits.map(e=>e.x+e.u*(y-e.y)/e.v).sort((a,b)=>a-b);
      const [l0,r0]=at(y0),[l1,r1]=at(y1);
      const l=Math.max(l0,l1),r=Math.min(r0,r1);
      if(l>r+.0001){
        triangle([l0,y0],[r0,y0],[r1,y1]);
        triangle([l0,y0],[r1,y1],[l1,y1]);continue;
      }
      put('box',(l+r)/2,y,r-l,d,0);
      if(l1>l0)put('wedge',(l0+l1)/2,y,d,l1-l0,90);
      else put('wedge',(l0+l1)/2,y,l0-l1,d,180);
      if(r0>r1)put('wedge',(r0+r1)/2,y,r0-r1,d,0);
      else put('wedge',(r0+r1)/2,y,d,r1-r0,-90);
    }
    // 两条几乎水平的边可能相差不到 2 mm，改用内部点作三角扇，
    // 避免创建没有碰撞的极薄楔块或在屋面留下透光缝。
    const coverage=()=>pieces.reduce((a,p)=>a+p.w*p.d*(p.shape==='box'?1:.5),0);
    if(Math.abs(area(ring)-coverage())>.02){
      const center=[0,1].map(k=>ring.reduce((a,p)=>a+p[k],0)/ring.length);
      pieces.length=0;
      ring.forEach((p,i)=>triangle(center,p,ring[(i+1)%ring.length]));
    }
    return pieces;
  }
  // 按入口的本地轴投影全部外墙和内院墙。在给定深度内扣除阻挡区间，
  // 以免凹形裙房的前台伸进中庭或另一侧独立塔楼。
  function roomSpan(faces,edge,face,depth,center) {
    const margin=26,mid=(face.start+face.end)/2;
    const spaces=[[face.from+6,face.to-6]];
    for(const e of faces){
      if(e===edge)continue;
      const a=e.at(0,0),b=e.at(e.len,0);
      const h=edge.inside(a),dh=edge.inside(b)-h;
      let l=0,r=1;
      if(Math.abs(dh)<1e-7){
        if(h<.01||h>depth+margin)continue;
      }else{
        const t0=(.01-h)/dh,t1=(depth+margin-h)/dh;
        l=Math.max(0,Math.min(t0,t1)); r=Math.min(1,Math.max(t0,t1));
        if(l>r)continue;
      }
      const at=t=>(a[0]-edge.x+(b[0]-a[0])*t)*edge.u+(a[1]-edge.y+(b[1]-a[1])*t)*edge.v-mid;
      const x=at(l),y=at(r),start=Math.min(x,y)-margin,end=Math.max(x,y)+margin;
      for(let i=spaces.length-1;i>=0;i--){
        const [u,v]=spaces[i];
        if(u>=end||v<=start)continue;
        spaces.splice(i,1);
        if(start>u)spaces.push([u,start]);
        if(end<v)spaces.push([end,v]);
      }
    }
    return spaces.filter(([a,b])=>center==null||a<=center-54.999&&b>=center+54.999)
      .sort((a,b)=>b[1]-b[0]-a[1]+a[0])[0]||null;
  }
  // 从首层主入口向内找正对的院墙。保留门框两侧余量和院内 1.8 m 落脚区。
  // 对角相交、采光窄井、其他体量或凹口挡住通道时，不在该处开门。
  function courtPassage(site,front,center){
    const edge=site.edge,[x,y]=front.at(center,0);
    const along=p=>(p[0]-x)*edge.u+(p[1]-y)*edge.v;
    const cut=(f,margin)=>{
      const a=along([f.x,f.y]),k=f.u*edge.u+f.v*edge.v;
      if(Math.abs(k)<1e-8)return Math.abs(a)<=margin?[0,f.len]:null;
      const lo=Math.max(0,-a/k-margin/Math.abs(k)),hi=Math.min(f.len,-a/k+margin/Math.abs(k));
      return lo<=hi?[lo,hi]:null;
    };
    for(const f of site.faces){
      if(!f.courtIndex||f.regionIndex!==edge.regionIndex||f.u*edge.u+f.v*edge.v>-.99999)continue;
      const crossing=cut(f,0);
      if(!crossing)continue;
      const t=crossing[0],depth=edge.inside(f.at(t,0));
      if(t-f.from<116||f.to-t<116||depth<400)continue;
      const blocked=site.faces.some(other=>{
        if(other===edge||other===f)return false;
        const span=cut(other,110);
        if(!span)return false;
        const [a,b]=span.map(u=>edge.inside(other.at(u,0)));
        return Math.max(a,b)>.01&&Math.min(a,b)<depth+204;
      });
      if(!blocked)return {face:f,t,depth};
    }
    return null;
  }
  const frameCache=new WeakMap();
  function massFrame(mass){
    if(mass.version!==1||!mass.tiers?.length||!mass.levelsCm?.length||mass.levelsCm.length>41)
      throw Error('体块版本或分层无效，请重新导入。');
    const cached=frameCache.get(mass);
    if(cached&&cached.digest===mass.digest)return cached.frame;
    function makeSection(t,chord){
      const faces=[],outer=[];
      for(const [idx,region] of t.regions.entries())region.ringsCm.forEach((ring,i)=>{
        if(!i&&idx===chord?.region){
          const {start,segments}=chord;
          ring=[ring[start],...Array.from({length:ring.length-segments},
            (_,k)=>ring[(start+segments+k)%ring.length])];
        }
        const wall=edges(ring);
        for(const f of wall){
          const isDoor=idx===chord?.region&&f.index===0;
          f.regionIndex=idx;f.courtIndex=i;
          f.index=faces.length;
          if(f.to-f.from<-.002)throw Error('第 '+t.fromFloor+' 层尖角太窄，无法安装 20 cm 墙。请合并短边或增大转角半径。');
          faces.push(f);
          if(!i&&(!chord||isDoor))outer.push(f);
        }
      });
      return {faces,outer,ring:t.regions[0].ringsCm[0],floorParts:t.fillsCm.flatMap(floorPieces),
        ...t,widthCm:mass.widthCm,depthCm:mass.depthCm,setbackCm:mass.clearanceCm};
    }
    const sections=mass.tiers.map(t=>makeSection(t,null));
    const ground=mass.entryChord?makeSection(mass.tiers[0],mass.entryChord):sections[0];
    const candidates=ground.outer.filter(e=>e.to-e.from>=173&&e.u>.15);
    const score=e=>(e.to-e.from)*Math.pow(e.u,3)+.24*(mass.depthCm/2-e.at(e.len/2,0)[1]);
    candidates.sort((a,b)=>score(b)-score(a));
    if(!candidates.length)throw Error('临街外墙的连续直段不足，请留出至少 2.2 m 的入口直墙。');
    ground.edge=candidates.find(e=>{
      const face=frontage({...ground,edge:e},0);
      const r=face&&roomSpan(ground.faces,e,face,204);
      return r&&Math.min(face.to-30,r[1])-Math.max(face.from+30,r[0])>110;
    })||candidates[0];
    ground.room=(face,depth,center)=>roomSpan(ground.faces,ground.edge,face,depth,center);
    const frame={...ground,sections,mass,areaM2:mass.footprintsCm.reduce((s,r)=>s+area(r),0)/10000};
    frameCache.set(mass,{digest:mass.digest,frame});
    return frame;
  }
  return Object.freeze({fitLot,frame,limit,frontage,floorPieces,area,massFrame,courtPassage});
});
