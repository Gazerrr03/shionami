/* 逐面装配。选面与墙窗使用同一套有向墙轴，局部 x 由 a 指向 b，y 向室内。
 * 只保存编辑意图。墙面、收口、栏杆和外饰全部由 CityForm 的共享母件生成。
 */
(function(root,factory){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const api=factory(()=>node?require('./city_form.js'):root.CityForm);
  if(root)root.CitySkins=api;
  if(node)module.exports=api;
})(typeof window!=='undefined'?window:null,function(form){
  'use strict';
  const mm=n=>Math.round(n*1000)/1000||0;
  const must=(ok,message)=>{if(!ok)throw Error(message);};
  const names={front:'临街面',right:'右立面',back:'背立面',left:'左立面'};
  const cornerNames=['前左','前右','后右','后左'];
  const widths={startPct:[0,99],endPct:[1,100],depthCm:[120,450],railCm:[90,150],
    spacingCm:[50,600],projectionCm:[8,120]};
  const options={
    kind:['plain','balcony','walk'],rail:['glass','metal','solid'],
    feature:['none','fins','shade','band','frame'],
    material:['inherit','stone','concrete','metal','brick','oak'],
    window:['inherit','grid','ribbon','curtain','tall','solid']
  };
  const ranges={startPct:'起点',endPct:'终点',depthCm:'内收深度',railCm:'栏杆高度',
    spacingCm:'构件间距',projectionCm:'出挑深度'};

  // aliases 与真实行键相同，额外处理临街边两端的斜接块及退台后的边重编号。
  function catalog(state) {
    const F=form(),{params,fit,mass}=state,p=F.normalize(params,fit,mass);
    if(mass?.authored||!['P1','P2'].includes(p.priority))return [];
    const result=[];
    function add(id,label,a,b,minFloor,maxFloor,aliases,tip=''){
      const length=mm(Math.hypot(a[0]-b[0],a[1]-b[1]));
      if(!tip&&length<100)tip='短弦保留原窗墙拼法，仅可修改材质及颜色。';
      const desc={id,label,a:a.map(mm),b:b.map(mm),minFloor,maxFloor,length,finishOnly:!!tip,tip};
      result.push({desc,aliases});
      return desc;
    }
    if(mass||fit) {
      const site=mass?F.lots.massFrame(mass):F.lots.frame(fit);
      const front=F.lots.frontage(site,p.recess==='none'?0:p.recessCm);
      let sections=site.sections||[{...site,fromFloor:1,toFloor:p.floors}];
      if(mass?.entryChord){
        const rest=sections[0].toFloor>1?[{...sections[0],fromFloor:2}]:[];
        sections=[{...site,fromFloor:1,toFloor:1},...rest,...sections.slice(1)];
      }
      for(const [index,section] of sections.entries()){
        const {fromFloor:lo,toFloor:hi}=section;
        const group=sections.length>1?(lo===hi?lo+'F':lo+'–'+hi+'F')+' · ':'';
        if(section.edge)add('front',group+names.front,front.at(front.from,0),front.at(front.to,0),
          lo,hi,['front','edge'+section.edge.index]);
        for(const e of section.faces){
          if(e===section.edge)continue;
          const wing=section.regions?.length>1?'楼翼 '+(e.regionIndex+1)+' · ':'';
          const label=group+wing+(e.courtIndex?'内院边 ':'外立面 ')+String(e.index+1).padStart(2,'0');
          add('e'+index+'_'+e.index,label,e.at(e.from,0),e.at(e.to,0),lo,hi,['edge'+e.index]);
        }
      }
    }else{
      const sides=F.makeSides(p),extension=F.wingRange(p,sides);
      for(const [id,e] of Object.entries(sides))
        add(id,names[id],e.at(e.from,0),e.at(e.to,0),1,p.floors,[id]);
      const {ring,edgeKeys,corners}=F.outline(p);
      for(const c of corners){
        const id='corner'+c.index,first=edgeKeys.indexOf(id+'/0'),arc=p.corner==='round';
        const path=ring.slice(first,first+(arc?17:2));
        const d=add(id,cornerNames[c.index]+(arc?'圆角':'斜角'),path[0],path.at(-1),
          1,p.floors,[id],'转角使用专用母件，仅可修改材质及颜色。');
        if(arc){
          d.path=path;
          d.length=mm(path.slice(1).reduce((s,[x,y],i)=>s+Math.hypot(x-path[i][0],y-path[i][1]),0));
        }
      }
      if(extension) {
        const {attached:e,start,end}=extension,d=-p.annexDepthCm,n=p.annexFloors;
        // 首次启用时默认落在外露侧段，百分比仍以整面轴线为准。
        const joint=result.find(t=>t.desc.id===e.name).desc;
        const left=Math.floor((start-e.from)*100/joint.length),right=Math.ceil((end-e.from)*100/joint.length);
        if(Math.max(left,100-right)*joint.length>=18000)
          joint.preferred=left>=100-right?[0,left]:[right,100];
        add('annex_front','附楼 · 外侧',e.at(start+20,d),e.at(end-20,d),1,n,['front']);
        add('annex_sideL','附楼 · 左侧',e.at(start,0),e.at(start,d),1,n,['sideL']);
        add('annex_sideR','附楼 · 右侧',e.at(end,d),e.at(end,0),1,n,['sideR']);
      }
    }
    return result;
  }

  function list(state){return catalog(state).map(x=>x.desc);}
  function defaults(desc){
    const [startPct,endPct]=desc.preferred||(desc.length<300?[0,100]:[20,80]);
    return {id:desc.id,fromFloor:desc.minFloor,toFloor:desc.maxFloor,startPct,endPct,
      kind:'plain',depthCm:180,rail:'glass',railCm:110,feature:'none',spacingCm:180,projectionCm:42,
      material:'inherit',color:'#D0D0D0',window:'inherit'};
  }
  function validate(faces,state,entries=catalog(state)){
    must(Array.isArray(faces)&&faces.length<=128,'每栋建筑最多设置 128 条立面分段。');
    if(!faces.length)return faces;
    must(entries.length,'仅支持 P1、P2 参数建筑或已模块化体块的立面编辑。');
    const occupied=new Set(),all=new Map(entries.map(x=>[x.desc.id,x.desc]));
    for(const f of faces){
      const d=all.get(f?.id);
      must(d,'立面不在当前建筑轮廓中，请重新选面。');
      const title=d.label+' · ';
      const fields=Object.keys(defaults(d));
      must(Object.keys(f).length===fields.length&&fields.every(k=>Object.hasOwn(f,k)),title+'设置字段不完整或包含未知字段。');
      must(Number.isInteger(f.fromFloor)&&Number.isInteger(f.toFloor)&&f.fromFloor>=d.minFloor&&
        f.toFloor<=d.maxFloor&&f.fromFloor<=f.toFloor,title+'请选择该立面范围内的楼层。');
      for(let n=f.fromFloor;n<=f.toFloor;n++){
        const key=f.id+'/'+n;
        must(!occupied.has(key),title+n+'F 已有一段设置，请错开楼层。');
        occupied.add(key);
      }
      for(const [key,[a,b]] of Object.entries(widths))
        must(Number.isInteger(f[key])&&f[key]>=a&&f[key]<=b,title+ranges[key]+'需要 '+a+' 至 '+b+' 的整数。');
      must(f.endPct>f.startPct,title+'终点必须位于起点之后。');
      for(const [key,values] of Object.entries(options))
        must(values.includes(f[key]),title+'请选择有效的立面、窗式、材质和构件类型。');
      must(typeof f.color==='string'&&/^#[a-f0-9]{6}$/i.test(f.color),title+'请输入六位十六进制颜色。');
      must(!d.finishOnly||f.kind==='plain'&&f.window==='inherit'&&f.feature==='none',title+d.tip);
    }
    return faces;
  }

  const minSpan={plain:20,window:100,balcony:180,walk:180,project:180,bay:140};
  const overlapsFloors=(f,g)=>f.fromFloor<=g.toFloor&&g.fromFloor<=f.toFloor;
  // 整面底色、楼段色和可排序的局部装配表分开校验。隐藏构件不占用立面区间。
  function validateParts(pieces,zones,state,entries=catalog(state)){
    must(Array.isArray(pieces)&&pieces.length<=128,'每栋建筑最多设置 128 个立面构件。');
    must(Array.isArray(zones)&&zones.length<=2,'整栋分色只支持基座和顶部两个区段。');
    if(!pieces.length&&!zones.length)return;
    must(entries.length,'仅支持 P1、P2 参数建筑或已模块化体块的立面编辑。');
    const rows=new Map(),ids=new Set(),floors=Math.max(...entries.map(x=>x.desc.maxFloor));
    for(const z of zones){
      must(z&&['podium','crown'].includes(z.id)&&!ids.has(z.id)&&Object.keys(z).length===5,
        '分色标识必须为唯一的基座或顶部。');
      ids.add(z.id);
      must(Number.isInteger(z.fromFloor)&&Number.isInteger(z.toFloor)&&z.fromFloor>=1&&
        z.toFloor<=floors&&z.fromFloor<=z.toFloor,'分色楼层超出当前建筑。');
      must(z.id==='podium'?z.fromFloor===1:z.toFloor===floors,'裙房应从首层开始，顶部应截止顶层。');
      must(options.material.includes(z.material)&&z.material!=='inherit'&&typeof z.color==='string'&&
        /^#[a-f0-9]{6}$/i.test(z.color),'请选择分色材质及六位十六进制颜色。');
    }
    must(zones.length<2||!overlapsFloors(...zones),'基座和顶部不能覆盖同一楼层。');
    ids.clear();
    for(const f of pieces){
      const entry=entries.find(x=>x.desc.id===f?.id);
      must(entry,'构件所在的立面已不存在，请重新选面。');
      const {uid,name,enabled,kind,depthCm,...base}=f;
      must(typeof uid==='string'&&/^[a-z][a-z0-9_]{0,11}$/.test(uid)&&!ids.has(uid),'构件编号无效或重复。');
      ids.add(uid);
      must(typeof name==='string'&&name.trim()&&[...name].length<=24&&!/[\x00-\x1f\x7f\ud800-\udfff]/u.test(name),
        '请输入 1 至 24 字的构件名称。');
      const title=entry.desc.label+' · '+name+' ';
      must(!entry.desc.finishOnly,title+entry.desc.tip);
      must(typeof enabled==='boolean'&&typeof kind==='string'&&Object.hasOwn(minSpan,kind),title+'构件类型或启用状态无效。');
      const [low,high]=kind==='project'?[80,300]:kind==='bay'?[30,180]:widths.depthCm;
      must(Number.isInteger(depthCm)&&depthCm>=low&&depthCm<=high,title+'深度需为 '+low+' 至 '+high+' cm 的整数。');
      validate([{...base,kind:'plain',depthCm:180}],state,[entry]);
      if(!enabled)continue;
      must(!['window','bay'].includes(kind)||base.window!=='solid',title+'请为窗段或凸窗选择有玻璃的窗式。实墙请使用装饰段。');
      if(!rows.has(f.id))rows.set(f.id,[]);
      const group=rows.get(f.id);
      for(const g of group)must(!overlapsFloors(f,g)||f.startPct>=g.endPct||f.endPct<=g.startPct,
        title+'与「'+g.name+'」重叠，请错开楼层或水平区间。');
      group.push(f);
    }
  }

  // 使用立面轴而非拆段后的墙长计算百分比，遇到附楼连接带时保留共墙。
  function interval(f,c){
    const {face,key,from,to}=c;
    const side=/^(left|right|back)(?:\/[lr])?$/.test(key);
    const x0=side?face.from:from,span=(side?face.to:to)-x0;
    return [Math.max(from,x0+span*f.startPct/100),Math.min(to,x0+span*f.endPct/100)];
  }
  function strip(face,x0,x1,d0,d1){
    return [face.at(x0,d0),face.at(x1,d0),face.at(x1,d1),face.at(x0,d1)];
  }

  // 入口保留同一条行走轴；局部切分不能把回墙留在门框内。
  function cut(c,u,v,title){
    const {door,from,to}=c;
    let inner=false;
    if(door){
      const a=door.center-door.clear/2-25,b=door.center+door.clear/2+25;
      inner=v>a&&u<b;
      if(inner){
        u=Math.max(from,Math.min(u,a-20));
        v=Math.min(to,Math.max(v,b+20));
      }
    }
    if(u-from<1)u=from;
    if(to-v<1)v=to;
    must(v-u>=180,title+'内收段至少需要 1.8 m，请加宽选区或避开附楼。');
    const a=u+20,b=v-20;
    if(inner)must(door.center-door.clear/2-a>=10&&b-door.center-door.clear/2>=10,
      title+'入口两侧没有足够的门套和回墙空间，请缩小门宽或调整门位。');
    return {u,v,a,b,inner};
  }

  function guardrail(f,panel,lo,s,k,u,v){
    const height=lo+f.railCm;
    if(v-u<8)return;
    const add=(id,...args)=>panel('balcony/'+k+id,...args);
    const solid=f.rail==='solid';
    add('foot','frame',u,v,s+2,s+14,lo,lo+8,true);
    add('cap','rail',u,v,s+2,s+14,height-6,height,true);
    if(solid)add('panel','wall',u,v,s+3,s+13,lo+8,height-6,true);
    else{
      const glass=f.rail==='glass';
      if(glass)add('infill','glass',u+2,v-2,s+8,s+11,lo+8,height-6,true);
      else for(let i=1;i<5;i++){
        const z=lo+8+(height-lo-14)*i/5;
        add('bar'+i,'rail',u,v,s+8,s+11,z-1.8,z+1.8,true);
      }
      const count=Math.ceil((v-u)/Math.min(f.spacingCm,180));
      for(let i=0;i<=count;i++){
        const x=u+2+(v-u-4)*i/count;
        add('post'+i,'rail',x-2,x+2,s+3,s+8,lo+8,height-6,true);
      }
    }
  }

  // 阳台用整段防护。走廊首层开放为柱廊，上层栏杆在立柱前连续布置。
  function gallery(f,c,cut,panel,opening) {
    const {lo,hi,floor,door,s}=c,{a,b,inner}=cut;
    const walk=f.kind==='walk',width=b-a;
    const rail=(k,u,v)=>guardrail(f,panel,lo,s,k,u,v);
    if(!walk||floor>1){
      if(inner&&floor===1){
        rail('L/',a,door.center-door.clear/2-16);
        rail('R/',door.center+door.clear/2+16,b);
      }else rail('',a,b);
    }
    if(walk){
      const n=Math.max(1,Math.round(width/Math.max(155,f.spacingCm)));
      const y=floor===1?s+2:s+14,th=Math.min(28,Math.max(10,f.depthCm-110));
      for(let i=0;i<=n;i++){
        const x=a+th/2+(width-th)*i/n;
        if(Math.abs(x-opening.center)<opening.clear/2+th/2+14)continue;
        const key='walk/p'+i+'/';
        panel(key+'base','base',x-th/2,x+th/2,y,y+th,lo,lo+18,true);
        panel(key+'shaft','wall',x-th*.4,x+th*.4,y+th*.1,y+th*.9,lo+18,hi-12,true);
      }
      panel('walk/beam','trim',a,b,s,s+48,hi-12,hi);
      panel('walk/lamp','light',a+4,b-4,s+50,s+56,hi-3,hi);
    }else{
      panel('balcony/edge','trim',a,b,s,s+20,hi-7,hi);
    }
  }

  // 构件仅使用安装带内的参数，不更改门窗宽高。竖向构件避开入口。
  function ornaments(f,c,u,v,panel,title) {
    if(f.feature==='none')return;
    const {section,lo,hi,door,s}=c;
    const depth=Math.min(f.projectionCm,section?section.setbackCm+Math.min(0,s)-.2:Infinity);
    must(depth>=1,title+'建筑过于贴近用地边界，请增大退距后再加挑出构件。');
    if(depth<f.projectionCm){
      const note='为避免越过用地边界，外饰实际出挑限制为 '+mm(depth)+' cm。';
      if(!c.remarks.includes(note))c.remarks.push(note);
    }
    const origin=Math.min(s,0),front=origin-depth,w=v-u;
    must(w>=20,title+'装饰区净宽至少需要 20 cm。');
    const blocked=x=>door&&Math.abs(x-door.center)<door.clear/2+24;
    const fit=(k,...args)=>panel(f.feature+'/'+k,...args);
    if(f.feature==='fins'){
      const n=Math.max(1,Math.round(w/f.spacingCm)),slat=Math.min(10,w/6);
      let made=0;
      for(let i=0;i<=n;i++){
        const x=u+slat/2+(w-slat)*i/n;
        if(blocked(x))continue;
        fit('blade'+i,'wall',x-slat/2,x+slat/2,front,origin,lo,hi,true);
        made++;
      }
      must(made,title+'竖向构件将遮挡门，请加宽或移动选区。');
    }else if(f.feature==='shade'){
      const z=hi-9,n=Math.max(1,Math.round(w/f.spacingCm));
      fit('sheet','wall',u,v,front,origin,z,hi);
      fit('edge','trim',u,v,front,front+Math.min(5,depth),z-5,z);
      for(let i=0;i<=n;i++){
        const x=u+3+(w-6)*i/n;
        fit('strut'+i,'frame',x-3,x+3,front+Math.min(5,depth),origin,z-9,z);
      }
    }else if(f.feature==='band'){
      fit('belt','wall',u,v,front,origin,hi-17,hi);
      fit('line','trim',u,v,front,front+Math.min(4,depth),hi-21,hi-17);
    }else{
      const bar=Math.min(w/6,14);
      const sill=!door&&f.kind==='plain';
      fit('head','wall',u,v,front,origin,hi-bar,hi);
      for(const [id,x] of [['l',u],['r',v-bar]])
        if(!blocked(x+bar/2))fit(id,'wall',x,x+bar,front,origin,lo,hi-bar,true);
      const n=Math.max(1,Math.round((w-bar)/f.spacingCm));
      for(let i=1;i<n;i++){
        const x=u+bar/2+(w-bar)*i/n;
        if(!blocked(x))fit('post'+i,'wall',x-bar/3,x+bar/3,front,origin,sill?lo+bar:lo,hi-bar,true);
      }
      if(sill)fit('sill','wall',u+bar,v-bar,front,origin,lo,lo+bar,true);
    }
  }

  function prepare(faces,state,pieces=[],zones=[]){
    const entries=catalog(state),F=form(),p=F.normalize(state.params,state.fit,state.mass),plan=F.plan;
    validate(faces,state,entries);
    validateParts(pieces,zones,state,entries);
    const table=new Map(),edits=new Map(),reserved=[],local=new Map();
    const byUid=new Map(),exterior=[];
    const main=!state.fit&&!state.mass?F.outline(p).ring:null;
    const annex=main&&F.wingRange(p,F.makeSides(p));
    const annexRing=annex&&strip(annex.attached,annex.start,annex.end,-p.annexDepthCm,0);
    const mainDoor=main&&F.makeSides(p).front;
    for(const f of faces){
      const {desc,aliases}=entries.find(x=>x.desc.id===f.id);
      const edit={...f,label:desc.label};
      if(f.kind!=='plain'||f.feature!=='none')local.set(edit,new Set());
      const owner=f.id.startsWith('annex_')?'annex':'main';
      for(let floor=f.fromFloor;floor<=f.toFloor;floor++){
        const prefix=owner+'/f'+floor+'/';
        for(const alias of aliases)table.set(prefix+alias,edit);
        edits.set(prefix+edit.id,edit);
      }
    }
    for(const f of pieces){
      if(!f.enabled)continue;
      const {desc,aliases}=entries.find(x=>x.desc.id===f.id);
      const item={...f,label:desc.label+' · '+f.name,alias:aliases[0]};
      byUid.set(f.uid,item);
      local.set(item,new Set());
      const owner=f.id.startsWith('annex_')?'annex':'main';
      for(let floor=f.fromFloor;floor<=f.toFloor;floor++){
        const prefix=owner+'/f'+floor+'/';
        let edit=table.get(prefix+item.alias);
        if(!edit?.items){
          must(!edit||edit.kind==='plain'&&edit.feature==='none',item.label+' 与旧版整面内收或装饰重合，请先转为独立构件。');
          edit={window:'inherit',material:'inherit',...edit,kind:'pieces',items:[]};
          for(const alias of aliases)table.set(prefix+alias,edit);
        }
        edit.items.push(item);
      }
    }
    for(const edit of new Set(table.values()))edit.items?.sort((a,b)=>a.startPct-b.startPct);
    const get=(prefix,key)=>table.get(prefix+key.split('/')[0]);

    function reserve(f,c,cut,title){
      const {face,section,floor,s}=c,{u,v}=cut;
      const poly=strip(face,u+.1,v-.1,s+.1,s+f.depthCm+20);
      const isWing=f.id.startsWith('annex_');
      const regions=section?.regions||[{ringsCm:[isWing?annexRing:section?.ring||main]}];
      must(plan.within(poly,regions),title+'内收段超出楼板，请缩小范围或减小深度。');
      // 真实可达层为新门洞保留向内的落脚及横向通行空间。
      const active=[poly];
      if(c.through){
        const center=cut.inner?c.door.center:(u+v)/2,end=s+f.depthCm+20;
        const pad=strip(face,center-55,center+55,end,end+100);
        must(plan.within(pad,regions),title+'门后没有足够的落脚空间，请减小内收深度。');
        active.push(pad);
      }
      const intersects=q=>active.some(poly=>plan.overlaps(poly,q));
      for(const r of reserved)if(r.floor===floor&&r.polys.some(intersects))
        throw Error(title+'内收段与'+r.name+'重叠，请缩短选区或减小深度。');
      if(c.through&&floor===1&&!isWing&&f.id!=='front'&&!c.key.endsWith('/court')){
        const front=mainDoor||F.lots.frontage(section,p.recess==='none'?0:p.recessCm);
        const t=p.entryOffsetCm;
        const reservedDoor=c.walk?.keep||strip(front,t-55,t+55,0,c.passage?.depth||204);
        must(!intersects(reservedDoor),title+'内收段占用了入口通道，请远离门口。');
      }
      for(const core of c.walk?.cores||[])if(core.low<=floor&&core.high>=floor)
        must(!intersects(core.expanded)&&!intersects(core.front),title+'内收段占用楼电梯、前室或出入口，请调整范围。');
      const level=state.plan?.levels?.find(l=>l.floor===floor);
      if(level)must(!level.walls.some(w=>intersects(plan.shape(w)))&&!level.rooms.some(r=>intersects(r.ring)),
        title+'内收段占用已编辑的墙、房间或灰空间，请调整室内平面或缩小选区。');
      reserved.push({name:f.label,polys:active,floor});
    }

    function exposed(f,c,left,right){
      // 主楼左右面与附楼端面盖住相邻墙端。整面内收时保留这 20 cm。
      if(main&&(f.id==='left'||f.id==='right')){
        left=Math.max(left,-p.depthCm/2+20);
        right=Math.min(right,p.depthCm/2-20);
      }
      if(f.id==='annex_sideL')right=Math.min(right,c.to-20);
      if(f.id==='annex_sideR')left=Math.max(left,c.from+20);
      return [left,right];
    }

    // 除地块退距外还要检查内院、凹角和相邻楼翼。只比较同层实体，允许端点相接。
    function projection(f,c,u,v,title){
      const {section,face,s,floor}=c;
      must(!section||f.depthCm<=section.setbackCm,title+'挑出深度超过用地退距 '+section?.setbackCm+' cm，请减小深度。');
      const poly=strip(face,u+.1,v-.1,s-f.depthCm,s-.1);
      const rings=section?.regions?.flatMap(g=>g.ringsCm)||[section?.ring||main];
      if(annexRing&&floor<=p.annexFloors)rings.push(annexRing);
      for(const ring of rings)for(let i=0;i<ring.length;i++)
        must(!plan.overlaps(poly,[ring[i],ring[(i+1)%ring.length]]),title+'挑出部分与其他外墙相交，请移动选区或减小深度。');
      for(const r of exterior)if(r.floor===floor)
        must(!plan.overlaps(poly,r.poly),title+'挑出部分与「'+r.name+'」相交，请调整深度。');
      exterior.push({poly,floor,name:f.name});
    }

    function leaf(c,panel,opening,depth){
      // 不可进入的楼层使用实体门扇；可达层保留完整门洞。
      const {lo,hi}=c,center=opening.center,x1=center-opening.clear/2,x2=center+opening.clear/2;
      panel('door/leaf','door',x1,x2,depth+4,depth+20,lo,Math.min(hi-15,lo+226),true);
      panel('door/pull','trim',x2-12,x2-8,depth-2,depth+4,lo+82,lo+126);
    }

    // 外挑阳台的行走面与本层楼板齐平。侧边复用正面栏杆，只交换局部坐标轴。
    function project(f,c,u,v,panel,tag,n,title){
      const {lo,s,floor}=c,front=s-f.depthCm;
      if(c.through)reserve({...f,depthCm:0},c,{u,v},title);
      const opening={center:(u+v)/2,clear:Math.min(130,v-u-24),balcony:true};
      c.draw(tag,u,v,s,n,opening,f);
      if(!c.through)leaf(c,panel,opening,s);
      panel('project/deck','floor',u,v,front,s,lo-(floor===1?3:16),lo,true);
      guardrail(f,panel,lo,front,'',u,v);
      for(const left of [true,false]){
        const side=(k,role,x0,x1,y0,y1,...rest)=>
          panel(k,role,left?u+y0:v-y1,left?u+y1:v-y0,x0,x1,...rest);
        guardrail(f,side,lo,0,left?'sideL/':'sideR/',front+14,s);
      }
      // 竖向附加件要留出两侧回栏与正面栏板净空。顶部遮阳和腰线可以延伸至阳台外侧。
      if(f.feature==='frame'||f.feature==='fins'){
        const projectionCm=Math.min(f.projectionCm,f.depthCm-14);
        if(projectionCm<f.projectionCm)c.remarks.push(title+'竖向构件按栏板位置缩短至 '+projectionCm+' cm。');
        ornaments({...f,projectionCm},{...c,door:opening},u+14,v-14,panel,title);
      }else ornaments(f,{...c,door:opening},u,v,panel,title);
    }

    // 凸窗移出整段窗墙，再封闭窗台板、顶板和两端回墙，原墙轴不留第二层玻璃。
    function bay(f,c,u,v,panel,tag,n,title){
      const {lo,hi,s}=c,front=s-f.depthCm;
      panel('bay/sill','wall',u,v,front,s,lo,lo+16,true);
      panel('bay/head','wall',u,v,front,s,hi-16,hi,true);
      panel('bay/returnL','wall',u,u+20,front,s+20,lo+16,hi-16,true);
      panel('bay/returnR','wall',v-20,v,front,s+20,lo+16,hi-16,true);
      c.draw(tag,u+20,v-20,front,n,null,f,16);
      ornaments(f,{...c,s:front,door:null},u,v,panel,title);
    }

    function drawItems(edit,c){
      const {key,from,to,s,count,door,floor,draw,put}=c;
      const joined=/^(left|right|back)\/[lr]$/.test(key);
      const bays=(x,y)=>Math.max(1,Math.round(count*(y-x)/(to-from)));
      let cursor=from,offset=s,gap=0;
      function remaining(end){
        if(end-cursor<=.201)return;
        const entry=door&&door.center>cursor&&door.center<end?door:null;
        draw(entry?key:key+'/gap'+gap++,cursor,end,s,bays(cursor,end),entry);
      }
      for(const f of edit.items){
        const title=f.label+' · '+floor+'F ';
        const inset=f.kind==='walk'||f.kind==='balcony',out=f.kind==='project'||f.kind==='bay';
        let [u,v]=interval(f,c);
        if(inset)[u,v]=exposed(f,c,u,v);
        if(v<=u||joined&&v-u<minSpan[f.kind])continue;
        const span=inset?cut(c,u,v,title):null;
        const entry=door&&v>door.center-door.clear/2-25&&u<door.center+door.clear/2+25?door:null;
        if(span)({u,v}=span);
        else if(entry){
          must(!out,title+'外挑构件不能覆盖入口，请移开选区或改到其他楼层。');
          u=Math.min(u,Math.max(from,door.center-door.clear/2-25));
          v=Math.max(v,Math.min(to,door.center+door.clear/2+25));
          must(f.kind!=='window'||Math.max(door.center-u,v-door.center)-door.clear/2-10>=100,
            title+'门洞一侧至少需保留 100 cm 净窗宽，请移动选区或加宽窗段。');
        }
        must(u>=cursor-.001,title+'为入口和回墙预留的范围与相邻构件重叠，请调整分段。');
        must(v-u>=minSpan[f.kind],title+'净宽至少需要 '+minSpan[f.kind]+' cm，请加宽选区。');
        remaining(u);
        cursor=v;
        local.get(f).add(floor);
        const tag='part/u-'+f.uid+(joined?key.slice(-2):'');
        const panel=(k,...args)=>put(tag+'/'+k,...args);
        if(inset){
          const d=drawInset(f,c,span,panel,title,tag);
          if(span.inner)offset=d;
        }else if(out){
          projection(f,c,u,v,title);
          (f.kind==='bay'?bay:project)(f,c,u,v,panel,tag,bays(u,v),title);
        }else{
          draw(tag,u,v,s,bays(u,v),entry,f);
          ornaments(f,c,u,v,panel,title);
        }
      }
      remaining(to);
      return offset;
    }

    function draw(f,c){
      if(f.items)return drawItems(f,c);
      const {key,from,to,door,s,count,floor,draw,put}=c;
      const title=f.label+' · '+floor+'F ';
      const panel=(tag,...args)=>put('env/'+f.id+'/'+key+'/'+tag,...args);
      let [left,right]=interval(f,c);
      const joined=/^(left|right|back)\/[lr]$/.test(key);
      if(right<=left||joined&&right-left<(f.kind==='plain'?20:180)){
        draw(key,from,to,s,count,door);
        return s;
      }
      local.get(f)?.add(floor);
      if(f.kind==='plain'){
        draw(key,from,to,s,count,door);
        ornaments(f,c,left,right,panel,title);
        return s;
      }
      [left,right]=exposed(f,c,left,right);
      const span=cut(c,left,right,title);
      return drawInset(f,c,span,panel,title);
    }

    function drawInset(f,c,span,panel,title,partKey){
      const {key,from,to,door,s,count,lo,hi,floor,draw}=c;
      reserve(f,c,span,title);
      const {u,v,a,b,inner}=span,depth=s+f.depthCm;
      const bays=(x,y)=>Math.max(1,Math.round(count*(y-x)/(to-from)));
      const margin=(tag,x,y)=>{
        if(y-x<=.201)return;
        const entry=door&&door.center>x&&door.center<y?door:null;
        draw(entry?key:key+'/'+tag,x,y,s,bays(x,y),entry);
      };
      if(!partKey){
        margin('before',from,u);
        margin('after',v,to);
      }
      panel('returnL','wall',u,a,s,depth+20,lo,hi,true);
      panel('returnR','wall',b,v,s,depth+20,lo,hi,true);
      const opening=inner?door:{center:(a+b)/2,clear:Math.min(130,b-a-24),balcony:true};
      draw(partKey||(inner?key:key+'/inset'),a,b,depth,bays(a,b),opening,partKey?f:null);
      if(!inner&&!c.through)leaf(c,panel,opening,depth);
      gallery(f,c,span,panel,opening);
      const openSide=f.kind==='walk'&&floor===1&&c.through&&!inner;
      ornaments(f,openSide?{...c,door:opening}:c,u,v,panel,title);
      return inner?depth:s;
    }

    function furnish(parts,remarks){
      for(const [f,floors] of local){
        must(floors.size,f.label+'所选位置被附楼或原有内收面占用，请移动选区或调整楼层。');
        const hidden=[];
        for(let n=f.fromFloor;n<=f.toFloor;n++)if(!floors.has(n))hidden.push(n);
        if(f.uid)must(hidden.every(n=>f.id===p.annex&&n<=p.annexFloors),
          f.label+'在 '+hidden.join('、')+'F 被原有内收面遮挡，请移动选区或调整楼层。');
        if(hidden.length)remarks.push(f.label+'的 '+hidden.join('、')+'F 没有足够外露墙段，已保留原连接。');
      }
      if(!reserved.length)return;
      F.access.furnish(parts,reserved.map(r=>({low:r.floor,expanded:r.polys[0],front:r.polys.at(-1)})));
    }
    function paint(parts){
      for(const row of parts){
        if(row[1]!=='wall'&&row[1]!=='base')continue;
        const m=row[0].match(/^((?:main|annex)\/f\d+\/)(?:(?:real|finish)\/)?(?:(env\/|part\/u-)(\w+)|(front|left|right|back|corner\d+|edge\d+|sideL|sideR))\//);
        if(!m)continue;
        // 只给实体外墙调色。室内、广告、玻璃、门框和屋顶保持各自的材质槽。
        const piece=m[2]==='part/u-'?byUid.get(m[3]):null;
        const face=m[2]==='env/'?edits.get(m[1]+m[3]):table.get(m[1]+(piece?.alias||m[4]));
        const zone=zones.find(z=>row[10]>=z.fromFloor&&row[10]<=z.toFloor);
        const finish=piece&&piece.material!=='inherit'?piece:face&&face.material!=='inherit'?face:zone;
        if(finish)row[1]='env_'+finish.material+'_'+finish.color.slice(1).toUpperCase();
      }
    }
    return {get,draw,paint,furnish,piece:uid=>byUid.get(uid)};
  }
  return Object.freeze({list,validate,validateParts,defaults,prepare,minSpan:Object.freeze(minSpan)});
});
