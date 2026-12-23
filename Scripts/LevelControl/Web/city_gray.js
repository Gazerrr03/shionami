/* 灰空间。沿外墙合并后勤房，其余功能只标注地面，允许跨区通行。 */
(function(root,factory){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const api=factory(node?require('./city_plan.js'):root.CityPlan,node?require('./city_program.js'):root.CityProgram,
    node?require('./city_patterns.js'):root.CityPatterns);
  if(node)module.exports=api;else root.CityGray=api;
})(typeof window==='undefined'?null:window,function(P,C,D){
  'use strict';
  const {frameFor,grid,paint,flood}=C.geometry;
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const sum=list=>list.reduce((a,b)=>a+b,0),cm=Math.round;
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const trigger=/灰空间|开放|展销|展厅|展区|展览|陈列|展示|体验|商铺|店铺|商店|零售|卖场|营业|销售|门厅|大堂|咖啡厅|展陈|展馆|中庭|大厅|互动|休闲区|休息区|洽谈区/;
  const openName=/展览|展销|展厅|展区|展示|体验|陈列|试用|零售|销售|营业|商铺|店铺|商店|卖场|收银|前台|服务台|接待台|接待厅|等候|休息区|休闲|洽谈区|开放|共享|交流|咖啡|餐厅|客厅|门厅|大堂|大厅|中庭|灰空间|展陈|展馆|互动|演示|品鉴|品牌区|咨询台|休憩/;
  const counter=/收银|服务台|前台|接待台/;
  function wants(brief){
    if(typeof brief==='string'&&trigger.test(brief))return true;
    try{return C.parse(brief).rooms.some(r=>trigger.test(r.name));}catch(_){return false;}
  }
  function finish(r){
    if(counter.test(r.name)||/门厅|大堂|入口/.test(r.name))return 'outline';
    if(/体验|等候|休息|洽谈|休闲|办公|客厅/.test(r.name))return 'soft';
    if(/陈列|展示|展厅|咖啡|餐厅/.test(r.name))return 'wood';
    return r.copy%2?'wood':'stone';
  }
  function rotate(f){
    const turn=([x,y])=>[y,-x],polys=p=>p.map(r=>r.map(turn));
    return {rings:polys(f.rings),entry:turn(f.entry),avoid:polys(f.avoid),solid:polys(f.solid),
      targets:f.targets.map(turn),world:([x,y])=>f.world([-y,x])};
  }
  const ringOf=(g,b)=>[g.world(b.x,b.y),g.world(b.X,b.y),g.world(b.X,b.Y),g.world(b.x,b.Y)];
  // 后勤只占一侧。逐段尝试相同进深，库房等共用隔墙，门扇向内开。
  function strips(g,rooms,req){
    if(!rooms.length)return [{g,boxes:[],cost:0}];
    const {step,w,h}=g,{rules,doorWidthCm}=req,wall=rules.wallCm;
    const min=Math.max(doorWidthCm+52,rules.minWidthCm+wall+2);
    const typical=Math.sqrt(sum(rooms.map(r=>r.areaM2))*10000/rooms.length);
    const depths=new Set([1,.84,1.2,.7,1.45].map(n=>Math.max(Math.ceil(min/step),cm((typical*n+wall)/step))));
    const list=[];
    for(const d of depths){
      if(d+2*g.pad+1>h)continue;
      const depth=d*step+35-wall;
      const spans=rooms.map(r=>Math.max(Math.ceil(min/step),cm((r.areaM2*10000/depth+wall)/step)));
      const length=sum(spans);if(length>w)continue;
      const shapeCost=sum(spans.map((s,i)=>{
        const width=s*step-wall;
        return Math.abs(Math.log(width/depth))*rules.shapeWeight*.4+
          Math.abs(Math.log(width*depth/10000/rooms[i].areaM2))*(10+rules.areaWeight);
      }))/rooms.length;
      for(const top of [true,false])for(let y=0;y<=h-d;y++){
        const Y=y+d,edge=g.depth[top?0:2],k=(top?Y-1:y)*w;
        let start=0;
        for(let j=0;j<=w;j++){
          if(j<w&&edge[k+j]===1&&!g.test(j,y,j+1,Y))continue;
          if(j-start>=length){
            for(const x of new Set([start,j-length])){
              const X=x+length,row=top?y-g.pad-1:Y+g.pad;
              if(row<0||row>=h)continue;
              const dist=Math.hypot((x+X)/2-g.center[0],(y+Y)/2-g.center[1]);
              const corner=(x===0||X===w)?12:0;
              const cost=shapeCost-34*dist/Math.hypot(w,h)-corner;
              let a=x;
              const boxes=rooms.map((room,i)=>{
                const b={x:a,X:a+spans[i],y,Y,room,top};
                b.k=row*w+Math.floor((b.x+b.X)/2);
                b.door=g.world((b.x+b.X)/2,top?y:Y);
                a=b.X;return b;
              });
              list.push({g,boxes,cost,side:top?1:0,x,y});
            }
          }
          start=j+1;
        }
      }
    }
    return list.sort((a,b)=>a.cost-b.cost);
  }
  function enclose(ctx,s,req){
    const {g,boxes}=s,mask=g.free.slice(),walls=[],rooms=[],keys=new Set();
    for(const b of boxes){
      paint(g,mask,b,g.pad);
      const ring=ringOf(g,b);
      rooms.push({id:b.room.id,name:b.room.label,ring});
      for(let i=0;i<4;i++){
        const a=ring[i],end=ring[(i+1)%4],key=[String(a),String(end)].sort().join('/');
        if(keys.has(key))continue;
        keys.add(key);
        const doors=i===(b.top?0:2)?[{id:'d'+rooms.length,offsetCm:cm(P.distance(a,end)/2),widthCm:req.doorWidthCm,
          heightCm:210,swing:1,hinge:'left'}]:[];
        walls.push({id:'w'+(walls.length+1),a,b:end,doors,thicknessCm:req.rules.wallCm});
      }
    }
    const reached=flood(g,mask);
    if(g.anchors.some(k=>!reached[k])||boxes.some(b=>!reached[b.k]))return;
    let isolated=0;
    for(let k=0;k<mask.length;k++)if(!mask[k]&&!reached[k]&&++isolated*g.step*g.step>10000)return;
    const fixed=P.joinExterior({floor:ctx.floor,walls,rooms},ctx);
    P.checkLevel(fixed.level,ctx);
    if(D.doorConflicts(fixed.level).length)return;
    return {...s,...fixed,reached};
  }
  // 用连续空单元的直方图找所有极大矩形，保留凹翼和中庭边上可用的地面。
  function freeRects(g,mask,min){
    const {w,h}=g,heights=new Int32Array(w+1),next=new Int32Array(w+1),out=[];
    for(let row=0;row<h;row++){
      const stack=[];
      for(let i=0;i<w;i++){
        heights[i]=mask[row*w+i]?0:heights[i]+1;
        next[i+1]=next[i]+(row===h-1||mask[(row+1)*w+i]?1:0);
      }
      for(let i=0;i<=w;i++){
        let x=i;
        while(stack.length&&stack.at(-1).height>heights[i]){
          const b=stack.pop();x=b.x;
          if(i-x>=min&&b.height>=min&&next[i]!==next[x])out.push({x,X:i,y:row+1-b.height,Y:row+1});
        }
        if(heights[i]>=min&&(!stack.length||stack.at(-1).height<heights[i]))stack.push({x,height:heights[i]});
      }
    }
    return out;
  }
  // 靠窗只统计确实靠近连续外墙的边，后勤带、楼梯和电梯均不作采光立面。
  function byEdge(g,x,y,X,Y){
    const w=g.w;
    for(let d=0;d<4;d++){
      const stride=d%2?w:1,n=d%2?Y-y:X-x;
      const k=d===0?(Y-1)*w+x:d===2?y*w+x:d===1?y*w+x:y*w+X-1;
      const dep=g.depth[d];
      if(dep[k]===1&&dep[k+(n-1)*stride]===1&&dep[k+Math.floor(n/2)*stride]===1)return true;
    }
    return false;
  }
  const variants=[
    {title:'灰空间 · 主展场',cover:.68,gap:52,align:0},
    {title:'灰空间 · 展岛',cover:.48,gap:100,align:1},
    {title:'灰空间 · 沿窗',cover:.59,gap:38,align:2}
  ];
  function choose(g,free,reached,min,room,rule,v){
    const goal=room.want*10000/(g.step*g.step),front=counter.test(room.name)||/门厅|大堂/.test(room.name);
    let best;
    for(const rect of free){
      const w=rect.X-rect.x,h=rect.Y-rect.y;
      const widths=new Set([1,1.45,1/1.45,2,1/2,w/h,goal/(h*h)].map(r=>clamp(cm(Math.sqrt(goal*r)),min,w)));
      for(const width of widths){
        const height=clamp(cm(goal/width),min,h);
        const shape=Math.min(width/height,height/width);
        if(shape<.28)continue;
        const ratio=width*height/goal;
        if(rule.areaTolerance&&Math.abs(1-ratio)*100>rule.areaTolerance+1)continue;
        const areaCost=Math.abs(Math.log(ratio))*(80+rule.areaWeight*1.7)+(1-shape)*rule.shapeWeight*.8;
        if(best&&best.cost<areaCost)continue;
        const ends=(lo,hi,center)=>new Set([lo,hi,cm((lo+hi)/2),clamp(cm(center),lo,hi)]);
        const xs=ends(rect.x,rect.X-width,g.center[0]-width/2);
        const ys=ends(rect.y,rect.Y-height,g.center[1]-height/2);
        for(const x of xs)for(const y of ys){
          const X=x+width,Y=y+height,midX=(x+X)/2,midY=(y+Y)/2;
          const k=Math.floor(midY)*g.w+Math.floor(midX);
          if(!reached[k])continue;
          const edge=byEdge(g,x,y,X,Y);
          if(rule.requireFacade&&room.window&&!edge)continue;
          const daylight=room.window&&!edge?rule.lightWeight*(v.align===2?1:.4):0;
          const distance=Math.hypot(midX-g.center[0],midY-g.center[1])/Math.hypot(g.w,g.h);
          const centrality=Math.hypot((midX-g.w/2)/g.w,(midY-g.h/2)/g.h);
          const emphasis=front?distance*145:v.align===1?centrality*44:v.align===0?centrality*31:edge?0:32;
          const cost=areaCost+daylight+emphasis;
          if(!best||cost<best.cost)best={x,y,X,Y,room,k,edge,cost};
        }
      }
    }
    return best;
  }
  function islands(s,spaces,req,v,mode,compact){
    const {g,reached,boxes}=s,rule=req.rules;
    const mask=g.space.slice();
    for(const b of boxes)paint(g,mask,b,Math.max(1,Math.ceil(28/g.step)));
    const available=(mask.length-sum(mask))*g.step*g.step/10000;
    const elastic=spaces.filter(r=>mode==='floor'&&!rule.areaTolerance&&!counter.test(r.name)&&!r.areaExplicit&&r.areaM2===r.standard);
    const adjustable=sum(elastic.map(r=>r.areaM2));
    const requested=sum(spaces.map(r=>r.areaM2));
    // 整层方案在大楼面上扩大默认展陈区。输入过特定面积的项目优先按原目标排布。
    const extra=Math.max(0,available*v.cover-requested);
    const scale=!rule.areaTolerance&&compact?Math.min(.79,.62*available/requested):1;
    const items=spaces.map(r=>({...r,want:r.areaM2*scale*(elastic.includes(r)?1+extra/adjustable:1)}));
    items.sort((a,b)=>Number(counter.test(b.name))-Number(counter.test(a.name))||b.want-a.want||a.idx-b.idx);
    const zones=[],min=Math.ceil((rule.minWidthCm+1)/g.step),gap=Math.max(1,cm((compact?24:v.gap)/g.step));
    for(const room of items){
      const free=freeRects(g,mask,min);
      const next=choose(g,free,reached,min,room,rule,v);
      if(!next)return;
      zones.push(next);paint(g,mask,next,gap);
    }
    return zones;
  }
  // 从入口沿可通行地面连到门、核心筒与灰空间中心。仅当整条捷径可通行时才消去拐点。
  function paths(g,reached,boxes,zones){
    const {w,h,anchors}=g,queue=[anchors[0]],parent=new Int32Array(w*h).fill(-1);
    parent[queue[0]]=queue[0];
    for(let i=0;i<queue.length;i++){
      const k=queue[i];
      for(const j of [k-1,k+1,k-w,k+w])if(reached[j]&&parent[j]===-1&&Math.abs(k%w-j%w)<=1){
        parent[j]=k;queue.push(j);
      }
    }
    function canSee(a,b){
      const x=a%w,y=Math.floor(a/w),dx=b%w-x,dy=Math.floor(b/w)-y;
      const steps=Math.max(Math.abs(dx),Math.abs(dy))*2;
      let oldX=x,oldY=y;
      for(let j=1;j<=steps;j++){
        const u=cm(x+dx*j/steps),v=cm(y+dy*j/steps);
        if(!reached[v*w+u]||!reached[oldY*w+u]||!reached[v*w+oldX])return false;
        oldX=u;oldY=v;
      }
      return true;
    }
    const xy=k=>g.world(k%w+.5,Math.floor(k/w)+.5);
    // 相邻灰空间共用一段参观路径。保留完整的到入口路线，画图时重复线段只描一次。
    const tails=new Map([[anchors[0],[xy(anchors[0])]]]),lines=[];
    const dist=(i,j)=>Math.hypot(i%w-j%w,Math.floor(i/w)-Math.floor(j/w));
    const waiting=[...anchors.slice(1).map(k=>({k})),...zones,...boxes];
    while(waiting.length){
      let pick=0,to=anchors[0],best=Infinity;
      for(let i=0;i<waiting.length;i++){
        const {k}=waiting[i];
        for(const end of tails.keys()){
          const d=dist(k,end);
          if(d<best&&canSee(k,end)){best=d;to=end;pick=i;}
        }
      }
      const {k,door,via}=waiting.splice(pick,1)[0];
      const line=[xy(k)];
      if(Number.isFinite(best)){
        if(k!==to)line.push(...tails.get(to));
        else line.push(...tails.get(to).slice(1));
      }else{
        let j=k;
        while(!tails.has(j)){
          let next=parent[j];
          while(parent[next]!==next&&canSee(j,parent[next]))next=parent[next];
          j=next;line.push(xy(j));
        }
        line.push(...tails.get(j).slice(1));
      }
      tails.set(k,line);lines.push(door?[door,...(via?[via]:[]),...line]:line);
    }
    return lines;
  }
  // 精修以当前墙段和门的实际位置重建通路，防止继续使用初稿里已经失效的门外采样点。
  function reroute(ctx,level,corridorCm=130){
    must(Number.isInteger(corridorCm)&&corridorCm>=90&&corridorCm<=500,'灰空间通路净宽应在 0.90 至 5.00 米之间。');
    P.checkLevel(level,ctx);
    must(!D.doorConflicts(level).length,'调整后门扇会遮挡相邻门洞，请改门位或开启方向。');
    const marks=level.rooms.filter(r=>r.zone),walls=level.walls.map(P.shape);
    const region=ctx.regions.find(r=>marks.every(q=>P.within(q.ring,[r]))&&walls.every(p=>P.within(p,[r])));
    must(region,'请将灰空间和后勤房设在同一块可达楼面内。');
    // 门扇在 UE 中固定于 90 度开启状态，改成外开后也需要从公共通路中扣除门扇厚度。
    const leaves=level.walls.flatMap(wall=>{
      const g=P.frame(wall),q=wall.thicknessCm/2;
      return wall.doors.map(d=>{
        const x=d.offsetCm+(d.hinge==='left'?-1:1)*(d.widthCm/2+2);
        return P.shape({a:g.at(x,d.swing*(q+2)),b:g.at(x,d.swing*(q+d.widthCm)),thicknessCm:4});
      });
    });
    const solids=[...(ctx.solids||[]),...walls,...leaves];
    const f=frameFor(region,{...ctx,targets:[...(ctx.targets||[]),[1,0],[0,1]],solids});
    const [[a,b],[c,d]]=f.targets.splice(-2);
    const g=grid(f,corridorCm);
    must(g,'调整后主入口或楼电梯无法连通，请给核心筒保留通路。');
    const reached=flood(g,g.free),boxes=[],zones=[];
    const nearest=([u,v],radius)=>{
      const x=(u*a+v*c-g.x0)/g.step-.5,y=(u*b+v*d-g.y0)/g.step-.5;
      let best=radius/g.step,k=-1;
      for(let j=Math.max(0,Math.ceil(y-best));j<g.h&&j<=y+best;j++){
        for(let i=Math.max(0,Math.ceil(x-best));i<g.w&&i<=x+best;i++){
          if(!reached[j*g.w+i])continue;
          const distance=Math.hypot(x-i,y-j);
          if(distance<=best){k=j*g.w+i;best=distance;}
        }
      }
      return k;
    };
    for(const zone of marks){
      must(!walls.some(p=>P.overlaps(zone.ring,p))&&!ctx.keepouts.some(p=>P.overlaps(zone.ring,p)),
        '灰空间「'+zone.name+'」覆盖门前净空或穿过隔墙。');
      const [a,,c]=zone.ring;
      const k=nearest([(a[0]+c[0])/2,(a[1]+c[1])/2],g.step*1.5);
      must(k>=0,'灰空间「'+zone.name+'」中心无法从入口到达。请调整分区或移动挡路的墙。');
      zones.push({k});
    }
    for(const [index,wall] of level.walls.entries()){
      const w=P.frame(wall),clear=(corridorCm+wall.thicknessCm)/2+g.step+3;
      for(const door of wall.doors){
        const at=w.at(door.offsetCm,0);
        let link;
        for(const sign of [-door.swing,door.swing]){
          const leaf=sign===door.swing?door.widthCm:0;
          const k=nearest(w.at(door.offsetCm,sign*(clear+leaf)),g.step*1.5);
          if(k<0)continue;
          const via=w.at(door.offsetCm,sign*(leaf+wall.thicknessCm/2+36));
          const leg=P.shape({a:at,b:via,thicknessCm:68});
          const last=P.shape({a:via,b:g.world(k%g.w+.5,Math.floor(k/g.w)+.5),thicknessCm:68});
          if(!P.within(leg,[region])||solids.some(p=>p!==walls[index]&&(P.overlaps(p,leg)||P.overlaps(p,last))))continue;
          link={k,door:at,via};break;
        }
        must(link,'房门 '+wall.id+'/'+door.id+' 的门前通路已被截断，请检查门位和通路净宽。');
        boxes.push(link);
      }
    }
    return paths(g,reached,boxes,zones);
  }
  function evaluate(ctx,s,zones,req,items,kind,mode,v,total){
    const rule=req.rules,{g,boxes}=s;
    const marks=zones.map(b=>({id:b.room.id,name:b.room.label,ring:ringOf(g,b),zone:finish(b.room)}));
    const rooms=[...s.level.rooms,...marks].sort((a,b)=>items.findIndex(t=>t.id===a.id)-items.findIndex(t=>t.id===b.id));
    const level=P.checkLevel({...s.level,rooms},ctx);
    const rows=rooms.map((r,i)=>{
      const target=items[i],p=r.ring;
      const lengths=p.map((a,j)=>P.distance(a,p[(j+1)%p.length]));
      const deduction=r.zone?0:rule.wallCm;
      const a=(lengths[0]+lengths[2])/2-deduction,b=(lengths[1]+lengths[3])/2-deduction;
      const net=r.zone?P.area(p)/10000:a*b/10000;
      const edge=r.zone?zones.find(q=>q.room.id===r.id).edge:p.some((pt,j)=>ctx.edges?.some(e=>{
        const [x,y]=e.local(pt),[u,t]=e.local(p[(j+1)%p.length]);
        return Math.max(Math.abs(y),Math.abs(t))<=35&&Math.min(e.length,Math.max(x,u))-Math.max(0,Math.min(x,u))>=90;
      }));
      return {id:r.id,name:r.name,area:P.area(p)/10000,net,goal:target.areaM2,width:Math.min(a,b),
        aspect:Math.min(a,b)/Math.max(a,b),added:false,window:target.window,edge};
    });
    if(rows.some(t=>t.width<rule.minWidthCm-.01||rule.requireFacade&&t.window&&!t.edge||
      rule.areaTolerance&&Math.abs(t.net/t.goal-1)*100>rule.areaTolerance))return;
    const light=rows.filter(r=>r.window),daylight=light.filter(r=>r.edge).length;
    const cover=sum(rows.map(r=>r.area))/total;
    const fit=cm(100*Math.exp(-sum(rows.map(r=>Math.abs(Math.log(r.net/r.goal))))/rows.length));
    const shape=cm(100*sum(rows.map(r=>r.aspect))/rows.length);
    const notes=[...req.notes,'灰空间 '+zones.length+' 处，地面连续可通行。'+(boxes.length?'沿外墙围合 '+boxes.length+' 间独立用房。':'本层不设隔墙。')];
    if(zones.some(({room})=>room.want>room.areaM2*1.25))
      notes.push('整层模式会扩大采用默认面积的灰空间。选择「只排清单」可优先保留原面积。');
    const off=rows.filter(r=>Math.abs(r.net/r.goal-1)>.25);
    if(off.length)notes.push('面积偏差超过 25%　'+off.map(r=>r.name+' '+r.net.toFixed(1)+' / '+r.goal+'㎡').join('，'));
    if(daylight<light.length)notes.push('未临外墙　'+light.filter(r=>!r.edge).map(r=>r.name).join('、'));
    const rank=fit*rule.areaWeight*.003+Math.min(cover,.76)*72+rule.lightWeight*.5*(light.length?daylight/light.length:1)+
      shape*rule.shapeWeight*.004-s.cost*.13;
    const title=kind==='shop'?v.title:v.title.replace('主展场','共享大厅').replace('展岛','分散布置');
    return {title,kind,mode,level,rows,notes,rank,merged:s.merged,
      metrics:{total,cover,fit,shape,daylight,lit:light.length,requested:rows.length,extra:0,passage:req.corridorCm,doors:boxes.length}};
  }
  function options(ctx,brief,settings={}){
    const req=C.parse(brief),rules=D.rulesFor(settings.rules);
    req.rules=rules;
    must(ctx?.allowed&&ctx.regions?.length,'请先开放楼层，并设置可到达的楼梯或入口。');
    must(!rules.units,'灰空间不按住宅户数分套，请将户数设为自动。');
    const mode=settings.mode==='brief'?'brief':'floor',limit=clamp(settings.limit||3,1,8);
    const items=req.rooms.flatMap(r=>Array.from({length:r.count},()=>({...r})));
    const seen=new Map();
    items.forEach((r,i)=>{
      r.open=openName.test(r.name);
      r.id=(r.open?'z':'r')+String(i+1).padStart(2,'0');
      r.idx=i;r.copy=seen.get(r.name)||0;seen.set(r.name,r.copy+1);
      r.label=r.name+(items.filter(t=>t.name===r.name).length>1?' '+(r.copy+1):'');
      r.standard=C.parse([r.name]).rooms[0].areaM2;
    });
    const privateRooms=items.filter(r=>!r.open),spaces=items.filter(r=>r.open);
    must(spaces.length,'请至少设置一处灰空间，如展销区、门厅或开放办公区。');
    must(!privateRooms.length||!(ctx.top-ctx.base<218),'本层净高不足以设置后勤房门。');
    const kind=items.some(t=>/展销|体验|展示|展览|陈列|销售|商店|零售|营业|卖场/.test(t.name))?'shop':D.kindFor(items);
    const total=sum(ctx.regions.map(r=>P.area(r.ringsCm[0])-sum(r.ringsCm.slice(1).map(P.area))))/10000;
    const candidates=[],keys=new Set();
    for(const region of ctx.regions){
      const f=frameFor(region,ctx);
      for(const orientation of [f,rotate(f)]){
        const g=grid(orientation,req.corridorCm+Math.max(0,rules.wallCm-12));
        if(!g||rules.direction==='long'&&g.w<g.h||rules.direction==='cross'&&g.w>=g.h)continue;
        const stripsHere=strips(g,privateRooms,req);
        const accepted=[];
        for(const strip of stripsHere){
          if(accepted.length>=3)break;
          if(accepted.some(x=>x.side===strip.side&&Math.abs(x.x-strip.x)<6))continue;
          let s;try{s=enclose(ctx,strip,req);}catch(_){continue;}
          if(!s)continue;
          let valid=false;
          for(const v of variants){
            for(const compact of [false,true]){
              const zones=islands(s,spaces,req,v,mode,compact);
              if(!zones)continue;
              let q;
              try{q=evaluate(ctx,s,zones,req,items,kind,mode,v,total);}catch(_){continue;}
              if(!q)continue;
              valid=true;
              const key=JSON.stringify(q.level.rooms.map(t=>t.ring));
              if(!keys.has(key)){keys.add(key);candidates.push({q,s,zones});}
              break;
            }
          }
          if(valid)accepted.push(strip);
        }
      }
    }
    must(candidates.length,'没有同时满足灰空间、沿边独立房间和通行条件的方案。请检查后勤房数量、净宽、临墙和面积要求。');
    candidates.sort((a,b)=>b.q.rank-a.q.rank);
    const first=candidates.filter((a,i)=>candidates.findIndex(b=>b.q.title===a.q.title)===i);
    return [...first,...candidates.filter(a=>!first.includes(a))].slice(0,limit).map(({q,s,zones})=>{
      q.lines=paths(s.g,s.reached,s.boxes,zones);return q;
    });
  }
  return Object.freeze({options,wants,reroute});
});
