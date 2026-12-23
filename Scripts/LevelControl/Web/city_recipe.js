/* 单栋编辑的持久格式。只在写入时序列化模块，拖动期间复用同一求解结果。 */
(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports)
    module.exports = factory(require('./city_catalog.js'), require('./city_form.js'));
  else root.CityRecipe = factory(root.CityCatalog, root.CityForm);
})(typeof window === 'undefined' ? null : window, function (catalog, form) {
  'use strict';
  const kind = 'city_building', accent = '#B88753';
  const finishes = Object.freeze({
    original:['原楼材质','#FFFFFF'], concrete:['清水混凝土','#B0B5B6'],
    metal:['烤漆金属','#667B8E'], stone:['分缝石板','#B6AC9D'], brick:['旧砖墙','#955D48']
  });
  const style = (material = 'stone') => ({material, color:finishes[material][1], accent});
  const round = x => Math.round(x*1000)/1000;
  const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
  const height = (p, n = p.floors) => round(p.groundCm + (n-1)*p.floorCm + p.parapetCm);
  // 单面和屋顶可独立清除。未启用时不增加字段或改变旧工程的形状签名。
  const skinApi=()=>typeof module!=='undefined'&&module.exports?require('./city_skins.js'):window.CitySkins;
  const roofApi=()=>typeof module!=='undefined'&&module.exports?require('./city_roof.js'):window.CityRoof;
  const signature = (p,mass,access,detail,plan,envelope) => Object.keys(p).sort().map(k =>
    k + '=' + (typeof p[k] === 'number' ? Math.round(p[k]*1000) : p[k])).join('|')+
    (mass?'|mass='+mass.digest:'')+(access?form.access.signature(access):'')+(detail?'|detail='+detail.digest:'')+(plan?form.plan.signature(plan):'')+
    (envelope?form.plan.signature(envelope).replace('|plan=','|env='):'');
  const position = c => [c.positionCm[0], c.positionCm[1], c.elevationCm ?? c.positionCm[2]];
  const transform = (b, [x,y]) => {
    const a = (b.yawDegrees || 0)*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
    return [b.positionCm[0]+x*c-y*s, b.positionCm[1]+x*s+y*c];
  };
  const nameOf = c => c.editorLabel || c.id;
  // 原楼的锚点可能在楼体中央数层高处。编辑页始终以整栋基底为原点，落盘时换到真实宿主。
  function rebaseBoards(rows,from,to){
    if(!rows?.length)return [];
    const a=-(to.yawDegrees||0)*Math.PI/180, co=Math.cos(a),si=Math.sin(a);
    const p=position(from),q=position(to),delta=(from.yawDegrees||0)-(to.yawDegrees||0);
    if(!delta&&p.every((n,i)=>n===q[i]))return structuredClone(rows);
    return rows.map(row=>{
      const xy=transform(from,row.offsetCm),x=xy[0]-q[0],y=xy[1]-q[1];
      return {...row,offsetCm:[round(x*co-y*si),round(x*si+y*co),round(row.offsetCm[2]+p[2]-q[2])],
        yawDegrees:round(((row.yawDegrees+delta+180)%360+360)%360-180)};
    });
  }
  // 部分原楼的墙脚埋进了可碰撞的街坊地坪。只给整栋落在同一块结构板上的
  // 无地块建筑提供回传基准，不更改原件或用户手动抬高、下沉的楼。
  function supportFloor(b,pads){
    if(b.cityLotId||!pads.length)return;
    const z=b.positionCm[2];
    let outlines;
    for(const pad of pads){
      const [w,d,h]=pad.sizeCm,[ox,oy,bottom]=position(pad);
      if(!(h>0&&bottom<=z&&z<bottom+h))continue;
      const a=(pad.yawDegrees||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      outlines??=polygons(b);
      if(outlines.length&&outlines.every(part=>part.points.every(([x,y])=>
        Math.abs(c*(x-ox)+s*(y-oy))<=w/2+.01&&Math.abs(c*(y-oy)-s*(x-ox))<=d/2+.01)))
        b.padZCm=Math.max(b.padZCm??z,round(bottom+h));
    }
  }
  function scan(components) {
    const result = catalog.scan(components.filter(c => c.kind !== kind));
    const copies=new Map();
    for(const c of components)if(c.rainClone&&c.rainSourceId&&c.id===c.rainClone+'/'+c.rainSourceId&&c.kind==='asset_mesh'){
      if(!copies.has(c.rainClone))copies.set(c.rainClone,[]);
      copies.get(c.rainClone).push({...c,id:c.rainSourceId});
    }
    for(const [prefix,group] of copies)for(const b of catalog.scan(group)){
      const tag=id=>prefix+'/'+id;
      result.push({...b,id:tag(b.id),name:b.name+' · 副本',anchorId:tag(b.anchorId),ids:b.ids.map(tag),
        missingIds:b.missingIds.map(tag),adjustedIds:b.adjustedIds.map(tag)});
    }
    const tags=new Map(components.filter(c=>c.cityPriority).map(c=>[c.id,c.cityPriority]));
    for(const b of result){
      const priority=tags.get(b.anchorId)||b.ids.map(id=>tags.get(id)).find(Boolean);
      if(priority)b.priority=priority;
    }
    for (const c of components) {
      if (c.kind !== kind) continue;
      result.push({
        id:c.cityKey || c.id, anchorId:c.id, ids:[c.id], name:nameOf(c), group:c.editorGroup || '自建建筑',
        source:'param', positionCm:position(c), sizeCm:[...c.sizeCm], yawDegrees:c.yawDegrees || 0,
        cityLotId:c.cityLotId, fit:c.cityLotFit, mass:c.cityMassing, params:c.cityForm, priority:c.cityForm.priority, footprints:c.planFootprintsCm, notes:[], missingIds:[], adjustedIds:[]
      });
    }
    const pads=components.filter(c=>c.kind==='asset_mesh'&&c.collision!==false&&
      c.editorGroup==='街坊地坪'&&c.assetPath?.includes('/SM_Rain_architecture_site_yard'));
    for(const b of result)supportFloor(b,pads);
    return result;
  }
  function init(b, members) {
    const prior = members.find(c => c.kind === kind);
    const original = b.source === 'rain' && members.length > 0 && members.every(c => c.kind === 'asset_mesh');
    const paint = members.find(c => c.cityPaint)?.cityPaint || style('original');
    const fit = prior?.cityLotFit || b.fit;
    const mass=prior?.cityMassing||b.mass;
    const owner=members.find(c=>c.id===b.anchorId),boards=owner?.cityBoards;
    let params = form.normalize({widthCm:b.sizeCm[0], depthCm:b.sizeCm[1], parapetCm:0, ...b.params,...(b.priority?{priority:b.priority}:{})},fit,mass);
    const finish = prior?.cityStyle || (paint.material !== 'original' ? paint : style(b.id === 'rain/hub' ? 'metal' : 'stone'));
    return {name:b.name, mode:original ? 'original' : 'form', paint:{...paint}, style:{...finish},
            ...(prior?.pitchRoof?{pitchRoof:{...prior.pitchRoof}}:{}),
            params, fit, mass, ...(prior?.cityAccess?{access:prior.cityAccess}:{}),...(prior?.cityDetail?{detail:prior.cityDetail}:{}),
            ...(prior?.cityPlan?{plan:prior.cityPlan}:{}),...(prior?.cityEnvelope?{envelope:prior.cityEnvelope}:{}),
            ...(boards?.length?{boards:rebaseBoards(boards,owner,b)}:{}),
            nightPercent:prior?.cityNight??52, positionCm:[...b.positionCm], yawDegrees:b.yawDegrees};
  }
  // 先保持楼层数，再按需改变标准层数。可行时保留首层净高。处理一、二层之间的高度间隙。
  function total(p, target) {
    const body = target-p.parapetCm;
    let best, rank = Infinity;
    for (let n=1;n<=40;++n) {
      const u = n-1;
      const groundCm = clamp(p.groundCm,clamp(body-u*600,260,850),clamp(body-u*250,260,850));
      const floorCm = u ? round(clamp((body-groundCm)/u,250,600)) : p.floorCm;
      const err = Math.abs(body-groundCm-u*floorCm);
      const cost = Math.max(0,err-.02)*100000 + Math.abs(groundCm-p.groundCm) + 32*Math.abs(p.floors-n)
                  + Math.abs(floorCm-p.floorCm)*.08;
      if (cost < rank) {
        rank = cost;
        best = {...p, floors:n, groundCm:round(groundCm), floorCm};
      }
    }
    return form.normalize(best);
  }
  function checkStyle(s, allowOriginal) {
    if (!s || !Object.hasOwn(finishes,s.material) || (!allowOriginal && s.material === 'original')
        || ![s.color,s.accent].every(x => /^#[0-9a-f]{6}$/i.test(x))) throw Error('墙面材质或颜色无效');
  }
  function validate(c) {
    if(c.cityPriority!=null&&(!['P1','P2','P3'].includes(c.cityPriority)||c.kind!=='asset_mesh'))
      throw Error('原楼等级需为 P1、P2 或 P3。');
    if (c.cityPaint) {
      if (c.kind !== 'asset_mesh') throw Error('原楼饰面只支持静态网格');
      checkStyle(c.cityPaint,true);
    }
    if (c.kind !== kind) {
      if(c.cityEnvelope!==undefined)throw Error('逐面配置仅用于参数楼。');
      return;
    }
    if ('cityNight' in c && (!Number.isInteger(c.cityNight) || c.cityNight<0 || c.cityNight>100))
      throw Error('亮窗比例应为 0 到 100 的整数');
    const p = c.cityForm, key = c.cityShapeKey;
    const mass=c.cityMassing;
    if(c.cityDetail&&(!mass||p?.priority!=='P1'||c.cityDetail.version!==1||!['overlay','complete'].includes(c.cityDetail.mode)
       ||!/^[a-f0-9]{64}$/.test(c.cityDetail.digest)||c.cityDetail.mode==='complete'&&c.cityAccess))
      throw Error('P1 精模引用或通行设置无效。');
    if (c.cityVersion !== 1 || !p || signature(p,mass,c.cityAccess,c.cityDetail,c.cityPlan,c.cityEnvelope) !== key || key !== signature(form.normalize(p,c.cityLotFit,mass),mass,c.cityAccess,c.cityDetail,c.cityPlan,c.cityEnvelope)
        || !Array.isArray(c.sizeCm) || Math.abs(c.yawDegrees || 0)>360 || !Array.isArray(c.positionCm)
        || c.positionCm.length !== 3 || ![p.widthCm,p.depthCm,height(p)].every((x,i) => Math.abs(x-c.sizeCm[i])<.06))
      throw Error('请通过建筑详情同步调整外形与尺寸');
    if(c.cityLotFit && (!c.cityLotId || JSON.stringify(c.planFootprintsCm)!==JSON.stringify(
      c.cityLotFit.survey?.sections||[form.lots.frame(c.cityLotFit).ring])))
      throw Error('沿地界建筑的轮廓与退距不符，请在建筑详情重新贴合。');
    if(mass?.authored&&(mass.authored!==c.cityDetail?.digest||c.cityDetail.mode!=='complete'))throw Error('精模与占地轮廓不符。');
    if(mass && (c.cityLotFit||p.priority!=='P1'||!c.cityEntranceCm&&!mass.authored||
      JSON.stringify(c.planFootprintsCm)!==JSON.stringify(mass.footprintsCm)||
      mass.siteId!==(c.cityLotId||'building/'+c.id)))throw Error('体块与地块不一致，请重新导入。');
    checkStyle(c.cityStyle,false);
    if(c.cityAccess){
      if(!mass)throw Error('楼层通行计划需要 P1 体块。');
      const info=form.access.plan(form.lots.massFrame(mass),p,c.cityAccess);
      if(info.issues.length)throw Error(info.issues[0]);
    }
    const raw = c.cityModules, src = c.citySource ?? [];
    if (typeof raw !== 'string' || raw.length > 3000000 || !Array.isArray(src) || src.length>256 ||
        src.some(s => s?.kind===kind || s?.citySource || !s?.id) ||
        (src.length && !src.some(s => s.id===c.id)) || new Set(src.map(s=>s.id)).size!==src.length)
      throw Error('装配表或原楼备份无效');
    const rows = JSON.parse(raw);
    const related=r=>typeof r?.[1]==='string'&&(r[1].startsWith('env_')||/^(?:main|annex)\/f\d+\/(?:(?:real|finish)\/)?(?:env|crown|part\/u-[a-z][a-z0-9_]{0,11})\//.test(r[0]));
    if(c.cityEnvelope!==undefined){
      const expected=solve({params:p,fit:c.cityLotFit,mass,access:c.cityAccess,plan:c.cityPlan,detail:c.cityDetail,
        style:c.cityStyle,envelope:c.cityEnvelope});
      if(JSON.stringify(expected.parts.filter(related))!==JSON.stringify(rows.filter(related)))
        throw Error('立面或屋顶与装配表不一致，请在建筑详情重算。');
    }else if(Array.isArray(rows)&&rows.some(related))throw Error('缺少立面或屋顶参数。');
    if(c.cityPlan){
      const expected={parts:[],footprints:c.planFootprintsCm};
      form.plan.assemble(c.cityPlan,{params:p,mass,fit:c.cityLotFit,access:c.cityAccess},expected);
      if(JSON.stringify(expected.parts)!==JSON.stringify(rows.filter(r=>r[0].includes('/plan/'))))
        throw Error('室内平面与装配表不一致，请重新生成。');
    }else if(raw.includes('/plan/'))throw Error('缺少室内平面数据。');
    if (!Array.isArray(rows) || !rows.length || rows.length > 12000 || rows.some(r =>
      !Array.isArray(r) || r.length!==12 || !['box','wedge','quarter'].includes(r[2]) ||
      !r.slice(3,11).every(Number.isFinite) || typeof r[11] !== 'boolean'))
      throw Error('建筑模块格式无效');
  }
  function ownership(components) {
    const seen = new Set(components.map(c=>c.id));
    for (const c of components) {
      if (c.kind!==kind) continue;
      for (const s of c.citySource ?? []) {
        if (s.id===c.id) continue;
        if (seen.has(s.id)) throw Error('原楼与改建出现重复构件 '+s.id);
        seen.add(s.id);
      }
    }
  }
  function compose(b, members, state, model, backup=true) {
    const p = model.params, prior = members.find(c => c.kind === kind);
    const c = {
      ...(prior || {}), id:b.anchorId, kind, cityVersion:1, cityKey:b.id, editorLabel:state.name.trim() || b.name,
      editorGroup:b.group, positionCm:state.positionCm.map(round), yawDegrees:round(state.yawDegrees),
      sizeCm:[p.widthCm,p.depthCm,state.mass?model.heightCm:height(p)], collision:prior?.collision ?? true, cityForm:p,
      cityStyle:{...state.style}, cityNight:state.nightPercent??52, cityShapeKey:signature(p,state.mass,state.access,state.detail,state.plan,state.envelope),
      cityModules:JSON.stringify(state.detail?.mode==='complete'?[['detail/anchor','wall','box',0,0,.5,1,1,1,0,0,false]]:model.parts),
      planFootprintsCm:model.footprints
    };
    if(b.cityLotId)c.cityLotId=b.cityLotId;
    if(state.pitchRoof&&!state.envelope?.roof){
      c.pitchRoof={...state.pitchRoof};
      if(!c.roofGroup&&c.roofMesh?.members?.length>1)c.roofGroup=[...c.roofMesh.members];
    }else{delete c.pitchRoof;delete c.roofGroup;}
    delete c.roofMesh;
    // 改建时楼底已经含有整组地形高差。保留相对基准以免二次抬升。
    if(!prior&&members[0]?.terrainShiftCm!=null)c.terrainShiftCm=members[0].terrainShiftCm;
    delete c.cityMassing;
    delete c.cityAccess;
    delete c.cityEnvelope;
    if(state.envelope)c.cityEnvelope=structuredClone(state.envelope);
    delete c.cityPlan;
    if(state.plan)c.cityPlan=state.plan;
    delete c.cityDetail;
    if(state.detail)c.cityDetail=state.detail;
    if(state.boards?.length)c.cityBoards=state.boards;
    else delete c.cityBoards;
    if(state.mass){
      if(state.access){
        if(!model.access||model.access.issues.length)throw Error(model.access?.issues[0]||'请重新计算楼层通行。');
        c.cityAccess=state.access;
      }
      delete c.cityLotFit;
      c.cityMassing=state.mass;
      if(model.entranceCm)c.cityEntranceCm=model.entranceCm;
      else delete c.cityEntranceCm;
    }else if(state.fit){
      c.cityLotFit=state.fit;
      c.cityEntranceCm=model.entranceCm;
    }else{
      delete c.cityLotFit;
      delete c.cityEntranceCm;
    }
    delete c.elevationCm;
    if (backup) {
      c.citySource = prior ? prior.citySource || [] : members;
    } else delete c.citySource;
    return c;
  }
  function changes(b,members,state,model) {
    if (members.some(c => c.locked || c.generatedBy)) throw Error('请先在街区解锁要修改的构件');
    if (state.mode === 'original') {
      checkStyle(state.paint,true);
      const paint=members.find(c=>c.cityPaint)?.cityPaint||style('original');
      const paintChanged=['material','color','accent'].some(k=>state.paint[k]!==paint[k]);
      const reset = state.paint.material === 'original' && state.paint.color.toUpperCase() === '#FFFFFF';
      const put = members.map(item => {
        const c = {...item};
        if(c.id===b.anchorId){
          if(state.boards?.length)c.cityBoards=rebaseBoards(state.boards,b,c);
          else delete c.cityBoards;
        }
        if(state.params.priority)c.cityPriority=state.params.priority;
        if(!paintChanged&&state.params.priority!==b.priority)return c;
        if (reset) delete c.cityPaint;
        else c.cityPaint = {...state.paint};
        return c;
      });
      return {put,remove:[]};
    }
    const c = compose(b,members,state,model);
    validate(c);
    return {put:[c],remove:members.map(m=>m.id).filter(k=>k!==c.id)};
  }
  // 以凸轮廓做分离轴检查。附楼有自己的高度，墙面相贴允许 2 毫米舍入误差。
  function polygons(b) {
    const [w,d,h] = b.sizeCm, z = b.positionCm[2];
    const rings = b.footprints || [[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]];
    return rings.map((ring,i) => {
      const points = ring.map(pt=>transform(b,pt));
      const xs = points.map(q=>q[0]), ys = points.map(q=>q[1]);
      return {points, min:[Math.min(...xs),Math.min(...ys),z],
              max:[Math.max(...xs),Math.max(...ys),z+(i&&!b.mass&&!b.fit?.survey?height(b.params,b.params.annexFloors):h)]};
    });
  }
  function intersect(a,b) {
    for (let i=0;i<3;i++) if (a.max[i]<=b.min[i]+.2 || b.max[i]<=a.min[i]+.2) return false;
    for (const side of [a,b]) {
      const pts = side.points;
      for (let k=0;k<pts.length;k++) {
        let x=pts[k][1]-pts.at(k-1)[1], y=pts.at(k-1)[0]-pts[k][0];
        const len=Math.hypot(x,y);
        if (len<.001) continue;
        x/=len; y/=len;
        let lo=Infinity,hi=-Infinity,otherLo=Infinity,otherHi=-Infinity;
        for (const q of a.points) { const v=q[0]*x+q[1]*y;lo=Math.min(lo,v);hi=Math.max(hi,v); }
        for (const q of b.points) { const v=q[0]*x+q[1]*y;otherLo=Math.min(otherLo,v);otherHi=Math.max(otherHi,v); }
        if (hi<=otherLo+.2 || otherHi<=lo+.2) return false;
      }
    }
    return true;
  }
  function overlaps(b,others) {
    const own = polygons(b);
    return others.filter(c => c.anchorId!==b.anchorId && polygons(c).some(r=>own.some(p=>intersect(p,r))));
  }
  function create(id,where,others) {
    const p = {...form.defaults,priority:'P3'};
    const b = {id,anchorId:id,ids:[],name:'新建街角商住楼',group:'自建建筑',source:'new',params:p,
      positionCm:[...where],sizeCm:[p.widthCm,p.depthCm,height(p)],yawDegrees:0,notes:[]};
    const xs = others.flatMap(o=>polygons(o).map(poly=>poly.max[0]));
    if (xs.length) {
      // 建筑密集时先放在街区东侧空地，避免新建默认占用十字路口。
      b.positionCm[0] = Math.ceil((Math.max(...xs)+p.widthCm/2+500)/100)*100;
      b.positionCm[1] = Math.round(others[0].positionCm[1]/100)*100;
      b.positionCm[2] = others[0].positionCm[2];
    }
    return b;
  }
  function applyFit(state,lot,retreat){
    if(lot.buildable===false)throw Error('地块可建宽深不足，请先合并或扩大地界。');
    const fit=form.lots.fitLot(lot,retreat),site=form.lots.frame(fit);
    const [x,y]=transform(lot,site.center);
    const params=form.normalize(state.params,fit);
    delete state.mass;delete state.access;
    Object.assign(state,{fit,params,positionCm:[round(x),round(y),lot.positionCm[2]||0],
      yawDegrees:lot.yawDegrees||0});
    return site;
  }
  function createOnLot(id,lot){
    const b=create(id,lot.positionCm,[]);
    b.cityLotId=lot.id;b.group='地块建筑';b.name='沿街商住楼';
    const site=applyFit(b,lot);
    b.params=form.normalize({...b.params,bays:Math.round(site.edge.len/350)},b.fit);
    b.sizeCm=[b.params.widthCm,b.params.depthCm,height(b.params)];
    b.footprints=[site.ring];
    // 规则矩形保留原有的宽深拖杆。异形地块始终默认采用实测边界。
    if(site.faces.length===4 && !lot.curved && site.faces.every(e=>Math.min(Math.abs(e.u),Math.abs(e.v))<1e-6)){
      delete b.fit;
      delete b.footprints;
    }
    return b;
  }
  function retreat(state,cm,max){
    const old=form.lots.frame(state.fit);
    const fit={...state.fit,setbackCm:round(clamp(cm,0,max??form.lots.limit(state.fit.sourceCm)))};
    const site=form.lots.frame(fit);
    const [x,y]=transform(state,site.center.map((v,i)=>v-old.center[i]));
    const params=form.normalize(state.params,fit);
    Object.assign(state,{fit,params,positionCm:[x,y,state.positionCm[2]]});
  }
  // 交换文件以地块为固定基准。外部图纸始终按本地米制坐标建模，不把 UE 大世界坐标写进顶点。
  function exchangeInfo(b,state,lot,model,original) {
    const m=state.mass,source=state.mode==='original'?b:state;
    let fallback;
    if(!b.cityLotId){
      const saved=original||b, r=saved.mass;
      const [w,d]=b.sizeCm;
      const border=r?.referenceBoundaryCm||b.footprints?.[0]||
        [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
      const yawDegrees=b.yawDegrees||0;
      let xy=b.positionCm;
      if(r?.referenceOriginCm){
        // 拖动已回传的楼后，参照跟随原点和旋转。毫米级序列化取整不改变旧标记。
        const center=transform({positionCm:r.referenceOriginCm,yawDegrees},r.offsetCm);
        xy=Math.hypot(center[0]-b.positionCm[0],center[1]-b.positionCm[1])<.002?
          r.referenceOriginCm:transform(b,r.offsetCm.map(v=>-v));
      }
      fallback={originCm:[xy[0],xy[1],b.padZCm??b.positionCm[2]],yawDegrees,boundaryCm:border};
    }
    const pos=lot?.positionCm||fallback?.originCm;
    if(!pos)throw Error('用地已变化，请重新选取地块。');
    const a=(lot?.yawDegrees??fallback?.yawDegrees??0)*Math.PI/180,co=Math.cos(a),si=Math.sin(a);
    const local=q=>{
      const pt=transform(source,q),x=pt[0]-pos[0],y=pt[1]-pos[1];
      return [round(co*x+si*y),round(co*y-si*x)];
    };
    const refs=[];
    function add(r,lo,hi){refs.push({ringCm:r.map(local),baseCm:lo,topCm:hi});}
    if(m&&state.mode!=='original'){
      for(const t of m.tiers)for(const reg of t.regions)for(const r of reg.ringsCm)add(r,t.baseCm,t.topCm);
    }else{
      const [w,d,h]=b.sizeCm;
      const rings=state.mode==='original'?b.footprints:model?.footprints;
      const bounds=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
      (rings||[bounds]).forEach((r,i)=>add(r,0,state.mode==='original'?h:height(state.params,i?state.params.annexFloors:state.params.floors)));
    }
    return {priority:state.params.priority,lotId:b.cityLotId,anchorId:b.anchorId,label:state.name,
      setbackCm:state.fit?.setbackCm??m?.setbackCm??(lot?100:0),reference:refs,fallback};
  }
  function fromMass(b,state,result){
    const m=result.mass;
    if(m?.siteId!==(b.cityLotId||'building/'+b.anchorId))throw Error('体块对应另一块用地。');
    const params=form.normalize({...state.params,priority:'P1'},null,m);
    const keep=result.detail?.mode!=='complete'&&state.access&&m.digest===state.mass?.digest;
    const next={...state,mode:'form',params,mass:m,positionCm:result.positionCm,yawDegrees:result.yawDegrees};
    delete next.fit;
    if(result.detail)next.detail=result.detail;
    else delete next.detail;
    if(!keep)delete next.access;
    if(m.digest!==state.mass?.digest||result.detail?.mode==='complete'){
      delete next.plan;delete next.envelope;
    }
    const model=solve(next);
    if(state.mode==='original'&&state.paint.material!=='original')next.style={...state.paint};
    if(result.detail?.mode!=='complete'&&state.params.interior!=='facade'&&params.interior==='facade')
      throw Error('入口后没有可用前厅。请在体块上留出入口，或选择「重点门面」后试装。');
    return {state:next,model};
  }
  function checkOpenings(o,floors){
    const bounds={fromFloor:[2,floors],widthPct:[10,100],heightPct:[10,100],offsetX:[-100,100],offsetY:[-100,100]};
    if(!o||Object.keys(o).length!==6||!['single','double','transom'].includes(o.style)||
      !Object.entries(bounds).every(([k,[lo,hi]])=>Number.isInteger(o[k])&&o[k]>=lo&&o[k]<=hi))
      throw Error('高层视差窗需要有效的起始楼层、窗型、开口大小和偏移。');
  }
  function solve(s){
    const e=s.envelope;
    if(e!==undefined){
      if(!e||e.version!==1||Object.keys(e).some(k=>!['version','faces','roof','openings','pieces','zones'].includes(k))||
         !Array.isArray(e.faces)||e.faces.length>128||!e.faces.length&&!e.roof&&!e.openings&&!e.pieces?.length&&!e.zones?.length||
         !['P1','P2'].includes(s.params.priority)||s.detail?.mode==='complete'||s.mass?.authored)
        throw Error('逐面立面与屋顶只适用于 P1、P2 参数建筑，需有可用楼层和有效的编辑项。');
      if(e.faces.length)skinApi().validate(e.faces,s);
      if('pieces' in e||'zones' in e){
        if('pieces' in e&&!Array.isArray(e.pieces)||'zones' in e&&!Array.isArray(e.zones))throw Error('构件表和体量色区需要数组。');
        skinApi().validateParts(e.pieces||[],e.zones||[],s);
      }
      if('roof' in e)roofApi().validate(e.roof);
      if('openings' in e)checkOpenings(e.openings,s.params.floors);
    }
    const params=e?.roof&&s.params.periodRoof?{...s.params,periodRoof:undefined}:s.params;
    const model=form.build(params,s.fit,s.mass,s.access,s.plan,e?.faces,e?.pieces,e?.zones);
    if(e?.roof)roofApi().apply(model,s,e.roof);
    if(e?.openings)model.openings=e.openings;
    if(e&&model.parts.length>12000)throw Error('立面与屋顶合计超出 12000 个模块。请增大构件间距或减少数量。');
    if(s.detail){
      model.detail=s.detail;model.detailMass=s.mass;
      // 完整模型保留形状约束和地块入口基准。生成的编辑网格不得叠在真实模型上。
      if(s.detail.mode==='complete'){model.parts=[];model.notes=[];}
    }
    return model;
  }
  return Object.freeze({kind,finishes,style,height,signature,scan,init,total,validate,ownership,compose,
    changes,transform,polygons,overlaps,create,createOnLot,applyFit,retreat,exchangeInfo,fromMass,solve});
});
