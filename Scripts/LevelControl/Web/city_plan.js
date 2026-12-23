/* 建筑局部厘米坐标。楼层平面、功能布局、草案与 UE 共用一张隔墙表。 */
(function(root,factory){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const api=factory(node?require('./city_access.js'):root.CityAccess,
                    node?require('./city_footprint.js'):root.CityFootprint);
  if(node)module.exports=api;else root.CityPlan=api;
})(typeof window==='undefined'?null:window,function(A,L){
  'use strict';
  const fmt=n=>Math.round(n*1000)/1000;
  const finishes=Object.freeze({
    plaster:{name:'石膏',color:'#DFD9CC',periodCm:240},
    oak:{name:'橡木',color:'#B78255',periodCm:180},
    walnut:{name:'胡桃木',color:'#785139',periodCm:180},
    stone:{name:'石材',color:'#B2A695',periodCm:240},
    concrete:{name:'清水混凝土',color:'#B5BABF',periodCm:300},
    brick:{name:'红砖',color:'#996D57',periodCm:320},
    metal:{name:'金属板',color:'#7B8890',periodCm:240}
  });
  const validId=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,19}$/.test(x);
  const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(x=>integer(x,-30000,30000));
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?
    '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
  function signature(plan){
    if(!plan)return '';
    let hash=2166136261;
    for(const b of new TextEncoder().encode(canonical(plan)))hash=Math.imul(hash^b,16777619)>>>0;
    return '|plan='+hash.toString(16).padStart(8,'0');
  }
  const level=(plan,f)=>plan?.levels.find(s=>s.floor===f)||{floor:f,walls:[],rooms:[]};
  function update(plan,next){
    const levels=(plan?.levels||[]).filter(s=>s.floor!==next.floor);
    if(next.walls.length||next.rooms.some(r=>r.zone))levels.push(next);
    return levels.length?{version:1,levels:levels.sort((a,b)=>a.floor-b.floor)}:undefined;
  }
  const frame=w=>{
    const {a,b}=w,length=distance(a,b),angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
    return {...A.frame(...a,angle),length};
  };
  const area=ring=>Math.abs(ring.reduce((v,p,i)=>v+p[0]*ring[(i+1)%ring.length][1]-p[1]*ring[(i+1)%ring.length][0],0))/2;
  function overlaps(a,b){
    for(const ring of [a,b])for(let i=0;i<ring.length;i++){
      const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length],dx=u-x,dy=v-y;
      if(Math.hypot(dx,dy)<1e-6)continue;
      const dot=([s,t])=>t*dx-s*dy,pa=a.map(dot),pb=b.map(dot);
      if(Math.max(...pa)<=Math.min(...pb)+.01||Math.max(...pb)<=Math.min(...pa)+.01)return false;
    }
    return true;
  }
  function inRegion(pt,region){
    return A.inside(pt,region.ringsCm[0])&&!region.ringsCm.slice(1).some(r=>A.inside(pt,r));
  }
  // 全段检查，包括端点均落在楼板上但中间越过凹口或天井的情况。
  function within(poly,regions){
    return regions.some(g=>{
      if(!poly.every(p=>inRegion(p,g)))return false;
      for(const ring of g.ringsCm){
        for(let i=0;i<ring.length;i++){
          const a=ring[i],b=ring[(i+1)%ring.length];
          if(A.inside(a,poly))return false;
          const x=b[0]-a[0],y=b[1]-a[1];
          for(let j=0;j<poly.length;j++){
            const c=poly[j],d=poly[(j+1)%poly.length],u=d[0]-c[0],v=d[1]-c[1],det=x*v-y*u;
            if(Math.abs(det)<1e-8)continue;
            const dx=c[0]-a[0],dy=c[1]-a[1],t=(dx*v-dy*u)/det,s=(dx*y-dy*x)/det;
            if(t>=0&&t<=1&&s>=0&&s<=1)return false;
          }
        }
      }
      return true;
    });
  }
  function context(state,f,model){
    const {params:p,mass:m,access,fit}=state,site=m?L.massFrame(m):fit?L.frame(fit):null;
    const walk=m?A.plan(site,p,access||A.blank(p)):null;
    const layer=m?A.regionFor(m,f):null;
    const front=site?L.frontage(site,0):null;
    const recess=['arcade','both'].includes(p.recess)?p.recessCm:0;
    const angle=site?.edge.angle||0;
    const entry=front?front.at(p.entryOffsetCm,recess):[p.entryOffsetCm,-p.depthCm/2+recess];
    const footprint=model?.footprints?.[0];
    const regions=layer?.regions||(footprint?[{ringsCm:[footprint]}]:[]);
    const open=(f===1||walk?.open(f))&&p.priority==='P1'&&p.interior!=='facade'&&!m?.authored;
    const active=open?regions.filter((_,i)=>!walk||walk.open(f,i)):[];
    const keepouts=[],cores=[],gates=[],solids=[];
    if(f===1){
      const w=Math.max(85,p.entryWidthCm/2+5);
      keepouts.push(walk?.keep||A.rect(A.frame(...entry,angle),-w,0,w,204));
      if(recess){
        const band=A.rect(A.frame(...entry,angle),-30000,-recess-4000,30000,0);
        keepouts.push(band);solids.push(band);
      }
      gates.push(A.frame(...entry,angle).at(0,100));
    }
    for(const core of walk?.cores||[]){
      if(f<core.low||f>core.high)continue;
      cores.push(core);keepouts.push(core.expanded);
      if(core.stops.includes(f)){
        keepouts.push(core.front);
        gates.push(core.front.reduce((a,b)=>[a[0]+b[0]/4,a[1]+b[1]/4],[0,0]));
      }
    }
    const z0=m?m.levelsCm[f-1]:f===1?0:p.groundCm+(f-2)*p.floorCm;
    const z1=m?m.levelsCm[f]:p.groundCm+(f-1)*p.floorCm;
    const base=fmt(z0+(f===1?3:18)),top=fmt(z1-((layer?layer.toFloor:p.floors)===f?16:0));
    const edges=exteriorEdges(active,f===1&&recess?A.frame(...entry,angle):null);
    return {floor:f,regions:active,all:regions,keepouts,entry:f===1?entry:gates[0]||entry,angle,base,top,cores,gates,solids:solids.concat(cores.map(c=>c.expanded)),targets:gates,edges,
            allowed:!!active.length,issues:walk?.issues||[]};
  }
  // 轮廓按楼层提取，包含天井。首层有柱廊时，房间边界是退进后的真实店面。
  function exteriorEdges(regions,front){
    const result=[];
    for(const region of regions)for(let i=0;i<region.ringsCm.length;i++){
      let ring=region.ringsCm[i];
      if(front){
        const points=ring.map(p=>front.local(p));ring=[];
        for(let j=0;j<points.length;j++){
          const [x,y]=points[j],[u,v]=points[(j+1)%points.length];
          if(y>=0)ring.push(front.at(x,y));
          if((y<0)!==(v<0))ring.push(front.at(x-y*(u-x)/(v-y),0));
        }
      }
      const sign=(ring.reduce((s,[x,y],j)=>s+x*ring[(j+1)%ring.length][1]-y*ring[(j+1)%ring.length][0],0)>0?1:-1)*(i?-1:1);
      for(let j=0;j<ring.length;j++){
        const a=ring[j],b=ring[(j+1)%ring.length],g=frame({a,b});
        if(g.length>1)result.push({...g,sign});
      }
    }
    return result;
  }
  // 80 cm 是贴边识别带。外皮只有一套，窗洞与玻璃仍归原外立面所有。
  const joinBand=80;
  function parallelEdge(w,edges){
    const len=distance(w.a,w.b);
    if(len<1)return;
    return edges.find(e=>{
      const [a,y]=e.local(w.a),[b,z]=e.local(w.b);
      return Math.min(a,b)>=-2&&Math.max(a,b)<=e.length+2&&
        Math.min(y*e.sign,z*e.sign)>=-6&&Math.max(Math.abs(y),Math.abs(z))<=joinBand&&
        Math.abs(y-z)<=Math.max(2,len*.12);
    });
  }
  function dock(p,other,edges,half){
    const len=distance(p,other);if(len<1)return p;
    let best=Infinity,point=p;
    for(const e of edges){
      const [x,y]=e.local(p),[u,v]=e.local(other),d=y*e.sign,n=(v-y)*e.sign/len;
      if(n<.35||d < -6||d>joinBand)continue;
      // 玻璃内面在距外轮廓 9 cm 处。斜接时让整个端面都留在轮廓内。
      const inset=Math.max(8,2+half*Math.abs(u-x)/len);
      if(Math.abs(d-inset)<=.8&&x>=0&&x<=e.length)return p;
      const along=(d-inset)/n,hit=x-along*(u-x)/len;
      if(hit<-.5||hit>e.length+.5||Math.abs(along)>Math.min(best,112))continue;
      best=Math.abs(along);point=e.at(hit,e.sign*inset).map(Math.round);
    }
    return point;
  }
  function joinExterior(l,ctx){
    const edges=ctx.edges||exteriorEdges(ctx.regions),walls=[],moved=new Map(),removed=new Map();
    let joined=0;
    for(const w of l.walls){
      const edge=parallelEdge(w,edges);
      if(!edge)continue;
      must(!w.doors.length,'隔墙 '+w.id+' 靠近外墙，不能合并带门的墙。请先移门，建筑入口在「门窗」中设置。');
      removed.set(w.id,edge);
    }
    for(const w of l.walls){
      if(removed.has(w.id))continue;
      const a=dock(w.a,w.b,edges,w.thicknessCm/2),b=dock(w.b,w.a,edges,w.thicknessCm/2);
      const changed=distance(a,w.a)+distance(b,w.b);
      if(!changed){walls.push(w);continue;}
      if(distance(a,w.a)){moved.set(String(w.a),a);joined++;}
      if(distance(b,w.b)){moved.set(String(w.b),b);joined++;}
      // 将起点延伸量补到门距上，避免移动已放置的门。
      const shift=Math.round(frame({a,b}).local(w.a)[0]);
      walls.push({...w,a,b,doors:w.doors.map(d=>({...d,offsetCm:d.offsetCm+shift}))});
    }
    const rooms=l.rooms.map(r=>r.zone?r:({...r,ring:r.ring.map((p,i)=>{
      if(moved.has(String(p)))return moved.get(String(p));
      // 转角处两条相邻边都由外墙提供时，分区填色延伸至转角。
      const near=[-1,1].map(step=>parallelEdge({a:p,b:r.ring[(i+step+r.ring.length)%r.ring.length]},edges));
      if(!near[0]||!near[1]||near[0]===near[1])return p;
      const [a,b]=near;
      const vertex=[a.at(0,0),a.at(a.length,0)].find(q=>distance(q,p)<120&&Math.abs(b.local(q)[1])<1);
      if(!vertex)return p;
      return vertex.map((v,j)=>Math.round(v+Math.sign(p[j]-v)*8));
    })}));
    return {level:{...l,walls,rooms},merged:removed.size,joined};
  }
  function shape(w){
    const g=frame(w),q=w.thicknessCm/2;
    return A.rect(g,0,-q,g.length,q);
  }
  // 保护门口两侧的通行带及门扇开启后的位置。后加入的井道也要遵守已画的门。
  function clearance(g,d,q){
    const a=d.offsetCm-d.widthCm/2,b=a+d.widthCm,x=d.hinge==='left'?a-2:b+2;
    const p=d.swing*(q+d.widthCm),s=d.swing*(q+1);
    return [A.rect(g,a,-q-92,b,q+92),A.rect(g,x-3,Math.min(s,p),x+3,Math.max(s,p))];
  }
  function wallConflict(core,plan,floors,m){
    if(!plan)return '';
    const c=A.dimensions(m,core,floors);
    for(const s of plan.levels){
      if(s.floor<c.low||s.floor>c.high)continue;
      if(s.rooms.some(r=>overlaps(r.ring,c.expanded)))return s.floor+'F 的房间会被井道或前室占用。';
      for(const w of s.walls){
        const poly=shape(w);
        if(overlaps(c.expanded,poly)||c.stops.includes(s.floor)&&overlaps(c.front,poly))
          return s.floor+'F 的隔墙 '+w.id+' 与井道、前室或门前空间冲突。';
        if(w.doors.some(d=>clearance(frame(w),d,w.thicknessCm/2).some(r=>overlaps(c.expanded,r))))
          return s.floor+'F 的房门 '+w.id+' 前方需要留出通行位置。';
      }
    }
    return '';
  }
  const newId=(prefix,items)=>{let i=1;while(items.some(w=>w.id===prefix+i))i++;return prefix+i;};
  function checkLevel(s,ctx){
    must(ctx.allowed,'第 '+s.floor+' 层尚未开放，请先在通行页设置可进楼层和连接。');
    must(Array.isArray(s.walls)&&s.walls.length<=128&&Array.isArray(s.rooms)&&s.rooms.length<=24,'单层最多 128 段墙、24 个房间。');
    const ids=new Set(),all=[],doors=[];
    for(const w of s.walls){
      must(w&&validId(w.id)&&!ids.has(w.id)&&point(w.a)&&point(w.b)&&integer(w.thicknessCm,8,40)
        &&Array.isArray(w.doors)&&w.doors.length<=8&&[undefined,true,false].includes(w.glazed),'隔墙编号、端点或墙厚无效。');
      must((w.finish===undefined||Object.hasOwn(finishes,w.finish))&&(w.tint===undefined||/^#[0-9A-F]{6}$/.test(w.tint)),'请选用有效的墙面材料和六位色号。');
      ids.add(w.id);
      const g=frame(w),len=g.length,q=w.thicknessCm/2,rect=shape(w);
      must(len>=40,'墙段至少 0.40 m。');
      must(within(rect,ctx.regions),'隔墙 '+w.id+' 越出可用楼面或穿过天井。');
      must(!ctx.keepouts.some(poly=>overlaps(poly,rect)),'隔墙 '+w.id+' 占用主入口、楼梯、电梯或前室净空。');
      for(const r of all){
        const [x0,y0]=g.local(r.w.a),[x1,y1]=g.local(r.w.b);
        must(!(Math.max(Math.abs(y0),Math.abs(y1))<.95&&Math.min(len,Math.max(x0,x1))-Math.max(0,Math.min(x0,x1))>1),
          '存在共线重叠的墙段，请从已有端点续画。');
      }
      all.push({w,rect});
      const did=new Set();let end=0;
      must(!w.glazed||!w.doors.length,'玻璃隔断需先改为实墙再开门。');
      for(const d of [...w.doors].sort((a,b)=>a.offsetCm-b.offsetCm)){
        must(validId(d.id)&&!did.has(d.id)&&integer(d.widthCm,85,260)&&integer(d.heightCm,190,320)&&
          integer(d.offsetCm,0,40000)&&['left','right'].includes(d.hinge)&&[1,-1].includes(d.swing),'门净宽 0.85–2.60 m，净高 1.90–3.20 m，请检查门的位置和开启方向。');
        did.add(d.id);
        must(d.heightCm<=ctx.top-ctx.base-8,'门洞过高，请在上方保留至少 8 cm。');
        const left=d.offsetCm-d.widthCm/2,right=left+d.widthCm;
        must(left-end>=12-.01&&right<=len-12+.01,'门洞距墙端和相邻门洞至少留 12 cm。');
        end=right;
        const [path,leaf]=clearance(g,d,q);
        must(!(ctx.solids||[]).some(poly=>overlaps(poly,path)||overlaps(poly,leaf)),'房门 '+w.id+' 被楼梯、电梯、前室或柱廊遮挡。');
        must(within(leaf,ctx.regions),'门扇打开后会穿出外墙，请调整门位或开启方向。');
        doors.push({id:w.id,poly:A.rect(g,left,-q-35,right,q+35),leaf});
      }
    }
    for(const d of doors)must(!all.some(o=>o.w.id!==d.id&&(overlaps(o.rect,d.poly)||overlaps(o.rect,d.leaf))),'门洞或打开的门扇被另一段墙遮挡。');
    for(const r of s.rooms){
      must(validId(r.id)&&!ids.has(r.id)&&typeof r.name==='string'&&r.name.trim().length&&r.name.length<=28&&!/[<>\x00-\x1f]/.test(r.name)
        &&Array.isArray(r.ring)&&r.ring.length>=3&&r.ring.length<=16&&r.ring.every(point)&&area(r.ring)>100,'房间注记无效。');
      if(r.zone!==undefined){
        must(['stone','wood','soft','outline'].includes(r.zone)&&r.ring.length===4,'灰空间铺地或矩形轮廓无效。');
        const [a,b,c,d]=r.ring,g=frame({a,b}),[x,y]=g.local(c);
        must(g.length>=50&&Math.abs(y)>=50&&Math.abs(x-g.length)<=3&&distance(g.at(0,y),d)<=3,'灰空间需为矩形，短边不小于 0.50 m。');
        must(within(r.ring,ctx.regions)&&!ctx.solids.some(p=>overlaps(p,r.ring)),'灰空间「'+r.name+'」越过楼板或覆盖井道。');
        must(!all.some(t=>overlaps(t.rect,r.ring)),'灰空间与隔墙重叠。');
        must(!s.rooms.some(t=>t!==r&&overlaps(t.ring,r.ring)),'灰空间「'+r.name+'」与其他分区重叠。');
      }
      ids.add(r.id);
    }
    return s;
  }
  // 端点接外墙或接在另一墙中段时由现有墙体封闭。转角共用一根包角，直线拼接不另加盖板。
  function termination(w,atEnd,l,ctx){
    const point=atEnd?w.b:w.a,q=w.thicknessCm/2;
    if(ctx.edges.some(e=>{
      const [x,y]=e.local(point);return x>=-1&&x<=e.length+1&&Math.abs(y)<=q+20;
    }))return;
    let corner=0;
    for(const other of l.walls){
      if(w===other)continue;
      const ref=frame(other),[x,y]=ref.local(point);
      if(Math.abs(y)>other.thicknessCm/2+1||x < -1||x>ref.length+1)continue;
      const angle=(ref.yaw-frame(w).yaw)*Math.PI/180;
      if(Math.min(x,ref.length-x)>1||Math.abs(Math.sin(angle))<.04||other.id<w.id)return;
      corner=Math.max(corner,w.thicknessCm,other.thicknessCm);
    }
    const span=corner?corner+.9:w.thicknessCm/6;
    const offset=corner?0:span/2-.15;
    return {span,width:(corner||w.thicknessCm)+1,offset};
  }
  function assemble(plan,state,model){
    if(!plan)return;
    must(plan.version===1&&Array.isArray(plan.levels)&&plan.levels.length>=1&&plan.levels.length<=40,'室内平面版本无效。');
    let prev=0;const rows=[];
    for(const s of plan.levels){
      must(integer(s.floor,prev+1,state.params.floors)&&(s.walls.length||s.rooms.some(r=>r.zone)),'楼层重复、超出楼层或空白。');
      const ctx=context(state,s.floor,model);
      checkLevel(s,ctx);prev=s.floor;
      const z=ctx.base,h=ctx.top-z;
      // 灰空间使用非碰撞饰面，原楼板承载通行，虚线仅在平面图中显示。
      for(const r of s.rooms){
        if(!r.zone||r.zone==='outline')continue;
        const [a,b,c]=r.ring;
        rows.push(['main/f'+s.floor+'/plan/'+r.id+'/finish','zone_'+r.zone,'box',
          ...[(a[0]+c[0])/2,(a[1]+c[1])/2,z+.15,distance(a,b),distance(b,c),.3,frame({a,b}).yaw].map(fmt),s.floor,false]);
      }
      for(const w of s.walls){
        const g=frame(w),q=w.thicknessCm/2,id='main/f'+s.floor+'/plan/'+w.id+'/';
        const kind=w.finish||'plaster',material='ip_'+kind+'_'+(w.tint||finishes[kind].color).slice(1);
        function box(key,role,x0,x1,y0,y1,a,b,hit=false){
          if(x1-x0<.1||b-a<.1)return;
          const [x,y]=g.at((x0+x1)/2,(y0+y1)/2);
          rows.push([id+key,role,'box',...[x,y,z+(a+b)/2,x1-x0,y1-y0,b-a,g.yaw].map(fmt),s.floor,hit]);
        }
        const solid=(i,l,r)=>{
          box('wall'+i,material,l,r,-q,q,0,h,true);
          for(const sign of [-1,1])box('base'+i+(sign<0?'a':'b'),'ip_trim',l+.15,r-.15,sign*q+(sign<0?-1.3:0),sign*q+(sign>0?1.3:0),0,10);
        };
        if(w.glazed){
          const len=g.length;
          box('sill','base',0,len,-q,q,0,70,true);
          box('head',material,0,len,-q,q,h-26,h,true);
          box(state.access?'real/partition':'partition','glass',0,len,-2,2,70,h-26,true);
          const bays=Math.max(1,Math.ceil(len/165));
          for(let k=0;k<=bays;k++){
            const x=2+(len-4)*k/bays;
            box('post'+k,'frame',x-2,x+2,-q,q,70,h-26);
          }
          continue;
        }
        for(const side of [-1,1]){
          box(side<0?'crownA':'crownB','ip_trim',.15,g.length-.15,side*q+(side<0?-.9:0),side*q+(side>0?.9:0),h-6,h-.1);
          const cap=termination(w,side>0,s,ctx);
          if(!cap)continue;
          const t=side>0?g.length+cap.offset:-cap.offset;
          box(side>0?'endB':'endA','ip_trim',t-cap.span/2,t+cap.span/2,-cap.width/2,cap.width/2,.1,h-.1);
        }
        let l=0,i=0;
        for(const d of [...w.doors].sort((a,b)=>a.offsetCm-b.offsetCm)){
          const k=d.id+'/',a=d.offsetCm-d.widthCm/2,b=a+d.widthCm,top=d.heightCm;
          solid(i++,l,a-4);l=b+4;
          box(k+'over',material,a-4,b+4,-q,q,top+4,h,true);
          box(k+'left','ip_trim',a-4,a,-q-1,q+1,0,top,true);
          box(k+'right','ip_trim',b,b+4,-q-1,q+1,0,top,true);
          box(k+'cap','ip_trim',a-4,b+4,-q-1,q+1,top,top+4,true);
          // 门扇固定在打开位置。实体门洞净宽不含两侧框，角色沿净宽通行。
          const x=d.hinge==='left'?a-2:b+2,side=d.swing;
          const edge=side*(q+2),end=side*(q+2+d.widthCm-2);
          box(k+'leaf','door',x-2,x+2,Math.min(edge,end),Math.max(edge,end),1,top-1,true);
          box(k+'handle','trim',x-5,x+5,end-side*10-2,end-side*10+2,96,108);
          if(state.params.facadeFinish==='street'){
            // 门楣嵌灯与门把手底座共用既有材质，不新增逐门动态光源。
            box(k+'lamp','light',a+6,b-6,-q-1.3,q+1.3,top+2,top+3.4);
            box(k+'plate','frame',x-2.6,x+2.6,end-side*10-3,end-side*10+3,91,113);
            box(k+'lever','trim',x-5.2,x+5.2,Math.min(end-side*10,end-side*23),Math.max(end-side*10,end-side*23),100,103);
          }
        }
        solid(i,l,g.length);
      }
    }
    // 自定义平面取代默认接待区摆设，保留首层门槛、真实外门和建筑本体。
    if(plan.levels[0].floor===1)
      model.parts=model.parts.filter(r=>!/^main\/f1\/priority\/(?:shop|lobby)\//.test(r[0]));
    must(model.parts.length+rows.length<=12000,'室内和外立面合计超过 12,000 个构件，请缩减开间或隔墙。');
    model.parts.push(...rows);model.plan=plan;
  }
  return Object.freeze({finishes,context,level,update,assemble,checkLevel,joinExterior,wallConflict,signature,frame,area,shape,overlaps,distance,newId,within});
});
