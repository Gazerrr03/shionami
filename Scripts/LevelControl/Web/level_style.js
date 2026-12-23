/* 场景题材选择实物构件，显示模式只改工作台着色。按当前关卡记忆，两项独立。 */
(function(){
  'use strict';
  const themes={
    default:{title:'通用白盒',hint:'从地面和墙体开始，或插入带门洞、楼梯和高台的样例。',icon:'M5 10 17 4 29 10 17 16ZM5 10V23L17 29 29 23V10M17 16V29'},
    facility:{title:'室内设施',key:'city/shutter',series:'city',starter:'金属卷帘',icon:'M5 29V6H29V29ZM9 29V10H25V29M9 15H25M9 20H25M9 25H25',hint:'金属板、护边、检修平台和走道。搭好白盒后圈选区域深化。'},
    ruins:{title:'山谷遗迹',key:'garden/w10_upperbrickwall',series:'garden',starter:'残墙',icon:'M2 30L12 9L19 21L23 16L32 30ZM13 30V22H21V30M8 18H15',hint:'石砌墙垛、砖基和凿石铺地。按原有高差铺设台阶与斜面。'},
    city:{title:'现代街区',key:'city/arcade',starter:'两层街廊',image:'metro_facade/thumb.png',hint:'两层商铺、街道设施和街廊构件'},
    garden:{title:'花园门廊',key:'garden/gallery',starter:'花园门廊',image:'garden_wuchang/thumbs/gallery.png',hint:'拱券、柱廊与花园铺装'},
    wuchang:{title:'武昌骑楼',key:'wuchang/portico',starter:'骑楼街景',image:'garden_wuchang/thumbs/portico.png',hint:'骑楼、门楼和沿街小品'},
    aurelle:{title:'星仪街区',key:'aurelle/clock',starter:'星仪钟楼',image:'aurelle/thumbs/clock.png',hint:'钟楼、洋房与圆角剧院'},
    hudson:{title:'纽约街景',key:'hudson/bookshop',starter:'街角书店',image:'hudson/thumbs/bookshop.png',hint:'街角书店、石灰岩老楼、图书馆与红砖咖啡馆'},
    'gothic-church':{title:'哥特教堂',key:'gothic-church/vault1',starter:'肋拱与拱廊',icon:'M4 30V15L8 4 12 15 17 9 22 15 26 4 30 15V30ZM12 30V24Q12 20 17 16Q22 20 22 24V30M4 15H12V30M22 30V15H30',hint:'肋拱、拱廊支撑和教堂立面'}
  };
  const field=$('sceneStyle'),finish=$('whiteStyle');
  const context=()=>({scene:field.value,title:themes[field.value]?.title,starter:themes[field.value]?.key,display:finish.value});
  const active=()=>themes[field.value]||themes.default;
  let touched=false,chain=Promise.resolve();
  for(const [key,t] of Object.entries(themes)){
    if(!online&&key!=='default'&&!['garden','wuchang','aurelle'].includes(key))continue;
    field.add(new Option(t.title,key));
    const b=document.createElement('button');b.dataset.theme=key;
    b.innerHTML=(t.image?'<img alt="" src="library/kits/'+t.image+'">':
      '<svg viewBox="0 0 34 34" aria-hidden="true"><path d="'+t.icon+'"/></svg>')+'<span>'+t.title+'</span>';
    b.onclick=()=>{field.value=key;refresh(true);};
    $('styleTiles').append(b);
  }
  function refresh(save){
    const t=active();
    for(const b of $('styleTiles').children)b.setAttribute('aria-pressed',String(b.dataset.theme===field.value));
    $('themeKit').hidden=$('sceneAssemble').hidden=!t.key;
    $('themeStart').textContent='＋ '+(t.starter||'起步组合');
    $('sceneAssemble').textContent='搭建'+(t.starter||'');
    $('blankFloor').classList.toggle('main',!t.key);
    $('heightSample').hidden=!!t.key&&!t.series;
    $('styleHint').textContent=t.hint;
    $('finishKey').hidden=finish.value!=='function';
    if(save){
      touched=true;
      const value={scene:field.value,display:finish.value};
      if(online)chain=chain.then(()=>api('level-style',value)).catch(report);
      else localStorage.setItem('ll-level-style-file',JSON.stringify(value));
    }
    paint();
  }
  field.onchange=finish.onchange=()=>refresh(true);
  async function entries(query=''){
    const data=online?(await api('catalog',{query})).entries:catalog;
    if(query||!active().key)return data;
    const prefix=(active().series||field.value)+'/';
    return data.filter(e=>e.key.startsWith(prefix)).sort((a,b)=>Number(b.key===active().key)-Number(a.key===active().key));
  }
  async function offline(series){
    const [name,file]=series==='aurelle'?['Aurelle','aurelle']:['GardenWuchang','garden_wuchang'];
    if(!window[name])await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='Scripts/LevelControl/Web/'+file+'.js';
      script.onload=resolve;script.onerror=()=>reject(Error('无法载入本地构件'));document.head.append(script);
    });
    await window[name].ready;
    return window[name];
  }
  async function parts(key,originCm,instance,version){
    const params={key,originCm,instance};
    const recipe=online?await api('library',params):(await offline(key.split('/')[0])).design(params);
    if(!recipe.components?.length||recipe.replaces?.some(k=>objects.has(k)))throw Error('请在构件库中核对组合与替换关系。');
    if(version&&recipe.components.some(c=>c.kit?.version!==version))throw Error('构件版本变化，请重新读取。');
    return recipe.components;
  }
  async function insert(){
    if(pending||drag||!active().key)return;
    const t=active(),{revision,draftId}=draft;
    $('themeStart').disabled=$('sceneAssemble').disabled=true;
    try{
      const origin=[snap(cam.x),snap(cam.y),LevelTools.base()];
      const items=await parts(t.key,origin,'scene_'+crypto.randomUUID().slice(0,10));
      if(draftId!==draft.draftId||revision!==draft.revision||active()!==t)throw Error('场景或风格已改变，请重新放置。');
      await patch(items,[],{strictRevision:true,draftId,revision});
      $('level').value='all';
      choose('pick');select([]);focusSelection(items.map(c=>c.id));
      note(t.starter+' · 已按构件库装配 '+items.length+' 件。可一次撤销。');
    }finally{$('themeStart').disabled=$('sceneAssemble').disabled=false;}
  }
  $('themeStart').onclick=$('sceneAssemble').onclick=()=>insert().catch(report);
  $('themeLibrary').onclick=async()=>{
    if(!online)return openCollection(field.value);
    await refreshCatalog();LayoutPanels.chooseSeries(active().series||field.value);$('library').showModal();$('search').focus();
  };
  const applies=c=>!c.generatedBy&&c.kind!=='line'&&!['city_building','city_kit'].includes(c.kind);
  const category=c=>['stairs','ramp'].includes(c.kind)?2:c.kind==='platform'?1:
    ['box','wall','arc_wall','low_wall','door_wall','window_wall','pillar','round_pillar'].includes(c.kind)?3:c.kind==='asset_mesh'?4:0;
  const colors=[0xe8ecef,0x85b9de,0xf2ac62,0x838f99,0x91c6b2];
  function color(c){
    if(!applies(c))return 0;
    return {white:0xffffff,gray:[0xe8eaed,0xbfc4c8,0xaab2bb,0x939ba1,0xc5cace][category(c)],
      function:colors[category(c)],grid:0xe5ebef}[finish.value];
  }
  function pigment(c){
    if(!applies(c))return 0;
    return {white:20,gray:30+category(c),function:40+category(c),grid:50}[finish.value];
  }
  let tile,step=0;
  function planFill(c,prior,ctx){
    if(!applies(c))return prior;
    if(finish.value!=='grid')return '#'+color(c).toString(16).padStart(6,'0');
    const pixels=100*cam.scale;
    if(pixels<4)return '#e4e9ec';
    if(!tile||step!==pixels){
      step=pixels;
      const v=document.createElement('canvas');v.width=v.height=Math.max(4,Math.round(step));
      const g=v.getContext('2d');g.fillStyle='#e4eaee';g.fillRect(0,0,v.width,v.height);
      g.fillStyle='#aab7c0';g.fillRect(0,0,1,v.height);g.fillRect(0,0,v.width,1);
      tile=ctx.createPattern(v,'repeat');
    }
    const [x,y]=screen([0,0]);
    tile.setTransform(new DOMMatrix().translate(x,y).scale(step/Math.round(step)));
    return tile;
  }
  function grid(lid,l,w,h,slope,proj,edge){
    if(Math.min(l,w)*cam.scale<5)return;
    const col=[.55,.61,.66],mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
    function band(a,b,c,d,len){
      for(let j=100;j<len&&j<25700;j+=100)edge(proj(mix(a,b,j/len)),proj(mix(d,c,j/len)),col);
    }
    const cover=lid.map(p=>[p[0],p[1],p[2]+.3]);
    for(let i=0;i<4;i++){
      const a=cover[i],b=cover[(i+1)%4],len=i%2?w:l;
      if(i<2)band(a,b,cover[i+2],cover[(i+3)%4],len);
      if(slope)continue;
      const low=p=>[p[0],p[1],p[2]-h];
      band(a,b,low(b),low(a),len);
      band(a,low(a),low(b),b,h);
    }
  }
  window.LevelStyle=Object.freeze({entries,context,parts,applies,planFill,color,pigment,grid});
  refresh(false);
  (async()=>{
    const saved=online?await api('level-style'):JSON.parse(localStorage.getItem('ll-level-style-file')||'{}');
    if(!saved||touched)return;
    if([...field.options].some(t=>t.value===saved.scene))field.value=saved.scene;
    if(['white','gray','function','grid'].includes(saved.display))finish.value=saved.display;
    refresh(false);
  })().catch(report);
})();
