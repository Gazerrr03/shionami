/* 每张地图的正式草案由服务器保存。未提交的道路与试排只恢复到原标签页、原版本。 */
(function(){
  'use strict';
  if(!online||!levelContext)return;
  const context=levelContext;
  const badge=document.querySelector('.document');
  const label=document.createElement('span'),caption=document.createElement('small');
  label.textContent=context.name;
  label.style.cssText='max-width:146px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block';
  const blankLabel=document.querySelector('#blankMapLabel');
  if(blankLabel?.textContent.includes('空白场景'))blankLabel.textContent=context.name+'　/　空白场景';
  caption.textContent=context.canSync?'UE 5.9':'独立草案';
  badge.replaceChildren(label,caption);badge.title=context.package;
  const warning='当前地图没有连接执行器。编辑会保存至本关卡的独立草案。';
  if(!context.canSync){
    $('ueToggle').textContent='仅保存草案';$('ueToggle').title=warning;
    $('ueHint').textContent=warning;
    if($('terrainRead'))$('terrainRead').hidden=true;
    $('ueExplain').textContent='返回已绑定执行器的关卡后可预览和应用。';
    for(const id of ['preview','apply','export']){
      $(id).addEventListener('click',e=>{
        if(id==='export'&&e.shiftKey)return;
        e.stopImmediatePropagation();e.preventDefault();note(warning,true);
      },true);
    }
  }
  let switching=false,restored=false;
  const tab=sessionStorage.llTab||(sessionStorage.llTab=crypto.randomUUID());
  const key=tab+'|'+context.key;
  async function stash(write,value){
    const db=await new Promise((ok,no)=>{
      const req=indexedDB.open('LiveLayout59-views',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('maps');
      req.onerror=()=>no(req.error);req.onsuccess=()=>ok(req.result);
    });
    try{
      return await new Promise((ok,no)=>{
        const tx=db.transaction('maps',write?'readwrite':'readonly'),store=tx.objectStore('maps');
        const req=write?(value?store.put(value,key):store.delete(key)):store.get(key);
        tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error);
      });
    }finally{db.close();}
  }
  async function ready(){
    if(restored||!draft.draftId)return;
    restored=true;
    const memo=await stash(false).catch(()=>null);
    if(!memo)return;
    if(memo.draftId!==draft.draftId||memo.revision!==draft.revision){
      note('关卡草案已有更新，已载入最新版本，未覆盖为旧的试排。',true);return;
    }
    if(memo.road)StreetCanvas.resume(memo.road,memo.drawing);
    if(memo.parcel)ParcelEditor.resume(memo.parcel);
    if(memo.terrain)TerrainEditor.resume(memo.terrain);
    Object.assign(cam,memo.camera);paint();
    await stash(true,null);
  }
  async function check(){
    try{
      const next=await api('current-level');
      if(next.scope===context.scope||switching)return;
      if(pending||drag||document.querySelector('dialog[open]')){
        note('UE 已切到 '+next.name+'。结束当前编辑后切换，原关卡的草案会保留。',true);return;
      }
      const road=StreetCanvas.checkpoint(),drawing=StreetCanvas.active;
      const parcel=ParcelEditor.checkpoint(),terrain=TerrainEditor.checkpoint();
      switching=true;document.body.inert=true;
      if(draft.draftId)await stash(true,{draftId:draft.draftId,revision:draft.revision,camera:{...cam},road,drawing,parcel,terrain});
      location.reload();
    }catch(e){
      if(!switching&&/请先/.test(e.message))note('UE 已切换关卡。'+e.message,true);
      if(switching){document.body.inert=false;switching=false;note('暂存当前关卡失败，已保留现场。'+e.message,true);}
    }finally{if(!switching)setTimeout(check,650);}
  }
  window.LevelFollow={ready,get switching(){return switching;}};
  if(draft.draftId)ready();
  setTimeout(check,650);
})();