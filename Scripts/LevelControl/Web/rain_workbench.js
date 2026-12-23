/* 旧场景库按需读取。初次载入只下载参数，选中原网格才下载拆件预览。 */
(function(){
  'use strict';
  let pending,models,manifest;
  const lookups=new Map();
  function script(name,file){
    if(window[name])return Promise.resolve(window[name]);
    if(!lookups.has(name))lookups.set(name,new Promise((ok,bad)=>{
      const el=document.createElement('script');el.src='Scripts/LevelControl/Web/'+file;
      el.onload=()=>ok(window[name]);el.onerror=()=>{lookups.delete(name);bad(Error('网格预览加载失败，请核对构件库。'));};
      document.head.append(el);
    }));
    return lookups.get(name);
  }
  async function ready(){
    if(RainLibrary.ready)return RainLibrary;
    if(!pending)pending=Promise.all(['/library/kits/rain_city/index.json','/ArtSource/RainCrossing/Signs/manifest.json']
      .map(path=>fetch(path,{cache:'no-cache'}).then(res=>{if(!res.ok)throw Error('原件库索引不可用。');return res.json();})))
      .then(([data,atlas])=>{
        manifest=atlas;
        RainLibrary.load(data);window.dispatchEvent(new Event('rain-library-ready'));return RainLibrary;
      }).catch(e=>{pending=null;throw e;});
    return pending;
  }
  function art(name){
    const rect=manifest?.regions?.[name]?.rect;
    if(rect){
      const [x,y,w,h]=rect,[a,b]=manifest.size;
      return `<i class="ra-art" style="aspect-ratio:${w}/${h};--art-${w>h?'w':'h'}:100%;background-image:url('/ArtSource/RainCrossing/Signs/T_Rain_Signs.png');background-size:${a/w*100}% ${b/h*100}%;background-position:${100*x/(a-w)}% ${100*y/(b-h)}%"></i>`;
    }
    const file={horizon:'Horizon',watchA:'WatchA',watchB:'WatchB'}[name];
    return file?`<img class="ra-art" alt="" src="/ArtSource/RainCrossing/Displays/T_Rain_${file}.png">`:'';
  }
  function apply(rows,diff){
    const removed=new Set(diff.remove),index=new Map(rows.filter(c=>!removed.has(c.id)).map(c=>[c.id,c]));
    for(const c of diff.put)index.set(c.id,c);
    return [...index.values()];
  }
  function merge(diff,extra){
    const removed=new Set([...diff.remove,...extra.remove]);
    const put=apply(diff.put,extra);for(const row of put)removed.delete(row.id);
    return {put,remove:[...removed]};
  }
  async function previews(rows){
    const output=new Map();
    let left=rows.filter(c=>c.assetPath);
    for(const [name,file,filter] of [['RainLibraryGeometry','rain_library_mesh.js','/RainLibrary/'],
      ['StreetPropsGeometry','street_props_mesh.js','/StreetProps'],['CityOriginal','city_original.js',null],['CityContext','city_context.js',null]]){
      if(!left.length)break;
      if(filter&&!left.some(c=>c.assetPath.includes(filter)))continue;
      const target=await script(name,file);
      const batch=await target.load(left.filter(c=>!target.has||target.has(c.assetPath)));
      for(const [key,mesh] of batch)output.set(key,mesh);
      left=left.filter(c=>!output.has(c.id));
    }
    return output;
  }
  async function meshes(rows){
    if(!window.RainLibraryGeometry){
      models??=new Promise((ok,bad)=>{
        const script=document.createElement('script');
        script.src='Scripts/LevelControl/Web/rain_library_mesh.js';
        script.onload=ok;script.onerror=()=>{models=null;bad(Error('未找到原件库网格。'));};
        document.head.append(script);
      });
      await models;
    }
    return RainLibraryGeometry.load(rows);
  }
  window.RainWorkbench=Object.freeze({ready,meshes,script,art,apply,merge,previews});
})();
