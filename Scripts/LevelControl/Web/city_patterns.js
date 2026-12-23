/* 楼层布局范式。空间以米显示，求解、拼接和导出均使用楼栋局部厘米。 */
(function(root,factory){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const api=factory(node?require('./city_plan.js'):root.CityPlan,node?require('./city_program.js'):root.CityProgram);
  if(node)module.exports=api;else root.CityPatterns=api;
})(typeof window==='undefined'?null:window,function(P,C){
  'use strict';
  const {frameFor,grid,paint,flood}=C.geometry;
  const cm=Math.round,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const presets={
    work:{name:'办公',brief:'前台、3间办公室、会议室20㎡、茶水间，走廊1.5米',
      extra:['开放办公区','项目工作室','洽谈室','协作办公区','培训室','休息室','资料室','卫生间','文印室']},
    home:{name:'住宅',brief:'主卧、次卧、客厅、厨房、卫生间，走道1.2米，门宽0.9米',
      extra:['餐厅','书房','衣帽间','洗衣房','储物间']},
    shop:{name:'零售',brief:'营业厅、45㎡展厅靠窗、收银区、仓库、员工休息室，走道1.8米',
      extra:['展销区','体验区','试衣间','库房','服务台','卫生间','备货间']},
    hall:{name:'门厅',brief:'门厅、值班室、等候区、卫生间，走道1.8米',
      extra:['接待室','休息区','展厅','行李间','会客室','清洁间']},
  };
  const defaults=Object.freeze({minWidthCm:140,wallCm:12,direction:'auto',areaWeight:70,lightWeight:65,shapeWeight:45,
    requireFacade:false,areaTolerance:0,units:0,mirror:true});
  function rulesFor(raw={}){
    const v={...defaults,...raw};
    for(const [key,lo,hi] of [['minWidthCm',90,600],['wallCm',8,25],['units',0,8],['areaWeight',0,100],['lightWeight',0,100],['shapeWeight',0,100],['areaTolerance',0,100]])
      must(Number.isInteger(v[key])&&v[key]>=lo&&v[key]<=hi,'布局参数超出范围，请检查最小净宽、墙厚和权重。');
    must(['auto','long','cross'].includes(v.direction)&&typeof v.requireFacade==='boolean'&&typeof v.mirror==='boolean','排布方向或临墙条件无效。');
    return v;
  }
  function kindFor(rooms){
    const text=rooms.map(r=>r.name).join(' ');
    return /卧|厨房|书房|儿童房|客厅/.test(text)?'home':/营业|收银|商铺|展厅|仓库|后厨|咖啡/.test(text)?'shop':
      /办公|会议|经理|工作室|茶水|文印/.test(text)?'work':'hall';
  }
  function role(name){
    if(/前台|门厅|值班|接待|收银|客厅|等候|营业厅|服务台/.test(name))return 'front';
    if(/卫生|清洁|衣帽|储物|库|茶水|备货|后厨|打印|机房|厨房|洗衣|文印|资料|档案|试衣|行李/.test(name))return 'service';
    if(/卧|儿童|书房|经理|工作室|办公|客房/.test(name))return 'private';
    return 'social';
  }
  const colors={front:'#f7e6b9',service:'#e2e5ed',private:'#dcebe7',social:'#dee9f4'};
  const color=name=>colors[role(name)];
  const id=i=>String(i+1).padStart(2,'0');
  const sum=a=>a.reduce((s,x)=>s+x,0);
  const span=(g,b)=>Math.hypot((b.x+b.X)/2-g.center[0],(b.y+b.Y)/2-g.center[1])*g.step;
  function rotate(frame){
    const turn=([x,y])=>[y,-x],polys=p=>p.map(r=>r.map(turn));
    return {rings:polys(frame.rings),entry:turn(frame.entry),avoid:polys(frame.avoid),solid:polys(frame.solid),
      targets:frame.targets.map(turn),world:([x,y])=>frame.world([-y,x])};
  }
  // 每个可用开间段都面向预留的交通空间。入口正前方和井道占用会把整排截成数段。
  function runs(g,depth,top,at=0){
    const y=top?g.h-at-depth:at,Y=y+depth,min=Math.ceil(185/g.step);
    if(depth<min||y<0||Y>g.h)return [];
    let start=-1;
    const out=[];
    for(let x=0;x<=g.w;x++){
      const ok=x<g.w&&!g.test(x,y,x+1,Y)&&!(g.reserve||[]).some(z=>x>=z.x&&x<z.X&&Y>z.y&&y<z.Y);
      if(ok&&start<0)start=x;
      if(!ok&&start>=0){
        if(x-start>=min)out.push({x:start,X:x,y,Y,top,inner:at>0,length:x-start,depth});
        start=-1;
      }
    }
    return out;
  }
  function profiles(g,kind,req){
    const gap=2*g.pad+2,h=g.h-gap,step=g.step,plans=[],seen=new Set();
    if(h<=0)return plans;
    function pack(a,b,title,inner=false){
      a=cm(a);b=cm(b);
      if(a<0||b<0||a+b>h)return;
      const k=[a,b,inner].join();
      if(seen.has(k))return;seen.add(k);
      let bands=[...runs(g,a,false),...runs(g,b,true)];
      if(inner){
        const middle=g.h-a-b-2*gap;
        if(middle>205/step){
          const strips=runs(g,middle,false,a+gap);
          // 中岛两端留出横向连接，核心筒和自然分段同样提供横向通路。
          for(const s of strips){
            s.x+=gap;s.X-=gap;s.length=s.X-s.x;
            if(s.length*step>=290)bands.push(s);
          }
        }
      }
      const area=sum(bands.map(r=>r.length*r.depth))*step*step/10000;
      if(bands.length&&bands.length<=24)plans.push({bands,title,area});
    }
    const maxD=Math.floor((kind==='shop'?990:kind==='home'?910:860)/step);
    for(const f of [.5,.34,.66,.42,.58,.72,.28]){
      const a=clamp(cm(h*f),0,maxD),b=clamp(h-cm(h*f),0,maxD);
      pack(a,b,f===.5?'中廊双排':f<.5?'南侧浅进深':'北侧浅进深');
    }
    // 楼翼出现退台时，保证最深处沿内侧仍可达到凹口尽头。
    const ys=g.rings[0].map(p=>(p[1]-g.y0)/step);
    for(const y of [...new Set(ys.map(cm))].slice(0,12)){
      const inset=gap+Math.ceil(5/step);
      if(y<=inset||y>=g.h-inset)continue;
      const d1=clamp(y-inset,0,maxD),d2=clamp(g.h-y-inset,0,maxD);
      for(const k of [.5,.62,.39]){
        pack(Math.min(cm(h*k),maxD,h-d2),d2,'折角连廊');
        pack(d1,Math.min(cm(h*k),maxD,h-d1),'折角连廊');
      }
    }
    if(g.h*step>=1900){
      for(const d of [405,520,630,750]){
        const a=cm(d/step),b=Math.min(maxD,g.h-a-gap*2-cm(410/step));
        if(b<cm(300/step))continue;
        pack(a,b,'中央服务带',true);pack(b,a,'中央服务带',true);
      }
    }
    if(h*step<700||kind==='shop'||kind==='hall'){
      const d=Math.min(h,maxD);
      pack(d,0,'单侧边廊');pack(0,d,'单侧边廊');
    }
    return plans;
  }
  // 明确给出的面积按净尺寸核算。新增的共享空间吸收余量，不均匀放大用户指定的小房间。
  function size(g,s,r,req){
    const d=s.depth*g.step-req.rules.wallCm,cat=role(r.name);
    const min=Math.max(req.rules.minWidthCm+2,req.doorWidthCm+42,cat==='service'?160:cat==='front'?204:232,d/2.52);
    const width=clamp(r.areaM2*10000/d,min,Math.max(min,2.55*d));
    return {min:Math.ceil((min+req.rules.wallCm)/g.step),want:Math.max(1,cm((width+req.rules.wallCm)/g.step))};
  }
  function nextExtra(kind,depth,width,index,used){
    const extra=presets[kind].extra,area=depth*width/10000;
    const list=extra.filter(n=>{
      if(area<15)return role(n)==='service'||/洽谈|书房|接待/.test(n);
      if(area>26)return !/洽谈|值班|接待|会客|服务台|卫生|清洁|衣帽|储物|库|茶水|备货|文印|档案|洗衣|资料|试衣|行李/.test(n);
      return !/开放|协作|展销|培训/.test(n);
    });
    const pool=list.length?list:extra;
    const name=pool.find(k=>!used.has(k))||pool[index%pool.length];
    used.add(name);
    return {name,added:true,areaM2:area,window:false,index:100+index};
  }
  function allocate(g,plan,rooms,req,kind,reverse){
    const rows=plan.bands.map(b=>({...b,free:b.length,items:[],dist:span(g,b)}));
    const ordered=[...rooms].sort((a,b)=>Number(role(b.name)==='front')-Number(role(a.name)==='front')||
      Number(b.window)-Number(a.window)||b.areaM2-a.areaM2||a.index-b.index);
    for(const r of ordered){
      const choices=[];
      for(const s of rows){
        const {min,want}=size(g,s,r,req);
        if(s.free<min)continue;
        const cells=clamp(want,min,s.free);
        const ratio=(cells*g.step-12)*(s.depth*g.step-12)/10000/r.areaM2;
        const entryDistance=Math.hypot(Math.max(s.x-g.center[0],g.center[0]-s.X,0),
          (s.top?s.y:s.Y)-g.center[1])*g.step;
        const same=s.items.some(t=>t.r.name===r.name);
        const cost=Math.abs(Math.log(ratio))*(20+req.rules.areaWeight*2.3)+Math.abs(Math.log(cells/s.depth))*req.rules.shapeWeight*(r.areaM2<12?.4:1)
          + (s.inner?(r.window?req.rules.lightWeight*3:role(r.name)==='service'?-45:8):0)
          + (role(r.name)==='front'?entryDistance*.068:0)
          + (s.top===reverse?1:0)*10-(same?28:0)+(s.free-cells<150/g.step?10:0);
        choices.push({s,r,cells,min,cost});
      }
      if(!choices.length)return;
      const best=choices.sort((a,b)=>a.cost-b.cost)[0];
      best.s.items.push({r,cells:best.cells,min:best.min});best.s.free-=best.cells;
    }
    const used=new Set(rooms.map(q=>q.name));
    let more=0;
    // 先保证每段有完整功能，再把长条余量切成合理开间。最后一格吸收厘米取整差。
    const empty=rows.filter(s=>!s.items.length).length;
    if(empty+rooms.length>24)return;
    let available=24-rooms.length-empty;
    for(const s of rows.sort((a,b)=>b.free-a.free)){
      const d=s.depth*g.step;
      const min=Math.ceil(Math.max(d/2.3,req.doorWidthCm+62,req.rules.minWidthCm+req.rules.wallCm+2,212)/g.step);
      const preferred=kind==='shop'?1.32:kind==='home'?1.01:kind==='hall'?1.15:1;
      let n=Math.min(Math.floor(s.free/min),Math.max(s.free>=min?1:0,cm(s.free/(preferred*s.depth))));
      if(!s.items.length)n=Math.max(1,n);
      n=Math.min(n,available+Number(!s.items.length));
      available-=n-Number(!s.items.length);
      const extra=s.free;
      for(let i=0;i<n;i++){
        const cells=cm(extra*(i+1)/n)-cm(extra*i/n);
        const r=nextExtra(kind,d,cells*g.step,more++,used);
        s.items.push({r,cells});s.free-=cells;
      }
      if(!s.items.length)return;
      while(s.free>0){
        const t=s.items.reduce((a,b)=>a.cells/a.r.areaM2<b.cells/b.r.areaM2?a:b);
        t.cells++;s.free--;
      }
      const dir=g.center[0]>(s.x+s.X)/2;
      const order=t=>{
        const cat=role(t.r.name);
        return cat==='front'?0:cat==='social'?1:/卫生|茶水/.test(t.r.name)?2:cat==='private'?3:4;
      };
      s.items.sort((a,b)=>order(a)-order(b)||(reverse?-1:1)*(a.r.index-b.r.index));
      if(dir)s.items.reverse();
      // 入口位于本段中部时，访客功能沿入口侧摆放。
      const front=s.items.filter(t=>role(t.r.name)==='front');
      if(front.length&&g.center[0]>s.x&&g.center[0]<s.X){
        const rest=s.items.filter(t=>!front.includes(t));
        let cut=0,err=Infinity,q=s.x+sum(front.map(t=>t.cells))/2;
        for(let k=0;k<=rest.length;k++){if(Math.abs(q-g.center[0])<err){err=Math.abs(q-g.center[0]);cut=k;}q+=rest[k]?.cells||0;}
        rest.splice(cut,0,...front);s.items=rest;
      }
    }
    const boxes=[];
    for(const s of rows){
      let x=s.x;
      for(const {r,cells} of s.items){
        const b={x,X:x+cells,y:s.y,Y:s.Y,top:s.top,room:r};
        if(cells*g.step<req.doorWidthCm+36||Math.max(cells/s.depth,s.depth/cells)>2.92)return;
        boxes.push(b);x+=cells;
      }
    }
    return {boxes,more};
  }

  // 公共动线按半走道宽膨胀障碍物。连通检查保留所有楼梯、电梯和首层入口，
  // 再从同一棵寻路树回溯每扇门，给平面图画共用的实际路径。
  function circulation(g,groups,req){
    const mask=g.free.slice();
    for(const b of groups)paint(g,mask,b,g.pad);
    const reached=flood(g,mask);
    if(g.anchors.some(k=>!reached[k]))return;
    // 未分配区域同样必须可从入口到达。仅忽略栅格量化后不足 1 平方米的角点。
    let isolated=0;
    for(let k=0;k<mask.length;k++)if(!mask[k]&&!reached[k]&&++isolated*g.step*g.step>10000)return;
    for(const b of groups){
      b.k=null;
      const row=b.top?b.y-g.pad-1:b.Y+g.pad;
      const inset=(req.doorWidthCm/2+24)/g.step;
      const start=b.x+inset,end=b.X-inset;
      if(end<start||row<0||row>=g.h)return;
      const preferred=b.doorAt??(g.center[0]<(b.x+b.X)/2?start:end);
      let error=Infinity;
      for(let ix=Math.floor(start);ix<=Math.floor(end);ix++){
        const k=row*g.w+ix;
        if(!reached[k])continue;
        const offset=clamp(ix+.5,start,end);
        const near=Math.abs(offset-preferred);
        const m=(req.doorWidthCm/2+4)/g.step,d=Math.ceil(100/g.step);
        const lo=b.top?b.y-d:b.Y,hi=b.top?b.y:b.Y+d;
        if(near>=error||g.clearance(Math.floor(offset-m),lo,Math.ceil(offset+m),hi))continue;
        b.door=offset;b.k=k;error=near;
      }
      if(!Number.isInteger(b.k)||error*g.step>b.doorLimit)return;
    }
    return reached;
  }
  function paths(g,reached,boxes){
    const {w,h,anchors}=g,queue=[anchors[0]],parent=new Int32Array(w*h).fill(-1);
    parent[queue[0]]=queue[0];
    for(let i=0;i<queue.length;i++){
      const k=queue[i];
      for(const j of [k-1,k+1,k-w,k+w])if(reached[j]&&parent[j]===-1&&Math.abs(k%w-j%w)<=1){
        parent[j]=k;queue.push(j);
      }
    }
    const xy=k=>g.world(k%w+.5,Math.floor(k/w)+.5);
    return [...boxes.map(b=>({k:b.k,at:g.world(b.door,b.top?b.y:b.Y)})),...anchors.slice(1).map(k=>({k}))].map(({k,at})=>{
      const line=at?[at,xy(k)]:[xy(k)];
      let last;
      while(k!==parent[k]&&parent[k]>=0){
        const d=parent[k]-k;
        if(d===last)line.pop();
        k=parent[k];line.push(xy(k));last=d;
      }
      return line;
    });
  }
  // 输出共墙，每条墙只有一份数据。入户门和内门沿隔墙轴线定位。
  // 退进侧的空白如果能再接一个完整房间，从同一排的端墙向楼梯下方或侧翼补齐。
  function returnBay(g,boxes,req,kind){
    if(sum(boxes.map(b=>b.suite?.slices.length||1))>=24)return;
    const bays=[];
    for(const b of boxes){
      if(b.y!==0&&b.Y!==g.h)continue;
      for(const [x,X] of [[0,b.x],[b.X,g.w]]){
        const width=(X-x)*g.step;
        if(width<310||width>1350)continue;
        for(let d=b.Y-b.y-2;d*g.step>=Math.max(285,width/2.1);d--){
          const y=b.top?g.h-d:0,Y=y+d;
          if(g.test(x,y,X,Y))continue;
          if(boxes.some(k=>Math.min(k.X,X)>Math.max(k.x,x)&&Math.min(k.Y,Y)>Math.max(k.y,y)))break;
          const room={name:({home:'住户会客厅',work:'多功能会议室',shop:'展示厅',hall:'等候室'})[kind],added:true};
          const extra={x,X,y,Y,top:b.top,room,tail:true};
          if(circulation(g,[...boxes,extra],req)){
            bays.push(extra);break;
          }
        }
      }
    }
    return bays.sort((a,b)=>(b.X-b.x)*(b.Y-b.y)-(a.X-a.x)*(a.Y-a.y))[0];
  }
  function drawLayout(g,boxes,req,ctx){
    const rooms=[],walls=[],seen=new Map(),counts=new Map(),goals=[];
    let doorId=0,tail=false;
    function wall(a,b,opening){
      const key=[a.join(','),b.join(',')].sort().join('|');
      let w=seen.get(key);
      if(!w&&!opening&&tail&&walls.some(v=>{
        const edge=P.frame(v),[x,y]=edge.local(a),[X,Y]=edge.local(b);
        return Math.abs(y)<1.2&&Math.abs(Y)<1.2&&Math.min(x,X)>=-1&&Math.max(x,X)<=edge.length+1;
      }))return;
      if(!w){
        w={id:'w'+(walls.length+1),a,b,thicknessCm:req.rules.wallCm,doors:[]};
        seen.set(key,w);walls.push(w);
      }
      if(opening){
        const {pt,width=req.doorWidthCm,swing=1}=opening;
        const offsetCm=cm(P.frame(w).local(pt)[0]),sign=String(w.a)===String(a)?1:-1;
        w.doors.push({id:'d'+(++doorId),offsetCm,widthCm:width,heightCm:210,
          hinge:offsetCm<=P.distance(a,b)/2?'left':'right',swing:swing*sign});
      }
    }
    function annotate(r,ring){
      let name=r.name;
      const n=(counts.get(name)||0)+1;counts.set(name,n);
      if(n>1||boxes.filter(b=>b.room?.name===name).length>1)name+=' '+n;
      const rid='r'+(rooms.length+1);
      rooms.push({id:rid,name,ring});goals.push({...r,id:rid});
    }
    for(const b of boxes){
      tail=b.tail;
      if(b.suite){suiteGeometry(g,b,req,wall,annotate);continue;}
      const {x,y,X,Y,top,room}=b;
      const ring=[g.world(x,y),g.world(X,y),g.world(X,Y),g.world(x,Y)];
      annotate(room,ring);
      for(let j=0;j<4;j++)
        wall(ring[j],ring[(j+1)%4],j===(top?0:2)?{pt:g.world(b.door,top?y:Y)}:null);
    }
    return {walls,rooms,goals};
  }
  // 与 CityPlan.assemble 保持一致，四厘米厚的门扇固定在开启位置。
  // 沿每个门洞两侧各 47 cm 扫过 Pawn 胶囊，特别检查相对开门的紧凑套内过道。
  function doorConflicts(level){
    const items=level.walls.flatMap(w=>{
      const f=P.frame(w);
      return w.doors.map(d=>({id:w.id+'/'+d.id,f,d,q:w.thicknessCm/2,
        center:f.at(d.offsetCm,0),hinge:d.offsetCm+(d.hinge==='left'?-1:1)*(d.widthCm/2+2)}));
    });
    const bad=[];
    for(const a of items)for(const b of items){
      if(a===b||P.distance(a.center,b.center)>2*b.d.widthCm+120)continue;
      const [x,y]=b.f.local(a.f.at(a.d.offsetCm,-47)),[X,Y]=b.f.local(a.f.at(a.d.offsetCm,47));
      for(let t=0;t<=24;t++){
        const u=x+(X-x)*t/24,v=(y+(Y-y)*t/24)*b.d.swing;
        if(Math.hypot(Math.max(0,Math.abs(u-b.hinge)-2),Math.max(0,b.q+2-v,v-b.q-b.d.widthCm))<35){
          bad.push([a.id,b.id]);break;
        }
      }
    }
    return bad;
  }
  function evaluate(ctx,q,req,requested,total,kind,title,lines,mode){
    const rule=req.rules;
    if(mode==='brief')for(const w of q.walls)w.thicknessCm=rule.wallCm;
    const fixed=P.joinExterior({floor:ctx.floor,walls:q.walls,rooms:q.rooms},ctx);
    const level=P.checkLevel(fixed.level,ctx);
    if(!level.walls.length||doorConflicts(level).length)return;
    const rows=level.rooms.map((room,i)=>{
      const goal=q.goals[i],p=room.ring;
      const span=p.map((a,k)=>P.distance(a,p[(k+1)%p.length]));
      const exposed=(a,b)=>ctx.edges?.some(e=>{
        const [x,y]=e.local(a),[X,Y]=e.local(b);
        return Math.max(Math.abs(y),Math.abs(Y))<=35&&Math.min(e.length,Math.max(x,X))-Math.max(0,Math.min(x,X))>=90;
      });
      const edge=p.some((a,k)=>exposed(a,p[(k+1)%p.length]));
      const a=(span[0]+span[2])/2-rule.wallCm,b=(span[1]+span[3])/2-rule.wallCm;
      const usable=p.length===4?Math.max(0,a)*Math.max(0,b):P.area(p);
      return {id:room.id,name:room.name,area:P.area(p)/10000,net:usable/10000,goal:goal.added?null:goal.areaM2,
        width:Math.min(...span)-rule.wallCm,aspect:Math.min(a,b)/Math.max(a,b),added:!!goal.added,window:!!goal.window,edge};
    });
    const needs=rows.filter(z=>!z.added),light=needs.filter(t=>t.window);
    if(needs.length!==requested)return;
    const cover=sum(rows.map(t=>t.area))/total;
    if(cover>1.005)return;
    const deviation=sum(needs.map(z=>Math.abs(Math.log(z.net/z.goal))))/needs.length;
    const daylight=light.filter(z=>z.edge).length;
    const fit=cm(100*Math.exp(-deviation)),shape=cm(100*sum(rows.map(r=>r.aspect))/rows.length);
    if(rows.some(t=>t.width<rule.minWidthCm-.01))return;
    if(rule.requireFacade&&rows.some(t=>t.window&&!t.edge))return;
    if(rule.areaTolerance&&needs.some(t=>Math.abs(t.net/t.goal-1)*100>rule.areaTolerance))return;
    // 显示测得的分项，不把外墙接触等同实际日照或建筑合规性。
    const rank=fit*rule.areaWeight*.006+Math.min(cover,.82)*62+rule.lightWeight*.5*(light.length?daylight/light.length:1)+shape*rule.shapeWeight*.004;
    const notes=[...req.notes,...(q.notes||[])];
    if(rows.length>needs.length)notes.push('整层补入 '+(rows.length-needs.length)+' 个空间，清单中以 ＋ 标出。');
    if(light.length>daylight)notes.push((light.length-daylight)+' 间有靠窗需求的房间未临外墙。');
    const off=needs.filter(t=>Math.abs(t.net/t.goal-1)>.25);
    if(off.length)notes.push('估算净面积偏差超过 25%　'+off.map(t=>t.name+' '+t.net.toFixed(1)+' / '+t.goal+'㎡').join('，'));
    return {title,kind,mode,level,rows,lines,notes,rank,merged:fixed.merged,
      metrics:{total,cover,fit,shape,daylight,lit:light.length,requested,extra:rows.length-requested,passage:req.corridorCm,
        doors:sum(level.walls.map(w=>w.doors.length))}};
  }
  function options(ctx,brief,settings={}){
    const req=C.parse(brief);
    req.rules=rulesFor(settings.rules);
    const rule=req.rules;
    const clearance=req.corridorCm+Math.max(0,rule.wallCm-12);
    must(ctx?.allowed!==false&&ctx?.regions?.length,'请先开放楼层，并设置可到达的楼梯或入口。');
    must(!(ctx.top-ctx.base<218),'楼层净高无法容纳 2.1 米高的门。');
    const rooms=req.rooms.flatMap(t=>Array.from({length:t.count},()=>({...t}))).map((t,index)=>({...t,index}));
    const kind=Object.hasOwn(presets,settings.kind)?settings.kind:kindFor(rooms);
    const total=sum(ctx.regions.map(r=>P.area(r.ringsCm[0])-sum(r.ringsCm.slice(1).map(P.area))))/10000;
    const results=[],keys=new Set(),limit=clamp(settings.limit||3,1,8);
    const take=q=>{
      if(!q)return;
      const key=JSON.stringify(q.level.rooms.map(r=>r.ring));
      if(!keys.has(key)){keys.add(key);results.push(q);}
    };
    if(settings.mode!=='brief'){
      for(const region of ctx.regions){
        const frame=frameFor(region,ctx);
        for(const f of [frame,rotate(frame)]){
          const g=grid(f,clearance);if(!g)continue;
          if(rule.direction==='long'&&g.w<g.h||rule.direction==='cross'&&g.w>=g.h)continue;
          // 核心筒旁不留狭缝，尤其侧开楼梯比电梯更靠外时，两者之间须可绕行。
          g.reserve=g.solid.map(poly=>{
            const xs=poly.map(p=>(p[0]-g.x0)/g.step),ys=poly.map(p=>(p[1]-g.y0)/g.step);
            return {x:Math.floor(Math.min(...xs))-g.pad*2-1,X:Math.ceil(Math.max(...xs))+g.pad*2+1,
              y:Math.floor(Math.min(...ys))-2*g.pad-1,Y:Math.ceil(Math.max(...ys))+g.pad*2+1};
          }).filter(r=>r.x>-g.w&&r.X<2*g.w);
          const attempts=profiles(g,kind,req).sort((a,b)=>b.area-a.area);
          for(const plan of attempts){
            if(plan.area/total<.34)continue;
            for(const reverse of [false,true]){
              const suite=kind==='home'&&suiteLayout(g,plan,rooms,req,reverse);
              if(rule.units&&(!suite||suite.boxes.length!==rule.units))continue;
              const b=suite||allocate(g,plan,rooms,req,kind,reverse);
              if(!b)continue;
              let reached=circulation(g,b.boxes,req);if(!reached)continue;
              if(g.reserve.length){
                const tail=returnBay(g,b.boxes,req,kind);
                if(tail)b.boxes.push(tail);
                reached=circulation(g,b.boxes,req);if(!reached)continue;
              }
              const q=drawLayout(g,b.boxes,req,ctx);
              const title=b.title||((g.w<g.h?'纵向':'')+plan.title);
              let row;
              try{row=evaluate(ctx,q,req,rooms.length,total,kind,title,[], 'floor');}catch(err){continue;}
              if(!row)continue;
              row.lines=paths(g,reached,b.boxes);
              if(b.title)row.rank+=42;
              if(b.boxes.some(q=>q.tail))row.rank+=4;
              take(row);
            }
          }
        }
      }
    }
    if(!results.length&&!rule.units&&rule.direction==='auto'){
      // 零散凹面或明确要求按清单时可逐间排入。任何漏房的结果都不能作为完成方案。
      for(let v=0;v<(settings.mode==='brief'?Math.min(8,limit+1):2)&&results.length<limit;v++){
        const q=C.generate(ctx,{...req,corridorCm:clearance},{variant:v});
        if(q.rooms.length!==rooms.length)continue;
        try{
          const out=evaluate(ctx,{...q,goals:rooms},req,rooms.length,total,kind,'按清单 · '+id(v),[],'brief');
          if(out&&settings.mode!=='brief'){
            out.title='局部布置 · '+id(v);
            out.notes.unshift('此轮廓未匹配整层范式，当前为局部方案。请核对剩余区域。');
          }
          take(out);
        }catch(err){continue;}
      }
    }
    must(results.length,'无可用方案。请检查 '+rooms.length+' 间房的最小净宽、面积容差、临墙和通行要求。原平面已保留。');
    results.sort((a,b)=>b.rank-a.rank);
    if(results.some(q=>q.title.includes('套内')||q.title==='独立入户'))
      return results.filter(q=>q.title.includes('套内')||q.title==='独立入户').slice(0,limit);
    const best=results[0].rank;
    const first=results.filter((r,i)=>r.rank>=best-19&&results.findIndex(q=>q.title===r.title)===i);
    return [...first,...results.filter(r=>!first.includes(r))].slice(0,limit);
  }
  // 住宅以套为单位布置。公廊只连接入户门，卧室、厨房和卫生间从套内过道进入。
  // 进深足够时将厨卫收至内侧，留出连续的外墙给客厅及卧室。
  function suiteLayout(g,plan,rooms,req,reverse){
    if(rooms.length<3||rooms.length>10||rooms.length*plan.bands.length>24||!rooms.some(r=>/卧/.test(r.name)))return;
    const boxes=[],step=g.step;
    const hall=Math.max(req.corridorCm+req.rules.wallCm+10,req.doorWidthCm+54),maxCount=Math.floor(24/rooms.length);
    const service=rooms.filter(r=>role(r.name)==='service'&&!r.window);
    const widthOf=(r,d)=>Math.max(req.doorWidthCm+55,role(r.name)==='service'?165:/客厅/.test(r.name)?335:268,r.areaM2*10000/(d-12)+12);
    const rows=[];
    for(const s of plan.bands){
      if(s.inner)return;
      const D=s.depth*step;
      if(D<hall+270||D>1000)return;
      const deep=service.length===2&&D>=hall+508;
      const back=deep?rooms.filter(r=>!service.includes(r)):rooms.slice();
      if(!back.length)return;
      const rowD=deep?clamp((D-hall)*.63,320,D-hall-190):D-hall;
      const minimum=sum(back.map(r=>Math.max(req.doorWidthCm+52,role(r.name)==='service'?158:245)));
      const preferred=sum(back.map(r=>widthOf(r,rowD)));
      const W=s.length*step;
      if(W<minimum)return;
      rows.push({s,rowD,back,deep,preferred,minimum,count:1,W});
    }
    while(sum(rows.map(r=>r.count))<(req.rules.units||maxCount)){
      const next=rows.filter(r=>r.W/(r.count+1)>=r.minimum&&(req.rules.units||r.W/r.preferred>r.count+.43))
        .sort((a,b)=>b.W/b.count/b.preferred-a.W/a.count/a.preferred)[0];
      if(!next)break;
      next.count++;
    }
    for(const {s,rowD,back,deep,count} of rows.sort((a,b)=>span(g,a.s)-span(g,b.s))){
      for(let i=0;i<count;i++){
        const x=s.x+cm(s.length*i/count),X=s.x+cm(s.length*(i+1)/count);
        const length=(X-x)*step,D=s.depth*step,wants=back.map(r=>widthOf(r,rowD)),unit=boxes.length;
        const gap=Math.max(req.corridorCm+44,req.doorWidthCm+80),foyer=D-rowD;
        const cut=Math.min(410,clamp((length-gap)*.5,185,length-185-gap)),right=Math.min(285,cut);
        if(deep&&cut<180)return;
        const slices=[];
        let u=0;
        for(let j=0;j<back.length;j++){
          const v=cm(length*sum(wants.slice(0,j+1))/sum(wants));
          if(v-u<Math.max(req.doorWidthCm+48,role(back[j].name)==='service'?150:231)||v-u>rowD*2.62)return;
          slices.push({r:back[j],a:u,b:v,y:foyer,Y:D});u=v;
        }
        if(deep){
          slices.push({r:service[0],a:0,b:cut,y:0,Y:foyer-hall},{r:service[1],a:length-right,b:length,y:0,Y:foyer-hall});
          if(cut/(foyer-hall)>2.92)return;
          // 剩余的入口侧空间构成户内玄关。保留入户门开启和到各内门的连续净宽。
          if(cut+gap/2>length/2)return;
        }
        if(Boolean(req.rules.mirror&&i%2)!==reverse)for(const part of slices)[part.a,part.b]=[length-part.b,length-part.a];
        // 浅户型没有独立玄关，入户门靠端墙开，避免完全开启的门扇截断套内横向走道。
        const inset=(req.doorWidthCm/2+24)/step;
        const doorAt=deep?(x+X)/2:(Boolean(req.rules.mirror&&i%2)!==reverse?X-inset:x+inset);
        boxes.push({x,X,y:s.y,Y:s.Y,top:s.top,doorAt,doorLimit:deep?18:14,
          suite:{slices,unit}});
      }
    }
    return {boxes,title:boxes.length===1?'独立入户':boxes.length+' 户 · 套内分区'};
  }
  function suiteGeometry(g,b,req,wall,annotate){
    const {slices,unit}=b.suite,W=(b.X-b.x)*g.step,D=(b.Y-b.y)*g.step,sg=b.top?1:-1;
    const at=(u,v)=>g.world(b.x+u/g.step,(b.top?b.y:b.Y)+sg*v/g.step);
    wall(at(0,0),at(W,0),{pt:at((b.door-b.x)*g.step,0),swing:sg});
    wall(at(0,D),at(W,D));
    for(const x of [0,W])wall(at(x,0),at(x,D));
    for(const {r,a,b:end,y,Y} of slices){
      const z=y===0?Y:y;
      const name=(unit+1)+'户 '+r.name;
      const ring=[at(a,y),at(end,y),at(end,Y),at(a,Y)];
      annotate({...r,name,added:unit>0},sg===1?ring:ring.reverse());
      wall(at(a,z),at(end,z),{pt:at(a+Math.min((end-a)/2,req.doorWidthCm/2+40),z),swing:y===0?-sg:sg});
      for(const u of [a,end])if(u>0&&u<W)wall(at(u,y),at(u,Y));
    }
  }
  return Object.freeze({presets,role,color,options,kindFor,defaults,rulesFor,doorConflicts});
});
