/* 区域生成与单栋共用原生立面构件。仅返回新对象，应用、撤销和选区由地块编辑页负责。 */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)
    module.exports=factory(require('./city_recipe.js'),require('./city_form.js'),require('./city_skins.js'),require('./city_parts.js'));
  else root.ParcelFacade=factory(root.CityRecipe,root.CityForm,root.CitySkins,root.CityParts);
})(typeof window!=='undefined'?window:null,function(R,F,S,P){
  'use strict';
  const features={band:'腰线',frame:'窗框',fins:'竖向格栅',shade:'遮阳板'};
  const patterns=['flat',...Object.keys(features),'bay','balcony','project','walk'];
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  const hash=obj=>F.plan.signature(obj).slice(-8);
  const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round((1-t)*parseInt(a.slice(i,i+2),16)+
    t*parseInt(b.slice(i,i+2),16)).toString(16).padStart(2,'0')).join('').toUpperCase();
  function check(p){
    if(!p||!['stone','metal','concrete','brick'].includes(p.material)||
       !['grid','ribbon','curtain','tall'].includes(p.window)||!patterns.includes(p.pattern)||
       !['regular','alternate','center'].includes(p.rhythm)||
       ![p.color,p.accent].every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c))||
       !Number.isInteger(p.litPct)||p.litPct<0||p.litPct>100)
      throw Error('立面方案需要有效的材质、色值、窗式、构件、节奏与亮窗比例。');
  }
  function zones(n,style){
    const podium={id:'podium',fromFloor:1,toFloor:n>=9?2:1,material:style.material,
      color:mix(style.color,'#182632',.34)};
    const crown={id:'crown',fromFloor:n,toFloor:n,material:'metal',color:mix(style.color,style.accent,.42)};
    return n>=5?[podium,crown]:[podium];
  }
  // 仅识别本工具写入且仍与签名相符的行。用户调整了名称、状态、范围或样式后转为手工保留。
  function automatic({uid,...row}){
    return /^ai_[rz][0-9a-f]{8}$/.test(uid)&&row.name.startsWith('AI · ')&&uid.slice(-8)===hash(row);
  }
  function manual(c){
    const e=structuredClone(c.cityEnvelope||{version:1,faces:[]});
    const owned=(e.pieces||[]).filter(automatic);
    if(owned.some(p=>p.uid.startsWith('ai_z'))&&e.zones&&hash(e.zones)===hash(zones(c.cityForm.floors,c.cityStyle)))
      delete e.zones;
    if(e.pieces)e.pieces=e.pieces.filter(p=>!automatic(p));
    return e;
  }
  function groups(c,state,env,p,autoZone){
    const blocked=new Set([...env.faces,...(env.pieces||[])].map(t=>t.id));
    function hasBoard(d){
      // 手动广告以楼体局部坐标保存。用线段至广告中心的距离给招牌本身及出挑件留出空间。
      const [x,y]=d.a,dx=d.b[0]-x,dy=d.b[1]-y;
      return c.cityBoards?.some(board=>{
        if(!board.offsetCm)return d.id==='front';
        const [bx,by]=board.offsetCm;
        const t=clamp(((bx-x)*dx+(by-y)*dy)/(dx*dx+dy*dy),0,1);
        return Math.hypot(bx-x-t*dx,by-y-t*dy)<(board.widthCm||0)/2+160;
      });
    }
    const sides=S.list(state).filter(d=>!d.finishOnly&&!blocked.has(d.id)&&d.maxFloor>=2&&
      !d.id.startsWith('annex_')&&d.id!==state.params.annex&&d.length>=460&&
      !hasBoard(d)&&(d.id!=='front'||state.params.recess==='none'));
    sides.sort((a,b)=>Number(b.id==='front')-Number(a.id==='front')||b.length-a.length);
    const feature=Object.hasOwn(features,p.pattern),kind=feature?'plain':p.pattern==='flat'?'window':p.pattern;
    const title=feature?features[p.pattern]:P.kinds[kind];
    const limit=state.fit?.setbackCm??(c.cityLotId?0:Infinity);
    const reach=kind==='project'?80:kind==='bay'?30:feature?8:0;
    const depth=Math.floor(limit-1);
    if(reach&&depth<reach)throw Error(title+'所需退界不足，未向地界外出挑。');
    const result=[];
    for(const d of sides){
      const first=Math.max(d.minFloor,state.params.floors>=9?3:2);
      const last=Math.min(d.maxFloor-(d.maxFloor>=5?1:0),first+11);
      if(last<first)continue;
      const long=kind==='walk'||p.pattern==='band'||p.pattern==='shade';
      const half=clamp(Math.round((long?470:255)*100/d.length),14,39);
      const center=[50-half,50+half,first,last];
      let runs=[center];
      if(p.rhythm==='regular'){
        runs=d.length>=1360&&!long?[[10,38,first,last],[62,90,first,last]]:[[10,90,first,last]];
      }else if(p.rhythm==='alternate'&&d.length>=720&&last>first){
        const mid=Math.floor((first+last)/2);
        runs=[[9,53,first,mid],[47,91,mid+1,last]];
      }
      const parts=runs.map(([startPct,endPct,fromFloor,toFloor])=>{
        const row=P.defaults(d,kind,'');
        delete row.uid;
        Object.assign(row,{name:'AI · '+title,startPct,endPct,fromFloor,toFloor,
          window:p.window,material:p.material,color:mix(p.color,p.accent,.27)});
        if(feature)Object.assign(row,{feature:p.pattern,projectionCm:Math.min(depth,p.pattern==='shade'?70:24),
          spacingCm:p.rhythm==='center'?225:160});
        if(kind==='project'||kind==='bay')row.depthCm=Math.min(depth,kind==='project'?125:60);
        if(kind==='balcony'||kind==='walk')row.depthCm=kind==='walk'?170:145;
        return {...row,uid:(autoZone?'ai_z':'ai_r')+hash(row)};
      });
      result.push(parts);
    }
    return result;
  }
  function style(component,p){
    const priority=component?.cityForm?.priority??component?.cityPriority??'P3';
    if(component?.kind!==R.kind||!component.cityForm||!['P2','P3'].includes(priority)||component.cityPriority==='P1'||
       component.cityMassing||component.cityAccess||component.cityDetail||component.cityPlan)
      throw Error('仅可调整普通 P2、P3 参数楼。P1 与专用模型须在建筑详情中编辑。');
    if(component.locked||component.generatedBy)throw Error('不能修改锁定或派生建筑。');
    check(p);
    const c=structuredClone(component),b=R.scan([c])[0],s=R.init(b,[c]);
    const notes=[];
    const e=manual(c);
    s.style={...s.style,material:p.material,color:p.color.toUpperCase(),accent:p.accent.toUpperCase()};
    s.nightPercent=p.litPct;
    s.params={...s.params,priority,window:p.window};
    // 只接收原生求解器生成的立面相关字段，保留原 ID、广告、手工变换、分组、备份和地形信息。
    function solve(envelope){
      const state={...s,envelope:P.clean(structuredClone(envelope))};
      const model=R.solve(state),next=R.compose(b,[c],state,model);
      const building={...c};
      for(const k of ['cityForm','cityShapeKey','cityStyle','cityNight','cityModules'])building[k]=next[k];
      if(next.cityEnvelope)building.cityEnvelope=next.cityEnvelope;
      else delete building.cityEnvelope;
      R.validate(building);
      return {building,notes:[...notes,...model.notes]};
    }
    if(priority==='P3'){
      if(p.pattern!=='flat')notes.push('P3 沿用整栋窗型和配色，未增加局部构件。');
      return solve(e);
    }
    let reason='';
    try{
      const autoZone=!e.zones?.length,candidates=groups(c,s,e,p,autoZone);
      const rows=e.pieces||[],capacity=Math.min(4,128-rows.length);
      const options=candidates.slice(0,4);
      if(!capacity)reason='构件表已满。';
      else if(!options.length)reason='无可用上层立面，已保留首层入口和手工设置。';
      else{
        // 优先两个面。转角、附楼或手工件冲突时逐面重试，不移动已有构件。
        const batches=options.length>1?[options.slice(0,2).flat(),...options]:options;
        for(const batch of batches){
          const add=batch.slice(0,capacity);
          try{
            const out=solve({...e,pieces:[...rows,...add],zones:autoZone?zones(s.params.floors,s.style):e.zones});
            if(batch.length>capacity)out.notes.push('已按构件表剩余容量减少自动构件。');
            return out;
          }catch(err){reason=err.message;}
        }
      }
    }catch(err){reason=err.message;}
    notes.push('本次仅调整整栋色彩、窗式与亮窗率。'+reason);
    return solve(e);
  }
  return Object.freeze({style});
});
