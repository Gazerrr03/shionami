/* 工作台仪表仅读取当前相机、图层与构件。摄像机拖动不触发全表扫描。 */
(function () {
  'use strict';
  const find = id => document.getElementById(id);
  const set = (el, value) => { if (el.textContent !== String(value)) el.textContent = value; };
  const gauge = find('summaryMeter'), angle = find('bearing'), ruler = find('planBar');
  let lastZoom, lastBearing;
  function camera() {
    if (cam.scale !== lastZoom && cam.scale > 0) {
      lastZoom = cam.scale;
      const cm = 93 / lastZoom;
      const base = 10 ** Math.floor(Math.log10(cm));
      const n = ([5, 2, 1].find(k => k*base <= cm) || 1) * base;
      set(find('planScale'), n >= 100 ? (n/100)+' m' : +(n.toPrecision(3))+' cm');
      ruler.style.width = (n * lastZoom).toFixed(2)+'px';
    }
    const deg = ((Math.round(cam.az*180/Math.PI)%360)+360)%360;
    if (deg !== lastBearing) {
      lastBearing = deg;
      set(angle,String(deg).padStart(3,'0')+'°');
      angle.parentElement.style.setProperty('--bearing',deg+'deg');
    }
  }
  function summary() {
    refreshData();
    window.LayoutWorkspace?.sync();
    gauge.hidden = !objects.size || !!current();
    if (gauge.hidden) return;
    let inView = 0, locks = 0;
    for (const obj of objects.values()) {
      if (visible(obj)) inView++;
      if (obj.locked) locks++;
    }
    set(find('summaryCount'),inView.toLocaleString('en-US'));
    set(find('summaryTotal'),objects.size.toLocaleString('en-US'));
    set(find('summaryCity'),parseInt(find('cityCount').textContent,10)||0);
    set(find('summaryLock'),locks);
    gauge.style.setProperty('--ratio',(inView / objects.size*282)+'deg');
    gauge.title='当前图层可见构件占比 '+(inView/objects.size*100).toFixed(1)+'%';
  }
  const svg=(d)=>'<svg class="termGlyph" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="'+d+'"/></svg>';
  const actions={
    load:'M3 8V4h5l2 2h7v10H3zM10 8v6m-3-3 3 3 3-3',
    save:'M3 3h11l3 3v11H3zM6 3v5h7V3M6 17v-6h8v6',
    export:'M10 13V3m-4 4 4-4 4 4M3 11v6h14v-6',
    preview:'M2 6V3h4m8 0h4v3M2 14v3h4m8 0h4v-3M7 6l7 4-7 4z',
    apply:'M3 10l5 5 9-10',
    cityPick:'M3 7V3h4m6 0h4v4M3 13v4h4m6 0h4v-4M7 13V8l3-2 3 2v5z',
    fit:'M3 7V3h4m6 0h4v4M3 13v4h4m6 0h4v-4M10 6v8M6 10h8',
  };
  for (const [id,d] of Object.entries(actions)) find(id).insertAdjacentHTML('afterbegin',svg(d));
  const icons={both:'M2 4h16v12H2ZM10 4v12', plan:'M3 3h14v14H3zM8 3v9H3m5-4h9',
    model:'M10 2l8 4v8l-8 4-8-4V6L10 2zm0 16v-8l8-4m-8 4L2 6'};
  for(const button of find('modes').children)button.insertAdjacentHTML('afterbegin',svg(icons[button.dataset.mode]));
  const network=find('network');
  const updateState=()=>network.dataset.link=network.textContent.includes('协同')?'live':network.textContent.includes('重连')?'wait':'off';
  new MutationObserver(updateState).observe(network,{childList:true});
  updateState();

  const types = new Map([
    ['architecture','建筑与立面'], ['blockout','白盒与结构'], ['street','道路与铺装'],
    ['fixtures','街道设施'], ['lighting','照明与导视'], ['environment','环境与远景'], ['other','其他构件'],
  ]);
  function category(c) {
    const id=c.id;
    if (id.startsWith('rain/architecture/') || c.kind==='city_building' || c.kind==='city_kit' ||
        c.assetPath?.includes('/AI_layout/City/SM_City_') && !c.generatedBy) return 'architecture';
    if (c.generatedBy==='street' && c.role==='fixture') return 'lighting';
    if (/^rain\/street\/(lamp|sign|signal|flag)\//.test(id)) return 'lighting';
    if (/^rain\/street\/(road|walk|cross|line|paint|asphalt|seam|gutter|cover|tactile|median)\//.test(id) ||
        ['road','walk','curb','marking','bike'].includes(c.role)) return 'street';
    if (id.startsWith('rain/street/')) return 'fixtures';
    if (/^rain\/(horizon|weather)\//.test(id) || ['crown','trunk','pit'].includes(c.role)) return 'environment';
    if (['wall','arc_wall','floor','line','stairs','box','door','window'].includes(c.kind)) return 'blockout';
    return 'other';
  }
  const leftNav=find('leftNav'),rightNav=find('rightNav'), filter=find('typeFilter');
  let activePanel='build', lastData='', lastPick='', lastSelection='', lastPreview=false;
  // 双栏折为一个抽屉，仍然使用同一组按钮与滚动位置。再次点当前分类可展开画布。
  const compact=matchMedia('(max-width: 940px)');
  const motion=matchMedia('(prefers-reduced-motion: no-preference)');
  let rail='left';
  function drawer(target, toggle=false){
    rail=toggle && target===rail?'none':target;
    document.body.dataset.rail=rail;
    for(const [name,nav] of [['left',leftNav],['right',rightNav]]){
      for(const b of nav.children){
        if(compact.matches){
          b.setAttribute('aria-expanded',String(name===rail && b.getAttribute('aria-pressed')==='true'));
        }else b.removeAttribute('aria-expanded');
      }
    }
  }
  compact.addEventListener('change',()=>drawer(selection.length?'right':'left'));
  drawer(rail);
  function switchTabs(nav,current){
    for(const button of nav.children){
      const active=button===current;
      button.setAttribute('aria-pressed',String(active));
      find(button.getAttribute('aria-controls')).hidden=!active;
    }
  }
  function panel(target,toggle=false){
    const tab=leftNav.querySelector('[data-panel="'+target+'"]');
    if(!tab)return;
    const collapse=toggle&&activePanel===target;
    if(target!=='build' && tool!=='pick' && !drag){
      choose('pick');
      if(['street','parcel','terrain'].includes(tool))return;
    }
    activePanel=target;
    switchTabs(leftNav,tab);
    drawer('left',collapse);
    window.LayoutWorkspace?.showRail('Left',true);
    window.LayoutWorkspace?.onPanel(target,toggle);
    if(target==='scene')buildings();
  }
  function loaded(){
    filter.value='';
    find('practiceHere').setAttribute('aria-expanded','false');
    find('practiceHere').textContent='添加到当前草案';
    find('treeSearch').value=find('buildingQuery').value=find('deltaSearch').value='';
    window.CityEditor?.setPick(false);
    panel('build');
    lastData='';
    right(false);drawer('left');renderTree();summary();
  }
  function right(changes,toggle=false){
    const site=['street','parcel','terrain'].includes(tool);
    if(site)changes=false;
    find('siteInspector').hidden=!site;
    find('showChanges').disabled=site;
    set(find('showProps'),site?'工具参数':'属性');
    find('showProps').setAttribute('aria-controls',site?'siteInspector':'inspector');
    if(site)find('inspector').hidden=true;
    else find('siteInspector').hidden=true;
    const tab=find(changes?'showChanges':'showProps');
    const collapse=toggle&&tab.getAttribute('aria-pressed')==='true';
    switchTabs(rightNav,tab);
    drawer('right',collapse);
    if(changes)window.LayoutWorkspace?.showRail('Right',true);
    if(changes)delta();
  }
  function buildings(){
    if(activePanel!=='scene'||find('buildingPane').hidden)return;
    const entries=window.CityEditor?.list()||[];
    const q=find('buildingQuery').value.toLocaleLowerCase().trim();
    const grade=find('buildingGrades').querySelector('[aria-pressed=true]').dataset.grade;
    for(const button of find('buildingGrades').children){
      const level=button.dataset.grade;
      const count=level?entries.filter(b=>(b.priority||'P3')===level).length:entries.length;
      if(+button.dataset.count!==count)button.dataset.count=String(count);
    }
    const sections=new Map();
    for(const b of entries) {
      if(grade&&(b.priority||'P3')!==grade)continue;
      if(q && ![b.name,b.group,b.id,b.priority||'P3',b.params?.signText,...b.ids].some(n=>n?.toLocaleLowerCase().includes(q)))continue;
      const key=b.group||'未分区';
      if(!sections.has(key))sections.set(key,[]);
      sections.get(key).push(b);
    }
    const chosen=selection[0];
    const key=JSON.stringify([q,grade,draft.draftId,draft.revision,entries.length]);
    const list=find('buildingTree');
    if(key!==lastPick){
      lastPick=key;
      list.innerHTML=Array.from(sections,([group,rows])=>'<h4>'+esc(group)+'<small>'+rows.length+'</small></h4>'+
        rows.map(b=>'<div class="bRow" data-building="'+esc(b.anchorId)+'">'+
        '<button data-select-building title="选中并定位整栋 · 双击进入编辑"><i class="bGrade" data-level="'+esc(b.priority||'P3')+'">'+esc(b.priority||'P3')+'</i><span>'+esc(b.name)+'</span><small>'+b.params.floors+' F</small></button>'+
        '<button data-edit-building aria-label="编辑 '+esc(b.name)+'" title="进入建筑编辑">↗</button></div>').join('')).join('')||
        '<p class="subcopy">没有找到匹配的建筑。</p>';
    }
    const anchor=chosen?entries.find(b=>b.ids.includes(chosen))?.anchorId:null;
    for(const row of list.children)if(row.dataset.building)row.classList.toggle('picked',row.dataset.building===anchor);
  }
  function syncTreeMode(on,reveal=true){
    find('objectPane').hidden=on;
    find('buildingPane').hidden=!on;
    find('allBuildings').setAttribute('aria-pressed',String(on));
    find('allObjects').setAttribute('aria-pressed',String(!on));
    if(on){if(reveal)panel('scene');summary();}
  }
  function distribution(){
    const totals=new Map();
    for(const c of objects.values()){
      const key=category(c);
      totals.set(key,(totals.get(key)||0)+1);
    }
    const selected=filter.value;
    const rows=[...types.keys()].filter(k=>totals.has(k)).map(k=>[k,types.get(k),totals.get(k)]);
    const largest=Math.max(1,...totals.values());
    filter.innerHTML='<option value="">所有用途</option>'+rows.map(([k,name,count])=>
      '<option value="'+k+'">'+name+'　'+count+'</option>').join('');
    if(totals.has(selected))filter.value=selected;
    else if(selected)renderTree();
    filter.disabled=!rows.length;
    find('typeChart').innerHTML=rows.map(([k,name,count])=>
      '<button data-category="'+k+'" aria-pressed="false" title="在场景目录中筛选'+name+'"><span>'+name+'</span>'+
      '<i><i style="width:'+(count/largest*100).toFixed(2)+'%"></i></i><b>'+count+'</b></button>').join('');
    find('allBuildings').disabled=!window.CityEditor?.list().length;
    reflectFilter();
  }
  function reflectFilter(){
    find('treeReset').disabled=!filter.value&&!find('treeSearch').value;
    for(const b of find('typeChart').children)
      b.setAttribute('aria-pressed',String(filter.value===b.dataset.category));
  }
  function filterTree(value,clear=false){
    if(clear)find('treeSearch').value='';
    filter.value=value;
    window.CityEditor?.setPick(false);panel('scene');
    reflectFilter();renderTree();
    find('panelScene').scrollTop=0;
  }
  function delta(limit=50){
    const q=find('deltaSearch').value.toLowerCase().trim();
    const groups=new Map();
    for(const ids of [changed,removed]){
      for(const id of ids){
        const c=objects.get(id),name=c && labelOf(c);
        const source=!c?'已移除':c.generatedBy==='street'||id.startsWith('street/')?'道路与地块':
          c.cityLotId||c.rainBoard||c.rainSign||id.startsWith('city/')?'建筑与立面':types.get(category(c));
        if(q&&![source,id,name,c&&groupOf(c)].some(v=>v&&v.toLowerCase().includes(q)))continue;
        if(!groups.has(source))groups.set(source,[]);
        groups.get(source).push({id,name,exists:!!c});
      }
    }
    const list=find('deltaList');
    list.replaceChildren();
    for(const [source,items] of groups){
      const section=document.createElement('details');
      section.open=!!q||items.length<=10;
      section.innerHTML='<summary>'+esc(source)+'<b>'+items.length+'</b></summary>';
      let shown=0;
      function more(){
        const rows=items.slice(shown,shown+limit);
        shown+=rows.length;
        section.querySelector('[data-more]')?.remove();
        section.insertAdjacentHTML('beforeend',rows.map(({id,name,exists})=>
          '<button '+(exists?'data-locate="'+esc(id)+'"':'disabled')+' title="'+esc(id)+'">'+
          '<i>'+(exists?'+':'−')+'</i><span>'+esc(name||id)+'</span>'+(exists?'↗':'已移除')+'</button>').join(''));
        if(shown<items.length){
          const next=document.createElement('button');
          next.dataset.more='';next.textContent='继续显示 · 余 '+(items.length-shown)+' 项';
          next.onclick=more;section.append(next);
        }
      }
      more();list.append(section);
    }
    if(!groups.size)list.innerHTML='<small>没有匹配的变更</small>';
  }
  function refreshData(){
    const data=[draft.draftId,draft.revision,objects.size,changed.size,removed.size].join('/');
    const chosen=selection[0]||'';
    const preview=!!draft.preview;
    if(chosen!==lastSelection&&chosen)right(false);
    if(preview&&!lastPreview)right(true);
    lastPreview=preview;lastSelection=chosen;
    set(find('inspectorHeading'),find('buildingFacts')?'建筑概览':chosen?'构件属性':objects.size?'场景概览':'属性检查');
    set(find('deltaCount'),changed.size+removed.size);
    find('composition').hidden=!objects.size||!!chosen;
    find('quickEdit').hidden=!!chosen||activePanel==='build';
    find('changeItems').hidden=!(changed.size+removed.size);
    if(data!==lastData){
      lastData=data;
      distribution();
      if(!find('changeSet').hidden)delta();
    }
    buildings();
  }
  for(const b of leftNav.children)b.onclick=()=>{panel(b.dataset.panel,true);summary();};
  find('showProps').onclick=()=>right(false,true);
  find('showChanges').onclick=()=>right(true,true);
  find('allObjects').onclick=()=>{if(!find('objectPane').hidden)return;CityEditor.setPick(false);note('按构件选择 · 双击所属建筑进入详情。');};
  find('allBuildings').onclick=()=>CityEditor.setPick(true);
  find('buildingQuery').oninput=()=>{buildings();paint();};
  find('showBuildingGrades').onchange=()=>paint();
  find('buildingGrades').onclick=e=>{
    const button=e.target.closest('button[data-grade]');if(!button)return;
    for(const item of find('buildingGrades').children)item.setAttribute('aria-pressed',String(item===button));
    buildings();paint();
  };
  find('buildingQuery').onkeydown=e=>{
    if(e.key==='Escape'){e.target.value='';buildings();paint();}
    if(e.key==='Enter')find('buildingTree').querySelector('[data-select-building]')?.click();
  };
  find('buildingTree').onclick=e=>{
    const row=e.target.closest('[data-building]');
    if(!row)return;
    const key=row.dataset.building;
    if(e.target.closest('[data-edit-building]')||e.detail>=2)return CityEditor.openByAnchor(key);
    if(CityEditor.pick(key))focusSelection();
  };
  filter.onchange=()=>filterTree(filter.value);
  find('treeSearch').addEventListener('input',reflectFilter);
  find('treeReset').onclick=()=>filterTree('',true);
  find('typeChart').onclick=e=>{
    const btn=e.target.closest('button');if(btn)filterTree(filter.value===btn.dataset.category?'':btn.dataset.category,true);
  };
  find('deltaSearch').oninput=()=>delta();
  find('deltaList').onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.locate){selectFromTree(b.dataset.locate);if(visible(objects.get(b.dataset.locate)))focusSelection();right(false);}
  };
  find('guideOpen').onclick=()=>find('keyGuide').showModal();
  find('guideClose').onclick=()=>find('keyGuide').close();
  find('blankWall').onclick=()=>{panel('build');choose('wall');};
  find('blankBuilding').onclick=()=>CityEditor.newBuilding();
  find('kitCard').onclick=find('editKitNow').onclick=()=>find('facadeOpen').click();
  find('editCityNow').onclick=()=>find('cityOpen').click();
  // 只移动预览图，不改变测绘画布和拾取坐标。
  const card=find('kitCard');
  card.addEventListener('pointermove',e=>{
    if(!motion.matches||e.pointerType!=='mouse')return;
    const bounds=card.getBoundingClientRect();
    card.style.setProperty('--px',((e.clientX-bounds.left)/bounds.width-.5)*5+'px');
    card.style.setProperty('--py',((e.clientY-bounds.top)/bounds.height-.5)*4+'px');
  });
  card.addEventListener('pointerleave',()=>{
    card.style.removeProperty('--px');card.style.removeProperty('--py');
  });
  find('libraryHint').textContent=online?'按包安装、卸载或检查引用。':'通过 Start-Whitebox 启动后可管理本地构件包。';
  document.addEventListener('keydown',e=>{
    if(e.target.matches('input,textarea,select')||document.querySelector('dialog[open]')||drag)return;
    if(e.key==='?'){e.preventDefault();find('keyGuide').showModal();}
    if(e.altKey&&/^Digit[1-6]$/.test(e.code)){
      const button=(e.shiftKey?find('workModes').querySelectorAll('[data-work]'):leftNav.children)[Number(e.code.slice(-1))-1];
      if(button){e.preventDefault();button.click();}
    }
  });
  window.LayoutTerminal=Object.freeze({camera,summary,panel,loaded,syncTreeMode,category,right,drawer,get activePanel(){return activePanel;}});
  camera();
  if(objects.size)loaded();
  else summary();
})();
