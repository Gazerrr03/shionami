/* 标线识别只读取几何和登记表。自动识别不会新增或拆分物件，人工改类写入原件自身。 */
(()=>{
  'use strict';
  const types={arrow:'导向箭头',stop:'停止线',zebra:'人行横道',center:'中心线',edge:'边缘线',lane:'车道线',other:'其他标识'};
  const built={zebra:'zebra',zebraDiagonal:'zebra',solid:'lane',dash:'lane',yellow:'center',arrow:'arrow',edge:'edge',stop:'stop'};
  const storageKey='liveLayout.markingRecognition.v1';
  let preferences={enabled:true,threshold:.78};
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(typeof saved?.enabled==='boolean'&&Number.isFinite(saved.threshold)&&saved.threshold>=0&&saved.threshold<=1)
      preferences={enabled:saved.enabled,threshold:saved.threshold};
  }catch{}
  const settings=()=>({...preferences});
  const labels=[
    ['zebra',/人行横道|斑马线|zebra|cross[ _-]?walk|pedestrian[ _-]?crossing/i],
    ['arrow',/箭头|\barrows?\b|direction[ _-]?arrow/i],
    ['stop',/停[止车]线|\bstop(?:[ _-]?(?:line|bar))?\b/i],
    ['edge',/边缘线|路边线|\bedge[ _-]?line/i],
    ['center',/中心线|分隔线|双黄线|黄线|\bcent(?:er|re)[ _-]?line|\byellow[ _-]?(?:line|stripe)/i],
    ['lane',/车道线|车道实线|车道虚线|划线|虚线|实线|\blane[ _-]?(?:line|stripe|mark)|\bdash(?:ed)?\b/i],
    ['other',/道钉|慢行警示|禁停区|交通标识|地面标识|反光钉|\bstud\b/i]
  ];

  // 在第一个最长边的坐标系量宽，斜铺矩形不使用轴对齐包围盒的长宽比。
  function dimensions(feature,cmPerUnit){
    if(Array.isArray(feature.sizeCm)){
      const [x,y]=feature.sizeCm;
      return [Math.max(x,y),Math.min(x,y),true];
    }
    const pts=feature.points;
    if(!Array.isArray(pts)||pts.length<2||!(cmPerUnit>0)||!Number.isFinite(cmPerUnit))return [0,0,false];
    let max=0,u=0,v=0;
    for(let i=0;i<pts.length;i++){
      const p=pts[i],q=pts[i-1];
      if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1]))return [0,0,false];
      if(!q)continue;
      const x=p[0]-q[0],y=p[1]-q[1],d=Math.hypot(x,y);
      if(d>max){max=d;u=x/d;v=y/d;}
    }
    let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
    for(const [x,y] of pts){
      const t=x*u+y*v,h=y*u-x*v;
      a=Math.min(a,t);b=Math.max(b,t);c=Math.min(c,h);d=Math.max(d,h);
    }
    return [Math.max(b-a,d-c)*cmPerUnit,Math.min(b-a,d-c)*cmPerUnit,pts.length>=4];
  }

  function classifyFeature(f,cmPerUnit=1,options=settings()){
    const threshold=Number.isFinite(options?.threshold)?options.threshold:.78;
    const guess=(type,confidence)=>({type,confidence,matched:options?.enabled!==false&&type!=='unknown'&&confidence>=threshold});
    const no=()=>guess('unknown',0);
    if(!f||typeof f!=='object'||f.collision===true||f.sizeCm?.[2]>5||
       (f.kind&&!['box','asset_mesh','line','polyline','polygon','path'].includes(String(f.kind).toLowerCase())))return no();
    const text=[f.id,f.name,f.layer,f.editorGroup,f.editorLabel,f.assetPath].filter(Boolean).join(' ').replace(/[_/.-]/g,' ');
    if(/墙|立面|隔断|幕墙|门窗|楼板|护栏|柱|楼梯|\b(walls?|facade|architecture|building|window|door|floor|column|railing|furniture|stairs?)\b/i.test(text))return no();
    const marking=/标线|地面交通|车道标|道路标识|\b(mark(?:s|ing|ings)?|stripe|paint|roadmark(?:ing)?s?)\b/i.test(text);
    const [length,width,flat]=dimensions(f,cmPerUnit);
    if(!Number.isFinite(length)||!Number.isFinite(width)||length<5)return no();
    for(const [kind,pattern] of labels)if(pattern.test(text)){
      if(kind==='center'&&!marking&&(/道路中心线|road[ ]+cent(?:er|re)|\bcent(?:er|re)[ ]?line/i.test(text)||!flat))return no();
      return guess(kind,marking?.99:.94);
    }
    if(f.curved||(!marking&&/\b(main|cross|road|boulevard|avenue|arc|centerline)\b/i.test(text)))return no();
    if(flat&&width>=7&&width<=25&&length>=90&&length/width>=5)
      return guess('lane',marking?.93:(Math.abs(length-300)<=10&&width>=10&&width<=16?.8:.62));
    if(flat&&width>=26&&width<=65&&length>=180&&length<=1800&&length/width>=4)
      return guess('stop',marking?.83:.56);
    return marking?guess('other',.65):no();
  }

  function transform(row,host,base){
    if(!base)return row.component;
    const angle=((host.yawDegrees||0)-(base.yawDegrees||0))*Math.PI/180;
    const sx=host.sizeCm[0]/base.sizeCm[0],sy=host.sizeCm[1]/base.sizeCm[1];
    const x=(row.positionCm[0]-base.positionCm[0])*sx,y=(row.positionCm[1]-base.positionCm[1])*sy;
    return {...row.component,positionCm:[host.positionCm[0]+x*Math.cos(angle)-y*Math.sin(angle),
      host.positionCm[1]+x*Math.sin(angle)+y*Math.cos(angle),host.positionCm[2]+row.positionCm[2]-base.positionCm[2]],
      sizeCm:[row.sizeCm[0]*sx,row.sizeCm[1]*sy,1],yawDegrees:row.yawDegrees+angle*180/Math.PI};
  }

  function scan(items,library=[],options=settings(),bases=new Map()){
    const rows=[],hosts=new Map(),known=new Map(),pieces=new Set();
    for(const m of library){
      known.set(m.id,m);known.set(m.component.assetPath,m);
      if(!hosts.has(m.hostId))hosts.set(m.hostId,[]);
      hosts.get(m.hostId).push(m);
    }
    for(const c of items){
      if(c.generatedBy==='street'){
        if(c.role!=='marking')continue;
        const type=c.streetPart||'other';
        const id=type==='arrow'?c.id.replace(/\/(left|right|shaft)$/,''):c.id;
        if(pieces.has(id))continue;
        pieces.add(id);
        rows.push({type,id,owner:c.id,shape:c,source:'规则',confidence:1});continue;
      }
      const ref=c.rainSourceId||c.id,group=hosts.get(ref),single=known.get(ref)||known.get(c.assetPath);
      if(group||single){
        for(const m of group||[single])rows.push({id:m.id,owner:c.id,source:group?'原街':'原件',name:m.name,
          type:built[m.category]||'other',shape:group?transform(m,c,bases.get(ref)):c,confidence:1});
        continue;
      }
      if(c.id.startsWith('rain/')||c.kind==='line'||(c.kind!=='box'&&c.kind!=='asset_mesh')||c.sizeCm?.[2]>5||c.collision===true)continue;
      const predicted=classifyFeature(c,1,options);
      const manual=c.trafficMarking==='none'||Object.hasOwn(types,c.trafficMarking);
      if(!manual&&(!options.enabled||predicted.type==='unknown'))continue;
      rows.push({id:c.id,owner:c.id,shape:c,source:manual?'人工':predicted.matched?'识别':'待核',
        type:manual?c.trafficMarking:predicted.type,confidence:manual?1:predicted.confidence,custom:true});
    }
    return rows;
  }

  function controls(rules,expanded){
    const rows=['arrow','stop','zebra','center','lane','edge'].map(key=>{
      const row=rules.markingStyle?.[key],n=Number.isFinite(row?.scale)?Math.round(100*row.scale):100;
      return '<div><label><input type="checkbox" data-mark="'+key+'" '+((row?.enabled??(key!=='arrow'))?'checked':'')+'>'+types[key]+
        '</label><input type="number" min="50" max="200" step="1" data-mark="'+key+'" value="'+n+'" aria-label="'+types[key]+'尺度百分比">%</div>';
    });
    const sides=[['inherit','保留各街原方向'],['right','靠右通行'],['left','靠左通行']]
      .map(([value,label])=>'<option value="'+value+'" '+(rules.trafficSide===value?'selected':'')+'>'+label+'</option>');
    return '<details id="markingStyle" '+(expanded?'open':'')+'><summary>标线生成 · 全路网</summary>'+
      '<label>交通方向<select id="markDirection">'+sides.join('')+'</select></label><fieldset '+
      (rules.markings===false?'disabled':'')+'>'+rows.join('')+
      '<small>调整线宽、横道宽度或箭头大小。窄路、短路会自动限幅。</small></fieldset></details>';
  }

  if(typeof module!=='undefined'&&module.exports){module.exports={settings,classifyFeature,scan,controls};return;}
  window.StreetMarkings=Object.freeze({settings,classifyFeature,scan,controls});

  const panel=document.createElement('details');panel.id='streetRecognition';
  panel.innerHTML='<summary>地面标识 <small>MARKINGS</small></summary>'+
    '<label><input type="checkbox" id="markAuto">自动识别标线</label>'+
    '<label>识别阈值 <input type="range" id="markThreshold" min="0" max="100" step="1"><output id="markValue"></output></label>'+
    '<p id="markCount" role="status"></p><div class="markRow"><select id="markSource" aria-label="标识来源">'+
    '<option value="">全部场景</option><option>原街</option><option>原件</option><option>规则</option>'+
    '<option>识别</option><option>待核</option><option>人工</option></select><select id="markType" aria-label="标识类型"></select></div>'+
    '<select id="markItems" size="5" aria-label="场景地面标识"></select><p id="markDetail"></p>'+
    '<div class="markRow"><button id="markLocate" type="button">选中定位</button><select id="markManual" aria-label="人工改类"></select></div>'+
    '<small>只识别已有标识。改类仅标注自定义件，不会新增几何体。</small>';
  $('streetHint').before(panel);
  const auto=$('markAuto'),threshold=$('markThreshold'),list=$('markItems'),manual=$('markManual');
  const filter=$('markType'),source=$('markSource'),locate=$('markLocate');
  auto.checked=preferences.enabled;threshold.value=String(Math.round(preferences.threshold*100));
  filter.add(new Option('全部类型',''));manual.add(new Option('自动分类',''));
  for(const [key,label] of Object.entries({...types,none:'排除标识'})){
    filter.add(new Option(label,key));manual.add(new Option(label,key));
  }
  let catalog=[],rows=[],filtered=[],revision=-1;
  const bases=new Map();
  const selected=()=>filtered[list.selectedIndex];
  const name=r=>r.name||types[r.type]||'排除标识';
  function details(){
    const row=selected();
    $('markDetail').textContent=row?row.id+' · '+Math.round(row.confidence*100)+'%':'无对应标识';
    locate.disabled=!row;manual.disabled=!row?.custom||!!row?.shape.locked;
    manual.value=row?.shape.trafficMarking||'';
  }
  function draw(){
    const prev=selected();
    filtered=rows.filter(r=>(!source.value||r.source===source.value)&&(!filter.value||r.type===filter.value));
    list.replaceChildren(...filtered.map((r,i)=>new Option(r.source+' · '+name(r)+'　'+r.id,i)));
    if(filtered.length)list.selectedIndex=Math.max(0,filtered.findIndex(r=>r.id===prev?.id&&r.owner===prev.owner));
    $('markCount').textContent='原库 '+catalog.length+' 组　场景 '+rows.filter(r=>r.type!=='none'&&r.source!=='待核').length+
      '　待核 '+rows.filter(r=>r.source==='待核').length;
    details();
  }
  function update(){
    if(!panel.open)return;
    revision=draft.revision;
    if(!catalog.length&&window.RainLibrary?.ready){
      catalog=RainLibrary.markings();
      for(const id of new Set(catalog.map(m=>m.hostId)))bases.set(id,RainLibrary.place(id)[0]);
    }
    threshold.disabled=!auto.checked;$('markValue').textContent=threshold.value+'%';
    rows=scan(arr(),catalog,preferences,bases);draw();
  }
  auto.onchange=threshold.oninput=()=>{
    preferences={enabled:auto.checked,threshold:Number(threshold.value)/100};
    try{localStorage.setItem(storageKey,JSON.stringify(preferences));}catch{}
    update();
  };
  source.onchange=filter.onchange=draw;list.onchange=details;
  manual.onchange=async()=>{
    const row=selected();if(!row?.custom||manual.disabled)return;
    const c={...row.shape};
    if(manual.value)c.trafficMarking=manual.value;else delete c.trafficMarking;
    try{await patch([c]);}catch(e){report(e);}finally{update();}
  };
  list.ondblclick=locate.onclick=()=>{
    const r=selected();if(!r||!objects.has(r.owner))return;
    $('level').value='all';select([r.owner]);
    if(!visible(objects.get(r.owner)))return note('请先显示该构件的图层。',true);
    if(r.source==='原街'){focusedIds=[];frame([r.shape],true);}
    else focusSelection([r.owner]);
    note(name(r)+' · '+r.id);
  };
  panel.ontoggle=async()=>{
    if(!panel.open)return;
    update();
    try{await window.RainWorkbench?.ready();update();}catch(e){report(e);}
  };
  window.addEventListener('rain-library-ready',update);
  new MutationObserver(()=>{if(panel.open&&draft.revision!==revision)update();})
    .observe(document.body,{attributes:true,attributeFilter:['data-painted']});
})();
