/* 主工作台道路工具。编辑的是本地规则副本，精算与提交使用不同请求。 */
(function(){
  'use strict';
  const panel=$('roads'),field=$('roadInputs'),json=$('rules'),meter=$('roadMeter');
  const names={draw:'直线',curve:'曲线',stroke:'手绘',move:'编辑',branch:'分支'};
  const tips={
    draw:'左键连续落点，Shift 正交。回车或右键结束本条，继续点选起点。',
    curve:'拖出圆弧，或落点后拖动切线。Shift 正交。回车或右键结束本条，继续画路。',
    stroke:'按住拖动画路，松开成形。Shift 锁水平或垂直，Ctrl 暂停吸附。',
    move:'拖动中线、端点或切线柄。单击地块可建楼。按住 Alt 拖动画布。',
    branch:'从道路中线接出支路。拖动终点设弯度，按住 Shift 锁水平或垂直。'
  };
  const blank=()=>({version:1,network:true,seed:19,radiusCm:600,roads:[],planting:{enabled:false},overrides:{},exclusions:[]});
  const defaults=()=>({widthCm:800,bikeCm:150,walkCm:300,depthCm:1200,frontCm:1200});
  let active=false,busy=false,rules,initial,index=-1,mode='draw',anchor=null,gesture=null,hover=null,target=null;
  const linked=$('roadLink');
  let fitted=[],proposed=new Map(),solveFailed=false;
  let history=[],future=[],template,base,guide=null,lot=null,invalid='',focusInput=null,spaceHeld=false,ortho=false,previous;
  let display=[],solved=null,revision=0,running=false,queued=null,preciseKey='',cacheLines=[],asyncFrame=0,lastError='';
  const segment=()=>rules?.roads[index]||template;
  const m=n=>Math.round(n*1000)/100000;
  const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const xy=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]];
  const shiftBy=(p,x,y)=>[p[0]+x,p[1]+y,p[2]];
  const near=(a,b)=>a&&b&&a[2]===b[2]&&len(a,b)<.05;
  const cross=(p,q)=>p[0]*q[1]-p[1]*q[0];
  const changed=()=>invalid||JSON.stringify(rules)!==initial;
  const layer=()=>segment()?.a?.[2]??0;
  const describe=()=>({draftId:draft.draftId,revision:draft.revision});
  const stale=()=>base.draftId!==draft.draftId||base.revision!==draft.revision;
  function msg(text,bad=false){
    $('roadNote').textContent=text;
    $('roadNote').classList.toggle('bad',bad);
    if(bad){lastError=text;note(text,true);}
    else if(lastError&&$('note').textContent===lastError){
      lastError='';note('单击落点，拖动调弯度 · 右键结束 · Esc 取消当前操作');
    }
  }
  function actions(){
    if(!active)return;
    window.LayoutWorkspace?.site();
    window.OriginalRoads?.update(rules,busy||!!gesture);
    $('undo').disabled=busy||!history.length;
    $('redo').disabled=busy||!future.length;
    $('generate').disabled=busy||!!invalid||(!rules.roads.length&&!rules.parcelEdits?.length&&!rules.spaces?.length&&!street)||!online;
    $('roadBuild').disabled=busy||!lot||(lot.buildable===false&&!lot.buildingId)||!!invalid||!online;
    $('roadAdd').disabled=$('roadRemove').disabled=index<0;
    $('roadClear').disabled=!rules.roads.length;
    $('roadExit').disabled=busy;
    for(const id of ['export','save','apply','preview','reload','load','cancel','previous','cityPick','focusSelection','level'])$(id).disabled=true;
  }
  let suspended;
  function checkpoint(){
    if(!active)return suspended;
    if(busy||gesture||window.BlockPlanner?.saving)throw Error('请先完成当前道路编辑。');
    return {rules,index,template,anchor,history,future,mode,base,initial,linked:linked.checked,
      raw:invalid&&document.activeElement===json?json.value:null,
      camera:{...cam},block:window.BlockPlanner?.snapshot(),wasBlock:!!window.BlockPlanner?.active};
  }
  function suspend(){
    if(!active)return true;
    if(busy||gesture||invalid||window.BlockPlanner?.saving){
      note('请先完成当前道路或街坊操作。',true);return false;
    }
    suspended=checkpoint();
    return exit(true);
  }
  function enter(){
    if(active||busy||pending||drag)return;
    const memo=suspended;suspended=null;
    const resume=memo&&memo.base.draftId===draft.draftId&&memo.base.revision===draft.revision;
    rules=clone(street||blank());template=defaults();base=describe();
    fitted=arr().filter(c=>c.kind==='city_building' && c.cityLotFit && !c.cityLotFit.survey && !c.locked && !c.generatedBy);
    proposed.clear();linked.checked=false;solveFailed=false;
    $('roadLinkField').hidden=!fitted.length;
    $('roadLinkCount').textContent=fitted.length+' 栋';
    initial=JSON.stringify(rules);history=[];future=[];invalid='';focusInput=null;
    anchor=hover=target=gesture=lot=null;index=rules.roads.length?0:-1;
    if(resume){
      ({rules,index,template,history,future,initial}=memo);
      linked.checked=memo.linked;
    }
    preciseKey='';solved=null;display=[];
    active=true;panel.hidden=false;$('streetBar').hidden=false;document.body.classList.add('street-mode');
    previous={selection:selection.slice(),level:$('level').value};
    selection=[];choose('street');LayoutTerminal.panel('build');$('siteInspector').scrollTop=0;
    CityWhite.split();
    if(!plan.clientWidth||!white.clientWidth){
      $('whiteQuality').value='detail';
      document.querySelector('#modes [data-mode=both]').click();
      CityWhite.layout();
    }
    $('level').value='all';ui();
    if(!objects.size){
      cam.x=cam.y=cam.modelZ=0;cam.zoom=1;
      cam.scale=Math.min(.1,plan.clientWidth/9000,plan.clientHeight/7500);
    }
    manualView=true;
    setMode(resume?memo.mode:index<0?'draw':'move');
    if(resume)anchor=memo.anchor;
    fields();refresh();
    window.BlockPlanner?.roads();
    if(resume){
      Object.assign(cam,memo.camera);
      window.BlockPlanner?.restore(memo.block);
      if(memo.wasBlock)window.BlockPlanner?.open();
      else if(memo.raw){json.value=memo.raw;alertInvalid('规则无效，请核对未完成的道路规则。');}
      paint();
    }else{
      if(index>=0)fitRoads();
      if(memo)msg('草案版本已改变，按最新道路重新计算。',true);
    }
  }
  function exit(force=false){
    if(!active)return true;
    if(busy||(!force&&(changed()||window.BlockPlanner?.dirty)&&!confirm('放弃未写入的道路和街坊试排并退出？')))return false;
    window.RoadPresets?.cancel();
    window.BlockPlanner?.close();
    active=false;revision++;queued=null;gesture=anchor=hover=guide=target=lot=null;
    proposed.clear();fitted=[];ortho=spaceHeld=false;
    if(asyncFrame)cancelAnimationFrame(asyncFrame);asyncFrame=0;
    panel.hidden=true;$('streetBar').hidden=true;document.body.classList.remove('street-mode');
    plan.style.cursor='';
    $('load').disabled=$('save').disabled=$('level').disabled=false;
    $('export').disabled=false;
    selection=previous.selection.filter(id=>objects.has(id));
    if([...$('level').options].some(o=>o.value===previous.level))$('level').value=previous.level;
    choose('pick');ui();paint();return true;
  }
  function snapState(){return {rules:clone(rules),index,anchor:anchor&&clone(anchor)};}
  function remember(s){
    if(!s||JSON.stringify(s.rules)===JSON.stringify(rules))return;
    history.push(s);if(history.length>72)history.shift();
    future=[];actions();
  }
  function rewind(redo){
    if(busy)return;
    if(gesture)return cancel();
    const a=redo?future:history,b=redo?history:future;
    if(!a.length){anchor=hover=null;refresh();return;}
    b.push(snapState());
    const state=a.pop();rules=state.rules;index=state.index;
    anchor=state.anchor;hover=target=lot=null;invalid='';focusInput=null;
    if(anchor&&mode==='move')setMode('draw',true);
    fields();refresh();
  }
  function setMode(next,keep=false){
    window.RoadPresets?.cancel();
    mode=next;
    target=null;
    if(!keep)anchor=hover=null;
    for(const b of $('roadModes').children)b.setAttribute('aria-pressed',String(b.dataset.roadMode===mode));
    $('roadHelp').textContent=tips[mode];
    plan.style.cursor=mode==='move'?'default':'crosshair';
    updateMeter();
  }
  function redisplay(){
    if(!preciseKey||invalid||guide||preciseKey!==JSON.stringify(rules))return refresh();
    clearLot();updateMeter();actions();summary(solved);paint();
  }
  function cancel(){
    if(gesture){const s=gesture.before;gesture=null;
      if(s){rules=s.rules;index=s.index;anchor=s.anchor;}
    }else anchor=null;
    hover=target=null;fields();refresh();
  }
  function finish(){
    if(busy)return;
    if(gesture)cancel();
    guide=null;setMode(mode==='branch'?'draw':mode);redisplay();
  }
  function updateMeter(){
    const seg=guide||rules.roads[index];
    const length=gesture?.fitted?.reduce((n,s)=>n+lengthOf(s),0)??(seg?lengthOf(seg):0);
    const direct=ortho&&mode!=='move';
    const line=direct&&(gesture?.fitted?.[0]||guide);
    const axis=line?(line.a[1]===line.b[1]?' X':' Y'):'';
    meter.textContent=(direct?'SHIFT 正交'+axis:names[mode])+'  /  '+(length?(length/100).toFixed(1)+' m':(anchor?'请落下一点':mode==='stroke'?'按住画路':'请落起点'));
    meter.toggleAttribute('data-ortho',direct);
    if(line)$('xy').textContent='X '+round(line.b[0])+'　 Y '+round(line.b[1])+' cm';
    $('roadStop').hidden=mode==='move';
    $('roadEnd').disabled=mode==='move';
    $('roadBranch').disabled=!rules.roads.length;
  }
  function fitRoads(){
    if(!display.length)return;
    frame(display.concat(CityWhite.lots()),true);manualView=true;
    $('focusSelection').classList.remove('on');focusedIds=[];
  }
  function clearLot(){
    lot=null;$('roadBuild').hidden=true;
  }
  function pickLot(v){
    if(!v||busy)return;
    if(!preciseKey)return msg('请结束绘制后再选择地块。',true);
    lot=v;$('roadBuild').hidden=false;
    $('roadBuild').textContent=(v.buildingId?'编辑建筑':'在此建楼')+'　'+CityWhite.lotLabel(v);
    msg(v.buildable===false?'地块过窄，请先在地块编辑中合并或扩建。':'地块面积 '+(v.areaM2??v.sizeCm[0]*v.sizeCm[1]/1e4).toFixed(1)+' m² · 虚线为楼体轮廓');
    actions();paint();
  }
  function pick(id){
    if(typeof id==='object'&&id)return pickLot(id);
    const i=rules.roads.findIndex(r=>id?.startsWith('street/'+r.id+'/'));
    if(i>=0){index=i;setMode('move');clearLot();fields();paint();}
  }

  // 只有已确认规则才会进入草案。在场景发生外部变化时，保留本地编辑以便核对。
  async function commit(build){
    if(busy||invalid||!online)return;
    if(stale())return msg('草案已在别处变更。请先复制完整规则，再重新进入道路工具。',true);
    const selected=build&&lot?.id;
    if(build&&!selected)return;
    const saved=clone(rules);
    busy=true;revision++;queued=null;actions();panel.inert=true;
    msg(rules.district?'正在校验红线内道路…':'正在校验完整路网…');
    try{
      const have=saved.roads.length>0||saved.parcelEdits?.length||saved.spaces?.length||saved.district;
      const {result:r,edits}=have?(preciseKey===JSON.stringify(saved)&&solved?
        {result:solved,edits:proposed}:await solve(saved,false)):
        {result:{components:[],lots:[],junctions:[],issues:[]},edits:new Map()};
      if(stale())throw Error('草案在校验期间已变化，未覆盖现有内容。');
      if(r.issues?.length)throw Error(r.issues.map(i=>i.reason).join('，'));
      if(build&&!r.lots.some(l=>l.id===selected))throw Error('地块已变化，请重新选择。');
      if(r.components.some(c=>objects.has(c.id)&&objects.get(c.id).generatedBy!=='street'))throw Error('道路与手工构件 ID 冲突');
      const reflow=r.parcelReflow;
      if(reflow&&(reflow.dropped.length||reflow.moved.length)){
        const info=[];
        if(reflow.moved.length)info.push('临街地块编号联动变更 · '+reflow.moved.map(v=>v.join(' → ')).join('、'));
        if(reflow.dropped.length)info.push('以下临街地块无法原样适配，将重置其手调边界或合并记录，并移除已失效的台地标高。\n'+reflow.dropped.join('、'));
        if(!confirm(info.join('\n')+'\n是否按当前预览写入？取消将保留本地路网草图。'))return;
        if(stale())throw Error('草案已在确认期间变化，请重新校验。');
      }
      if(!have&&street&&!confirm('清除草案中的道路？保留已生成的楼栋。'))return;
      // 只提交规则，服务端按当前版本统一生成并返回增量，避免把数千件铺装重新上传。
      const next=have?(reflow?.rules||saved):null;
      const transfer=window.OriginalRoads?.prepare(next);
      if(transfer===false)return;
      if(changed()||edits.size)await patch([...edits.values(),...(transfer?.put||[])],transfer?.remove||[],
        {street:next,...base,strictRevision:true});
      const actual=selected&&draft.streetReview?.lots?.find(v=>v.id===selected);
      busy=false;exit(true);
      const warnings=draft.streetReview?.lotWarnings||[];
      note(have?r.junctions.length+' 个路口 · '+r.lots.length+' 块地 · '+r.components.length+' 个构件'+
        (warnings.length?' · '+warnings.length+' 栋需复核地块，已保留原位置':''):'已清除道路',!!warnings.length);
      if(actual)CityEditor.openLot(actual);
    }catch(e){msg(e.message,true);}
    finally{busy=false;panel.inert=false;actions();}
  }

  function curveAt({a,b,c1,c2},t){
    if(!c1||!c2)return xy(a,b,t);
    const v=1-t;
    return [0,1].map(i=>v*v*v*a[i]+3*v*v*t*c1[i]+3*v*t*t*c2[i]+t*t*t*b[i]).concat(a[2]);
  }
  function samples(seg,n){
    if(!seg.c1||!seg.c2)return [seg.a,seg.b];
    return Array.from({length:n+1},(_,i)=>curveAt(seg,i/n));
  }
  function lengthOf(seg){
    const line=samples(seg,20);
    return line.slice(1).reduce((a,p,i)=>a+len(p,line[i]),0);
  }
  function getTemplate(){
    const s=segment(),out={};
    for(const k of ['widthCm','bikeCm','walkCm','depthCm','frontCm'])out[k]=s[k]??defaults()[k];
    return out;
  }
  function newId(used=new Set(rules.roads.map(r=>r.id))){
    let n=1;while(used.has('road_'+n))n++;
    return 'road_'+n;
  }
  function stroke(g,p,free,preview){
    const limit=(rules.district?2400:48)-rules.roads.length;
    const end=drawPoint(g.start,p,free);
    if(free)target=null;
    const opts=getTemplate();
    const points=[...g.points,end];
    const widthCm=opts.widthCm+2*(opts.bikeCm+opts.walkCm);
    let pieces=ortho?(len(g.start,end)>=400?[{a:g.start,b:end}]:[]):StreetStroke.fit(points,{widthCm,limit,preview});
    if(!pieces.length&&preview&&len(g.start,end)>1)pieces=[{a:g.start,b:end}];
    const used=new Set(rules.roads.map(r=>r.id));
    g.fitted=pieces.map(v=>{
      const id=newId(used);used.add(id);
      return {...opts,...v,id};
    });
    if(preview&&len(g.points.at(-1),p)*cam.scale>=2)g.points.push([p[0],p[1],g.start[2]]);
  }
  function newRoad(a,b,tangent,out,quick=false){
    const v={...getTemplate(),id:newId(),a,b};
    if(!ortho&&(mode==='curve'||out||tangent)){
      const d=len(a,b);
      const initial=xy(a,b,1/3),final=xy(a,b,2/3);
      if(quick||mode==='curve'&&!tangent&&!out){
        v.c1=shiftBy(initial,-(b[1]-a[1])*.2,(b[0]-a[0])*.2);
        v.c2=shiftBy(final,-(b[1]-a[1])*.2,(b[0]-a[0])*.2);
      }else{
        v.c1=tangent?xy(a,tangent,Math.min(1,d/Math.max(1,len(a,tangent))*.75)):initial;
        v.c2=out?xy(b,out,-1):final;
      }
    }
    return v;
  }
  function candidate(){
    if(gesture?.kind==='new')return gesture.seg;
    if(anchor&&hover){
      const end=drawPoint(anchor.p,hover.p,hover.free);
      if(len(anchor.p,end)>20)return newRoad(anchor.p,end,anchor.tangent);
    }
    return null;
  }
  function projection(seg,p){
    const pts=samples(seg,32);
    let best=Infinity,t=0;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dy=b[1]-a[1];
      const f=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
      const d=len(xy(a,b,f),p);
      if(d<best){best=d;t=(i-1+f)/(pts.length-1);}
    }
    if(seg.c1){
      let lo=Math.max(0,t-.04),hi=Math.min(1,t+.04);
      for(let i=0;i<30;i++){
        const x=(2*lo+hi)/3,y=(lo+2*hi)/3;
        if(len(curveAt(seg,x),p)<len(curveAt(seg,y),p))hi=y;else lo=x;
      }
      t=(lo+hi)*.5;
    }
    const q=curveAt(seg,t);
    return {p:q,t,d:len(q,p)*cam.scale};
  }
  function findRoad(p,skip=-1){
    let best;
    for(const [i,v] of rules.roads.entries()){
      if(i===skip||v.a[2]!==layer())continue;
      const result=projection(v,p);
      if(result.d<12&&(!best||result.d<best.d))best={...result,i};
    }
    return best;
  }
  function hitHandle(p){
    for(const k of ['c1','c2','a','b']){
      if(index>=0&&segment()[k]&&len(p,segment()[k])*cam.scale<=10)return {i:index,k};
    }
    for(const [i,r] of rules.roads.entries())for(const k of ['a','b']){
      if(i!==index&&len(p,r[k])*cam.scale<=10)return {i,k};
    }
  }
  function snapPoint(p,skip=-1,free=false){
    const z=layer();
    if(!free){
      for(const [i,v] of rules.roads.entries())if(i!==skip){
        for(const end of [v.a,v.b])if(end[2]===z&&len(end,p)*cam.scale<12){
          target=[...end];return target;
        }
      }
      const v=findRoad(p,skip);
      if(v){target=v.p;return target;}
    }
    target=null;
    return free?[p[0],p[1],z]:[snap(p[0]),snap(p[1]),z];
  }
  // 将三次曲线按导数零点分成单调段，求与正交轴的全部交点，包含相切和同一条路多次穿轴。
  function axisCrossings(r,k,h,take){
    const a=r.a[k]-h,b=r.b[k]-h;
    if(!r.c1||!r.c2){
      if(a*b<0)take(xy(r.a,r.b,a/(a-b)));
      return;
    }
    const u=r.c1[k]-h,v=r.c2[k]-h;
    if(Math.min(a,b,u,v)>0||Math.max(a,b,u,v)<0)return;
    const A=b-3*v+3*u-a,B=2*(v-2*u+a),C=u-a;
    const cuts=[0,1],add=t=>{if(t>0&&t<1)cuts.push(t);};
    const D=B*B-4*A*C;
    if(Math.abs(A)<1e-9){if(Math.abs(B)>1e-9)add(-C/B);}
    else if(D>=0){add((-B-Math.sqrt(D))/(2*A));add((-B+Math.sqrt(D))/(2*A));}
    cuts.sort((x,y)=>x-y);
    for(let i=1;i<cuts.length;i++){
      let lo=cuts[i-1],hi=cuts[i];
      const f=curveAt(r,lo)[k]-h,q=curveAt(r,hi),g=q[k]-h;
      if(Math.abs(g)<1e-7)take(q);
      if(f*g>=0)continue;
      for(let n=0;n<38;n++){
        const mid=(lo+hi)/2;
        if(f*(curveAt(r,mid)[k]-h)>0)lo=mid;else hi=mid;
      }
      take(curveAt(r,(lo+hi)/2));
    }
  }
  function drawPoint(start,p,free){
    if(!ortho)return snapPoint(p,-1,free);
    // 在世界 XY 中先选轴，只吸附该轴上的点。保留从斜路、曲线吸附得到的非网格起点。
    const axis=Math.abs(p[0]-start[0])>=Math.abs(p[1]-start[1])?0:1;
    const fixed=1-axis,end=[...start];
    end[axis]=free?p[axis]:snap(p[axis]);
    target=null;
    if(free)return end;
    let nearest=12/cam.scale;
    function take(q){
      const d=Math.abs(q[axis]-p[axis]);
      if(d>=nearest)return;
      nearest=d;target=[...start];target[axis]=q[axis];
    }
    for(const r of rules.roads){
      if(r.a[2]!==start[2])continue;
      for(const q of [r.a,r.b])if(Math.abs(q[fixed]-start[fixed])<1e-7)take(q);
      axisCrossings(r,fixed,start[fixed],take);
    }
    return target||end;
  }
  function link(before,i,next,free=false){
    const old=before[i];
    const roads=clone(before);
    if(!free)for(const [j,other] of before.entries())if(j!==i){
      for(const k of ['a','b']){
        const e=other[k];
        const mate=near(e,old.a)?next.a:near(e,old.b)?next.b:null;
        const attach=mate?null:projection(old,e);
        if(!mate&&(attach.d/cam.scale>.25||old.a[2]!==e[2]))continue;
        const moved=mate||curveAt(next,attach.t);
        roads[j][k]=[...moved];
        const ctrl=k==='a'?'c1':'c2';
        if(other[ctrl]){
          const v=other[ctrl];
          const k0=near(e,old.a)?'c1':'c2';
          const a=old[k0],b=next[k0];
          if(mate&&a&&b&&Math.abs(cross([a[0]-e[0],a[1]-e[1]],[v[0]-e[0],v[1]-e[1]]))<.001*len(a,e)*len(v,e))
            roads[j][ctrl]=xy(mate,b,-len(v,e)/Math.max(1,len(b,mate)));
          else roads[j][ctrl]=shiftBy(v,moved[0]-e[0],moved[1]-e[1]);
        }
      }
    }
    roads[i]=next;rules.roads=roads;
  }
  function moveSelected(before,i,k,p,free){
    const road=clone(before[i]);
    const prev=road[k];
    road[k]=[p[0],p[1],prev[2]];
    const control=k==='a'?'c1':k==='b'?'c2':null;
    if(control&&road[control])road[control]=shiftBy(road[control],p[0]-prev[0],p[1]-prev[1]);
    link(before,i,road,free);
  }
  // 本地实时预览。编辑几何只存在视窗列表中，不写 objects 或协作历史。
  function quickItems(roads){
    const out=[];
    for(const r of roads){
      const pts=samples(r,clamp(Math.ceil(lengthOf(r)/400),10,36));
      const half=(r.widthCm??800)/2,bike=r.bikeCm??0,walk=r.walkCm??350;
      // 同一个横断面的相邻面片复用完全一致的边，拖动时弯道外侧不露缝。
      const normal=pts.map((p,i)=>{
        const a=i===pts.length-1&&r.c2&&len(r.c2,p)>1?r.c2:pts[i-1]||p;
        const b=i===0&&r.c1&&len(r.c1,p)>1?r.c1:pts[i+1]||p;
        const d=Math.max(.01,len(a,b));
        return [(a[1]-b[1])/d,(b[0]-a[0])/d];
      });
      const mid=xy(r.a,r.b,.5);
      function strip(role,offset,width,z,height){
        if(!width)return;
        const band=pts.map((p,i)=>[offset-width*.5,offset+width*.5].map(d=>[
          p[0]-mid[0]+d*normal[i][0],p[1]-mid[1]+d*normal[i][1]
        ]));
        const rings=band.slice(1).map((v,i)=>[band[i][0],v[0],v[1],band[i][1]]);
        out.push({kind:'asset_mesh',role,generatedBy:'street',id:'street/'+r.id+'/live/'+out.length,
          positionCm:[mid[0],mid[1],mid[2]+z],yawDegrees:0,planFootprintsCm:rings,
          sizeCm:[Math.max(1,len(r.a,r.b)),width,height],level:1});
      }
      if(len(r.a,r.b)<1)continue;
      strip('road',0,(half+bike)*2,r.rainProfile?-35:-25,20);
      for(const sign of [-1,1]){
        strip('walk',sign*(half+bike+walk*.5),walk,-25,25);
        strip('bike',sign*(half+bike*.5),bike,r.rainProfile?-15:-5,1);
      }
    }
    return out;
  }
  // 仅在用户主动开启后，按原地块 ID 重算楼体。自由体量、锁定和失去地块的楼栋保留原位。
  linked.onchange=()=>{proposed.clear();if(solveFailed)invalid='';solveFailed=false;refresh();};
  async function solve(input,live,isCurrent=()=>true){
    const edits=new Map();
    const reflowRoads=!input.district&&!!street?.parcelEdits?.length&&!!input.parcelEdits?.length;
    const trial={rules:input,previewCurve:live,reflowRoads};
    if(window.OriginalRoads?.previewing(input))trial.previewOriginalRoads=true;
    const result=await api('street',trial);
    if(!isCurrent()||!linked.checked||!fitted.length)return {result,edits};
    const lots=new Map(result.lots.map(l=>[l.id,l])),fitPreview={};
    for(const c of fitted){
      const lot=lots.get(c.cityLotId);
      if(!lot)continue;
      const b=CityRecipe.scan([c]).find(item=>item.anchorId===c.id);
      const s=CityRecipe.init(b,[c]);
      const z=s.positionCm[2];
      CityRecipe.applyFit(s,lot,c.cityLotFit.setbackCm);
      s.positionCm[2]=z;
      if(s.positionCm.every((v,i)=>Math.abs(v-c.positionCm[i])<.002)&&
          Math.abs(s.yawDegrees-(c.yawDegrees||0))<.001&&JSON.stringify(s.fit)===JSON.stringify(c.cityLotFit))continue;
      const model=CityForm.build(s.params,s.fit);
      const next=CityRecipe.changes(b,[c],s,model).put[0];
      edits.set(c.id,next);
      fitPreview[c.id]={ring:next.planFootprintsCm[0],positionCm:next.positionCm,
        yawDegrees:next.yawDegrees,cityEntranceCm:next.cityEntranceCm,entryWidthCm:next.cityForm.entryWidthCm};
    }
    if(!edits.size||!isCurrent())return {result,edits};
    // 再按新楼体复核街角占用、灯位和门前地坪。一致的规则和楼体写入同一条历史。
    const revised=await api('street',{...trial,fitPreview});
    if(!live && revised.lotWarnings?.some(w=>edits.has(w.id)))throw Error('贴合后仍存在占地冲突，请调整路网或取消联动。');
    return {result:revised,edits};
  }
  function summary(result,count=rules.roads.length){
    $('streetCount').textContent=count+' 段';
    if(result||!count)$('blockCount').textContent=(result?.blocks?.length||0)+' 块';
    $('roadLinkCount').textContent=linked.checked?'将更新 '+proposed.size+' 栋':fitted.length+' 栋';
    const n=result?.lots?.length||0,issues=result?.issues||[],warnings=result?.lotWarnings||[];
    const available=result?.lots?.filter(l=>l.buildable!==false&&!l.occupiedBy&&!l.buildingId).length||0;
    $('roadStats').textContent=count+' 段 · '+(result?.junctions?.length||0)+' 路口 · '+available+' 可用地块';
    const flow=result?.parcelReflow;
    const review=flow?.dropped.length?'将重置 '+flow.dropped.length+' 块不再匹配的临街地界，写入前需确认':
      flow?.moved.length?'将调整 '+flow.moved.length+' 个地块编号，写入前需确认':'';
    $('roadWarnings').hidden=!issues.length&&!warnings.length&&!review;
    $('roadWarnings').textContent=[...issues.concat(warnings).slice(0,2).map(v=>v.reason),review].filter(Boolean).join('，');
    if(issues.length)msg('请修正道路冲突后再写入。',true);
    else if(!online)msg('离线绘制 · 连接工作台后可生成正式路网。');
    else if(!count)msg((street?.roads?.length?'写入后将清除原路网。':'点击平面图开始。')+
      (n?'保留 '+n+' 块手工地块。':''));
    else msg(result?'联动预览 · '+result.components.length+' 件'+(flow&&!review?' · '+flow.adjusted.length+' 块地界随路调整':''):'正在预览…');
  }
  async function drain(){
    if(running||!queued||!active)return;
    running=true;
    try{
      while(queued&&active){
        const request=queued;queued=null;
        try{
          const {result,edits}=await solve(request.rules,request.live,()=>active&&request.revision===revision);
          if(!active||request.revision!==revision)continue;
          proposed=edits;display=result.components;solved=result;
          preciseKey=request.live?'':JSON.stringify(request.rules);
          summary(result,request.rules.roads.length);
          if(!request.live)window.BlockPlanner?.solved(result);
          paint();
        }catch(e){
          if(active&&request.revision===revision){
            msg(e.message,true);
            if(!request.live){invalid=e.message;solveFailed=true;actions();}
          }
        }
      }
    }finally{running=false;}
  }
  function refresh(live=false){
    clearLot();guide=candidate();
    const roads=gesture?.fitted?[...rules.roads,...gesture.fitted]:guide?[...rules.roads,guide]:rules.roads;
    revision++;queued=null;solved=null;preciseKey='';
    if(!live||!roads.length)proposed.clear();
    display=quickItems(roads);cacheLines=roads.map(seg=>samples(seg,42));
    updateMeter();summary(null,roads.length);actions();paint();
    plan.dataset.streetPreview=String(revision);
    if(document.activeElement!==json&&!invalid)json.value=JSON.stringify(rules,null,2);
    if(!roads.length&&!rules.parcelEdits?.length&&!rules.spaces?.length){
      if(!live)window.BlockPlanner?.solved(null);
      return;
    }
    if(invalid)return;
    if(roads.some(r=>len(r.a,r.b)<(rules.district?1:400))){
      if(!live&&!guide)alertInvalid('街段不得短于 4 米，请拉开起点和终点。');
      return;
    }
    if(!online)return;
    queued={revision,rules:clone({...rules,roads}),live:live||!!guide};
    if(!asyncFrame)asyncFrame=requestAnimationFrame(()=>{asyncFrame=0;drain();});
  }

  function fields(){
    const r=segment(),s=$('roadSelect');
    const expanded=!!$('markingStyle')?.open;
    s.replaceChildren();
    if(index<0)s.add(new Option('新路默认值','-1'));
    for(const [i,v] of rules.roads.entries())s.add(new Option((i+1).toString().padStart(2,'0')+'  '+(v.name||(v.c1?'曲线':'直线'))+'  '+(lengthOf(v)/100).toFixed(1)+' m',i));
    s.value=String(index);
    const input=(key,label,min,max,value)=>'<label>'+label+'<input type="number" step="any" data-road="'+key+'" min="'+min+'" max="'+max+'" value="'+m(value)+'"></label>';
    const line=(k,label)=>input(k+'.0',label+' X',-10000,10000,r[k][0])+input(k+'.1',label+' Y',-10000,10000,r[k][1]);
    field.innerHTML='<div class="street-title">道路横断面 <small>米</small></div><div class="street-pair">'+
      input('widthCm','车行道',rules.district?1:3,60,r.widthCm??800)+input('bikeCm','单侧非机动车道',0,12,r.bikeCm??0)+
      input('walkCm','单侧人行道',rules.district?0:2,20,r.walkCm??350)+input('radiusCm',rules.district?'本段转弯半径':r.rainProfile?'原街转弯半径':'全网转弯半径',0,30,r.radiusCm??rules.radiusCm??600)+
      '</div><label class="street-total">道路总宽 / 米<input id="totalSpan" readonly tabindex="-1"></label>'+
      '<div class="street-flags">'+[['markings','标线与斑马线'],['fixtures','路灯与信号灯']].map(([k,t])=>'<label><input type="checkbox" data-feature="'+k+'" '+(rules[k]!==false?'checked':'')+'>'+t+'</label>').join('')+
      '</div>'+(window.StreetMarkings?.controls(rules,expanded)||'')+
      '<div class="street-title">临街地块 <small>米</small></div><div class="street-pair">'+
      input('frontCm','目标面宽',4,80,r.frontCm??1200)+input('depthCm','进深',4,80,r.depthCm??1200)+'</div>'+
      (index<0?'':'<details id="roadCoords"><summary>端点及控制柄 / 米</summary><div class="street-pair">'+
      line('a','起点')+line('b','终点')+(r.c1?line('c1','切线 A')+line('c2','切线 B'):'')+
      '</div><button id="roadConvert">'+(r.c1?'转为直线':'添加切线柄')+'</button></details>');
    if($('roadConvert'))$('roadConvert').onclick=()=>{
      const old=snapState();
      if(r.c1){delete r.c1;delete r.c2;}else{r.c1=xy(r.a,r.b,.32);r.c2=xy(r.a,r.b,.68);}
      link(old.rules.roads,index,r,false);
      invalid='';remember(old);setMode('move');fields();refresh();
    };
    updateFields();actions();
  }
  function updateFields(){
    const r=segment();
    $('totalSpan').value=m((r.widthCm??800)+2*((r.walkCm??350)+(r.bikeCm??0)));
    for(const el of field.querySelectorAll('[data-road]')){
      const [k,axis]=el.dataset.road.split('.');
      if(axis!=null&&r[k]&&document.activeElement!==el)el.value=m(r[k][axis]);
    }
  }
  function alertInvalid(message){solveFailed=false;invalid=message;queued=null;revision++;msg(message,true);actions();}
  function beginEdit(){if(!focusInput)focusInput=snapState();}
  function endEdit(){remember(focusInput);focusInput=null;}
  field.onfocusin=json.onfocus=beginEdit;
  field.onfocusout=json.onblur=endEdit;
  field.oninput=e=>{
    const t=e.target;
    if(t.id==='markDirection'){
      beginEdit();invalid='';rules.trafficSide=t.value;refresh();return;
    }
    if(t.dataset.mark){
      beginEdit();invalid='';
      if(!t.value||!t.validity.valid)return alertInvalid('标线尺度须在 50%–200% 之间。');
      const style=rules.markingStyle??={},row=style[t.dataset.mark]??={};
      if(t.type==='checkbox')row.enabled=t.checked;else row.scale=t.valueAsNumber/100;
      refresh();return;
    }
    if(!t.dataset.road&&!t.dataset.feature)return;
    beginEdit();invalid='';
    if(t.dataset.feature){
      rules[t.dataset.feature]=t.checked;
      if(t.dataset.feature==='markings'&&$('markingStyle'))$('markingStyle').querySelector('fieldset').disabled=!t.checked;
    }
    else{
      const bad=field.querySelector('input[data-road]:invalid')||[...field.querySelectorAll('input[data-road]')].find(el=>!el.value);
      if(bad)return alertInvalid('请修正'+bad.parentElement.textContent+'。');
      const [key,axis]=t.dataset.road.split('.'),value=round(t.valueAsNumber*100);
      if(key==='radiusCm'&&segment().rainProfile){
        for(const road of rules.roads)if(road.rainProfile)road.radiusCm=value;
      }
      else if(key==='radiusCm'&&rules.district)segment().radiusCm=value;
      else if(key==='radiusCm'){rules.radiusCm=value;for(const road of rules.roads)if(!road.rainProfile)delete road.radiusCm;}
      else if(axis!=null){const p=[...segment()[key]];p[axis]=value;moveSelected(rules.roads,index,key,p);}
      else segment()[key]=value;
    }
    if(anchor&&near(anchor.p,focusInput.rules.roads[index]?.b))anchor.p=[...segment().b];
    updateFields();refresh();
  };
  field.onchange=endEdit;
  json.oninput=()=>{
    beginEdit();
    try{
      const data=JSON.parse(json.value);
      if(!Array.isArray(data?.roads)||data.roads.some(r=>
        typeof r?.id!=='string'||!r.id||!!r.c1!==!!r.c2||
        (r.c1?['a','b','c1','c2']:['a','b']).some(k=>!Array.isArray(r[k])||r[k].length!==3||!r[k].every(Number.isFinite))))throw Error('道路需有 ID、起终点与有效的三维坐标。');
      rules=data;index=rules.roads.length-1;invalid='';setMode(index<0?'draw':'move');
      fields();refresh();
    }catch(e){alertInvalid('规则无效 · '+e.message);}
  };
  // 地块历史同路网共用一份规则。按来源重放合并关系，不能只看最终编号的前缀。
  function withoutRoads(example){
    if(busy||gesture)return;
    const next=blank(),edits=rules.parcelEdits||[],levels=rules.terraceLevels||{};
    if(rules.spaces?.length)next.spaces=clone(rules.spaces);
    if(!Array.isArray(edits)||invalid.startsWith('规则无效')){
      msg('请先修正规则，保留现有草图。',true);return;
    }
    const groups=new Map();
    for(const e of edits){
      if(!e?.id||!['create','shape','merge'].includes(e.op)||(e.op==='merge'&&!Array.isArray(e.ids))){
        msg('无法判断地块来源，请先修正地块编辑记录。',true);return;
      }
      if(e.op==='create'){
        groups.set(e.id,{manual:[e],steps:[e],street:false});continue;
      }
      const g={manual:[],steps:[],street:false};
      for(const id of e.op==='merge'?e.ids:[e.id]){
        const prev=groups.get(id);
        if(prev){g.manual.push(...prev.manual);g.steps.push(...prev.steps);}
        if(!prev||prev.street)g.street=true;
        groups.delete(id);
      }
      g.steps.push(e);groups.set(e.id,g);
    }
    const keep=new Set(),frozen=[],retained={},changes=[],lost=[],detached=[];
    const bindings=arr().filter(c=>c.cityLotId&&!c.generatedBy);
    const exact=preciseKey===JSON.stringify(rules)?solved:null;
    for(const [id,g] of groups){
      if(!g.manual.length){lost.push(id);continue;}
      let target=id;
      if(!g.street){
        for(const step of g.steps)keep.add(step);
      }else{
        // 混合地块依赖即将移除的临街编号。保存精算后的凹角、退线和原始分层，
        // 不用已抬高的台面 Z 作为新一轮的相对高度。
        const lot=exact?.lots.find(l=>l.id===id);
        if(!lot?.polygonCm?.length){
          msg('混合地块 '+id+' 缺少精算轮廓。请先结束绘制并完成校验，原草图已保留。',true);return;
        }
        const source=g.manual.find(e=>e.id===id)||g.manual[0];
        target=source.id;
        if(target!==id&&bindings.some(c=>c.cityLotId===id)){
          msg('混合地块 '+id+' 绑定了楼栋，转为手画编号会丢失关联。请先解除关联，已保留草图。',true);return;
        }
        const ring=lot.polygonCm,i=lot.frontageIndices?.[0]||0;
        frozen.push({op:'create',id:target,zCm:source.zCm??0,polygonCm:clone(ring.slice(i).concat(ring.slice(0,i)))});
        changes.push(id+(target===id?'':' → '+target));
      }
      if(Object.hasOwn(levels,id))retained[target]=levels[id];
    }
    const removed=Object.keys(levels).filter(id=>!groups.get(id)?.manual.length);
    for(const c of bindings)if(!groups.get(c.cityLotId)?.manual.length)detached.push(c.cityLotId);
    const kept=edits.filter(e=>keep.has(e)).concat(frozen);
    if(kept.length)next.parcelEdits=kept;
    if(Object.keys(retained).length)next.terraceLevels=retained;
    const list=ids=>ids.slice(0,6).join('、')+(ids.length>6?' 等 '+ids.length+' 块':'');
    if((changes.length||lost.length||removed.length||detached.length)&&!confirm([
      example?'当前道路及自动临街地块将被替换。':'清空道路将移除自动临街地块，保留独立手画地块与标高。',
      changes.length?'以下混合地块按现有轮廓转为独立地块，保留手动标高，取消道路联动和原合并记录。\n'+list(changes):'',
      lost.length?'移除临街地块编辑记录 · '+list(lost):'',
      removed.length?'移除临街台地标高 · '+list(removed):'',
      detached.length?'楼栋保留，需复核地块关联 · '+list(detached):'',
      '可在写入前撤销。是否继续？'
    ].filter(Boolean).join('\n')))return;
    return next;
  }
  $('roadExample').onclick=()=>{
    const next=withoutRoads(true);if(!next)return;
    const saved=snapState();
    const hand=arr().find(c=>c.id==='rain/street/road/solid');
    const [x,y]=hand?[hand.positionCm[0]-hand.sizeCm[0]/2-11000,hand.positionCm[1]]:[0,0];
    rules=next;
    rules.roads=[
      {id:'main',a:[x-6900,y-500,0],b:[x+6100,y-500,0],widthCm:1400,bikeCm:240,walkCm:400},
      {id:'side',a:[x+400,y-500,0],b:[x+1800,y+5500,0],widthCm:740,bikeCm:150,walkCm:310},
      {id:'road_1',a:[x-3881.4,y-500,0],b:[x-3881.4,y+3800,0],widthCm:840,bikeCm:240,walkCm:400}
    ];
    index=0;invalid='';remember(saved);setMode('move');fields();refresh();fitRoads();
    $('siteInspector').scrollTop=0;
  };
  $('roadSelect').onchange=e=>{index=+e.target.value;setMode('move');fields();redisplay();};
  $('roadRemove').onclick=()=>{
    if(index<0)return;
    if(rules.roads.length===1)return $('roadClear').click();
    const old=snapState();rules.roads.splice(index,1);index=Math.min(index,rules.roads.length-1);
    invalid='';remember(old);setMode(index<0?'draw':'move');fields();refresh();
  };
  $('roadClear').onclick=()=>{
    const next=withoutRoads(false);if(!next)return;
    const old=snapState();rules=next;index=-1;
    invalid='';remember(old);setMode('draw');fields();refresh();
  };
  $('roadAdd').onclick=()=>{
    const r=segment();if(index<0)return;
    setMode(r.c2?'curve':'draw');
    anchor={p:[...r.b],tangent:r.c2?xy(r.b,r.c2,-1):null};
    refresh();
  };
  for(const b of $('roadModes').children)b.onclick=()=>{
    const next=b.dataset.roadMode;
    setMode(next,!!anchor&&['curve','draw'].includes(next));
    if(anchor&&next==='draw')anchor.tangent=null;
    redisplay();
  };
  $('street').onclick=$('blankStreet').onclick=enter;
  $('streetImport').onclick=()=>window.RoadImport.open();
  function importRoads(roads,{replace=false}={}){
    if(busy||pending||drag||gesture||window.ParcelEditor?.active||window.TerrainEditor?.active)
      throw Error('请先完成当前编辑，再导入道路。');
    if(!Array.isArray(roads)||!roads.length)throw Error('没有可导入的中心线。');
    const current=active?rules:street;
    const remaining=(current?.district?2400:48)-(replace?0:current?.roads?.length||0);
    if(roads.length>remaining)throw Error('本路网还可导入 '+remaining+' 段。');
    const used=new Set(replace?[]:current?.roads?.map(r=>r.id));
    const incoming=roads.map((row,i)=>{
      const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
      if(!valid(row?.a)||!valid(row.b)||row.a[2]!==row.b[2]||len(row.a,row.b)<400||
          ((row.c1||row.c2)&&(!valid(row.c1)||!valid(row.c2)||row.c1[2]!==row.a[2]||row.c2[2]!==row.a[2])))
        throw Error('第 '+(i+1)+' 段需同高的三维坐标和至少 4 米的端点间距。');
      const id=typeof row.id==='string'&&/^[a-z0-9_-]{1,24}$/.test(row.id)&&!used.has(row.id)?row.id:newId(used);
      used.add(id);
      return {...defaults(),...clone(row),id};
    });
    if(!active)enter();
    if(!active)throw Error('未能进入道路编辑，请稍后重试。');
    const next=replace?withoutRoads(true):clone(rules);if(!next)return null;
    const saved=snapState();index=next.roads.length;
    rules=next;rules.network=true;rules.roads.push(...incoming);
    invalid='';remember(saved);setMode('move');fields();refresh();fitRoads();
    $('siteInspector').scrollTop=0;
    return {added:incoming.length,ids:incoming.map(r=>r.id)};
  }
  $('planRoad').onclick=()=>{
    enter();
    if(active&&!busy)setMode('stroke');
  };
  $('roadEnd').onclick=$('roadStop').onclick=finish;
  $('roadExit').onclick=$('roadReturn').onclick=()=>exit();
  $('roadFit').onclick=fitRoads;
  $('generate').onclick=()=>commit(false);
  $('roadBuild').onclick=()=>commit(true);
  function overlay(ctx){
    if(!active)return;
    if(window.BlockPlanner?.active)return BlockPlanner.overlay(ctx);
    ctx.save();
    function line(points,color,width,dash=[]){
      ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;
      points.forEach((v,i)=>ctx[i?'lineTo':'moveTo'](...screen(v)));
      ctx.stroke();
    }
    function marker(p,outer,inner,r=5,square=false){
      const [x,y]=screen(p);ctx.setLineDash([]);ctx.lineWidth=2;
      ctx.beginPath();
      if(square)ctx.rect(x-r,y-r,r*2,r*2);else ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=inner;ctx.fill();ctx.strokeStyle=outer;ctx.stroke();
    }
    for(const [i,list] of cacheLines.entries()){
      const on=i===index||i>=rules.roads.length;
      line(list,on?'#272a2b':'#3d4649',on?3:2);
      line(list,on?'#ffe300':'#fff',on?1.8:1,[8,4]);
      marker(list[0],'#252728','#fff',3.5);marker(list.at(-1),'#252728','#fff',3.5);
    }
    if(gesture?.points&&!ortho)line(gesture.points,'#005f9c',1.4,[3,4]);
    const v=gesture?.points?null:guide||rules.roads[index];
    if(v){
      if(v.c1){
        for(const [a,b] of [[v.a,v.c1],[v.b,v.c2]]){
          line([a,b],'#22292d',1.7,[4,3]);marker(b,'#fff','#1973b4',5,true);
        }
      }
      marker(v.a,'#1f2225','#ffe300',6);marker(v.b,'#1f2225','#ffe300',6);
    }
    if(anchor)marker(anchor.p,'#1f2225','#ffe300',7);
    if(target)marker(target,'#157958','#e2ffef',6,true);
    if(gesture?.out)line([gesture.seg.b,gesture.out],'#1779a5',1.5,[4,3]);
    window.RoadPresets?.overlay(ctx);
    ctx.restore();
  }

  function pointer(e){
    const r=plan.getBoundingClientRect();return toWorld([e.clientX-r.left,e.clientY-r.top]);
  }
  function intercept(e){e.stopImmediatePropagation();e.preventDefault();}
  // 原始采样与控制柄始终保留到落笔。即使鼠标静止，按下和松开 Shift 也要同步重画两个视窗。
  function draftSegment(g,p,free){
    g.last=p;g.free=free;
    if(g.kind==='stroke')return stroke(g,p,free,true);
    g.out=null;
    if(anchor&&g.moved&&!ortho){
      g.out=[p[0],p[1],layer()];
      const reach=len(anchor.p,g.start)*.7;
      if(len(g.start,g.out)>reach)g.out=xy(g.start,g.out,reach/len(g.start,g.out));
      g.seg=newRoad(anchor.p,g.start,anchor.tangent,g.out);
    }else if(g.moved){
      const origin=anchor?.p||g.start;
      g.seg=newRoad(origin,drawPoint(origin,p,free),null,null,mode==='curve');
    }else if(anchor)g.seg=newRoad(anchor.p,drawPoint(anchor.p,g.p,free),anchor.tangent);
  }
  function directKey(on){
    if(ortho===on)return;
    ortho=on;
    if(!active||busy||mode==='move')return;
    const g=gesture;
    if((g?.kind==='new'||g?.kind==='stroke')&&(g.moved||anchor)){
      draftSegment(g,g.last||g.p,g.free);
      refresh(true);
    }else if(anchor&&hover)refresh(true);
    else updateMeter();
  }
  function start(e){
    if(!active)return;
    intercept(e);
    if(!e.isPrimary||busy||gesture)return;
    if(e.button===2){finish();return;}
    plan.setPointerCapture(e.pointerId);
    const p=pointer(e);
    if(e.button===0&&!e.altKey&&!spaceHeld&&(window.BlockPlanner?.pick(p,e)||window.RoadPresets?.place(p)))return;
    const g=gesture={x:e.clientX,y:e.clientY,p,before:snapState(),id:e.pointerId};
    if(e.button===1||e.altKey||spaceHeld){g.kind='pan';g.cx=cam.x;g.cy=cam.y;return;}
    ortho=e.shiftKey;g.free=e.ctrlKey||e.metaKey;updateMeter();
    if(mode==='stroke'){
      if(rules.roads.length>=(rules.district?2400:48)){gesture=null;return msg('路网已满，请先删除街段。',true);}
      g.kind='stroke';g.start=snapPoint(p,-1,g.free);g.points=[g.start];
      clearLot();paint();return;
    }
    if(mode==='branch'&&!anchor){
      const r=findRoad(p);
      if(!r){gesture=null;return msg('请先在要分支的街道中线上落点。',true);}
      g.start=snapPoint(p);
    }else if(mode==='move'){
      const h=hitHandle(p),r=h||findRoad(p);
      if(r){
        index=r.i;g.kind=h?'handle':'center';g.k=h?.k;g.i=index;
        clearLot();fields();paint();return;
      }
      const parcel=CityWhite.lots().find(v=>{
        if(shaped(v))return touches(v,p);
        const q=local(v,p);return q.slice(0,2).every((n,i)=>Math.abs(n)<=v.sizeCm[i]/2);
      });
      if(parcel){pickLot(parcel.id);gesture=null;return;}
      clearLot();g.kind='pan';g.cx=cam.x;g.cy=cam.y;paint();return;
    }
    g.kind='new';g.start=g.start||snapPoint(p,-1,g.free);
    if(anchor)draftSegment(g,p,g.free);
    guide=g.seg;paint();
  }
  function motion(e){
    if(!active)return;
    intercept(e);
    if(busy)return;
    const p=pointer(e),g=gesture;
    $('xy').textContent='X '+snap(p[0])+'　 Y '+snap(p[1])+' cm';
    if(!g){
      if(window.RoadPresets?.hover(p))return;
      if(anchor){ortho=e.shiftKey;hover={p,free:e.ctrlKey||e.metaKey};refresh(true);}
      else if(mode==='move')plan.style.cursor=hitHandle(p)?'grab':findRoad(p)?'move':'default';
      else if(rules.roads.length){
        const old=target;
        snapPoint(p,-1,mode!=='branch'&&(e.ctrlKey||e.metaKey));
        if(old||target)paint();
      }
      return;
    }
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.moved&&Math.hypot(dx,dy)<3)return;
    g.moved=true;
    if(g.kind==='pan'){
      cam.x=g.cx-dx/cam.scale;cam.y=g.cy+dy/cam.scale;manualView=true;paint();return;
    }
    if(g.kind==='stroke'||g.kind==='new'){
      ortho=e.shiftKey;
      draftSegment(g,p,e.ctrlKey||e.metaKey);
    }else if(g.kind==='handle'){
      moveSelected(g.before.rules.roads,g.i,g.k,g.k.startsWith('c')?p:snapPoint(p,g.i,e.shiftKey),e.shiftKey);
      updateFields();
    }else{
      const r=clone(g.before.rules.roads[g.i]);
      for(const k of ['a','b','c1','c2'])if(r[k])r[k]=shiftBy(r[k],snap(p[0]-g.p[0]),snap(p[1]-g.p[1]));
      link(g.before.rules.roads,g.i,r,e.shiftKey);updateFields();
    }
    invalid='';refresh(true);
  }
  function end(e){
    if(!active)return;
    intercept(e);
    const g=gesture;if(!g||g.id!==e.pointerId)return;
    ortho=e.shiftKey;
    if(g.kind==='new')draftSegment(g,pointer(e),e.ctrlKey||e.metaKey);
    gesture=null;target=hover=null;
    if(g.kind==='pan')return;
    if(g.kind==='stroke'){
      try{stroke(g,pointer(e),e.ctrlKey||e.metaKey,false);}
      catch(err){target=null;refresh();return msg(err.message,true);}
      target=null;
      if(!g.fitted.length){refresh();return msg('请按住并画出更长的街段。',true);}
      rules.roads.push(...g.fitted);index=rules.roads.length-1;
    }else if(g.kind==='new'){
      if(!g.seg){
        anchor={p:g.start};guide=null;clearLot();updateMeter();paint();
        msg('已定起点 · 点击下一点或拖动终点切线');
        return;
      }
      if(len(g.seg.a,g.seg.b)<400){refresh();return msg('街段至少 4 米，曲线建议 15 米以上。',true);}
      if(rules.roads.length>=(rules.district?2400:48)){refresh();return msg('路网已满，请先删除街段。',true);}
      rules.roads.push(g.seg);index=rules.roads.length-1;
      anchor={p:g.seg.b,tangent:g.seg.c2?xy(g.seg.b,g.seg.c2,-1):null};
      if(mode==='branch')setMode(g.seg.c2?'curve':'draw',true);
    }else if(!g.moved&&g.kind==='handle'&&['a','b'].includes(g.k)&&mode!=='move'){
      anchor={p:[...segment()[g.k]]};
    }
    invalid='';remember(g.before);fields();redisplay();
  }
  for(const [name,fn] of Object.entries({pointerdown:start,pointermove:motion,pointerup:end,
    pointerleave:()=>{
      if(!active||busy||gesture)return;
      if(anchor&&hover){hover=target=null;refresh();}
      else if(target){target=null;paint();}
    },
    pointercancel:()=>{if(active&&gesture)cancel();},dblclick:e=>{if(active)intercept(e);},
    contextmenu:e=>{if(active)intercept(e);}}))plan.addEventListener(name,fn,true);
  for(const name of ['undo','redo'])$(name).addEventListener('click',e=>{
    if(active){intercept(e);rewind(name==='redo');}
  },true);
  window.addEventListener('keydown',e=>{
    if(!active||document.querySelector('dialog[open]'))return;
    if(e.key==='Shift'){directKey(true);return;}
    if(e.target.matches('input,textarea,select')&&e.key!=='Escape')return;
    const key=e.key.toLowerCase();
    if(e.key==='Escape'&&!document.body.dataset.solo){
      intercept(e);
      if(window.RoadPresets?.cancel())return paint();
      if(gesture||anchor)cancel();else if(lot){clearLot();paint();}else exit();
    }else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){
      intercept(e);rewind(key==='y'||e.shiftKey);
    }else if(e.key==='Delete'){intercept(e);$('roadRemove').click();}
    else if(e.key==='Enter'){intercept(e);finish();}
    else if(key==='f'){intercept(e);fitRoads();}
    else if(e.key===' '&&!e.target.matches('button')){intercept(e);spaceHeld=true;}
  },true);
  window.addEventListener('keyup',e=>{if(e.key===' ')spaceHeld=false;if(e.key==='Shift')directKey(e.shiftKey);},true);
  window.addEventListener('blur',()=>{spaceHeld=false;directKey(false);});
  window.StreetCanvas=Object.freeze({
    get active(){return active;},get dirty(){return active&&!!changed();},
    get precise(){return !!preciseKey&&preciseKey===JSON.stringify(rules);},
    context:()=>({mode:names[mode],name:index>=0?(segment()?.name||'街段 '+String(index+1).padStart(2,'0')):'新街段'}),
    rules:()=>rules&&clone(rules),selectedLot:()=>lot,review:()=>window.BlockPlanner?.review||solved,
    items:()=>{
      if(!active)return null;
      if(window.BlockPlanner?.items)return BlockPlanner.items;
      const converting=window.OriginalRoads?.previewing(rules);
      return arr().filter(c=>c.generatedBy!=='street'&&!(converting&&c.id.startsWith('rain/street/')))
        .map(c=>proposed.get(c.id)||c).concat(display);
    },
    actions,exit,overlay,pick,importRoads,finish,
    blank,defaults,
    presetBase:()=>({z:layer(),center:toWorld([plan.clientWidth/2,plan.clientHeight/2]),style:segment()}),
    draw:()=>setMode('draw'),
    checkpoint,resume(memo,open=true){suspended=memo;if(open)enter();},
    stale,enter,suspend,base:()=>({...base}),
  });
})();
