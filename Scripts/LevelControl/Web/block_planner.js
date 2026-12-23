/* 详规沿用道路工具当前的规则副本。预览只在内存中，提交用原草案版本。 */
(function(root){
  'use strict';
  const R=root?.CityRecipe||require('./city_recipe.js');
  const F=root?.CityForm||require('./city_form.js');
  const Kit=root?.CityKit||require('./city_kit.js');
  const masters=new Map(Kit.catalog().parts.map(p=>[p.id,p]));
  function build(lot,slot,angle){
    const b=R.createOnLot('house/'+slot.id,lot),s=R.init(b,[]);
    const lib=slot.use==='library';
    b.group='街坊 · '+lot.blockId.slice(-4);
    s.name=slot.name;
    s.params=F.normalize({...s.params,priority:lib?'P1':'P2',use:lib?'office':slot.use,
      floors:slot.floors||2,groundCm:360,floorCm:360,parapetCm:0,canopy:false,signType:'none',
      entryOffsetCm:0,entryWidthCm:160,window:lib?'tall':'grid',annex:'none',recess:'none',
      corner:(lib||slot.adaptive)&&slot.sideCm===90?'round':'square',corners:'front',radiusCm:210},s.fit);
    s.style=R.style(lib?'stone':slot.use==='shop'?'brick':'concrete');
    const c=R.compose(b,[],s,R.solve(s));
    c.blockHouse={block:lot.blockId,use:slot.use,kit:'metro_facade',version:1};
    c.pitchRoof={angle,insetCm:15000};
    R.validate(c);
    return c;
  }
  function facade(c){
    const p=c.cityForm,units=[];
    const rounded=p.corner==='round'&&p.corners==='front'&&p.radiusCm===210;
    if(!c.blockHouse||(p.corner!=='square'&&!rounded)||c.cityMassing||c.cityEnvelope?.faces?.length)return units;
    const w=p.widthCm-(rounded?420:0),win={grid:'grid_400',ribbon:'ribbon_400',curtain:'curtain_400',tall:'tall_400',solid:'wall_400'}[p.window];
    for(let f=1;f<=p.floors;f++){
      if(f>1&&p.floorCm!==360)break;
      const entry=Math.round(w/200)%2?'door_200':'shop_400';
      const side=Math.round((w-(entry==='shop_400'?400:200))/2);
      const wing=[...Array(Math.floor(side/400)).fill(win),...(side%400?['wall_200']:[])];
      const seq=[...wing,f===1?entry:entry==='shop_400'?win:'wall_200',...wing.reverse()];
      if(rounded){seq.unshift('round_r200');seq.push('round_r200');}
      let x=-w/2;
      for(const [i,id] of seq.entries()){
        const m=masters.get(id);
        if(!m)throw Error('构件库缺件 · '+id);
        const turn=id==='round_r200',left=turn&&!i;
        units.push({id,xyz:[x-(left?200:0),-p.depthCm/2+(left?210:10),(f-1)*360],
          floor:f,master:m.master,label:m.label,yaw:left?-90:0,span:m.ports[1].xyz[0]});
        if(!turn)x+=m.ports[1].xyz[0];
      }
    }
    return units;
  }
  function detailRows(c,rows){
    const units=facade(c),levels=new Set(units.map(u=>u.floor));
    return rows.filter(r=>!levels.has(r[10])||!/^main\/f\d+\/(front|corner[01])\//.test(r[0])).concat(
      units.flatMap(({id,xyz:[x,y,z],floor,yaw},n)=>masters.get(id).modules.map(r=>['kit/'+n+'/'+r[0],r[1],r[2],
        x+(yaw?r[4]:r[3]),y+(yaw?-r[3]:r[4]),z+r[5],...r.slice(6,9),r[9]+yaw,floor,r[11]])));
  }
  if(!root){module.exports={build,facade};return;}
  const S=StreetCanvas,L=$('blockTools'),D=$('blockDetails'),road=$('roadTools');
  const names={mixed:'混排',row:'沿街连排',stagger:'沿街错排',loose:'独栋疏排',park:'整块公园',library:'整块公建'};
  const labels={park:'公园',library:'图书馆'};
  const defaults={layout:'mixed',park:true,library:true,depth:1400,width:1200,rhythm:'stagger',infill:2,innerWidth:1000,innerDepth:1000,angle:28};
  let active=false,multi=[],blocks=[],key='',opts,trial,selected='',moving='',seq=0,timer,busy=false,cache='',last='';
  let moduleIndex=0,returning='';
  const current=()=>blocks.find(b=>b.id===key);
  const saved=()=>S.rules()?.blockPlans?.[key];
  const data=()=>trial?.plan||saved();
  const network=()=>(trial?.review||S.review())?.blockNetworks?.[key];
  const lanes=()=>((trial?.review||S.review())?.blockLanes||[]).filter(v=>v.blockId===key);
  const badge=()=>current()?'街坊 '+String(1+blocks.indexOf(current())).padStart(2,'0'):'选择街坊';
  const pair=(label,v)=>'<div class="bpPair"><span>'+label+'</span><strong>'+esc(String(v))+'</strong></div>';
  const msg=(v,bad=false)=>{const el=$('bpMsg');el.textContent=v;el.classList.toggle('bpBad',bad);};
  function moveTo(parent,ids){for(const id of ids){const el=$(id);if(el)parent.append(el);}}
  // 只移动真实控件，保留原有快捷键、按钮状态和事件监听。
  road.innerHTML='<h3 class="railHead">道路操作<small>ROAD</small></h3><div id="bpRoadActions"></div>';
  moveTo(road,['roadModes','roadHelp']);
  const roadActions=$('bpRoadActions');
  moveTo(roadActions,['roadEnd','roadFit','roadAdd','roadRemove','roadExample','roadClear']);
  road.append(roadActions);
  moveTo(road,['streetImport','roadBuild','generate','roadExit']);
  L.innerHTML=`
    <h3 class="railHead"><span id="bpTitle">排楼</span><small>BUILD</small></h3>
    <div id="bpList"></div>
    <div id="bpActions">
      <div id="bpLayouts">${Object.entries(names).map(([v,n])=>'<button data-layout="'+v+'">'+n+'</button>').join('')}</div>
      <div id="bpUses">${Object.entries(labels).map(([v,n])=>'<div><label><input type="checkbox" data-use="'+v+'"> '+n+'</label><button data-move="'+v+'">移位</button><button data-lock="'+v+'">锁定</button></div>').join('')}</div>
      <button id="bpAuto" class="main wide">重新排楼</button>
      <div id="bpRoofActions"></div>
      <button id="bpTarget" class="wide" hidden>查看暂停的目标造型</button>
      <button id="bpEdit" class="wide" hidden>精修所选建筑 ↗</button>
      <button id="bpSave" class="wide" disabled>写入草案</button>
      <button id="bpCancel" class="wide">取消试排</button>
    </div>
    <button id="bpRoad" class="wide">← 返回画路</button>
    <button id="bpExit" class="wide">退出规划</button>`;
  D.innerHTML=`
    <h3 class="railHead">当前街坊<small id="bpCode"></small></h3><div id="bpInfo"></div>
    <div id="bpSelected"></div>
    <div id="bpParams">
      <div id="bpDimensions"><div class="bpSection">沿街建筑</div>
      <label>面宽 / 米<select id="bpWidth">${[8,10,12,14,16,18,20,22,24].map(v=>'<option value="'+v*100+'">'+v+'</option>').join('')}</select></label>
      <label>进深 / 米<input id="bpDepth" type="number" min="9" max="30" step="1"></label>
      <label id="bpTempo">尺寸变化<select id="bpRhythm"><option value="regular">统一</option><option value="stagger">进深错落</option><option value="varied">宽窄交替</option></select></label>
      <div class="bpSection">街坊内部</div>
      <label>密度<select id="bpInfill"><option value="0">仅沿街</option><option value="1">舒展</option><option value="2">适中</option><option value="3">紧凑</option></select></label>
      <div id="bpInside">
        <label>面宽 / 米<select id="bpInnerWidth">${[6,8,10,12,14,16,18,20].map(v=>'<option value="'+v*100+'">'+v+'</option>').join('')}</select></label>
        <label>进深 / 米<input id="bpInnerDepth" type="number" min="7" max="24" step="1"></label>
      </div></div>
      <div id="bpStatus"></div>
    </div><div id="bpMsg" aria-live="polite"></div>`;
  function showRoad(v){
    $('roads').hidden=road.hidden=!v;
    $('streetBar').hidden=!v;
    L.hidden=D.hidden=!active;
    document.body.classList.toggle('block-mode',active);
    note(active?'点选楼栋或巷子 · 按住 Shift 多选合顶 · Alt 拖动平移 · F 全览':'按住 Shift 正交画路 · Ctrl 暂停吸附 · 右键结束');
    window.LayoutWorkspace?.site();
  }
  function roads(){
    active=false;moving='';showRoad(true);paint();
  }
  function snapshot(){return {key,opts,trial,selected,cache,multi,blocks};}
  function restore(memo){
    if(memo?.key){({key,opts,trial,selected,cache,multi,blocks}=memo);last=key;}
  }
  function close(){
    active=false;multi=[];key='';blocks=[];trial=null;seq++;clearTimeout(timer);cache='';
    L.hidden=D.hidden=road.hidden=true;document.body.classList.remove('block-mode');
  }
  function open(){
    if(!S.active)S.enter();
    if(!S.active)return;
    S.finish();active=true;moving='';showRoad(false);
    $('siteInspector').scrollTop=0;
    if(S.precise)solved(S.review());
    else render();
    if(key&&trial?.waiting)request();
    paint();
  }
  function solved(result){
    blocks=result?.blocks||[];
    $('blockCount').textContent=blocks.length+' 块';
    const token=JSON.stringify(S.rules());
    if(cache!==token){cache=token;trial=null;seq++;clearTimeout(timer);}
    if(!active)return;
    if(!current()){
      const plans=S.rules()?.blockPlans||{};
      const previous=blocks.find(b=>b.id===last);
      selectBlock((previous||blocks.find(b=>!plans[b.id])||blocks[0])?.id||'');
    }
    else render();
  }
  function selectBlock(id,auto=true){
    multi=[];
    key=id;last=id;selected=returning.startsWith(id+'/')?returning:'';returning='';moduleIndex=0;
    trial=null;moving='';seq++;clearTimeout(timer);
    opts={...defaults,...saved()?.options};
    if(!saved()&&current()?.roadIds.every(id=>id.startsWith('sqpark_')))opts.layout='park';
    if(opts.layout==='row'&&saved()?.options?.infill==null)opts.infill=0;
    render();paint();
    if(auto&&current()&&!saved())request();

  }
  function render(){
    const b=current();
    $('bpList').innerHTML=blocks.map((v,i)=>'<button data-bid="'+v.id+'" aria-pressed="'+(v===b)+'">街坊 '+String(i+1).padStart(2,'0')+'<small>'+Math.round(v.areaM2)+' m²</small></button>').join('');
    $('bpActions').hidden=$('bpParams').hidden=!b;
    $('bpInfo').innerHTML=b?pair('净用地',b.areaM2+' m²')+pair('围合道路',new Set(b.roadIds).size+' 条')+pair('当前排布',names[opts.layout]):'';
    $('bpCode').textContent=badge();
    if(!b){msg('在左侧选择画路，用同一标高的直路围出完整街坊。');return;}
    for(const el of L.querySelectorAll('[data-layout]'))el.setAttribute('aria-pressed',String(el.dataset.layout===opts.layout));
    $('bpUses').hidden=opts.layout!=='mixed';
    for(const use in labels){
      const lock=!!opts[use+'Lock'];
      const input=L.querySelector('[data-use="'+use+'"]');
      input.checked=opts[use];input.disabled=lock;
      const button=L.querySelector('[data-lock="'+use+'"]');
      button.setAttribute('aria-pressed',String(lock));button.textContent=lock?'解锁':'锁定';
      button.disabled=!opts[use];
      L.querySelector('[data-move="'+use+'"]').disabled=lock||!opts[use];
    }
    $('bpWidth').value=opts.width;$('bpDepth').value=opts.depth/100;
    $('bpDimensions').hidden=['park','library'].includes(opts.layout);
    $('bpTempo').hidden=opts.layout!=='mixed';
    $('bpRhythm').value=opts.rhythm;$('bpInfill').value=opts.infill;
    $('bpInside').hidden=!opts.infill;
    $('bpInnerWidth').value=opts.innerWidth;$('bpInnerDepth').value=opts.innerDepth/100;
    details();window.LayoutWorkspace?.site();
    msg(trial?.message||(data()?'点选楼栋查构件，点选内巷查净宽和两侧建筑。':'选好用途后自动排布。楼间可通行的空隙会形成内巷。'),!!trial?.problem);
  }
  function parts(c){
    const list=facade(c);
    if(!list.length)return pair('立面','单栋自定义');
    if(!list[moduleIndex])moduleIndex=0;
    const unit=list[moduleIndex];
    const map=Array.from({length:c.cityForm.floors},(_,i)=>c.cityForm.floors-i).map(f=>{
      const cells=list.map((p,i)=>p.floor===f?'<button data-part="'+i+'" style="flex:'+p.span+'" aria-pressed="'+(i===moduleIndex)+'" title="'+esc(p.label)+'">'+
        (p.id.startsWith('round')?'角':/door|shop/.test(p.id)?'门':p.id.startsWith('wall')?'墙':'窗')+'</button>':'').join('');
      return cells?'<div class="bpElevation"><small>'+f+'F</small>'+cells+'</div>':'';
    }).join('');
    return pair('临街构件','Metro Facade · v'+c.blockHouse.version)+map+
      '<div class="bpPart">'+unit.floor+'F　'+esc(unit.label)+'<small>'+esc(unit.master)+'</small></div>';
  }
  function changesForPreview(plan,items){
    const old=new Map((saved()?.plots||[]).map(s=>[s.id,s]));
    const now=new Map(plan.plots.map(s=>[s.id,s]));
    const houses=new Map(items.filter(c=>c.blockHouse?.block===key).map(c=>[c.cityLotId,c]));
    const out=[];
    for(const k of new Set([...old.keys(),...now.keys()])){
      const a=old.get(k),b=now.get(k),src=objects.get('house/'+k),dst=houses.get(k),details=[];
      if(!a||!b)details.push(a?'移除用地':'新增用地');
      else if(JSON.stringify(a.polygonCm)!==JSON.stringify(b.polygonCm))details.push('调整地界');
      if(!!src!==!!dst)details.push(src?'拆除':'建楼');
      else if(src&&src.cityForm.floors!==dst.cityForm.floors)details.push(dst.cityForm.floors+' 层');
      if(JSON.stringify(src?.roofMesh)!==JSON.stringify(dst?.roofMesh))details.push('屋面变化');
      if(details.length)out.push('<p>'+esc((b||a).name)+' · '+details.join(' / ')+'</p>');
    }
    return out.length?'<details id="bpDiff"><summary>影响明细 · '+out.length+' 块</summary>'+out.join('')+'</details>':'';
  }
  function details(){
    const paths=lanes(),path=paths.find(s=>s.id===selected);
    const plots=data()?.plots||[],held=trial?.held?.find(s=>s.id===selected),row=path||held||plots.find(s=>s.id===selected);
    const houses=(trial?.items||arr()).filter(c=>c.blockHouse?.block===key);
    const c=houses.find(c=>c.cityLotId===selected);
    const picked=houses.filter(h=>multi.includes(h.cityLotId));
    RoofSelection.buttons($('bpRoofActions'),picked,changeRoofs);
    const net=network();
    $('bpAuto').textContent=trial?.held?.length?'修复后重新试排':'重新排楼';
    $('bpTarget').hidden=!trial?.targets;
    $('bpTarget').textContent=trial?.showTarget?'返回可写入方案':'查看暂停的目标造型';
    $('bpEdit').hidden=!c||!!trial;
    $('bpSave').disabled=!trial?.ready||busy||!!trial.showTarget;
    $('bpStatus').innerHTML=pair('建筑',houses.length+' 栋')+pair('内部建筑',plots.filter(p=>p.inner).length+' 栋')+pair('合并屋顶',houses.filter(c=>c.roofMesh?.members?.length>1&&c.roofMesh.triangles?.length).length+' 组')+
      (net?pair('内巷接通',net.served.length+' / '+(net.served.length+net.unserved.length)+' 栋')+pair('通往外街',net.exits.length+' 处')+(net.unserved.length?'<p class="bpBad">有住宅未接通外街，请减小进深或调整密度。</p>':''):'')+
      (net?pair('内巷总长',(net.lengthCm/100).toFixed(1)+' 米'):pair('楼间内巷',paths.length+' 条'))+
      (trial?.counts?pair('新增 / 移除 / 保护',trial.counts):'')+
      (trial?.held?.length?pair('暂停更新',trial.held.length+' 块 · 虚线范围'):'')+
      (trial?.diff||'');
    const summary=plots.filter(s=>s.reason).map(s=>'<p><b>'+esc(s.name)+'</b>　'+esc(s.reason)+'</p>').join('');
    $('bpSelected').innerHTML=(net&&selected==='network'?'<div class="bpSection">街坊内巷</div>'+
      pair('净宽',(net.widthCm/100).toFixed(2)+' 米')+pair('接入住宅',net.served.length+' 栋')+pair('通往外街',net.exits.length+' 处'):'')+
      (row?'<div class="bpSection">'+esc(row.name)+'</div>':'')+
      (path?pair('净宽',(path.widthCm/100).toFixed(2)+' 米')+pair('通行长度',(path.lengthCm/100).toFixed(2)+' 米')+
        (path.between.length?pair('两侧建筑',path.between.map(id=>plots.find(v=>v.id===id)?.name||id).join(' · ')):pair('接入','外街人行道')):'')+
      (held?pair('待处理','保留原状，待重新试排'):c?pair('层数',c.cityForm.floors)+pair('屋顶',c.roofMesh?.members?.length>1?c.roofMesh.members.length+' 栋共顶':'独立')+parts(c):'')+summary;
  }
  function request(delay=0){
    if(!current())return;
    const id=++seq;
    clearTimeout(timer);$('bpSave').disabled=true;
    trial={...trial,ready:false,waiting:true};
    timer=setTimeout(()=>preview(id),delay);
  }
  async function preview(id){
    if(!active||id!==seq)return;
    const base=S.base(),token=JSON.stringify(S.rules());
    msg('正在核对入口、构件和屋顶…');
    try{
      if(S.stale())throw Error('草案已更新，请重新进入街坊。');
      const a=await api('block-preview',{...base,blockId:key,action:'plan',street:S.rules(),options:{...opts}});
      if(id!==seq||!active)return;
      const owner=a.street.blockPlans[key],targets=new Map(a.targets.map(t=>[t.id,t]));
      const put=owner.plots.filter(s=>targets.has(s.id)).map(s=>build(targets.get(s.id),s,opts.angle));
      const next=new Set(put.map(c=>c.id)),remove=a.replace.filter(v=>!next.has(v));
      const versions=Object.fromEntries([...next,...remove].map(k=>[k,draft.versions[k]||0]));
      const req={...base,blockId:key,street:a.street,put,remove,versions};
      const verified=await api('block-preview',req);
      if(id!==seq||!active||token!==JSON.stringify(S.rules()))return;
      const items=new Map(objects);
      verified.remove.forEach(k=>items.delete(k));verified.put.forEach(c=>items.set(c.id,c));
      const issues=[...a.pending,...(verified.missing||[])];
      const changes={put:verified.accepted||put,remove:verified.deletes||remove,street:verified.street||a.street};
      let ghosts;
      if(verified.skipped?.length){
        // 被暂停的楼只作形态比对。用原参数围护展示缺失的母件区域，不能写入该视图。
        const alternate=new Map(objects);
        remove.forEach(k=>alternate.delete(k));
        put.forEach(c=>alternate.set(c.id,c));
        const all=[...alternate.values()].filter(c=>c.pitchRoof);
        let meshes={};
        try{
          ({meshes}=await api('roof-preview',{items:all.map(({cityModules,citySource,roofMesh,...c})=>c)}));
        }catch(e){issues.push(e.message);}
        if(id!==seq||!active||token!==JSON.stringify(S.rules()))return;
        ghosts=[...items.values()].filter(c=>c.blockHouse?.block!==key);
        for(const c of alternate.values())if(c.blockHouse?.block===key){
          const v={...c,roofMesh:meshes[c.id]};
          if(verified.skipped.includes(v.cityLotId))delete v.blockHouse;
          ghosts.push(v);
        }
      }
      trial={...changes,ready:!!(changes.street.blockPlans[key].plots.length||changes.put.length),plan:changes.street.blockPlans[key],
        targets:ghosts,
        review:verified.review,held:owner.plots.filter(v=>verified.skipped?.includes(v.id)),
        items:[...items.values()],counts:[changes.put.filter(c=>!objects.has(c.id)).length,changes.remove.length,a.protected.length].join(' / '),
        problem:issues.length,message:issues.length?issues.join('。'):'试排完成。楼间内巷按建筑实际间距生成。点选内巷可查看净宽。'};
      trial.diff=changesForPreview(trial.plan,trial.items);
      render();paint();
    }catch(e){
      if(seq!==id)return;
      trial=null;details();msg(e.message,true);paint();
    }
  }
  async function save(){
    if(!trial?.ready||trial.showTarget||busy||S.stale())return;
    busy=true;L.inert=D.inert=true;
    try{
      await patch(trial.put,trial.remove,{street:trial.street,...S.base(),strictRevision:true});
      const n=trial.put.length;S.exit(true);
      note(n?'街坊已写入草案 · 更新 '+n+' 栋。双击建筑可精修。':'街坊已写入草案。');
    }catch(e){msg(e.message,true);}
    finally{busy=false;L.inert=D.inert=false;}
  }
  function inside(r,p){
    let ok=false;
    for(let i=0,j=r.length-1;i<r.length;j=i++){
      const a=r[i],b=r[j];
      if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])ok=!ok;
    }
    return ok;
  }
  function chooseHouse(id,e){
    if(id&&(e?.shiftKey||e?.ctrlKey||e?.metaKey)){
      multi=multi.includes(id)?multi.filter(k=>k!==id):[...multi,id];
    }else multi=id?[id]:[];
    selected=multi.at(-1)||'';moduleIndex=0;
    if(selected)$('siteInspector').scrollTop=0;
    details();paint();return true;
  }
  function pickId(id,e){
    const c=(trial?.items||arr()).find(c=>c.id===id);
    if(c?.blockHouse?.block===key)return chooseHouse(c.cityLotId,e);
    return true;
  }
  async function changeRoofs(picked,merge){
    if(busy||trial?.waiting||trial?.showTarget||S.stale())return;
    busy=true;L.inert=D.inert=true;
    const rev=seq;
    try{
      const items=trial?.items||arr();
      const changed=await RoofSelection.edit(items,picked,merge);
      if(!active||seq!==rev||S.stale())return;
      const byId=new Map(changed.map(c=>[c.id,c]));
      const put=new Map([...(trial?.put||[]),...changed].map(c=>[c.id,c]));
      trial={street:S.rules(),plan:saved(),remove:[],review:S.review(),...trial,ready:true,put:[...put.values()],
        items:items.map(c=>byId.get(c.id)||c),message:merge?'已合并所选屋顶，写入草案后生效。':'已恢复独立屋顶，写入草案后生效。'};
      trial.diff=changesForPreview(trial.plan,trial.items);render();paint();
    }catch(e){msg(e.message,true);}
    finally{busy=false;L.inert=D.inert=false;details();}
  }
  function pick(p,e){
    if(!active)return false;
    if(busy)return true;
    const b=blocks.find(v=>inside(v.polygonCm,p));
    if(!b)return true;
    if(key!==b.id){selectBlock(b.id);return true;}
    if(moving){opts[moving+'Move']=p.slice(0,2);moving='';request();return true;}
    const hit=(lanes().find(s=>inside(s.polygonCm,p))||trial?.held?.find(s=>inside(s.polygonCm,p))||data()?.plots.find(s=>inside(s.polygonCm,p)))?.id||'';
    if(!hit&&network()?.runs.some(r=>inside(r,p)))return chooseHouse('network',{});
    return chooseHouse(hit,e);
  }
  function overlay(ctx){
    if(!active)return;
    ctx.save();ctx.setLineDash([]);
    function area(r,fill,stroke,width){
      ctx.beginPath();r.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...screen(p)));ctx.closePath();
      ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();
    }
    for(const b of blocks)area(b.polygonCm,b.id===key?'#ffe20019':'#1111',b.id===key?'#eac700':'#414141',b.id===key?3:1);
    for(const lot of (trial?.review||S.review())?.lots||[]){
      if(lot.edited&&lot.polygonCm&&current()&&inside(current().polygonCm,lot.positionCm)){
        ctx.setLineDash([3,3]);area(lot.polygonCm,'#686a6622','#60615d',1);ctx.setLineDash([]);
        const [x,y]=screen(lot.positionCm);
        ctx.fillStyle='#393b37';ctx.font='11px sans-serif';ctx.textAlign='center';ctx.fillText('手绘',x,y);
      }
    }
    for(const s of [...data()?.plots||[],...lanes()]){
      const r=s.polygonCm,focus=multi.includes(s.id);
      const tone={park:'#e4eece',lane:'#343632',library:'#ffdf00',home:'#ffffff99',shop:'#fff4a690'}[s.use];
      area(r,focus?'#ffd900':tone,'#242620',focus?3:1);
      const center=s.padCm||r;
      const [x,y]=screen([0,1].map(i=>center.reduce((sum,p)=>sum+p[i],0)/center.length));
      if(s.use==='lane'){
        ctx.save();ctx.translate(x,y);
        const [a,b]=[screen(r[0]),screen(r[3])];
        let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
        if(Math.abs(angle)>Math.PI/2)angle+=Math.PI;
        ctx.rotate(angle);ctx.fillStyle=focus?'#111':'#fff';ctx.textAlign='center';ctx.textBaseline='middle';
        const w=cam.scale*(s.widthCm||300),length=Math.hypot(b[1]-a[1],b[0]-a[0]);
        if(w>=10&&length>28){ctx.font='bold '+Math.min(11,Math.floor(w-1))+'px sans-serif';ctx.fillText('内巷',0,0);}
        else ctx.fillRect(-length*.34,-.6,length*.68,1.2);
        ctx.restore();
      }else if(cam.scale>.024||s.reason){
        ctx.fillStyle='#111';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillText(s.name.split(' ')[0],x,y);
      }
    }
    const selectedLane=selected==='network';
    for(const r of network()?.runs||[])area(r,selectedLane?'#ffe000':'#343632','#343632',.5);
    ctx.setLineDash([5,4]);
    for(const s of trial?.held||[])area(s.polygonCm,'#ffb40040','#42320a',2);
    for(const r of Object.values(data()?.vacant||{}))area(r,'#fff8','#6f6e68',1);
    const house=(trial?.items||arr()).find(c=>c.blockHouse&&c.cityLotId===selected);
    const part=house&&facade(house)[moduleIndex];
    if(part){
      const a=house.yawDegrees*Math.PI/180,u=Math.cos(a),v=Math.sin(a);
      const [x,y]=part.xyz;
      const line=part.id.startsWith('round')?(part.yaw?[[x,y],[x+60,y-140],[x+200,y-200]]:[[x,y],[x+140,y+60],[x+200,y+200]]):[[x,y],[x+part.span,y]];
      ctx.beginPath();ctx.setLineDash([]);
      line.forEach(([s,t],i)=>ctx[i?'lineTo':'moveTo'](...screen([house.positionCm[0]+u*s-v*t,house.positionCm[1]+v*s+u*t])));
      ctx.strokeStyle='#171816';ctx.lineWidth=6;ctx.stroke();ctx.strokeStyle='#ffdf00';ctx.lineWidth=3;ctx.stroke();
    }
    ctx.restore();
  }
  function refine(){
    const id=selected,view={...cam};
    if(!S.exit())return;
    CityEditor.openByAnchor('house/'+id,'body');
    if(!$('cityEditor').open)return;
    $('cityEditor').addEventListener('close',()=>requestAnimationFrame(()=>{
      returning=id;open();Object.assign(cam,view);paint();
    }),{once:true});
  }
  $('bpSelected').onclick=e=>{
    const button=e.target.closest('[data-part]');
    if(!button)return;
    moduleIndex=Number(button.dataset.part);details();paint();
  };
  L.onclick=e=>{
    const b=e.target.closest('button');if(!b||busy)return;
    const {bid,layout,lock,move}=b.dataset;
    if(bid)return selectBlock(bid);
    if(layout){if(layout!==opts.layout)opts.infill=layout==='row'?0:opts.infill||2;opts.layout=layout;render();request();return;}
    if(lock){
      opts[lock+'Lock']=!opts[lock+'Lock'];
      if(opts[lock+'Lock']){
        const s=data()?.plots.find(v=>v.use===lock);
        if(s)opts[lock+'Move']=s.polygonCm[0].map((v,i)=>(v+s.polygonCm[2][i])/2);
      }
      render();request();return;
    }
    if(move){moving=move;msg('在当前街坊点选'+labels[move]+'的新位置，将吸附到可用的临街面。');return;}
    switch(b.id){
      case 'bpRoad':roads();break;
      case 'bpExit':S.exit();break;
      case 'bpAuto':request();break;
      case 'bpTarget':
        trial.showTarget=!trial.showTarget;details();
        msg(trial.showTarget?'仅预览目标造型。虚线区的缺件用参数围护示意，返回可写入方案后再提交。':trial.message,true);
        paint();break;
      case 'bpSave':save();break;
      case 'bpCancel':selectBlock(key,false);break;
      case 'bpEdit':refine();break;
    }
  };
  L.onchange=e=>{const v=e.target.dataset.use;if(v){opts[v]=e.target.checked;render();request();}};
  D.onchange=e=>{
    const el=e.target,k={bpWidth:'width',bpDepth:'depth',bpRhythm:'rhythm',bpInnerWidth:'innerWidth',bpInnerDepth:'innerDepth',bpInfill:'infill'}[el.id];
    if(!k)return;
    if(!el.checkValidity()||el.value===''){render();return;}
    opts[k]=k==='rhythm'?el.value:Number(el.value)*(/depth/i.test(k)?100:1);
    render();request(70);
  };
  $('openBlocks').onclick=()=>open();
  root.BlockPlanner={build,defaults:Object.freeze({...defaults}),open,solved,roads,close,pick,pickId,overlay,facade,detailRows,snapshot,restore,
    get review(){return active&&trial?.review;},get saving(){return busy;},
    get items(){return active&&(trial?.showTarget?trial.targets:trial?.items);},get active(){return active;},
    get dirty(){return !!trial;},get name(){return badge();}};
})(typeof window==='undefined'?null:window);
