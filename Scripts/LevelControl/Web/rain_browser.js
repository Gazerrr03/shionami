/* 街区资料库与原位补件。点击复制时使用新编号；补回原件时尊重已经改建的楼和已回编的道路。 */
(function(){
  'use strict';
  const dlg=$('rainBrowser'),L=RainLibrary,W=RainWorkbench,base='/library/kits/street_props_v4/';
  const groups={scene:'整场',building:'楼栋',component:'构件',sign:'广告',marking:'交通标识',prop:'街具'};
  const meter=v=>Number((v/100).toFixed(3)),degrees=n=>n*Math.PI/180;
  let focusItem,view,token=0,stage,records=[],all=[],props,mode='scene',pin,guard,sourceMap;
  let busy=false;
  async function updateStreet(restore){
    const mode=restore?'restore':'upgrade',label=restore?'恢复原街具':'更新为精模';
    busy=true;
    try{
      const proposal=await api('street-props',{mode,...guard});
      check();
      if(!proposal.groups){
        message(proposal.skipped.length?'检测到锁定、独立移动或拆改过的街具，未覆盖。':'没有可'+label+'的成组街具。');return;
      }
      const skipped=proposal.skipped.length?'　保护 '+proposal.skipped.length+' 组已修改街具':'';
      if(!confirm(label+' · '+proposal.groups+' 组'+skipped+'\n场景 '+proposal.before+' → '+proposal.after+' 件。\n保留建筑、道路和灯光。写入草案后可以撤销，预览确认后才应用到 UE。'))return;
      await patch(proposal.put,proposal.remove,{...guard,strictRevision:true});
      dlg.close();note('已'+label+' · '+proposal.groups+' 组'+skipped);
    }finally{busy=false;}
  }
  function bounds(rows){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const c of rows){
      const [x,y,z]=c.positionCm,[w,d,h]=c.sizeCm,a=degrees(c.yawDegrees||0),u=Math.abs(Math.cos(a)),v=Math.abs(Math.sin(a));
      const r=(w*u+d*v)/2,s=(w*v+d*u)/2;
      [x-r,y-s,z].forEach((n,i)=>lo[i]=Math.min(lo[i],n));
      [x+r,y+s,z+h].forEach((n,i)=>hi[i]=Math.max(hi[i],n));
    }
    return {positionCm:[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]],sizeCm:hi.map((v,i)=>v-lo[i])};
  }
  function copies(e,origin,yaw=0){
    const id='lib/'+uid(),rows=e.kind==='prop'?clone(e.components):L.place(e.key,null,id);
    const {positionCm:from}=bounds(rows),a=degrees(yaw),co=Math.cos(a),si=Math.sin(a);
    return rows.map((c,i)=>{
      const [x,y,z]=c.positionCm.map((n,k)=>n-from[k]);
      c.positionCm=[origin[0]+co*x-si*y,origin[1]+si*x+co*y,origin[2]+z].map(round);
      c.yawDegrees=round((((c.yawDegrees||0)+yaw+180)%360+360)%360-180);
      if(e.kind==='prop'){
        c.id=id+'/'+(i+1);c.editorGroup='街道设施';c.editorLabel=e.name+(rows.length>1?' '+(i+1):'');
        delete c.liveEnvironment;delete c.rainSourceId;delete c.generatedBy;
        if(c.streetPropV4)c.streetPropV4={...c.streetPropV4,group:id,copy:true};
      }
      return c;
    });
  }
  function references(){
    const index=new Map(),put=(k,id)=>{if(!index.has(k))index.set(k,new Set());index.get(k).add(id);};
    for(const c of arr()){
      put(c.id,c.id);
      for(const x of c.citySource||[])put(x.id,c.id);
      for(const x of c.rainRoadArchive?.rows||[])put(x.id,c.id);
    }
    for(const change of props?.replace||[]){
      const used=change.components.filter(c=>objects.get(c.id)?.assetPath===c.assetPath);
      if(used.length)for(const src of change.sourceIds)for(const c of used)put(src,c.id);
    }
    const archived=arr().some(c=>c.rainRoadArchive)||street?.roads?.some(r=>r.rainProfile==='RainCrossing');
    if(archived)for(const row of L.place('scene/rain'))if(row.id.startsWith('rain/street/')&&!index.has(row.id))index.set(row.id,new Set());
    return index;
  }
  function locations(e){
    if(e.kind==='prop')return arr().filter(c=>e.components.some(x=>x.assetPath===c.assetPath)).map(c=>c.id);
    const found=new Set();
    for(const id of e.ids){
      for(const key of sourceMap.get(id)||[])found.add(key);
      if(!sourceMap.has(id))for(const key of sourceMap.get(e.hostId)||[])found.add(key);
    }
    return [...found];
  }
  function missing(e){
    if(['sign','marking','prop'].includes(e.kind))return [];
    return L.place(e.key).filter(c=>!sourceMap.has(c.id));
  }
  function init(){
    dlg.innerHTML=`<header><div><b>街区资产</b><span>URBAN LIBRARY</span></div><div><small id="rbSummary"></small><button id="rbClose">关闭　×</button></div></header>
    <nav id="rbTabs"></nav><main><aside><div class="rb-search"><input id="rbFind" type="search" aria-label="搜索街区资产" placeholder="名称、构件编号、材质槽"><small id="rbCount"></small></div>
    <div id="rbList"></div></aside><div id="rbRight"><div id="rbStage">
      <canvas id="rbModel" aria-label="构件三维模型，拖动旋转，滚轮缩放"></canvas>
      <canvas id="rbMeasure" aria-hidden="true"></canvas><svg id="rbPlan" aria-label="原场景平面图"></svg>
      <div id="rbCaption"><small></small><b></b></div><div id="rbAngles"><button data-cam="orbit">立体</button><button data-cam="front">正面</button><button data-cam="plan">俯视</button></div>
      <div id="rbPhoto" hidden></div><div id="rbDetail"></div><div id="rbState" role="status"></div><span id="rbPointer"></span>
    </div><div id="rbInspector"></div></div></main>
    <footer><span id="rbMessage" role="status"></span><div id="rbActions"></div></footer>`;
    $('rbClose').onclick=()=>dlg.close();
    dlg.onclose=()=>{token++;};
    $('rbFind').oninput=()=>list(false);
    $('rbTabs').onclick=e=>{
      const tab=e.target.closest('[data-cat]');if(!tab||busy)return;
      mode=tab.dataset.cat;$('rbFind').value='';list();
    };
    $('rbList').onclick=e=>{
      const item=e.target.closest('[data-rb]');if(item&&!busy)pick(records[+item.dataset.rb]);
    };
    $('rbAngles').onclick=e=>{
      if(!e.target.dataset.cam||!view)return;photo();view.reset(e.target.dataset.cam);angles();
    };
    $('rbDetail').onclick=e=>{
      const button=e.target.closest('[data-photo]');if(button)photo(button);
    };
    $('rbPhoto').onclick=()=>photo();
    dlg.oncancel=e=>{if(!$('rbPhoto').hidden){e.preventDefault();photo();}};
    $('rbActions').onclick=async e=>{
      const action=e.target.closest('button')?.id;if(busy||!action)return;
      try{await use(action);}catch(err){if(dlg.open)message(err.message,true);else note(err.message,true);}
    };
    $('rbList').onkeydown=e=>{
      const i=records.indexOf(focusItem),step=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
      if(step&&records[i+step]&&!busy){e.preventDefault();pick(records[i+step]);$('rbList').children[i+step].focus();}
    };
    $('rbInspector').onclick=e=>{
      if(e.target.id==='rbHome'){
        const from=stage.positionCm;
        for(let i=0;i<3;i++)$('rb'+'XYZ'[i]).value=meter(from[i]);
        $('rbYaw').value=0;
      }
    };
  }
  function message(text,warn=false){
    $('rbMessage').textContent=text;$('rbMessage').classList.toggle('warn',warn);
  }
  function list(clear=true){
    const query=$('rbFind').value.trim().toLowerCase(),hits=query?L.catalog(query).entries:all;
    const items=hits===all?hits:hits.concat(all.filter(k=>k.kind==='prop'&&[k.name,k.key,'街道设施'].join(' ').toLowerCase().includes(query)));
    const inCategory=(e,k)=>e.kind===k||k==='scene'&&e.kind==='group';
    const tabs=Object.keys(groups).filter(k=>k!=='prop'||props);
    const counts=tabs.map(k=>items.filter(e=>inCategory(e,k)).length);
    if(query&&!counts[tabs.indexOf(mode)])mode=tabs.find((k,i)=>counts[i])||mode;
    records=items.filter(e=>inCategory(e,mode));
    $('rbTabs').innerHTML=tabs.map((k,i)=>`<button data-cat="${k}" aria-pressed="${mode===k}">${groups[k]}<small>${counts[i]}</small></button>`).join('');
    $('rbCount').textContent=records.length+' 项';
    $('rbList').innerHTML=records.map((e,i)=>{
      const group=e.kind==='sign'?all.find(r=>r.kind==='building'&&r.buildingId===e.buildingId)?.name:e.group;
      const label=e.kind==='scene'?'全场景':e.kind==='prop'?'街道设施':group;
      return `<button data-rb="${i}" data-key="${esc(e.key)}" title="${esc(e.key)}"><i>${String(i+1).padStart(3,'0')}</i><span><b>${esc(e.name)}</b><small>${esc(label||e.tag||'')}${e.count>1?'　·　'+e.count+' 件':''}</small></span><em>›</em></button>`;
    }).join('')||'<p>没有匹配的资产</p>';
    $('rbList').scrollTop=0;
    if(!records.length){
      token++;focusItem=null;$('rbStage').style.visibility='hidden';$('rbInspector').replaceChildren();
      $('rbActions').replaceChildren();message('请更换关键词。');return;
    }
    $('rbStage').style.visibility='visible';
    pick(!clear&&records.find(e=>e.key===focusItem?.key)||records[0]);
  }
  function angles(){
    for(const btn of $('rbAngles').children)btn.setAttribute('aria-pressed',String(view?.mode===btn.dataset.cam));
  }
  function photo(selected=null){
    const surface=$('rbPhoto'),same=selected?.getAttribute('aria-pressed')==='true';
    if(same)selected=null;
    for(const btn of $('rbDetail').querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn===selected));
    surface.hidden=!selected;
    surface.replaceChildren();
    $('rbStage').classList.toggle('rb-showing',!!selected);
    if(!selected)return;
    const image=selected.querySelector('img').cloneNode();
    const caption=document.createElement('small');
    caption.textContent=selected.textContent+'　/　'+(focusItem.material||'')+'　·　单击返回三维';
    surface.append(image,caption);
  }
  function contact(e){
    const file=encodeURIComponent(e.photo.split('/').at(-1)),folder='/ArtSource/StreetPropsV4/';
    const photos=[['拆件照',folder+'refs/props/'],['重建模型',folder+'renders/preview/']];
    if(e.textureState==='pbr')photos.push(['Marso PBR',base+'photos/']);
    return photos.map(([title,path],index)=>`<button data-photo="${index}" aria-pressed="false" title="放大查看${title}"><img alt="${title}" src="${path+file}"><span>${title}</span></button>`).join('');
  }
  function overview(rows){
    const svg=$('rbPlan'),allScene=focusItem.kind==='scene';
    const draw=allScene?L.place('scene/rain'):rows;
    const data=draw.filter(c=>!c.id.startsWith('rain/weather/')),b=bounds(data.length?data:draw);
    const [cx,cy]=b.positionCm,[w,d]=b.sizeCm,scale=660/Math.max(1,w,d*1.45);
    const rects=[];
    for(const c of data.sort((a,b)=>a.positionCm[2]-b.positionCm[2])){
      const [x,y]=c.positionCm,[a,h]=c.sizeCm,road=c.id.startsWith('rain/street/');
      const fill=road?c.id.includes('walk/')?'#bcc4c7':c.id.includes('/road/')||c.id.includes('/asphalt/')?'#383d41':'#f4f5f1':
        c.id.includes('/site/')?'#d0d6d8':c.id.includes('hub/')?'#ffe000':'#889399';
      const shape=c.planFootprintsCm?.map(ring=>`<polygon points="${ring.map(([x,y])=>[x*scale,-y*scale].join(',')).join(' ')}"/>`).join('')||
        `<rect x="${-a*scale/2}" y="${-h*scale/2}" width="${Math.max(.65,a*scale)}" height="${Math.max(.65,h*scale)}"/>`;
      rects.push(`<g transform="translate(${(x-cx)*scale} ${(cy-y)*scale}) rotate(${-(c.yawDegrees||0)})" fill="${fill}" stroke="#444d52" stroke-width=".45">${shape}</g>`);
    }
    svg.setAttribute('viewBox','-400 -260 800 520');svg.innerHTML=rects.join('');
    $('rbState').textContent='原始平面　/　北 ↑';
  }
  async function pick(e){
    if(!e)return;
    focusItem=e;
    const epoch=++token;
    for(const n of $('rbList').children)n.setAttribute('aria-pressed',String(+n.dataset.rb===records.indexOf(e)));
    const rows=e.kind==='prop'?e.components:L.place(e.key);
    stage=bounds(rows);const [w,d,h]=stage.sizeCm.map(meter);
    const planView=e.kind==='scene'||e.kind==='group';
    $('rbStage').classList.toggle('rb-plan',planView);
    $('rbCaption').children[0].textContent=e.kind==='group'?'GROUP':e.kind.toUpperCase();
    $('rbCaption').children[1].textContent=e.name;
    photo();
    $('rbDetail').classList.toggle('rb-contact',e.kind==='prop');
    $('rbDetail').innerHTML=e.kind==='sign'?W.art(e.tag):e.kind==='prop'?contact(e):'';
    $('rbPointer').textContent=planView?'':e.kind==='prop'?'单击样图放大':'拖动旋转　/　滚轮缩放';
    $('rbState').textContent='正在解码原件…';
    const existing=locations(e),add=missing(e);
    const pos=[meter(cam.x),meter(cam.y),e.kind==='prop'?0:meter(stage.positionCm[2])],canCopy=!planView&&e.kind!=='sign'&&!e.ids?.some(id=>id.startsWith('rain/weather/')||id==='rain/street/road/solid');
    const n=rows.reduce((a,c)=>a+(L.asset(c.assetPath)?.triangles||props?.meshes?.[c.streetPropV4?.part]?.triangles||0),0);
    const stats=[['宽',w+' m'],['深',d+' m'],['高',h+' m'],[n?'三角面':'构件',n?n.toLocaleString():rows.length]];
    $('rbInspector').innerHTML=`<div class="rb-stats">${stats.map(([k,v])=>`<span><small>${k}</small><b>${v}</b></span>`).join('')}</div>`+
      (canCopy?`<div class="rb-coords">${[...pos,0].map((n,i)=>`<label>${['中心 X / m','中心 Y / m','基底 Z / m','追加旋转 / °'][i]}<input type="number" step="${i===3?1:.01}" id="rb${['X','Y','Z','Yaw'][i]}" value="${n}"></label>`).join('')}<button id="rbHome">原位置</button></div>`:
        `<div class="rb-info">${e.kind==='sign'?'在所属建筑中替换画面、调整外框和安装位置。':planView?'按原始编号补齐缺失项。已调整的楼、已转换的路网和已替换的街具会保留。':'环境与道路基准采用原始编号。'}</div>`);
    const buttons=[],btn=(id,label,primary=false)=>buttons.push(`<button id="rb${id}"${primary?' class="rb-primary"':''}>${esc(label)}</button>`);
    if(existing.length)btn('FindHere','定位');
    if(add.length)btn('Fill','补入缺件 · '+add.length,!canCopy);
    const building=e.buildingId&&CityEditor.list().find(b=>b.anchorId===e.buildingId);
    if(building){
      btn('Building','建筑详情',e.kind==='building');
      if(e.kind==='sign'||e.kind==='building')btn('Ads','编辑广告',e.kind==='sign');
    }
    if((e.kind==='scene'||e.kind==='marking')&&objects.has('rain/street/road/solid'))btn('Road','转入道路编辑',e.kind==='scene');
    if(canCopy){btn('Copy','按坐标复制');btn('Pin','在平面放置',e.kind!=='building'||!building);}
    if(e.kind==='prop'){
      if(props.replace.some(g=>objects.get(g.id)?.streetPropOriginal))btn('Restore','恢复原街具');
      if(props.replace.some(g=>objects.has(g.id)&&!objects.get(g.id)?.streetPropV4))btn('Upgrade','整街更新');
    }
    $('rbActions').innerHTML=buttons.join('');
    message(e.kind==='sign'&&!building?'所属建筑尚未放入，请先到楼栋页补入原楼。':
      e.kind==='prop'?'街区内有 '+existing.length+' 个同款构件':add.length?add.length+' 件可补入 · 写入草案后可撤销':
      existing.length?'街区内已登记 · '+existing.length+' 件':'可在主平面选择放置位置。');
    if(planView){overview(rows);return;}
    try{
      let shown=rows;
      if(e.kind==='building'&&L.signs(e.buildingId,rows).length)shown=W.apply(rows,L.split(rows,e.buildingId,{}));
      const map=await W.previews(shown);
      if(epoch!==token||!dlg.open)return;
      if(!view){
        view=new CityView($('rbModel'),$('rbMeasure'));
        view.style=CityRecipe.style('original');view.measures=false;
      }
      view.ueFacing=e.kind==='prop';
      view.load(null,{...stage,anchorId:e.key,yawDegrees:0},shown,map,[]);
      view.reset(e.kind==='marking'?'plan':'orbit');
      if(e.kind==='sign')view.az=degrees(rows[0].yawDegrees||0);
      if(e.key==='building/rain/hub'){view.az=degrees(-38);view.zoom=1.17;}
      if(e.kind==='sign')view.tilt=.08;
      angles();$('rbState').textContent=map.size===shown.length?(e.kind==='marking'?'标线原件':'原始网格 · 材质以 UE 为准'):'仅显示可用网格和范围';
      $('rbModel').dataset.key=e.key;
      view.request();
    }catch(err){if(epoch===token){$('rbState').textContent=err.message;message('此项三维预览未载入。',true);}}
  }
  function check(){
    if(!guard||draft.draftId!==guard.draftId||draft.revision!==guard.revision)throw Error('草案已变化，请重新打开资产库。');
    if(pending)throw Error('请先等待草案回执。');
  }
  function find(ids){
    choose('pick');if(tool!=='pick')return;
    $('level').value='all';select(ids);focusSelection(ids);
  }
  async function put(rows){
    check();
    if(!rows.length)throw Error('没有需要添加的构件。');
    if(rows.some(c=>objects.has(c.id)))throw Error('场内已有同名构件，操作取消。');
    busy=true;
    try{
      await patch(rows,[],{...guard,strictRevision:true});
      if(dlg.open)dlg.close();find(rows.map(c=>c.id));
      note('已添加 '+rows.length+' 件到草案 · 可撤销');
    }finally{busy=false;}
  }
  function unpin(){
    if(!pin)return;
    pin.abort.abort();pin.ghost.remove();pin=null;
    plan.style.removeProperty('cursor');
  }
  function drop(origin,yaw){
    choose('pick');if(tool!=='pick')return;
    const ghost=document.createElement('div'),ctrl=new AbortController(),{signal}=ctrl;
    ghost.id='rbGhost';document.body.append(ghost);
    pin={abort:ctrl,ghost};dlg.close();
    plan.style.cursor='crosshair';
    const stop=()=>{unpin();note('已取消放置。');};
    const point=e=>{
      const r=plan.getBoundingClientRect();
      return [...toWorld([e.clientX-r.left,e.clientY-r.top]).map(v=>e.ctrlKey?round(v):snap(v)),origin[2]];
    };
    window.addEventListener('pointermove',e=>{
      if(e.target!==plan){ghost.hidden=true;return;}
      const p=point(e),[x,y]=screen(p),rect=plan.getBoundingClientRect(),[w,d]=stage.sizeCm;
      ghost.hidden=false;ghost.style.left=(rect.left+x)+'px';ghost.style.top=(rect.top+y)+'px';
      ghost.style.width=Math.max(8,w*cam.scale)+'px';ghost.style.height=Math.max(8,d*cam.scale)+'px';
      ghost.style.transform='translate(-50%,-50%) rotate('+(-yaw)+'deg)';
    },{signal,capture:true});
    window.addEventListener('pointerdown',e=>{
      if(e.target!==plan){stop();return;}
      if(e.button===1)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.button===2){stop();return;}
      const p=point(e);unpin();
      try{put(copies(focusItem,p,yaw)).catch(report);}catch(err){report(err);}
    },{signal,capture:true});
    window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopImmediatePropagation();stop();}},{signal,capture:true});
    note('点选平面放置「'+focusItem.name+'」 · Ctrl 取消吸附 · Esc 退出');
  }
  async function use(action){
    check();
    const e=focusItem;
    if(action==='rbFindHere'){dlg.close();find(locations(e));return;}
    if(action==='rbBuilding'){dlg.close();CityEditor.openByAnchor(e.buildingId);return;}
    if(action==='rbAds'){dlg.close();CityEditor.openAds(e.buildingId,e.kind==='sign'?e.key:null);return;}
    if(action==='rbRoad'){dlg.close();OriginalRoads.start();return;}
    if(action==='rbUpgrade'||action==='rbRestore'){await updateStreet(action==='rbRestore');return;}
    if(action==='rbFill'){
      const add=missing(e);
      if(!confirm('将在原位置补入 '+add.length+' 件。已编辑的资产会保留，确认写入草案？'))return;
      return put(add);
    }
    const nums=['X','Y','Z','Yaw'].map(k=>$('rb'+k).valueAsNumber);
    if(nums.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>(i===3?360:10000)))throw Error('检查坐标与角度。');
    const point=nums.slice(0,3).map(v=>round(v*100)),yaw=nums[3];
    if(action==='rbPin')drop(point,yaw);
    else if(action==='rbCopy')await put(copies(e,point,yaw));
  }
  async function streetKit(){
    if(!online||props)return;
    try{
      const res=await fetch(base+'index.json',{cache:'no-cache'});if(!res.ok)return;
      const reg=await res.json();
      if(Array.isArray(reg.entries)&&reg.entries.length&&Array.isArray(reg.replace)){
        props=reg;$('propsCard').hidden=false;
      }
    }catch{ /* 没有安装街具包时仍能操作整场和原件。 */ }
  }
  async function open(which='scene'){
    if(!online){note('请从本地工作台打开街区资产。',true);return;}
    if(busy||pending)return;
    unpin();if(!dlg.children.length)init();
    guard={draftId:draft.draftId,revision:draft.revision};mode=which;
    dlg.showModal();message('读取原始场景和拆分索引…');
    try{
      await Promise.all([W.ready(),streetKit()]);if(!dlg.open)return;
      const {entries,stats}=L.catalog();sourceMap=references();all=entries;
      if(props)all.push(...props.entries.map(e=>({...e,kind:'prop',count:e.components.length})));
      $('rbSummary').textContent=stats.scene+' 件原始资产　/　'+stats.buildings+' 栋建筑';
      $('rbFind').value='';list();
    }catch(err){message(err.message,true);}
  }
  $('rainCard').onclick=()=>open();$('propsCard').onclick=()=>open('prop');
  if(online)streetKit();
  window.RainBrowser=Object.freeze({open});
})();
