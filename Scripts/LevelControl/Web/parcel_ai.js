/* 输入地块快照，返回可由原生建筑编辑器继续修改的构件。计算阶段没有草案写入或网络请求。 */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)
    module.exports=factory(require('./city_recipe.js'),require('./city_form.js'));
  else root.ParcelAI=factory(root.CityRecipe,root.CityForm);
})(typeof window!=='undefined'?window:null,function(R,F){
  'use strict';
  const limits=Object.freeze({maxLots:24,minHeightCm:260,maxHeightCm:24410,maxVolumeM3:5500000,totalVolumeM3:132000000});
  const uses={
    commercial:{label:'沿街商业',use:'shop',ground:520,floor:410,cap:80,bay:410,window:'tall',material:'stone'},
    office:{label:'办公楼',use:'office',ground:470,floor:380,cap:110,bay:345,window:'curtain',material:'metal'},
    residential:{label:'住宅楼',use:'home',ground:360,floor:310,cap:75,bay:300,window:'grid',material:'brick'}
  };
  const materials=['stone','concrete','metal','brick'],windows=['grid','ribbon','curtain','tall'];
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const range=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const record=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj);
  const exact=(obj,fields)=>record(obj)&&Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k));
  const fixed=n=>Math.round(n*1000)/1000;
  const area=ring=>Math.abs(F.lots.area(ring))/10000;

  const skin=()=>typeof module!=='undefined'&&module.exports?require('./parcel_facade.js'):window.ParcelFacade;
  const grades=['P2','P3'],patterns=['flat','band','frame','fins','shade','bay','balcony','project','walk'];
  function checkSkin(f,grade){
    must(exact(f,['priority','pattern','rhythm','color','accent','litPct'])&&grades.includes(f.priority)&&
      (grade==='auto'||grade===f.priority)&&[f.color,f.accent].every(v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v))&&
      range(f.litPct,0,100)&&patterns.includes(f.pattern)&&(f.priority==='P2'||f.pattern==='flat')&&
      ['regular','alternate','center'].includes(f.rhythm),'立面颜色、等级、亮窗率或构件类型无效。');
  }
  function preset(grade,index,usage,material){
    const priority=grade==='auto'?(index%4===0?'P2':'P3'):grade;
    const home=usage==='residential',shop=usage==='commercial';
    return {priority,pattern:priority==='P3'?'flat':home?'balcony':shop?'frame':'fins',
      rhythm:home?'alternate':'regular',color:R.style(material).color,accent:home?'#C19978':'#6B828B',litPct:shop?68:home?45:54};
  }
  function summary(b,i){
    const p=b.cityForm,finish=b.cityStyle,priority=p?.priority??'P3';
    must(b.kind==='city_building'&&!b.locked&&grades.includes(priority)&&!b.cityMassing&&!b.cityDetail&&
      !b.cityAccess&&!b.cityPlan,'请选择未锁定的 P2 或 P3 参数楼。');
    const used=new Set([...(b.cityEnvelope?.faces||[]),...(b.cityEnvelope?.pieces||[])].map(x=>x.id));
    const skins=typeof module!=='undefined'&&module.exports?require('./city_skins.js'):window.CitySkins;
    const freeSides=skins.list({params:p,fit:b.cityLotFit}).filter(d=>!d.finishOnly&&!used.has(d.id)).length;
    return {id:'p'+String(i+1).padStart(2,'0'),priority,usage:p.use,floors:p.floors,
      widthCm:Math.round(b.sizeCm[0]),depthCm:Math.round(b.sizeCm[1]),heightCm:Math.round(b.sizeCm[2]),
      material:finish.material,window:p.window,color:finish.color,accent:finish.accent,
      litPct:Math.round(b.cityNight??52),freeSides};
  }
  function facadeContext(buildings){
    must(Array.isArray(buildings)&&range(buildings.length,1,limits.maxLots),'每次可调整 1–24 栋建筑。');
    return {locks:{operation:'facade'},lots:buildings.map((b,i)=>fromLot(i,()=>summary(b,i)))};
  }
  function applySkin(building,p){
    const {priority,...styling}=p.facade;
    const result=skin().style(building,{...styling,material:p.material,window:p.window});
    const b=result.building;
    must(b.id===building.id&&b.cityLotId===building.cityLotId&&b.cityForm.priority===priority&&
      JSON.stringify(b.sizeCm)===JSON.stringify(building.sizeCm)&&JSON.stringify(b.positionCm)===JSON.stringify(building.positionCm)&&
      b.yawDegrees===building.yawDegrees&&b.cityForm.floors===building.cityForm.floors,'外观调整会改变体量，请先核对楼体。');
    return {building:b,detail:{priority,color:b.cityStyle.color,accent:b.cityStyle.accent,litPct:b.cityNight,
      pattern:p.facade.pattern,pieceCount:b.cityEnvelope?.pieces?.filter(x=>x.enabled).length||0,notes:result.notes||[]}};
  }
  function restyle(buildings,answer=null){
    const context=facadeContext(buildings),map=new Map();
    if(answer!==null){
      must(exact(answer,['note','rows'])&&typeof answer.note==='string'&&answer.note.length<=320&&
        Array.isArray(answer.rows)&&answer.rows.length===buildings.length,'立面方案不完整。');
      for(const p of answer.rows){
        must(exact(p,['id','material','window','facade'])&&!map.has(p.id)&&materials.includes(p.material)&&windows.includes(p.window),
          '立面方案存在重复或未知参数。');
        map.set(p.id,p);
      }
    }
    const rows=[],output=[];
    let bytes=0;
    buildings.forEach((b,i)=>fromLot(i,()=>{
      const d=context.lots[i],usage=({home:'residential',office:'office',shop:'commercial',mixed:'mixed'})[d.usage];
      const material=d.material==='metal'?'stone':'metal';
      const p=answer===null?{material,window:d.window==='tall'?'ribbon':'tall',facade:preset(d.priority,i,usage,material)}:map.get(d.id);
      must(p,'立面参数缺少指定楼体。');checkSkin(p.facade,d.priority);
      const {building,detail}=applySkin(b,p);
      bytes+=new TextEncoder().encode(JSON.stringify(building)).length;
      must(bytes<=4900000,'装配表过大，请分批调整。');
      output.push(building);
      rows.push({id:b.cityLotId,buildingId:b.id,usage,material:p.material,window:p.window,facadeOnly:true,
        heightCm:b.sizeCm[2],floors:b.cityForm.floors,...detail});
    }));
    return {source:answer?'codex':'local',note:answer?.note||'本地立面试排，未调用 AI。',buildings:output,rows};
  }
  function checkLocks(raw){
    const keys=['priority','usage','minHeightCm','maxHeightCm','maxVolumeM3','totalVolumeM3','coveragePct'];
    must(record(raw)&&Object.keys(raw).every(k=>keys.includes(k)),'建筑指标中含有未支持的选项。');
    const locks={usage:'auto',...raw};
    if('priority' in locks)must(['auto',...grades].includes(locks.priority),'区域建楼仅支持自动、P2、P3。');
    must(typeof locks.usage==='string'&&(locks.usage==='auto'||Object.hasOwn(uses,locks.usage)),'请选择商业、办公、住宅或自由用途。');
    for(const k of ['minHeightCm','maxHeightCm'])if(Object.hasOwn(locks,k))
      must(range(locks[k],limits.minHeightCm,limits.maxHeightCm),'高度须为 260–24410 厘米的整数。');
    must(!(locks.minHeightCm>locks.maxHeightCm),'最低高度不能超过最高高度。');
    if(Object.hasOwn(locks,'maxVolumeM3'))must(range(locks.maxVolumeM3,1,limits.maxVolumeM3),'每栋体量上限须为 1–5500000 立方米的整数。');
    if(Object.hasOwn(locks,'totalVolumeM3'))must(range(locks.totalVolumeM3,1,limits.totalVolumeM3),'区域体积上限须为 1–132000000 立方米的整数。');
    if(Object.hasOwn(locks,'coveragePct'))must(range(locks.coveragePct,1,100),'最大建筑覆盖率须为 1–100 的整数百分比。');
    return locks;
  }
  function inspect(lot,index,locks){
    must(!lot.buildingId&&!lot.occupiedBy,'已被占用，请先选择空地块。');
    must(lot.buildable!==false,'现有可建区域过小，请先合并或扩建。');
    const vector=(p,n)=>Array.isArray(p)&&p.length===n&&p.every(Number.isFinite);
    must(vector(lot.positionCm,3)&&Array.isArray(lot.sizeCm)&&lot.sizeCm.length>=2&&
      lot.sizeCm.slice(0,2).every(n=>Number.isFinite(n)&&n>0)&&
      (lot.yawDegrees===undefined||Number.isFinite(lot.yawDegrees)&&Math.abs(lot.yawDegrees)<=360),'地块坐标或尺寸无效。');
    for(const poly of [lot.polygonCm,lot.buildPolygonCm])if(poly!==undefined)
      must(Array.isArray(poly)&&range(poly.length,3,128)&&poly.every(p=>vector(p,2)),'地界须为 3–128 个有效顶点。');
    const fit=F.lots.fitLot(lot),src=fit.sourceCm;
    // 凹地块沿用原系统给出的可建子区，但覆盖率以原用地的总面积为分母。
    const ground=lot.polygonCm?area(lot.polygonCm.map(([x,y])=>[x-lot.positionCm[0],y-lot.positionCm[1]])):area(src);
    must(Number.isFinite(ground)&&ground>0&&ground<=400000000,'地块面积无效。');
    const maxSetback=F.lots.limit(src);
    const smallest=F.lots.frame({...fit,setbackCm:maxSetback}),minArea=area(smallest.ring);
    const minCoveragePct=Math.max(1,Math.ceil(100*minArea/ground-1e-7));
    must(minCoveragePct<=(locks.coveragePct??100),'在最小可建宽深下，覆盖率至少需 '+minCoveragePct+'%。');
    const minHeightCm=locks.minHeightCm??limits.minHeightCm;
    const maxHeightCm=Math.min(locks.maxHeightCm??limits.maxHeightCm,
      locks.maxVolumeM3?Math.floor(locks.maxVolumeM3*100/minArea):Infinity);
    must(minHeightCm<=maxHeightCm,'最小可建基底与最低高度所需体量至少为 '+Math.ceil(minArea*minHeightCm/100)+' m³，超过体量上限。');
    const span=i=>Math.round(Math.max(...src.map(p=>p[i]))-Math.min(...src.map(p=>p[i])));
    const frontageCm=Math.round(lot.frontageCm??smallest.edge.len+2*maxSetback);
    must(range(frontageCm,1,3000000),'临街面宽度无效。');
    const summary={id:'p'+String(index+1).padStart(2,'0'),areaM2:fixed(ground),
      widthCm:span(0),depthCm:span(1),frontageCm,vertices:src.length,curved:lot.curved===true,
      minHeightCm,maxHeightCm,minCoveragePct};
    return {lot,fit,ground,minArea,maxSetback,summary};
  }
  function fromLot(index,fn){
    try{return fn();}catch(err){throw Error('p'+String(index+1).padStart(2,'0')+' · '+err.message);}
  }
  function prepare(lots,raw){
    const locks=checkLocks(raw);
    must(Array.isArray(lots)&&range(lots.length,1,limits.maxLots),'每批请选择 1–24 块空地。');
    const ids=new Set();
    const sites=lots.map((lot,i)=>fromLot(i,()=>{
      must(record(lot)&&typeof lot.id==='string'&&lot.id.trim()&&lot.id.length<=128&&!ids.has(lot.id),'地块 ID 缺失、过长或重复。');
      ids.add(lot.id);
      return inspect(lot,i,locks);
    }));
    if(locks.totalVolumeM3){
      // 先保留每块地的最低可建体积，其余按原地面积分配。校验采用未舍入的几何面积。
      const minimum=sites.reduce((n,s)=>n+s.minArea*s.summary.minHeightCm/100,0);
      must(locks.totalVolumeM3>=minimum,'选区最低可建体积为 '+Math.ceil(minimum)+' m³，请提高区域上限或降低最低高度。');
      const areaSum=sites.reduce((n,s)=>n+s.ground,0);
      for(const s of sites){
        const d=s.summary;
        const share=s.minArea*d.minHeightCm/100+(locks.totalVolumeM3-minimum)*s.ground/areaSum;
        s.quota=Math.min(locks.maxVolumeM3??Infinity,share);
        d.maxHeightCm=Math.min(d.maxHeightCm,Math.floor(s.quota*100/s.minArea+1e-8));
      }
    }
    return {sites,locks};
  }
  function context(lots,locks={}){
    const data=prepare(lots,locks);
    return {locks:data.locks,lots:data.sites.map(s=>s.summary)};
  }
  function proposals(answer,sites,locks){
    must(exact(answer,['rows','note'])&&Array.isArray(answer.rows)&&answer.rows.length===sites.length,
      'Codex 应为每个地块返回一栋建筑。');
    must(typeof answer.note==='string'&&answer.note.trim()&&[...answer.note].length<=160&&
      !/[\p{C}<>]/u.test(answer.note),'Codex 方案说明须为 1–160 个可见字符。');
    const pending=new Map(sites.map(s=>[s.summary.id,s.summary])),rows=new Map();
    for(const p of answer.rows){
      must(exact(p,['id','usage','heightCm','coveragePct','material','window',...(locks.priority?['facade']:[])])&&pending.has(p.id),
        'Codex 地块编号未知、重复或字段错误。');
      const d=pending.get(p.id);
      if(locks.priority)fromLot(+p.id.slice(1)-1,()=>checkSkin(p.facade,locks.priority));
      must(typeof p.usage==='string'&&Object.hasOwn(uses,p.usage)&&(locks.usage==='auto'||locks.usage===p.usage)&&
           materials.includes(p.material)&&windows.includes(p.window),p.id+' 用途与要求冲突，或材质、窗式不受支持。');
      must(range(p.heightCm,d.minHeightCm,d.maxHeightCm)&&range(p.coveragePct,d.minCoveragePct,locks.coveragePct??100),
        p.id+' 高度或覆盖率超出可行范围。');
      pending.delete(p.id);rows.set(p.id,p);
    }
    return rows;
  }
  function localPlan(d,i,locks){
    const usage=locks.usage!=='auto'?locks.usage:d.curved?'commercial':
      ['office','residential','commercial','residential'][i%4];
    const u=uses[usage],extra=Math.min(4,Math.floor(d.areaM2/240));
    const n=(usage==='commercial'?2:usage==='office'?6:5)+extra+i%3;
    return {id:d.id,usage,material:u.material,window:u.window,...(locks.priority?{facade:preset(locks.priority,i,usage,u.material)}:{}),coveragePct:locks.coveragePct??100,
      heightCm:clamp(u.ground+(n-1)*u.floor+u.cap,d.minHeightCm,d.maxHeightCm)};
  }
  // 用整数厘米枚举层数。严格回算总高，避免末端舍入越过最低、最高或体积限制。
  function vertical(height,u){
    let best,cost=Infinity;
    for(let floors=1;floors<=40;floors++){
      const k=floors-1;
      const capMin=Math.max(0,height-850-k*600),capMax=Math.min(160,height-260-k*250);
      if(capMin>capMax)continue;
      const parapetCm=clamp(u.cap,capMin,capMax),body=height-parapetCm;
      const floorCm=k?clamp(Math.round((body-u.ground)/k),Math.max(250,Math.ceil((body-850)/k)),
        Math.min(600,Math.floor((body-260)/k))):u.floor;
      const groundCm=body-k*floorCm;
      if(!range(groundCm,260,850)||!range(floorCm,250,600))continue;
      const score=Math.abs(groundCm-u.ground)+Math.abs(floorCm-u.floor)*Math.sqrt(k)+Math.abs(parapetCm-u.cap);
      if(score<cost){best={floors,parapetCm,groundCm,floorCm};cost=score;}
    }
    must(best,'无法组合出指定总高度。');
    return best;
  }
  function setback(site,p,locks){
    const {fit,ground,maxSetback}=site;
    const valid=cm=>{
      let frame;
      try{frame=F.lots.frame({...fit,setbackCm:cm/1000});}catch{return false;}
      const a=area(frame.ring);
      return a*100/ground<=p.coveragePct+1e-7&&(!locks.maxVolumeM3||a*p.heightCm/100<=locks.maxVolumeM3);
    };
    // 取满足约束的最小追加退距，保留原有斜边与圆角的平行轮廓。
    let lo=Math.round(fit.setbackCm*1000),hi=maxSetback*1000;
    if(valid(lo))return lo/1000;
    must(valid(hi),'体量或覆盖率无法满足，请降低高度或放宽指标。');
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(valid(mid))hi=mid;else lo=mid+1;
    }
    return lo/1000;
  }
  function assemble(site,id,p,locks){
    const {lot,ground}=site,u=uses[p.usage];
    const b=R.create(id,lot.positionCm,[]);
    b.cityLotId=lot.id;b.group='地块建筑';b.name=u.label+' '+site.summary.id.slice(1);
    const s=R.init(b,[]),setbackCm=setback(site,p,locks);
    const frame=R.applyFit(s,lot,setbackCm);
    s.style=R.style(p.material);
    s.params=F.normalize({...s.params,...vertical(p.heightCm,u),priority:p.facade?.priority??'P3',use:u.use,window:p.window,
      bays:Math.round(frame.edge.len/u.bay),recess:'none',canopy:setbackCm>=150&&p.usage==='commercial'},s.fit);
    const model=R.solve(s),building=R.compose(b,[],s,model);
    R.validate(building);
    const footprint=area(building.planFootprintsCm[0]),heightCm=building.sizeCm[2];
    const coverage=100*footprint/ground,volume=footprint*heightCm/100;
    must(heightCm===p.heightCm&&heightCm>=site.summary.minHeightCm&&heightCm<=site.summary.maxHeightCm,
      '生成后的实际高度不满足要求。');
    must(coverage<=p.coveragePct+1e-7&&(!locks.maxVolumeM3||volume<=locks.maxVolumeM3),
      '生成后的实际基底覆盖率或体量超标。');
    const row={id:lot.id,buildingId:id,usage:p.usage,heightCm,floors:building.cityForm.floors,setbackCm,
      volumeM3:fixed(volume),footprintM2:fixed(footprint),coveragePct:fixed(coverage),
      material:p.material,window:p.window};
    if(p.facade){
      const result=applySkin(building,p);
      return {building:result.building,row:{...row,...result.detail}};
    }
    return {building,row};
  }
  function preview(lots,locks={},answer=null,ids){
    const data=prepare(lots,locks);
    must(Array.isArray(ids)&&ids.length===lots.length&&new Set(ids).size===ids.length&&
      ids.every(id=>typeof id==='string'&&/^city\/[a-zA-Z0-9_-][a-zA-Z0-9_./-]{0,74}$/.test(id)&&
        !id.split('/').some(k=>['','.','..','constructor','prototype','__proto__'].includes(k))),
      '请给每块地分配一个唯一的 city/ 建筑 ID。');
    const plans=answer===null?null:proposals(answer,data.sites,data.locks);
    const buildings=[],rows=[];
    let bytes=0;
    data.sites.forEach((site,i)=>fromLot(i,()=>{
      const p=plans?plans.get(site.summary.id):localPlan(site.summary,i,data.locks);
      const caps=site.quota?{...data.locks,maxVolumeM3:site.quota}:data.locks;
      const {building,row}=assemble(site,ids[i],p,caps);
      bytes+=new TextEncoder().encode(JSON.stringify(building)).length;
      must(bytes<=4900000,'整批装配表超过工作台单次提交大小，请分批选择地块。');
      buildings.push(building);rows.push(row);
    }));
    if(data.locks.totalVolumeM3){
      const total=buildings.reduce((sum,b)=>sum+area(b.planFootprintsCm[0])*b.sizeCm[2]/100,0);
      must(total<=data.locks.totalVolumeM3+1e-7,'区域总建筑体积超过设定上限，未提交。');
    }
    return {source:plans?'codex':'local',note:plans?answer.note:'本地规则草模，未调用 AI。',buildings,rows};
  }
  return Object.freeze({limits,context,preview,facadeContext,restyle});
});
