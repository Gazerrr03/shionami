/* 地块编辑只维护本地规则，服务校验通过后方可写入工作台草案。 */
(function(){
  'use strict';
  const panel=$('parcelPanel');
  if(!panel)return;
  panel.innerHTML=`
    <div class="pe-head"><b>地块编辑</b><small>PARCEL</small><button id="parcelExit">退出</button></div>
    <div class="pe-tabs">
      <button id="parcelSelect">选择与调整</button><button id="parcelDraw">手绘地块</button>
    </div>
    <p id="parcelHelp"></p>
    <div class="pe-actions"><button id="parcelFrame">全览</button><button id="parcelClear">取消选择</button></div>
    <div id="parcelSketch" hidden>
      <div class="pe-actions"><button id="parcelBack">撤回顶点</button><button id="parcelClose">闭合地块</button></div>
    </div>
    <div class="pe-card">
      <div><small id="parcelCounter"></small><strong id="parcelArea">—</strong></div>
      <span id="parcelInfo"></span>
    </div>
    <details id="paDesign"></details>
    <button id="parcelMerge" class="pe-wide">合并所选地块</button>
    <p id="parcelLevelTip" hidden></p>
    <div id="parcelTerrace" hidden>
      <h4>城市台地 <small id="parcelLevelMode"></small></h4>
      <div class="pe-levels" aria-live="polite">
        <span>台面标高</span><b id="parcelLevelNow"></b>
        <span>最高挡墙</span><b id="parcelWall"></b>
        <span id="parcelLinkLabel">衔接高差</span><b id="parcelRise"></b>
        <span>挖方 / 填方</span><b id="parcelVolume"></b>
      </div>
      <details id="parcelGradeDetails">
        <summary>各地块与临街衔接</summary>
        <div id="parcelGradeRows"></div>
      </details>
      <p id="parcelLevelHint" hidden></p>
      <div class="pe-height-input">
        <label for="parcelElevation">绝对标高 / 米</label>
        <input id="parcelElevation" type="number" step=".001" title="世界 Z 标高，允许负数。多选时预填第一块地的标高。">
        <button id="parcelUnify">设标高</button>
      </div>
      <div class="pe-height-input">
        <label for="parcelDelta">相对调整 / 米</label>
        <input id="parcelDelta" type="number" min=".001" step=".001" value="0.5">
        <button id="parcelLift" title="各地块从当前标高分别抬高">抬高</button>
        <button id="parcelDrop" title="各地块从当前标高分别降低">降低</button>
      </div>
      <button id="parcelAuto" class="pe-wide">恢复自动临街标高</button>
    </div>
    <div id="parcelShape" hidden>
      <h4>界边调整 <small>OFFSET</small></h4>
      <label>选中界边<select id="parcelEdge"></select></label>
      <label>垂直距离 / 米<input id="parcelDistance" type="number" value="1" min=".01" step="any" inputmode="decimal"></label>
      <div class="pe-actions">
        <button id="parcelExpand">向外扩建</button><button id="parcelShrink">向内缩进</button>
      </div>
    </div>
    <div class="pe-bottom">
      <p id="parcelNote" role="status"></p>
      <button id="parcelBuild" class="pe-wide">在此建楼</button>
      <button id="parcelMass" class="pe-wide" title="进入 P1 体块设计，导出本地块或按 3DM 草图试装">P1　导出用地 / 回传体块 ↗</button>
      <button id="parcelSave" class="pe-wide">写入草案</button>
    </div>`;
  let active=false,waiting=false,saving=false,mode='select',rules,initial,base,restore,result,temporary;
  let selected=[],edge=0,history=[],future=[],dragging,sketch=[],hover,snapTarget,panKey=false,display,stamp=0,previewVersion=0;
  let pendingError='',rejected=null;
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const along=(p,d,t)=>[p[0]+t*d[0],p[1]+t*d[1]];
  const area=ring=>ring.reduce((s,p,i)=>s+cross(ring.at(i-1),p),0)/2;
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const clean=p=>p.slice(0,2).map(v=>Math.round(v*1e5)/1e5);
  const metres=d=>(d/100).toFixed(2);
  const serial=i=>String(i+1).padStart(2,'0');
  const lotId=v=>typeof v==='string'?v:v?.id;
  const busy=()=>waiting||saving;
  // 操作只向末尾追加地界步骤。台地则每次更新标高映射，恢复自动时可能完全回到起点。
  const versionOf=r=>JSON.stringify([r.parcelEdits?.length||0,Object.entries(r.terraceLevels||{}).sort(),r.spaces||[]]);
  const dirty=()=>active&&versionOf(rules)!==initial;
  const stale=()=>draft.draftId!==base.draftId||draft.revision!==base.revision;
  const lots=()=>result?.lots||[];
  const find=id=>lots().find(l=>id===l.id);
  const one=()=>selected.length===1?find(selected[0]):null;
  const bound=l=>l&&(l.buildingId||arr().find(c=>c.cityLotId===l.id)?.id);
  const locked=l=>l&&(l.terrace?.locked||objects.get(bound(l))?.locked||arr().some(c=>c.cityLotId===l.id&&c.locked));
  const ring=l=>{
    if(l.polygonCm?.length){
      const p=l.polygonCm;
      return dist(p[0],p.at(-1))<.001?p.slice(0,-1):p;
    }
    const [w,h]=l.sizeCm;
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>world(l,w*x/2,h*y/2).slice(0,2));
  };
  function closest(a,b,p){
    const d=sub(b,a),v=sub(p,a);
    return along(a,d,Math.min(1,Math.max(0,(d[0]*v[0]+d[1]*v[1])/(d[0]**2+d[1]**2||1))));
  }
  function inside(poly,p){
    let yes=false;
    for(let i=0;i<poly.length;i++){
      const a=poly.at(i-1),b=poly[i];
      if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
    }
    return yes;
  }
  function boxSelect(poly,a,b){
    const box=[a,[b[0],a[1]],b,[a[0],b[1]]];
    if(poly.some(p=>inside(box,p))||box.some(p=>inside(poly,p)))return true;
    return poly.some((p,i)=>{
      const q=poly.at(i-1),u=sub(q,p);
      return box.some((v,j)=>{
        const w=box.at(j-1),d=sub(w,v),c=cross(u,d);
        if(!c)return false;
        const x=cross(sub(v,p),d)/c,y=cross(sub(v,p),u)/c;
        return x>=0&&x<=1&&y>=0&&y<=1;
      });
    });
  }
  function edgeData(poly,i){
    const a=poly[i],b=poly[(i+1)%poly.length],len=dist(a,b)||1,sign=area(poly)>0?1:-1;
    return {a,b,len,n:[(b[1]-a[1])*sign/len,(a[0]-b[0])*sign/len]};
  }
  // 圆角路口的首边经常只有几十厘米。优先选长直边，便于直接调整。
  function longest(lot){
    if(!lot)return 0;
    const poly=ring(lot);
    return poly.reduce((best,p,i)=>edgeData(poly,i).len>edgeData(poly,best).len?i:best,0);
  }
  function offset(poly,i,cm){
    const out=poly.slice(),j=(i+1)%poly.length;
    const {a,b,n}=edgeData(poly,i);
    // 优先沿邻接边延长，近乎平行的退化情况改为平移，避免过长的尖角。
    function join(p,q){
      const u=sub(p,q),d=u[0]*n[0]+u[1]*n[1];
      return clean(Math.abs(d)>.2*dist(p,q)?along(p,u,cm/d):along(p,n,cm));
    }
    out[i]=join(a,poly.at(i-1));out[j]=join(b,poly[(j+1)%poly.length]);
    return out;
  }
  function say(text,bad=false){
    $('parcelNote').textContent=text;
    $('parcelNote').classList.toggle('pe-error',bad);
    if(bad){pendingError=text;note(text,true);}
    else if(pendingError&&$('note').textContent===pendingError){pendingError='';note('地块编辑 · Esc 取消当前操作');}
  }
  function info(){
    const n=selected.length;
    const items=selected.map(id=>(temporary?.lots||lots()).find(l=>l.id===id)).filter(Boolean);
    const square=items.reduce((s,l)=>s+Math.abs(area(ring(l))),0)/1e4;
    const target=items[0];
    $('parcelCounter').textContent='已选 '+n+' / '+lots().length;
    $('parcelArea').textContent=n?square.toFixed(1)+' m²':'—';
    $('parcelInfo').textContent=n>1?'多选 · 合并保留原楼关联':!n?'等待选择':[
      serial(lots().findIndex(l=>l.id===target.id))+' 号',target.concave?'凹形':ring(target).length+' 边',
      locked(target)?'楼栋已锁定':bound(target)?'已有建筑':target.buildable===false?'仅作场地':'可建楼'].join(' · ');
  }
  const useTerraces=()=>draft.terrain?.terraces===true;
  const levelLots=()=>selected.map(find).filter(Boolean);
  const metric=cm=>String(+(cm/100).toFixed(3));
  const signed=cm=>(cm>0?'+':'')+metric(cm);
  const volume=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1});
  function span(values,format=metric){
    const min=Math.min(...values),max=Math.max(...values);
    return (min===max?format(min):format(min)+' 至 '+format(max))+' m';
  }
  function levelsPanel(){
    const selectedLots=levelLots(),on=useTerraces(),rows=selectedLots.map(l=>l.terrace);
    const ready=on&&mode==='select'&&rows.length>0&&rows.every(r=>Number.isFinite(r?.levelCm));
    $('parcelTerrace').hidden=!ready;
    const tip=$('parcelLevelTip');
    tip.hidden=ready||on&&mode==='draw';
    if(!ready){
      tip.textContent=!on?'先在「地形处理」中启用城市台地，再调整标高。':
        rows.length?'部分地块没有台地数据，请检查地形范围或缩小选区。':'选中一块或多块地，调整台地标高。';
      return;
    }
    const manual=rows.filter(r=>r.manual).length,blocked=selectedLots.filter(locked);
    const sum=key=>rows.reduce((n,r)=>n+(r[key]||0),0);
    $('parcelLevelMode').textContent=blocked.length?'已锁定':manual===rows.length?'手动':manual?'部分手动':'自动临街';
    $('parcelLevelNow').textContent=span(rows.map(r=>r.levelCm));
    $('parcelWall').textContent=metric(Math.max(...rows.map(r=>r.wallCm)))+' m';
    $('parcelRise').textContent=span(rows.map(r=>r.accessRiseCm),signed);
    $('parcelLinkLabel').textContent=selectedLots.every(l=>l.roadId)?'与人行道高差':'临街高差';
    $('parcelVolume').textContent=volume(sum('cutM3'))+' / '+volume(sum('fillM3'))+' m³';
    $('parcelGradeRows').replaceChildren(...selectedLots.map(l=>{
      const t=l.terrace,el=document.createElement('div'),title=document.createElement('strong');
      el.dataset.terrace=l.id;
      title.textContent=serial(lots().indexOf(l))+' 号 · '+metric(t.levelCm)+' m · '+(locked(l)?'锁定':t.manual?'手动':'自动');
      el.append(title);
      for(const text of [
        '自动标高 '+metric(t.autoCm)+' m · 最高挡墙 '+metric(t.wallCm)+' m',
        '挖方 '+volume(t.cutM3)+' m³ · 填方 '+volume(t.fillM3)+' m³',
        (l.roadId?'人行道':'临街边中点')+' · '+(Math.abs(t.accessRiseCm)<.05?'平接':
          '台面'+(t.accessRiseCm>0?'高出 ':'低于 ')+metric(Math.abs(t.accessRiseCm))+' m')
      ]){
        const row=document.createElement('span');row.textContent=text;el.append(row);
      }
      return el;
    }));
    const hint=$('parcelLevelHint');
    hint.textContent=blocked.length?'含锁定地块，请先取消选择 '+blocked.map(l=>serial(lots().indexOf(l))).join('、')+' 号。':
      draft.terrain.source==='ue'?'UE 原地形仅可垫高，不能挖低。':
      selectedLots.some(bound)?'关联建筑将随台面升降，保留原有结构。':'';
    hint.hidden=!hint.textContent;
    $('parcelElevation').value=metric(rows[0].levelCm);
    $('parcelUnify').textContent=rows.length>1?'统一标高':'设标高';
  }
  function levelActions(hold){
    if($('parcelTerrace').hidden)return;
    const disabled=hold||levelLots().some(locked);
    for(const id of ['parcelElevation','parcelDelta','parcelUnify','parcelLift','parcelDrop'])$(id).disabled=disabled;
    $('parcelAuto').disabled=disabled||!selected.some(id=>Object.hasOwn(rules.terraceLevels||{},id));
  }
  function setLevel(op){
    const targets=levelLots();
    if(busy()||dragging||!active||!useTerraces()||!targets.length||targets.some(l=>!l.terrace||locked(l)))return;
    const levels={...rules.terraceLevels};
    const v=$(op==='set'?'parcelElevation':'parcelDelta').valueAsNumber;
    if(op!=='auto'&&!Number.isFinite(v))return say('请输入有效的标高数值。',true);
    if(['up','down'].includes(op)&&v<.001)return say('抬升或降低距离至少为 0.001 米。',true);
    for(const l of targets){
      if(op==='auto')delete levels[l.id];
      else{
        const cm=op==='set'?v*100:l.terrace.levelCm+(op==='up'?100:-100)*v;
        if(!Number.isFinite(cm))return say('标高超过可用范围。',true);
        levels[l.id]=Number(cm.toFixed(1));
      }
    }
    const next={...rules};
    if(Object.keys(levels).length)next.terraceLevels=levels;
    else delete next.terraceLevels;
    if(versionOf(next)===versionOf(rules))return say('所选地块已采用此标高。');
    return revise({rules:next,selected:selected.slice(),edge},'level');
  }
  function scope(){
    const restyle=$('paMode').value==='facade';
    const all=levelLots(),available=all.filter(l=>{
      if(locked(l))return false;
      const owner=bound(l);
      if(!restyle)return !owner&&!l.occupiedBy&&l.buildable!==false;
      const b=objects.get(owner);
      return b?.kind==='city_building'&&b.cityLotId===l.id&&!b.generatedBy&&!b.cityMassing&&!b.cityDetail&&!b.cityPlan&&!b.cityAccess&&
        ['P2','P3'].includes(b.cityForm?.priority||'P3');
    });
    const changed=!active||stale();
    return {total:all.length,lots:available,restyle,existing:restyle?available.map(l=>objects.get(bound(l))):[],numbers:available.map(l=>serial(lots().indexOf(l))),
      stamp:JSON.stringify([active,restyle,draft.draftId,draft.revision,mode,rules&&versionOf(rules),selected,available.map(l=>l.id)]),
      stale:changed,blocked:changed||mode!=='select'||busy()||!!dragging||!!sketch.length||!online||pending};
  }
  const design=ParcelDesign(scope,async buildings=>{
    const state=scope();
    if(state.blocked||buildings.length!==state.lots.length||
       buildings.some((b,i)=>(state.restyle?b.id!==state.existing[i]?.id:objects.has(b.id))||b.cityLotId!==state.lots[i].id))throw Error('地块或草案已更新，请重新试排。');
    if(dirty()&&result.lotWarnings?.length&&!confirm(result.lotWarnings.map(w=>w.reason).join('，')+'。保持原楼位置并继续写入？'))return;
    saving=true;actions();panel.inert=true;
    try{
      await patch(buildings,[],{...(dirty()?{street:rules}:{}),...base,strictRevision:true});
      saving=false;exit(true);const ids=buildings.map(b=>b.id);
      select(ids);focusSelection(ids);
      note('已写入 '+ids.length+' 栋建筑，可整批撤销或逐栋进入建筑详情。');
    }finally{saving=false;panel.inert=false;actions();}
  },items=>{frame(items,true);focusedIds=[];manualView=true;paint();});
  function actions(){
    if(!active)return;
    window.LayoutWorkspace?.site();
    const hold=busy()||!!dragging,lot=one(),tracing=!!sketch.length;
    for(const id of ['export','save','apply','preview','reload','load','cancel','previous','cityPick','focusSelection','level'])$(id).disabled=true;
    $('undo').disabled=hold||(!tracing&&!history.length);
    $('redo').disabled=hold||tracing||!future.length;
    $('parcelExit').disabled=saving;
    $('parcelMerge').disabled=hold||mode!=='select'||selected.length<2||selected.some(id=>locked(find(id)));
    $('parcelBuild').disabled=hold||tracing||!online||!lot||lot.buildable===false||!!locked(lot)||!!lot?.occupiedBy;
    $('parcelBuild').textContent=bound(lot)?'编辑已有建筑':dirty()?'写入并在此建楼':'在此建楼';
    $('parcelMass').disabled=$('parcelBuild').disabled;
    $('parcelMass').textContent=dirty()?'写入地块并进入 P1 体块设计 ↗':'P1　导出用地 / 回传体块 ↗';
    $('parcelSave').disabled=hold||tracing||!online||!dirty();
    $('parcelClear').disabled=hold||(!tracing&&!selected.length);
    $('parcelExpand').disabled=$('parcelShrink').disabled=hold||!lot||!!locked(lot);
    $('parcelClose').disabled=hold||sketch.length<3;
    $('parcelBack').disabled=hold||!tracing;
    $('parcelDraw').disabled=$('parcelSelect').disabled=hold;
    $('parcelIndex').inert=hold;
    levelActions(hold);
    design.sync();
  }
  function redrawPanel(){
    stamp++;
    const lot=one(),drawing=mode==='draw';
    if(!pendingError)note('Shift 多选合并 · 拖动边界扩建 · 选中地块后建楼');
    $('parcelHelp').textContent=drawing?'逐点勾边或按住描线。点首点或按 Enter 闭合。Shift 暂停吸附。':'单击选地，Shift 加选，拖空白框选。拖动方点或边线调整范围。';
    $('parcelSketch').hidden=!drawing;
    $('paDesign').hidden=drawing;
    $('parcelClear').textContent=drawing?'清除笔迹':'取消选择';
    $('parcelFrame').textContent=selected.length?'聚焦所选':'全览';
    $('parcelSelect').setAttribute('aria-pressed',String(mode==='select'));
    $('parcelDraw').setAttribute('aria-pressed',String(drawing));
    $('parcelShape').hidden=!lot||drawing;
    $('parcelMerge').hidden=drawing||!!lot;
    $('parcelTotal').textContent=lots().length+' LOTS';
    $('parcelIndex').replaceChildren(...lots().map((l,i)=>{
      const b=document.createElement('button');b.type='button';b.textContent=serial(i);
      b.title=l.id+(bound(l)?' · 已有建筑':'');b.dataset.lot=l.id;
      b.setAttribute('aria-pressed',String(selected.includes(l.id)));return b;
    }));
    if(lot){
      const poly=ring(lot);
      if(edge>=poly.length)edge=0;
      $('parcelEdge').replaceChildren(...poly.map((p,i)=>new Option(
        serial(i)+' → '+serial((i+1)%poly.length)+'    '+metres(dist(p,poly[(i+1)%poly.length]))+' m',i)));
      $('parcelEdge').value=String(edge);
    }
    info();levelsPanel();actions();paint();
  }
  function baseline(){
    return {version:1,network:true,roads:[],seed:19,radiusCm:600,planting:{enabled:false},exclusions:[],overrides:{}};
  }
  function defaults(){
    return lots().length?'选择地块或手绘新增。':'尚无地块 · 在平面上画出边界。';
  }
  function clear(){
    hover=temporary=snapTarget=dragging=rejected=null;sketch=[];previewVersion++;
  }
  function updateSelection(ids){
    selected=Array.from(new Set(ids.filter(id=>find(id))));
    edge=longest(one());mode='select';clear();redrawPanel();
    const l=one();
    if(locked(l))say('关联建筑已锁定，无法调整该地块。',true);
    else if(l?.occupiedBy)say('地块已有其他建筑占用，请先调整范围。',true);
    else say(selected.length?'已选 '+selected.length+' 块地。':defaults());
  }
  function pick(value,e={}){
    if(!active||busy()||dragging||mode==='draw'&&sketch.length)return;
    let id=lotId(value);
    if(!find(id))id=objects.get(id)?.cityLotId;
    const add=e.shiftKey||e.ctrlKey||e.metaKey;
    if(!id)return;
    updateSelection(add?(selected.includes(id)?selected.filter(k=>k!==id):[...selected,id]):[id]);
  }
  function fit(){
    const pads=CityWhite.lots().filter(p=>!selected.length||selected.includes(p.id.id));
    if(!pads.length)return;
    frame(pads,true);focusedIds=[];manualView=true;$('focusSelection').classList.remove('on');
  }
  function resetDisplay(next){
    result=next;display=next.components||null;
    temporary=null;previewVersion++;
  }
  function enter(){
    if(active||busy()||pending||drag)return false;
    if(window.StreetCanvas?.active&&!StreetCanvas.exit())return false;
    if(!online||!draft.draftId){note('请连接本地工作台后进入地块编辑。',true);return false;}
    active=true;stamp++;
    restore={selection:selection.slice(),level:$('level').value};
    base={draftId:draft.draftId,revision:draft.revision};
    rules=clone(street||baseline());initial=versionOf(rules);
    history=[];future=[];selected=[];edge=0;clear();resetDisplay(draft.streetReview||{lots:[]});
    panel.hidden=false;document.body.classList.add('parcel-mode');
    selection=[];choose('parcel');LayoutTerminal.panel('build');$('siteInspector').scrollTop=0;
    if(!plan.clientWidth||!white.clientWidth){
      if(!$('whiteQuality').disabled)$('whiteQuality').value='detail';
      document.querySelector('#modes [data-mode=both]').click();CityWhite.layout();
    }
    $('level').value='all';
    if(!objects.size&&!lots().length){
      cam.x=cam.y=cam.modelZ=0;cam.zoom=1;
      cam.scale=Math.min(.18,plan.clientWidth/6000,plan.clientHeight/5000);
    }
    manualView=true;mode=lots().length?'select':'draw';
    // 主工作台入口保留外部选区，退出时再恢复。
    ui();redrawPanel();
    if(lots().length)fit();say(defaults());
    return true;
  }
  function exit(force=false){
    if(!active)return true;
    if(saving||(!force&&(dirty()||sketch.length||waiting||dragging?.moved)&&!confirm('放弃尚未写入的地块更改？')))return false;
    design.close();active=false;waiting=false;stamp++;clear();display=result=null;selected=[];history=[];future=[];
    panel.hidden=true;document.body.classList.remove('parcel-mode');plan.style.cursor='';
    for(const id of ['save','load','export','level'])$(id).disabled=false;
    selection=restore.selection.filter(k=>objects.has(k));
    if([...$('level').options].some(o=>o.value===restore.level))$('level').value=restore.level;
    choose('pick');ui();paint();return true;
  }
  function snapshot(){return {rules,selected:selected.slice(),edge};}
  function traceBack(){
    if(busy()||dragging)return;
    sketch.pop();hover=snapTarget=null;previewSketch();
  }
  async function revise(state,type='edit'){
    if(!active||busy())return;
    if(stale()){clear();redrawPanel();return say('草案已在别处更新。请退出并重新进入地块编辑。',true);}
    const token=++stamp;
    waiting=true;actions();say(type==='level'?'正在计算台地挖填与临街高差…':'正在检查地界、道路与建筑…');
    try{
      const next=await api('street',{rules:state.rules});
      if(!active||token!==stamp)return;
      if(stale())throw Error('草案版本已更新，未覆盖其他人的修改。');
      if(next.issues?.length)throw Error(next.issues.map(i=>i.reason).join('，'));
      const warnings=next.lotWarnings||[];
      const lockedWarning=warnings.find(w=>objects.get(w.id)?.locked);
      if(lockedWarning)throw Error('已锁定建筑 · '+lockedWarning.reason);
      const snap=snapshot();
      if(type==='undo'){future.push(snap);history.pop();}
      else if(type==='redo'){history.push(snap);future.pop();}
      else {history.push(snap);if(history.length>80)history.shift();future=[];}
      rules=state.rules;
      resetDisplay(next);clear();
      selected=state.selected.filter(id=>find(id));mode='select';
      edge=state.edge??longest(one());
      say(warnings.length?warnings.map(w=>w.reason).join('，')+' · 原楼保留在原位置':
        dirty()?(type==='level'?'台地已预览 · 尚未写入':'地界校验通过 · 尚未写入'):'已恢复到当前草案。',!!warnings.length);
      return true;
    }catch(e){
      if(!active||token!==stamp)return;
      rejected=temporary?.lots?.find(l=>l._moving)?.polygonCm||null;
      temporary=hover=snapTarget=null;
      say(e.message||String(e),true);
    }finally{
      if(active&&stamp===token){waiting=false;redrawPanel();}
    }
  }
  function change(op,id){
    const next={...rules,network:true,parcelEdits:[...(rules.parcelEdits||[]),op]};
    if(op.op==='merge'&&rules.terraceLevels){
      const levels={...rules.terraceLevels};
      for(const old of op.ids)if(old!==id)delete levels[old];
      if(Object.keys(levels).length)next.terraceLevels=levels;
      else delete next.terraceLevels;
    }
    return revise({rules:next,selected:[id],edge:op.op==='shape'?edge:null});
  }
  function rewind(redo){
    if(busy()||dragging)return;
    if(sketch.length)return redo?null:traceBack();
    const target=(redo?future:history).at(-1);
    if(target)revise(target,redo?'redo':'undo');
  }
  async function commit(build,external=false){
    if(!active||busy()||dragging||sketch.length)return;
    const lot=build?one():null;
    if(build&&(!lot||locked(lot)||lot.buildable===false))return;
    if(stale())return say('草案已被更新，地块尚未写入。请退出后重新进入。',true);
    if(dirty()&&result.lotWarnings?.length&&!confirm(result.lotWarnings.map(w=>w.reason).join('，')+'。保持原楼位置并继续写入？'))return;
    saving=true;actions();panel.inert=true;
    try{
      if(dirty())await patch([],[],{street:rules,...base,strictRevision:true});
      saving=false;exit(true);note('地块已写入草案。');
      if(lot)CityEditor.openLot(lot.id,external);
    }catch(e){say(e.message,true);}
    finally{saving=false;panel.inert=false;actions();}
  }
  function merge(){
    if(selected.length<2||busy())return;
    const owners=selected.filter(id=>bound(find(id)));
    if(owners.length>1)return say('所选地块绑定了多栋建筑，不能合并。',true);
    const id=owners[0]||selected[0];
    if(locked(find(id)))return say('已建楼地块处于锁定状态。',true);
    change({op:'merge',ids:selected.slice(),id},id);
  }
  function provisional(poly,origin){
    if(!poly||poly.length<3||Math.abs(area(poly))<1){
      temporary=null;paint();return;
    }
    const x=poly.map(p=>p[0]),y=poly.map(p=>p[1]),x1=Math.min(...x),x2=Math.max(...x),y1=Math.min(...y),y2=Math.max(...y);
    const pad={...origin,id:origin?.id||'parcel_preview',polygonCm:poly,buildPolygonCm:poly,_moving:true,
      positionCm:[(x1+x2)/2,(y1+y2)/2,origin?.positionCm?.[2]||0],yawDegrees:0,
      sizeCm:[Math.max(1,x2-x1),Math.max(1,y2-y1),1],buildable:false};
    temporary={...result,lots:origin?lots().map(l=>l.id===pad.id?pad:l):[...lots(),pad]};
    previewVersion++;info();paint();
  }
  function reshape(poly){
    const lot=one();
    if(!lot||locked(lot)||busy())return;
    if(area(poly)*area(ring(lot))<=0){temporary=null;redrawPanel();return say('界边不能越过对边。',true);}
    provisional(poly,lot);
    change({op:'shape',id:lot.id,polygonCm:poly.map(clean)},lot.id);
  }
  function resize(sign){
    const lot=one(),distance=$('parcelDistance').valueAsNumber;
    if(!lot||!Number.isFinite(distance)||distance<=0)return say('请输入正数距离，单位为米。',true);
    reshape(offset(ring(lot),edge,distance*100*sign));
  }
  function previewSketch(){
    const poly=hover?[...sketch,hover]:sketch;
    provisional(poly);
    if(!sketch.length)temporary=null;
    const msg=sketch.length+' 个顶点'+(poly.length>2?' · '+(Math.abs(area(poly))/1e4).toFixed(1)+' m²':'');
    if(!rejected)say(sketch.length?msg:defaults());
    actions();paint();
  }
  function closeSketch(){
    if(busy()||sketch.length<3)return;
    const polygonCm=sketch.slice();
    if(dist(polygonCm[0],polygonCm.at(-1))*cam.scale<=5)polygonCm.pop();
    if(polygonCm.length<3||Math.abs(area(polygonCm))<10)return say('请画出有面积的封闭地块。',true);
    const id='parcel_'+uid().replace(/-/g,'');
    provisional(polygonCm);
    change({op:'create',id,polygonCm,zCm:0},id);
  }
  function simplify(path,tolerance){
    if(path.length<=2)return path;
    let best=tolerance,j=-1;
    for(let i=1;i<path.length-1;i++){
      const d=dist(path[i],closest(path[0],path.at(-1),path[i]));
      if(d>best){best=d;j=i;}
    }
    if(j<0)return [path[0],path.at(-1)];
    return [...simplify(path.slice(0,j+1),tolerance).slice(0,-1),...simplify(path.slice(j),tolerance)];
  }
  function grid(p,free,skip){
    snapTarget=null;
    if(free)return clean(p);
    if(sketch.length>=3&&dist(p,sketch[0])*cam.scale<11)return snapTarget=sketch[0];
    let best=10/cam.scale;
    for(const l of lots())if(l.id!==skip){
      for(const v of ring(l))if(dist(p,v)<best){best=dist(p,v);snapTarget=v;}
    }
    if(!snapTarget)for(const l of lots())if(l.id!==skip){
      const poly=ring(l);
      for(let i=0;i<poly.length;i++){
        const v=closest(poly.at(i-1),poly[i],p);
        if(dist(p,v)<best){best=dist(p,v);snapTarget=v;}
      }
    }
    return snapTarget?clean(snapTarget):[snap(p[0]),snap(p[1])];
  }
  function handle(p){
    const l=one();
    if(!l||locked(l))return;
    const poly=ring(l);
    const nearest=poly.reduce((a,v,i)=>dist(p,v)<dist(p,poly[a])?i:a,0);
    if(dist(p,poly[nearest])*cam.scale<8)return {kind:'vertex',i:nearest,poly};
    let best=7/cam.scale,index=-1;
    for(let i=0;i<poly.length;i++){
      const d=dist(p,closest(poly[i],poly[(i+1)%poly.length],p));
      if(d<best){best=d;index=i;}
    }
    return index<0?null:{kind:'edge',i:index,poly};
  }
  function pointAt(e){
    const r=plan.getBoundingClientRect();return toWorld([e.clientX-r.left,e.clientY-r.top]).slice(0,2);
  }
  function eat(e){e.preventDefault();e.stopImmediatePropagation();}
  function cancel(){
    if(busy())return;
    if(dragging){dragging=temporary=snapTarget=hover=null;redrawPanel();return;}
    if(sketch.length){clear();redrawPanel();say('已取消本次绘制。');return;}
    if(design.clear())return;
    if(mode==='draw'||selected.length){updateSelection([]);return;}
    exit();
  }
  function start(e){
    if(!active)return;eat(e);
    if(!e.isPrimary||dragging||busy())return;
    if(document.activeElement?.matches('button,input,select,textarea'))document.activeElement.blur();
    if(e.button===2){if(sketch.length>=3)closeSketch();else cancel();return;}
    plan.setPointerCapture(e.pointerId);
    const p=pointAt(e),g=dragging={p,id:e.pointerId,x:e.clientX,y:e.clientY};
    rejected=null;
    if(e.button===1||e.altKey||panKey){g.kind='pan';g.cx=cam.x;g.cy=cam.y;return;}
    if(mode==='draw'){
      g.kind='draw';g.start=grid(p,e.shiftKey);
      if(!sketch.length)g.points=[g.start];
      hover=g.start;previewSketch();return;
    }
    g.add=e.shiftKey||e.ctrlKey||e.metaKey;
    const h=!g.add&&handle(p);
    if(h){Object.assign(g,h);edge=h.i;$('parcelEdge').value=String(edge);paint();return;}
    g.kind='box';g.hit=lots().find(l=>inside(ring(l),p));
  }
  function motion(e){
    if(!active)return;eat(e);
    if(busy())return;
    const p=pointAt(e),g=dragging;
    if(!g){
      if(mode==='draw'){hover=grid(p,e.shiftKey);plan.style.cursor='crosshair';previewSketch();}
      else plan.style.cursor=handle(p)?'grab':lots().some(l=>inside(ring(l),p))?'pointer':'crosshair';
      return;
    }
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(!g.moved&&Math.hypot(dx,dy)<3)return;
    g.moved=true;
    if(g.kind==='pan'){cam.x=g.cx-dx/cam.scale;cam.y=g.cy+dy/cam.scale;manualView=true;paint();return;}
    if(g.kind==='box'){g.end=p;paint();return;}
    if(g.kind==='draw'){
      hover=grid(p,e.shiftKey);
      if(g.points){
        if(dist(g.points.at(-1),p)*cam.scale>=3)g.points.push(clean(p));
        const reduced=simplify([...g.points,hover],3/cam.scale);
        provisional(reduced);paint();
      }else previewSketch();
      return;
    }
    const poly=g.poly.slice();
    if(g.kind==='vertex')poly[g.i]=grid(p,e.shiftKey,one().id);
    else{
      const {n}=edgeData(poly,g.i),s=sub(p,g.p);
      const delta=n[0]*s[0]+n[1]*s[1];
      g.amount=e.shiftKey?round(delta):snap(delta);
      g.shape=offset(poly,g.i,g.amount);
      say((g.amount>=0?'向外扩建 ':'向内缩进 ')+metres(Math.abs(g.amount))+' m');
    }
    if(g.kind==='vertex')g.shape=poly;
    provisional(g.shape,one());
  }
  function finish(e){
    if(!active)return;eat(e);
    const g=dragging;
    if(!g||e.pointerId!==g.id)return;
    dragging=hover=snapTarget=null;
    if(g.kind==='pan')return;
    if(g.kind==='box'){
      if(g.moved){
        const ids=lots().filter(l=>boxSelect(ring(l),g.p,g.end)).map(l=>l.id);
        updateSelection(g.add?[...selected,...ids]:ids);
      }else if(g.hit)pick(g.hit,e);
      else if(!g.add)updateSelection([]);
      return;
    }
    if(g.kind==='draw'){
      const p=grid(pointAt(e),e.shiftKey);
      if(g.moved&&g.points){
        let tolerance=3/cam.scale;
        const raw=[...g.points,p];
        do {sketch=simplify(raw,tolerance).map(clean);tolerance*=1.35;}while(sketch.length>128);
        if(dist(sketch[0],sketch.at(-1))*cam.scale<8)sketch.pop();
        if(sketch.length>=3)return closeSketch();
      }else{
        if(sketch.length>=3&&dist(p,sketch[0])*cam.scale<11)return closeSketch();
        if(sketch.length>=128)return say('顶点不超过 128 个。',true);
        if(!sketch.length||dist(sketch.at(-1),p)>.01)sketch.push(p);
      }
      previewSketch();return;
    }
    if(g.shape&&g.shape.some((v,i)=>dist(v,g.poly[i])>.001))reshape(g.shape);
    else {temporary=null;redrawPanel();}
  }
  function overlay(ctx){
    if(!active)return;
    window.SavedSpaces?.overlay(ctx,result?.spaces);
    ctx.save();
    function path(pts,color,width=1,fill='',dash=[]){
      if(!pts?.length)return;
      ctx.beginPath();ctx.setLineDash(dash);
      pts.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...screen(p)));
      ctx.strokeStyle=color;ctx.lineWidth=width;
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill('evenodd');}
      ctx.stroke();
    }
    function dot(p,color,r=4,box=false){
      const [x,y]=screen(p);ctx.beginPath();ctx.setLineDash([]);
      if(box)ctx.rect(x-r,y-r,r*2,r*2);else ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#20282b';ctx.stroke();
    }
    for(const l of temporary?.lots||lots()){
      if(!selected.includes(l.id))continue;
      const poly=ring(l);
      path(poly,'#282e30',2,'#ffe3002e');
      if(!one()||locked(l))continue;
      const a=poly[edge],b=poly[(edge+1)%poly.length];
      if(a){
        path([a,b],'#202427',5);path([a,b],'#ffe300',3);
        for(const [i,p] of poly.entries()){
          const q=poly[(i+1)%poly.length];
          if(dist(p,q)*cam.scale>42)dot(mid(p,q),i===edge?'#ffe300':'#fff',3);
        }
        const handles=[a,b];
        for(const p of poly)if(handles.every(q=>dist(p,q)*cam.scale>=12))handles.push(p);
        for(const p of handles)dot(p,'#fff',4,true);
      }
    }
    design.overlay(ctx);
    const g=dragging;
    if(g?.kind==='box'&&g.end){
      const a=g.p,b=g.end;
      path([a,[b[0],a[1]],b,[a[0],b[1]]],'#1468a5',1.4,'#1d87cf16',[5,3]);
    }
    if(mode==='draw'){
      const pts=g?.points||sketch;
      if(pts.length){
        const line=hover?[...pts,hover]:pts;
        path(line,'#2278aa',2,'#167bb815');
        path([line.at(-1),pts[0]],'#196794',1,'',[5,4]);
        if(!g?.points)pts.forEach((p,i)=>dot(p,i?'#fff':'#ffe300',i?3:6));
      }
      if(hover)dot(hover,'#ffe300',3);
    }
    if(snapTarget)dot(snapTarget,'#5fe6aa',5,true);
    if(rejected)path(rejected,'#ce4819',1.6,'#ee6b2414',[5,4]);
    ctx.restore();
  }
  for(const [name,fn] of Object.entries({
    pointerdown:start,pointermove:motion,pointerup:finish,
    pointercancel:()=>{if(active&&dragging)cancel();},
    pointerleave:()=>{if(active&&!busy()&&!dragging){hover=snapTarget=null;if(sketch.length)previewSketch();paint();}},
    contextmenu:e=>{if(active)eat(e);},
    dblclick:e=>{if(active){eat(e);if(mode==='draw'&&!busy())closeSketch();}}
  }))plan.addEventListener(name,fn,true);
  $('parcelSelect').onclick=()=>{if(!busy())updateSelection([]);};
  $('parcelDraw').onclick=()=>{if(!busy()&&mode!=='draw'){clear();mode='draw';selected=[];redrawPanel();say('点击或按住手绘轮廓。');}};
  $('parcelIndex').onclick=e=>{const b=e.target.closest('[data-lot]');if(b)pick(b.dataset.lot,e);};
  $('parcelFrame').onclick=fit;
  $('parcelClear').onclick=()=>{if(mode==='draw'){clear();previewSketch();}else updateSelection([]);};
  $('parcelBack').onclick=traceBack;
  $('parcelClose').onclick=closeSketch;
  $('parcelEdge').onchange=e=>{edge=+e.target.value;paint();};
  $('parcelMerge').onclick=merge;
  $('parcelExpand').onclick=()=>resize(1);$('parcelShrink').onclick=()=>resize(-1);
  $('parcelUnify').onclick=()=>setLevel('set');
  $('parcelElevation').onkeydown=e=>{if(e.key==='Enter'){eat(e);setLevel('set');}};
  $('parcelLift').onclick=()=>setLevel('up');
  $('parcelDrop').onclick=()=>setLevel('down');
  $('parcelAuto').onclick=()=>setLevel('auto');
  $('parcelExit').onclick=()=>exit();
  $('parcelBuild').onclick=()=>commit(true);$('parcelSave').onclick=()=>commit(false);
  $('parcelMass').onclick=()=>commit(true,true);
  for(const name of ['undo','redo'])$(name).addEventListener('click',e=>{
    if(active){eat(e);rewind(name==='redo');}
  },true);
  window.addEventListener('keydown',e=>{
    if(!active||document.querySelector('dialog[open]')||e.isComposing)return;
    if(e.target.matches('input,textarea,select')&&e.key!=='Escape')return;
    const key=e.key.toLowerCase();
    if(key==='escape'&&!document.body.dataset.solo){eat(e);cancel();}
    else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){eat(e);rewind(key==='y'||e.shiftKey);}
    else if(key==='enter'&&mode==='draw'&&!e.target.matches('button')){eat(e);closeSketch();}
    else if(key==='f'){eat(e);fit();}
    else if(key==='delete'||key==='backspace'){eat(e);if(sketch.length)traceBack();}
    else if(key===' '&&!e.target.matches('button')){eat(e);panKey=true;}
  },true);
  window.addEventListener('keyup',e=>{if(e.key===' ')panKey=false;});
  window.addEventListener('blur',()=>{panKey=false;});
  window.ParcelEditor=Object.freeze({
    checkpoint(){
      if(!active)return;
      if(busy()||dragging||design.active)throw Error('请先结束当前地块操作。');
      return {rules,selected,result,edge,history,future,mode,sketch};
    },
    resume(memo){
      if(!enter())return;
      ({rules,selected,edge,history,future,mode,sketch}=memo);
      resetDisplay(memo.result);redrawPanel();
      if(sketch.length)previewSketch();
    },
    enter,exit,get active(){return active;},get busy(){return busy();},overlay,actions,pick,
    isDirty:()=>active&&(dirty()||waiting||!!sketch.length||!!dragging?.moved&&dragging.kind!=='pan'&&dragging.kind!=='box'),
    isLot:id=>active&&(!!id?._moving||selected.includes(lotId(id))),markKey:()=>stamp+'/'+previewVersion,
    context:()=>({section:mode,lotIds:selected}),
    selection:()=>selected.slice(),review:()=>temporary||result,
    volumes:pads=>pads,
    items:()=>!active?null:design.items(display?arr().filter(c=>c.generatedBy!=='street').concat(display):arr())
  });
})();
