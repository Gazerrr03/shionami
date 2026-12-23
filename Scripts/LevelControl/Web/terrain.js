/* 高程图、白模与路网共用同一个原生 Landscape 采样场。手绘操作留在页面，确认后整步入栈。 */
(function(){
  'use strict';
  const T=window.SiteTerrain,panel=$('terrainPanel');
  if(!T||!panel)return;
  panel.innerHTML=`
    <div class="te-head"><b>地形处理</b><small>LANDSCAPE</small><button id="terrainExit">退出</button></div>
    <div class="te-data">
      <span id="terrainBadgeText">场地基准</span>
      <div id="terrainSpan">无地形</div><div class="te-ramp"></div><div id="terrainRange"></div>
    </div>
    <div class="te-two"><button id="terrainRead" title="启动或复用本工程 UE，读取 NewMap 中已加载的原生地形">读取 UE 地形</button><button id="terrainFit">全览地形</button></div>
    <details id="terrainSetup" open>
      <summary>新建与导入</summary>
      <div class="te-two">
        <label>地貌<select id="terrainPreset"><option value="flat">平地</option><option value="hill">起伏丘陵</option><option value="slope">连续斜坡</option><option value="basin">河谷</option></select></label>
        <label>采样规格<select id="terrainSize"><option>64</option><option selected>127</option><option>253</option><option>505</option></select></label>
        <label>采样间距 / m<input id="terrainStep" type="number" min=".01" max="100" step="any" value="2"></label>
        <label>高差 / m<input id="terrainRelief" type="number" min="0" max="2000" step="any" value="12"></label>
        <label>中心 X / m<input id="terrainX" type="number" min="-10000" max="10000" step="any" value="0"></label>
        <label>中心 Y / m<input id="terrainY" type="number" min="-10000" max="10000" step="any" value="0"></label>
      </div>
      <label>基准标高 / m<input id="terrainDatum" type="number" min="-5000" max="5000" step="any" value="0"></label>
      <div class="te-help" id="terrainExtent"></div>
      <div class="te-two"><button id="terrainAuto">包围当前场景</button><button id="terrainNew">创建地形</button></div>
      <div class="te-two"><button id="terrainImport">导入 R16</button><button id="terrainR16">导出 R16</button></div>
      <input id="terrainFile" hidden type="file" accept=".r16,.raw"/>
      <label>R16 的 UE Z 缩放<input id="terrainZScale" type="number" min=".01" max="10000" step="any" value="100"></label>
      <div class="te-help">无符号 16 位小端高度图，按上方间距、中心和基准标高定位。</div>
    </details>
    <div id="terrainEdit" hidden>
      <div class="te-title">地表笔刷<small>SCULPT</small></div>
      <div id="terrainTools" class="te-two">
        <button data-brush="raise">抬高</button><button data-brush="lower">压低</button>
        <button data-brush="smooth">柔化</button><button data-brush="level">平整</button>
      </div>
      <p id="terrainHint" class="te-help"></p>
      <div id="terrainSliders">
        <label><span class="te-check">半径<output id="terrainRadiusValue"></output></span>
          <input type="range" id="terrainRadius" min="1" max="120" step=".5" value="16"></label>
        <label><span class="te-check">强度<output id="terrainStrengthValue"></output></span>
          <input type="range" id="terrainStrength" min="1" max="100" value="35"></label>
        <label id="terrainLevelField" hidden>平整标高 / m<input id="terrainLevel" type="number" min="-5000" max="5000" step="any" value="0"></label>
      </div>
      <div class="te-title">城市台地<small>TERRACES</small></div>
      <label class="te-check"><input type="checkbox" id="terrainTerraces" checked>沿地块分级整平</label>
      <label id="terrainInterval">标高分级间距 / m
        <input id="terrainTerraceStep" type="number" min="0" max="10" step="any" value="0.5"></label>
      <p id="terrainTerraceHint" class="te-help"></p>
      <div class="te-title">场景贴地<small>CONFORM</small></div>
      <label>跟随范围<select id="terrainScope">
        <option value="network">路网、地块与地块楼栋</option>
        <option value="city" selected>路网与全部建筑</option>
        <option value="all">全场景可移动构件</option>
      </select></label>
      <label class="te-check"><input type="checkbox" id="terrainGrade" checked>其余建筑下自动整平</label>
      <label class="te-check"><input type="checkbox" id="terrainContours" checked>平面显示等高线</label>
      <p class="te-help" id="terrainSummary"></p>
      <div class="te-two"><button id="terrainUndo">撤销</button><button id="terrainRedo">重做</button></div>
      <button class="wide" id="terrainClear">解除草案地形</button>
    </div>
    <div class="te-save"><div role="status" id="terrainNote"></div><button id="terrainSave">写入草案</button></div>`;
  const meter=document.createElement('div');
  meter.id='terrainMeter';meter.hidden=true;meter.innerHTML='<b>高程</b><span></span>';plan.parentElement.append(meter);
  const label=meter.querySelector('span');
  let active=false,busy=false,startState,local=null,review,previewItems,gesture,hover,brush='raise';
  let base,focus,history=[],future=[],stamp=0,dirty=false,waiting=false,error='',drawing=false;
  let memo=null,memoField=null,background=null,overlaySource=null;
  const liveOverlay=()=>active?null:(window.ParcelEditor?.active?ParcelEditor.review():
    window.StreetCanvas?.active?StreetCanvas.review():null)?.terrainOverlay;
  const activeData=()=>active?local:window.LevelScene?.terrain?.()||draft.terrain;
  const field=()=>{
    const data=activeData();
    const projection=liveOverlay();
    if(data!==memo||overlaySource!==projection){
      memo=data;overlaySource=projection;
      memoField=T.field(data&&projection?{...data,gradedCm:projection.gradedCm}:data);background=null;
    }
    return memoField;
  };
  const noteText=(message,bad=false)=>{
    $('terrainNote').textContent=message;
    $('terrainNote').classList.toggle('bad',bad);
  };
  const number=id=>{
    const el=$(id);
    if(!el.value||!el.checkValidity()||!Number.isFinite(+el.value))throw Error('请检查 '+(el.parentElement.firstChild?.textContent||'参数')+'。');
    return +el.value;
  };
  const formatted=v=>(v/100).toFixed(2);
  const isDesign=()=>local?.source==='design';
  const locked=()=>busy||pending||!!gesture;
  function actions(){
    if(!active)return;
    for(const id of ['load','save','export','level','preview','apply','cancel','previous','reload'])$(id).disabled=true;
    $('undo').disabled=$('terrainUndo').disabled=locked()||!history.length;
    $('redo').disabled=$('terrainRedo').disabled=locked()||!future.length;
    $('terrainSave').disabled=locked()||waiting||!!error||!dirty||!online;
    for(const id of ['terrainRead','terrainExit','terrainNew','terrainAuto','terrainImport','terrainScope','terrainClear','terrainTerraces','terrainTerraceStep'])$(id).disabled=locked();
    $('terrainFit').disabled=$('terrainR16').disabled=!local||locked();
    $('terrainGrade').disabled=!isDesign()||locked();
  }
  function extent(){
    const side=(+$('terrainSize').value-1)*+$('terrainStep').value;
    $('terrainExtent').textContent='范围 '+(+side.toFixed(2))+' × '+(+side.toFixed(2))+' m · 世界 XY';
  }
  function autoRange(){
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
    function include([a,b],r=0){x=Math.min(a-r,x);y=Math.min(b-r,y);u=Math.max(a+r,u);v=Math.max(b+r,v);}
    for(const c of arr()){
      if(c.kind==='line'){include(c.a);include(c.b);continue;}
      if(c.id.startsWith('rain/weather/'))continue;
      const [w,d]=size(c);
      include(point(c),Math.hypot(w,d)*.5);
    }
    for(const l of draft.streetReview?.lots||[])for(const p of l.polygonCm||[])include(p);
    if(!Number.isFinite(x)){x=y=-8000;u=v=8000;}
    $('terrainX').value=Math.round((x+u)/200);
    $('terrainY').value=Math.round((y+v)/200);
    const span=Math.max(u-x,v-y)+6000;
    const n=span>100000?505:span>34000?253:127;
    $('terrainSize').value=n;
    $('terrainStep').value=Math.max(1,Math.ceil(span/(n-1)/50)/2);
    extent();
  }
  function settings(raw){
    const n=raw?Math.sqrt(raw.byteLength/2):number('terrainSize'),d=number('terrainStep')*100;
    if(![64,127,253,505].includes(n))throw Error('高度图需为正方形 R16，边长 64、127、253 或 505。');
    const span=(n-1)*d;
    const center=[number('terrainX')*100,number('terrainY')*100];
    const datum=number('terrainDatum')*100,range=number('terrainRelief')*100,preset=$('terrainPreset').value;
    const zscale=number('terrainZScale'),values=new Array(n*n);
    const view=raw?new DataView(raw):null;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i,x=i/(n-1)-.5,y=j/(n-1)-.5;
      const v=preset==='slope'?x:preset==='hill'?.31*Math.sin(x*7+y*3)+.19*Math.cos(y*10-x*4):
        preset==='basin'?.5-Math.exp(-22*(x+.13*Math.sin(y*7))**2):0;
      values[k]=round(datum+(view?(view.getUint16(2*k,true)-32768)*zscale/128:range*v));
    }
    return {version:1,source:'design',id:'layout-'+uid(),stepCm:d,originCm:center.map(v=>v-span/2),cols:n,rows:n,
      heightsCm:values,scope:$('terrainScope').value,grade:true,terraces:true,terraceStepCm:50};
  }
  function fit(){
    const g=field();if(!g)return;
    const w=g.d*(g.n-1),h=g.d*(g.m-1);
    frame([{id:'site',kind:'box',sizeCm:[w,h,Math.max(1,g.hi-g.lo)],positionCm:[g.x+w/2,g.y+h/2,g.lo]}],true);
    manualView=true;
  }
  function values(){
    $('terrainRadiusValue').textContent=$('terrainRadius').value+' m';
    $('terrainStrengthValue').textContent=$('terrainStrength').value+'%';
    $('terrainLevelField').hidden=brush!=='level';
  }
  function describe(){
    const g=field();
    $('terrainBadgeText').textContent=local?(isDesign()?'工作台设计':'UE 现场 · 只读')+' / '+g.n+' × '+g.m:'场地基准 / XY';
    $('terrainSpan').textContent=g?(+(g.d*(g.n-1)/100).toFixed(2))+' × '+(+(g.d*(g.m-1)/100).toFixed(2))+' m  ·  '+(g.d/100)+' m 网格':'未启用地形';
    $('terrainRange').textContent=g?formatted(g.lo)+' m　  —　  '+formatted(g.hi)+' m':'Z = 0.00 m';
    $('terrainEdit').hidden=!g;
    $('terrainSliders').hidden=$('terrainTools').hidden=!isDesign();
    $('terrainScope').value=local?.scope||'city';
    $('terrainGrade').checked=!!g&&!!local.grade;
    $('terrainTerraces').checked=!!local?.terraces;
    $('terrainInterval').hidden=!local?.terraces;
    $('terrainTerraceStep').value=(local?.terraceStepCm??50)/100;
    const decks=(review||draft.streetReview)?.terraces;
    $('terrainTerraceHint').textContent=!local?.terraces?'连续坡面，地块随地形起伏。':
      decks?.count?decks.count+' 级台面 · 估算挖方 '+decks.cutM3.toFixed(1)+' m³ · 填方 '+decks.fillM3.toFixed(1)+' m³。可在地块编辑中逐块定高。':
      '画路或手绘地块后按临街高度分级。0 表示不取整。';
    $('terrainHint').textContent=isDesign()?'拖动笔刷 · Shift 反向 · Alt 拖动平移 · 右键取高':'使用 UE 编辑器雕刻后重新读取。原有地形不会被覆盖。';
    if(g){
      $('terrainRadius').min=Math.max(.5,Math.ceil(g.d/50)/2);
      $('terrainRadius').max=Math.max(120,g.d/100*12);
      meter.hidden=false;
      label.textContent='移动光标测高';
    }else meter.hidden=true;
    for(const b of $('terrainTools').children)b.setAttribute('aria-pressed',String(b.dataset.brush===brush));
    plan.style.cursor=isDesign()?'crosshair':'grab';
    values();actions();
  }
  function enter(){
    if(active||pending||drag)return;
    if(!online||!draft.draftId)return note('请通过 Start-Whitebox.cmd 打开工作台后再编辑地形。',true);
    startState={selection:selection.slice(),level:$('level').value};
    active=true;dirty=false;busy=false;waiting=false;error='';stamp++;
    history=[];future=[];hover=gesture=null;previewItems=null;review=null;focus=null;
    base={draftId:draft.draftId,revision:draft.revision};
    local=draft.terrain||null;
    panel.hidden=false;document.body.classList.add('terrain-mode');
    selection=[];choose('terrain');LayoutTerminal.panel('build');$('siteInspector').scrollTop=0;CityWhite.split();
    if(!white.clientWidth||!plan.clientWidth){
      $('whiteQuality').value='detail';
      document.querySelector('#modes [data-mode=both]').click();CityWhite.layout();
    }
    $('level').value='all';$('terrainSetup').open=!local;
    autoRange();$('terrainSummary').textContent='';
    if(local){
      const g=field();
      $('terrainStep').value=g.d/100;
      if([64,127,253,505].includes(g.n))$('terrainSize').value=g.n;
      $('terrainX').value=(g.x+(g.n-1)*g.d/2)/100;
      $('terrainY').value=(g.y+(g.m-1)*g.d/2)/100;
      extent();
    }
    ui();describe();
    if(local)fit();
    noteText(local?'编辑完成后写入草案，导出 UE 时将核对地形和路面。':'已有地形可直接读取。也可以在这里新建，先看预览。');
  }
  function exit(force=false){
    if(!active)return true;
    if(busy||(!force&&(dirty||gesture?.paint)&&!confirm('放弃尚未写入的地形调整？')))return false;
    stamp++;active=waiting=false;previewItems=review=local=hover=gesture=null;history=[];future=[];
    panel.hidden=meter.hidden=true;document.body.classList.remove('terrain-mode');plan.style.cursor='';
    for(const id of ['load','save','export','level'])$(id).disabled=false;
    selection=startState.selection.filter(k=>objects.has(k));
    if([...$('level').options].some(o=>o.value===startState.level))$('level').value=startState.level;
    choose('pick');ui();paint();return true;
  }
  function snapshot(){return {local,dirty};}
  function remember(s){
    history.push(s);
    const cap=local?.cols>253?12:32;
    if(history.length>cap)history.shift();
    future=[];dirty=true;
  }
  function previous(redo){
    if(locked())return;
    const a=redo?future:history,b=redo?history:future;
    if(!a.length)return;
    b.push(snapshot());
    ({local,dirty}=a.pop());$('terrainSetup').open=!local;update();
  }
  function cursor(p){
    const g=field();
    if(!g||!p)return;
    const [x,y]=p,h=g.sample(x,y),d=g.d*.15;
    const slope=Math.hypot(g.sample(x+d,y)-g.sample(x-d,y),g.sample(x,y+d)-g.sample(x,y-d))/(2*d);
    label.textContent=g.contains(x,y)?formatted(h)+' m  /  坡度 '+(slope*100).toFixed(1)+' %':'超出地形';
  }
  function invalidate(){
    memo=null;memoField=null;background=null;
  }
  function previewHeights(data){
    return arr().filter(c=>c.generatedBy!=='street'||c.role!=='terrace'&&c.streetPart!=='forecourt').map(c=>{
      const h=data.heights[c.id];
      if(!h)return c;
      const v={...c};
      if(c.elevationCm!==undefined)v.elevationCm=h[0];else v.positionCm=[...c.positionCm.slice(0,2),h[0]];
      if(h[1]==null)delete v.terrainShiftCm;else v.terrainShiftCm=h[1];
      return v;
    }).concat(data.foundations||[]);
  }
  function update(){
    const serial=++stamp;
    error='';waiting=true;invalidate();describe();paint();
    noteText('正在校验地形覆盖与场景高差…');
    // 同一时刻最多一笔试算。鼠标移动不发送网络请求。
    const terrain=local?{...local,gradedCm:undefined}:null;
    queued={serial,terrain};drain();
  }
  let queued,running=false;
  async function drain(){
    if(running)return;
    running=true;
    try{
      while(queued&&active){
        const {serial,terrain}=queued;queued=null;
        try{
          const data=await api('terrain',{action:'preview',...base,terrain});
          if(!active||serial!==stamp)continue;
          if(local)local={...local,gradedCm:data.gradedCm};
          previewItems=previewHeights(data);review=data.review;
          const {stats:s}=data,issues=review.issues||[];
          $('terrainSummary').textContent=s.attached+' 个构件 · '+(review.lots||[]).length+' 块地'+
            (s.graded?' · '+s.graded+' 个整平点':'')+(s.locked?' · '+s.locked+' 已锁定':'')+
            (s.outside?' · '+s.outside+' 个超界构件保留原位':'');
          error=issues[0]?.reason||'';
          noteText(error||(local?'预览已更新。写入草案后，导出 UE 将自动对齐地形。':'写入后恢复原始标高。手工 Landscape 会保留。'),!!error);
        }catch(e){
          if(serial===stamp&&active){error=e.message;noteText(error,true);}
        }finally{
          if(serial===stamp&&active){waiting=false;invalidate();describe();cursor(hover);paint();}
        }
      }
    }finally{running=false;}
  }
  function replace(t,frameIt=false){
    if(locked())return;
    remember(snapshot());local=t;previewItems=review=null;
    $('terrainSetup').open=!t;update();
    if(frameIt)fit();
  }
  async function save(){
    if(locked()||!dirty||waiting||error)return;
    busy=true;actions();noteText('正在写入地形和场景标高…');
    try{
      await patch([],[],{...base,strictRevision:true,terrain:local?{...local,gradedCm:undefined}:null});
      busy=false;const count=local?.cols;exit(true);
      note(count?'地形与场景已写入同一条草案历史。可继续画路和编辑地块。':'已解除草案地形。');
    }catch(e){noteText(e.message,true);}
    finally{busy=false;actions();}
  }
  async function read(){
    if(locked())return;
    busy=true;actions();noteText('正在连接本工程 NewMap，读取原生 Landscape…');
    try{
      const data=await api('terrain',{action:'read'});
      if(!data.present)return noteText('NewMap 尚无 Landscape。可新建地形或导入 R16。');
      busy=false;
      const t=data.terrain;
      if(data.managed){t.source='design';t.grade=false;}
      replace(t,true);
    }catch(e){noteText(e.message,true);}
    finally{busy=false;actions();}
  }
  function downloadR16(){
    const g=field();if(!g)return;
    const datum=number('terrainDatum')*100,scale=number('terrainZScale');
    const out=new DataView(new ArrayBuffer(g.n*g.m*2));
    for(let k=0;k<g.z.length;k++){
      const v=Math.round((g.z[k]-datum)*128/scale+32768);
      if(v<0||v>65535)throw Error('超出 R16 高程范围，请增大 Z 缩放或调整基准标高。');
      out.setUint16(k*2,v,true);
    }
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob([out]));
    a.href=url;a.download='Landscape_'+g.n+'x'+g.m+'.r16';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    noteText('已导出合成高度，导入时请沿用当前 Z 缩放和基准。');
  }
  function checked(fn){return async()=>{try{await fn();}catch(e){noteText(e.message,true);}};}
  $('terrainExit').onclick=()=>exit();$('terrainFit').onclick=fit;
  $('terrainRead').onclick=read;$('terrainSave').onclick=save;
  $('terrainNew').onclick=checked(()=>replace(settings(),true));
  $('terrainR16').onclick=checked(downloadR16);
  $('terrainAuto').onclick=autoRange;
  $('terrainClear').onclick=()=>replace(null);
  $('terrainImport').onclick=()=>$('terrainFile').click();
  $('terrainFile').onchange=checked(async()=>{
    const f=$('terrainFile').files[0];$('terrainFile').value='';
    if(!f)return;
    if(f.size>505*505*2)throw Error('R16 文件超过 505 × 505。');
    const t=settings(await f.arrayBuffer());$('terrainSize').value=t.cols;extent();replace(t,true);
  });
  for(const id of ['terrainSize','terrainStep'])$(id).oninput=extent;
  for(const id of ['terrainScope','terrainGrade','terrainTerraces','terrainTerraceStep'])$(id).onchange=checked(()=>{
    if(local)replace({...local,scope:$('terrainScope').value,grade:isDesign()&&$('terrainGrade').checked,
      terraces:$('terrainTerraces').checked,terraceStepCm:round(number('terrainTerraceStep')*100),gradedCm:undefined});
  });
  for(const id of ['terrainRadius','terrainStrength'])$(id).oninput=()=>{values();paint();};
  $('terrainContours').onchange=()=>{background=null;paint();};
  for(const b of $('terrainTools').children)b.onclick=()=>{brush=b.dataset.brush;describe();paint();};
  for(const redo of [false,true]){
    $(redo?'terrainRedo':'terrainUndo').onclick=()=>previous(redo);
    $(redo?'redo':'undo').addEventListener('click',e=>{if(active){eat(e);previous(redo);}},true);
  }
  const eat=e=>{e.stopImmediatePropagation();e.preventDefault();};
  const pointer=e=>{const r=plan.getBoundingClientRect();return toWorld([e.clientX-r.left,e.clientY-r.top]);};
  function dab(p,amount,reverse){
    const t=local,n=t.cols,m=t.rows,d=t.stepCm,[x,y]=t.originCm;
    const radius=+$('terrainRadius').value*100,r=radius/d,z=t.heightsCm;
    const u=(p[0]-x)/d,v=(p[1]-y)/d;
    const strength=+$('terrainStrength').value/100;
    const target=+$('terrainLevel').value*100;
    const dz=(brush==='lower'?-1:1)*(reverse?-1:1)*amount*strength*Math.min(350,Math.max(45,radius*.08));
    const smoothed=[];
    for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(m-1,v+r);j++){
      for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(n-1,u+r);i++){
        const distance=Math.hypot(i-u,j-v)/r;
        if(distance>=1)continue;
        const w=(1-distance)**2*(1+2*distance),k=n*j+i;
        let next;
        if(brush==='smooth'){
          const sides=[i?z[k-1]:z[k],i+1<n?z[k+1]:z[k],j?z[k-n]:z[k],j+1<m?z[k+n]:z[k]];
          const avg=sides.reduce((a,b)=>a+b,0)/4;
          next=z[k]+(avg-z[k])*w*Math.min(1,strength*amount*1.9);
        }else if(brush==='level')next=z[k]+(target-z[k])*Math.min(1,w*strength*amount*3);
        else next=z[k]+dz*w;
        if(Number.isFinite(next)&&Math.abs(next-z[k])>=.0005){
          if(brush==='smooth')smoothed.push([k,round(next)]);else z[k]=round(next);
          gesture.modified=true;
        }
      }
    }
    for(const [k,h] of smoothed)z[k]=h;
  }
  function changedSurface(){
    if(drawing)return;
    drawing=true;
    requestAnimationFrame(()=>{
      drawing=false;
      if(!active||!gesture?.paint)return;
      invalidate();const g=field();g.stride=Math.max(1,Math.ceil(g.n/160));
      cursor(hover);paint();
    });
  }
  function start(e){
    if(!active)return;eat(e);
    if(locked()||!e.isPrimary)return;
    const p=pointer(e),g=field();
    if(e.button===2&&g&&g.contains(...p)){
      $('terrainLevel').value=round(g.sample(...p)/100);
      if(isDesign())brush='level';
      describe();noteText('已取样 '+$('terrainLevel').value+' m。');return;
    }
    if(!isDesign()||e.button!==0||e.altKey){
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY,cx:cam.x,cy:cam.y};
    }else{
      if(!g.contains(...p))return noteText('笔刷中心在地形外，点「全览地形」重新取景。');
      if(brush==='level'&&(!$('terrainLevel').value||!$('terrainLevel').checkValidity()))return noteText('请检查平整标高。',true);
      gesture={id:e.pointerId,paint:true,p,before:snapshot(),modified:false};
      stamp++;waiting=false;queued=null;
      local={...local,heightsCm:local.heightsCm.slice(),gradedCm:undefined};
      hover=p;dab(p,1,e.shiftKey);changedSurface();
    }
    plan.setPointerCapture(e.pointerId);actions();
  }
  function move(e){
    if(!active)return;eat(e);
    if(busy)return;
    const v=gesture,p=pointer(e);
    hover=p;
    if(!v){cursor(p);paint();return;}
    if(v.id!==e.pointerId)return;
    if(!v.paint){
      cam.x=v.cx-(e.clientX-v.x)/cam.scale;cam.y=v.cy+(e.clientY-v.y)/cam.scale;
      manualView=true;paint();return;
    }
    const distance=Math.hypot(p[0]-v.p[0],p[1]-v.p[1]);
    if(distance<.001)return;
    const spacing=Math.max(local.stepCm*.28,+$('terrainRadius').value*19);
    const count=Math.min(140,Math.ceil(distance/spacing));
    for(let i=1;i<=count;i++){
      const q=v.p.map((n,k)=>n+(p[k]-n)*i/count);
      dab(q,Math.min(1,distance/(spacing*count)),e.shiftKey);
    }
    v.p=p;changedSurface();
  }
  function end(e,cancel=false){
    if(!active)return;eat(e);
    const g=gesture;if(!g||e.pointerId!==undefined&&g.id!==e.pointerId)return;
    gesture=null;
    if(g.paint){
      if(cancel||!g.modified)({local,dirty}=g.before);else remember(g.before);
      update();
    }else actions();
  }
  for(const [k,fn] of Object.entries({pointerdown:start,pointermove:move,pointerup:end,
    pointercancel:e=>end(e,true),lostpointercapture:e=>{if(gesture)end(e,true);},
    pointerleave:()=>{if(active&&!gesture){hover=null;paint();}},
    dblclick:e=>{if(active)eat(e);},contextmenu:e=>{if(active)eat(e);}}))plan.addEventListener(k,fn,true);
  window.addEventListener('keydown',e=>{
    if(!active||e.target.matches('input,textarea,select')||document.querySelector('dialog[open]'))return;
    const key=e.key.toLowerCase();
    if(key==='escape'&&!document.body.dataset.solo){eat(e);if(gesture)end(e,true);else exit();}
    else if(key==='f'){eat(e);fit();}
    else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){eat(e);previous(key==='y'||e.shiftKey);}
    else if(key==='delete')eat(e);
  },true);

  // 缓存世界坐标下的坡度晕渲和等高线，拖动画布不会每帧遍历高程数组。
  function raster(g){
    const {n,m,z,d,lo,hi}=g;
    const paper=document.createElement('canvas');
    const scale=Math.max(1,Math.min(5,Math.floor(1100/Math.max(n,m))));
    paper.width=(n-1)*scale;paper.height=(m-1)*scale;
    const cx=paper.getContext('2d'),base=document.createElement('canvas');
    base.width=n;base.height=m;
    const px=base.getContext('2d'),im=px.createImageData(n,m);
    const colors=[[167,195,199],[207,224,211],[247,239,210],[207,185,152]];
    for(let j=0;j<m;j++)for(let i=0;i<n;i++){
      const k=j*n+i,p=((m-j-1)*n+i)*4;
      const f=hi===lo?1:Math.min(2.9999,(z[k]-lo)*3/(hi-lo)),a=Math.floor(f),u=f-a;
      const light=clamp(((i?z[k-1]:z[k])-(i<n-1?z[k+1]:z[k])+(j<m-1?z[k+n]:z[k])-(j?z[k-n]:z[k]))/d*83,-42,44);
      for(let q=0;q<3;q++)im.data[p+q]=colors[a][q]+(colors[a+1][q]-colors[a][q])*u+light;
      im.data[p+3]=255;
    }
    px.putImageData(im,0,0);
    cx.drawImage(base,.5,.5,n-1,m-1,0,0,paper.width,paper.height);
    const interval=[10,20,50,100,200,500,1000,2000,5000,10000,50000].find(v=>v*18>=hi-lo)||100000;
    if($('terrainContours').checked&&hi>lo&&!gesture?.paint){
      cx.strokeStyle='#40534e75';cx.lineWidth=.85;cx.beginPath();
      function segment(a,b,c){
        const low=Math.min(z[a],z[b],z[c]),high=Math.max(z[a],z[b],z[c]);
        if(low===high)return;
        for(let l=(Math.floor(low/interval)+1)*interval;l<=high;l+=interval){
          let first=true;
          function test(k,t){
            if((z[k]<l)===(z[t]<l))return;
            const r=(l-z[k])/(z[t]-z[k]);
            cx[first?'moveTo':'lineTo'](((k%n)*(1-r)+(t%n)*r)*scale,
              (m-1-(Math.floor(k/n)*(1-r)+Math.floor(t/n)*r))*scale);
            first=false;
          }
          test(a,b);test(b,c);test(c,a);
        }
      }
      for(let j=0;j<m-1;j++)for(let i=0;i<n-1;i++){
        const k=j*n+i;
        segment(k,k+1,k+n+1);segment(k,k+n,k+n+1);
      }
      cx.stroke();
    }
    if(active)$('terrainContours').parentElement.lastChild.textContent='平面等高线 · '+interval/100+' m';
    return paper;
  }
  function map(ctx){
    const g=field();if(!g)return;
    background??=raster(g);
    const [x,y]=screen([g.x,g.y+(g.m-1)*g.d]),w=(g.n-1)*g.d*cam.scale,h=(g.m-1)*g.d*cam.scale;
    ctx.save();ctx.globalAlpha=active?.92:.57;ctx.drawImage(background,x,y,w,h);
    ctx.globalAlpha=1;ctx.strokeStyle='#587072';ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);ctx.restore();
  }
  function overlay(ctx){
    if(!hover||!field()||!isDesign()||gesture&&!gesture.paint)return;
    const [x,y]=screen(hover),r=+$('terrainRadius').value*100*cam.scale;
    ctx.save();ctx.lineWidth=1.5;ctx.strokeStyle='#232624';ctx.fillStyle='#ffeb3430';
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.arc(x,y,r*.5,0,Math.PI*2);ctx.stroke();
    ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);ctx.moveTo(x,y-5);ctx.lineTo(x,y+5);ctx.stroke();ctx.restore();
  }
  const projectedCache=new WeakMap();
  function project(items){
    const preview=liveOverlay();
    if(!preview||!Object.keys(preview.heights).length)return items;
    return items.map(c=>{
      const h=preview.heights[c.id];
      if(!h)return c;
      const cached=projectedCache.get(c);
      if(cached?.h===h)return cached.v;
      const v={...c,terrainShiftCm:h[1],positionCm:[...c.positionCm.slice(0,2),h[0]]};
      if(c.elevationCm!==undefined)v.elevationCm=h[0];
      projectedCache.set(c,{h,v});return v;
    });
  }
  window.TerrainEditor=Object.freeze({enter,exit,actions,field,map,overlay,project,get active(){return active;},
    checkpoint(){
      if(!active)return;
      if(busy||gesture)throw Error('请先结束地形编辑操作。');
      return {local,history,future,brush,dirty};
    },
    resume(memo){
      enter();({local,history,future,brush,dirty}=memo);
      $('terrainSetup').open=!local;
      if(dirty)update();else describe();
    },
    get busy(){return busy||waiting;},isDirty:()=>dirty,review:()=>review||draft.streetReview,items:()=>previewItems||arr()});
  paint();
})();
