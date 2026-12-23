/* 复用主工作台的选择、修订号、撤销和先预览后确认流程。详情中的改动只在本页生效。 */
(function () {
  'use strict';
  const R=CityRecipe,F=CityForm,dialog=$('cityEditor'),author=window.CityAuthor;
  const icons={
    arrow:'M20 12H4m7-7-7 7 7 7',undo:'M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2',
    redo:'m15 5 6 6-6 6m6-6H9a6 6 0 0 0-6 6v2',
    plus:'M12 4v16M4 12h16',minus:'M4 12h16',eye:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    block:'M2 21h20M4 21V5l10-3v19m0-12 6 2v10M7 8h4M7 12h4M7 16h4M17 14v1m0 2v1',
    cube:'M3 7 12 2l9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
    front:'M3 21h18M5 21V4h14v17M9 21v-5h6v5M9 8h1m4 0h1M9 12h1m4 0h1',
    plan:'M3 21V3h18v18H3Zm0-7h5m5 0h8M13 3v5m0 4v2',
    center:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    ruler:'M2 16 16 2l6 6L8 22ZM6 12l2 2m2-6 3 3m1-7 2 2',
    moon:'M21 14A9 9 0 0 1 10 3a9.3 9.3 0 1 0 11 11Z',
    context:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
    locate:'M19 10c0 6-7 12-7 12S5 16 5 10a7 7 0 1 1 14 0ZM14 10a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z',
    check:'m4 12 5 5L20 6',reset:'M3 11a9 9 0 1 1 2 7m-2-14v7h7',
    square:'M5 20V5h15M5 5l15 15',chamfer:'M4 20V11l7-7h9M7.5 7.5 20 20',
    round:'M4 20v-5A11 11 0 0 1 15 4h5M7 7l13 13',
    grid:'M3 5h18v14H3zM9 5v14M15 5v14M3 12h18',ribbon:'M2 7h20v10H2zM9 7v10M15 7v10',
    curtain:'M3 3h18v18H3zM7 3v18M12 3v18M17 3v18M3 8h18M3 16h18',
    tall:'M4 3h6v18H4zM14 3h6v18h-6z',solid:'M4 4h16v16H4zM8 16l8-8M8 11l3-3m2 8 3-3',
    menu:'M3 6h18M3 12h18M3 18h18', next:'m9 5 7 7-7 7',
    info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.5'
  };
  const icon=(k,n=17)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>';
  const btn=(id,i,title,label='')=>'<button type="button" id="'+id+'" aria-label="'+title+'" title="'+title+'">'+(i?icon(i):'')+label+'</button>';
  const useNames={mixed:'商住',shop:'商铺',office:'办公',home:'住宅'};
  const sources={rain:'原楼',param:'参数楼',blockout:'白盒',sample:'样板',new:'新建'};
  const baseLabels={widthCm:'面宽',depthCm:'进深',floors:'总层数',total:'总高度',floorCm:'标准层高',groundCm:'首层层高',parapetCm:'女儿墙',radiusCm:'转角半径',
    windowRatio:'窗墙宽比',windowHeightCm:'窗高',sillCm:'窗台高',bays:'正面开间',entryWidthCm:'入口宽度',entryOffsetCm:'入口偏移',
    recessCm:'内收深度',annexWidthCm:'沿墙宽度',annexDepthCm:'外伸进深',annexFloors:'附楼层数',x:'中心 X',y:'中心 Y',z:'基底 Z',yaw:'朝向'};
  const cmToM=v=>Number((v/100).toFixed(3));
  let buildings=[],byMember=new Map(),byAnchor=new Map(),cacheRevision,cacheDraft,cacheCount,picking=false;
  let view,s,initial,base,members,modelResult,lookup,past,future,versions,revision,draftKey;
  let tab='body',session=0,grouping=null,busy=false,overrideWarning='',frame=0,viewError='',meshLoader;
  let prevShape,prevPosition,prevMode,prevAds,visibleModel;
  let children=[],previewKey='',previewEpoch=0;
  const ads=typeof CityAds==='function'?CityAds(
    ()=>({s,base,members,view,children,enabled:tab==='ads'&&dialog.open,live:dialog.open}),
    change,redraw=>{renderFields();if(redraw){prevMode=undefined;render();}},queue):null;
  const envelopeEditor=CityEnvelopeEditor(()=>({s,model:modelResult,view,tab,base,buildings}),change,renderFields,(side,segment)=>{
    view.cut=0;$('ceFloor').value='0';camera('orbit');
    if(side){
      view.az=Math.atan2(side.b[1]-side.a[1],side.b[0]-side.a[0]);
      view.tilt=.085;
      view.faceFocus=segment?{side,segment}:null;
    }else{
      view.roofFocus=true;view.az=-.28;view.tilt=1.14;
    }
    view.request(true);
  });
  const facadeAI=!author&&CityFacadeAI(()=>({s,base,members,enabled:dialog.open&&!busy&&tab==='style'&&draftKey===draft.draftId&&revision===draft.revision}),change);
  if(facadeAI)dialog.addEventListener('close',()=>facadeAI.reset());
  const editableEnvelope=()=>s.mode==='form'&&['P1','P2'].includes(s.params.priority)&&s.detail?.mode!=='complete'&&!s.mass?.authored;
  const accessEditor=typeof CityAccessEditor==='function'?CityAccessEditor(
    ()=>({state:s,view,model:modelResult,enabled:tab==='access'&&s?.mode==='form'&&!!s?.mass&&dialog.open,
          coreConflict:c=>CityPlan.wallConflict(c,s.plan,(s.access||F.access.blank(s.params)).openFloors,s.mass)}),
    (access,interior)=>{
      const closed=s.plan?.levels.filter(l=>!access.openFloors.includes(l.floor))||[];
      if(closed.length&&!confirm('关闭 '+closed.map(x=>x.floor+'F').join('、')+' 将移除这些楼层的室内分隔。可以撤销，继续吗？')){renderFields();return;}
      change(()=>{
        for(const l of closed)s.plan=CityPlan.update(s.plan,{floor:l.floor,walls:[],rooms:[]});
        if(!s.plan)delete s.plan;
        if(interior)s.params=F.normalize({...s.params,interior},s.fit,s.mass);
        F.access.check(s.mass,s.params,access);
        s.access=access;
      },null,true);
      flush();
    },k=>camera(k)):null;
  const planEditor=typeof CityPlanEditor==='function'?CityPlanEditor(
    ()=>({s,model:modelResult,view,enabled:tab==='plan'&&s?.mode==='form'&&dialog.open}),
    (plan,enable)=>{
      change(()=>{
        if(enable){
          const p=F.normalize({...s.params,priority:'P1',interior:s.params.use==='shop'?'shop':'lobby'},s.fit,s.mass);
          if(p.interior==='facade')throw Error('入口后净空不足，请先调整临街面或门宽。');
          s.params=p;if(s.access&&!s.access.openFloors.length)delete s.access;
        }else if(plan)s.plan=plan;else delete s.plan;
      },null,true);
      flush();
    },k=>camera(k),()=>{renderFields();status();},openAccess,previewInterior):null;
  // 比选只切换三维视图的显示模型。正式装配表、撤销栈和 UE 试装始终读取已应用楼层。
  let showingPlan=false;
  function previewInterior(){
    if(!dialog?.open||!view||!visibleModel||!modelResult||s?.mode!=='form'){
      showingPlan=false;return;
    }
    const next=tab==='plan'&&view.mode!=='plan'&&planEditor?.previewModel();
    if(!next&&!showingPlan)return;
    showingPlan=!!next;
    const model=next||modelResult,target=visibleModel.target;
    if(view.inputs?.[0]!==model)view.load(model,target,previewMembers(target),lookup,buildings);
  }
  function openPlan(){
    if(!planEditor||s.mode!=='form'||s.detail?.mode==='complete')return;
    if(tab==='access')accessEditor?.reset();
    tab='plan';planEditor.focus(view.cut||1);
  }
  function openAccess(){
    if(!s.mass||!accessEditor)return;
    planEditor?.reset();
    tab='access';view.cut=view.cut||1;
    $('ceFloor').value=String(view.cut);
    renderFields();camera('plan');
  }
  const exchange=typeof CityExchange==='function'?CityExchange(()=>{
    flush();
    return {state:s,b:base,draftId:draftKey,revision,
      info:R.exchangeInfo(base,s,getLot(base.cityLotId),modelResult,initial)};
  },({state})=>{
    if(busy||draft.revision!==revision||draft.draftId!==draftKey)
      throw Error('草案已变化，请重新打开该地块。');
    if((s.access?.cores.length&&!state.access||s.plan&&!state.plan||s.envelope&&!state.envelope)&&!confirm('新的图纸改变了楼层或轮廓，需要重新布置交通、室内、立面及屋顶。可以撤销。继续吗？'))throw Error('已保留原楼和通行计划。');
    accessEditor?.reset();tab='mass';view.cut=0;
    change(()=>{s=state;},null,true);
    flush();camera('orbit');
  },()=>{
    if(!s.mass||!confirm('解除后将恢复可编辑的参数轮廓，退台、外部形状和独立立面将移除。可撤销此操作。'))return false;
    change(()=>{
      releaseMass();
      tab='body';
    },null,true);
    return !s.mass;
  }):null;
  function releaseMass(){
    const lot=getLot(base.cityLotId);
    delete s.mass;delete s.envelope;delete s.access;delete s.plan;delete s.detail;accessEditor?.reset();planEditor?.reset();
    if(lot)R.applyFit(s,lot);
    else s.params=F.normalize(s.params);
  }
  function refresh(){
    if(cacheRevision===draft.revision && cacheDraft===draft && cacheCount===objects.size)return;
    cacheRevision=draft.revision;cacheDraft=draft;cacheCount=objects.size;
    buildings=R.scan(arr());
    byMember=new Map();byAnchor=new Map();
    for(const b of buildings){byAnchor.set(b.anchorId,b);for(const id of b.ids)byMember.set(id,b);}
    for(const row of arr()){
      const owner=byMember.get((row.rainSign||row.rainBoard)?.hostId);
      if(owner)byMember.set(row.id,owner);
    }
    $('cityCount').textContent=buildings.length?buildings.length+' 栋':'新建';
    $('cityPick').disabled=!buildings.length;
    if(!buildings.length)setPick(false);
  }
  // 只有完整命中同一栋楼时才切到整栋信息，混选与构件模式沿用原有属性表。
  function whole(){
    const b=picking&&byMember.get(selection[0]);
    return b && b.ids.length===selection.length && selection.every(k=>byMember.get(k)===b) ? b : null;
  }
  function buildingCard(b,link){
    const members=b.ids.map(k=>objects.get(k)), [width,depth,height]=b.sizeCm.map(cmToM);
    const finish=members.find(m=>m.cityPaint)?.cityPaint||members[0].cityStyle;
    const locked=members.filter(m=>m.locked).length;
    const floors=b.params.floors;
    const floorLines=Array.from({length:Math.min(floors,40)},(_,i)=>{
      const y=+(83-(i+1)*66/floors).toFixed(2);
      return '<path d="M8 '+y+'h35"/>';
    }).join('');
    const card=document.createElement('div');
    card.id='buildingFacts';
    card.innerHTML='<div class="bf-head"><div><small>'+esc(b.priority||'P3')+' · '+esc(sources[b.source]||'建筑')+'　/　'+
      esc(useNames[b.params.use]||b.group||'街区')+'</small><strong>'+esc(b.name)+'</strong><div><b>'+floors+
      '</b> 层　<b>'+height+'</b> m</div></div>'+
      '<svg aria-hidden="true" viewBox="0 0 62 94" fill="none" stroke="currentColor"><g opacity=".55">'+floorLines+
      '</g><path d="M2 83H60M8 83V17H43V83M13 17V10H28V17M31 17V83M48 17H58M53 17V83" stroke-width="1.5"/></svg></div>'+
      '<dl class="bf-dims"><div><dt>面宽</dt><dd>'+width+' m</dd></div><div><dt>进深</dt><dd>'+depth+
      ' m</dd></div><div><dt>基底</dt><dd>'+cmToM(b.positionCm[2])+' m</dd></div><div><dt>朝向</dt><dd>'+
      round(b.yawDegrees||0)+'°</dd></div></dl><div class="bf-finish"><span>外墙</span><b>'+
      esc(R.finishes[finish?.material]?.[0]||(b.source==='rain'?'原楼材质':'随构件'))+'</b><i></i></div>';
    const tint=card.querySelector('i');
    if(finish&&finish.material!=='original'&&/^#[0-9a-f]{6}$/i.test(finish.color))tint.style.background=finish.color;
    else tint.hidden=true;
    const program=document.createElement('div'),p=b.params;
    program.className='bf-program';program.dataset.grade=b.priority||'P3';
    const labels={lobby:'可进大堂',shop:'可进商铺',facade:'重点门面',blade:'竖招',billboard:'广告牌',fascia:'横招'};
    const label={P1:'重点建筑',P2:'定制建筑',P3:'通用建筑'}[b.priority||'P3'];
    program.textContent=[label,b.source==='rain'?'保留原楼':labels[p.interior],
      labels[p.signType]&&labels[p.signType]+'「'+p.signText+'」'].filter(Boolean).join(' · ');
    card.append(program);
    link.querySelector('span').textContent='编辑整栋建筑';
    card.append(link);
    if(b.source==='param'&&planEditor&&!b.ids.some(k=>objects.get(k)?.cityDetail?.mode==='complete')){
      const inside=document.createElement('button');inside.type='button';inside.id='cityPlanOpen';
      inside.textContent='室内平面 · 画墙与开门　↗';
      inside.onclick=()=>{open(b);if(dialog.open&&base===b)openPlan();};
      card.append(inside);
    }
    if(b.mass&&accessEditor){
      const extra=document.createElement('button');extra.type='button';extra.id='cityFloorOpen';
      extra.textContent='楼层通行 · 楼梯与电梯　↗';
      extra.onclick=()=>{open(b);if(dialog.open&&base===b)openAccess();};
      card.append(extra);
    }
    const hint=document.createElement('p');
    hint.className='subcopy';
    hint.textContent=b.source==='rain'?'尺寸取自原楼主楼体。可保留造型换材质，或进入参数重构。':'在建筑详情中调整层高、开窗、转角与附楼。';
    card.append(hint);
    const details=document.createElement('details');
    details.innerHTML='<summary>楼内构件　'+members.length+' 件'+(locked?' · '+locked+' 已锁定':'')+
      '</summary><p class="subcopy">选择一件，切换到构件属性。</p>'+
      members.map((m,i)=>'<button type="button" title="'+esc(m.id)+'" data-member="'+i+'"><small>'+
        String(i+1).padStart(2,'0')+'</small><span>'+esc(labelOf(m)||m.id)+'</span>↗</button>').join('');
    details.onclick=e=>{
      const row=e.target.closest('[data-member]');
      if(!row)return;
      const id=members[+row.dataset.member].id;
      setPick(false);select([id]);note('已切换到构件属性 · 可从上方返回整栋建筑。');
    };
    card.append(details);
    $('props').append(card);
  }
  function update(){
    refresh();
    const b=byMember.get(selection[0]);
    $('buildingFacts')?.remove();
    $('cityLink')?.remove();
    $('props').classList.toggle('isBuilding',!!whole());
    if(b){
      const link=document.createElement('button');
      link.id='cityLink';link.className='wide';link.title='编辑整栋建筑 · '+b.name;
      link.innerHTML=icon('block')+'<span>'+esc(b.name)+' · 建筑详情</span>'+icon('next',14);
      link.onclick=()=>open(b);
      if(whole())buildingCard(b,link);
      else $('props').prepend(link);
    }
    if(dialog.open && !busy && (draftKey!==draft.draftId||revision!==draft.revision)){
      stopLive();
      status();
    }
  }
  function setPick(on,reveal=true){
    if(on&&tool!=='pick'){
      choose('pick');
      if(tool!=='pick')return;
    }
    const leaving=picking&&!on;
    picking=on;
    $('cityPick').classList.toggle('on',on);
    $('cityPick').setAttribute('aria-pressed',String(on));
    if(on){
      window.CityWhite?.clearLot();$('level').value='all';
      if(!pick(selection[0]))paint();
      note('按建筑选择 · 单击选中整栋，双击进入详情。再次点击“按建筑选”返回构件模式。');
    }
    window.LayoutTerminal?.syncTreeMode(on,reveal);
    if(leaving)paint();
    if(leaving&&$('buildingFacts')){
      update();
      window.LayoutTerminal?.summary();
    }
    if(on||leaving)window.LayoutWorkspace?.sync();
  }
  function selectWhole(b,e){
    if(e?.shiftKey||e?.ctrlKey||e?.metaKey){
      select(selection.includes(b.anchorId)?selection.filter(id=>!b.ids.includes(id)):[...new Set([...selection,...b.ids])]);
    }else select(b.ids);
    return true;
  }
  function pick(id,e){
    const b=byMember.get(id);
    if(!picking||!b)return false;
    return selectWhole(b,e);
  }
  // 整栋模式共用目录筛选，低倍率时优先标出已选楼和重点楼，避免编号互相覆盖。
  function gradeMap(ctx){
    if(!picking||tool!=='pick'||!$('showBuildingGrades').checked)return;
    const grade=$('buildingGrades').querySelector('[aria-pressed=true]').dataset.grade;
    const query=$('buildingQuery').value.trim().toLocaleLowerCase();
    const active=byMember.get(selection[0]);
    const rank=b=>b===active?0:Number((b.priority||'P3')[1]);
    const ordered=buildings.slice().sort((a,b)=>rank(a)-rank(b));
    const taken=new Set(),w=plan.clientWidth,h=plan.clientHeight;
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 11px Consolas, monospace';
    for(const b of ordered){
      const k=b.priority||'P3';
      if(grade&&k!==grade)continue;
      if(query&&![b.name,b.group,b.id,k,b.params.signText,...b.ids].some(n=>n?.toLocaleLowerCase().includes(query)))continue;
      if(!b.ids.some(id=>objects.has(id)&&visible(objects.get(id))))continue;
      const [x,y]=screen(b.positionCm).map(Math.round);
      if(x<13||y<10||x>w-13||y>h-10)continue;
      const cells=[];
      for(let i=Math.floor((x-13)/8);i<=Math.floor((x+13)/8);i++)
        for(let j=Math.floor((y-9)/8);j<=Math.floor((y+9)/8);j++)cells.push(i*65536+j);
      if(cells.some(c=>taken.has(c)))continue;
      cells.forEach(c=>taken.add(c));
      ctx.fillStyle=k==='P1'?'#ffe300':k==='P2'?'#d5e7ff':'#f3f5f5';
      ctx.fillRect(x-12,y-8,24,16);ctx.strokeStyle=k==='P2'?'#154b82':'#222627';
      ctx.lineWidth=b===active?2:1;ctx.strokeRect(x-11.5,y-7.5,23,15);
      ctx.fillStyle=ctx.strokeStyle;ctx.fillText(k,x,y+1);
    }
    ctx.restore();
  }
  function atPoint([x,y],c){
    if(byMember.has(c?.id))return byMember.get(c.id);
    return buildings.find(b=>b.ids.some(k=>visible(objects.get(k))) && R.polygons(b).some(poly=>{
      const pts=poly.points;
      return pts.every(([u,v],i)=>{
        const [a,b]=pts.at(i-1);
        return (u-a)*(y-b)-(v-b)*(x-a)>=-.0001;
      });
    }));
  }
  function pickPoint(p,c,e){
    if(!picking)return false;
    const b=atPoint(p,c);
    if(!b)return false;
    return selectWhole(b,e);
  }
  const comparable=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(comparable):
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,comparable(v[k])]))):v;
  const same=(a,b)=>JSON.stringify(comparable(a))===JSON.stringify(comparable(b));
  function retire(incoming){
    const remove=[];
    for(const c of incoming)if(c.kind===R.kind){
      for(const orig of c.citySource||[]){
        const old=objects.get(orig.id);
        if(!old || (old.kind===R.kind&&old.id===c.id))continue;
        if(old.locked || !same(orig,old))throw Error('原楼已修改或锁定，请先核对 '+orig.id);
        if(orig.id!==c.id)remove.push(orig.id);
      }
    }
    return remove;
  }
  function loadMeshes(items){
    if(!meshLoader)meshLoader=new Promise((resolve,reject)=>{
      if(window.CityOriginal)return resolve(CityOriginal);
      const script=document.createElement('script');
      script.src='Scripts/LevelControl/Web/city_original.js';
      script.onload=()=>resolve(CityOriginal);
      script.onerror=()=>{meshLoader=null;reject(Error('未找到原楼预览包，已显示轮廓'));};
      document.head.append(script);
    });
    return meshLoader.then(async api=>{
      const result=await api.load(items);
      if(items.some(c=>c.assetPath?.startsWith('/Game/AI_layout/RainLibrary/'))){
        const more=await RainWorkbench.meshes(items);
        for(const [key,row] of more)result.set(key,row);
      }
      return result;
    });
  }
  function previewMembers(target){
    const preview=ads?ads.preview(target):(s.mode==='original'?members:[]);
    const key=JSON.stringify(preview.map(c=>[c.id,c.assetPath]));
    if(key!==previewKey){
      const ticket=++previewEpoch,stamp=session;
      previewKey=key;
      if(preview.length){
        const old=lookup;
        // 已解码的材质按资源复用。宽度、位置改变时无需重新载入网格。
        lookup=new Map(preview.filter(c=>old?.has(c.id)&&objects.get(c.id)?.assetPath===c.assetPath)
          .map(c=>[c.id,old.get(c.id)]));
        loadMeshes(preview).then(m=>{
          if(session!==stamp||!dialog.open||previewEpoch!==ticket)return;
          lookup=m;viewError=m.size!==preview.length?'部分原件缺少预览模型':'';
          prevMode=undefined;render();
        }).catch(e=>{
          if(session!==stamp||!dialog.open||previewEpoch!==ticket)return;
          viewError=e.message;toolbar();
        });
      }
    }
    return preview;
  }
  const getLot=id=>draft.streetReview?.lots?.find(l=>l.id===id);
  function openLot(key,external=false){
    const id=typeof key==='string'?key:key?.id, lot=getLot(id);
    if(!lot)return note('地块已变化，请重新选取。',true);
    const existing=buildings.find(b=>b.cityLotId===id);
    try{
      open(existing||R.createOnLot('city/'+uid(),lot));
      if(external&&dialog.open&&base.cityLotId===id){
        if(s.params.priority!=='P1')change(()=>{
          s.params=F.normalize({...s.params,priority:'P1'},s.fit,s.mass);
        },null,true);
        tab='mass';renderFields();flush();
      }
    }
    catch(err){note(err.message,true);}
  }
  function lotWarning(target){
    if(!base.cityLotId)return '';
    const l=getLot(base.cityLotId);
    if(!l)return '原地块已变化，建筑仍保留原位置。';
    const a=(l.yawDegrees||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const ring=l.polygonCm;
    if(ring?.length>=3){
      // 合并地块可为凹多边形。检查顶点和建筑边穿出的位置，容许 2 mm 的序列化误差。
      const side=([x,y],[u,v],[p,q])=>((u-x)*(q-y)-(v-y)*(p-x))/(Math.hypot(u-x,v-y)||1);
      const opposite=(a,b)=>a<-.2&&b>.2||a>.2&&b<-.2;
      function outside(p,q){
        const [x,y]=p;let inside=false,touches=false;
        for(let i=0;i<ring.length;i++){
          const u=ring[i],v=ring[(i+1)%ring.length],d=side(u,v,p);
          if(Math.abs(d)<=.2&&x>=Math.min(u[0],v[0])-.2&&x<=Math.max(u[0],v[0])+.2&&
            y>=Math.min(u[1],v[1])-.2&&y<=Math.max(u[1],v[1])+.2)touches=true;
          if((u[1]>y)!==(v[1]>y)&&x<(v[0]-u[0])*(y-u[1])/(v[1]-u[1])+u[0])inside=!inside;
          if(opposite(d,side(u,v,q))&&opposite(side(p,q,u),side(p,q,v)))return true;
        }
        return !inside&&!touches;
      }
      return R.polygons(target).some(r=>r.points.some((p,i,list)=>outside(p,list[(i+1)%list.length])))?
        '建筑超出地块边界，请检查退距。':'';
    }
    return R.polygons(target).some(r=>r.points.some(([x,y])=>{
      x-=l.positionCm[0];y-=l.positionCm[1];
      return Math.abs(x*c+y*s)>l.sizeCm[0]/2+.2||Math.abs(y*c-x*s)>l.sizeCm[1]/2+.2;
    }))?'建筑超出地块边界，请检查退距。':'';
  }
  function create(){
    const id='city/'+uid();
    return R.create(id,[snap(cam.x),snap(cam.y),0],buildings);
  }
  function initialize(){
    dialog.innerHTML=`
      <div class="ce-head">
        `+btn('ceBack','arrow','返回街区','<span>返回街区</span>')+`
        <i class="ce-sep"></i><b class="ce-title" id="ceWork">建筑设计</b><span class="ce-crumb" id="ceDistrict"></span>
        <button id="ceHome" title="查看整栋建筑"><strong id="ceBuilding"></strong></button>
        <span id="ceScope"></span><span id="ceDirty"></span>
        <div class="ce-spacer"></div>
        <div class="ce-duo">`+btn('ceUndo','undo','撤销这次修改 · Ctrl+Z')+btn('ceRedo','redo','重做 · Ctrl+Y')+`</div>
        <i class="ce-sep"></i>
        <button id="ceLive" aria-pressed="false" title="试装到正在播放的 NewMap，退出详情时撤下"><i></i>UE 联动</button>
        <button id="ceSave">`+icon('check')+`写入草案</button>
      </div>
      <div class="ce-layout">
        <div class="ce-index">
          <nav id="ceTabs" aria-label="建筑工具"></nav>
          <div class="ce-index-top"><b>街区建筑</b><span id="ceCount"></span><span class="ce-spacer"></span>`+btn('ceCreate','plus','新建建筑','新建')+`</div>
          <div class="ce-search">`+icon('search',16)+`<input id="ceSearch" type="search" aria-label="搜索建筑" placeholder="搜索建筑名称或分区"></div>
          <div id="ceList"></div>
          <div class="ce-overview"><div class="ce-line">`+icon('locate',14)+`<span>街区位置</span><span class="ce-spacer"></span><span>北 ↑</span></div>
            <svg id="ceMap" viewBox="0 0 216 142" role="img" aria-label="建筑在街区中的位置"></svg>
          </div>
        </div>
        <div class="ce-stage">
          <div class="ce-tools">
            `+btn('ceMenu','menu','展开建筑工具与目录','工具')+`
            <div class="ce-duo ce-camera">
              `+btn('ceOrbit','cube','立体视角','立体')+btn('ceFront','front','正立面','正立面')+btn('cePlan','plan','俯视','俯视')+`
            </div>
            <span class="ce-spacer"></span>
            <select id="ceFloor" aria-label="楼层剖切" title="单独查看某一层的入口和空间"></select>
            `+btn('ceMeasure','ruler','切换尺寸标注')+btn('ceContext','context','显示相邻建筑占地')+btn('ceNight','moon','切换日景与夜景示意')+btn('ceFit','center','重置视角和缩放 · F')+`
          </div>
          <div class="ce-canvas">
            <canvas id="ceModel" tabindex="0" aria-label="单栋三维模型，拖动旋转，滚轮缩放"></canvas>
            <canvas id="ceLabels" aria-hidden="true"></canvas>
            <div id="ceTag"></div>
            <div id="ceViewNote"></div>
            <div id="ceGuide"></div>
          </div>
          <div class="ce-metrics" id="ceMetrics"></div>
        </div>
        <div class="ce-inspector">
          <div id="ceMode"></div><div id="ceSection"></div>
          <div id="ceFields"></div>
          <div id="ceStatus" role="status" aria-live="polite"></div>
        </div>
      </div>`;
    view=new CityView($('ceModel'),$('ceLabels'),null,!!author);
    if(author){
      $('ceLive').remove();
      $('ceSave').innerHTML=icon('check')+'应用到街区';
      $('ceSave').insertAdjacentHTML('beforebegin','<button id="cePreview">UE 预览</button>');
      $('cePreview').onclick=()=>save(false,true);
      $('ceContext').title='显示街景环境';
      $('ceContext').setAttribute('aria-label','显示街景环境');
      $('ceOrbit').insertAdjacentHTML('afterend','<button id="ceStreet" title="从 1.65 米眼高观察街面">街面</button>');
      $('ceStreet').onclick=()=>{
        $('ceOrbit').click();
        view.cut=0;$('ceFloor').value='0';
        view.context=view.eyeLevel=view.autoEye=true;view.az=-.19;view.zoom=1.22;
        view.request();toolbar();
      };
      $('ceGuide').insertAdjacentHTML('beforebegin','<div id="authorFeedback" role="status" hidden></div>');
    }
    if(ads)view.overlay=ads.overlay;
    $('ceBack').onclick=leave;
    $('ceHome').onclick=()=>{
      view.cut=0;$('ceFloor').value='0';
      $('ceTabs').querySelector('[data-set=tab]')?.click();
      camera('orbit');
    };
    $('ceMenu').onclick=()=>dialog.classList.toggle('ce-menu-open');
    $('ceCreate').onclick=()=>switchTo(create());
    $('ceSearch').oninput=()=>list();
    $('ceSearch').onkeydown=e=>{
      if(e.key==='Enter'){
        e.preventDefault();$('ceList').querySelector('button')?.click();
      }
    };
    $('ceUndo').onclick=()=>historyStep(past,future);
    $('ceRedo').onclick=()=>historyStep(future,past);
    $('ceSave').onclick=()=>save(false);
    if(!author)$('ceLive').onclick=()=>trial.active?stopLive():startLive();
    const navigate=e=>{
      const key=e.target.closest('[data-bld]')?.dataset.bld;
      if(!key)return;
      if(key===base.anchorId)dialog.classList.remove('ce-menu-open');
      else if(byAnchor.has(key))switchTo(byAnchor.get(key));
    };
    $('ceList').onclick=$('ceMap').onclick=navigate;
    for(const k of ['Orbit','Front','Plan'])$('ce'+k).onclick=()=>{
      if(tab==='plan'){if(!planEditor.comparing())planEditor.stop();planEditor.unsplit();}
      camera(k.toLowerCase());if(tab==='plan'){renderFields();status();}
    };
    $('ceFit').onclick=()=>{if(tab==='plan')planEditor.fit();camera(view.mode);};
    $('ceMeasure').onclick=()=>{view.measures=!view.measures;view.request();toolbar();};
    $('ceContext').onclick=()=>{view.context=!view.context;view.request();toolbar();};
    $('ceNight').onclick=()=>{view.night=!view.night;view.request();toolbar();};
    $('ceFloor').onchange=()=>{
      view.cut=+$('ceFloor').value;
      if(tab==='access'){accessEditor.cancel();camera(view.cut?view.mode:'orbit');return;}
      if(tab==='plan'){planEditor.focus(view.cut,view.cut?view.mode:'orbit');return;}
      camera(view.mode);
    };
    $('ceFields').oninput=fieldInput;
    $('ceFields').onfocusin=e=>{
      if(e.target.type==='number')e.target.editBase={...s.params};
    };
    $('ceFields').onchange=e=>{grouping=null;if(e.target.matches('[data-key]'))syncFields(true);};
    $('ceFields').onfocusout=e=>{grouping=null;if(e.target.matches('[data-key]'))syncFields(true);};
    $('ceFields').onpointerup=()=>{grouping=null;};
    dialog.onclick=click;
    dialog.oncancel=e=>{e.preventDefault();leave();};
    dialog.onkeydown=e=>{
      if(planEditor?.key(e)||accessEditor?.key(e))return;
      if(e.target.matches('input,select,textarea'))return;
      const k=e.key.toLowerCase();
      if(k==='f'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();camera(view.mode);}
      if((e.ctrlKey||e.metaKey)&&['z','y'].includes(k)){
        e.preventDefault();if(k==='z'&&!e.shiftKey)historyStep(past,future);else historyStep(future,past);
      }
      if((e.ctrlKey||e.metaKey)&&k==='s'){e.preventDefault();save(false);}
    };
    window.addEventListener('pagehide',()=>stopLive(true));
  }

  function list(scroll=false){
    const query=$('ceSearch').value.toLocaleLowerCase().trim();
    const sorted=(base.source==='new'?[base,...buildings]:[...buildings]);
    const groups=new Map();
    sorted.forEach(item=>{
      const b=item.anchorId===base.anchorId?{...item,priority:s.params.priority,params:s.params,name:s.name.trim()||item.name}:item;
      if(![b.id,b.name,b.group,b.anchorId,b.priority||'P3',b.params.signText,useNames[b.params.use],sources[b.source],...b.ids].join(' ').toLocaleLowerCase().includes(query))return;
      if(!groups.has(b.group))groups.set(b.group,[]);
      groups.get(b.group).push(b);
    });
    $('ceCount').textContent=sorted.length;
    $('ceList').innerHTML=Array.from(groups,([group,entries])=>
      '<div class="ce-group">'+esc(group)+'<span>'+entries.length+'</span></div>'+
      entries.map(b=>'<button data-bld="'+esc(b.anchorId)+'" aria-current="'+(b.anchorId===base.anchorId)+
        '" title="'+esc(b.name+' · '+sources[b.source]+' · '+b.anchorId)+'">'+icon('block',16)+
        '<span>'+esc(b.name)+'</span><small>'+esc(b.priority||'P3')+' · '+(b.source==='param'?'已改建':b.source==='new'?'新建':b.params.floors+'F')+'</small></button>').join('')
    ).join('')||'<div class="ce-help">未找到匹配的建筑</div>';
    if(scroll)$('ceList').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
  }
  function map(b,conflicts){
    const all=[...buildings.filter(v=>v.anchorId!==b.anchorId),b];
    const groups=all.map(o=>({id:o.anchorId,label:o.name,rings:R.polygons(o).map(p=>p.points)}));
    const xy=groups.flatMap(g=>g.rings.flat()),xs=xy.map(q=>q[0]),ys=xy.map(q=>q[1]);
    const l=Math.min(...xs),r=Math.max(...xs),bot=Math.min(...ys),top=Math.max(...ys);
    const k=Math.min(201/(r-l),128/(top-bot));
    const pos=q=>[round(108+(q[0]-(r+l)*.5)*k),round(71-(q[1]-(bot+top)*.5)*k)].join(',');
    $('ceMap').innerHTML=groups.map(g=>'<g data-bld="'+esc(g.id)+'" class="'+(g.id===b.anchorId?'ce-active':
      conflicts.some(c=>c.anchorId===g.id)?'ce-conflict':'')+'"><title>'+esc(g.label)+'</title>'+
      g.rings.map(r=>'<polygon points="'+r.map(pos).join(' ')+'"/>').join('')+'</g>').join('');
  }
  function open(b){
    if(pending){note('上一步操作仍在等待回执',true);return;}
    if(!view)initialize();
    if(!dialog.open)dialog.showModal();
    if(!b)b=byMember.get(selection[0])||byAnchor.get(sessionStorage.getItem('city-anchor'))||buildings[0]||create();
    $('ceSearch').value='';
    setup(b);
  }
  function switchTo(b){
    if(busy||!discard())return;
    stopLive();
    if(b.source==='new')$('ceSearch').value='';
    setup(b);
  }
  function setup(b){
    const current=++session;
    dialog.classList.remove('ce-menu-open');
    base=b;members=author?[]:b.ids.map(k=>objects.get(k));revision=draft.revision;draftKey=draft.draftId;
    $('ceDistrict').textContent=(b.group?' / '+b.group:'')+' /';
    versions={...draft.versions};
    if(!author&&b.source!=='new')sessionStorage.setItem('city-anchor',b.anchorId);
    past=[];future=[];grouping=null;modelResult=null;lookup=null;overrideWarning=viewError='';
    const owners=new Set(b.ids);
    children=author?[]:arr().filter(c=>owners.has((c.rainSign||c.rainBoard)?.hostId));
    previewKey='';previewEpoch++;ads?.reset();envelopeEditor.reset();if(facadeAI)facadeAI.reset();
    s=author?author.state:R.init(b,members);initial=clone(s);
    accessEditor?.reset();planEditor?.reset();
    exchange?.reset(s.params);
    prevMode=prevShape=prevPosition=undefined;
    tab=author||s.mode==='original'?'style':s.detail?'mass':'body';
    view.cut=0;
    renderFields();render();list(true);
    camera('orbit');
    if(document.body.dataset.work==='interior')openPlan();
    if(s.detail&&!CityDetail.peek(s.detail)){
      const digest=s.detail.digest;
      CityDetail.load(s.detail).then(()=>{
        if(session!==current||!dialog.open||s.detail?.digest!==digest)return;
        prevMode=undefined;renderFields();render();
      }).catch(e=>{
        if(session!==current||!dialog.open||s.detail?.digest!==digest)return;
        overrideWarning=e.message;renderFields();status();
      });
    }
    $('ceModel').focus({preventScroll:true});
  }
  function dirty(){
    if(base.source==='new')return true;
    if(s.mode==='original')return !same(s.paint,initial.paint)||s.params.priority!==initial.params.priority||
      !same(s.boards,initial.boards)||!!s.rainEdits||!!s.rainRestore;
    return s.mode!==initial.mode || !same(s,initial) || base.source!=='param';
  }
  function discard(){
    const edited=!same(s,initial);
    return !edited || confirm('放弃这栋建筑尚未写入草案的修改？');
  }
  function leave(){
    if(!busy&&discard())close();
  }
  function close(){
    stopLive();exchange?.reset();planEditor?.reset();session++;dialog.close();
    cancelAnimationFrame(frame);frame=0;
    grouping=null;
    if(!author&&base.source!=='new'&&base.ids.every(k=>objects.has(k)))select(base.ids);
  }
  function queue(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});
  }
  function flush(){
    if(frame){cancelAnimationFrame(frame);frame=0;render();}
  }
  function change(edit,key,details=false){
    if(busy)return;
    const before=clone(s);
    try{edit();if(s.envelope&&s.mode==='form'&&(!same(s.params,before.params)||!same(s.fit,before.fit)))envelopeEditor.adapt(s,before);}
    catch(err){s=before;overrideWarning=err.message;syncFields(true);status();return;}
    if(same(s,before))return;
    if((before.mass&&!s.mass)||before.params.priority!==s.params.priority)exchange?.invalidate();
    if(!key||grouping!==key){
      past.push(before);if(past.length>64)past.shift();
    }
    grouping=key||null;future.length=0;overrideWarning='';
    if(details)renderFields();
    queue();
  }
  function historyStep(from,to){
    if(busy||!from.length)return;
    exchange?.invalidate();accessEditor?.reset();planEditor?.stop();
    if(facadeAI)facadeAI.clearNote();
    to.push(s);s=from.pop();grouping=null;overrideWarning='';
    if(s.mode==='original'&&tab!=='ads')tab='style';
    renderFields();render();
  }
  function render(){
    if(!dialog.open)return;
    const label=[s.params.priority,s.name,s.params.signText,s.params.use,s.params.floors].join('\n');
    if($('ceList').dataset.label!==label){$('ceList').dataset.label=label;list();}
    // 视差开窗是已有玻璃上的着色参数。滑动宽高和偏移不用重建墙窗与屋顶。
    const geometry=s.envelope&&(s.envelope.faces.length||s.envelope.roof||s.envelope.pieces?.length||s.envelope.zones?.length)?
      {...s.envelope}:undefined;
    if(geometry)delete geometry.openings;
    const adKey=ads?.stamp()||'';
    const original=s.mode==='original', key=R.signature(s.params,s.mass,s.access,s.detail,s.plan,geometry)+JSON.stringify([s.fit,s.pitchRoof]);
    const rebuild=key!==prevShape||prevMode!==s.mode;
    if(!original && rebuild){
      try{modelResult=R.solve(s);}
      catch(e){modelResult=null;prevShape=undefined;overrideWarning=e.message;accessEditor?.sync();envelopeEditor.sync();status();return;}
    }
    if(!original&&modelResult)modelResult.openings=s.envelope?.openings;
    const p=s.params;
    const target=original?base:{...base,name:s.name,params:p,positionCm:s.positionCm,yawDegrees:s.yawDegrees,
      sizeCm:[p.widthCm,p.depthCm,s.mass?modelResult.heightCm:R.height(p)],footprints:modelResult.footprints,mass:s.mass};
    const pos=[...target.positionCm,target.yawDegrees].join('/');
    view.style=original?s.paint:s.style;
    view.nightPercent=original?38:s.nightPercent;
    if(rebuild||pos!==prevPosition||adKey!==prevAds){
      view.cut=original?0:Math.min(view.cut,p.floors);
      try{
        const show=previewMembers(target);
        if(!original&&members[0]?.blockHouse){
          const c=R.compose(base,members,s,modelResult,false);
          modelResult.frontRows=BlockPlanner.detailRows(c,modelResult.parts);
        }
        view.load(original?null:modelResult,target,show,lookup,buildings);
        if(!original)roofPreview(target,show,modelResult);
      }catch(e){prevShape=undefined;overrideWarning=e.message;status();return;}
      prevMode=s.mode;prevShape=key;prevPosition=pos;prevAds=adKey;
      const conflicts=R.overlaps(target,buildings);
      map(target,conflicts);
      visibleModel={target,conflicts,lotIssue:lotWarning(target)};
      const levels=original?0:p.floors;
      if($('ceFloor').options.length!==levels+1){
        $('ceFloor').innerHTML='<option value="0">整栋</option>'+
          Array.from({length:levels},(_,i)=>'<option value="'+(i+1)+'">第 '+(i+1)+' 层</option>').join('');
      }
      $('ceFloor').disabled=original;$('ceFloor').value=String(view.cut);
    } else view.request();
    $('ceBuilding').textContent=s.name.trim()||base.name;
    $('ceDirty').textContent=dirty()?'待写入':'';
    $('ceUndo').disabled=!past.length;$('ceRedo').disabled=!future.length;
    const [w,d,h]=target.sizeCm, n=original?base.params.floors:p.floors;
    const metrics=[[s.fit?'最大宽度':'主体面宽',cmToM(w),'m'],['进深',cmToM(d),'m'],['总高',cmToM(h),'m'],
      [original?'估算层数':'层数',n,'层'],[original?'原楼构件':'模块实例',original?members.length:(modelResult.parts.length+(s.detail?CityDetail.peek(s.detail)?.stats.instances||0:0)).toLocaleString('zh-CN'),'件']];
    const meter=$('ceMetrics');
    if(!meter.children.length||meter.dataset.source!==String(original)+'/'+!!s.fit){
      meter.dataset.source=String(original)+'/'+!!s.fit;
      meter.innerHTML=metrics.map(([name,val,unit])=>'<div><small>'+name+'</small><b>'+val+'</b> '+unit+'</div>').join('');
    }else{
      metrics.forEach(([,val],i)=>{
        const el=meter.children[i].querySelector('b');
        if(el.textContent===String(val))return;
        el.textContent=String(val);
        if(!el.getAnimations().length&&matchMedia('(prefers-reduced-motion: no-preference)').matches)
          el.animate([{color:'#ffe300',translate:'0 -2px'},{translate:'0 0'}],{duration:140,easing:'ease-out'});
      });
    }
    toolbar();syncFields();status();
    if(trial?.active&&!modelResult?.access?.issues?.length)trial.send();
  }
  function status(){
    if(!dialog.open)return;
    const blocked=members.some(c=>c.locked||c.generatedBy);
    const outdated=draftKey!==draft.draftId||revision!==draft.revision;
    const orig=s.mode==='original';
    const conflicts=visibleModel?.conflicts||[];
    const error=blocked?'含锁定或规则构件，请先在街区解锁。':outdated?'草案已有更新，请返回并重新进入详情。':
      overrideWarning || (!orig&&modelResult?.access?.issues?.[0]) || (!orig&&!s.name.trim()?'请输入建筑名称。':'');
    const conflict=visibleModel?.lotIssue||(!orig&&conflicts.length?'与 '+conflicts.slice(0,2).map(c=>c.name).join('、')+' 的轮廓相交，请核对。':'');
    const fallback=author?'UE 预览只更新测试场景。应用到街区后可撤销。':tab==='ads'?'广告随楼栋保存。写入并预览草案后可在 UE 核对。':orig?'保留原件，可标记等级或调整本栋外墙。':
      members.length&&base.source!=='param'?('改建将收起 '+members.length+' 个原件，可恢复。'):'写入后，在街区预览变化并确认应用。';
    const box=$('ceStatus');
    if($('evWarning'))$('evWarning').textContent=error||'';
    const previewing=tab==='plan'&&planEditor?.comparing();
    const message=error || (previewing?'正在预览平面。可切换双视图，应用后才能写入草案。':'') || conflict || liveNote || (!orig&&modelResult?.notes[0]) || fallback;
    box.classList.toggle('ce-warn',Boolean(error||conflict||liveError));
    if(box.dataset.message!==message){
      box.dataset.message=message;
      box.innerHTML=icon('info',16)+'<span>'+esc(message)+'</span>';
    }
    if(author){
      $('ceBack').disabled=busy;
      $('ceSave').disabled=$('cePreview').disabled=previewing||busy||!!error||!modelResult;
      return;
    }
    $('ceSave').disabled=previewing||busy||!dirty()||!!error||(!orig&&!modelResult);
    $('ceLive').hidden=typeof levelContext!=='undefined'&&levelContext?.canSync===false;
    $('ceLive').disabled=!online||busy||blocked||outdated||(!trial.active&&(!!error||previewing));
    $('ceLive').title=online?'把当前楼体临时试装到正在播放的 NewMap，退出详情即恢复':'请使用 Start-Whitebox.cmd 并播放本工程的 NewMap';
    $('ceLive').setAttribute('aria-pressed',String(trial.active));
    $('ceBack').disabled=busy;
    if($('ceRestore'))$('ceRestore').disabled=busy||blocked||outdated;
  }
  function camera(k){
    if((tab==='access'||tab==='plan')&&k==='plan'&&!view.cut){view.cut=1;$('ceFloor').value='1';}
    // 异形用地打开时优先朝向弧面或斜墙，直角矩形仍沿用手动选择的转角。
    const site=s.mass&&!s.mass.authored?F.lots.massFrame(s.mass):s.fit && F.lots.frame(s.fit);
    const right=site ? site.edge.at(site.edge.len/2,0)[0]<0 : s.params.corners==='right';
    view.reset(k,right);toolbar();
  }
  function toolbar(){
    $('ceScope').textContent=(view.cut?' / '+view.cut+' 层':'')+' / '+($('ceSection').dataset.page||'');
    const peek=$('cePeek');
    if(peek)peek.textContent=view.cut===1?'返回整栋':'查看首层';
    for(const k of ['Orbit','Front','Plan'])$('ce'+k).setAttribute('aria-pressed',String(view.mode===k.toLowerCase()));
    for(const [id,active] of [['ceMeasure',view.measures],['ceContext',view.context],['ceNight',view.night]])
      $(id).setAttribute('aria-pressed',String(active));
    const orig=s.mode==='original';
    $('ceGuide').textContent=(view.mode==='orbit'?'拖动旋转　·　Shift + 拖动平移':'拖动平移')+'　·　滚轮缩放';
    if(author){
      $('ceStreet').setAttribute('aria-pressed',!!view.eyeLevel);
      $('ceOrbit').setAttribute('aria-pressed',view.mode==='orbit'&&!view.eyeLevel);
      if(view.mode==='orbit')$('ceGuide').textContent='左键或右键环绕　·　中键平移　·　滚轮缩放　·　F 复位';
    }
    $('ceTag').innerHTML='<i></i>'+esc(orig?'原楼网格':view.cut?'第 '+view.cut+' 层剖切':s.detail?(s.detail.mode==='complete'?'完整精模':'结构与细部'):s.mass?'体块装配':'参数模型')+
      '<span> / </span>'+esc(useNames[s.params.use]||'建筑')+(view.night?' · 夜景示意':'');
    $('ceViewNote').textContent=orig?viewError||(!lookup?'载入原楼网格…':'预览面色 · 贴图以 UE 为准'):
      view.context&&!author?'灰色区域为相邻建筑占地':s.detail?'精模面色预览 · PBR 以 UE 为准':$('ceModel').dataset.cpu?'基础着色':'';
    dialog.classList.toggle('ce-night',view.night);
    accessEditor?.sync();
    planEditor?.sync();previewInterior();
  }
  async function save(restore,preview=false){
    if(busy||tab==='plan'&&planEditor?.comparing())return;
    if(exchange?.pending){note('正在处理体块，请等试装完成再写入。',true);return;}
    flush();
    let put,remove;
    try{
      if(draftKey!==draft.draftId||revision!==draft.revision)throw Error('草案已更新，请重新进入建筑详情。');
      if(author){
        if($('ceSave').disabled)return;
        busy=true;status();
        dialog.querySelector('.ce-layout').inert=true;
        try{
          await author.save(s,modelResult,preview);
          if(!preview)close();
        }catch(e){author.feedback(e.message,true);}
        finally{dialog.querySelector('.ce-layout').inert=false;}
        return;
      }
      if(restore){
        put=members[0].citySource;remove=[];
        if(!put?.length)throw Error('本栋没有原楼快照');
        if(!confirm('恢复改建前的 '+put.length+' 个原件和当时的位置、材质？可在街区撤销。'))return;
      }else{
        if($('ceSave').disabled)return;
        ({put,remove}=R.changes(base,members,s,modelResult));
        if(put[0]?.blockHouse){
          put[0].blockHouse={...put[0].blockHouse,manual:true};
          if(!same(initial.pitchRoof,s.pitchRoof))put[0].blockHouse.manualRoof=true;
        }
        if(put[0]?.pitchRoof)put.push(...groupRoof(put[0]));
        if(ads)({put,remove}=ads.apply({put,remove}));
        if(visibleModel.lotIssue&&!confirm(visibleModel.lotIssue+'仍要写入草案吗？'))return;
        if(s.mode==='form'&&visibleModel.conflicts.length &&
            !confirm('检测到相邻建筑占地重叠，仍要写入草案以核对位置吗？'))return;
      }
      busy=true;status();
      await stopLive();
      const affected=[...put.map(o=>o.id),...remove];
      const expected=Object.fromEntries(affected.map(id=>[id,versions[id]||0]));
      await patch(put,remove,{versions:expected,draftId:draftKey,revision,strictRevision:true});
      planEditor?.reset();session++;dialog.close();
      refresh();
      const ids=put.filter(c=>!c.rainSign&&!c.rainBoard).map(c=>c.id);
      $('level').value='all';
      select(ids);focusSelection(ids);
      note((restore?'已恢复原楼':(s.name+' 已写入草案'))+(online&&levelContext?.canSync!==false?' · 在「同步到 UE」中预览并确认应用':' · 可从「文件」下载草案副本或构件 JSON'));
    }catch(err){overrideWarning=err.message;}
    finally{busy=false;status();}
  }

  const buttonSet=(key,labels,value,pictorial=false)=>'<div class="ce-choices'+(pictorial?' ce-picture':'')+'" style="--n:'+Object.keys(labels).length+'">'+
    Object.entries(labels).map(([k,t])=>'<button data-set="'+key+'" data-value="'+k+'" aria-pressed="'+String(value===k)+'">'+(pictorial?icon(k,24):'')+esc(t)+'</button>').join('')+'</div>';
  const title=(t,extra='')=>'<div class="ce-sub"><b>'+t+'</b>'+extra+'</div>';
  const help=t=>'<div class="ce-help">'+esc(t)+'</div>';
  const group=content=>'<div class="ce-block">'+content+'</div>';
  const option=(key,labels,pictorial)=>buttonSet(key,labels,s.params[key],pictorial);
  const ranges={widthCm:[5,150,.1],depthCm:[5,150,.1],floors:[1,40,1,'层'],total:[2.6,244.1,.1],
    signWidthCm:[.8,24,.05],
    groundCm:[2.6,8.5,.05],floorCm:[2.5,6,.05],parapetCm:[0,1.6,.05],radiusCm:[.4,40,.1],
    windowRatio:[30,95,1,'%'],nightPercent:[0,100,1,'%'],sillCm:[0,2,.05],windowHeightCm:[.5,8,.05],bays:[1,24,1,'间'],
    entryWidthCm:[1,8,.05],entryOffsetCm:[-75,75,.05],recessCm:[1.2,12,.05],
    annexWidthCm:[1.8,100,.1],annexDepthCm:[2.5,60,.1],annexFloors:[1,40,1,'层'],
    setbackCm:[0,50,.05],x:[-10000,10000,.1],y:[-10000,10000,.1],z:[-10000,10000,.05],yaw:[-360,360,1,'°']};
  function num(key,label=baseLabels[key],noSlide=false){
    const [a,b,t,u='m']=ranges[key],att=' data-key="'+key+'" aria-label="'+label+'" min="'+a+'" max="'+b+'" step="'+t+'"';
    return '<div class="ce-range'+(noSlide?' ce-compact':'')+'"><label for="ceN-'+key+'">'+label+'</label>'+
      (noSlide?'':'<input type="range"'+att.replace('aria-label="'+label+'"','aria-label="'+label+'滑杆"')+'>')+
      '<div><input type="number" id="ceN-'+key+'"'+att+'><small>'+u+'</small></div></div>';
  }
  const sliders=(...keys)=>keys.map(k=>num(k)).join('');
  function colors(key,text,values,p){
    return title(text)+'<div class="ce-colors"><label class="ce-custom"><input type="color" data-key="'+key+'" value="'+p[key]+'" aria-label="'+text+'"><span></span></label>'+
      values.map(v=>'<button class="ce-swatch" data-set="'+key+'" data-value="'+v+'" title="'+v+'" aria-label="'+text+' '+v+'" style="background:'+v+'"></button>').join('')+
      '</div>';
  }
  function surfaces(original){
    const style=original?s.paint:s.style;
    return (original||!facadeAI?'':facadeAI.panel())+group(title('墙体材质')+'<div class="ce-materials">'+Object.entries(R.finishes).filter(([k])=>original||k!=='original').map(([k,[name]])=>
      '<button data-set="material" data-value="'+k+'" aria-pressed="'+String(style.material===k)+'"><i class="ce-mat-'+k+'">'+icon('check',15)+'</i><span>'+name+'</span></button>').join('')+'</div>')+
      group(colors('color',original&&style.material==='original'?'墙体调色':'墙体颜色',
        ['#FFFFFF','#D6CDB9','#A99077','#AA644B','#718583','#4F647A','#3F454E'],style)+
        (original?'':colors('accent','线脚与雨棚',['#D7DBDD','#BA9464','#D3954C','#B45441','#607F84','#344553','#242B33'],style))+
        '<button class="ce-text" data-action="reset-color">'+icon('reset',14)+'恢复材质默认色</button>')+
      (original?group(help('沿用原楼的玻璃、灯箱与招牌。共用 Trim 图集的墙板与窄边保留原纹理并一起调色。')+
        '<button class="ce-jump" data-set="mode" data-value="form"><span>改建楼层、门窗和转角</span>'+icon('next')+'</button>'):'');
  }
  function lotFields(){
    if(!base.cityLotId)return '';
    if(s.fit?.survey)return group(title('沿原体块建楼','<small>'+esc(base.cityLotId)+'</small>')+
      '<div class="ce-lot" id="ceLotDiagram"></div>'+help('原轮廓约束，虚线为推算地界。可在原生面板调整楼层、门窗和屋顶。'));
    const current=getLot(base.cityLotId);
    const relink=current && s.fit ?
      '<button class="ce-text" data-action="refit" title="按当前地界和朝向更新楼体">'+icon('reset',13)+'重新贴合</button>':'';
    const choices=current || s.fit ? buttonSet('footprint',{lot:'沿地界',free:'自由体量'},s.fit?'lot':'free'):'';
    return group(title('地块轮廓',relink)+choices+
      (s.fit?'<div class="ce-lot" id="ceLotDiagram"></div>'+num('setbackCm','四周退距'):'')+
      (!current?help('原地块已变更，保留当前楼体和位置。'):
        s.fit?'':help('沿地界可自动匹配临街斜边和圆角。')));
  }
  function updateLotDiagram(){
    const el=$('ceLotDiagram');
    if(!s.fit||!el)return;
    const site=F.lots.frame(s.fit),src=s.fit.sourceCm;
    const xs=src.map(p=>p[0]),ys=src.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const k=Math.min(125/(x1-x0),83/(y1-y0));
    const point=([x,y])=>[round(71+k*(x-(x0+x1)/2)),round(48-k*(y-(y0+y1)/2))].join(',');
    const local=p=>point(p.map((x,i)=>x+site.center[i]));
    const e=site.edge;
    el.innerHTML='<svg viewBox="0 0 142 96" role="img" aria-label="虚线为地界，黄色为建筑，黑线为临街面">'+
      '<polygon points="'+src.map(point).join(' ')+'" fill="none" stroke="#60686c" stroke-dasharray="3 2"/>'+
      '<polygon points="'+site.ring.map(local).join(' ')+'" fill="#ffe000" stroke="#31363a"/>'+
      '<polyline points="'+local(e.at(0,0))+' '+local(e.at(e.len,0))+'" stroke="#17191b" stroke-width="4"/></svg>'+
      '<div><small>建筑占地</small><b>'+site.areaM2.toFixed(1)+' m²</b><small>临街面 '+(e.len/100).toFixed(2)+' m</small></div>';
  }
  function priorityFields(original=false){
    const p=s.params,k=p.priority||'P3';
    const levels={P1:'P1 重点',P2:'P2 定制',P3:'P3 通用'};
    const detail={P1:'重点楼可进入大堂或商铺，回传体块后可指定开放楼层、楼梯和电梯。',
      P2:'可逐面定制立面、窗景和屋顶，首层以展示为主。',P3:'共享标准立面、门窗和饰面，适合批量铺设。'};
    let html=title('建筑分级','<small>PRIORITY</small>')+buttonSet('priority',levels,k);
    if(k==='P1'&&exchange){
      if(original)return group(html+help('导入体块后进入参数改建，也可以直接切换至「参数改建」调整各立面和屋顶。写入时备份原件。'))+exchange.panel(s,getLot(base.cityLotId),base);
      html+='<button id="ceMassGo" class="ce-jump" data-set="tab" data-value="mass"><span>'+
        (s.mass?'体块设计　·　'+s.mass.tiers.length+' 个高度段':'导出用地 / 回传体块')+'</span>'+icon('next')+'</button>';
    }
    if(original)return group(html+help('进入「参数改建」后，可在 P1、P2 上逐面调整立面和屋顶。写入时保留原件备份。'));
    html+=help(detail[k]);
    if(k==='P1'){
      html+=title('首层空间')+option('interior',{lobby:'可进大堂',shop:'可进商铺',facade:'重点门面'});
      if(p.interior!=='facade')html+='<button type="button" class="ce-text" id="cePeek" data-action="first-floor">'+
        (view.cut===1?'返回整栋':'查看首层')+'</button>'+help('入口留净空，首层窗后保留真实室内。');
    }
    html+=quickSign();
    return '<div class="ce-priority" data-grade="'+k+'">'+group(html)+'</div>';
  }
  function quickSign(){
    const p=s.params;
    if(s.mode==='original'||s.detail?.mode==='complete'||!['P1','P2'].includes(p.priority))return '';
    let html=title('专属标识')+option('signType',{none:'无',fascia:'横招',blade:'竖招',billboard:'广告牌'});
    if(p.signType!=='none')html+='<label class="ce-name ce-sign-name">招牌文字<input type="text" autocomplete="off" maxlength="10" aria-label="招牌文字" data-key="signText" value="'+esc(p.signText)+'"></label>'+
      num('signWidthCm','招牌尺寸')+help('支持汉字、英文字母、数字和空格，最多 10 字。实际尺寸随门面净宽调整。');
    return html;
  }
  function body(){
    return group('<label class="ce-name">建筑名称<input type="text" aria-label="建筑名称" data-key="name" maxlength="42" value="'+esc(s.name)+'"></label>'+
      title('建筑用途')+option('use',useNames)+
      help({mixed:'首层橱窗与店招，上层居住空间。',shop:'首层陈列橱窗，沿街入口灯带与层间招牌。',office:'深门框入口与水平分缝。',home:'住宅入口、门牌与壁灯。'}[s.params.use]))+
      priorityFields()+'<button class="ce-jump" data-set="tab" data-value="volume"><span>调整体量与楼层</span>'+icon('next')+'</button>'+
      (s.mass||author?'':locationFields());
  }
  function volume(){
    if(author)return (editableEnvelope()?envelopeEditor.zones():'')+group(title('楼层设置')+
      (base.frontage.detail?.p1?help('P1 导入体块按原层数装配。需调整层数时，请先到街区解除体块。'):sliders('floors'))+
      help('沿用街区轮廓和位置，层高 3.3 米。门窗、材质与屋顶可单独编辑。'));
    return (editableEnvelope()?envelopeEditor.zones():'')+(s.mass?group(title('草图标高','<small>'+s.params.floors+' F</small>')+
        help('体块控制外轮廓与退台。可在门窗、饰面和首层空间中继续调整。进入体块设计可查看每段标高。')):
      lotFields()+group(title('主体尺寸','<small>米</small>')+(s.fit?sliders('total'):sliders('widthCm','depthCm','total'))+
        help('总高含女儿墙。改变总高时，楼层数与层高联动。'))+
      group(title('楼层设置')+sliders('floors','groundCm','floorCm','parapetCm')));
  }
  function roofControls(){
    if(author)return editableEnvelope()?envelopeEditor.panel():group(help('在建筑信息中选择 P1 或 P2 后可布置设备层与屋顶花园。'));
    const p=s.pitchRoof,mode=p&&!s.envelope?.roof?'slope':'flat';
    const box=group(title('屋面形态')+buttonSet('roofForm',{flat:'平屋面',slope:'多坡屋面'},mode)+
      (mode==='slope'?'<div class="bpRoof"><label>坡度 / °<input id="pitchAngle" type="number" min="5" max="65" value="'+p.angle+'"></label>'+
        '<label>内偏上限 / 米<input id="pitchRun" type="number" min="0.1" max="150" step="0.1" value="'+p.insetCm/100+'"></label></div>'+
        help('默认每栋独立。多选楼栋可合并屋顶。合并组同步调坡，改变檐高分开后须重新合并。')+
        '<p id="pitchInfo" class="ce-help"></p>':help('屋顶花园与设备层使用平整平台。')));
    return box+(editableEnvelope()&&mode==='flat'?envelopeEditor.panel():'');
  }
  let roofTicket=0;
  function groupRoof(c){
    const ids=members[0]?.roofMesh?.members||[];
    if(!c.pitchRoof||!ids.length||same(initial.pitchRoof,s.pitchRoof))return [];
    return ids.filter(id=>id!==c.id).map(id=>{
      const v=objects.get(id);
      if(!v||v.locked)throw Error('共顶关联楼已锁定或缺失，请检查 '+id);
      return {...v,pitchRoof:{...c.pitchRoof},...(v.blockHouse?{blockHouse:{...v.blockHouse,manual:true,manualRoof:true}}:{})};
    });
  }
  async function roofPreview(target,show,model){
    const ticket=++roofTicket;
    if(!s.pitchRoof||s.envelope?.roof||s.mode!=='form')return;
    try{
      const c=R.compose(base,members,s,model,false),adjacent=groupRoof(c);
      const byId=new Map(arr().filter(v=>v.pitchRoof).map(v=>[v.id,v]));
      for(const v of [...adjacent,c])byId.set(v.id,v);
      const items=Array.from(byId.values(),v=>({id:v.id,kind:v.kind,positionCm:v.positionCm,elevationCm:v.elevationCm,
        sizeCm:v.sizeCm,yawDegrees:v.yawDegrees,cityForm:v.cityForm,cityLotFit:v.cityLotFit,cityMassing:v.cityMassing,
        pitchRoof:v.pitchRoof,roofGroup:v.roofGroup||v.roofMesh?.members||[],planFootprintsCm:v.planFootprintsCm}));
      const {meshes}=await api('roof-preview',{items});
      if(ticket!==roofTicket||!dialog.open||model!==modelResult)return;
      const ids=meshes[c.id]?.members||[];
      model.pitchTriangles=ids.flatMap(id=>{
        const from=byId.get(id),a=((from.yawDegrees||0)-(c.yawDegrees||0))*Math.PI/180;
        const d=-(c.yawDegrees||0)*Math.PI/180,x=from.positionCm[0]-c.positionCm[0],y=from.positionCm[1]-c.positionCm[1];
        return meshes[id].triangles.map(t=>t.map(([u,v,z])=>[x*Math.cos(d)-y*Math.sin(d)+u*Math.cos(a)-v*Math.sin(a),
          x*Math.sin(d)+y*Math.cos(d)+u*Math.sin(a)+v*Math.cos(a),z+(from.elevationCm??from.positionCm[2])-(c.elevationCm??c.positionCm[2])]));
      });
      dialog.dataset.roofMembers=String(ids.length);
      if($('pitchInfo'))$('pitchInfo').textContent=ids.length+' 栋 · '+ids.map(id=>byId.get(id).editorLabel||objects.get(id)?.editorLabel||c.editorLabel).join('、');
      view.load(model,target,show,lookup,buildings);
      view.draw?.();
    }catch(e){if(ticket===roofTicket&&dialog.open&&model===modelResult){overrideWarning=e.message;status();}}
  }
  function locationFields(){
    return s.fit?group(title('街区定位')+num('z',baseLabels.z,true)+help('位置和朝向跟随地块。切到自由体量可单独调整。')):
      group(title('街区定位','<button class="ce-text" data-action="turn">'+icon('reset',13)+'旋转 90°</button>')+
        '<div class="ce-coords">'+['x','y','z','yaw'].map(k=>num(k,baseLabels[k],true)).join('')+'</div>'+
        help('原点在主楼底面中心，0° 时正面朝向 −Y。'));
  }
  function facade(){
    return group(title('立面细节')+buttonSet('facadeFinish',{standard:'常规',street:'临街精修'},s.params.facadeFinish||'standard')+
      help('精修近街窗框、分缝、勒脚和檐下。工作台为实时预览，实际材质以 UE 为准。'))+
      group(title('开窗风格')+option('window',{grid:'方格窗',ribbon:'横带窗',curtain:'幕墙',tall:'竖长窗',solid:'实墙'},true)+
      (s.params.window==='solid'?help('关闭主体窗洞，保留出入口。'):
        sliders('bays','windowRatio','sillCm','windowHeightCm')+
        (['shop','mixed'].includes(s.params.use)&&s.params.floors>1?help('多层商业首层使用挑高橱窗，尺寸参数调整标准层。'):'')))+
      (s.params.window==='solid'?'':group(title('夜景视差窗')+num('nightPercent','亮窗比例')+
        help('按独立窗格点亮，优先照亮门侧中庭。0% 关闭全部窗景。')))+
      (editableEnvelope()&&s.params.floors>1?envelopeEditor.openings():'')+
      group(title('临街入口')+sliders('entryWidthCm','entryOffsetCm')+
        '<label class="ce-switch"><input type="checkbox" data-key="canopy" '+(s.params.canopy?'checked':'')+'>设置入口雨棚</label>'+
        help(s.fit||s.mass?'入口沿临街面移动，正值向右。':'入口偏移以面宽中心为零，正值向右。'))+
      (s.mass?'':group(title('内收空间')+option('recess',{none:'无',balcony:'阳台',arcade:'过道',both:'两者'})+
        (s.params.recess!=='none'?sliders('recessCm'):'')+help('过道设在沿街首层，内收阳台从二层开始。')));
  }
  function mass(){
    const p=s.params;
    if(s.fit)return lotFields()+
      group(help('墙体、楼板和屋顶共用地块轮廓。切换到自由体量后，可以自定义转角和附楼。')+
        '<button class="ce-jump" data-set="tab" data-value="facade"><span>设置内收阳台或过道</span>'+icon('next')+'</button>');
    return group(title('建筑转角')+option('corner',{square:'直角',chamfer:'倒角',round:'圆弧'},true)+
      (p.corner==='square'?help('主体四边保留直角。'):title('作用范围')+option('corners',{left:'前左',right:'前右',front:'正面两角',all:'四角'})+
        num('radiusCm',p.corner==='chamfer'?'切角边长':'转角半径')+help('以正立面视角区分左右。切角尺寸自动为入口留出净宽。')))+
      group(title('附属建筑')+option('annex',{none:'无',left:'左侧',right:'右侧',back:'后侧'})+
        (p.annex==='none'?help('可在主楼侧面或背面加建相连附楼。'):sliders('annexWidthCm','annexDepthCm','annexFloors')+
          help('附楼与主楼共用层高，设连通门。切到俯视并选择首层可检查过道。')))+
      group('<button class="ce-jump" data-set="tab" data-value="facade"><span>设置内收阳台或过道</span>'+icon('next')+'</button>');
  }
  function renderFields(){
    const original=s.mode==='original';
    $('ceMode').innerHTML=base.source==='rain'?buttonSet('mode',{original:'原楼饰面',form:'参数改建'},s.mode):
      '<div class="ce-mode-title">'+icon('block')+(author?'建筑修改':base.source==='new'?'新建参数建筑':base.source==='param'?'建筑参数':'白盒转建筑')+'</div>';
    const canExchange=s.params.priority==='P1'&&exchange;
    const complete=s.detail?.mode==='complete';
    const canAccess=!original&&s.mass&&accessEditor&&!complete;
    if(tab==='access'&&!canAccess)tab='body';
    if(tab==='plan'&&(original||complete||!planEditor))tab=original?'style':'body';
    if(complete&&!['mass','body','ads'].includes(tab))tab='mass';
    const custom=editableEnvelope();
    if(!custom&&tab==='skin')tab=original?'style':'body';
    if(view?.roofFocus&&tab!=='roof'||view?.faceFocus&&tab!=='skin'&&tab!=='facade')camera('orbit');
    const tabs=original?{style:'建筑与饰面'}:complete?{body:'建筑定位',mass:'精模回传'}:
      {body:'建筑信息',volume:'体量',style:'饰面',facade:'门窗',mass:canExchange?'体块设计':'转角与附楼',...(custom?{skin:'立面'}:{}),roof:'屋顶',...(planEditor?{plan:'室内'}:{}),...(canAccess?{access:'通行'}:{})};
    if(ads)tabs.ads='广告';
    if(author)delete tabs.mass;
    const groups=[['基础',['body']],['形体',['volume','mass']],['外观',['style','facade','skin','roof']],
      ['内部',['plan','access']],['附属',['ads']]];
    const groupName=groups.find(([,keys])=>keys.includes(tab))?.[0]||'基础';
    $('ceTabs').innerHTML=groups.map(([label,keys])=>{
      const items=keys.filter(k=>tabs[k]);
      if(!items.length)return '';
      return '<div class="ce-category"><b>'+label+'</b><div>'+items.map(k=>
        '<button data-set="tab" data-value="'+k+'" aria-pressed="'+(tab===k)+'">'+tabs[k]+'</button>').join('')+'</div></div>';
    }).join('');
    const page=tabs[tab]||tabs.body||tabs.style;
    $('ceSection').dataset.page=page;
    $('ceSection').innerHTML='<b>'+groupName+'</b><span>›</span>'+page;
    $('ceWork').textContent=author?'场景精修':groupName==='内部'?'室内设计':'建筑设计';
    $('ceScope').textContent=(view.cut?' / '+view.cut+' 层':'')+' / '+page;
    const el=$('ceFields');
    const lastScroll=el.scrollTop;
    const index=s.mode+'-'+tab;
    const saved=members[0]?.citySource?.length;
    const alert=!original&&base.source!=='param'&&base.source!=='new'?
      '<div class="ce-alert">'+icon('info',15)+'<span>按原楼轮廓重新装配，定制细节会被替换。原件随草案备份。</span></div>':'';
    const notes=base.notes?.length?'<details class="ce-notes"><summary>原楼信息</summary>'+
        base.notes.map(t=>'<p>'+esc(t)+'</p>').join('')+'<p>'+esc(base.anchorId)+'</p></details>':'';
    const accessJump=canAccess&&(tab==='body'||tab==='mass')?'<button class="ca-jump" id="ceAccessGo" data-set="tab" data-value="access"><span>开放楼层 · 布置楼梯和电梯</span><b>↗</b></button>':'';
    const placed=complete&&tab==='body'?group(title('街区定位')+(base.cityLotId?help('定位跟随地块，调整模型偏移请进入精模回传。'):
      '<div class="ce-coords">'+['x','y','z','yaw'].map(k=>num(k,baseLabels[k],true)).join('')+'</div>')+
      help('完整模型使用自身楼板和空间。需要参数化通行楼层时，保留 MASS 层并单独回传细部。'))+CityDetail.summary(s):'';
    el.innerHTML=alert+accessJump+(tab==='ads'?ads.panel(quickSign()?group(quickSign()):''):original?priorityFields(true)+surfaces(true):placed?placed:tab==='plan'?planEditor.panel():tab==='access'?accessEditor.renderPanel():tab==='body'?body():tab==='volume'?volume():tab==='style'?surfaces(false):
      tab==='facade'?facade():tab==='roof'?roofControls():tab==='skin'?envelopeEditor.panel():(canExchange?exchange.panel(s,getLot(base.cityLotId),base):'')+(s.mass?'':mass()))+
      (saved?'<button class="ce-restore" id="ceRestore" data-action="restore">'+icon('reset',15)+'恢复改建前原楼 · '+saved+' 件</button>':'')+notes;
    if(el.dataset.scope===index)el.scrollTop=lastScroll;
    else {
      el.scrollTop=0;
      if(matchMedia('(prefers-reduced-motion: no-preference)').matches)
        el.animate([{opacity:.66,translate:'6px 0'},{opacity:1,translate:'0 0'}],{duration:135,easing:'ease-out'});
    }
    el.dataset.scope=index;
    exchange?.bind();
    accessEditor?.bind();
    planEditor?.bind();
    ads?.bind();
    envelopeEditor.bind();
    if($('pitchAngle')){
      $('pitchAngle').onchange=e=>change(()=>{s.pitchRoof.angle=Math.max(5,Math.min(65,+e.target.value));},null,true);
      $('pitchRun').onchange=e=>change(()=>{s.pitchRoof.insetCm=Math.max(10,Math.min(15000,+e.target.value*100));},null,true);
      $('pitchInfo').textContent=(members[0]?.roofMesh?.members.length||1)+' 栋 · '+(members[0]?.roofMesh?.members||[]).map(id=>objects.get(id)?.editorLabel||id).join('、');
    }
    if(facadeAI)facadeAI.bind();
    CityPBR.swatches(el);
    syncFields();
  }
  function syncFields(force=false){
    const p=s.params,style=s.mode==='original'?s.paint:s.style;
    updateLotDiagram();
    envelopeEditor.sync(force);
    for(const el of $('ceFields').querySelectorAll('[data-key]')){
      const key=el.dataset.key;
      if(key==='name'||key==='canopy')continue;
      if(key==='signText'){if(force||el!==document.activeElement)el.value=p.signText;continue;}
      if(key==='color'||key==='accent'){
        el.value=style[key];el.nextElementSibling.textContent=style[key].toUpperCase();continue;
      }
      const value=key==='setbackCm'?cmToM(s.fit.setbackCm):key==='total'?cmToM(R.height(p)):['x','y','z'].includes(key)?cmToM(s.positionCm['xyz'.indexOf(key)]):
        key==='yaw'?s.yawDegrees:key==='nightPercent'?s.nightPercent:key==='windowRatio'?round(p[key]*100):key.endsWith('Cm')?cmToM(p[key]):p[key];
      if(key==='setbackCm')el.max=F.lots.limit(s.fit.sourceCm)/100;
      if(el.type==='range'){
        let [min,max]=ranges[key];
        if(key==='setbackCm')max=Number(el.max);
        if(key==='total'){min=cmToM(260+p.parapetCm);max=cmToM(850+39*600+p.parapetCm);}
        if(['radiusCm','annexWidthCm','annexFloors','recessCm','bays','windowHeightCm','entryWidthCm','entryOffsetCm'].includes(key))
          max=F.normalize({...p,[key]:100000},s.fit,s.mass)[key]/(key.endsWith('Cm')?100:1);
        if(key==='entryOffsetCm')min=F.normalize({...p,entryOffsetCm:-100000},s.fit,s.mass).entryOffsetCm/100;
        if(author&&key==='bays')max=Math.min(6,max);
        el.min=min;el.max=max;
        el.style.setProperty('--fill',clamp((value-min)/(max-min||1)*100,0,100)+'%');
      }
      if(el!==document.activeElement || force || el.type==='range')el.value=value;
      el.disabled=key==='floorCm'&&p.floors===1||key==='setbackCm'&&Number(el.max)===0;
    }
    for(const swatch of $('ceFields').querySelectorAll('.ce-swatch'))
      swatch.setAttribute('aria-pressed',String(swatch.dataset.value===style[swatch.dataset.set].toUpperCase()));
  }
  function fieldInput(e){
    const el=e.target,k=el.dataset.key;
    if(!k)return;
    let value=el.type==='number'||el.type==='range'?el.valueAsNumber:el.value;
    if(author&&(k==='bays'||k==='floors'))value=clamp(value,1,k==='bays'?6:12);
    if(typeof value==='number'&&!Number.isFinite(value))return;
    change(()=>{
      if(k==='name')s.name=value;
      else if(k==='signText')s.params=F.normalize({...s.params,signText:value},s.fit,s.mass);
      else if(k==='canopy')s.params.canopy=el.checked;
      else if(k==='color'||k==='accent')(s.mode==='original'?s.paint:s.style)[k]=value.toUpperCase();
      else if(k==='nightPercent'){s.nightPercent=clamp(Math.round(value),0,100);view.night=true;}
      else if(k==='total')s.params=F.normalize(R.total(el.editBase||s.params,value*100),s.fit);
      else if(k==='setbackCm')R.retreat(s,value*100,Number(el.max)*100);
      else if(k==='yaw')s.yawDegrees=clamp(value,-360,360);
      else if(['x','y','z'].includes(k))s.positionCm['xyz'.indexOf(k)]=round(clamp(value,-10000,10000)*100);
      else s.params=F.normalize({...(el.editBase||s.params),[k]:k==='windowRatio'?value/100:k.endsWith('Cm')?value*100:value},s.fit,s.mass);
    },k);
  }
  function click(e){
    if(busy)return;
    const el=e.target.closest('button');
    if(!el)return;
    const {set,value,action}=el.dataset;
    if(el.dataset.mf){
      view.cut=+el.dataset.mf;$('ceFloor').value=String(view.cut);camera('plan');return;
    }
    if(action==='first-floor'){
      view.cut=view.cut===1?0:1;
      $('ceFloor').value=String(view.cut);
      camera(view.cut?'plan':'orbit');
      return;
    }
    if(action==='restore'){save(true);return;}
    if(set==='roofForm'){
      change(()=>{
        delete s.params.periodRoof;
        if(value==='flat')delete s.pitchRoof;
        else{
          if(s.envelope?.roof)throw Error('请先撤下屋顶花园或设备层，再生成坡屋面。');
          s.params.parapetCm=0;s.pitchRoof={angle:28,insetCm:15000};
        }
      },null,true);
      return;
    }
    if(set==='tab'){
      dialog.classList.remove('ce-menu-open');
      if(facadeAI&&tab==='style'&&value!=='style'){facadeAI.cancel();facadeAI.clearNote();}
      if(value==='plan'){openPlan();return;}
      if(value==='access'){openAccess();return;}
      if(tab==='plan'){planEditor.reset();view.cut=0;$('ceFloor').value='0';camera('orbit');}
      if(tab==='access'){accessEditor.reset();view.cut=0;$('ceFloor').value='0';camera('orbit');}
      if(value==='ads'){view.cut=0;$('ceFloor').value='0';}
      tab=value;renderFields();render();
      if(tab==='skin'||tab==='roof')envelopeEditor.look();return;
    }
    if(!set&&!action)return;
    if(set==='priority'&&s.mass&&value!=='P1'&&!confirm('切换等级会解除 P1 体块约束，移除附属的立面、屋顶和室内设置，恢复参数轮廓。可撤销，继续吗？'))return;
    if(set==='priority'&&value==='P3'&&s.envelope&&!s.mass&&!confirm('P3 使用通用立面和屋顶。清除当前自定义设置？可撤销。'))return;
    if(set==='interior'&&value==='facade'&&(s.access?.cores?.length||s.plan)&&!confirm('封闭首层入口将移除通行与室内分隔。可撤销。继续吗？'))return;
    if(set==='priority'&&!s.mass&&s.plan&&value!=='P1'&&!confirm('降级将移除室内分隔，可撤销。继续吗？'))return;
    change(()=>{
      const style=s.mode==='original'?s.paint:s.style;
      if(set==='footprint'||action==='refit'){
        if(value==='free'){delete s.fit;return;}
        if(value==='lot'&&s.fit)return;
        const lot=getLot(base.cityLotId);
        if(!lot)throw Error('原地块已变化，请重新选取。');
        R.applyFit(s,lot,s.fit?.setbackCm);
      }else if(action==='turn')s.yawDegrees=(s.yawDegrees+90+540)%360-180;
      else if(action==='reset-color')Object.assign(style,R.style(style.material));
      else if(set==='mode'){
        if(s.mode===value)return;
        if(value==='original'&&s.mass){s=clone(initial);tab='style';return;}
        s.mode=value;tab=value==='form'?'body':'style';
        if(s.mode==='form' && s.paint.material!=='original' && same(s.style,initial.style))s.style={...s.paint};
      }else if(set==='material'){
        if(style.material!==value){style.material=value;style.color=R.finishes[value][1];}
      }else if(set==='color'||set==='accent')style[set]=value;
      else if(set){
        if(set==='priority'&&s.mass&&value!=='P1')releaseMass();
        if(set==='priority'&&value==='P3')delete s.envelope;
        if(set==='priority'&&value!=='P1'||set==='interior'&&value==='facade')delete s.plan;
        if(set==='interior'&&s.access&&(value==='facade'||s.params.interior==='facade'))delete s.access;
        const next={...s.params,[set]:value};
        if(set==='priority'&&value==='P2'&&s.params.priority!=='P2'&&next.signType==='none')delete next.signType;
        s.params=F.normalize(next,s.fit,s.mass);
      }
    },null,true);
  }

  // 本地每帧更新。UE 只收最新参数，上一笔未完成时合并改动，静止时只续期。
  let liveNote='',liveError=false;
  const trial=author?null:CityTrial(()=>({ids:base.ids,
    ...(ads?{adPreview:CityTrial.ads(base.anchorId,ads.preview(view.b))}:{}),
    ...(s.mode==='original'?{style:s.paint}:
    {building:R.compose(base,members,s,modelResult,false)})}),(text,error)=>{
      liveNote=text;liveError=error;status();
    });
  function stopLive(unloading=false){
    liveNote='';liveError=false;
    return trial?.stop(unloading);
  }
  function startLive(){if(!busy)trial.start(draftKey,revision);}

  if(author){
    ranges.floors[1]=12;ranges.bays[1]=6;
    author.mount(({target,neighbors})=>{
      buildings=[target,...neighbors];
      open(target);
      if(overrideWarning)throw Error(overrideWarning);
      return modelResult;
    });
    return;
  }
  window.CityEditor=Object.freeze({openLot,pick,setPick,pickPoint,update,retire,whole,gradeMap,
    openAds:(key,sign)=>{
      refresh();const b=byAnchor.get(key)||byMember.get(key);
      if(!b||!ads||pending||dialog.open)return false;
      open(b);tab='ads';ads.reset(sign);renderFields();render();return true;
    },
    list:()=>buildings,owner:id=>byMember.get(id),
    openByAnchor:(key,page)=>{const item=byAnchor.get(key);if(item)openSection(item,page);},
    newBuilding:page=>openSection(create(),page)});
  function openSection(item,page){
    open(item);
    if(!page||!dialog.open||base!==item||page===tab)return;
    const node=Array.from($('ceTabs').querySelectorAll('button')).find(b=>b.dataset.value===page);
    if(node)node.click();
  }
  $('cityOpen').onclick=()=>open();
  $('cityPick').onclick=()=>setPick(!picking);
  function drill(e){
    if(tool!=='pick'||pending||e.button!==0||e.altKey||e.shiftKey)return;
    const b=byMember.get(selection[0]);
    if(b){abort();open(b);}
  }
  plan.addEventListener('dblclick',drill);
  model.addEventListener('dblclick',drill);
  $('tree').addEventListener('dblclick',e=>{if(e.target.closest('button[data-key]'))drill(e);});
  update();
})();
