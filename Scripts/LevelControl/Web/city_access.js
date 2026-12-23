/* P1 层间通行。所有坐标均为建筑局部厘米，朝向 0° 时井口朝向 -Y。
 * 核心筒连续穿过楼板，停靠层单独开门。中间的封闭楼层只保留筒内通道。 */
(function(root,fn){
  'use strict';
  const api=fn(typeof module!=='undefined'&&module.exports?require('./city_footprint.js'):root.CityFootprint);
  if(root)root.CityAccess=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window,function(lots){
  'use strict';
  const round=x=>Math.round(x*1000)/1000, deg=a=>a*Math.PI/180;
  const floorZ=(m,f)=>round(m.levelsCm[f-1]+(f===1?3:18));
  const regionFor=(m,f)=>m.tiers.find(t=>t.fromFloor<=f&&f<=t.toFloor);
  const name=c=>c.kind==='stairs'?'楼梯':'电梯';
  const blank=p=>({version:1,openFloors:p.interior==='facade'?[]:[1],cores:[]});
  // 旧图纸完全沿用原算法。仅在用户改了细部后生成 spec，所有长度均用整数厘米。
  const stairDefaults={flights:2,widthCm:155,treadCm:28,riseCm:17,landingCm:165,
    doorSide:'front',doorWidthCm:200,doorOffsetCm:0};
  const shared={vestibuleCm:0,vestibuleSide:'front',vestibuleDoorCm:120,vestibuleOffsetCm:0};
  const settings=c=>{
    const opts={...shared,...(c.kind==='stairs'?stairDefaults:{}),skipFloors:[],...c.spec};
    if(c.kind==='stairs'&&opts.doorSide!=='front'&&c.spec?.doorWidthCm==null)
      opts.doorWidthCm=Math.min(120,opts.landingCm-20);
    return opts;
  };
  const limits={flights:[1,3],widthCm:[105,220],treadCm:[24,38],riseCm:[14,19],landingCm:[125,280],
    doorWidthCm:[90,220],doorOffsetCm:[-600,600],vestibuleCm:[0,500],vestibuleDoorCm:[90,220],
    vestibuleOffsetCm:[-600,600]};
  function checkSpec(c){
    if(!('spec' in c))return;
    const s=c.spec;
    if(!s||typeof s!=='object'||Array.isArray(s))throw Error('楼梯或电梯的细部参数格式有误。');
    for(const [key,val] of Object.entries(s)){
      if(key==='skipFloors'){
        if(!Array.isArray(val)||val.length>40||
          !val.every((n,i)=>Number.isInteger(n)&&n>=c.fromFloor&&n<=c.toFloor&&(!i||n>val[i-1])))
          throw Error('跳过的站点须在服务范围内，且按楼层递增。');
        continue;
      }
      if(!Object.hasOwn(shared,key)&&!(c.kind==='stairs'&&Object.hasOwn(stairDefaults,key)))
        throw Error('该通行设施不支持参数 '+key+'。');
      if(key.endsWith('Side')){
        if(!['front','left','right'].includes(val))throw Error('门应开在正面、左侧或右侧。');
      }else{
        const [lo,hi]=limits[key];
        if(!Number.isInteger(val)||val<lo||val>hi)throw Error('请核对楼梯间或前室尺寸，输入值超出可用范围。');
      }
    }
    if(s.vestibuleCm&&s.vestibuleCm<160)throw Error('前室进深至少需要 1.6 m。');
    if(s.vestibuleCm&&s.doorSide&&s.doorSide!=='front')throw Error('带前室时内门应通向正面前室，请改用前室侧门。');
  }
  const specKey=c=>c.spec?','+JSON.stringify(c.spec,Object.keys(c.spec).sort()):'';
  function signature(a){
    return a?'|access=1:'+a.openFloors.join(',')+':'+a.cores.map(c=>
      [c.id,c.kind,c.xCm,c.yCm,c.yawDegrees,c.fromFloor,c.toFloor].join(',')+specKey(c)).join(';'):'';
  }
  function check(m,p,a){
    const floor=n=>Number.isInteger(n)&&n>=1&&n<=p.floors;
    if(!m||p.priority!=='P1'||a?.version!==1||!Array.isArray(a.openFloors)||!Array.isArray(a.cores)||
      a.cores.length>12||!a.openFloors.every((f,i)=>floor(f)&&(!i||f>a.openFloors[i-1]))||
      (p.interior!=='facade')!==(a.openFloors[0]===1)||(!a.openFloors.length&&a.cores.length))
      throw Error('通行楼层无效。开放上层时，须在首层保留可进入的大堂或商铺。');
    const ids=new Set();
    for(const c of a.cores){
      if(!c||typeof c.id!=='string'||!/^[a-z][a-z0-9_-]{0,23}$/.test(c.id)||ids.has(c.id)||
        !['stairs','lift'].includes(c.kind)||![c.xCm,c.yCm,c.yawDegrees].every(v=>Number.isInteger(v)&&Math.abs(v)<=15000)||
        Math.abs(c.yawDegrees)>180||!floor(c.fromFloor)||!floor(c.toFloor)||c.toFloor<=c.fromFloor)
        throw Error('请核对楼梯或电梯的编号、坐标、朝向与楼层范围。');
      ids.add(c.id);
      checkSpec(c);
      if(c.spec){
        const q=dimensions(m,c,a.openFloors),fail=doorError(q);
        if(fail)throw Error(fail);
      }
    }
  }
  function frame(x,y,yaw){
    const r=deg(yaw),u=Math.cos(r),v=Math.sin(r);
    return {x,y,yaw,u,v,at:(i,j)=>[x+u*i-v*j,y+v*i+u*j],
      local:([a,b])=>[u*(a-x)+v*(b-y),u*(b-y)-v*(a-x)]};
  }
  const rect=(f,x0,y0,x1,y1)=>[f.at(x0,y0),f.at(x1,y0),f.at(x1,y1),f.at(x0,y1)];
  function inside([x,y],points){
    let flag=false;
    for(let i=0,k=points.length-1;i<points.length;k=i++){
      const [u,v]=points[k],[s,t]=points[i];
      if((v>y)!==(t>y)&&x<u+(s-u)*(y-v)/(t-v))flag=!flag;
    }
    return flag;
  }
  function touches(a,b){
    for(const pts of [a,b]){
      for(let i=0;i<pts.length;i++){
        const [x,y]=pts[i],[u,v]=pts[(i+1)%pts.length],dx=u-x,dy=v-y;
        if(dx*dx+dy*dy<1e-10)continue;
        const dot=([s,t])=>dx*t-dy*s;
        const p=a.map(dot),q=b.map(dot);
        if(Math.max(...p)<=Math.min(...q)+1e-7||Math.max(...q)<=Math.min(...p)+1e-7)return false;
      }
    }
    return true;
  }
  // 线段裁剪覆盖凹角和完全包在矩形内的天井，不能只对四角作点包含检查。
  function hitsWall(f,bounds,e){
    const [x,y]=f.local([e.x,e.y]);
    const k=e.u*f.u+e.v*f.v,j=e.v*f.u-e.u*f.v;
    let lo=0,hi=e.len;
    for(const [v,d,l,r] of [[x,k,bounds[0],bounds[2]],[y,j,bounds[1],bounds[3]]]){
      if(Math.abs(d)<1e-9){if(v<l||v>r)return false;continue;}
      const a=(l-v)/d,b=(r-v)/d;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return false;
    }
    return true;
  }
  function doorError(q){
    const {opts:s,w}=q;
    if(!q.lift){
      const span=s.doorSide==='front'?2*w-20:s.landingCm;
      if(Math.abs(s.doorOffsetCm)+s.doorWidthCm/2>span/2-10)
        return '楼梯门超出平台，请收窄门洞或减小偏移。门边需留 10 cm。';
    }
    if(s.vestibuleCm){
      const span=s.vestibuleSide==='front'?2*w-20:s.vestibuleCm-10;
      if(Math.abs(s.vestibuleOffsetCm)+s.vestibuleDoorCm/2>span/2-10)
        return '前室门超过墙边，请减小门洞或偏移，或增加前室进深。';
    }
    return '';
  }
  function dimensions(m,c,open){
    const opts=settings(c),stops=open.filter(n=>n>=c.fromFloor&&n<=c.toFloor&&!opts.skipFloors.includes(n));
    const low=stops[0]??c.fromFloor,high=stops.at(-1)??c.toFloor;
    const lift=c.kind==='lift';
    const {flights=2,widthCm=155,treadCm=28,riseCm=17,landingCm=165,vestibuleCm:v}=opts;
    // 井道各层共用一条踏步投影，以最高层段控制最大步高。防止上下跑在小层高处相交。
    let steps=c.spec?5:7;
    for(let i=low;i<high;i++)steps=Math.max(steps,Math.ceil((floorZ(m,i+1)-floorZ(m,i))/(flights*riseCm)-1e-7));
    const run=(steps-1)*treadCm;
    const width=lift?260:2*widthCm+20+(flights===3?run:10);
    const depth=lift?260:20+landingCm+run+(flights===3?widthCm:landingCm),w=width/2,d=depth/2;
    const f=frame(c.xCm,c.yCm,c.yawDegrees);
    const start=-d+(c.spec?10+landingCm:180),end=start+run;
    const inner={side:opts.doorSide||'front',width:lift?140:opts.doorWidthCm,
      t:lift?0:(opts.doorSide==='front'?0:-d+10+landingCm/2)+opts.doorOffsetCm};
    const outer=v?{side:opts.vestibuleSide,width:opts.vestibuleDoorCm,
      t:(opts.vestibuleSide==='front'?0:-d-(v-10)/2)+opts.vestibuleOffsetCm}:inner;
    const {side,t}=outer,b=c.spec?Math.max(90,outer.width/2+10):95,frontY=-d-v;
    const exit=side==='front'?[t-b,frontY-140,t+b,frontY]:side==='left'?[-w-140,t-b,-w,t+b]:[w,t-b,w+140,t+b];
    return {...c,...f,stops,low,high,width,depth,w,d,steps,lift,run,start,end,opts,inner,outer,
      hull:rect(f,-w,-d,w,d),front:rect(f,...exit),exit,
      expanded:rect(f,-w-12,frontY-12,w+12,d+12),zones:new Map()};
  }
  function context(site,p){
    const front=lots.frontage(site,0),[x,y]=front.at(p.entryOffsetCm,0);
    const entry=frame(x,y,site.edge.angle);
    const court=lots.courtPassage(site,front,p.entryOffsetCm);
    const reach=court?Math.hypot(...entry.local(court.face.at(court.t,0))):204;
    const margin=Math.max(85,p.entryWidthCm/2+5);
    return {site,entry,keep:rect(entry,-margin,0,margin,reach)};
  }
  function locate(ctx,shape,others){
    const {site,keep}=ctx, {w,d,low,high,stops}=shape;
    if(stops.length<2)return '所选范围内至少需要两个开放楼层。';
    if(low===1&&touches(shape.expanded,keep))return '挡住首层主入口或通往内院的通道。';
    for(const other of others){
      if(other.id===shape.id||other.high<low||high<other.low)continue;
      if(touches(shape.expanded,other.expanded)||touches(shape.expanded,other.front)||touches(shape.front,other.expanded))
        return '与已有'+name(other)+'或门前净空重叠。';
    }
    const visited=new Map();
    for(let n=low;n<=high;n++){
      const layer=n===1?site:site.sections.find(s=>s.toFloor>=n),stop=stops.includes(n);
      const key=layer===site?'base':String(layer.fromFloor);
      if(!visited.has(key)){
        const i=layer.regions.findIndex(g=>inside([shape.x,shape.y],g.ringsCm[0])&&
          !g.ringsCm.slice(1).some(h=>inside([shape.x,shape.y],h)));
        if(i<0||layer.faces.some(e=>hitsWall(shape,[-w-24,-d-24-shape.opts.vestibuleCm,w+24,d+24],e)))
          return '第 '+n+' 层越过退台、外墙或天井，请移到各层重叠区。';
        visited.set(key,i);
      }
      shape.zones.set(n,visited.get(key));
      if(stop&&!visited.has(key+'door')){
        const [x0,y0,x1,y1]=shape.exit;
        if(layer.faces.some(e=>hitsWall(shape,[x0-20,y0-20,x1+20,y1+20],e)))
          return '第 '+n+' 层门前没有 1.4 m 通行空间，请旋转或移动。';
        visited.set(key+'door',1);
      }
    }
    return '';
  }
  function plan(site,p,input){
    const a=input||blank(p),m=site.mass;
    check(m,p,a);
    const ctx=context(site,p),cores=[],issues=[],reached=new Set(['1/'+site.edge.regionIndex]);
    for(const c of a.cores){
      const shape=dimensions(m,c,a.openFloors),error=locate(ctx,shape,cores);
      if(error){issues.push(name(c)+' '+(cores.length+1)+' · '+error);continue;}
      cores.push(shape);
    }
    const node=(c,n)=>n+'/'+c.zones.get(n);
    for(let pass=0;pass<cores.length;pass++){
      const old=reached.size;
      for(const c of cores)if(c.stops.some(n=>reached.has(node(c,n))))
        for(const n of c.stops)reached.add(node(c,n));
      if(old===reached.size)break;
    }
    for(const c of cores)if(!reached.has(node(c,c.low)))issues.push(name(c)+'与临街入口不连通，请在同一翼设置换乘层。');
    const missing=a.openFloors.filter(f=>f>1&&!cores.some(c=>c.stops.includes(f)&&reached.has(node(c,f))));
    if(missing.length)issues.push('第 '+missing.join('、')+' 层尚未连通，请在平面中放置楼梯或电梯。');
    // 只开放与入口连通的楼翼。其它楼翼仍保留内衬和视差片。
    const open=(f,i)=>a.openFloors.includes(f)&&(i==null||reached.has(f+'/'+i));
    const shadow=[];
    for(const n of a.openFloors)for(let i=0;i<regionFor(m,n).regions.length;i++)
      if(!open(n,i))shadow.push([n,i]);
    return {cores,issues,missing,shadow,open,openFloors:a.openFloors,keep:ctx.keep,entry:ctx.entry};
  }
  // 推荐位置优先使入口朝向连续的楼内空间。先按跨层公共矩形缩小搜索，再精确核对每一段外墙。
  function suggest(site,p,a,c,conflict=null){
    check(site.mass,p,a);
    check(site.mass,p,{...a,cores:[c]});
    const ctx=context(site,p),m=site.mass,others=plan(site,p,a).cores.filter(i=>i.id!==c.id);
    const sample=dimensions(m,c,a.openFloors);
    if(sample.stops.length<2)throw Error('请先选择首层和至少一个开放上层。');
    let bounds=[[-8000,-8000,8000,8000]];
    for(const s of site.sections.filter(t=>t.toFloor>=sample.low&&t.fromFloor<=sample.high)){
      const next=[];
      for(const region of s.regions){
        const xy=region.ringsCm[0],xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]);
        for(const b of bounds){
          const l=Math.max(b[0],Math.min(...xs)),r=Math.min(b[2],Math.max(...xs));
          const u=Math.max(b[1],Math.min(...ys)),v=Math.min(b[3],Math.max(...ys));
          const sx=sample.width,sy=sample.depth+sample.opts.vestibuleCm;
          if(Math.min(r-l,v-u)>=Math.min(sx,sy)+48&&Math.max(r-l,v-u)>=Math.max(sx,sy)+48)next.push([l,u,r,v]);
        }
      }
      bounds=next.slice(0,48);
    }
    const options=[];
    for(const b of bounds){
      const inset=Math.min(sample.w,sample.d)+24,xmin=b[0]+inset,ymin=b[1]+inset,xmax=b[2]-inset,ymax=b[3]-inset;
      const step=Math.max(50,Math.ceil(Math.max(xmax-xmin,ymax-ymin)/42/10)*10);
      const xs=[(xmin+xmax)/2],ys=[(ymin+ymax)/2];
      for(let x=xmin+8;x<xmax;x+=step)xs.push(x);
      for(let y=ymin+8;y<ymax;y+=step)ys.push(y);
      for(const x of xs)for(const y of ys){
        const d=Math.hypot(x-ctx.entry.x,y-ctx.entry.y), side=Math.min(x-xmin,xmax-x,ymax-ymin);
        const cost=.18*d+Math.abs(side-96)+.6*Math.max(0,650-d);
        options.push([cost,Math.round(x/5)*5,Math.round(y/5)*5]);
      }
    }
    options.sort((a,b)=>a[0]-b[0]);
    for(const [,xCm,yCm] of options.slice(0,6000)){
      for(const yawDegrees of [...new Set([c.yawDegrees,0,90,-90,180])]){
        const item={...c,xCm,yCm,yawDegrees},shape=dimensions(m,item,a.openFloors);
        if(!locate(ctx,shape,others)&&(shape.low>1||site.edge.regionIndex===shape.zones.get(1))&&
           !(conflict&&conflict(item)))return item;
      }
    }
    throw Error('没有找到贯通所选楼层的合适位置。可调小服务范围，在退台处分段换乘。');
  }
  function clip(poly,k,sign,limit){
    const positive=[],negative=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],a=p[k]*sign-limit,b=q[k]*sign-limit;
      if(a>=-1e-7)positive.push(p);
      if(a<=1e-7)negative.push(p);
      if(a*b<0&&Math.min(Math.abs(a),Math.abs(b))>1e-7){
        const x=p.map((v,j)=>v+(q[j]-v)*a/(a-b));
        positive.push(x);negative.push(x);
      }
    }
    return [positive,negative];
  }
  // 从每个凸分片减井道矩形。逐半平面输出外侧碎片，其余部分继续切，避免叠板。
  function subtract(poly,c){
    if(!touches(poly,c.hull))return [poly];
    let rest=poly.map(c.local);
    const out=[];
    for(const [k,sign,r] of [[0,1,c.w],[0,-1,c.w],[1,1,c.d],[1,-1,c.d]]){
      const [outer,inner]=clip(rest,k,sign,r);
      if(outer.length>=3&&lots.area(outer)>.01)out.push(outer.map(p=>c.at(...p)));
      rest=inner;
      if(rest.length<3)break;
    }
    return out;
  }
  function slabs(section,cores,floor,roof=false){
    const cuts=cores.filter(c=>roof?floor>=c.low&&floor<c.high:floor>c.low&&floor<=c.high);
    if(!cuts.length)return section.floorParts;
    let polys=section.fillsCm;
    for(const c of cuts)polys=polys.flatMap(r=>subtract(r,c));
    return polys.flatMap(lots.floorPieces);
  }
  function furnish(rows,cores){
    if(!cores.some(c=>c.low===1))return;
    const removed=new Set();
    function group(key){
      const match=key.match(/^main\/f1\/priority\/(?:shop|lobby)\/((?:left|right|ceiling)\/[^/]+|[^/]+)/);
      return match?.[0];
    }
    for(const [key,,shape,x,y,,w,d,,yaw] of rows){
      const g=group(key);if(!g||removed.has(g))continue;
      const points=rect(frame(x,y,yaw),-w/2,-d/2,w/2,d/2);
      if(cores.some(c=>c.low===1&&(touches(points,c.expanded)||touches(points,c.front))))removed.add(g);
    }
    for(let i=rows.length-1;i>=0;i--)if(removed.has(group(rows[i][0])))rows.splice(i,1);
  }
  // 门洞在墙段上切分，整面墙、门楣和饰边共用切线坐标。前室建在实际停靠层的保留楼板上。
  function enclosure(c,open,h,ceiling,put){
    const {w,d,inner,outer,opts:s}=c,v=s.vestibuleCm;
    function wall(id,side,offset,a,b,door){
      const top=id.startsWith('vest')?ceiling:h;
      const panel=(key,role,l,r,y0,y1,z0,z1,hit=true)=>{
        if(side==='front')put(key,role,l,r,offset+y0,offset+y1,z0,z1,hit);
        else if(side==='left')put(key,role,-w+y0,-w+y1,l,r,z0,z1,hit);
        else put(key,role,w-y1,w-y0,l,r,z0,z1,hit);
      };
      if(!door||door.side!==side)return panel(id,'wall',a,b,0,10,0,top);
      const left=door.t-door.width/2,right=door.t+door.width/2;
      const prefix=id.startsWith('vest')?'vest':'';
      panel(prefix+'frontL','base',a,left,0,10,0,215);
      panel(prefix+'frontR','base',right,b,0,10,0,215);
      panel(prefix+'lintel','wall',a,b,0,10,215,top);
      panel(prefix+'revealL','trim',left-5,left,-2,0,0,Math.min(220,top),false);
      panel(prefix+'revealR','trim',right,right+5,-2,0,0,Math.min(220,top),false);
      if(top>=220)panel(prefix+'lamp','light',left,right,-3,0,216,220,false);
      panel(prefix+'sill','trim',left,right,-1,10,0,.4,false);
      if(!prefix&&c.lift){
        panel('plate','frame',right+15,right+36,-3,0,97,146,false);
        panel('call','accent',right+19,right+32,-4,-3,108,126,false);
      }
    }
    wall('left','left',0,-d,d,open&&inner);
    wall('right','right',0,-d,d,open&&inner);
    wall(open?'front':'closed','front',-d,-w+10,w-10,open&&inner);
    put('back','wall',-w+10,w-10,d-10,d,0,h);
    if(!open||!v)return;
    wall('vestLeft','left',0,-d-v+10,-d,outer);
    wall('vestRight','right',0,-d-v+10,-d,outer);
    wall('vestFront','front',-d-v,-w,w,outer);
    put('vestLamp','light',-w*.46,w*.46,-d-v/2-4,-d-v/2+4,ceiling-2,ceiling,false);
  }
  function stairs(c,f,h,put){
    const {w,d,steps,start,end,opts:s}=c,n=s.flights,b=s.widthCm,u=s.treadCm;
    const l=-w+10,r=w-10,mid=r-b;
    const straight=n===1,triple=n===3;
    const z1=h/n,rise=z1/steps;
    if(f!==c.low){
      put('landing','floor',l,r,-d+10,start,-18,0);
      if(straight){
        put('landingBack','floor',l,r,end,d-10,-18,0);
        put('passage','floor',mid,r,start,end,-18,0);
      }
    }
    if(f===c.high){
      // 终点平台只封闭向上开口，保留下跑和直梯的返廊。
      put('guard','rail',l,-mid,start,start+9,0,115);
      put('guardCap','trim',l,-mid,start-1,start+10,115,120,false);
      put('rail','rail',-mid,mid,start,end,0,115);
      if(triple)put('railBack','rail',-mid,mid,end,end+8,0,115);
      return;
    }
    if(f===c.low){
      if(straight)put('under','base',l,-mid,end-8,end,0,h-2*rise-8);
      else put('under','base',mid,r,start,start+8,0,h-2*rise-8);
    }
    put('spine','wall',-mid,mid,start,end,0,h);
    if(triple){
      put('landingBack','floor',l,-mid,end,d-10,z1-18,z1);
      put('landingRight','floor',mid,r,end,d-10,2*z1-18,2*z1);
    }else if(!straight)put('landingBack','floor',l,r,end,d-10,z1-18,z1);
    for(let i=0;i<steps-1;i++){
      const z=(i+1)*rise,ay=start+i*u,by=end-i*u,ax=-mid+i*u;
      put('up'+i,'floor',l,-mid,ay,ay+u,z-rise-8,z);
      if(triple)put('cross'+i,'floor',ax,ax+u,end,d-10,z1+z-rise-8,z1+z);
      if(!straight)put('return'+i,'floor',mid,r,by-u,by,h-z1+z-rise-8,h-z1+z);
      if(i%3===0){
        put('noseL'+i,'trim',l+4,-mid-4,ay-.8,ay,z-4,z,false);
        if(triple)put('noseB'+i,'trim',ax-.8,ax,end+4,d-14,z1+z-4,z1+z,false);
        if(!straight)put('noseR'+i,'trim',mid+4,r-4,by,by+.8,h-z1+z-4,h-z1+z,false);
      }
    }
    // 灯带偏置在后休息平台的墙面上，避免直梯的上一步穿入墙灯。
    if(!straight)put('turnLight','light',l+15,-mid-15,d-14,d-10,z1+105,z1+113,false);
    else put('passageLight','light',r-3,r,start+10,end-10,120,126,false);
  }
  // 以建筑局部坐标输出，可复用到室内编辑图层。仅 presentation，不包含用户提供的任意文本。
  function coreSVG(q,stroke,f,style={}){
    const {w,d,opts:s,start,end,steps}=q,stop=q.stops.includes(f),active=f>=q.low&&f<=q.high;
    const ink=style.ink||(q.lift?'#195675':'#252927'),fill=style.fill||(q.lift?'#cfeaf5':'#ffe324');
    const v=stop?s.vestibuleCm:0;
    const line=(segments,color=ink,width=stroke)=>'<path d="'+segments+'" fill="none" stroke="'+color+'" stroke-width="'+width+'"/>';
    const box=(x,y,dx,dy,bg,sw)=>'<rect x="'+x+'" y="'+y+'" width="'+dx+'" height="'+dy+'" fill="'+bg+'" stroke="'+ink+'" stroke-width="'+sw+'"/>';
    const poly=pts=>pts.map(([x,y])=>x+','+(-y)).join(' ');
    let out=stop?'<polygon points="'+poly(q.front)+'" fill="'+fill+'" opacity=".35"/>':'';
    out+='<g data-ca-shape="'+q.id+'" transform="translate('+q.x+' '+(-q.y)+') rotate('+(-q.yaw)+') scale(1,-1)" opacity="'+(active?1:.3)+'">';
    out+=box(-w,-d,2*w,2*d,fill,stroke*2);
    if(v)out+=box(-w,-d-v,2*w,v,'#edf5ee',stroke*2);
    if(q.lift)out+=line('M-90 -90L90 90M-90 90L90 -90',ink,stroke*1.6);
    else{
      const r=w-10,m=r-s.widthCm,mid=(m+r)/2,back=(end+d-10)/2;
      const a=start-s.landingCm*.5,one=s.flights===1,three=s.flights===3;
      let treads='';
      for(let i=0;i<steps;i++){
        const y=start+i*s.treadCm;
        treads+='M'+(-r)+' '+y+'H'+(-m);
        if(!one)treads+='M'+m+' '+y+'H'+r;
        if(three)treads+='M'+(-m+i*s.treadCm)+' '+end+'V'+(d-10);
      }
      out+=box(-m,start,2*m,end-start,ink,0)+line(treads,ink,Math.min(4,stroke));
      const arrow=one?'m-23 -38 23 38 23 -38':'H'+mid+'V'+a+'m-23 38 23-38 23 38';
      out+=line('M'+(-mid)+' '+a+'V'+back+arrow,ink,Math.min(9,stroke*2.3));
    }
    function gap(door,y,arrow){
      const x=door.side==='left'?-w:door.side==='right'?w:door.t;
      const angle=door.side==='front'?0:door.side==='left'?-90:90;
      const pos=angle?door.t:y;
      out+='<g transform="translate('+x+' '+pos+') rotate('+angle+')">'+
        line('M'+(-door.width/2)+' 0h'+door.width,'white',Math.max(stroke*3,9))+
        (arrow?'<path d="M-28 -44h56L0 -8Z" fill="'+ink+'"/>':'')+'</g>';
    }
    if(stop){
      gap(q.inner,-d,!v);
      if(v)gap(q.outer,-d-v,true);
    }
    if(style.picked)out+='<g stroke-dasharray="'+(stroke*5)+'">'+box(-w-15,-d-v-15,2*w+30,2*d+v+30,'none',stroke*1.5)+'</g>';
    return out+'</g>';
  }
  function assemble(m,c,f,add){
    if(f<c.low||f>c.high)return;
    const z=floorZ(m,f),top=f===c.high?m.levelsCm[f]-(regionFor(m,f).toFloor===f?16:0):floorZ(m,f+1);
    const h=top-z, {w,d,steps,stops,lift}=c,door=stops.includes(f),half=lift?70:100;
    const put=(id,role,x0,x1,y0,y1,z0,z1,hit=true)=>{
      const center=c.at((x0+x1)/2,(y0+y1)/2);
      add('access/'+c.id+'/'+id,role,'box',...center,z+(z0+z1)/2,x1-x0,y1-y0,z1-z0,c.yawDegrees,hit);
    };
    if(c.spec){
      enclosure(c,door,h,m.levelsCm[f]-(regionFor(m,f).toFloor===f?16:0)-z,put);
      if(!lift)stairs(c,f,h,put);
      return;
    }
    put('left','wall',-w,-w+10,-d,d,0,h);
    put('right','wall',w-10,w,-d,d,0,h);
    put('back','wall',-w+10,w-10,d-10,d,0,h);
    if(door){
      put('frontL','base',-w+10,-half,-d,-d+10,0,215);
      put('frontR','base',half,w-10,-d,-d+10,0,215);
      put('lintel','wall',-w+10,w-10,-d,-d+10,215,h);
      put('lamp','light',-half,half,-d-4,-d,217,222,false);
      for(const x of [-half-3,half+3])put(x<0?'revealL':'revealR','trim',x-3,x+3,-d-3,-d,0,215,false);
      put('plate','frame',half+15,half+36,-d-3,-d,97,146,false);
      put('call','accent',half+19,half+32,-d-4,-d-3,108,126,false);
    }else put('closed','wall',-w+10,w-10,-d,-d+10,0,h);
    if(lift)return;
    const start=-d+180,end=d-170;
    if(f!==c.low)put('landing','floor',-w,w,-d,start,-18,0);
    if(f===c.low)put('under','base',5,w-10,start,start+10,0,h/2);
    if(f===c.high){
      put('guard','rail',-w+10,7,start,start+9,0,115);
      put('guardCap','trim',-w+10,7,start-2,start+11,115,120,false);
      put('rail','rail',-5,5,start+9,end,0,115);
      return;
    }
    const mid=h/2,rise=mid/steps,unit=(end-start)/(steps-1);
    put('landingBack','floor',-w+10,w-10,end,d-10,mid-18,mid);
    put('spine','wall',-5,5,start,end,0,h);
    for(let i=0;i<steps-1;i++){
      const z0=(i+1)*rise,ay=start+i*unit,by=end-i*unit;
      put('up'+i,'floor',-w+10,-5,ay,ay+unit,z0-rise-8,z0);
      put('return'+i,'floor',5,w-10,by-unit,by,mid+z0-rise-8,mid+z0);
      if(i%3===0){
        put('noseL'+i,'trim',-w+14,-9,ay-.8,ay,z0-4,z0,false);
        put('noseR'+i,'trim',9,w-14,by,by+.8,mid+z0-4,mid+z0,false);
      }
    }
    put('turnLight','light',-95,95,d-14,d-10,mid+128,mid+136,false);
    put('stepLight','light',-75,75,-d+10,-d+14,Math.min(226,h-15),Math.min(230,h-11),false);
  }
  return Object.freeze({blank,check,signature,plan,dimensions,locate,context,suggest,regionFor,frame,rect,inside,floorZ,slabs,assemble,furnish,name,settings,limits,coreSVG});
});
