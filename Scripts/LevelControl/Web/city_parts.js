/* 立面表按稳定 uid 编辑。楼层与沿面区间分离，选中行、视角和拖动状态不写入场景。 */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('./city_skins.js'));
  else root.CityParts=factory(root.CitySkins);
})(typeof window!=='undefined'?window:null,function(skins){
  'use strict';
  const kinds=Object.freeze({window:'局部窗段',balcony:'内收阳台',walk:'内收走廊',project:'外挑阳台',bay:'凸窗',plain:'装饰带'});
  const limits=k=>k==='project'?[80,300]:k==='bay'?[30,180]:[120,450];
  const overlap=(a,b)=>a.id===b.id&&a.fromFloor<=b.toFloor&&b.fromFloor<=a.toFloor&&a.startPct<b.endPct&&b.startPct<a.endPct;
  const layers=(e,id)=>[...(e?.pieces||[])].filter(p=>p.id===id);
  const inks={stone:'#B6AC9D',concrete:'#B0B5B6',metal:'#667B8E',brick:'#955D48',oak:'#A17E57'};
  function clean(e){
    if(!e)return undefined;
    if(!e.pieces?.length)delete e.pieces;
    if(!e.zones?.length)delete e.zones;
    return e.pieces||e.zones||e.faces.length||e.openings||e.roof?e:undefined;
  }
  function nextUid(e){
    const used=new Set((e.pieces||[]).map(p=>p.uid));
    for(let n=1;n<=129;n++){const uid='p'+n.toString(36);if(!used.has(uid))return uid;}
    throw Error('整栋最多支持 128 个局部构件。');
  }
  function defaults(desc,kind,uid){
    if(!Object.hasOwn(kinds,kind))throw Error('未识别的外墙构件。');
    return {...skins.defaults(desc),uid,name:kinds[kind],enabled:true,kind,
      depthCm:kind==='project'?135:kind==='bay'?65:180,
      window:kind==='window'?'tall':kind==='bay'?'grid':'inherit',feature:kind==='plain'?'band':'none'};
  }
  function migrate(e,sideId){
    // 只在第一次添加或拆分时把旧内收位置变成表行。原立面底色与整面窗式保持独立。
    for(const f of e.faces){
      if(f.id!==sideId||f.kind==='plain'&&f.feature==='none')continue;
      if((e.pieces?.length||0)>=128)throw Error('构件总数超出 128，请先减少分段。');
      const uid=nextUid(e);
      (e.pieces??=[]).push({...f,uid,name:kinds[f.kind]+' · 原有',enabled:true,material:'inherit',window:'inherit'});
      f.kind='plain';f.feature='none';
    }
    return e;
  }
  function resolve(s,item,level=item.fromFloor){
    const e=s.envelope,hit=f=>f.fromFloor<=level&&level<=f.toFloor;
    const own=item.uid&&item.material!=='inherit'?item:null;
    const face=item.uid?e?.faces.find(f=>f.id===item.id&&hit(f)):item;
    const zone=e?.zones?.find(hit);
    if(own)return {...own,source:'本构件'};
    if(face&&face.material!=='inherit')return {...face,source:'本面分层'};
    if(zone)return {...zone,source:zone.id==='podium'?'裙房':'顶部'};
    return {...s.style,source:'整栋主体'};
  }
  function free(d,p,rows,duplicate=false){
    const reserved=rows.filter(t=>t.enabled&&t.id===p.id);
    const minCm=['balcony','walk','project'].includes(p.kind)?210:p.kind==='bay'?150:110;
    const minPct=Math.ceil(100*minCm/d.length);
    const requested=duplicate?p.endPct-p.startPct:Math.max(22,minPct);
    const h=p.toFloor-p.fromFloor;
    const span=d.maxFloor-d.minFloor;
    const levels=Array.from({length:span-h+1},(_,i)=>d.minFloor+i);
    levels.sort((a,b)=>Math.abs(a-p.fromFloor)-Math.abs(b-p.fromFloor)||b-a);
    const validWidth=duplicate?requested:minPct;
    for(const lo of levels){
      const bars=reserved.filter(t=>t.fromFloor<=lo+h&&t.toFloor>=lo).sort((a,b)=>a.startPct-b.startPct);
      const gap=Math.max(2,Math.ceil(2800/d.length));
      const margin=2*gap+validWidth<=100?gap:0;
      let start=margin;
      const gaps=[];
      for(const r of [...bars,{startPct:100-margin+gap,endPct:100}]){
        const end=r.startPct-gap;
        if(end-start>=validWidth)gaps.push([start,end]);
        start=Math.max(start,r.endPct+gap);
      }
      if(!gaps.length)continue;
      if(duplicate)gaps.sort(([a],[b])=>Number(b>=p.endPct)-Number(a>=p.endPct));
      const [a,b]=gaps.find(([a,b])=>b-a>=requested)||gaps[0];
      const width=Math.min(requested,b-a);
      return {...p,startPct:a,endPct:a+width,fromFloor:lo,toFloor:lo+h};
    }
    throw Error('没有合适的连续空位。请缩短构件或楼层范围，也可以先停用一行。');
  }
  function add(e,d,kind,source,reference){
    if(d.finishOnly)throw Error(d.tip||'这个面仅支持饰面。');
    migrate(e,d.id);
    if((e.pieces?.length||0)>=128)throw Error('整栋最多支持 128 个局部构件。');
    const uid=nextUid(e);
    let item;
    if(source){
      item={...source,uid,id:d.id,name:Array.from(source.name).slice(0,20).join('')+' 副本',enabled:true};
    }else{
      item=defaults(d,kind,uid);
      const lower=reference?.fromFloor??Math.min(d.maxFloor,Math.max(d.minFloor,2));
      item.fromFloor=lower;
      item.toFloor=reference?.toFloor??Math.min(d.maxFloor,lower+2);
      const n=layers(e,d.id).filter(p=>p.kind===kind).length;
      if(n)item.name+=' '+(n+1);
    }
    const placed=free(d,item,e.pieces||[],!!source);
    (e.pieces??=[]).push(placed);
    return placed;
  }
  function adapt(s,before){
    if(!s.envelope)return;
    const e=structuredClone(s.envelope);
    if(e.faces.length||e.pieces?.length){
      const old=new Map(skins.list(before).map(d=>[d.id,d]));
      const sides=new Map(skins.list(s).map(d=>[d.id,d]));
      for(const t of [...e.faces,...(e.pieces||[])]){
        const d=sides.get(t.id);
        if(!d)throw Error('轮廓变化会移除已编辑的立面，请先处理「'+(old.get(t.id)?.label||t.id)+'」上的设置。');
        if(t.fromFloor>d.maxFloor)throw Error('请先调整「'+(t.name||d.label)+'」的起始楼层。');
        if(!t.uid&&t.toFloor===old.get(t.id)?.maxFloor||t.toFloor>d.maxFloor)t.toFloor=d.maxFloor;
      }
    }
    const floors=s.params.floors;
    if(e.zones?.length&&floors!==before.params.floors){
      const lower=e.zones.find(t=>t.id==='podium'),upper=e.zones.find(t=>t.id==='crown');
      if(upper){
        upper.fromFloor=Math.max(1,floors-(upper.toFloor-upper.fromFloor));upper.toFloor=floors;
      }
      if(lower)lower.toFloor=Math.min(lower.toFloor,floors);
      if(upper&&lower&&lower.toFloor>=upper.fromFloor)throw Error('裙房和顶部范围重叠，请先减少色区层数。');
    }
    if(e.openings){
      if(floors<2)delete e.openings;
      else e.openings.fromFloor=Math.min(floors,e.openings.fromFloor);
    }
    const result=clean(e);
    if(result)s.envelope=result;else delete s.envelope;
  }
  return Object.freeze({kinds,limits,overlap,layers,inks,clean,nextUid,defaults,migrate,resolve,free,add,adapt});
});

