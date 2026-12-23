/* 资源库与街区规则沿用原有本地协议。预览规则不改草案，不向 UE 发送命令。 */
(function(){
  'use strict';
  const families=new Map([['city','现代城市'],['modules','基础构件'],['gothic-church','哥特教堂'],
    ['sophia-library','图书馆'],['academy','学院'],['aurelle','星仪街区'],['garden','花园门廊'],['wuchang','武昌街区'],['hudson','纽约街景']]);
  const prefix=c=>c.key.split('/')[0];
  let active='',cachedList=[],cachedPackages=[];
  function entries(list,installed){
    cachedList=list;cachedPackages=installed;
    const titles=new Map(families);
    for(const c of list)if(!titles.has(prefix(c))){
      const pkg=installed.find(p=>p.id===c.package);
      titles.set(prefix(c),pkg?.title||prefix(c));
    }
    if(!list.some(c=>prefix(c)===active))active='';
    const q=$('search').value.trim().toLocaleLowerCase(),kind=$('entryType').value;
    const byTitle=new Map();
    for(const c of list){
      const series=prefix(c);
      if(kind&&kind!==c.entryType)continue;
      if(q&&!(titles.get(series)+' '+JSON.stringify(c)).toLocaleLowerCase().includes(q))continue;
      if(!byTitle.has(series))byTitle.set(series,[]);
      byTitle.get(series).push(c);
    }
    const keys=[...titles.keys()].filter(k=>list.some(c=>prefix(c)===k));
    const counts=keys.map(k=>[k,titles.get(k),byTitle.get(k)?.length||0]);
    counts.unshift(['','全部系列',[...byTitle.values()].reduce((n,r)=>n+r.length,0)]);
    $('series').innerHTML=counts.map(([key,name,n])=>'<button data-series="'+esc(key)+'" aria-pressed="'+(active===key)+
      '"><span>'+esc(name)+'</span><small>'+n+'</small></button>').join('');
    const family=byTitle.get('aurelle');
    if(family)family.sort((a,b)=>Number(b.entryType==='assembly')-Number(a.entryType==='assembly'));
    for(const key of ['garden','wuchang','hudson']){
      byTitle.get(key)?.sort((a,b)=>b.parts-a.parts);
    }
    const results=active?byTitle.get(active)||[]:keys.flatMap(k=>byTitle.get(k)||[]);
    $('kitNote').textContent=(active?titles.get(active):'全部系列')+'　/　'+results.length+' 条配方';
    $('entries').innerHTML=results.map(c=>'<button class="entry" data-key="'+esc(c.key)+'" title="加入草案 · '+esc(c.title)+
      '"><i>'+ (c.entryType==='module'?'单件':'装配')+'</i><span>'+esc(c.title)+'<small>'+esc(c.key)+'</small></span>'+
      '<b>'+c.parts+' 件</b><em>＋</em></button>').join('')||
      '<div class="noItems">没有匹配结果。<button data-clear>清除筛选</button></div>';
    for(const button of $('entries').querySelectorAll('button:is([data-key^="aurelle/"],[data-key^="garden/"],[data-key^="wuchang/"],[data-key^="hudson/"])')){
      const [series,id]=button.dataset.key.split('/');
      const folder=['garden','wuchang'].includes(series)?'garden_wuchang':series;
      const img=document.createElement('img');
      img.alt='';img.loading='lazy';
      img.src='library/kits/'+folder+'/thumbs/'+encodeURIComponent(id)+'.png';
      button.classList.add('withPreview');
      button.firstElementChild.before(img);
    }
    $('entries').scrollTop=0;
  }
  const refresh=()=>entries(cachedList,cachedPackages);
  $('series').onclick=e=>{
    const b=e.target.closest('button[data-series]');
    if(!b)return;
    active=b.dataset.series;refresh();
    $('series').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
  $('entryType').onchange=refresh;
  $('entries').addEventListener('click',e=>{
    if(!e.target.closest('[data-clear]'))return;
    active=$('search').value=$('entryType').value='';refresh();
  });
  $('originCenter').onclick=()=>{
    $('ox').value=snap(cam.x);$('oy').value=snap(cam.y);
  };
  if(!online)$('kit').title='此功能需要本机协作服务';
  function chooseSeries(id){
    active=id;
    $('search').value=$('entryType').value='';
    refresh();
  }
  window.LayoutPanels=Object.freeze({entries,chooseSeries,rules:()=>StreetCanvas.rules(),selectedLot:()=>StreetCanvas.selectedLot()});
})();
