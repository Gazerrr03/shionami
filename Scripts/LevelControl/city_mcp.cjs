/** 仅由 city_mcp.py 调用。标准输入、输出各一份 UTF-8 JSON，不接收命令行代码或路径。 */
'use strict';
const R = require('./Web/city_recipe.js');
const F = require('./Web/city_form.js');

function choose(buildings, id) {
  const found = buildings.filter(b => b.id === id || b.ids.includes(id));
  if (found.length !== 1) throw Error(found.length ? '楼号不唯一，请先核对草案' : '找不到建筑或成员 ' + id);
  return found[0];
}

function style(base, patch) {
  const result = {...base};
  if (patch?.material && patch.material !== base.material) {
    result.material = patch.material;
    result.color = R.style(patch.material).color;
  }
  for (const k of ['color','accent']) if (patch?.[k]) result[k] = patch[k].toUpperCase();
  return result;
}

function summary(b, index, detail = false) {
  const members = b.ids.map(id => index.get(id));
  const state = R.init(b, members);
  const source = members[0]?.citySource || [];
  const disabled = members.filter(c => c.locked || c.generatedBy);
  const data = {
    id:b.id, name:b.name, group:b.group, anchorId:b.anchorId, source:b.source,
    positionCm:b.positionCm, sizeCm:b.sizeCm, yawDegrees:b.yawDegrees, floors:state.params.floors,
    use:state.params.use, priority:state.params.priority||'P3',
    memberCount:members.length, locked:!!disabled.length, canRestore:!!source.length
  };
  if (detail) {
    Object.assign(data, {
      ids:b.ids, mode:state.mode, params:state.params, cityLotId:b.cityLotId, cityLotFit:state.fit,
      cityMassing:state.mass&&{siteId:state.mass.siteId,digest:state.mass.digest,levelsCm:state.mass.levelsCm,
        tiers:state.mass.tiers.map(t=>({baseCm:t.baseCm,topCm:t.topCm,regions:t.regions}))},
      cityAccess:state.access,cityPlan:state.plan,cityDetail:state.detail,nightPercent:state.nightPercent, notes:b.notes, lockedIds:disabled.map(c=>c.id),
      restoreIds:source.map(c=>c.id), missingIds:b.missingIds || [], adjustedIds:b.adjustedIds || [],
      style:state.mode==='original'?state.paint:state.style
    });
    if (state.mode==='original') data.formStyle=state.style;
    if (b.source==='param'&&['P1','P2'].includes(state.params.priority)&&state.detail?.mode!=='complete'){
      data.faceOptions=require('./Web/city_skins.js').list(state);
      data.cityEnvelope=state.envelope;
      if(state.envelope?.roof){
        const res=R.solve(state).roof;
        data.roofReport={placed:res.count,requested:res.requested,baseCm:res.baseCm,notes:res.notes};
      }
    }
    if (b.source==='param') data.moduleCount=JSON.parse(members[0].cityModules).length;
  }
  return data;
}

function editEnvelope(b,state,a){
  if(b.source!=='param'||!['P1','P2'].includes(state.params.priority))
    throw Error('请先用 form 生成 P1 或 P2 参数楼。');
  const S=require('./Web/city_skins.js'),P=require('./Web/city_parts.js'),options=S.list(state);
  const env=structuredClone(state.envelope||{version:1,faces:[]});
  let pieceUid;
  if(a.zones)env.zones=a.zones;
  const side=id=>{
    const d=options.find(d=>d.id===id);
    if(!d)throw Error('不存在的立面，请先读取 faceOptions。');
    return d;
  };
  const finish=(v,f,item)=>{
    // 只改颜色时冻结当前层继承的墙材，避免上层显式覆盖丢失。
    if(f.color&&v.material==='inherit'&&!f.material)
      v.material=P.resolve({...state,envelope:env},v).material;
    if(f.material&&f.material!=='inherit'&&f.material!==item?.material&&!f.color)
      v.color=P.inks[f.material];
    return v;
  };
  const face=(f,item)=>{
    if(f.material==='inherit'&&f.color)throw Error('独立染色请指定具体墙材。');
    return finish({...(item||S.defaults(side(f.id))),...f},f,item);
  };
  if(a.faces)env.faces=a.faces.map(f=>face(f));
  if(a.face){
    const matched=env.faces.filter(t=>t.id===a.face.id&&(a.face.fromFloor==null||t.fromFloor===a.face.fromFloor));
    if(matched.length>1)throw Error('同一立面有多段，请指定 fromFloor。');
    const entry=face(a.face,matched[0]);
    if(matched.length)env.faces[env.faces.indexOf(matched[0])]=entry;
    else env.faces.push(entry);
  }
  const piece=(f,item)=>{
    if(!item&&(!f.id||!f.kind))throw Error('找不到该 uid。新增构件请指定立面 id 和 kind。');
    const d=side(f.id||item.id),uid=f.uid||P.nextUid(env);
    const defaults=P.defaults(d,f.kind||item.kind,uid);
    const v={...defaults,...item,...f};
    if(item&&item.kind!==v.kind){
      const old=P.defaults(d,item.kind,uid);
      for(const k of ['name','feature','window','depthCm'])
        if(!Object.hasOwn(f,k)&&(k==='depthCm'||item[k]===old[k]))v[k]=defaults[k];
    }
    // 整行回传时保留未启用的色值。局部改色与显式继承互斥。
    if(f.material==='inherit'&&f.color&&Object.keys(defaults).some(k=>!Object.hasOwn(f,k)))
      throw Error('独立染色请指定具体墙材。');
    return finish(v,f,item);
  };
  // 整表只替换 pieces。若与旧面几何冲突，请先通过单行编辑迁移，避免默默删掉旧阳台。
  if(a.pieces)env.pieces=a.pieces.map(f=>piece(f));
  if(a.piece){
    const rows=(env.pieces??=[]),i=rows.findIndex(p=>p.uid===a.piece.uid);
    const row=piece(a.piece,rows[i]);
    pieceUid=row.uid;
    if(i<0)rows.push(row);else rows[i]=row;
    // 先保留来件 uid，旧内收转行时即可避开它。
    P.migrate(env,row.id);
  }
  if(a.removePiece){
    const i=env.pieces?.findIndex(p=>p.uid===a.removePiece)??-1;
    if(i<0)throw Error('找不到要删除的立面构件 '+a.removePiece);
    env.pieces.splice(i,1);
  }
  if(a.roof){
    if(a.roof.mode==='none')delete env.roof;
    else{
      const mode=a.roof.mode||env.roof?.mode||'garden';
      env.roof={...(env.roof?.mode===mode?env.roof:require('./Web/city_roof.js').defaults(mode)),...a.roof};
    }
  }
  if(a.openings){
    if(a.openings.style==='none')delete env.openings;
    else env.openings={fromFloor:2,style:'double',widthPct:76,heightPct:74,offsetX:0,offsetY:0,...env.openings,...a.openings};
  }
  if(P.clean(env))state.envelope=env;
  else delete state.envelope;
  return pieceUid;
}

function reshape(b, members, state, a) {
  state.mode = 'form';
  if (a.nightPercent != null) state.nightPercent=a.nightPercent;
  state.style = style(state.style, a.style);
  if (a.name != null) state.name = a.name.trim();
  if (a.positionCm) state.positionCm = a.positionCm;
  if (a.yawDegrees != null) state.yawDegrees = a.yawDegrees;
  let params = {...state.params, ...a.params};
  if (params.priority==='P2' && state.params.priority!=='P2' && !a.params?.signType && params.signType==='none')
    delete params.signType;
  if (a.totalCm != null) params = R.total(F.normalize(params), a.totalCm);
  if(state.envelope&&(a.params||a.totalCm!=null)){
    const before={...state};
    state.params=F.normalize(params,state.fit,state.mass);
    require('./Web/city_parts.js').adapt(state,before);
  }else state.params=params;
  const model = R.solve(state);
  // 修改宽度等主参数时允许从属默认值自动缩小。用户明确指定的值必须能实现。
  for (const [k,v] of Object.entries(a.params || {})) {
    const actual = model.params[k];
    if(k==='facadeFinish'&&v==='standard'&&actual==null)continue;
    if (actual===undefined || (typeof v==='number' ? Math.abs(v-actual)>.00051 : v!==actual))
      throw Error(k+' 与其他尺寸不兼容，当前允许值为 '+actual);
  }
  if (a.totalCm != null && Math.abs(a.totalCm - R.height(model.params))>.025)
    throw Error('总高与层数、女儿墙尺寸不兼容');
  return {patch:R.changes(b,members,state,model), notes:model.notes};
}

function circulation(b,members,state,a) {
  if(!state.mass || state.params.priority!=='P1'||b.source!=='param')
    throw Error('先用 layout_massing 创建或导入 P1 的分层体块。');
  if(state.detail?.mode==='complete')throw Error('完整模型保留作者通行空间，请在原文件中修改或改用外皮叠加。');
  const {openFloors,cores}=a;
  const interior=openFloors.length?(state.params.interior==='shop'?'shop':'lobby'):'facade';
  const p=F.normalize({...state.params,interior},null,state.mass);
  if(p.interior!==interior)throw Error('临街面无法保留可通行入口，请核对入口位置。');
  const site=F.lots.massFrame(state.mass);
  const plan={version:1,openFloors,cores:[]};
  const keyed=new Map();
  // 先保留用户给定的井道，再为其余各处寻找位置，最终保持用户提交顺序。
  for(const auto of [false,true])for(const c of cores) {
    if((c.xCm==null)!==auto)continue;
    if(keyed.has(c.id))throw Error('井道 ID 重复 '+c.id);
    const core={xCm:0,yCm:0,yawDegrees:0,...c};
    const solved=auto?F.access.suggest(site,p,plan,core,c=>F.plan.wallConflict(c,state.plan,openFloors,state.mass)):core;
    keyed.set(c.id,solved);
    plan.cores.push(solved);
    F.access.check(state.mass,p,plan);
  }
  plan.cores=cores.map(c=>keyed.get(c.id));
  const info=F.access.plan(site,p,plan);
  if(info.issues.length)throw Error(info.issues.join(' '));
  Object.assign(state,{access:plan,params:p,mode:'form'});
  const model=R.solve(state);
  const passage={openFloors,shadow:info.shadow,cores:info.cores.map(c=>({
    id:c.id,kind:c.kind,widthCm:c.width,depthCm:c.depth,stops:c.stops,entryClearanceCm:c.front
  }))};
  return {patch:R.changes(b,members,state,model),notes:model.notes,passage};
}

function plan(components, args) {
  const index = new Map(components.map(c=>[c.id,c]));
  if (index.size!==components.length) throw Error('草案构件 ID 重复');
  R.ownership(components);
  const buildings = R.scan(components);
  if (!args.action) {
    if (args.id) return {building:summary(choose(buildings,args.id),index,true)};
    const q = (args.query || '').trim().toLowerCase();
    const rows = buildings.filter(b=>!q || [b.id,b.name,b.group,b.priority||'P3',b.params.signText||'',...b.ids].some(k=>k.toLowerCase().includes(q)));
    return {count:rows.length, buildings:rows.map(b=>summary(b,index))};
  }
  let b;
  const mass = args.action==='massing';
  if (args.action==='create' || (mass && args.lotId)) {
    if (index.has(args.id) || buildings.some(x=>x.id===args.id || x.missingIds?.includes(args.id)) ||
        components.some(c=>c.citySource?.some(s=>s.id===args.id)))
      throw Error('楼号已被构件、原楼备份或既有建筑占用 '+args.id);
    if (mass) {
      const lot=args.lots.find(l=>l.id===args.lotId);
      if (!lot) throw Error('地块已变化，请重新选取空地');
      if (components.some(c=>c.cityLotId===lot.id))
        throw Error('地块已有建筑，请使用现有 P1 楼号');
      b=R.createOnLot(args.id,lot);
      b.priority='P1';
    } else b = R.create(args.id, [0,0,0], buildings);
  } else b = choose(buildings,args.id);
  const members = b.ids.map(k=>index.get(k));
  const blocked = members.find(c=>c.locked || c.generatedBy);
  if (blocked) throw Error('请先处理锁定或派生构件 '+blocked.id);
  for (const item of members) R.validate(item);
  const state = R.init(b,members);
  let patch, passage, pieceUid, notes = [];
  if(state.detail?.mode==='complete' && !['massing','restore'].includes(args.action) &&
    !(args.action==='form'&&!args.params&&!args.style&&args.totalCm==null&&args.nightPercent==null))
    throw Error('完整精模沿用作者网格、饰面和通行结构。请修改收件模型后重新试算，或使用带 MASS 的叠加模式。');
  if (mass) {
    if (state.params.priority!=='P1') throw Error('仅支持现有 P1 重点楼或在空地新建 P1');
    if (args.interior) state.params.interior=args.interior;
    if (!args.result) {
      const lot=args.lots.find(l=>l.id===b.cityLotId);
      const model=state.mode==='original'?null:R.solve(state);
      const info=R.exchangeInfo(b,state,lot,model,state);
      return {info, groundCm:state.params.groundCm, floorCm:state.params.floorCm};
    }
    const target=R.fromMass(b,state,args.result);
    patch=R.changes(b,members,target.state,target.model);
    notes.push(...target.model.notes);
    if (members.length && b.source!=='param')
      notes.push('改建会保留 '+members.length+' 件原楼备份，可通过 restore 恢复。', ...b.notes);
  } else if (args.action==='envelope') {
    pieceUid=editEnvelope(b,state,args);
    ({patch,notes}=reshape(b,members,state,args));
  } else if (args.action==='plan') {
    if(b.source!=='param'||state.params.priority!=='P1'||state.params.interior==='facade')
      throw Error('请先设置为 P1 可进入的参数建筑。');
    const P=F.plan,floor=args.floor;
    if(state.plan?.levels.some(l=>l.floor===floor)&&!args.replacePlan)throw Error('本层已有室内分隔。确认覆盖后传 replacePlan=true。');
    if(floor>state.params.floors)throw Error('指定楼层超出实际楼层。');
    const ctx=P.context(state,floor,R.solve(state));
    const G=require('./Web/city_gray.js');
    const auto=args.planLayout||'auto',solver=(auto==='gray'||(auto==='auto'&&G.wants(args.brief)))?G:require('./Web/city_patterns.js');
    const choices=solver.options(ctx,args.brief,{mode:args.planMode||'brief',rules:args.planRules,limit:8});
    const result=choices[(args.variant||0)%choices.length];
    if(args.planMode==='floor'&&result.mode!=='floor')throw Error('当前楼层无法匹配整层范式，可改用 planMode=brief 试排清单。');
    state.plan=P.update(state.plan,result.level);
    const model=R.solve(state);
    patch=R.changes(b,members,state,model);
    notes=[result.title+' · 分区占比 '+Math.round(result.metrics.cover*100)+'% · 共用 '+(result.merged||0)+' 段外墙。',...result.notes,...model.notes];
  } else if (args.action==='access') {
    ({patch,notes,passage}=circulation(b,members,state,args.cityAccess));
  } else if (args.action==='restore') {
    const original = members[0].citySource;
    if (b.source!=='param' || !original?.length) throw Error('本栋没有改建前原楼备份');
    for (const c of original) {
      if (c.locked || c.generatedBy || (c.id!==b.anchorId && index.has(c.id)))
        throw Error('原件已锁定或 ID 冲突 '+c.id);
      R.validate(c);
    }
    patch={put:original,remove:[]};
  } else if (args.action==='style') {
    if (state.mode==='original') {
      if (args.style.accent) throw Error('原楼只支持墙面材质和颜色，线脚颜色仅用于参数楼');
      state.paint=style(state.paint,args.style);
      patch=R.changes(b,members,state,null);
    } else {
      if (b.source!=='param') throw Error('请先用 form 将白盒或样板转为参数楼');
      // 仅换色时沿用原来的装配表和手工位置，避免引入几何改动。
      const item={...members[0],cityStyle:style(state.style,args.style)};
      R.validate(item);
      patch={put:[item],remove:[]};
    }
  } else if (args.action==='grade' && state.mode==='original') {
    patch={put:members.map(c=>({...c,cityPriority:args.params.priority})),remove:[]};
    notes.push('原件仅标记等级，进入参数改建后可设置室内与招牌。');
  } else if (args.action==='form' || args.action==='create' || args.action==='grade') {
    if(args.action==='grade'&&b.source!=='param')throw Error('白盒请用 form 设置分级并转为参数楼。');
    ({patch,notes}=reshape(b,members,state,args));
    if (members.length && b.source!=='param')
      notes.push('改建将收起 '+members.length+' 件，原楼几何和材质可用 restore 恢复。', ...b.notes);
  } else throw Error('未知楼栋操作');

  for (const id of patch.remove) index.delete(id);
  for (const item of patch.put) index.set(item.id,item);
  const after = [...index.values()];
  R.ownership(after);
  const current = R.scan(after);
  const target = choose(current,b.anchorId);
  if (args.action==='restore' && (target.id!==b.id || target.ids.length!==patch.put.length ||
      patch.put.some(c=>!target.ids.includes(c.id))))
    throw Error('原楼备份的楼号或成员不匹配，不能连带恢复其他构件');
  const conflicts = R.overlaps(target,current).map(x=>({id:x.id,name:x.name}));
  const data = summary(target,index,true);
  data.notes = [...new Set([...notes,...data.notes])];
  return {building:data, conflicts, patch, passage, pieceUid};
}

async function main() {
  let input='';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) input+=chunk;
  const {components,args,glyphs}=JSON.parse(input);
  globalThis.LL59_SIGN_GLYPHS=glyphs;
  process.stdout.write(JSON.stringify(plan(components,args)));
}

main().catch(error=>{
  process.stderr.write(String(error.message || error));
  process.exitCode=1;
});
