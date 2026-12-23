/* 逐层功能布局。接收中文条件或结构化房间表，仅在内存内求解，返回可继续画改的隔墙和门。 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.CityProgram=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const limit=24,thickness=12;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const clean=s=>s.replace(/\s+/g,'');
  const num=v=>Number(v.toFixed(2));
  // 默认净面积与功能分类仅用于游戏平面构图。相同房间可以在条件中分别指定面积与采光意向。
  const types=[
    ['主卧',16,'主卧室 主卧 主人房'],['次卧',12,'次卧室 次卧 客卧 客房'],
    ['卧室',13,'卧室 卧房 睡房'],['儿童房',12,'儿童房'],['书房',9,'书房 工作间'],
    ['客厅',24,'客厅 会客厅 起居室 起居厅'],['餐厅',13,'餐厅 餐区 用餐区'],['厨房',9,'厨房 厨房区'],
    ['卫生间',5,'卫生间 洗手间 淋浴间 浴室 厕所 主卫 客卫 独卫 卫浴间 卫浴'],
    ['储物间',5,'储藏室 储物间 储藏间 杂物间'],['衣帽间',6,'衣帽间 更衣室'],['洗衣房',6,'洗衣房 家政间'],
    ['办公室',15,'办公室 独立办公室 单人办公室 双人办公室 办公房'],['经理室',18,'经理室 总经理室 领导办公室 经理办公室'],
    ['开放办公区',38,'开放办公区 开放式办公区 办公区 开放办公室 工位区'],
    ['会议室',21,'会议室 会议厅 讨论室 洽谈室'],['茶水间',7,'茶水间 水吧台 水吧'],
    ['打印室',5,'复印室 打印室 文印室'],['档案室',8,'档案室 资料室'],['机房',8,'机房 设备间 设备房 电脑室'],
    ['前台',8,'前台 前台接待 接待台'],['接待室',12,'接待室 会客室'],['门厅',17,'门厅 大堂 接待厅 入口大厅 入户厅 前厅 玄关 大厅'],
    ['等候区',13,'等候区 等候室 等候厅 候客区'],['值班室',7,'保安室 值班室 门卫室'],
    ['休息室',13,'员工休息室 员工休息区 休息室'],['仓库',13,'仓储间 仓库 货仓 后仓 仓储区 库存间'],
    ['展厅',35,'展厅 展示厅 陈列室 展示区 陈列区 展区'],
    ['展销区',55,'展销区 展销厅 展卖区 展销'],['体验区',28,'体验区 互动区 互动体验区 体验厅'],['服务台',8,'服务台 咨询台 问询台'],
    ['库房',12,'库房'],['备货间',10,'备货间'],['休息区',20,'休息区 休闲区'],['洽谈区',18,'洽谈区'],
    ['营业厅',40,'营业厅 营业区 零售区 销售区 商铺 店铺 店面 商店 门店 卖场'],
    ['收银区',7,'收银台 收银区 收银室 收银'],['试衣间',4,'试衣间 试衣室'],['后厨',12,'后厨 备餐间 操作间'],
    ['咖啡厅',27,'咖啡厅 咖啡店 咖啡区'],['工作室',17,'工作室'],['清洁间',4,'清洁间 保洁间'],
    ['客房',15,'酒店客房 标准间'],['房间',12,'房间 独立房间']
  ];
  const aliases=new Map(types.flatMap(([name,,list])=>list.split(' ').map(x=>[x,name])));
  const defaults=new Map(types.map(([name,m])=>[name,m]));
  const names=[...aliases.keys()].sort((a,b)=>b.length-a.length).join('|');
  const bright=/卧|书房|儿童房|办公|经理|客厅|餐厅|会议|展厅|展销|体验|营业厅|工作室|咖啡厅|等候|接待室|客房|门厅/;
  const publicSpace=/客厅|门厅|前台|接待|展厅|等候|营业厅|收银|值班/;
  const presets=[
    [/住宅|公寓|住房|两居|居住|居家|家居|home|residen/i,'主卧、次卧、客厅、厨房、卫生间'],
    [/写字楼|办公|公司|工作区|office/i,'前台、2间办公室、会议室、茶水间'],
    [/商铺|商业|店铺|零售|商店|店面|商场|shop|retail|store/i,'展厅、收银区、仓库、员工休息室'],
    [/门厅|大堂|前厅|入口|接待|lobby|foyer/i,'门厅、值班室、等候区、卫生间']
  ];
  const zhNumber=s=>{
    if(s==='零')return s; // 保留“零售”语义
    const value=x=>'零一二三四五六七八九'.indexOf(x);
    if(s.includes('百')){
      const [a,b]=s.split('百');
      return String((a?value(a):1)*100+(b?Number(zhNumber(b.replace(/^零/,'')))||0:0));
    }
    if(s.includes('十')){
      const [a,b]=s.split('十');
      return String((a?value(a):1)*10+(b?value(b):0));
    }
    return [...s].map(value).join('');
  };
  function spec(input){
    const corridorCm=input.corridorCm??130,doorWidthCm=input.doorWidthCm??100;
    must(Number.isInteger(corridorCm)&&corridorCm>=90&&corridorCm<=500,'走道净宽应在 0.90 到 5.00 米之间。');
    must(Number.isInteger(doorWidthCm)&&doorWidthCm>=85&&doorWidthCm<=260,'门净宽应在 0.85 到 2.60 米之间。');
    must(Array.isArray(input.rooms)&&input.rooms.length>0,'请写出房间名称或用途，例如“2 间办公室、会议室 20 平米、茶水间”。');
    const notes=Array.isArray(input.notes)?input.notes.filter(n=>typeof n==='string').slice(0,12):[];
    let count=0;
    const rooms=input.rooms.map(item=>{
      const o=typeof item==='string'?{name:item}:item;
      must(o&&typeof o.name==='string'&&o.name.trim()&&o.name.length<=24&&!/[<>\x00-\x1f]/.test(o.name),'请检查功能房名称（1 至 24 字）。');
      const name=o.name.trim(),n=o.count??1,area=o.areaM2??defaults.get(aliases.get(name)||name)??12;
      must(Number.isInteger(n)&&n>=1&&n<=limit,'请检查「'+name+'」的房间数量。');
      must(Number.isFinite(area)&&area>=1&&area<=5000,'「'+name+'」的目标净面积应为 1 到 5000 ㎡。');
      must(o.window==null||typeof o.window==='boolean','靠窗条件请使用 true 或 false。');
      count+=n;
      return {name,count:n,areaM2:area,areaExplicit:o.areaExplicit===undefined?o.areaM2!=null:o.areaExplicit===true,window:o.window??bright.test(name)};
    });
    must(count<=limit,'一层最多安排 24 间房。请减少数量或分层布置。');
    return {rooms,corridorCm,doorWidthCm,notes};
  }
  function parse(value){
    if(value&&typeof value==='object'){
      if(Array.isArray(value))return spec({rooms:value});
      if(!value.rooms&&typeof value.type==='string')return spec({...parse(value.type),...value});
      return spec(value);
    }
    must(typeof value==='string'&&value.trim()&&value.length<=800,'请输入 1 至 800 字的功能条件。');
    let s=value.normalize('NFKC').replace(/[〇]/g,'零').replace(/两/g,'二').replace(/[零一二三四五六七八九十百]+/g,zhNumber);
    s=clean(s.replace(/[\r\n]/g,',')).replace(/(\d+)米(\d{1,2})(?!\d)/g,'$1.$2米');
    const notes=[],rooms=[],settings={};
    const preset=presets.find(([re])=>re.test(s));
    const allWindows=/(?:均|都|全部|所有房间)(?:要|需|尽量|优先)?(?:靠窗|临窗|采光)/.test(s);
    const width=(key,kind,v,unit)=>{
      const measure=Number(v),cm=Math.round(measure*(/cm|厘米|公分/i.test(unit)||(!unit&&measure>10)?1:100));
      if(settings[key]&&settings[key]!==cm)notes.push(kind+'有多个宽度要求，采用最后一项。');
      settings[key]=cm;
      return ',';
    };
    s=s.replace(/(走廊|走道|主通道|过道|通道|廊道|房门|门洞|门)(?:的|保持|留出|预留|净|宽|至少|度|为|约|不小于|大于|:|=)*(?:(\d+(?:\.\d+)?)(厘米|公分|cm|米|m)?)(?:宽)?/gi,
      (_,k,v,u)=>width(k.includes('门')?'doorWidthCm':'corridorCm',k,v,u))
      .replace(/(\d+(?:\.\d+)?)(厘米|公分|cm|米|m)(?:宽|的|净宽)*(走廊|走道|主通道|过道|通道|廊道|房门|门洞)/gi,
        (_,v,u,k)=>width(k.includes('门')?'doorWidthCm':'corridorCm',k,v,u));
    // 紧凑户型写法先展开，后续的“主卧靠窗”再覆盖对应房间的参数。
    let compact=false;
    s=s.replace(/(\d+)(室|居室|居|房|厅|厨|卫|卧)(?![生间厅室房卧])/g,(_,n,k)=>{
      compact=true;
      const kind={室:'卧室',卧:'卧室',房:'卧室',居:'卧室',居室:'卧室',厅:'客厅',厨:'厨房',卫:'卫生间'}[k];
      if(n==='0')return ',';
      if(kind==='客厅'&&n==='2')return ',客厅,餐厅,';
      return ','+n+'间'+kind+',';
    });
    const fields=s.split(/[,、;。+及和/|·！!]+/).filter(Boolean);
    const unknown=[];
    for(const piece of fields){
      const matches=[...piece.matchAll(new RegExp(names,'g'))];
      if(!matches.length){
        const size=piece.match(/^(?:每间|各|每个|均|净面积|面积)(?:约|为)?(\d+(?:\.\d+)?)(?:平方米|平米|平方|平|m2)$/i);
        if(size&&rooms.length){rooms.at(-1).areaM2=Number(size[1]);rooms.at(-1).areaExplicit=true;}
        else unknown.push(piece);
        continue;
      }
      let start=0;
      for(let i=0;i<matches.length;i++){
        const match=matches[i],key=match[0],name=aliases.get(key);
        let end=matches[i+1]?.index??piece.length;
        if(matches[i+1]){
          const nextCount=piece.slice(match.index+key.length,end).match(/\d+(?:间|个|处|套|座|间独立的|间独立)$/);
          if(nextCount)end-=nextCount[0].length;
        }
        const fragment=piece.slice(start,end);start=end;
        if(/(?:不要|不设|无须|不用|取消|不需要)/.test(fragment)){notes.push('已略过「'+key+'」。');continue;}
        let rest=fragment;
        const dims=rest.match(/(\d+(?:\.\d+)?)(?:平方米|平米|平方|平|m2)/i);
        if(dims)rest=rest.replace(dims[0],'');
        const count=rest.match(/(\d+)(?:间|个|处|套|座|房)/)||rest.match(/(?:x|×|\*)(\d+)/i)||
          rest.match(new RegExp('^(\\d+)(?='+key+')'))||rest.match(new RegExp('(?<='+key+')(\\d+)$'));
        const wall=/不靠窗|内侧|无窗|避开窗/.test(rest)?false:/靠窗|临窗|沿窗|朝窗|采光|落地窗/.test(rest)||allWindows?true:undefined;
        const qualifier=rest.replace(key,'');
        const factor=/超大|宽敞|大点|大些|大1点|大型|较大|大$/.test(qualifier)?1.4:
          /小型|紧凑|较小|小点|小$/.test(qualifier)?.72:1;
        const areaM2=dims?Number(dims[1]):num((defaults.get(name)||12)*factor);
        // 同一功能后跟材质要求是对已有区域的补充，避免在试排里多生成一间。
        if(!count&&!dims&&rooms.some(t=>t.name===name)&&/(?:铺设|用|换|改成|铺).{0,5}(?:木地板|石材|地坪|虚线)/.test(fragment))continue;
        const o={name,count:count?Number(count[1]):1,areaM2,areaExplicit:!!dims,window:wall??bright.test(name)};
        const prior=!count&&rooms.find(x=>
          (x.name===name&&(compact||wall!==undefined)) || (x.name==='卧室'&&['主卧','次卧'].includes(name)));
        if(prior){
          if(prior.name===name){
            if(dims||factor!==1){prior.areaM2=o.areaM2;prior.areaExplicit=!!dims;}
            if(wall!==undefined)prior.window=wall;
          }else if(prior.count>1){prior.count--;rooms.push(o);}
          else Object.assign(prior,o);
        }else if(!compact||!count||!rooms.some(r=>r.name===name&&r.count===o.count))rooms.push(o);
        rest=rest.replace(key,'');
        if(count)rest=rest.replace(count[0],'');
        unknown.push(rest);
      }
    }
    // 用途可以单独输入，也可只作为分组标题，不应平白多出一间商铺。
    if(rooms.length>1&&/^(?:门厅|商铺|办公室|营业厅|大堂|商店|店铺)[·:：]/.test(s))rooms.shift();
    const leftovers=unknown.map(x=>x.replace(/住宅|公寓|居住|商铺|商用|商业|办公楼|办公|零售|写字楼|小区|用途|功能|房型|布局|房屋|设计|请帮我|请|帮我|想要|我想|我|需要|生成|布置|安排|创建|设置|包含|规划|做|给我|有|留出|隔出|再|共|每间|每个|面积|大约|约|左右|净|各|不靠窗|靠窗|临窗|沿窗|朝窗|采光|落地窗|无窗|避开窗|窗边|内侧|均|都|全部|所有房间|优先|尽量|带|独立|的|为|要求|要|需|超大|宽敞|大点|大些|大1点|大型|较大|小型|紧凑|较小|小点|小$|大$|1个|1套|个|[=:()（）]/g,'')).filter(Boolean);
    if(leftovers.length)notes.push('未自动处理「'+[...new Set(leftovers)].join('、').slice(0,75)+'」，请在图上复核。');
    if((!rooms.length||rooms.length===1&&/^(?:商铺|商店|店铺|门厅|大堂|办公室)[,]*$/.test(s))&&preset){
      const presetSpec=spec({...parse(preset[1]),...settings});
      return {...presetSpec,notes:['按用途默认安排'+preset[1]+'。',...notes]};
    }
    return spec({rooms,notes,...settings});
  }


  // 取最长的外轮廓方向。正交角归到同一坐标系，旋转过的楼翼仍能沿自身立面排房。
  function frameFor(region,context){
    const polygon=region.ringsCm[0];
    let best=0,angle=0;
    for(let i=0;i<polygon.length;i++){
      const [x,y]=polygon[i],[a,b]=polygon[(i+1)%polygon.length],d=Math.hypot(a-x,b-y);
      if(d>best){best=d;angle=Math.atan2(b-y,a-x);}
    }
    const right=Math.PI/2;
    angle-=Math.round(angle/right)*right;
    const c=Math.cos(angle),s=Math.sin(angle);
    const local=([x,y])=>[c*x+s*y,c*y-s*x];
    const world=([u,v])=>[Math.round(c*u-s*v)||0,Math.round(c*v+s*u)||0];
    return {world,rings:region.ringsCm.map(poly=>poly.map(local)),entry:local(context.entry||polygon[0]),
      avoid:(context.keepouts||[]).map(poly=>poly.map(local)),solid:(context.solids??context.keepouts??[]).map(poly=>poly.map(local)),
      targets:(context.targets||[]).map(local)};
  }
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(k=>Number.isFinite(k)&&Math.abs(k)<=200000);
  const ring=r=>Array.isArray(r)&&r.length>=3&&r.length<=1024&&r.every(point);
  // 按行求所有边界交点，填充奇偶区间。再逐边裁到本行单元格的完整厚度以扩边，
  // 这样狭长凹角、天井或斜放的前室即使恰好错过采样中心也不会被房间吞掉。
  function obstacleMask(g,clearance,avoid,gap){
    const {w,h,x0,y0,step,rings}=g,mask=new Uint8Array(w*h),half=step/2;
    const edges=loops=>loops.flatMap(pts=>pts.map(([x,y],i)=>{
      const [a,b]=pts[(i+1)%pts.length];
      return {x,y,a,b,slope:y===b?0:(a-x)/(b-y),lo:Math.min(y,b),hi:Math.max(y,b)};
    }));
    const skin=edges(rings),obstacles=avoid.map(p=>edges([p]));
    for(let j=0;j<h;j++){
      const y=y0+(j+.5)*step,offset=j*w;
      function mark(x,a){
        const l=Math.max(0,Math.ceil((x-x0)/step-.50000001)),r=Math.min(w,Math.floor((a-x0)/step-.49999999)+1);
        if(l<r)mask.fill(1,offset+l,offset+r);
      }
      function sweep(segments,outside,d){
        const cuts=[];
        for(const e of segments){
          if(e.hi<y-d||e.lo>y+d)continue;
          if(e.lo<=y&&e.hi>y)cuts.push(e.x+e.slope*(y-e.y));
          const a=e.x+e.slope*(Math.max(e.lo,y-d)-e.y);
          const b=e.lo===e.hi?e.a:e.x+e.slope*(Math.min(e.hi,y+d)-e.y);
          mark(Math.min(a,b)-d,Math.max(a,b)+d);
        }
        cuts.sort((a,b)=>a-b);
        if(outside)cuts.unshift(-Infinity);
        for(let i=0;i<cuts.length;i+=2)mark(cuts[i],cuts[i+1]??Infinity);
      }
      sweep(skin,true,clearance+half);
      for(const obs of obstacles)sweep(obs,false,gap+half);
    }
    return mask;
  }
  // 二维前缀和使候选房间的整块净空查询保持常数开销。
  function integral(g,blocks){
    const {w,h}=g,t=w+1,acc=new Int32Array(t*(h+1));
    for(let y=0;y<h;y++){
      let sum=0;
      for(let x=0;x<w;x++){
        sum+=blocks[y*w+x];
        acc[(y+1)*t+x+1]=acc[y*t+x+1]+sum;
      }
    }
    return (x,y,X,Y)=>x<0||y<0||X>w||Y>h||acc[Y*t+X]-acc[Y*t+x]-acc[y*t+X]+acc[y*t+x]>0;
  }
  function paint(g,mask,rect,pad){
    const {x,y,X,Y}=rect,l=Math.max(0,x-pad),r=Math.min(g.w,X+pad);
    for(let j=Math.max(0,y-pad);j<Math.min(g.h,Y+pad);j++)mask.fill(1,j*g.w+l,j*g.w+r);
  }
  // 只走上下左右。格子边界已按半个走道净宽外扩，斜角之间不能抄近道。
  function flood(g,blocked){
    const {w,h,anchors,queue}=g,seen=new Uint8Array(w*h);
    let tail=0;
    function add(k){
      if(!blocked[k]&&!seen[k]){queue[tail++]=k;seen[k]=1;}
    }
    add(anchors[0]);
    for(let i=0;i<tail;i++){
      const k=queue[i],x=k%w;
      if(x>0)add(k-1);if(x+1<w)add(k+1);
      if(k>=w)add(k-w);if(k+w<w*h)add(k+w);
    }
    return seen;
  }
  function grid(frame,corridorCm){
    const poly=frame.rings[0],xs=poly.map(q=>q[0]),ys=poly.map(q=>q[1]);
    const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
    const step=Math.max(9,Math.ceil(Math.max(right-left,top-bottom)/215));
    const w=Math.floor((right-left-80)/step),h=Math.floor((top-bottom-80)/step);
    if(w<4||h<4)return null;
    const x0=(left+right-w*step)/2,y0=(bottom+top-h*step)/2;
    const half=corridorCm/2,pad=Math.ceil((half+8)/step),g={...frame,w,h,step,x0,y0,pad,queue:new Int32Array(w*h)};
    g.free=obstacleMask(g,half+22,frame.solid,half+2);
    const shell=obstacleMask(g,38,[],0);
    g.space=obstacleMask(g,38,frame.avoid,10);
    const closest=([x,y])=>{
      let best=Infinity,k=-1;
      for(let i=0;i<w*h;i++){
        if(g.free[i])continue;
        const a=x0+(i%w+.5)*step-x,b=y0+(Math.floor(i/w)+.5)*step-y;
        if(a*a+b*b<best){best=a*a+b*b;k=i;}
      }
      if(k<0)return null;
      return {k,d:Math.sqrt(best)};
    };
    // 多楼翼只认本翼的入口和楼电梯。不得把本翼受阻的门前点静默移到别的走道。
    const inside=([x,y])=>{
      let hit=false;
      for(const loop of frame.rings)for(let i=0;i<loop.length;i++){
        const [u,v]=loop[i],[a,b]=loop[(i+1)%loop.length];
        if((v>y)!==(b>y)&&x<u+(a-u)*(y-v)/(b-v))hit=!hit;
      }
      return hit;
    };
    const gates=(frame.targets.length?frame.targets.filter(inside):[frame.entry]).map(closest);
    if(!gates.length||gates.some(a=>!a||a.d>Math.max(frame.targets.length?70:400,half+step)))return null;
    g.anchors=[...new Set(gates.map(a=>a.k))];
    const reached=flood(g,g.free);
    if(!g.anchors.every(k=>reached[k]))return null;
    for(const k of g.anchors){
      const x=k%w,y=Math.floor(k/w);
      paint(g,g.space,{x,y,X:x+1,Y:y+1},pad);
    }
    g.test=integral(g,g.space);
    g.clearance=integral(g,obstacleMask(g,22,frame.solid,2));
    g.world=(x,y)=>frame.world([x0+x*step,y0+y*step]);
    g.center=[(frame.entry[0]-x0)/step,(frame.entry[1]-y0)/step];
    // 四个方向到轮廓的距离。井道与门口净空不作为采光立面计分。
    g.depth=Array.from({length:4},()=>new Int32Array(w*h));
    const [north,west,south,east]=g.depth;
    for(let j=0;j<w*h;j++){
      const k=w*h-j-1;
      if(!shell[j]){
        west[j]=j%w?west[j-1]+1:1;
        south[j]=j>=w?south[j-w]+1:1;
      }
      if(!shell[k]){
        east[k]=k%w<w-1?east[k+1]+1:1;
        north[k]=k+w<w*h?north[k+w]+1:1;
      }
    }
    return g;
  }
  function state(g){
    const buffer=g.space.slice(),radius=2*g.pad+1;
    for(const box of g.boxes)paint(g,buffer,box,radius);
    return {occupied:integral(g,buffer),reached:flood(g,g.blocked)};
  }
  const width=(r)=>r.X-r.x,depth=(r)=>r.Y-r.y;
  const center=(a,b)=>Math.floor((a+b)/2);
  // 门外最近的走道中心格，编号与逆时针四条墙对应。门扇朝房内打开。
  function porch(g,x,y,X,Y,side){
    const {pad,w,h}=g;
    if(side===0)return y<=pad?-1:(y-pad-1)*w+center(x,X);
    if(side===1)return X+pad>=w?-1:center(y,Y)*w+X+pad;
    if(side===2)return Y+pad>=h?-1:(Y+pad)*w+center(x,X);
    return x<=pad?-1:center(y,Y)*w+x-pad-1;
  }
  // 接近外墙的隔断会由平面编辑器并入外墙。沿整扇门宽检查门到过道的带状区域，
  // 至少覆盖自动合并的 80cm 范围，防止把窄凹口或天井另一侧误作可达通道。
  function clearApproach(g,r,doorWidth){
    const {x,y,X,Y,side}=r;
    const distance=Math.max(g.pad+1,Math.ceil(81/g.step));
    const center=side%2?(y+Y)/2:(x+X)/2,half=(doorWidth/2+2)/g.step;
    const a=Math.floor(center-half),b=Math.ceil(center+half);
    if(side===0)return !g.clearance(a,y-distance,b,y);
    if(side===1)return !g.clearance(X,a,X+distance,b);
    if(side===2)return !g.clearance(a,Y,b,Y+distance);
    return !g.clearance(x-distance,a,x,b);
  }
  function daylight(g,x,y,X,Y,side){
    const a=g.depth[side],t=side%2?g.w:1,n=side%2?Y-y:X-x;
    const i=side===0?(Y-1)*g.w+x:side===1?y*g.w+x:side===2?y*g.w+x:y*g.w+X-1;
    return (Math.max(a[i+t*Math.floor(n*.17)],a[i+t*Math.floor(n*.5)],a[i+t*Math.floor(n*.83)])-1)*g.step;
  }


  function fitsShared(g,r){
    if(g.test(r.x,r.y,r.X,r.Y))return false;
    const pad=2*g.pad+1;
    for(const b of g.boxes){
      const dx=Math.max(r.x-b.X,b.x-r.X),dy=Math.max(r.y-b.Y,b.y-r.Y);
      if(dx>=pad||dy>=pad)continue;
      if(r.side===b.side&&(r.side%2?dx<0&&r.x===b.x&&r.X===b.X&&dy>=0:dy<0&&r.y===b.y&&r.Y===b.Y&&dx>=0))continue;
      return false;
    }
    return true;
  }
  function place(g,room,scale,request,variant,aisle){
    const {step,w,h}=g,{occupied,reached}=state(g),best=[];
    const min=Math.max(152,request.doorWidthCm+36),area=room.areaM2*10000*scale;
    const ideal=Math.sqrt(area),minSpan=Math.ceil(min/step);
    const closest=[g.h-g.center[1],g.center[0],g.center[1],g.w-g.center[0]];
    const street=closest.indexOf(Math.min(...closest));
    const mode=variant%4,preferred=(street+[0,2,1,3][mode])%4,suffix=variant%2?1:-1;
    // 紧凑楼面再试一次双侧排房。把公共通道对齐入口，优先沿走道分配进深相同的隔间。
    const sideAxis=(street+1)%2,transverse=sideAxis?w:h;
    const spine=clamp(g.center[sideAxis?0:1],transverse*.33,transverse*.67);
    function aisleDepth(side){
      if(!aisle||side%2!==sideAxis)return 0;
      const low=side===1||side===2;
      let d=Math.floor((low?spine:transverse-spine)-g.pad-1);
      // 沿入口这一端探测可用面宽，入口加宽后的门前保留区也会相应压缩两侧房间。
      const start=street===1||street===2?0:(sideAxis?h:w)-minSpan;
      while(d>=minSpan){
        const a=low?0:transverse-d;
        const busy=sideAxis?g.test(a,start,a+d,start+minSpan):g.test(start,a,start+minSpan,a+d);
        if(!busy)return d;
        d--;
      }
      return 0;
    }
    const lanes=Array.from({length:4},(_,side)=>aisleDepth(side));
    const dims=new Set();
    const depthFor=(n)=>Math.max(minSpan,Math.round((area/(n*step-thickness)+thickness)/step));
    const span=v=>Math.max(minSpan,Math.round((v+thickness)/step));
    // 同一排使用相同的进深和一段共墙。邻接情况与空地起排分开评分。
    function scan(d,n,side,attach=null){
      const W=side%2?d:n,H=side%2?n:d;
      if(W>w||H>h||Math.max(W,H)>2.6*Math.min(W,H))return;
      const actual=(W*step-thickness)*(H*step-thickness);
      const align=variant%8>=4?.42:-.02;
      const base=Math.abs(actual/area-1)*480+Math.abs(Math.log(n/d)-align)*58
        +(side===preferred?0:mode?245:16)-(attach?180:0);
      let choice;
      function test(x,y){
        const X=x+W,Y=y+H,k=porch(g,x,y,X,Y,side);
        if(k<0||!reached[k])return;
        const gap=daylight(g,x,y,X,Y,side);
        const delta=Math.hypot((x+W/2)-g.center[0],(y+H/2)-g.center[1])*step;
        const edge=side===0?h-y:side===1?X:side===2?Y:w-x;
        const deviation=!aisle?0:!lanes[side]?500:Math.min(410,Math.abs(edge-lanes[side])*step*2);
        const score=base+deviation+Math.min(gap,340)*(room.window?1.9:.55)
            +delta*(publicSpace.test(room.name)?.11:.034)*(mode?.4:1)
            +suffix*(x+y)*.0001+(side===0||side===2?y:x)*.00001;
        if(!choice||score<choice.score)
          choice={x,y,X,Y,side,k,score,gap,room,actual:actual/10000};
      }
      if(attach){
        const x=attach[0],y=attach[1];
        if(fitsShared(g,{x,y,X:x+W,Y:y+H,side}))test(x,y);
      }else{
        const key=side+'/'+W+'/'+H;
        if(dims.has(key))return;
        dims.add(key);
        for(let y=0;y<=h-H;y++)for(let x=0;x<=w-W;x++){
          if(!occupied(x,y,x+W,y+H))test(x,y);
        }
      }
      if(choice)best.push(choice);
    }
    for(let i=0;i<4;i++){
      const range=i%2?w:h;
      if(lanes[i])scan(lanes[i],depthFor(lanes[i]),i);
      for(const d of [span(ideal),span(ideal*.77),span(ideal*1.24),span(ideal*.657),
        Math.floor((range-2*g.pad-1)/2),range-2*g.pad-1]){
        if(d<minSpan||d*step>ideal*1.8+32)continue;
        scan(d,depthFor(d),i);
      }
    }
    for(const b of g.boxes){
      const d=b.side%2?width(b):depth(b),n=depthFor(d);
      if(d*step>ideal*(aisle?2.2:1.65)+30)continue;
      const ends=b.side%2?[[b.x,b.Y],[b.x,b.y-n]]:[[b.X,b.y],[b.x-n,b.y]];
      for(const end of ends)scan(d,n,b.side,end);
    }
    // 试放后重新做连通搜索。新增的房间不能截断任何旧门洞、楼梯或电梯到现有入口的路径。
    best.sort((a,b)=>a.score-b.score);
    for(const r of best){
      if(!clearApproach(g,r,request.doorWidthCm))continue;
      const mask=g.blocked.slice();
      paint(g,mask,r,g.pad);
      const links=flood(g,mask);
      if(links[r.k]&&g.anchors.every(k=>links[k])&&g.boxes.every(b=>links[b.k]))return {r,mask};
    }
    return null;
  }
  function arrange(grids,rooms,request,scale,variant,aisle=false){
    for(const g of grids){g.boxes=[];g.blocked=g.free.slice();}
    const result=[];
    for(const room of rooms){
      let chosen=null;
      for(const g of grids){
        const item=place(g,room,scale,request,variant,aisle);
        if(item&&(!chosen||item.r.score<chosen.r.score))chosen={g,...item};
      }
      if(!chosen)continue;
      const {g,r,mask}=chosen;
      g.boxes.push(r);g.blocked=mask;
      result.push({g,r});
    }
    return result;
  }
  function emit(boxes,request,rooms,variant){
    const result={walls:[],rooms:[],notes:[...request.notes]},walls=new Set(),short=[],dark=[];
    let windows=0;
    boxes.sort((a,b)=>a.r.room.index-b.r.room.index);
    const count=new Map();
    for(const {g,r} of boxes){
      const {x,y,X,Y,side,room}=r;
      const ring=[g.world(x,y),g.world(X,y),g.world(X,Y),g.world(x,Y)];
      const index=(count.get(room.name)??0)+1;count.set(room.name,index);
      const name=room.name+(rooms.filter(q=>q.name===room.name).length>1?' '+index:'');
      result.rooms.push({id:'r'+(room.index+1),name,ring});
      const light=room.window&&r.gap<=65;
      if(room.window)windows++;
      if(room.window&&!light)dark.push(name);
      if(Math.abs(r.actual/room.areaM2-1)>.13)short.push(name+' '+num(r.actual)+'㎡ / '+room.areaM2+'㎡');
      for(let j=0;j<4;j++){
        const a=ring[j],b=ring[(j+1)%4],k=[a.join(','),b.join(',')].sort().join('/');
        if(walls.has(k))continue;
        walls.add(k);
        const wall={id:'w'+walls.size,a,b,thicknessCm:thickness,doors:[]};
        if(j===side){
          // 门以取整后的墙段中点为准。偶数格宽时不把门跟随寻路采样点偏移半格。
          wall.doors.push({id:'d'+(room.index+1),offsetCm:Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/2),
            widthCm:request.doorWidthCm,heightCm:210,hinge:(room.index+variant)%2?'right':'left',swing:1});
        }else if(j===(side+2)%4&&light){wall.glazed=true;}
        result.walls.push(wall);
      }
    }
    const missing=rooms.filter(q=>!boxes.some(({r})=>r.room===q));
    if(missing.length)result.notes.push('可用空间不足，未排入 '+missing.map(q=>q.name).join('、')+'。可减少房间或分层安排。');
    if(short.length)result.notes.push('净面积与目标有差异（实际 / 目标）　'+short.join('，')+'。');
    if(dark.length)result.notes.push('未能靠近外立面　'+dark.join('、')+'。');
    if(windows)result.notes.push('有 '+windows+' 处靠窗需求，实际外窗可在「门窗」中核对。');
    result.notes.push('走道按净宽 '+num(request.corridorCm/100)+' m 校核通路，房门净宽 '+num(request.doorWidthCm/100)+' m，向室内开启。');
    return result;
  }
  function generate(context,request,options={}){
    const spec=parse(request),variant=Number.isInteger(options.variant)?Math.abs(options.variant)%10000:0;
    const regions=context?.regions;
    must(context?.allowed!==false&&Array.isArray(regions)&&regions.length,'请先开放本层，并连接首层入口、楼梯或电梯。');
    must(regions.every(g=>Array.isArray(g?.ringsCm)&&g.ringsCm.length&&g.ringsCm.every(ring))&&
      (context.keepouts||[]).every(ring)&&(context.solids||[]).every(ring)&&(context.targets||[]).every(point)&&(!context.entry||point(context.entry)),'楼层轮廓或门前留空区域无效。');
    must(!Number.isFinite(context.top-context.base)||context.top-context.base>=218,'楼层净高不足，无法放置 2.10 米高的门。');
    const grids=regions.map(g=>grid(frameFor(g,context),spec.corridorCm)).filter(Boolean);
    must(grids.length,'可进楼面无法容纳指定走道或通往核心筒的路径。请检查走道宽度与通行位置。');
    const rooms=spec.rooms.flatMap(q=>Array.from({length:q.count},()=>({...q}))).map((q,index)=>({...q,index}));
    const work=rooms.slice().sort((a,b)=>Number(b.window)-Number(a.window)||b.areaM2-a.areaM2||a.index-b.index);
    let best=[];
    for(const scale of [1,.83,.65]){
      let proposal=arrange(grids,work,spec,scale,variant);
      if(proposal.length<rooms.length&&rooms.length>=2&&rooms.length<=12){
        const row=arrange(grids,work,spec,scale,variant,true);
        if(row.length>proposal.length)proposal=row;
      }
      if(proposal.length>best.length)best=proposal;
      if(best.length===rooms.length)break;
    }
    must(best.length,'在保留入口、走道及核心筒后，楼面没有足够净空。请减小面积或检查走道宽度。');
    return emit(best,spec,rooms,variant);
  }
  // 整层范式和逐间试排共用入口、核心筒与走道净宽的栅格定义。
  return Object.freeze({parse,generate,geometry:Object.freeze({frameFor,grid,paint,flood})});
});
