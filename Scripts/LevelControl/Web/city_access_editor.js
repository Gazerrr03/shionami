/* 在建筑详情的同一视口编辑逐层交通，变更沿用整栋建筑的撤销和写入。 */
function CityAccessEditor(get,update,camera){
  'use strict';
  const A=CityAccess,siteFor=m=>CityFootprint.massFrame(m),byId=id=>document.getElementById(id);
  const point=([x,y])=>x.toFixed(2)+','+(-y).toFixed(2);
  const path=pts=>'M'+pts.map(point).join('L')+'Z';
  const poly=pts=>pts.map(point).join(' ');
  const nice=v=>String(Number((v/100).toFixed(3)));
  const idName=(a,id)=>{const c=a.cores.find(s=>s.id===id);return c?A.name(c)+' '+String(a.cores.indexOf(c)+1).padStart(2,'0'):'';};
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),norm=v=>((v+180)%360+360)%360-180;
  const field=(k,t,v)=>'<label>'+t+'<input type="number" data-ca-number="'+k+'" step="'+(k==='yawDegrees'?1:.05)+'" value="'+v+'"></label>';
  const control=(id,t,title='')=>'<button type="button" data-ca="'+id+'" title="'+title+'">'+t+'</button>';
  const bounds=points=>{
    const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
    return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
  };
  let root,svg,selected='',place=null,drag=null,ghost=null,note='',bad=false,zoom=1,pan=[0,0],map=null,proposal=null;
  const data=()=>{
    const o=get(),s=o.state,m=s.mass,p=s.params,a=s.access||A.blank(p);
    return {...o,p,m,a,f:o.view.cut||1};
  };
  function reset(){
    selected='';place=drag=ghost=null;note='';bad=false;zoom=1;pan=[0,0];map=null;proposal=null;
    if(root)root.hidden=true;
  }
  function message(text='',error=false){
    note=text;bad=error;
    for(const el of [byId('caMessage'),byId('caHover'),byId('caDetailMessage')])if(el){
      el.textContent=note;el.hidden=!note;el.classList.toggle('ca-bad',bad);
    }
  }
  function details(q,m,f,a){
    const s=q.opts,station=q.stops.includes(f);
    const input=(key,title)=>{
      const [lo,hi]=A.limits[key];
      return '<label>'+title+'<input data-ca-spec="'+key+'" type="number" step="1" min="'+(key==='vestibuleCm'?160:lo)+'" max="'+hi+
        '" value="'+s[key]+'" title="'+title+'，整数厘米"></label>';
    };
    const side=(key,title)=>'<label>'+title+'<select data-ca-spec="'+key+'">'+
      ['正面','左侧','右侧'].map((item,i)=>{
        const v=['front','left','right'][i];
        return '<option value="'+v+'" '+(v===s[key]?'selected':'')+'>'+item+'</option>';
      }).join('')+'</select></label>';
    const skip=a.openFloors.filter(n=>n>=q.fromFloor&&n<=q.toFloor).map(n=>
      '<button type="button" data-ca-stop="'+n+'" aria-pressed="'+q.stops.includes(n)+'" title="'+n+'F '+(q.stops.includes(n)?'开门':'不停靠')+'">'+n+'F</button>').join('');
    const service='<div class="ca-spec-head"><b>逐层开门</b><small>STOPS / '+q.stops.length+'</small></div>'+
      '<div class="ca-stops">'+skip+'</div><p>黄色楼层设出口，灰色楼层穿越不停。每处至少接通两层。</p>';
    let stairs='';
    if(!q.lift){
      const level=clamp(f,q.low,Math.max(q.low,q.high-1));
      const rise=(A.floorZ(m,level+1)-A.floorZ(m,level))/(s.flights*q.steps);
      stairs='<div class="ca-spec-head"><b>楼梯间</b><small>STAIR / CM</small></div>'+
        '<div class="ca-flights ca-row">'+['单跑直梯','双跑折返','三跑转折'].map((kind,i)=>
          '<button type="button" data-ca-flight="'+(i+1)+'" aria-pressed="'+(s.flights===i+1)+'">'+kind+'</button>').join('')+'</div>'+
        '<div class="ca-inputs">'+input('widthCm','梯段净宽')+input('landingCm','平台进深')+'</div>'+
        '<div class="ca-inputs">'+input('treadCm','踏面深度')+input('riseCm','最大级高')+'</div>'+
        (q.high>q.low?'<div class="ca-sizing"><span>'+level+'F → '+(level+1)+'F</span><b>'+s.flights+' 跑 × '+q.steps+' 级</b><b>级高 '+rise.toFixed(1)+' cm</b></div>':'')+
        '<p>'+(s.flights===1?'上行直跑，右侧留出返廊。':s.flights===3?'后侧设横向梯段和两处转角平台。':'上行与回程之间设隔墙。')+
        '按最高层段取整级数，逐层均分高差。</p>'+
        '<div class="ca-spec-head"><b>平台门洞</b><small>OPENING / CM</small></div>'+
        '<div class="ca-inputs">'+(s.vestibuleCm?'':side('doorSide','开门面'))+input('doorWidthCm','净宽')+input('doorOffsetCm','偏移')+'</div>';
    }
    return stairs+'<div class="ca-spec-head"><b>'+(q.lift?'候梯前室':'楼梯前室')+'</b>'+
        '<button type="button" role="switch" data-ca-vest aria-checked="'+!!s.vestibuleCm+'" aria-label="设置前室">'+(s.vestibuleCm?'开启':'关闭')+'</button></div>'+
      (s.vestibuleCm?'<div class="ca-inputs">'+input('vestibuleCm','外进深 / cm')+side('vestibuleSide','前室外门')+'</div>'+
          '<div class="ca-inputs">'+input('vestibuleDoorCm','外门净宽 / cm')+input('vestibuleOffsetCm','外门偏移 / cm')+'</div>'+
          '<p>门前预留 1.4 m。'+(station?'本层有前室。':'本层不设前室。')+'内门朝前室，外门可改为侧开。</p>':'')+
      (!q.lift||s.vestibuleCm?'<p>偏移按局部坐标输入，正面向右为正，侧面向后为正。</p>':'')+
      (q.lift?'<p>UE 轿厢配套 2.6 m 井道和 1.4 m 对开门。修改朝向可同步旋转井道与轿门。</p>':'')+
      service+'<div id="caDetailMessage" hidden></div>'+
      (proposal?'<div class="ca-row ca-relocate">'+control('relocate','按新尺寸推荐位置')+control('discard','取消修改')+'</div>':'')+
      (q.spec?'<div class="ca-row">'+control('defaults','恢复默认尺寸与停站')+'</div>':'');
  }
  function renderPanel(){
    const {m,p,f,a}=data(),count=p.floors;
    if(!m)return '';
    const chosen=a.cores.find(c=>c.id===selected),plan=A.plan(siteFor(m),p,a);
    const stop=chosen&&A.dimensions(m,chosen,a.openFloors);
    const levels=Array.from({length:count},(_,i)=>i+1);
    const floors=levels.map(n=>{
      const on=a.openFloors.includes(n),state=plan.missing.includes(n)?'waiting':on?'open':'virtual';
      return '<div class="ca-level '+state+(n===f?' active':'')+'"><button data-ca-floor="'+n+'" title="定位 '+n+'F · 板顶 '+nice(A.floorZ(m,n))+' m" aria-pressed="'+(n===f)+'">'+n+'F</button>'+
        '<button data-ca-toggle="'+n+'" aria-pressed="'+on+'" title="'+(on?'关闭':'开放')+'第 '+n+' 层" aria-label="允许进入第 '+n+' 层">'+(on?'✓':'+')+'</button></div>';
    }).join('');
    const options=curr=>levels.map(n=>'<option value="'+n+'" '+(n===curr?'selected':'')+'>'+n+'F</option>').join('');
    const shadow=[...new Set(plan.shadow.filter(([n])=>!plan.missing.includes(n)).map(([f])=>f))];
    return '<section id="caPanel"><header><b>楼层通行</b><small>'+a.openFloors.length+' / '+count+' F</small></header>'+
      '<div class="ca-readout"><strong>'+f+'<small>F</small></strong><span>楼面　+'+nice(A.floorZ(m,f))+' m<br><b>'+
      (!a.openFloors.includes(f)?'视差窗 · 不开放':plan.missing.includes(f)?'待连接':shadow.includes(f)?'部分楼翼可进入':'可进入')+'</b></span>'+
      control('locate','看平面')+'</div>'+
      '<div class="ca-row ca-presets">'+control('all','全部开放')+control('ground','仅首层')+control('view','三维剖切')+'</div>'+
      '<p>点层号查看平面，勾选允许进入的楼层。</p><div class="ca-levels">'+floors+'</div>'+
      '<div class="ca-legend"><i></i>可进入<i></i>待连接<i></i>视差窗</div>'+
      (shadow.length?'<p class="ca-note">'+shadow.join('、')+'F 未接通的楼翼保留视差窗。</p>':'')+
      '<header><b>楼梯与电梯</b><small>VERTICAL</small></header>'+
      '<div class="ca-row ca-tools">'+control('stairs','＋ 楼梯')+control('lift','＋ 电梯')+control('rotate','↻ 90°','快捷键 R')+'</div>'+
      '<p>选工具后点平面放置。可拖动调整，R 旋转。</p>'+
      '<div class="ca-row ca-auto">'+control('auto-stairs','推荐楼梯位置')+control('auto-lift','推荐电梯位置')+'</div>'+
      '<div id="caMessage" role="status" hidden></div>'+
      '<div class="ca-cores">'+a.cores.map(c=>{
        const d=A.dimensions(m,c,a.openFloors);
        return '<button type="button" data-ca-item="'+c.id+'" aria-pressed="'+(selected===c.id)+'"><b>'+idName(a,c.id)+'</b><span>'+
          (d.stops.length>1?d.low+'–'+d.high+'F':'缺停靠层')+'</span><small>'+d.stops.length+' 站</small></button>';
      }).join('')+'</div>'+
      (chosen?'<div class="ca-selected"><header><b>'+idName(a,chosen.id)+'</b><small>'+nice(stop.width)+' × '+nice(stop.depth+stop.opts.vestibuleCm)+' m</small></header>'+
        '<div class="ca-row">'+control('focus','放大定位','查看门洞、梯段与门前净空')+control('fit','楼层全览','快捷键 F')+'</div>'+
        '<div class="ca-inputs">'+field('xCm','局部 X / m',nice(chosen.xCm))+field('yCm','局部 Y / m',nice(chosen.yCm))+field('yawDegrees','朝向 / °',chosen.yawDegrees)+'</div>'+
        '<div class="ca-inputs"><label>最低服务层<select data-ca-number="fromFloor">'+options(chosen.fromFloor)+'</select></label><label>最高服务层<select data-ca-number="toFloor">'+options(chosen.toFloor)+'</select></label></div>'+
        details(stop,m,f,a)+
        '<div class="ca-row">'+control('suggest','重选推荐位置')+control('delete','移除'+A.name(chosen))+'</div></div>':'')+
      '<p class="ca-foot">'+(a.cores.some(c=>c.kind==='lift')?'UE 中靠近电梯按 E 召梯，轿厢内用 ↑ ↓ 选层，按 E 出发。':'首层从大堂或商铺进入。可在共同开放层换乘，贯穿退台时自动避开天井。')+'</p></section>';
  }
  function ensure(){
    if(root)return;
    root=document.createElement('div');root.id='ceAccessMap';root.hidden=true;
    root.innerHTML='<svg id="ceFloorMap" role="application" tabindex="0" aria-label="楼层通行平面图，点放或拖动楼梯和电梯"></svg>'+
      '<div id="caMapTitle"></div><div id="caHover" hidden></div><div id="caMapHint"></div>';
    byId('ceModel').parentNode.appendChild(root);
    svg=byId('ceFloorMap');
    new ResizeObserver(()=>draw()).observe(root);
    const mouse=e=>{
      const r=svg.getBoundingClientRect();
      return [map.x+(e.clientX-r.left-map.w/2)/map.scale,map.y-(e.clientY-r.top-map.h/2)/map.scale];
    };
    const move=e=>{
      if(!map||!root||root.hidden)return;
      const pt=mouse(e);
      if(drag?.pan){
        pan=drag.pan.map((x,i)=>x+(i===0?drag.clientX-e.clientX:e.clientY-drag.clientY)/map.scale);
        draw();return;
      }
      if(!place&&!drag)return;
      const source=place||drag.item,delta=drag?[pt[0]-drag.start[0],pt[1]-drag.start[1]]:pt;
      if(e.shiftKey&&drag)delta[+!!(Math.abs(delta[0])>=Math.abs(delta[1]))]=0;
      const snap=x=>Math.round(x/(e.altKey?1:5))*(e.altKey?1:5);
      ghost={...source,xCm:snap((drag?source.xCm:0)+delta[0]),yCm:snap((drag?source.yCm:0)+delta[1])};
      const err=errorFor(ghost);
      message(err||A.name(ghost)+'　X '+nice(ghost.xCm)+'　Y '+nice(ghost.yCm)+' m　·　'+ghost.yawDegrees+'°',!!err);draw();
    };
    svg.onpointermove=move;
    svg.onpointerdown=e=>{
      if(e.button===2){cancel();return;}
      if(!map||e.button>1)return;
      e.preventDefault();svg.focus({preventScroll:true});
      const item=e.target.closest('[data-ca-shape]')?.dataset.caShape;
      if(!e.button&&place){
        move(e);if(!bad&&ghost)commit(ghost);
        return;
      }
      if(e.button===0&&item&&!e.altKey){
        proposal=null;message();selected=item;
        drag={item:data().a.cores.find(c=>c.id===item),start:mouse(e),x:e.clientX,y:e.clientY};
        refresh();focusDetails();
      }else drag={pan:[...pan],clientX:e.clientX,clientY:e.clientY};
      svg.setPointerCapture(e.pointerId);
    };
    svg.onpointerup=e=>{
      const old=drag;drag=null;
      if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
      if(!old||old.pan)return;
      const item=ghost;ghost=null;
      if(!bad&&item&&Math.hypot(e.clientX-old.x,e.clientY-old.y)>2)commit(item);
      else draw();
    };
    svg.onpointercancel=()=>cancel();
    svg.oncontextmenu=e=>e.preventDefault();
    svg.onpointerleave=()=>{if(place&&!drag){ghost=null;draw();}};
    svg.onwheel=e=>{
      if(!map)return;
      e.preventDefault();
      const before=mouse(e);zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.55,8);draw();
      const after=mouse(e);pan=pan.map((v,i)=>v+before[i]-after[i]);draw();
    };
  }
  function errorFor(c){
    const {a,p,m}=data(),site=siteFor(m);
    try{
      const other=a.cores.filter(q=>q.id!==c.id),next={...a,cores:[...other,c]};
      if(other.length>=12)return '每栋可设置 12 处通行设施。';
      A.check(m,p,next);
      const err=A.locate(A.context(site,p),A.dimensions(m,c,a.openFloors),other.map(q=>A.dimensions(m,q,a.openFloors)));
      if(!err&&get().coreConflict)return get().coreConflict(c);
      return err;
    }catch(e){return e.message;}
  }
  function commit(c){
    const {a}=data(),err=errorFor(c);if(err){message(err,true);return false;}
    const focus=c.id!==selected;
    const cores=a.cores.some(i=>i.id===c.id)?a.cores.map(i=>i.id===c.id?c:i):[...a.cores,c];
    selected=c.id;place=drag=ghost=proposal=null;message();
    update({...a,cores});
    if(focus)focusDetails();
    return true;
  }
  function cancel(){
    place=drag=ghost=proposal=null;message();refresh();
  }
  function changeFloor(n,mode='plan'){
    const {view}=data();view.cut=n;byId('ceFloor').value=String(n);place=ghost=drag=proposal=null;message();
    camera(mode);refresh();
  }
  function setLevels(floors,clear=false){
    const {a,p}=data();
    if(floors.some(n=>n>1)&&!floors.includes(1))floors.unshift(1);
    if(!floors.length&&a.openFloors.length>1){message('请先关闭其余开放层，再关闭首层。',true);return;}
    if(clear&&a.cores.length&&!confirm('只保留首层并移除本栋的楼梯和电梯？可以撤销。'))return;
    const cores=clear?[]:a.cores;
    if(floors.length<2&&cores.length){
      if(!confirm('开放楼层不足两层，将同时移除楼梯和电梯。可撤销。'))return;
      selected='';
    }
    place=drag=ghost=proposal=null;message();
    update({...a,openFloors:floors.sort((x,y)=>x-y),cores:floors.length<2?[]:cores},
      floors.length?(p.interior==='facade'?'lobby':p.interior):'facade');
  }
  function run(action){
    const {a,p,m,f,view}=data(),active=a.cores.find(c=>c.id===selected);
    if(action==='discard')return cancel();
    if(action==='defaults'&&active){const c={...active};delete c.spec;changeSpec(c);return;}
    if(action==='all')return setLevels(Array.from({length:p.floors},(_,i)=>i+1));
    if(action==='ground')return setLevels([1],true);
    if(action==='view'||action==='locate')return changeFloor(f,action==='view'?'orbit':'plan');
    if((action==='focus'||action==='fit')&&active){
      const q=A.dimensions(m,active,a.openFloors);
      if(view.mode!=='plan'||!view.cut||f<q.low||f>q.high)changeFloor(clamp(f,q.low,q.high));
      zoom=1;pan=[0,0];draw();
      if(action==='focus'&&map){
        const [x0,y0,x1,y1]=bounds(q.expanded.concat(q.front));
        const factor=Math.min((map.w-110)/(x1-x0),(map.h-218)/(y1-y0))/map.scale;
        zoom=clamp(factor,1,8);
        pan=[(x0+x1)/2,(y0+y1)/2+16/(map.scale*zoom)];draw();
      }
      return;
    }
    if(action==='delete'&&active){
      selected='';place=ghost=drag=proposal=null;message();return update({...a,cores:a.cores.filter(c=>c!==active)});
    }
    if(action==='rotate'){
      if(place){place.yawDegrees=norm(place.yawDegrees+90);if(ghost){ghost.yawDegrees=place.yawDegrees;const err=errorFor(ghost);message(err||'朝向 '+place.yawDegrees+'°',!!err);}draw();}
      else if(active)commit({...active,yawDegrees:norm(active.yawDegrees+90)});
      else message('先在平面中选中或新建一部楼梯或电梯。');
      return;
    }
    if(a.openFloors.length<2){message('先勾选一个需要进入的上层。',true);return;}
    const kind=action.endsWith('stairs')?'stairs':'lift';
    let i=1;while(a.cores.some(c=>c.id===kind+i))i++;
    const c=action==='relocate'?proposal:action==='suggest'?active:{id:kind+i,kind,xCm:0,yCm:0,yawDegrees:0,fromFloor:1,toFloor:p.floors};
    if(!c)return;
    if(view.mode!=='plan'||!view.cut)changeFloor(f);
    if(action.startsWith('auto-')||action==='suggest'||action==='relocate'){
      try{commit(A.suggest(siteFor(m),p,a,c,get().coreConflict));}
      catch(e){message(e.message,true);}
      return;
    }
    selected='';place=c;ghost=drag=proposal=null;
    message('在平面点放'+A.name(c)+'，R 旋转，Esc 取消。');refresh();
  }
  function refresh(){
    const el=byId('caPanel');if(!el)return;
    const box=byId('ceFields'),scroll=box.scrollTop;el.outerHTML=renderPanel();bind();box.scrollTop=scroll;draw();
  }
  function focusDetails(){
    const box=byId('ceFields'),head=box?.querySelector('.ca-selected');
    if(!head)return;
    const dy=head.getBoundingClientRect().top-box.getBoundingClientRect().top;
    if(dy>box.clientHeight*.5||dy<0)box.scrollTop+=dy-12;
  }
  function changeSpec(next){
    const {a,p,m}=data();
    proposal=null;
    if(commit(next))return;
    // 尺寸合法但当前位置装不下时，由用户决定是否另选位置。
    try{
      A.check(m,p,{...a,cores:[next]});
      if(A.dimensions(m,next,a.openFloors).stops.length>=2)proposal=next;
    }catch{}
    refresh();
    byId('caDetailMessage')?.scrollIntoView({block:'nearest'});
  }
  function setSpec(c,key,value){
    const spec={...(c.spec||{}),[key]:value};
    if(key==='vestibuleCm'&&value&&c.kind==='stairs'&&spec.doorSide&&spec.doorSide!=='front'){
      spec.doorSide='front';spec.doorOffsetCm=0;
    }
    if(key==='doorSide'){
      spec.doorOffsetCm=0;
      if(value!=='front')spec.doorWidthCm=Math.min(spec.doorWidthCm||120,(spec.landingCm||165)-20);
    }
    if(key==='vestibuleSide'){
      spec.vestibuleOffsetCm=0;
      if(value!=='front')spec.vestibuleDoorCm=Math.min(spec.vestibuleDoorCm||120,spec.vestibuleCm-30);
    }
    changeSpec({...c,spec});
  }
  function bind(){
    const el=byId('caPanel');if(!el)return;
    message(note,bad);
    for(const b of el.querySelectorAll('[data-ca]'))b.classList.toggle('ca-armed',b.dataset.ca===place?.kind);
    el.onclick=e=>{
      const button=e.target.closest('button');if(!button)return;
      const {ca,caFloor,caToggle,caItem}=button.dataset,{a,p,f}=data();
      if(caFloor)return changeFloor(+caFloor);
      if(caToggle){
        const n=+caToggle,next=new Set(a.openFloors);
        if(n===1&&next.size>1&&next.has(1)){message('上层需要首层入口。可点「仅首层」取消上层通行。',true);return;}
        if(next.has(n))next.delete(n);else next.add(n);
        setLevels([...next]);return;
      }
      if(caItem){selected=caItem;const c=a.cores.find(x=>x.id===selected);changeFloor(clamp(f,c.fromFloor,c.toFloor));focusDetails();return;}
      const c=a.cores.find(x=>x.id===selected);
      if(c){
        if(button.hasAttribute('data-ca-vest'))return setSpec(c,'vestibuleCm',c.spec?.vestibuleCm?0:220);
        if(button.dataset.caFlight)return setSpec(c,'flights',+button.dataset.caFlight);
        if(button.dataset.caStop){
          const n=+button.dataset.caStop,skip=new Set(c.spec?.skipFloors||[]);
          if(skip.has(n))skip.delete(n);else skip.add(n);
          return setSpec(c,'skipFloors',[...skip].sort((a,b)=>a-b));
        }
      }
      if(ca)run(ca);
    };
    el.onchange=e=>{
      const c=data().a.cores.find(c=>c.id===selected);if(!c)return;
      const spec=e.target.dataset.caSpec;
      if(spec){
        if(spec.endsWith('Side'))return setSpec(c,spec,e.target.value);
        const val=e.target.value.trim()?Number(e.target.value):NaN,[lo,hi]=A.limits[spec];
        if(!Number.isInteger(val)||val<lo||val>hi||spec==='vestibuleCm'&&val<160){
          e.target.value=A.settings(c)[spec];
          message('请输入 '+(spec==='vestibuleCm'?160:lo)+'–'+hi+' cm 的整数。',true);return;
        }
        return setSpec(c,spec,val);
      }
      const k=e.target.dataset.caNumber;if(!k)return;
      const value=e.target.value.trim()?Number(e.target.value):NaN;
      if(!Number.isFinite(value)){message('请输入有效的数值。',true);return;}
      const v=Math.round(value*(k.endsWith('Cm')?100:1));
      const next={...c,[k]:k==='yawDegrees'?norm(v):v};
      if(c.spec?.skipFloors&&(k==='fromFloor'||k==='toFloor')){
        next.spec={...c.spec,skipFloors:c.spec.skipFloors.filter(n=>n>=next.fromFloor&&n<=next.toFloor)};
      }
      const error=errorFor(next);
      if(error){e.target.value=k.endsWith('Cm')?nice(c[k]):c[k];message(error,true);return;}
      commit(next);
    };
  }
  function key(e){
    if(!get().enabled||e.target.matches('input,select,textarea')||e.ctrlKey||e.metaKey)return false;
    const k=e.key.toLowerCase(),item=data().a.cores.find(c=>c.id===selected);
    if(k==='escape'&&(place||drag||selected)){selected='';cancel();}
    else if(k==='r')run('rotate');
    else if(k==='f'&&get().view.mode==='plan'){zoom=1;pan=[0,0];draw();}
    else if(k==='delete'&&item)run('delete');
    else if(item&&['arrowup','arrowdown','arrowleft','arrowright'].includes(k)){
      const step=e.shiftKey?25:e.altKey?1:5;
      commit({...item,xCm:item.xCm+step*((k==='arrowright')-(k==='arrowleft')),
        yCm:item.yCm+step*((k==='arrowup')-(k==='arrowdown'))});
    }else return false;
    e.preventDefault();e.stopPropagation();return true;
  }
  function draw(){
    if(!root||root.hidden||!get().enabled)return;
    const {a,m,p,f,model}=data();if(!m)return;
    const w=root.clientWidth,h=root.clientHeight;if(w<30||h<60)return;
    const scale=Math.max(.005,zoom*Math.min((w-66)/m.widthCm,(h-192)/m.depthCm));
    map={w,h,x:pan[0],y:pan[1]+10/scale,scale};
    const toPx=n=>n/scale,stroke=toPx(1),t=A.regionFor(m,f);
    const plan=A.plan(siteFor(m),p,a);
    const base=m.tiers[0],shape=t=>t.regions.map(reg=>reg.ringsCm.map(path).join('')).join('');
    svg.setAttribute('viewBox',[map.x-w/2/scale,-map.y-h/2/scale,w/scale,h/scale].join(' '));
    let out='<defs><pattern id="caHatch" patternUnits="userSpaceOnUse" width="'+toPx(9)+'" height="'+toPx(9)+'" patternTransform="rotate(35)"><rect width="100%" height="100%" fill="#f1f3f3"/><path stroke="#dedfe0" stroke-width="'+stroke*2+'" d="M0 0v'+toPx(9)+'"/></pattern></defs>';
    const a0=Math.ceil((map.x-w/2/scale)/100)*100,b0=Math.ceil((-map.y-h/2/scale)/100)*100;
    for(let k=0;k<2;k++){
      const start=k?b0:a0,end=start+(k?h:w)/scale+100,step=scale<.04?500:100;
      for(let x=start;x<=end;x+=step){
        const line=k?'M'+(a0-100)+' '+x+'h'+(w/scale+300):'M'+x+' '+(b0-100)+'v'+(h/scale+300);
        out+='<path d="'+line+'" stroke="'+(x%500?'#e4e8e9':'#d7dddf')+'" stroke-width="'+stroke+'"/>';
      }
    }
    const label=(xy,text,color='#202424',s=12)=>'<text x="'+xy[0]+'" y="'+(-xy[1])+'" fill="'+color+'" text-anchor="middle" font-size="'+toPx(s)+'" font-weight="700">'+text+'</text>';
    if(t!==base)out+='<path d="'+shape(base)+'" fill="none" stroke="#889396" stroke-width="'+stroke+'" stroke-dasharray="'+toPx(7)+' '+toPx(5)+'"/>';
    t.regions.forEach((r,i)=>{
      const on=plan.open(f,i);
      out+='<path fill-rule="evenodd" fill="'+(on?'#fff':'url(#caHatch)')+'" stroke="#202525" stroke-width="'+stroke*2+'" d="'+r.ringsCm.map(path).join('')+'"/>';
    });
    if(model?.access===plan||model?.parts){
      for(const r of model.parts){
        if(r[10]!==f||r[0].includes('/access/')||r[2]!=='box')continue;
        if(!r[11]||r[1]==='floor'||r[1]==='roof'||r[5]-r[8]/2>A.floorZ(m,f)+135||r[5]+r[8]/2<A.floorZ(m,f)+30)continue;
        const [,role,,x,y,z,dx,dy,dz,yaw]=r;
        out+='<rect transform="translate('+x+' '+(-y)+') rotate('+(-yaw)+')" x="'+(-dx/2)+'" y="'+(-dy/2)+'" width="'+dx+'" height="'+dy+'" fill="'+
          (role==='glass'?'#77adba':r[0].includes('/priority/')?'#c8cfcd':'#42484a')+'"/>';
      }
    }
    if(f===1){
      out+='<polygon points="'+poly(plan.keep)+'" fill="#e9f3ed" stroke="#529975" stroke-width="'+stroke+'" stroke-dasharray="'+stroke*5+'"/>';
      out+=label(plan.entry.at(0,-toPx(20)),'▲ 主入口','#286345');
    }
    const all=a.cores.filter(c=>c.id!==ghost?.id);if(ghost)all.push(ghost);
    const blocked=[],tags=[];
    for(const c of all){
      const q=A.dimensions(m,c,a.openFloors),picked=c.id===selected,proposed=c===ghost;
      const stop=q.stops.includes(f),active=f>=q.low&&f<=q.high;
      const invalid=proposed?bad:!plan.cores.some(r=>r.id===c.id);
      const ink=invalid?'#c7442c':q.lift?'#195675':'#252927',fill=invalid?'#ffe1db':q.lift?'#cfeaf5':'#ffe324';
      out+=A.coreSVG(q,stroke,f,{ink,fill,picked:picked||proposed});
      const box=bounds(stop?q.expanded:q.hull);
      blocked.push(box);
      if(stop)blocked.push(bounds(q.front));
      if(!proposed)tags.push({box,ink,id:c.id,bypass:active&&!stop});
    }
    // 文字避让梯段、井口和门前区域。图面过密时保留几何，编号仍能在右侧列表查询。
    for(const {box:[l,b,r,t],ink,id,bypass} of tags){
      const dx=toPx(bypass?43:30),dy=toPx(10),gap=toPx(6),cx=(l+r)/2,cy=(b+t)/2;
      const candidates=[[cx,t+dy+gap],[cx,b-dy-gap],[r+dx+gap,cy],[l-dx-gap,cy]];
      for(const [x,y] of candidates){
        if(Math.abs(x-map.x)+dx>toPx(w/2-4)||y+dy>map.y+toPx(h/2-62)||y-dy<map.y-toPx(h/2-42))continue;
        if(blocked.some(([a,b,c,d])=>x+dx>a&&x-dx<c&&y+dy>b&&y-dy<d))continue;
        const str=idName(a,id)+(bypass?' · 封闭':'');
        out+='<g pointer-events="none"><rect x="'+(x-dx)+'" y="'+(-y-dy)+'" width="'+2*dx+'" height="'+2*dy+'" fill="'+ink+'"/>'+label([x,y-toPx(4)],str,'white',10)+'</g>';
        blocked.push([x-dx,y-dy,x+dx,y+dy]);break;
      }
    }
    svg.innerHTML=out;
    root.classList.toggle('ca-placing',!!place);
    byId('caMapTitle').innerHTML='<b>'+String(f).padStart(2,'0')+' F</b>　楼层平面　<small>+ '+nice(A.floorZ(m,f))+' m</small>';
    byId('caMapHint').textContent='网格 '+(scale<.04?'5':'1')+' m　·　拖动放置　 R 旋转　 F 全览　 Esc 取消';
  }
  function sync(){
    ensure();const {enabled,view}=get();
    const shown=enabled&&view.mode==='plan';
    root.hidden=!shown;
    root.parentNode.classList.toggle('ca-mode',shown);
    if(shown)draw();
    else place=ghost=drag=null;
  }
  return {renderPanel,bind,sync,reset,cancel,changeFloor,key};
}
