/* 左栏托管场地工具的原按钮。参数仍由各自编辑器管理，保留禁用状态、快捷键及撤销栈。 */
(function(){
  'use strict';
  const tray=$('siteActions'),parcel=$('parcelPanel'),terrain=$('terrainPanel');
  const groups=[];
  const land=()=>!parcel.hidden;
  function group(visible,title,...ids){
    const row=document.createElement('div');
    if(title){
      const h=document.createElement('h3');
      h.className='railHead';h.textContent=title;row.append(h);
    }
    for(const id of ids){
      const el=id[0]==='.'?document.querySelector(id):$(id);
      row.append(el);
    }
    tray.append(row);
    groups.push({visible,row});
  }
  group(()=>!terrain.hidden,'地形操作','terrainRead','terrainFit','terrainAuto','terrainNew','terrainImport','terrainR16');
  group(()=>!terrain.hidden&&!$('terrainEdit').hidden,'地形编辑','terrainTools','terrainUndo','terrainRedo','terrainClear');
  group(()=>!terrain.hidden,'','terrainSave','terrainExit');
  group(land,'地块操作','.pe-tabs');
  group(land,'','parcelFrame','parcelClear','parcelSketch','parcelMerge');
  const batch=()=>land()&&!$('paDesign').hidden&&$('paDesign').open;
  group(batch,'选区建楼','paClear','paLocal','paStart');
  group(()=>batch()&&!$('paReview').hidden,'','paCancel','paApply');
  group(()=>land()&&!$('parcelTerrace').hidden,'台地调整','parcelUnify','parcelAuto','parcelLift','parcelDrop');
  group(()=>land()&&!$('parcelShape').hidden,'界边调整','parcelExpand','parcelShrink');
  group(land,'','parcelBuild','parcelMass');
  group(()=>!parcel.hidden,'','parcelSave','parcelExit');
  function sync(){
    tray.hidden=terrain.hidden&&parcel.hidden;
    for(const {visible,row} of groups)row.hidden=!visible();
    $('parcelExit').textContent='退出规划';
    $('terrainExit').textContent='退出地形';
  }
  const observer=new MutationObserver(sync);
  for(const el of [parcel,terrain])observer.observe(el,{subtree:true,attributes:true,attributeFilter:['hidden','class','open']});
  sync();
})();
