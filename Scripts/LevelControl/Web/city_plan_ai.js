/* 平面协作。模型只能提功能表或受限的逐件修改，几何与落图由本机校核。 */
(function(root,factory){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const api=factory(node?require('./city_plan.js'):root.CityPlan,node?require('./city_patterns.js'):root.CityPatterns,
    node?require('./city_gray.js'):root.CityGray);
  if(node)module.exports=api;else root.CityPlanAI=api;
})(typeof window==='undefined'?null:window,function(P,D,G){
  'use strict';
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const clone=v=>JSON.parse(JSON.stringify(v));
  const round=v=>Number(v.toFixed(2));
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const area=ctx=>round(sum(ctx.regions.map(r=>P.area(r.ringsCm[0])-sum(r.ringsCm.slice(1).map(P.area))))/10000);
  const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
  const align=(p,q)=>Math.abs(p[0]-q[0])<.1?0:Math.abs(p[1]-q[1])<.1?1:-1;
  function shift(l,w,cm){
    const axis=align(w.a,w.b);
    must(axis>=0,'斜墙请手绘调整。');
    const g=P.frame(w);
    function next(p){
      const [x,y]=g.local(p);
      if(Math.abs(y)>.5||x<-.5||x>g.length+.5)return p;
      const v=p.slice();v[axis]+=cm;return v;
    }
    // 拖动隔墙时保持相接端点与门的世界坐标，避免移动出新的断头墙。
    for(const t of l.walls){
      const a=next(t.a),b=next(t.b);
      if(t!==w&&(a!==t.a||b!==t.b)){
        must(align(t.a,t.b)===1-axis,'请先处理相接的斜墙或共线墙。');
        const f=P.frame({a,b}),d=Math.round(f.local(t.a)[0]);
        must(P.frame(t).local(b)[0]>P.frame(t).local(a)[0],'隔墙不可穿过相邻墙端。');
        t.doors.forEach(v=>v.offsetCm+=d);
      }else if(t!==w){
        const f=P.frame(t);
        for(const p of [w.a,w.b]){
          const [x,y]=f.local(p);
          if(Math.abs(y)<.5&&x>=0&&x<=f.length){
            const [u,v]=f.local(next(p));must(Math.abs(v)<.5&&u>=0&&u<=f.length,'移动将断开相邻隔墙。');
          }
        }
      }
      t.a=a;t.b=b;
    }
    for(const r of l.rooms)if(!r.zone)r.ring=r.ring.map(next);
  }
  function resize(r,op,cm){
    const points=r.ring;
    if(op==='moveX'||op==='moveY'){
      points.forEach(p=>p[op==='moveX'?0:1]+=cm);return;
    }
    const g=P.frame({a:points[0],b:points[1]}),h=g.local(points[2])[1];
    const dir={north:[0,1],south:[0,-1],east:[1,0],west:[-1,0]};
    const limits=[0,0,0,0];
    if(op==='inset')limits.fill(-cm);
    else{
      const [dx,dy]=dir[op];
      const e=points.map((_,i)=>{
        const a=points[i],b=points[(i+1)%4],len=P.distance(a,b);
        return ((b[1]-a[1])*dx-(b[0]-a[0])*dy)*Math.sign(h)/len;
      });
      limits[e.indexOf(Math.max(...e))]=cm;
    }
    const [a,b,c,d]=limits,sign=Math.sign(h);
    must(g.length+b+d>=50&&Math.abs(h)+a+c>=50,'灰空间调整后过窄。');
    r.ring=[[-d,-sign*a],[g.length+b,-sign*a],[g.length+b,h+sign*c],[-d,h+sign*c]].map(([x,y])=>g.at(x,y).map(Math.round));
  }
  function refine(ctx,base,payload,rules=D.defaults){
    must(Array.isArray(payload.edits)&&payload.edits.length<=16,'单次精修最多 16 项。');
    const l=clone(base.level),before=base.rows||[],changedUse=new Map(),notes=[];
    let geometry=false;
    for(const e of payload.edits){
      must(typeof e?.id==='string'&&typeof e.op==='string'&&Number.isInteger(e.cm??0)&&Math.abs(e.cm||0)<=30000,'精修目标或厘米数无效。');
      const {op,id,cm=0,text=''}=e;
      must(typeof text==='string'&&text.length<=80,'精修参数无效。');
      const r=l.rooms.find(a=>a.id===id),w=l.walls.find(a=>a.id===id.split('/')[0]);
      const d=w?.doors.find(a=>w.id+'/'+a.id===id);
      if(op==='zone'){
        must(r?.zone&&['stone','soft','wood','outline'].includes(text),'该目标不是灰空间或铺地不可用。');
        if(r.zone!==text)notes.push(r.name+' → '+({stone:'石材',wood:'木地板',soft:'软质地坪',outline:'仅虚线'})[text]);
        r.zone=text;
      }else if(op==='name'){
        must(r&&text.trim(),'未找到要改名的分区。');
        notes.push(r.name+' → '+text);r.name=text.trim();
      }else if(op==='swap'){
        const t=l.rooms.find(a=>a.id===text);
        must(r&&t&&!!r.zone===!!t.zone,'仅可在同类分区间交换功能。');
        notes.push(r.name+' ⇄ '+t.name);
        [r.name,t.name]=[t.name,r.name];if(r.zone)[r.zone,t.zone]=[t.zone,r.zone];
        const a=changedUse.get(id)||id,b=changedUse.get(text)||text;
        changedUse.set(id,b);changedUse.set(text,a);
      }else if(['east','west','north','south','moveX','moveY','inset'].includes(op)){
        must(r?.zone,'仅灰空间可独立移动边界。');
        resize(r,op,cm);geometry=true;
        notes.push(r.name+' · '+({east:'东边',west:'西边',north:'北边',south:'南边',moveX:'平移 X',moveY:'平移 Y',inset:'内收'})[op]+' '+cm+' cm');
      }else if(['door','width','hinge','swing'].includes(op)){
        must(d,'门洞编号无效，请使用墙编号/门编号。');
        if(op==='door')d.offsetCm+=cm;
        if(op==='width')d.widthCm=cm;
        if(op==='hinge')d.hinge=d.hinge==='left'?'right':'left';
        if(op==='swing')d.swing*=-1;
        geometry=true;
        notes.push(id+' '+({door:'移动 '+cm+' cm',width:'净宽 '+cm+' cm',hinge:'换铰链',swing:'换开向'})[op]);
      }else if(op==='finish'){
        must(w&&!w.glazed&&id===w.id&&Object.hasOwn(P.finishes,text),'请指定可用的实墙与材质。');
        w.finish=text;delete w.tint;notes.push(id+' → '+P.finishes[text].name);
      }else if(op==='shiftWall'){
        must(w&&id===w.id,'墙段不存在。');
        shift(l,w,cm);geometry=true;notes.push(id+' 平移 '+cm+' cm');
      }else throw Error('不支持该精修操作。');
    }
    P.checkLevel(l,ctx);
    must(!D.doorConflicts(l).length,'门扇遮挡了相邻通道。');
    const gray=l.rooms.some(r=>r.zone);
    const rows=l.rooms.map(r=>{
      const dims=r.ring.map((p,i)=>P.distance(p,r.ring[(i+1)%r.ring.length]));
      const old=before.find(t=>t.id===(changedUse.get(r.id)||r.id)),same=before.find(t=>t.id===r.id);
      const gross=P.area(r.ring)/10000,k=r.zone?0:rules.wallCm;
      const span=Math.min(...dims)-k,edge=r.ring.some((a,i)=>ctx.edges.some(e=>{
        const [x,y]=e.local(a),[u,v]=e.local(r.ring[(i+1)%r.ring.length]);
        return Math.max(Math.abs(y),Math.abs(v))<(r.zone?105:36)&&Math.min(e.length,Math.max(x,u))-Math.max(0,Math.min(x,u))>=90;
      }));
      const net=r.zone||dims.length!==4?gross:Math.max(0,dims[0]-k)*Math.max(0,dims[1]-k)/10000;
      if(geometry){
        must(span>=rules.minWidthCm-.01&&P.within(r.ring,ctx.regions)&&!ctx.solids.some(t=>P.overlaps(t,r.ring)),
          '「'+r.name+'」越界、侵入井道或小于最小净宽。');
        must(!l.rooms.some(t=>t!==r&&P.overlaps(t.ring,r.ring)),'调整后分区交叠。');
        if(r.zone)must(!l.walls.some(t=>P.overlaps(P.shape(t),r.ring)),'调整后灰空间穿过实体墙。');
      }
      const row={...old,id:r.id,name:r.name,area:gross,net,edge:geometry?edge:same?.edge??edge,aspect:Math.min(...dims)/Math.max(...dims)};
      must(!rules.requireFacade||!row.window||row.edge,'精修未满足指定临外墙条件。');
      must(!row.goal||!rules.areaTolerance||Math.abs(net/row.goal-1)*100<=rules.areaTolerance,'精修超过目标面积容差。');
      return row;
    });
    const total=area(ctx),passage=base.metrics?.passage||130,lit=rows.filter(t=>t.window),valid=rows.filter(t=>t.goal);
    const metrics={total,passage,cover:sum(rows.map(t=>t.area))/total,lit:lit.length,daylight:lit.filter(t=>t.edge).length,
      fit:valid.length?Math.round(100*Math.exp(-sum(valid.map(r=>Math.abs(Math.log(r.net/r.goal))))/valid.length)):'—',
      shape:rows.length?Math.round(100*sum(rows.map(t=>t.aspect))/rows.length):'—',
      doors:sum(l.walls.map(w=>w.doors.length)),requested:rows.filter(t=>!t.added).length,extra:rows.filter(t=>t.added).length};
    let lines=base.lines||[];
    if(geometry)lines=gray&&G.reroute?G.reroute(ctx,l,passage):[];
    return {...base,title:'逐件精修',level:l,rows,notes,lines,metrics,changed:changed(l,base.level)};
  }


  function instant(level,input){
    // 只在分区唯一、整句仅换一种铺地时先行预演。复杂要求留给协作端。
    const raw=input.replace(/\s+/g,'').replace(/[，,]不(?:要|改|动|变)[^，。]*[。.]?$/,'').replace(/[。.]$/,'');
    const m=raw.match(/^(?:请)?(?:只|仅)?(?:把|给|将)?(.+?)(?:的铺地|的地板|的地面|地面|铺地)?(?:改成|改为|换成|换为|换|用|铺上|铺)(木地板|木质地板|木地面|石材|石板|软地坪|软质地坪|虚线|仅虚线)$/);
    if(!m)return [];
    const targets=level.rooms.filter(r=>r.zone&&r.name.replace(/\s+/g,'')===m[1]);
    if(targets.length!==1)return [];
    const text=/木/.test(m[2])?'wood':/石/.test(m[2])?'stone':/软/.test(m[2])?'soft':'outline';
    if(text===targets[0].zone)return [];
    return [{op:'zone',id:targets[0].id,text,cm:0}];
  }
  function session({read,apply,quick,redraw,esc,request}){
    let expanded=false,text='',message='',error=false,job='',seq=0,running=false,connection=null,timer=0,linking=false;
    const $=id=>document.getElementById(id);
    const call=(action,body={})=>request('plan-ai',{action,...body});
    const live=()=>read()?.enabled&&!!$('ipAI');
    function context(){
      const {ctx,q,spec,selection}=read();
      return {level:q.level,spec,selection,areaM2:area(ctx),entry:ctx.entry,rings:ctx.regions.map(r=>r.ringsCm),keepouts:ctx.keepouts};
    }
    const signature=()=>JSON.stringify(context());
    function status(t,failed=false){
      message=t;error=failed;
      const box=$('ipAIStatus');
      if(box){box.textContent=message;box.hidden=!t;box.classList.toggle('is-bad',error);}
    }
    function panel(occupied){
      const linked=!!connection,disabled=running||linked||linking?' disabled':'';
      const tag=linked?'MCP · 已连接':running?'CODEX · 处理中':'CODEX  /  MCP';
      return '<details id="ipAI" '+(expanded?'open':'')+'><summary>AI 协作 <small>'+tag+'</small></summary><div class="ip-ai-body">'+
        (linked?'<p>当前层已共享给本机 MCP。用 layout_room 查看并发回候选，此页保留应用权。</p>':
        '<textarea id="ipPrompt" aria-label="给 AI 的调整要求" maxlength="800" rows="2" placeholder="'+
          (occupied?'体验区换木地板，库房门向右移 20 cm':'做两处开放展销区，入口留空，后侧设库房')+'" '+disabled+'>'+esc(text)+'</textarea>'+
        '<div class="ip-row">'+(running?'<button data-ai="cancel">停止并保留预览</button>':
          (occupied?'<button class="ip-primary" data-ai="refine" '+disabled+'>精修当前图 ↗</button>':'')+
          '<button data-ai="design" '+disabled+(occupied?'>重新排布':' class="ip-primary">出图并精修 ↗')+'</button>')+'</div>')+
        '<div id="ipAIStatus" role="status" '+(!message?'hidden':'')+(error?' class="is-bad"':'')+'>'+esc(message)+'</div>'+
        '<div class="ip-ai-foot"><span>'+(linked?'仅本层 · 仅预览':'本机 Codex · 发送当前层与要求<br>使用已登录账户的额度')+'</span>'+
        '<button data-ai="link" '+(running||linking?'disabled':'')+'>'+(linked?'断开连接':linking?'连接中…':'连接 MCP')+'</button></div></div></details>';
    }
    const cancelJob=id=>{if(id)call('cancel',{job:id}).catch(()=>{});};
    function cancel(clear=false){
      seq++;cancelJob(job);job='';running=false;
      if(clear){
        unlink();expanded=false;message='';error=false;text='';
      }
    }
    function stop(){
      cancel();status('已停止，保留当前平面。');redraw();
    }
    async function start(design){
      if(running||connection||!live())return;
      const input=text.trim()||(design?read().brief:'');
      if(!input){status('请写下本次调整要求。',true);return;}
      const run=++seq;
      running=true;expanded=true;error=false;
      let instantNote='';
      if(design){
        // 能从本地词表识别的要求先出线稿。模型的功能表回来后重新排布，让用户随时停在任意一步。
        let drawn=false;
        try{drawn=quick(input);}catch{}
        message=drawn?'已试排 · Codex 正在核对功能与面积…':'Codex 正在编排功能与面积…';
      }else{
        try{instantNote=quick(input,true)||'';}catch{}
        message=instantNote?instantNote+' · 已预演，Codex 核对中…':'正在按当前图纸逐件精修…';
      }
      redraw();
      let source=signature();
      const guard=()=>{
        if(seq!==run)throw Error('已取消。');
        if(!live()||signature()!==source)throw Error('图纸已变化，已忽略旧回复。');
      };
      async function step(stage){
        guard();
        const r=await call('start',{stage,context:context(),request:input,first:design});
        if(seq!==run){cancelJob(r.job);throw Error('已取消。');}
        job=r.job;
        for(;;){
          guard();
          const v=await call('poll',{job:r.job});guard();
          if(v.phase==='done'){job='';return v.answer;}
          if(v.phase!=='running'){job='';throw Error(v.message||'Codex 未完成本次调整。');}
          await new Promise(done=>setTimeout(done,300));
        }
      }
      try{
        if(design){
          const designData=await step('design');guard();
          const title=apply(designData);
          source=signature();status(title+' · 已排入平面，正在逐件精修…');
        }
        const changes=await step('refine');guard();
        const result=apply(changes);
        text='';status(instantNote&&result.startsWith('未改动')?instantNote+' · 已核对。':result);
      }catch(e){
        if(seq===run)status(e.message,true);
      }finally{
        if(seq===run){cancelJob(job);job='';running=false;if(live())redraw();}
      }
    }
    function unlink(){
      clearTimeout(timer);linking=false;
      if(connection)call('disconnect',{view:connection.view}).catch(()=>{});
      connection=null;
    }
    async function link(){
      if(connection){unlink();status('已断开 MCP。');redraw();return;}
      if(running||linking)return;
      const stamp=++seq;
      linking=true;expanded=true;redraw();
      try{
        const ctx=context(),c=await call('connect',{context:ctx});
        if(!live()||stamp!==seq){call('disconnect',c).catch(()=>{});return;}
        connection=c;linking=false;status('等待 MCP 提案，手动编辑也会同步。');redraw();
        let previous=JSON.stringify(ctx),receipt='';
        async function sync(){
          if(c!==connection)return;
          if(!live()){unlink();return;}
          try{
            const here=signature();
            const v=await call('sync',{view:c.view,version:c.version,...(receipt||here!==previous?{context:context(),receipt}:{})});
            if(c!==connection||!live())return;
            previous=here;c.version=v.version;receipt='';
            if(v.pending){
              if(signature()!==here)receipt='当前平面已改变，旧预览已丢弃。';
              else try{receipt='预览 · '+apply(v.pending);status(receipt);}
              catch(e){receipt='未采用 · '+e.message;status(receipt,true);}
            }
            if(c===connection)timer=setTimeout(sync,receipt?0:600);
          }catch(e){
            if(c===connection){unlink();status('MCP 连接已结束。'+e.message,true);if(live())redraw();}
          }
        }
        sync();
      }catch(e){if(stamp===seq){linking=false;status(e.message,true);redraw();}}
    }
    function bind(){
      const box=$('ipAI');
      if(!box)return;
      box.ontoggle=()=>{if(box.isConnected)expanded=box.open;};
      box.oninput=e=>{if(e.target.id==='ipPrompt')text=e.target.value;};
      box.onclick=e=>{
        const action=e.target.closest('[data-ai]')?.dataset.ai;
        if(!action)return;
        e.stopPropagation();expanded=true;
        if(action==='link')link();
        else if(action==='cancel')stop();
        else start(action==='design');
      };
      box.onkeydown=e=>{
        if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&e.target.id==='ipPrompt'){
          e.preventDefault();e.stopPropagation();start(!box.querySelector('[data-ai=refine]'));
        }
      };
    }
    return {panel,bind,cancel,running:()=>running,close:()=>cancel(true)};
  }
  return {session,refine,instant};
});
