/* 选区预览与草案分离。一个提交同时写入地块规则和全部原生建筑。 */
function ParcelDesign(get,submit,focus){
  'use strict';
  const host=$('paDesign');
  host.innerHTML=`<summary><b>AI 建楼与立面</b><small id="paEligible"></small></summary>
    <div class="pa-options">
      <label class="pa-mode">操作<select id="paMode" aria-label="操作范围">
        <option value="new">空地建楼</option><option value="facade">调整已有楼立面</option>
      </select></label>
      <p id="paScope"></p>
      <div id="paMass">
      <label>建筑等级<select id="paGrade" aria-label="建筑等级">
        <option value="auto">AI 搭配 P2 / P3</option><option value="P2">P2 · 重点沿街</option><option value="P3">P3 · 通用建筑</option>
      </select></label>
      <label>区域用途<select id="paUse">
        <option value="auto">自动搭配</option><option value="commercial">商业</option>
        <option value="office">办公</option><option value="residential">住宅</option>
      </select></label>
      <div class="pa-grid">
        <label>最低高度 / m<input id="paMin" type="number" min="2.6" max="244.1" step=".01" placeholder="不限"></label>
        <label>最高高度 / m<input id="paMax" type="number" min="2.6" max="244.1" step=".01" placeholder="不限"></label>
        <label>每栋体积 / m³<input id="paVolume" type="number" min="1" max="5500000" step="1" placeholder="上限"></label>
        <label>基底占比 / %<input id="paCoverage" type="number" min="1" max="100" step="1" placeholder="上限"></label>
      </div>
      <label title="先预留每栋最低可建体积，再按用地面积分配余量">区域总体积 / m³<input id="paTotal" type="number" min="1" max="132000000" step="1" placeholder="上限 · 选区合计"></label>
      </div>
      <p id="paProtect" hidden>保留原等级、体量、广告及手工立面。P2 可增添局部构件，P3 使用整栋参数。</p>
      <label>设计要求 · 可留空<textarea id="paRequest" rows="2" maxlength="800" placeholder="例如转角楼稍高，往住宅方向逐级降低"></textarea></label>
      <div class="pa-tools"><button type="button" id="paClear">清空指标</button><button type="button" id="paLocal">试排白模</button></div>
      <button type="button" id="paStart" class="pe-wide">Codex 生成方案</button>
      <p id="paPrivacy">仅提交匿名地块尺寸、指标和设计要求。留空时由 AI 自由设计。</p>
    </div>
    <div id="paReview" hidden>
      <div class="pa-head"><strong id="paSource"></strong><button type="button" id="paCancel">清除预览</button></div>
      <p id="paStatus" role="status" aria-live="polite"></p>
      <div id="paRows"></div>
      <button type="button" id="paApply" class="pe-wide">整批写入草案</button>
    </div>`;
  const labels={mixed:'商住',commercial:'商业',office:'办公',residential:'住宅'};
  const materials={metal:'金属',concrete:'混凝土',stone:'石板',brick:'砖墙'};
  const styles={grid:'格窗',ribbon:'带形窗',curtain:'幕墙',tall:'落地窗'};
  let stamp='',serial=0,job='',running=false,proposal=null,ids=[],auto=false,scheduled=0,dirty=false;
  const post=(action,data)=>api('parcel-ai',{action,...data});
  const stop=token=>{if(token)post('cancel',{job:token}).catch(()=>{});};
  function locks(){
    const out={usage:$('paUse').value,priority:$('paGrade').value};
    for(const [id,key,scale] of [['paMin','minHeightCm',100],['paMax','maxHeightCm',100],['paTotal','totalVolumeM3',1],['paVolume','maxVolumeM3',1],['paCoverage','coveragePct',1]]){
      const el=$(id);
      if(el.validity.badInput||!el.validity.valid)throw Error(el.parentElement.firstChild.textContent+' 超出可用范围或精度。');
      if(el.value!=='')out[key]=Math.round(el.valueAsNumber*scale);
    }
    return out;
  }
  function controls(state=get()){
    $('paMass').hidden=state.restyle;
    $('paProtect').hidden=!state.restyle;
    $('paLocal').textContent=state.restyle?'试排立面':'试排白模';
    $('paRequest').placeholder=state.restyle?'例如浅色石材、暖色线脚，P2 加竖向格栅':'例如转角楼高些，P2 用凸窗，住宅用浅色砖墙';
    const none=state.blocked||!state.lots.length||state.lots.length>ParcelAI.limits.maxLots;
    $('paStart').disabled=running||none;
    $('paLocal').disabled=running||none;
    $('paApply').disabled=running||none||!proposal||dirty;
    $('paApply').hidden=!proposal||running;
    $('paApply').textContent=(proposal?.source==='codex'?'AI 方案写入草案':'本地白模写入草案')+' · '+state.lots.length+' 栋';
    $('paCancel').textContent=running?'停止生成':'清除预览';
    $('paStart').textContent=running?'Codex 设计中…':proposal?.source==='codex'?'重新生成 AI 方案':'Codex 生成方案';
  }
  function status(msg='',error=false){
    const source=proposal?.source,review=$('paReview');
    review.hidden=!proposal&&!running&&!msg;
    review.dataset.source=source||'';
    $('paSource').textContent=running?'生成中 · 本地白模':source==='codex'?'CODEX · AI 方案':source==='local'?'本地白模':'方案检查';
    $('paStatus').textContent=msg;
    $('paStatus').classList.toggle('pe-error',error);
    controls();
  }
  function rows(state){
    const grid=$('paRows');
    grid.replaceChildren();
    if(!proposal)return;
    const summary=document.createElement('small');
    summary.textContent=state.restyle?'仅改立面 · '+proposal.rows.length+' 栋':`${proposal.rows.length} 栋 / 总体积 ${Math.round(proposal.rows.reduce((a,b)=>a+b.volumeM3,0)).toLocaleString('zh-CN')} m³`;
    grid.append(summary);
    for(const [i,r] of proposal.rows.entries()){
      const b=document.createElement('button');
      b.type='button';b.dataset.paRow=String(i);
      b.title='定位到这栋楼 · 退界 '+(r.setbackCm/100).toFixed(2)+' m';
      const title=document.createElement('b'),size=document.createElement('span'),meta=document.createElement('span');
      title.textContent=`${state.numbers[i]}  ${r.priority} ${labels[r.usage]}　${r.floors} F · ${r.heightCm/100} m`;
      if(!state.restyle)size.textContent=`基底 ${r.footprintM2.toFixed(1)} m² · ${r.coveragePct.toFixed(1)}%`;
      if(!state.restyle)meta.textContent=`${Math.round(r.volumeM3).toLocaleString('zh-CN')} m³ · ${materials[r.material]} / ${styles[r.window]}`;
      const swatch=document.createElement('i');
      swatch.style.background='linear-gradient(90deg, '+r.color+' 65%, '+r.accent+' 65%)';
      const look=document.createElement('span');
      look.textContent='亮窗 '+r.litPct+'%'+(r.priority==='P2'?' · 启用构件 '+r.pieceCount+' 项':'');
      look.prepend(swatch);
      if(state.restyle){
        size.textContent=materials[r.material]+' / '+styles[r.window];
        b.title='定位到这栋楼';b.append(title,size,look);
      }else b.append(title,size,meta,look);
      for(const text of r.notes||[]){
        const warning=document.createElement('em');warning.textContent=text;b.append(warning);
      }
      b.onclick=()=>{if(proposal)focus([proposal.buildings[i]]);};
      grid.append(b);
    }
  }
  function cancel(silent=false){
    const had=!!proposal||running||!$('paReview').hidden;
    serial++;stop(job);job='';running=false;dirty=false;
    cancelAnimationFrame(scheduled);scheduled=0;auto=false;proposal=null;
    if(had){rows();if(!silent)status();else $('paReview').hidden=true;paint();}
  }
  function sync(state=get()){
    const total=state.total,n=state.lots.length;
    const skip=total-n;
    $('paEligible').textContent=n+' / '+total+(state.restyle?' 栋可调':' 块可建');
    $('paScope').textContent=total===0?'单击、Shift 加选或框选地块。':n>ParcelAI.limits.maxLots?'每次最多选择 '+ParcelAI.limits.maxLots+' 块可建地。':
      state.restyle?(n?'调整 '+state.numbers.join('、')+' 号地块上的建筑。':'请选择已有 P2 或 P3 参数楼的地块。')+(skip?'跳过 '+skip+' 块空地、锁定楼或不支持的楼体。':''):
      (n?'每块一栋 · '+state.numbers.join('、')+' 号':'没有可建的空地')+(skip?'。跳过 '+skip+' 块已占用、锁定或不可建用地。':'');
    if(stamp!==state.stamp){
      const prior=auto,waiting=running;
      stamp=state.stamp;ids=state.lots.map(()=> 'city/'+uid());cancel(true);
      if(waiting&&host.open)status('选区或草案已变更，已停止上一版生成。');
      if(prior&&!waiting&&host.open&&n&&!state.blocked)schedule();
    }
    controls(state);
  }
  function matches(ticket){
    const state=get();
    return ticket===serial&&host.open&&state.stamp===stamp&&!state.stale;
  }
  function show(data,state,frameIt){
    const buildings=CityRecipe.scan(data.buildings),existing=CityRecipe.scan(arr());
    if(!state.restyle)for(const b of buildings){
      const clash=CityRecipe.overlaps(b,existing.concat(buildings));
      if(clash.length)throw Error(b.name+' 与「'+clash[0].name+'」重叠，请检查地块和退界。');
    }
    proposal=data;dirty=false;
    rows(state);
    if(frameIt)focus(data.buildings);
    paint();
  }
  function errorFor(err,state){
    const msg=String(err.message||err);
    return msg.replace(/\bp(\d\d)\b/g,(s,n)=>state.numbers[+n-1]?'地块 '+state.numbers[+n-1]:s);
  }
  async function start(useAI,frameIt=true){
    const state=get();
    if(state.blocked||!state.lots.length||state.stamp!==stamp||!host.open)return;
    cancelAnimationFrame(scheduled);scheduled=0;
    const ticket=++serial;
    stop(job);job='';running=useAI;auto=true;dirty=true;
    const request=$('paRequest').value.trim();
    try{
      const settings=state.restyle?null:locks();
      const context=state.restyle?ParcelAI.facadeContext(state.existing):ParcelAI.context(state.lots,settings);
      const build=answer=>state.restyle?ParcelAI.restyle(state.existing,answer):ParcelAI.preview(state.lots,settings,answer,ids);
      const draft=build(null);
      show(draft,state,frameIt);
      if(!useAI){status(draft.note);return;}
      status('正在按所选指标生成，白模可先查看。');
      const res=await post('start',{context,request});
      if(!matches(ticket)){stop(res.job);return;}
      job=res.job;
      for(;;){
        if(!matches(ticket))return;
        const result=await post('poll',{job});
        if(!matches(ticket))return;
        if(result.phase==='running'){await new Promise(ok=>setTimeout(ok,350));continue;}
        job='';running=false;
        if(result.phase!=='done')throw Error(result.message||'未收到有效的区域方案。');
        const next=build(result.answer);
        show(next,state,true);auto=false;
        status(errorFor(next.note,state));return;
      }
    }catch(err){
      if(ticket!==serial)return;
      stop(job);job='';running=false;
      if(dirty){proposal=null;rows();paint();}
      status(errorFor(err,state)+(proposal?' 当前保留本地白模。':''),true);
    }
  }
  function schedule(){
    auto=true;dirty=true;controls();
    cancelAnimationFrame(scheduled);
    scheduled=requestAnimationFrame(()=>{scheduled=0;start(false,false);});
  }
  function invalidate(){
    if(running||proposal?.source==='codex'){
      cancel();status('指标已更改，请重新生成方案。');return;
    }
    if(auto)schedule();
    else if(!$('paReview').hidden)status();
  }
  host.querySelector('.pa-options').oninput=ev=>{if(ev.target.id==='paMode'){cancel();sync();return;}if(ev.target.id!=='paRequest'||running||proposal?.source==='codex')invalidate();};
  $('paClear').onclick=()=>{
    for(const el of host.querySelectorAll('input, textarea'))el.value='';
    $('paGrade').value=$('paUse').value='auto';invalidate();
  };
  $('paStart').onclick=()=>start(true);
  $('paLocal').onclick=()=>start(false);
  $('paCancel').onclick=()=>cancel();
  $('paApply').onclick=async()=>{
    if(!proposal||running||dirty||get().blocked||!matches(serial))return;
    try{await submit(proposal.buildings);}catch(error){status(error.message||String(error),true);}
  };
  host.ontoggle=()=>{
    if(!host.open)cancel();
    else {sync();host.scrollIntoView({block:'nearest'});}
  };
  return {sync,close(){cancel(true);stamp='';host.open=false;},
    clear(){if(!proposal&&!running)return false;cancel();return true;},
    get active(){return !!proposal||running;},items:list=>{
      if(!proposal)return list;
      const replacements=new Set(proposal.buildings.map(b=>b.id));
      return list.filter(c=>!replacements.has(c.id)).concat(proposal.buildings);
    },
    overlay(ctx){
      if(!proposal||dirty)return;
      const state=get();
      ctx.save();
      ctx.setLineDash([]);ctx.textAlign='center';ctx.textBaseline='middle';
      const bounds=[];
      for(const [i,r] of proposal.rows.entries()){
        const building=proposal.buildings[i];
        const [x,y]=screen(building.positionCm);
        const width=Math.min(...building.sizeCm.slice(0,2))*cam.scale;
        if(width<25)continue;
        const tag=state.numbers[i]+' '+labels[r.usage],size=r.heightCm/100+' m';
        const full=width>=67;
        const w=full?62:24,h=full?34:18;
        if(bounds.some(([a,b,s,t])=>Math.abs(x-a)<(s+w)/2+3&&Math.abs(y-b)<(t+h)/2+3))continue;
        bounds.push([x,y,w,h]);
        ctx.fillStyle=proposal.source==='codex'?'#162023ed':'#485456ed';ctx.fillRect(x-w/2,y-h/2,w,h);
        ctx.font='bold 11px sans-serif';ctx.fillStyle='#fff';
        ctx.fillText(full?tag:state.numbers[i],x,y-(full?7:0));
        if(full){ctx.fillStyle='#ffe326';ctx.font='bold 11px Consolas,monospace';ctx.fillText(size,x,y+8);}
      }
      ctx.restore();
    }};
}
