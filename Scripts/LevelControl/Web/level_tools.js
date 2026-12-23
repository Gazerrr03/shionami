/* 关卡搭建与通行检查共用白盒草案。预览、检查点及玩家尺寸只保存在当前页面。 */
(function(){
  'use strict';
  const placing=k=>['floor','platform','box','wall','stairs','ramp'].includes(k);
  const incline=k=>k==='stairs'||k==='ramp';
  const surfaces=['floor','box','platform','stairs','ramp'];
  const hints={
    pick:'从地面开始，选中构件后可调整标高。Shift 拖框多选，Esc 返回选择。',
    floor:'拖出矩形地面，顶面与基准面齐平。单击放置 8 × 8 米地面。',
    platform:'拖出矩形高台。右侧目标高差决定台面高度。',
    box:'拖出矩形体块，松开后可调整三维尺寸。',
    wall:'拖出中心线，松开生成墙体。用门洞工具打通墙面。',
    stairs:'从低处拖向高处。按目标高差自动计算踏步数。',
    ramp:'从低处拖向高处。拉长坡道可降低坡度。',
    door:'单击墙体开门洞，在右侧调整净宽和净高。',
    window:'单击墙体开窗，右侧可调整窗台高度。',
    line:'拖出辅助墙线。升为墙体后才参与通行检查。',
    arc_wall:'从圆心拖到外弧起点，在右侧调整扫角。'
  };
  const read=id=>{
    const el=$(id);
    return clamp(el.value===''?+el.defaultValue:+el.value,+el.min,+el.max);
  };
  const base=()=>read('baseZ');
  const walking=()=>document.body.dataset.work==='walk';
  const movable=c=>c&&!c.locked&&!c.generatedBy&&!c.cityPaint&&!c.cityLotFit&&
    [...surfaces,'wall','low_wall','arc_wall','door_wall','window_wall','pillar','round_pillar'].includes(c.kind);
  const top=c=>point(c)[2]+size(c)[2];
  let modelKey='',model=null,activeIndex=0,points=[null,null],result=null,playback=0,walker=null;
  let scene='',rev='',currentFloor='',lastMode='';
  const stage=()=>activeIndex>=0?['设置起点','设置终点'][activeIndex]:result?.ok?'可通行':'检查路线';
  function shape({kind,a,b}){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    const height=read('riseHeight'),width=read('pathWidth');
    const center=[(a[0]+b[0])/2,(a[1]+b[1])/2,a[2]];
    let yawDegrees=0,dims;
    if(kind==='wall'){
      if(len<1)return;
      return rise({a,b,level:floor()},read('buildWallW'),read('buildWallH'));
    }
    if(incline(kind)){
      if(len>0)yawDegrees=Math.atan2(dy,dx)*180/Math.PI;
      dims=[len||Math.max(400,Math.ceil(height*2.2)),width,height];
    }else{
      if(len>0&&(!dx||!dy))return;
      const [side,h]={floor:[800,25],platform:[500,height],box:[300,240]}[kind];
      dims=[Math.abs(dx)||side,Math.abs(dy)||side,h];
      if(kind==='floor')center[2]-=h;
    }
    return {kind,positionCm:center,sizeCm:dims,yawDegrees,level:floor()};
  }
  function rampBase(c,ring){
    const [l,,h]=size(c),a=Math.atan2(h,l),yaw=rad(c.yawDegrees||0),t=c.thicknessCm||20;
    const offset=t*Math.sin(a);
    return ring.map(([x,y,z])=>[x+offset*Math.cos(yaw),y+offset*Math.sin(yaw),z-t*Math.cos(a)]);
  }
  function showBuild(){
    const c=current(),items=selection.map(k=>objects.get(k));
    const valid=items.length&&items.every(movable),step=read('liftStep');
    $('buildHint').textContent=hints[tool]||hints.pick;
    $('levelDown').textContent='降低 '+step;
    $('levelUp').textContent='抬高 '+step;
    $('levelDown').disabled=$('levelUp').disabled=pending||!valid||tool!=='pick';
    $('useSurface').disabled=!c||selection.length!==1||c.kind==='line'||tool!=='pick';
    $('turnSlope').hidden=selection.length!==1||!incline(c?.kind);
    $('turnSlope').disabled=!valid||pending;
    $('buildTitle').textContent=placing(tool)?tools[tool][0]+' · 放置参数':'搭建参数';
    const selected=tool==='pick'&&c;
    for(const id of ['riseHeight','pathWidth','buildWallH','buildWallW']){
      const relevant=id==='riseHeight'?incline(tool)||tool==='platform':id==='pathWidth'?incline(tool):tool==='wall';
      $(id).parentElement.hidden=!!selected||(tool!=='pick'&&!relevant);
    }
    const info=$('surfaceInfo');
    if(selected&&selection.length>1){
      info.textContent=valid?'同时升降已选的 '+selection.length+' 个构件':'选择中含锁定项、辅助线或专用构件，无法整体升降。';
    }else if(selected&&c.kind!=='line'){
      info.textContent=(incline(c.kind)?'低端 ':'底面 ')+round(point(c)[2])+'　'+(incline(c.kind)?'高端 ':'顶面 ')+round(top(c))+' cm';
      if(c.kind==='ramp')info.textContent+='　坡度 '+round(Math.atan2(size(c)[2],size(c)[0])*180/Math.PI)+'°';
    }else info.textContent='地面标高 '+base()+'　目标台面 '+round(base()+read('riseHeight'))+' cm';
  }
  async function lift(dir){
    const items=selection.map(k=>objects.get(k));
    if(!items.length||!items.every(movable)||pending)return;
    await patch(items.map(c=>{
      const n=editable(c);
      n.positionCm=point(c);
      n.positionCm[2]=round(n.positionCm[2]+dir*read('liftStep'));
      delete n.elevationCm;
      return n;
    }));
  }
  $('levelDown').onclick=()=>lift(-1);
  $('levelUp').onclick=()=>lift(1);
  $('turnSlope').onclick=()=>{
    const n=editable(current());
    if(!incline(n.kind))return;
    n.yawDegrees=((n.yawDegrees||0)+540)%360-180;
    n.yawDegrees=n.yawDegrees>0?n.yawDegrees-180:n.yawDegrees+180;
    return patch([n]);
  };
  $('useSurface').onclick=()=>{
    $('baseZ').value=round(top(current()));showBuild();
    note('新构件从标高 '+base()+' cm 开始。');
  };
  $('levelTerrain').onclick=()=>$('openTerrain').click();
  $('blankFloor').onclick=()=>{LayoutWorkspace.activate('draw');choose('floor');};
  $('heightSample').onclick=async()=>{
    if(pending||objects.size)return;
    const pre='walk-demo/'+uid()+'/',z=base();
    const sample=[
      ['floor','地面',[-390,0,z-25],[1620,1200,25]],
      ['wall','入口墙',[-420,0,z],[1200,20,320],{yawDegrees:90,
        openings:[{kind:'door',id:'entry',centerCm:600,widthCm:160,heightCm:240,sillCm:0}]}],
      ['stairs','楼梯',[160,0,z],[520,240,160]],
      ['platform','高台',[810,0,z],[780,1200,160]]
    ].map(([kind,title,positionCm,sizeCm,extra])=>({kind,positionCm,sizeCm,id:pre+kind,
      level:floor(),editorLabel:title,editorGroup:'高差样例',...extra}));
    await patch(sample);
    page='grid';points=[[-900,0,z],[900,0,z+160]];activeIndex=-1;
    select([]);fit();
    note('已放入 4 个白盒构件。切到「通行验证」检查入口到高台，撤销可整组移除。');
  };
  function stop(){
    cancelAnimationFrame(playback);walker=null;playback=0;
    $('playWalk').textContent='演示行走';
  }
  function reset(){
    stop();activeIndex=0;points=[null,null];result=null;
  }
  function getModel(settings={radius:read('walkRadius'),height:read('walkHeight'),step:read('walkStep'),angle:read('walkAngle')}){
    const key=JSON.stringify([scene,rev,settings]);
    if(model&&modelKey===key)return model;
    const parts=[];
    for(const c of objects.values()){
      if(c.kind==='line'||c.collision===false)continue;
      const walk=surfaces.includes(c.kind)||['road','walk','bike'].includes(c.role);
      const pieces=boxes(c);
      for(const piece of pieces)parts.push({...piece,id:c.id,kind:c.kind,walk,hidden:c.editorHidden,
        level:level(c),thickness:c.thicknessCm,treadRise:c.kind==='stairs'?size(c)[2]/pieces.length:0});
    }
    model=LevelWalk.create(parts,settings);modelKey=key;
    return model;
  }
  function levels(p){
    return getModel().levels(p[0],p[1],$('level').value==='all'?Infinity:floor());
  }
  function check(){
    stop();result=null;
    if(points.every(Boolean)){
      activeIndex=-1;
      result=getModel().route(points[0],points[1]);
    }
    showWalk();LayoutWorkspace.sync();paint();
  }
  function pick(p){
    if(!walking())return;
    const z=levels(p)[0];
    if(z===undefined){
      const msg='此处没有可选的落脚面，请点地面、体块、楼梯、坡道或高台。';
      $('walkHint').textContent=msg;note(msg,true);return;
    }
    if(activeIndex<0)reset();
    points[activeIndex]=[p[0],p[1],z];
    activeIndex=points.findIndex(v=>!v);
    check();
  }

  function showWalk(){
    for(const [i,id] of ['walkA','walkB'].entries()){
      const p=points[i];
      $(id).setAttribute('aria-pressed',String(activeIndex===i));
      $(id).querySelector('small').textContent=p?'Z '+round(p[2]):'待选';
    }
    $('walkHint').textContent=activeIndex>=0?'在平面图点击'+(activeIndex?'终点':'起点')+'。多层重叠时在右侧选标高。':'点击起点或终点按钮可单独改点。';
    $('checkWalk').disabled=$('swapWalk').disabled=!points.every(Boolean);
    $('playWalk').hidden=!result?.ok;
    $('focusWalk').hidden=!result?.where;
    const r=$('routeResult');
    r.dataset.status=result?.ok?'ok':result?'warn':'';
    r.replaceChildren();
    const b=document.createElement('b');
    b.textContent=!result?'等待设置路线':result.ok?'白盒预检可通行':result.exhausted?'需要分段预检':'未找到可行路线';
    r.append(b,document.createTextNode(!result?'选地面或台面，自动检查两点间的步行路线。':
      result.ok?'约 '+(result.distance/100).toFixed(2)+' m　高差 '+round(result.delta)+' cm':result.reason));
    const choices=$('surfaceChoice');choices.replaceChildren();
    points.forEach((p,i)=>{
      if(!p)return;
      const values=levels(p);
      if(values.length<=1)return;
      const label=document.createElement('label'),el=document.createElement('select');
      label.textContent=i?'终点标高':'起点标高';
      for(const z of values)el.add(new Option(round(z)+' cm',z,false,Math.abs(z-p[2])<.001));
      el.onchange=()=>{points[i][2]=+el.value;check();};
      label.append(el);choices.append(label);
    });
  }
  for(const [i,id] of ['walkA','walkB'].entries())$(id).onclick=()=>{
    stop();activeIndex=i;result=null;showWalk();LayoutWorkspace.sync();paint();
  };
  $('checkWalk').onclick=check;
  $('resetWalk').onclick=()=>{reset();check();};
  $('swapWalk').onclick=()=>{points.reverse();check();};
  function locate(p){
    manualView=true;cam.x=p[0];cam.y=p[1];cam.scale=Math.max(cam.scale,.35);paint();
  }
  $('focusWalk').onclick=()=>locate(result.where);
  $('playWalk').onclick=()=>{
    if(playback){stop();paint();return;}
    if(!result?.ok)return;
    let i=0,at=performance.now();
    const path=result.path;
    $('playWalk').textContent='停止演示';
    function advance(time){
      while(i<path.length-1){
        const a=path[i],b=path[i+1],duration=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/0.36;
        if(time-at<duration){
          walker=a.map((x,j)=>x+(b[j]-x)*(time-at)/duration);
          paint();playback=requestAnimationFrame(advance);return;
        }
        at+=duration;i++;
      }
      stop();paint();
    }
    playback=requestAnimationFrame(advance);
  };
  for(const id of ['buildParams','walkParams'])$(id).addEventListener('change',e=>{
    if(e.target.type!=='number')return;
    e.target.value=read(e.target.id);
    if(id==='walkParams')check();else showBuild();
  });

  // UE 跑测和白盒估算分开显示。运行记录只从本关卡服务器读取。
  const states={idle:'尚无跑测',starting:'等待 UE 接收',waiting:'等待角色',recording:'正在跑测',finished:'跑测结束',
    empty:'没有角色轨迹',stopped:'已停止',offline:'UE 未响应'};
  const events={blocked:'疑似受阻',drop:'较大落差',player:'玩家标记'};
  let run={phase:'idle'},page=online&&levelContext?'pie':'grid',poll=0,busy=false;
  const active=()=>['starting','recording','waiting'].includes(run.phase);
  const prechecking=()=>walking()&&page==='grid';
  function showRun(){
    const panel=$('pieResult'),p=run.positionCm;
    panel.replaceChildren();
    const heading=document.createElement('b');
    heading.textContent=states[run.phase]||'等待连接';
    panel.append(heading);
    for(const line of [run.package||levelContext?.package,run.hint,p&&run.character+' · '+run.heightCm+' cm',
      p&&(run.distanceCm/100).toFixed(1)+' m　'+run.seconds.toFixed(1)+' 秒',p&&'足底 '+p.map(Math.round).join(' / ')+' cm',
      run.id&&'最近同步版本 R'+run.revision]){
      if(!line)continue;
      const item=document.createElement('div');item.textContent=line;panel.append(item);
    }
    $('pieDiff').textContent=(!online||!levelContext)?'请通过本地工作台连接 UE。':
      (run.id&&(run.revision!==draft.revision||run.draftId!==draft.draftId)?'草案已变更。':'')+
      (!levelContext.canSync?'本关卡的独立草案未连接执行器。':changed.size||removed.size?'草案有待同步改动。':'')+
      '跑测反映 UE 当前场景。开始记录不会自动应用草案。';
    $('pieLive').disabled=active()||!levelContext?.canSync;
    if(active()&&run.liveEdit?.ok)$('liveHint').dataset.op=run.liveEdit.opId;
    if(active())$('pieLive').checked=!!run.live;
    $('liveHint').textContent=run.liveEdit?run.liveEdit.message+' · '+(run.liveEdit.target||''):'按住 V 说话，或选中目标后对 Level Agent 说「现场 门加宽三十厘米」。';
    $('pieStart').disabled=!online||!levelContext||pending||active()||!!draft.preview;
    $('pieStart').textContent=run.id&&!active()?'重新跑测 · 替换上次轨迹':'开始 UE 跑测';
    $('pieStop').disabled=!active()||!!run.stop;
    $('pieMark').disabled=run.phase!=='recording';
    $('pieLocate').disabled=!p;
    const markers=$('pieMarkers');
    markers.replaceChildren();
    (run.events||[]).forEach((e,i)=>{
      const btn=document.createElement('button');
      btn.textContent=(i+1)+' · '+events[e.kind]+'　'+e.at.toFixed(1)+' 秒';
      btn.onclick=()=>locate(e.positionCm);
      markers.append(btn);
    });
  }
  async function updateRun(action='status'){
    if(!online||!levelContext||busy)return false;
    busy=true;clearTimeout(poll);
    try{
      const body={action,id:run.id};
      if(action==='start')Object.assign(body,{draftId:draft.draftId,revision:draft.revision,live:$('pieLive').checked});
      run=await api('playtest',body);
      // 浏览器休眠或 SSE 丢帧后，按已确认的版本补齐状态，绝不回写其他草案。
      if(run.live&&run.liveEdit&&run.draftId===draft.draftId&&run.revision>draft.revision&&!pending&&!drag){
        const snapshot=await api('snapshot');
        if(!pending&&!drag&&snapshot.draftId===draft.draftId&&snapshot.revision>draft.revision)restore(snapshot);
      }
      window.dispatchEvent(new CustomEvent('ll-playtest',{detail:run}));
      showRun();paint();
      return true;
    }catch(err){note(err.message,true);return false;}
    finally{
      busy=false;
      if(walking()&&page==='pie')poll=setTimeout(()=>updateRun(),active()?1000:5000);
    }
  }
  $('pieStart').onclick=()=>{
    if(run.id&&!confirm('重新跑测将替换上一次的本地轨迹，继续吗？'))return;
    updateRun('start');
  };
  $('pieStop').onclick=()=>updateRun('stop');
  $('pieMark').onclick=()=>updateRun('mark');
  $('pieLocate').onclick=()=>{
    if(!run.points?.length)return;
    const xs=run.points.map(p=>p[0]),ys=run.points.map(p=>p[1]);
    manualView=true;cam.x=(Math.min(...xs)+Math.max(...xs))/2;cam.y=(Math.min(...ys)+Math.max(...ys))/2;
    cam.scale=Math.min(plan.clientWidth/(500+Math.max(...xs)-Math.min(...xs)),plan.clientHeight/(500+Math.max(...ys)-Math.min(...ys)));
    paint();
  };
  function promptAI(message){
    if(!$('laInput'))return note('请通过 Start-Whitebox 打开本地关卡工作台后使用 AI。',true);
    if($('levelAgent').hidden)$('agentEntry').click();
    const box=$('laInput');
    if(!box.value.trim()){
      box.value=message;box.dispatchEvent(new Event('input',{bubbles:true}));
    }else note('保留了你正在编辑的提示词。');
    box.focus();
  }
  $('aiDeepen').onclick=()=>promptAI('请先读取当前关卡和选中对象，结合玩家通行和空间节奏给出深化建议。');
  $('backBuild').onclick=$('pieBack').onclick=()=>LayoutWorkspace.activate('draw');
  $('gridTab').onclick=()=>{page='grid';stop();clearTimeout(poll);allLevels(false);LayoutWorkspace.sync();check();};
  let previousFloor=null;
  function allLevels(enable){
    if(enable&&previousFloor===null){
      previousFloor=$('level').value;
      $('level').value='all';
      fit();
    }else if(!enable&&previousFloor!==null){
      $('level').value=previousFloor;
      previousFloor=null;
      fit();
    }
  }
  $('pieTab').onclick=()=>{page='pie';stop();allLevels(true);LayoutWorkspace.sync();showRun();updateRun();paint();};
  function mode(next){
    if(next===lastMode)return;
    lastMode=next;
    allLevels(next==='walk'&&page==='pie');
    stop();clearTimeout(poll);
    if(next==='walk'){
      if(page==='pie'){showRun();updateRun();}
      else if(points.every(Boolean))check();
      else showWalk();
    }
    paint();
  }
  function sync(work,editing){
    const draw=work==='draw'&&!editing,walk=work==='walk'&&!editing;
    $('start').hidden=!draw||!!objects.size||tool!=='pick';
    $('themeTools').hidden=$('drawTools').hidden=$('levelActions').hidden=$('buildParams').hidden=!draw;
    $('walkParams').hidden=$('walkActions').hidden=!walk||page!=='grid';
    $('pieParams').hidden=$('pieActions').hidden=!walk||page!=='pie';
    $('pieTab').setAttribute('aria-pressed',String(page==='pie'));
    $('gridTab').setAttribute('aria-pressed',String(page==='grid'));
    if(scene!==draft.draftId||currentFloor!==$('level').value){
      if(scene!==draft.draftId||currentFloor!=='')reset();
      currentFloor=$('level').value;scene=draft.draftId;
      $('baseZ').value=(floor()-1)*400;rev=-1;
    }
    if(rev!==draft.revision){
      rev=draft.revision;model=null;result=null;stop();
      if(!objects.size)reset();
      if(walk){
        if(page==='pie')showRun();else showWalk();
      }
    }
    if(draw)showBuild();
  }

  function overlay(ctx){
    const preview=drag?.type==='blockout'?shape(drag):null;
    if(!preview&&!walking())return;
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    function stroke(path,closed=false,dashed=false){
      if(!path.length)return;
      ctx.beginPath();
      for(let i=0;i<path.length;i++){
        const p=path[i];
        if(!i||p[3]!==path[i-1][3])ctx.moveTo(...screen(p));else ctx.lineTo(...screen(p));
      }
      if(closed){ctx.closePath();ctx.fillStyle='#ffe30066';ctx.fill();}
      ctx.setLineDash(dashed?[8,6]:[]);
      ctx.strokeStyle='#131516';ctx.lineWidth=closed?3:6;ctx.stroke();
      ctx.strokeStyle='#ffe300';ctx.lineWidth=closed?1:3;ctx.stroke();
      ctx.setLineDash([]);
    }
    function pin(p,label,light=false){
      if(!p)return;
      const [x,y]=screen(p);
      ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const w=Math.max(23,ctx.measureText(label).width+12);
      ctx.fillStyle=light?'#ffe300':'#181a1b';ctx.fillRect(x-w/2,y-12,w,24);
      ctx.strokeStyle=light?'#181a1b':'#fff';ctx.lineWidth=1;ctx.strokeRect(x-w/2,y-12,w,24);
      ctx.fillStyle=light?'#161718':'#ffe300';ctx.fillText(label,x,y+1);
    }
    if(preview){
      const [l,w,h]=size(preview);
      stroke([[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>world(preview,x*l/2,y*w/2)),true);
      const detail=incline(preview.kind)?' ↑ '+h+(preview.kind==='ramp'?' · '+Math.round(Math.atan2(h,l)*180/Math.PI)+'°':''):'';
      pin(point(preview),Math.round(l)+' × '+Math.round(w)+' cm'+detail);
    }
    if(prechecking()){
      stroke(result?.path||[],false,!result?.ok);
      if(result?.where)pin(result.where,'×',true);
      pin(points[0],'A');pin(points[1],'B',true);
      if(walker){
        ctx.beginPath();ctx.arc(...screen(walker),Math.max(5,read('walkRadius')*cam.scale),0,Math.PI*2);
        ctx.fillStyle='#ffe300';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=2;ctx.stroke();
      }
    }else if(walking()){
      stroke(run.points||[]);
      pin(run.positionCm,'UE');
      (run.events||[]).forEach((e,i)=>pin(e.positionCm,String(i+1),true));
    }
    ctx.restore();
  }
  window.LevelTools=Object.freeze({base,placing,shape,rampBase,walking,prechecking,pick,mode,sync,overlay,
    applied(edit){
      if(edit.id!==run.id||!edit.ok||run.revision>edit.revision)return;
      run={...run,revision:edit.revision,liveEdit:edit};
      if(walking()&&page==='pie')showRun();
      window.dispatchEvent(new CustomEvent('ll-playtest',{detail:run}));
    },
    levels,route:(a,b,opts)=>getModel(opts).route(a,b),
    stage:()=>page==='pie'?'UE 角色跑测':stage(),promptAI});
})();
