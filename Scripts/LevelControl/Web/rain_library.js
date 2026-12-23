/** 霁川原件与灯箱。在浏览器用 load(index) 装载，Node 同步读取同一个静态索引。 */
(function(root, factory) {
  'use strict';
  const api=factory();
  if (typeof module!=='undefined' && module.exports) {
    module.exports=api;
    api.load(require('../../../library/kits/rain_city/index.json'));
  } else root.RainLibrary=api;
})(typeof window==='undefined'?null:window,function() {
  'use strict';
  let db,entries,items,boards,hosts,buildings;
  const copy=x=>typeof structuredClone==='function'?structuredClone(x):JSON.parse(JSON.stringify(x));
  const rad=a=>a*Math.PI/180;
  const round=n=>Math.round(n*1e6)/1e6;
  const degrees=a=>round(((a+180)%360+360)%360-180);
  function number(n,lo,hi) {
    if (!Number.isFinite(n)||n<lo||n>hi) throw Error('请输入 '+lo+' 至 '+hi+' 范围内的数值');
    return n;
  }
  function vec(v) {
    if (!Array.isArray(v)||v.length!==3) throw Error('需要三个厘米坐标');
    return v.map(x=>number(x,-1e6,1e6));
  }
  function ready() {
    if(!db) throw Error('请先加载霁川原件库');
  }
  function load(data) {
    if (data?.id!=='rain_city'||data.version!==1||!data.hosts||!data.entries||!data.assets)
      throw Error('原件库版本不兼容');
    db=data;
    entries=new Map(data.entries.map(e=>[e.key,e]));
    items=new Map([...data.components,...data.signs.map(s=>s.component),...data.markings.map(s=>s.component)].map(c=>[c.id,c]));
    boards=new Map(data.signs.map(s=>[s.id,s]));
    buildings=new Map(data.buildings.flatMap(b=>[[b.id,b],[b.anchorId,b]]));
    hosts=new Map();
    for(const row of db.signs){
      if(!hosts.has(row.hostId)) hosts.set(row.hostId,[]);
      hosts.get(row.hostId).push(row);
    }
    return copy(data.stats);
  }
  function catalog(query='') {
    ready();
    const words=String(query||'').trim().toLowerCase().split(/\s+/);
    const rows=db.entries.filter(e=>{
      const text=[e.key,e.name,e.group,e.kind,e.tag,e.assetPath,e.hostId,e.buildingId,
        ...(db.assets[e.assetPath]?.slots||[])].join(' ').toLowerCase();
      return words.every(w=>text.includes(w));
    });
    return {count:rows.length,entries:copy(rows),stats:copy(db.stats)};
  }
  function markings() { ready();return copy(db.markings); }
  function asset(path) { ready();return db.assets[path]?copy(db.assets[path]):null; }
  function place(key,originCm=null,instance=null) {
    ready();
    const entry=entries.get(key);
    if(!entry) throw Error('原件库中没有 '+key);
    if(instance!==null&&(typeof instance!=='string'||!/^[\w\u4e00-\u9fff][\w\u4e00-\u9fff./-]*$/.test(instance)||
        instance.split('/').some(p=>!p||['.','..','constructor','__proto__','prototype'].includes(p))))
      throw Error('请提供稳定且唯一的实例编号');
    const rows=entry.ids.map(id=>copy(items.get(id)));
    const delta=[0,0,0];
    if(originCm!==null){
      const p=vec(originCm),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(const c of rows){
        const a=rad(c.yawDegrees||0),co=Math.abs(Math.cos(a)),si=Math.abs(Math.sin(a));
        const [w,d]=c.sizeCm,ext=[(w*co+d*si)/2,(w*si+d*co)/2,0];
        for(let i=0;i<3;i++){
          lo[i]=Math.min(lo[i],c.positionCm[i]-ext[i]);
          hi[i]=Math.max(hi[i],c.positionCm[i]+ext[i]);
        }
      }
      for(let i=0;i<3;i++) delta[i]=p[i]-(lo[i]+hi[i])/2;
    }
    for(const row of rows){
      if(instance!==null){
        row.rainSourceId=row.id;
        row.id=rows.length===1?instance:instance+'/'+row.id;
        if(entry.kind==='building'){
          row.rainClone=instance;
          row.id=instance+'/'+row.rainSourceId;
        }
        if(row.id.length>96) throw Error('实例路径超过 96 字符，请缩短实例编号');
        delete row.liveEnvironment;
      }
      if(originCm!==null)row.positionCm=vec(row.positionCm.map((x,i)=>round(x+delta[i])));
    }
    return rows;
  }

  function hostPose(row,live) {
    const origin=items.get(row.hostId), h=live||origin;
    const [sx,sy,sz]=h.sizeCm.map((x,i)=>number(x/origin.sizeCm[i],.000001,100000));
    const x=(row.positionCm[0]-origin.positionCm[0])*sx*(h.mirrorX?-1:1);
    const y=(row.positionCm[1]-origin.positionCm[1])*sy;
    const a=rad((h.yawDegrees||0)-origin.yawDegrees);
    const co=Math.cos(a),si=Math.sin(a);
    const z=(h.elevationCm??h.positionCm[2])+(row.positionCm[2]-origin.positionCm[2])*sz;
    const rot=rad(row.yawDegrees);
    const width=Math.hypot(sx*Math.cos(rot),sy*Math.sin(rot));
    const depth=Math.hypot(sx*Math.sin(rot),sy*Math.cos(rot));
    const yaw=degrees(a*180/Math.PI+(h.mirrorX?-1:1)*Math.atan2(sy*Math.sin(rot),sx*Math.cos(rot))*180/Math.PI);
    return {p:[h.positionCm[0]+x*co-y*si,h.positionCm[1]+x*si+y*co,z],yaw,width,depth,height:sz};
  }
  function resolve(row,host,edit={}) {
    const source=edit.replacementId?boards.get(edit.replacementId):row;
    if(!source)throw Error('要替换的灯箱编号不存在');
    const pose=hostPose(row,host),a=rad(pose.yaw);
    const [x,y,z]=vec(edit.offsetCm||[0,0,0]);
    const p=vec([pose.p[0]+x*Math.cos(a)-y*Math.sin(a),pose.p[1]+x*Math.sin(a)+y*Math.cos(a),pose.p[2]+z].map(round));
    const dims=[(edit.widthCm??row.widthCm)*pose.width,source.sizeCm[1]*pose.depth,(edit.heightCm??row.heightCm)*pose.height]
      .map(n=>number(round(Math.max(1,n)),1,100000));
    const c=copy(source.component);
    c.id=row.id;c.positionCm=p;c.yawDegrees=degrees(pose.yaw+(edit.yawDelta||0));c.sizeCm=dims;
    c.groupId=row.buildingKey;
    c.rainSign={id:row.id,buildingId:row.buildingId,hostId:row.hostId};
    if(host?.mirrorX)c.mirrorX=true;
    if(host?.terrainShiftCm!=null)c.terrainShiftCm=host.terrainShiftCm;
    return {...copy(row),name:source.name,label:source.label,art:source.art,slot:source.slot,component:c,
      positionCm:p,sizeCm:dims,yawDegrees:c.yawDegrees,widthCm:dims[0],heightCm:dims[2],hidden:!!edit.hidden,
      offsetCm:[x,y,z],replacementId:edit.replacementId||null,sourceLabel:row.label,sourceArt:row.art,
      split:!!host?.rainSplit};
  }
  function group(id) {
    if(!id)return db.signs;
    const b=buildings.get(id);
    return b?db.signs.filter(s=>s.buildingId===b.anchorId):[];
  }
  function scope(rows,prefix){
    return rows.filter(c=>c.rainClone===prefix&&c.id.startsWith(prefix+'/')).map(c=>{
      const v={...c,id:c.id.slice(prefix.length+1)};delete v.rainClone;
      if(c.rainSign)v.rainSign=Object.fromEntries(Object.entries(c.rainSign).map(([k,value])=>
        [k,typeof value==='string'&&value.startsWith(prefix+'/')?value.slice(prefix.length+1):value]));
      return v;
    });
  }
  function attachPrefix(c,prefix){
    const v={...c,id:prefix+'/'+c.id,rainClone:prefix};
    if(v.id.length>96)throw Error('副本编号过长。');
    if(c.rainSign)v.rainSign=Object.fromEntries(Object.entries(c.rainSign).map(([k,value])=>[k,prefix+'/'+value]));
    return v;
  }
  const scopedPatch=(result,prefix)=>({put:result.put.map(c=>attachPrefix(c,prefix)),remove:result.remove.map(id=>prefix+'/'+id)});
  function signs(buildingId=null,components=null) {
    ready();
    const prefix=components?.find(c=>c.id===buildingId)?.rainClone;
    if(prefix)return signs(buildingId.slice(prefix.length+1),scope(components,prefix))
      .map(row=>({...row,component:attachPrefix(row.component,prefix)}));
    const index=components?new Map(components.map(c=>[c.id,c])):null;
    const rows=[];
    for(const r of group(buildingId)){
      const h=index?.get(r.hostId);
      if(index&&(!h||h.kind!=='asset_mesh'||![db.hosts[r.hostId].originalPath,db.hosts[r.hostId].assetPath].includes(h.assetPath)))continue;
      rows.push(resolve(r,h,h?.rainSplit?.edits?.[r.id]));
    }
    return rows;
  }

  function updated(row,host,prior,change) {
    if(!change||Array.isArray(change)||typeof change!=='object')throw Error('灯箱参数应为对象');
    const result={...prior},pose=hostPose(row,host);
    for(const [key,val] of Object.entries(change)){
      if(key==='hidden'&&typeof val==='boolean')result.hidden=val;
      else if(key==='offsetCm')result[key]=vec(val);
      else if(key==='widthCm')result.widthCm=number(val,1,50000)/pose.width;
      else if(key==='heightCm')result.heightCm=number(val,1,50000)/pose.height;
      else if(key==='yawDegrees')result.yawDelta=degrees(number(val,-360,360)-pose.yaw);
      else if(key==='replacementId'&&(val===null||boards.has(val)))result[key]=val;
      else throw Error('未知或非法的灯箱设置 '+key);
    }
    return result;
  }
  function same(a,b) {
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
  }
  function patch(index,requested) {
    const put=[],remove=[];
    for (const [id,next] of requested) {
      const current=index.get(id);
      if(same(current,next))continue;
      if(current?.locked||current?.generatedBy)throw Error('请先检查被锁定或派生的原件 '+id);
      if(next)put.push(next);
      else if(current)remove.push(id);
    }
    return {put,remove};
  }
  function children(index,id,h,requested) {
    for (const row of hosts.get(id)||[]) {
      const current=index.get(row.id);
      const owned=current?.rainSign?.hostId===id&&current.rainSign.id===row.id;
      if(!h?.rainSplit){
        if(owned)requested.set(row.id,null);
        continue;
      }
      if(current&&!owned)throw Error('灯箱编号已被其他构件占用 '+row.id);
      const actual=resolve(row,h,h.rainSplit.edits[row.id]);
      requested.set(row.id,actual.hidden?null:actual.component);
    }
  }
  function attached(host){
    ready();
    const rows=host?.cityBoards||[];
    if(!Array.isArray(rows)||rows.length>64)throw Error('单栋最多添加 64 块广告。');
    const keys=new Set(),result=[];
    for(const item of rows){
      if(!item||!boards.has(item.sourceId)||typeof item.key!=='string'||!/^[a-z0-9_-]{5,32}$/.test(item.key)||
         keys.has(item.key)||typeof item.hidden!=='boolean')throw Error('广告编号、素材或可见性无效。');
      keys.add(item.key);
      const src=boards.get(item.sourceId),c=copy(src.component),[x,y,z]=vec(item.offsetCm);
      const angle=rad(host.yawDegrees||0),co=Math.cos(angle),si=Math.sin(angle);
      c.id='city/board/'+item.key;
      c.positionCm=vec([host.positionCm[0]+co*x-si*y,host.positionCm[1]+si*x+co*y,
        (host.elevationCm??host.positionCm[2])+z].map(round));
      c.sizeCm=[number(item.widthCm,5,50000),Math.max(1,src.sizeCm[1]),number(item.heightCm,5,50000)];
      c.yawDegrees=degrees((host.yawDegrees||0)+number(item.yawDegrees,-360,360));
      c.rainBoard={hostId:host.id,key:item.key,sourceId:item.sourceId};
      c.editorGroup='建筑广告';c.groupId=host.groupId||host.cityKey||host.id;
      if(host.terrainShiftCm!=null)c.terrainShiftCm=host.terrainShiftCm;
      result.push({...copy(item),name:src.name,art:src.art,component:c});
    }
    return result;
  }
  function sync(components,scoped=false) {
    ready();
    const requested=new Map(),index=new Map(components.map(c=>[c.id,c]));
    for(const id of hosts.keys())children(index,id,index.get(id),requested);
    if(!scoped){
      const clones=new Set(components.map(c=>c.rainClone).filter(Boolean));
      for(const key of clones){
        const diff=scopedPatch(sync(scope(components,key),true),key);
        for(const c of diff.put)requested.set(c.id,c);
        for(const id of diff.remove)requested.set(id,null);
      }
      const managed=new Set();
      for(const host of components){
        if(!host.cityBoards)continue;
        if(host.rainSign||host.rainBoard||host.generatedBy||!['asset_mesh','city_building'].includes(host.kind))
          throw Error('请只把广告挂在建筑上。');
        for(const b of attached(host)){
          const c=b.component,existing=index.get(c.id);
          if(managed.has(c.id)||existing&&(existing.rainBoard?.hostId!==host.id||existing.rainBoard.key!==b.key))
            throw Error('广告编号冲突 '+c.id);
          managed.add(c.id);requested.set(c.id,b.hidden?null:c);
        }
      }
      for(const c of components)if(c.rainBoard&&!managed.has(c.id))requested.set(c.id,null);
    }
    return patch(index,requested);
  }
  function split(components,buildingId,edits={}) {
    ready();
    const prefix=components.find(c=>c.id===buildingId)?.rainClone;
    if(prefix)return scopedPatch(split(scope(components,prefix),buildingId.slice(prefix.length+1),edits),prefix);
    const list=group(buildingId);
    if(!buildingId||!list.length)throw Error('此楼没有可拆卸原广告');
    const index=new Map(components.map(c=>[c.id,c]));
    if(index.size!==components.length)throw Error('存在重复构件编号');
    const reset=edits===null;
    if(!reset&&(!edits||typeof edits!=='object'||Array.isArray(edits)))throw Error('灯箱变更应按原编号提交');
    const keys=Object.keys(edits||{});
    const wanted=new Set(list.map(s=>s.id));
    if(keys.some(id=>!wanted.has(id)))throw Error('不能跨建筑修改灯箱');
    const requested=new Map();
    for(const id of new Set((keys.length?keys.map(k=>boards.get(k)):list).map(r=>r.hostId))){
      const current=index.get(id),src=db.hosts[id];
      if(!current&&!keys.length)continue;
      if(!current||current.kind!=='asset_mesh'||current.assetPath!==(current.rainSplit?src.assetPath:src.originalPath))
        throw Error('原楼件已被改建或替换，无法拆分 '+id);
      if(current.locked||current.generatedBy)throw Error('请先解锁原楼件 '+id);
      const h=copy(current),changes=copy(h.rainSplit?.edits||{});
      for(const k of keys){
        const r=boards.get(k);
        if(r.hostId!==id)continue;
        if(edits[k]===null)delete changes[k];
        else changes[k]=updated(r,h,changes[k],edits[k]);
      }
      if(reset||(keys.length&&!Object.keys(changes).length)){
        h.assetPath=src.originalPath;
        delete h.rainSplit;
      }else{
        h.assetPath=src.assetPath;
        h.rainSplit={version:1,originalPath:src.originalPath,edits:changes};
      }
      requested.set(id,h);
      children(index,id,h,requested);
    }
    return patch(index,requested);
  }
  return Object.freeze({load,catalog,place,signs,split,sync,attached,markings,asset,get ready(){return !!db;}});
});
