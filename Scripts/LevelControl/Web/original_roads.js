/* 只识别已登记的 RainCrossing 碰撞底板。预览更换绘制列表，确认时将旧件与规则同笔撤回。 */
(()=>{
  'use strict';
  const root='rain/street/', solid=root+'road/solid', sky='rain/weather/sky/skin';
  const ids=['rain_ew','rain_ns'], isOriginal=r=>ids.includes(r.id)&&r.rainProfile==='RainCrossing';
  const transferred=()=>objects.get(sky)?.rainRoadArchive;
  const previewing=rules=>objects.has(solid)&&rules?.roads?.some(isOriginal);
  const button=document.createElement('button');
  button.id='originalRoads';button.type='button';button.className='wide';button.hidden=true;
  $('streetImport').after(button);

  function measure(){
    const c=objects.get(solid);
    if(!c)throw Error('当前场景没有雨夜十字原路面。');
    const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<.05;
    const same=(v,target)=>target.every((n,i)=>near(v?.[i],n));
    if(!c.assetPath?.endsWith('/SM_Rain_street_road_solid.SM_Rain_street_road_solid')||
       !same(c.positionCm,[9600,9600,-25])||!same(c.sizeCm,[52800,52800,25])||!near(c.yawDegrees??0,0)||
       !Array.isArray(c.planFootprintsCm)||c.planFootprintsCm.length!==9)
      throw Error('原十字底板已移动、缩放或变形，不能安全套用原始中心线。请先复核底板。');
    const boxes=c.planFootprintsCm.map(ring=>[0,1].map(k=>{
      const axis=ring.map(p=>p[k]+c.positionCm[k]);
      return [Math.min(...axis),Math.max(...axis)];
    }));
    const [x,y]=boxes[0];
    if(!same(x,[-1320,1320])||!same(y,[-960,960]))throw Error('原路口边界不匹配。');
    return ids.map((id,axis)=>{
      const cross=boxes[0][1-axis],center=(cross[0]+cross[1])/2;
      const arms=boxes.filter(b=>same(b[1-axis],cross));
      const interval=[Math.min(...arms.map(v=>v[axis][0])),Math.max(...arms.map(v=>v[axis][1]))];
      if(arms.length!==3||!same(interval,[-16800,36000]))throw Error('原道路端点已改变，请先复核。');
      const sidewalk=objects.get(root+'walk/ne/'+(axis?'y':'x')+'/solid');
      if(!sidewalk||!near(sidewalk.sizeCm[1-axis],1500)||!near(sidewalk.positionCm[2]+sidewalk.sizeCm[2],15))
        throw Error('缺少原步道断面，或步道尺寸、标高已更改。');
      const point=v=>axis?[center,v,15]:[v,center,15];
      return {id,a:point(interval[0]),b:point(interval[1]),widthCm:cross[1]-cross[0],walkCm:1500,
        bikeCm:0,radiusCm:220,frontCm:3200,depthCm:2400,rainProfile:'RainCrossing'};
    });
  }

  function source(){
    const host=objects.get(sky);
    if(!host||host.locked||transferred())throw Error('天气宿主缺失、已锁定或已有原路存档，未覆盖。');
    const rows=arr().filter(c=>c.id.startsWith(root));
    const fixed=rows.find(c=>c.locked||c.generatedBy||c.kind==='city_building');
    if(fixed)throw Error('街组内有锁定、派生或建筑构件，请先复核 '+fixed.id);
    return {host,rows};
  }

  function start(){
    if(!online)throw Error('请连接工作台后再试算原路口。');
    if(draft.terrain)throw Error('原路使用固定标高，请在无地形的雨夜场景中回编。');
    const current=StreetCanvas.active?StreetCanvas.rules():street;
    if(current?.roads?.some(r=>ids.includes(r.id)))throw Error('雨夜路段已在路网中或存在同名路段，未重复转入。');
    const roads=measure();source();
    const result=StreetCanvas.importRoads(roads);
    if(result)note('雨夜十字试算 · 两条原路共用底板，写入前可撤回或退出。');
    return result;
  }

  function prepare(next){
    if(!previewing(next))return;
    if(next.roads.filter(isOriginal).length!==2)throw Error('首次转入请保留两条原路，写入后可分别编辑。');
    measure();
    const {host,rows}=source(),owner=rows.find(c=>c.liveEnvironment);
    if(owner&&host.liveEnvironment)throw Error('存在两个环境宿主，已停止转换。');
    if(!confirm('将雨夜十字转为两条可编辑的中心线？\n原路面、标线及街具共 '+rows.length+
       ' 件将一并封存，改用当前预览的规则铺装与设施。原街灯晕随灯具收起，点光和反射保留在原位置。\n'+
       '写入后可撤回，或在道路工具中恢复原件。'))return false;
    // 备份只随天气宿主保存，不进入规则输入框、每次拖动和路网历史快照。
    const archive={version:1,rows:rows.map(c=>{
      if(c!==owner)return c;
      const {liveEnvironment,...row}=c;return row;
    })};
    const updated={...host,rainRoadArchive:archive};
    if(owner){archive.environmentId=owner.id;updated.liveEnvironment=owner.liveEnvironment;}
    return {put:[updated],remove:rows.map(c=>c.id)};
  }

  async function restore(){
    if(!online||pending||StreetCanvas.dirty)throw Error('请先写入或放弃当前道路修改，再恢复原件。');
    const host=objects.get(sky),archive=transferred();
    if(!archive||archive.version!==1||host.locked||!Array.isArray(archive.rows)||
        !archive.rows.some(c=>c.id===solid)||archive.rows.some(c=>!c.id?.startsWith(root))||
        arr().some(c=>c.id.startsWith(root)))throw Error('原件存档异常、天气已锁定或当前存在同组街具，未覆盖。');
    const {rainRoadArchive,...updated}=host;
    const rows=archive.rows.map(c=>({...c}));
    if(archive.environmentId){
      const owner=rows.find(c=>c.id===archive.environmentId);
      if(!owner||!host.liveEnvironment)throw Error('环境宿主已改变，请先复核。');
      owner.liveEnvironment=host.liveEnvironment;delete updated.liveEnvironment;
    }
    const next=street&&{...street,roads:street.roads.filter(r=>!isOriginal(r))};
    if(!confirm('恢复 '+rows.length+' 件雨夜原件？\n已转入的两条中心线及其修改将移除，其他路段、建筑与当前灯光保留。'))return false;
    await patch([updated,...rows],[],{street:next&&(next.roads.length||next.parcelEdits?.length||next.spaces?.length)?next:null,
      draftId:draft.draftId,revision:draft.revision,strictRevision:true});
    StreetCanvas.exit(true);note('已恢复雨夜原路和街具 · '+rows.length+' 件');
    return true;
  }

  function update(rules,busy){
    const saved=!!transferred(),pendingConversion=previewing(rules);
    button.hidden=!saved&&!objects.has(solid);
    button.disabled=busy||pendingConversion||!online;
    const label=saved?'恢复雨夜原路':pendingConversion?'原路试算中 · 2 段':'转入雨夜原路';
    if(button.textContent!==label)button.textContent=label;
    button.title=saved?'恢复封存的原路面、标线和街具':'将原十字中心线追加到当前路网。写入前原场景不变。';
  }
  button.onclick=async()=>{try{if(transferred())await restore();else start();}catch(e){report(e);}};
  window.OriginalRoads=Object.freeze({start,restore,previewing,prepare,update});
})();
