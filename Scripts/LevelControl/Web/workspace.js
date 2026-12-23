/* 工作模式只负责导航和布局。绘制、撤销、草案与 UE 操作仍由各编辑器处理。 */
(function () {
  'use strict';
  const body=document.body, terminal=LayoutTerminal;
  const modeButtons=[...$('workModes').querySelectorAll('[data-work]')];
  const names=Object.fromEntries(modeButtons.map(b=>[b.dataset.work,b.textContent]));
  const narrow=matchMedia('(max-width:940px)');
  const siteTools=['terrain','street','parcel'];
  const siteButtons={terrain:'openTerrain',street:'street',parcel:'openParcels'};
  const siteNames={terrain:'地形处理',street:'道路绘制',parcel:'地块编辑'};
  const viewButton=()=>document.querySelector('#modes .on');
  const view=k=>document.querySelector('#modes [data-mode="'+k+'"]').click();
  const isSite=()=>siteTools.includes(tool);
  const design=()=>work==='building'||work==='interior';
  const picking=()=>$('cityPick').getAttribute('aria-pressed')==='true';
  let work='draw',lastTools='draw',siteView,designKey='',pathKey='',lastTool=tool;
  let listKey='',listedBuildings=null;
  let menu=null;
  function closeMenu(focus=false){
    if(!menu)return;
    const trigger=menu;
    menu=null;
    $(trigger.getAttribute('aria-controls')).hidden=true;
    trigger.setAttribute('aria-expanded','false');
    if(focus)trigger.focus();
  }
  for(const trigger of document.querySelectorAll('.menuToggle')){
    trigger.onclick=()=>{
      const wasOpen=menu===trigger;
      closeMenu();
      if(wasOpen)return;
      menu=trigger;
      syncCommands();
      $(trigger.getAttribute('aria-controls')).hidden=false;
      trigger.setAttribute('aria-expanded','true');
    };
  }
  document.addEventListener('pointerdown',e=>{
    if(menu&&!menu.parentElement.contains(e.target))closeMenu();
  },true);
  document.addEventListener('focusin',e=>{
    if(menu&&!menu.parentElement.contains(e.target))closeMenu();
  });
  document.addEventListener('click',e=>{
    if(e.target.closest('.commandList button'))closeMenu();
  });
  window.addEventListener('keydown',e=>{
    if(menu&&e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();closeMenu(true);
    }
  },true);
  function syncCommands(){
    const running=$('export').getAttribute('aria-busy')==='true';
    $('downloadScene').disabled=$('export').disabled||running||pending||isSite();
    if(levelContext?.canSync===false){
      $('ueToggle').textContent='独立草案';
      $('ueHint').textContent=levelContext.name+' · 尚未连接执行器';
      $('ueExplain').textContent='本关卡单独保存，切回原关卡后可继续编辑。';
      for(const id of ['preview','apply','cancel','export'])$(id).disabled=true;
      $('downloadScene').disabled=pending||isSite();
      return;
    }
    if(!running)$('ueToggle').textContent=draft.preview?'预览就绪':'同步到 UE';
    $('cancel').textContent=draft.preview?'取消预览':'重置预览会话';
    $('ueHint').textContent=!online?'离线草案':isSite()?'请先完成当前场地编辑':draft.preview?'预览已就绪，请核对变更':'先预览变化，再确认应用';
    $('ueExplain').textContent=!online?'使用 Start-Whitebox.cmd 打开工作台后，可连接本工程 UE。':'一键同步会启动或复用 UE，自动预览并应用草案。';
  }

  // 只在各工具确认可以退出后切换。关闭对话框沿用原有的放弃修改确认。
  function finishTool(){
    if(drag||pending){note('请先完成当前操作。',true);return false;}
    if(tool==='street'&&window.StreetCanvas?.active)return StreetCanvas.suspend();
    if(tool!=='pick')choose('pick');
    return tool==='pick';
  }
  function markMode(next){
    work=next;
    body.dataset.work=next;
    const deep=['city','building','interior'].includes(next);
    $('refineToggle').classList.toggle('active',deep);
    $('refineLabel').textContent=deep?names[next]:'深化工具';
    $('refineToggle').title=deep?'深化工具 · '+names[next]:'城市规划、建筑设计、室内设计';
    LevelTools.mode(next);
    if(next!=='assets')lastTools=next;
    for(const b of modeButtons)b.setAttribute('aria-pressed',String(b.dataset.work===next));
    for(const section of $('panelBuild').querySelectorAll('[data-scope]'))
      section.hidden=!section.dataset.scope.split(' ').includes(next);
    $('drawBar').hidden=work!=='draw'||!objects.size||isSite();
    if(design())renderDesign();
  }
  function activate(next){
    if(!finishTool())return;
    closeMenu();
    showRail('Left',true);
    markMode(next);
    if(design()&&CityEditor.list().length){
      if(!picking())CityEditor.setPick(true,false);
    }else if(picking())CityEditor.setPick(false);
    terminal.panel(next==='assets'?'assets':'build');
    $(next==='assets'?'panelAssets':'panelBuild').scrollTop=0;
    if(next==='draw'||next==='walk'){
      showRail('Right',true);
      terminal.right(false);
      $('inspector').scrollTop=0;
    }
    if(next==='walk'||next==='city'||next==='interior'){
      if(viewButton().dataset.mode==='model')view('plan');
    }else if(next!=='draw'&&viewButton().dataset.mode==='plan'&&objects.size)view('model');
    if(design())note(next==='interior'?'选择楼栋，在室内平面布置墙、门和房间。':'单击定位楼栋，双击进入建筑设计。');
    else if(next==='draw')note('在三维或俯视图拖出地面、墙或体块。Esc 返回选择。');
    else if(next==='walk')note('在平面图点起点和终点 · Alt 拖动平移 · Esc 返回搭建');
    else if(next==='assets')note('选择资产系列，或在构件库按名称查找。');
    else note('选择地形、道路或地块工具。按 F 聚焦所选。');
    sync();
  }
  for(const b of modeButtons)b.onclick=()=>activate(b.dataset.work);
  function onPanel(target,toggle){
    if(target==='assets'&&work!=='assets'){
      markMode('assets');
      if(picking())CityEditor.setPick(false);
    }
    if(target==='build'&&work==='assets'){
      markMode(lastTools);
      if(design()&&CityEditor.list().length&&!picking())CityEditor.setPick(true,false);
    }
    if(target==='build'&&isSite()&&work!=='city'&&tool!=='terrain')markMode('city');
    if(target==='build'&&isSite()&&!toggle&&narrow.matches)terminal.drawer('left');
    sync();
  }
  function onTool(next){
    const wasSite=siteTools.includes(lastTool);
    lastTool=next;
    if(isSite()&&!wasSite){
      siteView={mode:viewButton().dataset.mode,quality:$('whiteQuality').value};
      if($('levelAgent')&&!$('levelAgent').hidden)$('laClose').click();
      if(tool!=='terrain'||work!=='draw')markMode('city');
      showRail('Right',true);
      terminal.right(false);
    }else if(!isSite()&&wasSite){
      terminal.right(false);
      if(siteView){
        if(!$('whiteQuality').disabled)$('whiteQuality').value=siteView.quality;
        view(siteView.mode);
        siteView=null;
      }
    }else if(next!=='pick'&&!isSite()){
      if(work!=='draw'){markMode('draw');terminal.panel('build');}
      showRail('Right',true);
      if(!narrow.matches)terminal.right(false);
      if(!LevelTools.placing(next)&&viewButton().dataset.mode==='model')view('plan');
    }
    sync();
  }
  // 场地工具可从目录直接切换，同一套未写入的地块规则在子工具间共用。
  $('panelBuild').addEventListener('click',e=>{
    const button=e.target.closest('.siteStep');
    if(!button||!isSite())return;
    if(tool==='street'&&window.BlockPlanner){
      if(button.id==='openBlocks'){e.stopPropagation();BlockPlanner.open();return;}
      if(button.id==='street'){e.stopPropagation();BlockPlanner.roads();return;}
    }
    if(button.getAttribute('aria-current')==='step'){
      e.stopPropagation();terminal.right(false);showRail('Right',true);return;
    }
    if(!finishTool())e.stopPropagation();
  },true);
  const toolsBox=$('tools');
  for(const b of toolsBox.children){
    const copy=b.cloneNode(true);
    copy.dataset.drawTool=b.dataset.tool;
    delete copy.dataset.tool;
    copy.classList.remove('on');
    copy.title=b.textContent;copy.setAttribute('aria-label',b.textContent);
    copy.onclick=()=>b.click();
    $('drawBar').append(copy);
  }
  $('drawStudy').onclick=()=>{activate('assets');$('studySection').scrollIntoView({block:'nearest'});};
  $('assetFilter').oninput=()=>{
    const q=$('assetFilter').value.trim().toLocaleLowerCase();
    let matches=0;
    for(const card of document.querySelectorAll('#rainCard,#propsCard,#seriesCards .assetCard')){
      const hint=card.id==='propsCard'?'街具 路灯 灯光 街道设施':card.id==='rainCard'?'标识 广告 街景':'';
      const hit=(hint+card.textContent+card.title).toLocaleLowerCase().includes(q);
      card.classList.toggle('assetFiltered',!hit);
      if(hit&&!card.hidden)matches++;
    }
    $('assetEmpty').hidden=matches>0;
  };

  // 只列出实际能打开的参数页。原楼不会因进入室内模式而自动改建。
  const selectedBuilding=()=>CityEditor.whole()||(selection.length===1?CityEditor.owner(selection[0]):null);
  function renderDesign(){
    const buildings=CityEditor.list(),inside=work==='interior',b=selectedBuilding();
    const q=$('designSearch').value.trim().toLocaleLowerCase();
    const filterKey=JSON.stringify([work,q]),key=JSON.stringify([filterKey,b?.anchorId,selection]);
    if(key===designKey&&listedBuildings===buildings)return;
    designKey=key;
    RoofSelection.buttons($('designRoofs'),inside?[]:selection.map(id=>objects.get(id)).filter(c=>c?.pitchRoof),RoofSelection.commit);
    $('designHeading').innerHTML=names[work]+'<small>'+(inside?'INTERIOR':'BUILDING')+'</small>';
    $('newDesign').textContent=inside?'＋ 新建建筑并布置室内':'＋ 新建建筑';
    $('designSelection').textContent=b?b.name:'选择下方楼栋或在画布点选';
    const ready=building=>building.source!=='rain'&&!building.ids.some(id=>objects.get(id)?.cityDetail?.mode==='complete');
    const links=[];
    let hint='';
    if(b){
      if(inside){
        if(ready(b)){
          links.push(['plan','楼层平面 · 墙、门与房间']);
          if(b.mass)links.push(['access','通行 · 楼梯与电梯']);
          else hint='可编辑首层。P1 导入分层体块后可设置跨层通行。';
        }else{
          links.push(['','查看建筑设置']);
          hint=b.source==='rain'?'原楼保留现有网格。需先在建筑设置中选择参数改建，再进入室内。':'完整精模沿用模型内的空间和开口。';
        }
      }else{
        links.push(['body',b.source==='rain'?'原楼饰面与参数改建':ready(b)?'建筑信息':'建筑定位']);
        if(ready(b)){
          links.push(['volume','体量'],['mass',b.priority==='P1'?'体块设计':'转角与附楼']);
          links.push(['style','饰面'],['facade','门窗']);
          if(['P1','P2'].includes(b.priority)&&!b.mass?.authored)links.push(['skin','立面']);
          links.push(['roof','屋顶']);
        }else if(b.source!=='rain')links.push(['mass','精模回传']);
        links.push(['ads','广告与招牌']);
      }
    }
    $('designActions').innerHTML=links.map(([id,label])=>'<button data-page="'+id+'">'+label+'<span>↗</span></button>').join('');
    $('designHint').textContent=hint;$('designHint').hidden=!hint;
    // 选中楼栋时保留目录 DOM 和焦点，确保第二次点击仍然落在相同的按钮上。
    if(listKey===filterKey&&listedBuildings===buildings){
      for(const row of $('designList').children)row.classList.toggle('picked',selection.includes(row.dataset.anchor));
      return;
    }
    listKey=filterKey;listedBuildings=buildings;
    const list=buildings.filter(o=>!q||[o.name,o.group,o.id,o.anchorId].some(t=>t?.toLocaleLowerCase().includes(q)));
    if(inside)list.sort((a,b)=>Number(ready(b))-Number(ready(a)));
    $('designCount').textContent=list.length+' 栋';
    $('designList').innerHTML=list.map(o=>'<div class="bRow'+(selection.includes(o.anchorId)?' picked':'')+'" data-anchor="'+esc(o.anchorId)+'">'+
      '<button data-select-building title="'+esc((o.group||'街区')+' / '+o.name)+'"><i class="bGrade" data-level="'+esc(o.priority||'P3')+'">'+esc(o.priority||'P3')+
      '</i><span>'+esc(o.name)+'</span><small>'+(inside?(ready(o)?'可编辑':o.source==='rain'?'原楼':'精模'):o.params.floors+' F')+'</small></button>'+
      '<button data-edit-building aria-label="进入'+esc(o.name)+'">↗</button></div>').join('')||
      '<p class="subcopy">'+(buildings.length?'没有匹配的建筑。':'当前街区还没有建筑。')+'</p>';
  }
  $('designSearch').oninput=renderDesign;
  $('designSearch').onkeydown=e=>{
    if(e.key==='Escape'){e.target.value='';renderDesign();}
    if(e.key==='Enter')$('designList').querySelector('[data-select-building]')?.click();
  };
  $('designList').onclick=e=>{
    const row=e.target.closest('[data-anchor]');
    if(!row)return;
    const key=row.dataset.anchor;
    if(e.detail>=2||e.target.closest('[data-edit-building]'))return CityEditor.openByAnchor(key,work==='interior'?'plan':'');
    if(!picking())CityEditor.setPick(true,false);
    if(CityEditor.pick(key,e))focusSelection();
  };
  $('designActions').onclick=e=>{
    const button=e.target.closest('[data-page]'),b=selectedBuilding();
    if(button&&b)CityEditor.openByAnchor(b.anchorId,button.dataset.page);
  };
  $('newDesign').onclick=()=>CityEditor.newBuilding(work==='interior'?'plan':'');
  $('designFacade').onclick=()=>$('facadeOpen').click();

  // 面包屑记录实际可回退的层级，不把地块 ID 写进构件选择集。
  function path(parts,tag){
    const key=JSON.stringify(parts);
    if(pathKey!==key){
      pathKey=key;
      $('objectPath').innerHTML=parts.map(([name,action],i)=>{
        const item=action?'<button data-path="'+action+'" title="'+esc(name)+'">'+esc(name)+'</button>':
          '<span title="'+esc(name)+'">'+esc(name)+'</span>';
        return (i?'<i aria-hidden="true">›</i>':'')+item;
      }).join('');
    }
    if($('activeTool').textContent!==tag)$('activeTool').textContent=tag;
  }
  function selectedText(label){
    if($('selected').textContent!==label)$('selected').textContent=label;
    $('selected').title=label;
  }
  const root=()=>[isolated?'练习':street?.district?'武昌':levelContext?.name||'NewMap','root'];
  function site(){
    if(!isSite())return;
    const state=tool==='parcel'?ParcelEditor.context():null;
    const section=tool;
    const block=section==='street'&&window.BlockPlanner?.active;
    const title=block?'排楼':siteNames[section];
    for(const b of document.querySelectorAll('.siteStep')){
      if(b.id===(block?'openBlocks':siteButtons[section]))b.setAttribute('aria-current','step');
      else b.removeAttribute('aria-current');
    }
    $('siteDirectory').hidden=section!=='parcel'||state.section==='draw';
    const parts=[root(),[title,'exit']];
    let info='',tag=title;
    if(section==='parcel'){
      const ids=state.lotIds;
      const lots=ParcelEditor.review()?.lots||[];
      const i=ids.length===1?lots.findIndex(l=>l.id===ids[0]):-1;
      info=i>=0?String(i+1).padStart(2,'0')+' 号地块':ids.length?'已选 '+ids.length+' 块地':'';
      tag=state.section==='draw'?'手绘地块':'选择与调整';
    }else if(section==='street'){
      const r=StreetCanvas.context(),lot=StreetCanvas.selectedLot();
      info=block?BlockPlanner.name:lot?CityWhite.lotLabel(lot):r.name;tag=block?'点选街坊':r.mode;
    }else if(section==='terrain')info=$('terrainBadgeText').textContent;
    if(info)parts.push([info]);
    path(parts,tag);
    selectedText(title+(info?' / '+info:''));
  }
  function sync(){
    syncCommands();
    const editing=isSite();
    $('architectureLinks').hidden=editing||work!=='city';
    LevelTools.sync(work,editing);
    $('drawBar').hidden=work!=='draw'||!objects.size||isSite();
    for(const b of $('drawBar').children)b.setAttribute('aria-pressed',String(b.dataset.drawTool===tool));
    if(editing)return site();
    if(work==='walk'){
      path([root(),['通行验证']],LevelTools.stage());
      selectedText(LevelTools.stage());
      return;
    }
    $('siteDirectory').hidden=true;
    for(const b of document.querySelectorAll('.siteStep[aria-current]'))b.removeAttribute('aria-current');
    if(design())renderDesign();
    const parts=[root()],b=CityEditor.owner(selection[0]),currentLot=CityWhite.selectedLot();
    let label='未选择',tag=picking()?'整栋选择':tools[tool]?.[0]||'选择';
    if(currentLot){
      label=CityWhite.lotLabel(currentLot);
      parts.push(['地块','lots'],[label]);tag='地块';
    }else if(CityEditor.whole()||b&&selection.length===1){
      if(b.group)parts.push([b.group,'group']);
      parts.push([b.name,'building']);
      if(!CityEditor.whole()){
        const c=current();
        if(labelOf(c)!==b.name)parts.push([labelOf(c)||c.id,'focus']);
      }
      label=parts.slice(1).map(x=>x[0]).join(' / ');
    }else if(selection.length===1){
      const c=current(),group=groupOf(c);
      if(group)parts.push([group,'group']);
      parts.push([labelOf(c)||c.id,'focus']);
      label=parts.slice(1).map(x=>x[0]).join(' / ');
    }else if(selection.length){
      label='已选 '+selection.length+' 个构件';parts.push([label,'focus']);
    }else parts.push([names[work]]);
    path(parts,tag);selectedText(label);
  }
  $('objectPath').onclick=e=>{
    const action=e.target.closest('[data-path]')?.dataset.path;
    if(!action||drag||pending)return;
    if(action==='root'||action==='exit'){
      if(!finishTool())return;
      if(action==='root'){
        if(selection.length)select([]);
        fit();sync();
      }
    }else if(action==='lots'){
      const id=CityWhite.selectedLot()?.id;
      $('openParcels').click();
      if(id&&ParcelEditor.active)ParcelEditor.pick(id);
    }else if(action==='group'){
      const b=CityEditor.owner(selection[0]);
      const group=b?.group||groupOf(current());
      showRail('Left',true);terminal.panel('scene');
      if(b){
        if(!picking())CityEditor.setPick(true);
        $('buildingGrades').querySelector('[data-grade=""]').click();
        $('buildingQuery').value=group;$('buildingQuery').oninput();
      }else{
        $('treeReset').click();$('treeSearch').value=group;
        $('treeSearch').dispatchEvent(new Event('input'));
      }
      if(group)useGroup(group,false,true);
    }else if(action==='building'){
      if(!picking())CityEditor.setPick(true,false);
      focusSelection();
    }else if(action==='focus')focusSelection();
  };

  // 栏宽与分屏只影响网页取景。窄屏使用原有底部抽屉。
  const shell=body.querySelector('.shell'),deck=body.querySelector('.views');
  const divider=$('viewDivider');
  function showRail(side,show){
    if(narrow.matches)return;
    body.classList.toggle('fold'+side,!show);
    $('toggle'+side).setAttribute('aria-expanded',String(show));
  }
  for(const side of ['Left','Right']){
    $('toggle'+side).onclick=()=>showRail(side,body.classList.contains('fold'+side));
  }
  function separator(el,pane,read,write,range,translate,reset){
    let move=null;
    function describe(){
      if(!el.getClientRects().length)return;
      const [min,max]=range();
      el.setAttribute('aria-valuenow',clamp(Math.round(read()),min,max));
      el.setAttribute('aria-valuemin',min);
      el.setAttribute('aria-valuemax',max);
    }
    function update(value){
      const [min,max]=range();
      write(clamp(Math.round(value),min,max));
    }
    const size=new ResizeObserver(describe);
    size.observe(pane);
    size.observe(el.parentElement);
    el.title='拖动调整，双击还原';
    el.onpointerdown=e=>{
      if(e.button||!e.isPrimary)return;
      move={x:e.clientX,y:e.clientY,value:read()};
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    el.onpointermove=e=>{
      if(!move)return;
      update(move.value+translate(e.clientX-move.x,e.clientY-move.y));
    };
    el.onlostpointercapture=()=>{move=null;};
    el.ondblclick=reset;
    el.onkeydown=e=>{
      if(e.key==='Home'){e.preventDefault();return reset();}
      const n={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
      if(!n)return;
      e.preventDefault();e.stopPropagation();
      update(read()+translate(12*n,12*n));
    };
  }
  for(const side of ['Left','Right']){
    const left=side==='Left',box=body.querySelector(left?'.toolRail':'.detailRail');
    const prop=left?'--left-width':'--right-width';
    separator($('resize'+side),box,()=>box.offsetWidth,n=>shell.style.setProperty(prop,n+'px'),
      ()=>[left?218:246,Math.min(500,Math.floor(shell.clientWidth*.3))],x=>left?x:-x,
      ()=>shell.style.removeProperty(prop));
  }
  let ratio=null;
  const stacked=()=>getComputedStyle(deck).flexDirection==='column';
  function setRatio(value){
    ratio=value;
    if(value==null)deck.style.removeProperty('--plan-share');
    else deck.style.setProperty('--plan-share',value+'%');
  }
  separator(divider,plan.parentElement,()=>ratio??(model.parentElement.hidden||white.parentElement.hidden?50:33),
    setRatio,()=>[22,!model.parentElement.hidden&&!white.parentElement.hidden?55:78],
    (x,y)=>100*(stacked()?y/deck.clientHeight:x/deck.clientWidth),()=>setRatio(null));
  function views(){
    divider.hidden=plan.parentElement.hidden||model.parentElement.hidden&&white.parentElement.hidden;
    divider.setAttribute('aria-orientation',stacked()?'horizontal':'vertical');
    if(!model.parentElement.hidden&&!white.parentElement.hidden&&ratio>55)setRatio(55);
  }
  window.addEventListener('resize',views);
  window.LayoutWorkspace=Object.freeze({onPanel,onTool,sync,site,views,activate,showRail});
  markMode(terminal.activePanel==='assets'?'assets':'draw');
  sync();views();
})();
