/* 逐层室内编辑。候选虚线只在本地画，确认后的几何沿用整栋撤销与 UE 试装。 */
function CityPlanEditor(get,commit,camera,refresh,accessTab,previewSync){
  'use strict';
  const P=CityPlan,A=CityAccess,$=k=>document.getElementById(k);
  const D=CityPatterns,G=CityGray,Z=CityGrayDrawing,AI=CityPlanAI;
  const previewModels=new WeakMap(),pathsByLayer=new WeakMap();
  const has=l=>!!(l.walls.length||l.rooms.some(t=>t.zone));
  const countZones=l=>l.rooms.filter(t=>t.zone).length;
  const roomsLabel=l=>countZones(l)?countZones(l)+' 处灰空间 · '+(l.rooms.length-countZones(l))+' 间实体房':l.rooms.length+' 个房间';
  let layout='auto',zoneTool='stone',zoneRect=null;
  const useGray=input=>layout==='gray'||layout==='auto'&&G.wants(input);
  const finishChoices=key=>'<div class="ip-row ip-materials">'+Object.entries(Z.types).map(([k,t])=>btn('zone-'+k,'<i style="background:'+t.color+'"></i>'+t.name,key===k)).join('')+'</div>';
  const esc=v=>String(v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const btn=(key,name,on=false)=>'<button type="button" data-ip="'+key+'" aria-pressed="'+on+'">'+name+'</button>';
  const field=(key,title,n,step=.05)=>'<label>'+title+'<input data-ip-value="'+key+'" type="number" value="'+Number((n/100).toFixed(2))+'" step="'+step+'"></label>';
  const metres=n=>(n/100).toFixed(2);
  const pts=p=>p.map(v=>v[0]+','+(-v[1])).join(' ');
  const id=(l,k)=>l.walls.find(x=>x.id===k);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const samples=Object.fromEntries(Object.entries(D.presets).map(([k,v])=>[k,v.brief]));
  samples.showroom='展厅、2个展销区、体验区、库房、营业厅、收银区、休息室、仓库、试衣间，通道1.8米';
  let compare=null,selected=0,scope='floor',symbols=true,routes=true,chosen=null;
  const proposal=()=>compare?.[selected];
  function trace(layer){
    const q=proposal()||chosen;
    if(q&&JSON.stringify(layer)===JSON.stringify(q.level))return q;
    if(!countZones(layer))return null;
    // 保存后不依赖上一次候选或会话。重新读取房间时按当前几何重建示意动线。
    const {ctx,s}=data(),key=[ctx.base,ctx.top,s.params.widthCm,s.params.depthCm,JSON.stringify(ctx.keepouts)].join('/');
    const cached=pathsByLayer.get(layer);
    if(cached?.key===key)return cached.q;
    let lines=[];try{lines=G.reroute(ctx,layer,130);}catch{}
    const chart={level:layer,lines,mode:'floor'};pathsByLayer.set(layer,{key,q:chart});return chart;
  }
  let root,svg,map,anchor,drag,ghost,wall,door,room,tool,zoom,pan,brief,feedback,bad,split,thickness,customWidth;
  let brush,layerPaint,layerOpen;
  let custom=null,rules={...D.defaults},ruleOpen=false,invalid=false,scheduled=0;
  const hex=v=>/^#?[a-f0-9]{6}$/i.test(v.trim())?'#'+v.trim().replace(/^#/,'').toUpperCase():'';
  const finishOf=w=>w.finish||'plaster';
  const shadeOf=w=>w.tint||P.finishes[finishOf(w)].color;
  const number=i=>String(i+1).padStart(2,'0');
  // 默认墙不附加字段，旧图纸签名不变。新选的原色随材质走，自定义色单独记录。
  function paint(w,key,tint){
    if(w.glazed)return;
    w.finish=key;
    if(tint&&tint!==P.finishes[key].color)w.tint=tint;
    else delete w.tint;
  }
  const data=()=>{
    const {s,model,view}=get(),f=view.cut||1;
    return {s,f,view,model,layer:P.level(s.plan,f),ctx:P.context(s,f,model)};
  };
  const ai=AI.session({
    esc,request:(...a)=>api(...a),redraw:()=>{repaint();$('ceFields').scrollTop=0;},
    quick:(input,adjust)=>{
      if(adjust){
        const edits=AI.instant(proposal()?.level||data().layer,input);
        if(!edits.length)return false;
        return propose({edits});
      }
      const spec=CityProgram.parse(input);
      // 只呈现能辨认的初稿，不自动给当前手绘层套默认用途。
      if(!spec.rooms.length)return false;
      propose({...spec,layout:useGray(spec)?'gray':'rooms',direction:rules.direction},true);
      return true;
    },
    read:()=>{
      const {layer,ctx}=data();
      return {enabled:get().enabled,ctx,brief,spec:custom,selection:proposal()?null:door?wall+'/'+door:wall||room||null,
        q:proposal()||trace(layer)||{level:layer,lines:[],mode:'floor'}};
    },
    apply:propose
  });
  function validateResults(s,ctx,items){
    const valid=[];let issue;
    for(const q of items){
      try{P.checkLevel(q.level,ctx);previewModels.set(q,CityRecipe.solve({...s,plan:P.update(s.plan,q.level)}));valid.push(q);}catch(e){issue=e;}
    }
    if(!valid.length)throw issue||Error('无法生成可用平面。');
    return valid;
  }
  function propose(payload,quick=false){
    const {s,ctx,layer}=data();
    let result;
    if(!ctx.allowed||!get().enabled)throw Error('该楼层已关闭。');
    if(Array.isArray(payload.rooms)){
      const spec=CityProgram.parse({rooms:payload.rooms,corridorCm:payload.corridorCm,doorWidthCm:payload.doorWidthCm});
      const isGray=payload.layout==='gray'||payload.layout!=='rooms'&&G.wants(spec);
      const next=D.rulesFor({...rules,direction:payload.direction||'auto',units:0});
      const choices=(isGray?G:D).options(ctx,spec,{mode:scope,rules:next});
      const candidates=validateResults(s,ctx,choices);
      custom=spec;brief=outputSpec(spec);rules=next;layout=isGray?'gray':'rooms';ruleOpen=false;
      compare=candidates;selected=0;
      if(quick)compare[0].title='试排 · '+compare[0].title;
      result=roomsLabel(compare[0].level);
    }else{
      const base=proposal()||trace(layer)||{level:layer,mode:'floor',lines:[]};
      if(!has(base.level))throw Error('本层还没有平面，请先出图。');
      const q=AI.refine(ctx,base,payload,rules);
      if(!q.changed)return '未改动当前图。'+String(payload.note||'').slice(0,140);
      validateResults(s,ctx,[q]);
      result=q.notes.join('，');
      // 保留上一步便于直接对照，持久化仍须用户应用。
      compare=[q,...(compare?[proposal(),...compare.filter(x=>x!==proposal())]:[])].slice(0,3);
      selected=0;
    }
    if(scheduled)cancelAnimationFrame(scheduled);scheduled=0;
    clearSelection();ghost=drag=anchor=zoneRect=null;tool='pick';invalid=false;hint();
    if(!split&&get().view.mode!=='plan')camera('plan');
    repaint();$('ceFields').scrollTop=0;
    return result;
  }
  function clearSelection(){wall=door=room='';}
  function stop(){
    if(ai.running())ai.cancel();zoneRect=null;
    if(scheduled)cancelAnimationFrame(scheduled);scheduled=0;
    compare=null;selected=0;anchor=drag=ghost=null;tool='pick';clearSelection();feedback='';bad=false;
  }
  function reset(){
    ai.close();layout='auto';zoneTool='stone';stop();chosen=null;custom=null;ruleOpen=false;invalid=false;rules={...D.defaults};scope='floor';pan=[0,0];zoom=1;brief='';split=false;thickness=12;customWidth=100;
    brush={};layerPaint={};layerOpen=false;
    if(root){root.hidden=true;root.parentElement.classList.remove('ip-map','ip-split');}
  }
  reset();
  function hint(text='',error=false){
    feedback=text;bad=error;
    for(const el of [$('ipNote'),$('ipInfo')])if(el){
      el.hidden=!text;el.textContent=text;el.classList.toggle('is-bad',error);
    }
  }
  function palette(l,current,mode){
    const key=finishOf(current),base=P.finishes[key],shade=shadeOf(current);
    const names={selected:'墙面材质',new:'新墙默认材质',layer:'本层批量选材'};
    const count=l.walls.filter(w=>!w.glazed).length;
    const disabled=current.glazed;
    const options=Object.entries(P.finishes).map(([k,m])=>
      '<button type="button" data-ip-finish="'+k+'" aria-pressed="'+(k===key)+'" title="'+esc(m.name)+' · 基准周期 '+metres(m.periodCm)+' m">'+
      '<i style="background-color:'+m.color+'"></i>'+esc(m.name)+'</button>').join('');
    return '<fieldset id="ipPaint" data-mode="'+mode+'" '+(disabled?'disabled':'')+'>'+
      '<div class="ip-paint-head"><b>'+names[mode]+'</b><span>'+(disabled?'玻璃隔断':esc(base.name)+' · 基准周期 '+metres(base.periodCm)+' m')+'</span></div>'+
      (disabled?'<p>玻璃隔断不参与换材和染色。改为实墙后可编辑。</p>':'')+
      '<div class="ip-finish-list">'+options+'</div>'+
      '<div class="ip-shade"><input id="ipTint" type="color" aria-label="墙面颜色" title="调整墙面颜色" value="'+shade+'">'+
      '<input id="ipHex" type="text" aria-label="墙面六位色号" pattern="#?[0-9a-fA-F]{6}" spellcheck="false" value="'+shade+'" maxlength="7">'+
      btn('restore-color','还原原色')+'</div>'+
      (mode==='new'?'<p>仅作用于接下来手绘的实墙。</p>':!disabled&&count?btn('paint-floor','统一本层 '+count+' 段实墙'):'')+
      '</fieldset>';
  }
  function selectPaint(){
    const mode=$('ipPaint')?.dataset.mode;
    if(mode==='new')return brush;
    if(mode==='layer')return layerPaint;
    return id(data().layer,wall);
  }
  function previewTint(value){
    const tint=hex(value);
    if(!tint)return;
    const paint=$('ipPaint');
    if(!paint||paint.disabled)return;
    if($('ipTint').value.toUpperCase()!==tint)$('ipTint').value=tint;
    if($('ipHex').value.toUpperCase()!==tint)$('ipHex').value=tint;
    // 不更换取色器节点，不重算建筑，拖动期间只更新本地线条。
    if(paint.dataset.mode!=='layer')for(const bar of svg?.querySelectorAll('[data-ip-sample]')||[])
      bar.setAttribute('stroke',tint);
  }
  function setPaint(key,tint,all=false){
    const current=selectPaint();
    if(!current||current.glazed||!Object.hasOwn(P.finishes,key))return;
    const shade=tint||P.finishes[key].color;
    const msg=P.finishes[key].name+' '+shade;
    if(!all&&(current===brush||current===layerPaint)){
      paint(current,key,shade);
      if(current===brush&&ghost)paint(ghost,key,shade);
      hint();repaint();return;
    }
    const l=clone(data().layer),targets=l.walls.filter(w=>!w.glazed&&(all||w.id===wall));
    if(!targets.length)return;
    const changed=targets.some(w=>w.finish!==key||shadeOf(w)!==shade);
    if(!changed){hint('已应用'+msg+'。');previewTint(shade);return;}
    for(const w of targets)paint(w,key,shade);
    const text=all?'本层 '+targets.length+' 段实墙已统一为'+msg+'。':'墙段 '+wall+' · '+msg;
    if(all)layerOpen=false;
    if(!apply(l,text,true))repaint();
  }
  // 条件采用结构化房间表。调参时只更新预览，未通过校核的上一次候选不可应用。
  const outputSpec=t=>t.rooms.map(r=>r.count+'间'+r.name+r.areaM2+'㎡'+(r.window?'靠窗':'不靠窗')).join('、')+
      '，走廊'+t.corridorCm+'厘米，门宽'+t.doorWidthCm+'厘米';
  function rulePanel(){
    if(!custom)return '';
    const spec=custom,gray=useGray(spec),home=!gray&&D.kindFor(spec.rooms)==='home';
    const numberBox=(key,name,value,min,max,step)=>'<label>'+name+'<input type="number" data-ip-rule="'+key+
      '" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
    const check=(key,name)=>'<label class="ip-check"><input data-ip-rule="'+key+'" type="checkbox" '+(rules[key]?'checked':'')+'>'+name+'</label>';
    const weight=(key,name)=>'<label class="ip-weight">'+name+'<input type="range" min="0" max="100" step="5" value="'+rules[key]+
      '" data-ip-rule="'+key+'"><output>'+rules[key]+'</output></label>';
    return '<details id="ipRules" '+(ruleOpen?'open':'')+'><summary>排布参数与房间表 <small>RULES</small></summary>'+
      '<div class="ip-rule-pad"><div class="ip-param-grid">'+
      numberBox('corridorCm',gray?'通行净宽 m':'走道净宽 m',spec.corridorCm/100,.9,5,.01)+numberBox('doorWidthCm','门净宽 m',spec.doorWidthCm/100,.85,2.6,.01)+
      numberBox('minWidthCm','房间最小净宽 m',rules.minWidthCm/100,.9,6,.01)+numberBox('wallCm','隔墙厚度 cm',rules.wallCm,8,25,1)+
      numberBox('areaTolerance','面积容差 % · 0 不限',rules.areaTolerance,0,100,1)+
      (scope==='floor'?'<label>'+(gray?'后勤带轴向':'走廊轴向')+'<select data-ip-rule="direction">'+[['auto','自动比选'],['long','沿长边'],['cross','沿短边']].map(([k,v])=>'<option value="'+k+'" '+(rules.direction===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'')+
      (home&&scope==='floor'?numberBox('units','整层户数 · 0 自动',rules.units,0,8,1)+check('mirror','相邻户镜像'):'')+
      '</div><div class="ip-schedule"><b>功能</b><b>数量</b><b>目标 ㎡</b><b>临墙</b>'+
      spec.rooms.map((r,i)=>'<span>'+esc(r.name)+'</span>'+['count','areaM2','window'].map((key,j)=>
        '<input data-ip-r="'+i+'" data-ip-rule="'+key+'" aria-label="'+esc(r.name)+['数量','目标面积','临外墙'][j]+
        '" '+(j===2?'type="checkbox" '+(r.window?'checked':''):'type="number" min="1" max="'+(j?5000:24)+'" step="'+(j?'any':1)+'" value="'+r[key]+'"')+'>').join('')).join('')+'</div>'+
      check('requireFacade','勾选的房间必须临外墙')+
      '<div class="ip-weights">'+weight('areaWeight','面积匹配')+weight('lightWeight','临墙优先')+weight('shapeWeight','房间方正')+'</div>'+
      '<div class="ip-row">'+btn('default-rules','重置规则')+btn('save-rules','保存为范式')+'</div>'+
      '<p>调整后自动试排。临墙不代表已开窗。</p></div></details>';
  }
  const libraryKey='liveLayout.planPatterns.1';
  function catalog(){
    try{const a=JSON.parse(localStorage.getItem(libraryKey)||'[]');return Array.isArray(a)?a.slice(0,16).filter(t=>typeof t?.name==='string'):[];}catch{return [];}
  }
  function myPlans(){
    const list=catalog();
    return list.length?'<div class="ip-row ip-library"><select id="ipLibrary" aria-label="本机布局范式">'+list.map((item,i)=>
      '<option value="'+i+'">'+esc(item.name)+'</option>').join('')+'</select>'+btn('load-rules','载入')+btn('remove-rules','删除')+'</div>':'';
  }
  function updateRules(el){
    if(!custom||!el.dataset.ipRule)return;
    const k=el.dataset.ipRule;
    const v=el.type==='checkbox'?el.checked:el.tagName==='SELECT'?el.value:el.valueAsNumber;
    if(el.type==='range')el.nextElementSibling.value=v;
    if(el.dataset.ipR!==undefined){
      const target=custom.rooms[+el.dataset.ipR];target[k]=v;if(k==='areaM2')target.areaExplicit=true;
    }
    else if(k==='corridorCm'||k==='doorWidthCm')custom[k]=Math.round(v*100);
    else rules[k]=k==='minWidthCm'?Math.round(v*100):v;
    if(scheduled)cancelAnimationFrame(scheduled);
    invalid=true;
    if($('ipCompare'))$('ipCompare').querySelector('[data-ip="assign"]').disabled=true;
    scheduled=requestAnimationFrame(()=>{
      scheduled=0;
      if(!$('ipRules')||!custom)return;
      if(!$('ipRules').querySelector('input:invalid')){
        brief=outputSpec(custom);
        if($('ipBrief'))$('ipBrief').value=brief;
      }
      generate(true);
    });
  }
  function generate(tuning=false){
    const {s,ctx,layer:l}=data();
    try{
      if(!custom)custom=CityProgram.parse(brief);
      if($('ipRules')?.querySelector('input:invalid'))throw Error('有参数超出可用范围，请核对标记的数值。');
      const effective={...rules};
      if(scope==='brief')effective.direction='auto';
      if(scope==='brief'||D.kindFor(custom.rooms)!=='home')effective.units=0;
      const gray=useGray(custom);
      if(gray)effective.units=0;
      const valid=validateResults(s,ctx,(gray?G:D).options(ctx,custom,{mode:scope,rules:effective}));
      invalid=false;hint();
      if(tuning&&compare){
        compare=valid;selected=0;room='';
        $('ipCompare').outerHTML=analysisPanel(ctx,l);
        previewSync();draw();return;
      }
      stop();zoom=1;pan=[0,0];compare=valid;selected=0;
      camera(split?'orbit':'plan');repaint();svg.focus({preventScroll:true});
      $('ceFields').scrollTop=0;
    }catch(e){
      invalid=true;
      if(!compare&&custom&&!$('ipRules')){ruleOpen=true;repaint();}
      hint((compare?'保留上次预览，尚未更新。':'')+e.message,true);
      if(!tuning)$('ceFields').scrollTop=0;
    }
  }
  function diagram(q,ctx){
    const skin=ctx.regions.flatMap(r=>r.ringsCm),points=skin.flat();
    const [x,y]=[0,1].map(i=>Math.min(...points.map(t=>t[i])));
    const [w,h]=[0,1].map((i)=>Math.max(...points.map(t=>t[i]))-[x,y][i]);
    return '<svg viewBox="'+[x-35,-y-h-35,w+70,h+70].join(' ')+'" aria-hidden="true">'+
      '<path d="'+skin.map(r=>'M'+pts(r)+'Z').join('')+'" fill-rule="evenodd" fill="white" stroke="#344247" stroke-width="45"/>'+
      q.level.rooms.map(r=>'<polygon points="'+pts(r.ring)+'" fill="'+(r.zone?Z.types[r.zone].color:D.color(r.name))+'" stroke="'+(r.zone?'#83a09e':'#344247')+'" stroke-width="'+(r.zone?'9':'30')+'"/>').join('')+
      ctx.cores.map(c=>'<polygon points="'+pts(c.expanded)+'" fill="#505c60"/>').join('')+'</svg>';
  }
  function analysisPanel(ctx,l){
    const q=proposal(),m=q.metrics,gray=countZones(q.level);
    const note=q.notes.map(t=>'<p>'+esc(t)+'</p>').join('');
    return '<div id="ipCompare"><div class="ip-trial"><b>方案比选</b><small>PREVIEW　/　'+compare.length+'</small></div>'+
      '<div class="ip-options">'+compare.map((v,i)=>'<button type="button" data-ip="opt'+i+'" aria-pressed="'+(i===selected)+'">'+
      diagram(v,ctx)+'<b>'+String.fromCharCode(65+i)+'　'+Math.round(v.metrics.cover*100)+'%</b><span>'+esc(v.title)+'</span></button>').join('')+'</div>'+
      '<div class="ip-headline"><b>'+esc(q.title)+'</b><span>'+roomsLabel(q.level)+'　'+m.doors+' 扇门</span></div>'+
      '<div class="ip-metrics"><span title="各功能分区面积除以楼面面积">分区占比<b>'+Math.round(m.cover*100)+'%</b></span>'+
      '<span title="提出靠窗要求且有一段临外墙的房间数。实际窗洞看门窗页">临外墙<b>'+m.daylight+' / '+m.lit+'</b></span>'+
      '<span>'+(gray?'通行净宽':'走道净宽')+'<b>'+metres(m.passage)+' m</b></span></div>'+
      '<div class="ip-fits"><span>面积匹配 '+m.fit+'%</span><span>方正度 '+m.shape+'%</span><span>楼面 '+Math.round(m.total)+' ㎡</span></div>'+
      (gray?'<p class="ip-gray-note">虚线内可自由通行。应用后点选分区可换铺地。</p>':'<p>已排入 '+m.requested+' 间，补充 '+m.extra+' 间。</p>')+
      (has(l)?'<p>应用将替换本层平面，可撤销。</p>':'')+
      (q.mode==='brief'&&scope==='floor'?'<p class="ip-warn">整层不匹配，当前仅为局部排布。</p>':'')+
      '<div class="ip-row"><button data-ip="assign" class="ip-primary" '+(invalid?'disabled':'')+'>应用方案 '+String.fromCharCode(65+selected)+' ↗</button>'+btn('exit','返回编辑')+'</div>'+
      '<div class="ip-row">'+btn('symbols','家具示意',symbols)+(q.lines.length?btn('routes','公共动线',routes):'')+'</div>'+
      (note?'<details class="ip-deviations"><summary>匹配说明</summary>'+note+'</details>':'')+
      '<div class="ip-headline"><b>功能清单</b><span>估算净面积 / 目标 ㎡</span></div>'+
      q.rows.map((r,i)=>'<div class="ip-result" data-ip-mark="'+r.id+'"><i style="background:'+(Z.types[q.level.rooms[i]?.zone]?.color||D.color(r.name))+'">'+number(i)+'</i><b>'+(r.added?'＋ ':'')+esc(r.name)+(q.level.rooms[i]?.zone?' <small>'+Z.types[q.level.rooms[i].zone].name+'</small>':'')+'</b>'+
        '<span class="'+(r.goal&&Math.abs(r.net/r.goal-1)>.25?'ip-warn':'')+'">'+r.net.toFixed(1)+' / '+(r.goal||'—')+'</span></div>').join('')+'</div>';
  }
  function panel(){
    const {s,f,ctx,layer:l}=data();
    if(s.params.priority!=='P1'||s.params.interior==='facade')
      return '<div id="ipPanel"><header>室内设计</header><p>可进首层支持画墙、放门、按功能分配房间。现有楼层和外形将保留。</p>'+btn('enable','启用 P1 可进首层')+'<div id="ipNote" role="status"></div></div>';
    const w=id(l,wall),d=w?.doors.find(x=>x.id===door),r=l.rooms.find(x=>x.id===room);
    const levels=s.access?.openFloors||[1],options=levels.map(n=>'<option value="'+n+'" '+(n===f?'selected':'')+'>'+n+'F　'+(has(P.level(s.plan,n))?'已规划':'未分隔')+'</option>').join('');
    let html='<header>楼层平面<small>01 / INTERIOR</small></header>'+
      '<div class="ip-row"><select id="ipFloor" aria-label="编辑楼层">'+(!levels.includes(f)?'<option selected disabled>'+f+'F　未开放</option>':'')+options+'</select>'+
      (s.mass?btn('access','通行设置'):'')+'</div>'+
      '<div class="ip-row">'+btn('map','平面',!split&&get().view.mode==='plan')+btn('split','双视图',split)+btn('orbit','剖切',!split&&get().view.mode==='orbit')+'</div>';
    if(!s.mass&&s.params.floors>1)html+='<p>本楼可编辑首层。上层需在「体块设计」导入分层体块，设置楼梯或电梯。</p>';
    if(!ctx.allowed)return '<div id="ipPanel">'+html+'<p>请先在通行页接通本层，或切换至已开放的楼层。</p><div id="ipNote"></div></div>';
    if(proposal()){
      return '<div id="ipPanel">'+html+ai.panel(true)+rulePanel()+analysisPanel(ctx,l)+'<div id="ipNote" role="status"></div></div>';
    }
    html+=ai.panel(has(l))+'<div class="ip-stats"><b>'+l.walls.length+'</b> 段墙　<b>'+l.walls.reduce((n,w)=>n+w.doors.length,0)+'</b> 扇门　<b>'+roomsLabel(l)+'</b></div>'+
      '<header>手绘工具<small>02 / DRAW</small></header>'+
      '<div class="ip-row">'+btn('pick','选择 V',tool==='pick')+btn('wall','画墙 W',tool==='wall')+btn('door','开门 D',tool==='door')+btn('zone','灰空间',tool==='zone')+'</div>'+
      '<p>点两次或拖动成墙。Shift 正交，右键结束连画。贴边自动共用外墙，拖门可改位置。</p>'+
      '<div id="ipNote" role="status"></div>';
    if(d){
      html+='<div class="ip-card"><b>门洞　'+d.id+'</b><div class="ip-row">'+field('offsetCm','距起点 m',d.offsetCm)+field('widthCm','净宽 m',d.widthCm)+field('heightCm','净高 m',d.heightCm)+'</div>'+
        '<div class="ip-row">'+btn('hinge',d.hinge==='left'?'左铰链 ⇄':'右铰链 ⇄')+btn('swing','反向开启')+btn('delete','删除门')+'</div>'+btn('door-wall','编辑所在墙面')+'</div>';
    }else if(w){
      html+='<div class="ip-card"><b>墙段　'+w.id+'</b>　'+metres(P.distance(w.a,w.b))+' m<div class="ip-row">'+
        field('thicknessCm','厚度 m',w.thicknessCm,.01)+btn('glass',w.glazed?'改实墙':'玻璃隔断',w.glazed)+btn('delete','删除墙')+'</div>'+
        '<details><summary>精确端点</summary><div class="ip-row">'+field('ax','起点 X',w.a[0])+field('ay','起点 Y',w.a[1])+'</div><div class="ip-row">'+field('bx','终点 X',w.b[0])+field('by','终点 Y',w.b[1])+'</div></details></div>'+
        palette(l,w,'selected');
    }else if(r){
      html+='<div class="ip-card"><label>房间名称<input id="ipName" maxlength="28" value="'+esc(r.name)+'"></label><p>分区面积 '+(P.area(r.ring)/10000).toFixed(1)+' m²</p></div>';
      if(r.zone)html+='<div class="ip-card"><b>灰空间 · 铺地</b>'+finishChoices(r.zone)+'<p>拖动分区可移位，Shift 锁定方向。虚线仅在图纸显示。</p><div class="ip-row">'+btn('shrink','内收 10 cm')+btn('grow','外扩 10 cm')+btn('del-zone','移除分区')+'</div></div>';
    }else if(tool==='zone'){
      html+='<div class="ip-card"><b>灰空间 · 新建</b>'+finishChoices(zoneTool)+'<p>拖出矩形划定范围。不建墙，不设门。</p></div>';
    }else if(tool!=='pick'){
      html+='<div class="ip-row">'+field('thickness','新墙厚度 m',thickness,.01)+field('doorWidth','新门净宽 m',customWidth)+'</div>';
      if(tool==='wall')html+=palette(l,brush,'new');
    }else if(l.walls.some(w=>!w.glazed)){
      const types=new Set(l.walls.filter(w=>!w.glazed).map(w=>finishOf(w)+'/'+shadeOf(w)));
      html+='<details id="ipLayerPaint" '+(layerOpen?'open':'')+'><summary>统一墙面材质与颜色<span>当前 '+types.size+' 种</span></summary>'+palette(l,layerPaint,'layer')+'</details>';
    }
    if(!brief)brief=samples[({office:'work',mixed:'shop',shop:'shop',home:'home'})[s.params.use]||'hall'];
    html+='<header>布局范式<small>03 / LAYOUT</small></header>'+
      '<div class="ip-row">'+btn('floor','整层布置',scope==='floor')+btn('brief','只排清单',scope==='brief')+'</div>'+
      '<div class="ip-row ip-presets">'+btn('home','住宅')+btn('work','办公')+btn('shop','零售')+btn('showroom','展销')+btn('hall','门厅')+'</div>'+
      '<div class="ip-row ip-layout">'+btn('layout-auto','自动识别',layout==='auto')+btn('layout-gray','灰空间',layout==='gray')+btn('layout-rooms','实体分隔',layout==='rooms')+'</div>'+
      myPlans()+'<textarea id="ipBrief" rows="3" maxlength="400" aria-label="室内功能要求" placeholder="输入房间数量、面积与走道净宽">'+esc(brief)+'</textarea>'+
      '<div class="ip-row"><button class="ip-primary" data-ip="generate">生成候选方案 ↗</button>'+btn('params','调参数')+'</div>'+rulePanel()+
      '<p>'+(layout==='gray'||layout==='auto'&&G.wants(brief)?'展销、体验用灰空间，库房等封闭。':scope==='floor'?'按用途补充共享和后勤空间。':'只安排列出的房间，余下空间留空。')+'预览不改动现有平面。</p>';
    if(l.rooms.length)html+='<div class="ip-row">'+btn('symbols','家具示意',symbols)+(trace(l)?.lines?.length?btn('routes','公共动线',routes):'')+'</div>';
    if(l.rooms.length)html+='<div class="ip-rooms">'+l.rooms.map((x,i)=>'<button data-ip-room="'+x.id+'" aria-pressed="'+(x.id===room)+'"><i style="background:'+D.color(x.name)+'">'+number(i)+'</i><b>'+esc(x.name)+'</b><span>'+(P.area(x.ring)/10000).toFixed(1)+' m²</span></button>').join('')+'</div>';
    const others=(s.plan?.levels||[]).filter(x=>x.floor!==f);
    if(others.length)html+='<div class="ip-row"><select id="ipCopy" aria-label="复制来源层">'+others.map(x=>'<option value="'+x.floor+'">'+x.floor+'F</option>').join('')+'</select>'+btn('copy','复制到本层')+'</div>';
    if(l.rooms.length&&!countZones(l)&&G.wants({rooms:l.rooms}))html+='<div class="ip-row">'+btn('rezone','按现有清单重排为灰空间 ↗')+'</div>';
    if(has(l))html+=btn('clear','清空本层分隔');
    return '<div id="ipPanel">'+html+'</div>';
  }
  function repaint(){refresh();previewSync();draw();}
  function revealPaint(){
    const section=$('ipPaint'),box=$('ceFields');
    if(!section||!box||$('ipLayerPaint')&&!$('ipLayerPaint').open)return;
    const b=box.getBoundingClientRect(),q=section.getBoundingClientRect();
    if(q.top<b.top)box.scrollTop+=q.top-b.top-8;
    else if(q.bottom>b.bottom)box.scrollTop+=Math.min(q.top-b.top-8,q.bottom-b.bottom+14);
  }
  function focus(f,mode='plan'){
    ai.close();stop();layerOpen=false;const {view}=get();view.cut=f;$('ceFloor').value=String(f);split=false;
    camera(mode);repaint();
  }
  function show(mode){
    const {view}=get();
    split=mode==='split';
    if(!view.cut){view.cut=1;$('ceFloor').value='1';}
    camera(mode==='map'?'plan':'orbit');repaint();
  }
  function apply(l,msg='',appearance=false){
    const {s,ctx}=data();
    try{
      const fix=appearance?{level:l}:P.joinExterior(l,ctx);
      l=fix.level;
      P.checkLevel(l,ctx);
      if(fix.merged||fix.joined)msg+=(msg?' ':'')+(fix.merged?'共用 '+fix.merged+' 段外墙。':'')+(fix.joined?'已接合 '+fix.joined+' 个墙端。':'');
      if(wall&&!id(l,wall))clearSelection();
      const plan=P.update(s.plan,l);
      const candidate={...s,plan};
      CityRecipe.solve(candidate);
      ghost=drag=null;hint(msg);
      commit(plan);return true;
    }catch(e){hint(e.message,true);draw();return false;}
  }
  function edit(fn,geometry=false){
    const l=clone(data().layer),w=id(l,wall),d=w?.doors.find(x=>x.id===door);
    fn(l,w,d);
    if(geometry)l.rooms=l.rooms.filter(r=>r.zone);
    return apply(l);
  }
  function action(k){
    const {s,view,f,layer:l,ctx}=data();
    if(k.startsWith('layout-')){
      layout=k.slice(7);invalid=false;repaint();return;
    }
    if(k==='rezone'){
      try{
        const rooms=l.rooms.map(r=>({name:r.name.replace(/\s+\d+$/,''),count:1,areaM2:Math.max(1,Math.min(5000,Math.round(P.area(r.ring)/10000)))}));
        propose({rooms,layout:'gray',corridorCm:180,doorWidthCm:100});
      }catch(e){hint(e.message,true);}
      return;
    }
    if(k.startsWith('zone-')){
      const key=k.slice(5);if(!Object.hasOwn(Z.types,key))return;
      if(tool==='zone'){zoneTool=key;repaint();return;}
      const target=l.rooms.find(x=>x.id===room&&x.zone);
      if(target&&target.zone!==key)edit(l=>l.rooms.find(x=>x.id===room).zone=key);
      return;
    }
    if(k==='del-zone'){
      const target=room;clearSelection();edit(l=>l.rooms=l.rooms.filter(r=>!r.zone||r.id!==target));return;
    }
    if(k==='shrink'||k==='grow'){
      try{
        const q=AI.refine(ctx,trace(l)||{level:l},{edits:[{id:room,op:'inset',cm:k==='shrink'?10:-10}]},{...D.defaults,minWidthCm:50});
        if(apply(q.level,'已调整灰空间边界。',true)){chosen=q;repaint();}
      }catch(e){hint(e.message,true);}
      return;
    }
    if(k==='params'){
      ruleOpen=true;generate();return;
    }
    if(k==='default-rules'){
      rules={...D.defaults};ruleOpen=true;
      if(!custom)custom=CityProgram.parse(brief);
      Object.assign(custom,{corridorCm:130,doorWidthCm:100});
      brief=outputSpec(custom);repaint();generate();return;
    }
    if(k==='save-rules'||k==='load-rules'||k==='remove-rules'){
      try{
        const list=catalog(),i=+$('ipLibrary')?.value;
        if(k==='save-rules'){
          if(invalid)throw Error('请先调整条件得到有效预览。');
          const name=prompt('为当前房间表和参数命名，保存在这个浏览器中。',D.presets[D.kindFor(custom.rooms)].name+' · '+(list.length+1))?.trim().slice(0,32);
          if(!name)return;
          if(list.some(t=>t.name===name))throw Error('该名称已使用。请换一个名称。');
          if(list.length>=16)throw Error('当前已保存 16 套，请先删除不用的范式。');
          list.unshift({name,scope,custom,rules,layout});
        }else if(k==='load-rules'){
          const t=list[i];
          const spec=CityProgram.parse(t.custom),validated=D.rulesFor(t.rules);
          layout=['auto','gray','rooms'].includes(t.layout)?t.layout:'auto';custom=spec;rules=validated;brief=outputSpec(spec);scope=t.scope==='brief'?'brief':'floor';
          ruleOpen=false;repaint();generate();return;
        }else{
          if(!list[i]||!confirm('删除本机范式「'+list[i].name+'」？已应用的平面不受影响。'))return;
          list.splice(i,1);
        }
        localStorage.setItem(libraryKey,JSON.stringify(list));
        repaint();hint(k==='save-rules'?'范式已保存。返回编辑后可在布局范式中载入。':'已删除本机范式。');
      }catch(e){hint(e.message,true);}
      return;
    }
    if(k==='symbols'||k==='routes'){
      if(k==='symbols')symbols=!symbols;else routes=!routes;
      repaint();return;
    }
    if(k==='exit'){ruleOpen=false;stop();repaint();return;}
    if(k==='floor'||k==='brief'){scope=k;repaint();return;}
    if(/^opt[0-9]$/.test(k)&&compare){
      selected=Number(k.at(-1));room='';repaint();svg.focus({preventScroll:true});return;
    }
    if(k==='assign'&&proposal()&&!invalid){
      ruleOpen=false;
      const q=proposal(),letter=String.fromCharCode(65+selected);
      const previous=compare,was=selected;
      stop();
      if(apply(clone(q.level),'方案 '+letter+' 已应用 · '+roomsLabel(q.level)+'。',true)){
        chosen=q;repaint();$('ceFields').scrollTop=0;
      }else{compare=previous;selected=was;repaint();}
      return;
    }
    if(k==='enable'){commit(null,true);return;}
    if(k==='access'){stop();split=false;accessTab();return;}
    if(['map','split','orbit'].includes(k)){if(!proposal()&&!ai.running())stop();show(k);return;}
    if(['pick','wall','door','zone'].includes(k)){
      stop();tool=k;
      if(view.mode!=='plan'&&!split)show('map');
      repaint();if(tool==='wall')revealPaint();return;
    }
    if(k==='clear'){
      if(!confirm('清空本层的隔墙、门和房间标记？可撤销。'))return;
      stop();apply({floor:f,walls:[],rooms:[]});return;
    }
    if(k==='delete'){
      if(!wall)return;
      const old=wall,opening=door;clearSelection();
      edit((layer,w)=>{if(opening)id(layer,old).doors=id(layer,old).doors.filter(x=>x.id!==opening);
        else layer.walls=layer.walls.filter(x=>x.id!==old);},!opening);return;
    }
    if(k==='hinge')return edit((l,w,d)=>d.hinge=d.hinge==='left'?'right':'left');
    if(k==='swing')return edit((l,w,d)=>d.swing*=-1);
    if(k==='door-wall'){door='';repaint();revealPaint();return;}
    if(k==='restore-color'||k==='paint-floor'){
      const current=selectPaint();
      if(current)setPaint(finishOf(current),k==='restore-color'?null:shadeOf(current),k==='paint-floor');
      return;
    }
    if(k==='glass')return edit((l,w)=>{
      if(w.glazed)delete w.glazed;
      else{w.glazed=true;delete w.finish;delete w.tint;}
    });
    if(k==='copy'){
      const src=clone(P.level(s.plan,+$('ipCopy').value));src.floor=f;
      if(has(l)&&!confirm('覆盖本层现有分隔？可撤销。'))return;
      stop();apply(src,'已复制并核对本层边界。');return;
    }
    if(Object.hasOwn(samples,k)){
      layout='auto';brief=samples[k];custom=null;invalid=false;ruleOpen=false;rules={...D.defaults};repaint();$('ipBrief').focus();return;
    }
    if(k==='generate'){ruleOpen=false;generate();}
  }
  function bind(){
    const panel=$('ipPanel');if(!panel)return;
    ai.bind();hint(feedback,bad);
    const details=$('ipRules');
    if(details)details.ontoggle=()=>{if(details.isConnected)ruleOpen=details.open;};
    const group=$('ipLayerPaint');
    if(group)group.ontoggle=()=>{
      if(!group.isConnected)return;
      layerOpen=group.open;
      if(layerOpen)revealPaint();
    };
    panel.onpointerover=e=>{
      if(!compare)return;
      const next=e.target.closest('[data-ip-mark]')?.dataset.ipMark||'';
      if(next!==room){room=next;draw();}
    };
    panel.onclick=e=>{
      const el=e.target.closest('button');if(!el)return;
      if(el.dataset.ipRoom){stop();room=el.dataset.ipRoom;repaint();}
      else if(el.dataset.ipFinish){
        const c=selectPaint();
        if(c&&finishOf(c)!==el.dataset.ipFinish)setPaint(el.dataset.ipFinish);
      }
      else if(el.dataset.ip)action(el.dataset.ip);
    };
    panel.oninput=e=>{
      if(e.target.dataset.ipRule)updateRules(e.target);
      else if(e.target.id==='ipBrief'){brief=e.target.value;custom=null;invalid=false;ruleOpen=false;$('ipRules')?.remove();}
      else if(e.target.id==='ipTint'||e.target.id==='ipHex')previewTint(e.target.value);
    };
    panel.onkeydown=e=>{
      if(e.target.id!=='ipHex')return;
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();
        const shade=shadeOf(selectPaint());
        e.target.value=shade;previewTint(shade);e.target.blur();
      }else if(e.key==='Enter'){
        e.preventDefault();e.target.blur();
      }
    };
    panel.onchange=e=>{
      const el=e.target,k=el.dataset.ipValue;
      if(el.id==='ipFloor')return focus(+el.value);
      if(el.id==='ipTint'||el.id==='ipHex'){
        const value=hex(el.value),current=selectPaint();
        if(!value){
          el.value=shadeOf(current);previewTint(el.value);
          hint('请填写六位十六进制色号，例如 #B17A4C。',true);return;
        }
        $('ipHex').value=value;
        if(value!==shadeOf(current))setPaint(finishOf(current),value);
        else previewTint(value);
        return;
      }
      if(el.id==='ipName'){
        if(!edit(l=>l.rooms.find(x=>x.id===room).name=el.value.trim()))repaint();
        return;
      }
      if(!k)return;
      const v=Math.round(el.valueAsNumber*100);
      if(!Number.isFinite(v)){hint('请输入有效的尺寸。',true);repaint();return;}
      if(k==='thickness'||k==='doorWidth'){
        if(k==='thickness')thickness=Math.max(8,Math.min(40,v));else customWidth=Math.max(85,Math.min(260,v));
        repaint();return;
      }
      const endpoint=/^[ab][xy]$/.test(k);
      if(!edit((l,w,d)=>{if(endpoint)w[k[0]][k[1]==='x'?0:1]=v;else (d||w)[k]=v;},endpoint))repaint();
    };
  }
  function snap(pt,e,except){
    const unit=e.altKey?1:5;
    const p=pt.map(x=>Math.round(x/unit)*unit);
    const {layer:l}=data();
    if(!e.altKey){
      let best=13/map.scale,near;
      for(const w of l.walls){
        if(w.id===except)continue;
        const g=P.frame(w),x=g.local(pt)[0];
        for(const q of [w.a,w.b,g.at(Math.max(0,Math.min(x,g.length)),0)]){
          const r=P.distance(q,pt);if(r<best){near=q;best=r;}
        }
      }
      if(near)return near.map(Math.round);
    }
    return p;
  }
  const ortho=(a,b,lock)=>!lock?b:Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?[b[0],a[1]]:[a[0],b[1]];
  function mouse(e){
    const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    const a=p.matrixTransform(svg.getScreenCTM().inverse());return [a.x,-a.y];
  }
  function hit(pt,max=16){
    const {layer}=data();let best=null,r=max/map.scale;
    for(const w of layer.walls){
      const g=P.frame(w),[x,y]=g.local(pt);
      const dist=Math.max(0,Math.hypot(Math.max(0,-x,x-g.length),y)-w.thicknessCm/2);
      if(dist>=r)continue;
      r=dist;best={w,x,y,g,d:w.doors.find(d=>Math.abs(x-d.offsetCm)<=d.widthCm/2+2)};
    }
    return best;
  }
  function check(item,selectedDoor){
    const {layer:l,ctx}=data();
    const next={...l,walls:id(l,item.id)?l.walls.map(w=>w.id===item.id?item:w):[...l.walls,item]};
    try{
      const q=P.joinExterior(next,ctx),actual=id(q.level,item.id);
      P.checkLevel(q.level,ctx);
      hint(!actual?'与外墙合并，保留原有窗洞。':selectedDoor?'距起点 '+metres(selectedDoor.offsetCm)+' m　净宽 '+metres(selectedDoor.widthCm)+' m':
          (q.joined?'接入外墙　':'')+'长度 '+metres(P.distance(actual.a,actual.b))+' m　方向 '+Math.round(P.frame(actual).yaw)+'°');
    }catch(e){hint(e.message,true);}
    ghost=item;draw();
  }
  function move(e){
    if(!map||root.hidden)return;
    const pt=mouse(e),{layer:l}=data();
    if(drag?.offset){
      const shift=pt.map((x,i)=>Math.round((x-drag.offset[i])/5)*5);
      if(e.shiftKey)shift[Math.abs(shift[0])>=Math.abs(shift[1])?1:0]=0;
      if(!drag.delta&&Math.hypot(...shift)*map.scale<3)return;
      drag.delta=shift;
      zoneRect=drag.ring.map(([x,y])=>[x+shift[0],y+shift[1]]);
      hint('移动灰空间　X '+metres(shift[0])+' m　Y '+metres(shift[1])+' m');draw();return;
    }
    if(drag?.zone){
      const [x,y]=drag.zone,[X,Y]=pt.map(v=>Math.round(v/5)*5);
      zoneRect=[[x,y],[X,y],[X,Y],[x,Y]];
      hint('灰空间　'+metres(Math.abs(X-x))+' × '+metres(Math.abs(Y-y))+' m　'+Z.types[zoneTool].name);draw();return;
    }
    if(drag?.pan){
      pan=[drag.pan[0]+(drag.x-e.clientX)/map.scale,drag.pan[1]+(e.clientY-drag.y)/map.scale];draw();return;
    }
    if(tool==='wall'&&anchor){
      const b=ortho(anchor,snap(pt,e),e.shiftKey);
      check({id:P.newId('w',l.walls),a:anchor,b,thicknessCm:thickness,doors:[],...brush});return;
    }
    if(tool==='door'){
      const h=hit(pt);
      if(!h){ghost=null;hint('将指针移到已有实墙上。');draw();return;}
      const w=clone(h.w),x=Math.round(h.x/(e.altKey?1:5))*(e.altKey?1:5);
      const d={id:P.newId('d',w.doors),offsetCm:x,widthCm:customWidth,heightCm:210,hinge:'left',swing:h.y<0?-1:1};
      w.doors.push(d);check(w,d);return;
    }
    if(!drag?.w||Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<2)return;
    const w=clone(drag.w);
    if(door){
      const d=w.doors.find(d=>d.id===door);
      const step=e.altKey?1:5;
      d.offsetCm=Math.round(P.frame(w).local(pt)[0]/step)*step;check(w,d);
    }else{
      if(drag.end){
        const other=w[drag.end==='a'?'b':'a'];w[drag.end]=ortho(other,snap(pt,e,w.id),e.shiftKey);
      }else{
        const shift=ortho([0,0],pt.map((v,i)=>Math.round((v-drag.pt[i])/5)*5),e.shiftKey);
        for(const k of ['a','b'])w[k]=w[k].map((v,i)=>v+shift[i]);
      }
      check(w);
    }
  }
  function finishWall(e){
    move(e);const w=ghost;
    if(!w||bad)return;
    const l=data().layer;
    if(apply({...l,walls:[...l.walls,w]})){anchor=id(data().layer,w.id)?.b||w.b;if(!feedback)hint('继续点选端点，右键结束。');draw();}
  }
  function down(e){
    if(!map||e.button>2)return;
    e.preventDefault();svg.focus({preventScroll:true});
    if(e.button===2){stop();repaint();return;}
    const pt=mouse(e),item=e.target.closest('[data-ip-shape]'),tag=e.target.closest('[data-ip-label]');
    const {layer:l,ctx}=data();
    if(e.button===0&&ctx.allowed&&!compare){
      if(tool==='zone'){
        clearSelection();drag={zone:pt.map(v=>Math.round(v/5)*5)};
      }else if(tool==='wall'){
        if(anchor){finishWall(e);return;}
        anchor=snap(pt,e);drag={start:true,x:e.clientX,y:e.clientY};hint('再点一个端点，Shift 正交。');
      }else if(tool==='door'){
        move(e);
        if(!ghost||bad)return;
        const w=ghost;wall=w.id;door=w.doors.at(-1).id;tool='pick';
        if(!edit(l=>l.walls=l.walls.map(x=>x.id===w.id?w:x)))clearSelection();
        return;
      }else if(tag){
        clearSelection();room=tag.dataset.ipLabel;
        const r=l.rooms.find(t=>t.id===room);
        if(r?.zone){drag={offset:pt,ring:r.ring};zoneTool=r.zone;svg.setPointerCapture(e.pointerId);}
        hint();repaint();return;
      }
      else{
        const nearest=hit(pt,9),w=item?id(l,item.dataset.ipShape):nearest?.w;
        clearSelection();ghost=null;hint();
        if(w){
          wall=w.id;door=item?.dataset.ipHinge||(!item?.dataset.ipEnd&&nearest?.w===w&&nearest?.d?.id)||'';
          drag={w,pt,x:e.clientX,y:e.clientY,end:item?.dataset.ipEnd};
        }
        repaint();if(w&&!door)revealPaint();
      }
    }
    if(!drag)drag={pan:[...pan],x:e.clientX,y:e.clientY};
    svg.setPointerCapture(e.pointerId);draw();
  }
  function up(e){
    const d=drag;drag=null;
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(!d)return;
    if(d.offset){
      if(!d.delta)return;
      zoneRect=null;
      try{
        const {ctx,layer:l}=data(),edits=d.delta.map((cm,k)=>({op:k?'moveY':'moveX',id:room,cm}));
        const q=AI.refine(ctx,trace(l)||{level:l},{edits},{...D.defaults,minWidthCm:50});
        if(apply(q.level,'灰空间已移动。',true)){chosen=q;repaint();}
      }catch(e){hint(e.message,true);draw();}
      return;
    }
    if(d.zone){
      const ring=zoneRect;zoneRect=null;hint();draw();
      if(!ring||P.area(ring)<2500){hint('请拖出短边至少 0.50 m 的矩形。',true);return;}
      const l=clone(data().layer),key=P.newId('z',[...l.rooms,...l.walls]);
      if(l.walls.some(t=>P.overlaps(P.shape(t),ring))){hint('灰空间请避开实体墙。',true);return;}
      l.rooms.push({id:key,name:'灰空间 '+(countZones(l)+1),ring,zone:zoneTool});
      if(apply(l,'已添加可穿行的灰空间。',true)){tool='pick';room=key;repaint();}
      return;
    }
    if(d.start&&Math.hypot(d.x-e.clientX,d.y-e.clientY)>7){finishWall(e);return;}
    if(d.w&&ghost){
      const w=ghost;ghost=null;
      if(!bad)edit(l=>l.walls=l.walls.map(x=>x.id===w.id?w:x),!door);
      draw();
    }
  }
  function ensure(){
    if(root)return;
    root=document.createElement('div');root.id='ipCanvas';root.hidden=true;
    root.innerHTML='<svg id="ipSvg" tabindex="0" role="application" aria-label="室内绘图，W 画墙，D 开门，V 选择"></svg><div id="ipTitle"></div><div id="ipInfo" hidden></div><div id="ipHint"></div>';
    $('ceModel').parentNode.appendChild(root);svg=$('ipSvg');
    svg.onpointerdown=down;svg.onpointermove=move;svg.onpointerup=up;
    svg.onpointercancel=()=>{stop();repaint();};svg.oncontextmenu=e=>e.preventDefault();
    svg.onwheel=e=>{
      if(!map)return;
      e.preventDefault();const a=mouse(e);zoom=Math.max(.5,Math.min(10,zoom*Math.exp(-.0015*e.deltaY)));draw();
      const b=mouse(e);pan=pan.map((x,i)=>x+a[i]-b[i]);draw();
    };
    new ResizeObserver(draw).observe(root);
  }
  function key(e){
    if(!get().enabled||e.target.matches('input,textarea,select')||e.ctrlKey||e.metaKey)return false;
    const k=e.key.toLowerCase();
    if(compare){
      if(k==='escape')action('exit');
      else if(k==='arrowright'||k==='arrowleft')action('opt'+((selected+compare.length+(k==='arrowright'?1:-1))%compare.length));
      else if(k==='f'){zoom=1;pan=[0,0];draw();}
      else return false;
      e.preventDefault();e.stopPropagation();return true;
    }
    if(k==='escape'&&(tool!=='pick'||drag||wall||room)){stop();repaint();}
    else if(k==='f'&&!root.hidden){zoom=1;pan=[0,0];draw();}
    else if(['v','w','d'].includes(k)&&data().ctx.allowed)action(({v:'pick',w:'wall',d:'door'})[k]);
    else if((k==='delete'||k==='backspace')&&wall)action('delete');
    else if(k==='r'&&door)action('swing');
    else return false;
    e.preventDefault();e.stopPropagation();return true;
  }
  function sync(){
    const {enabled,view}=get();if(!enabled)ai.close();if(!root&&!enabled)return;
    ensure();
    const shown=enabled&&(view.mode==='plan'||split);
    root.hidden=!shown;
    root.parentNode.classList.toggle('ip-map',shown&&!split);
    root.parentNode.classList.toggle('ip-split',shown&&split);
    if(shown)draw();else ghost=drag=anchor=null;
  }
  function draw(){
    if(!root||root.hidden||!get().enabled)return;
    const {s,ctx,layer:current,f,model}=data();
    const l=proposal()?.level||current,q=trace(l);
    if(!ctx.all.length)return;
    const w=root.clientWidth,h=root.clientHeight;if(w<30||h<60)return;
    const scale=zoom*Math.max(.006,Math.min((w-58)/s.params.widthCm,(h-144)/s.params.depthCm)),u=1/scale;
    map={scale};svg.setAttribute('viewBox',[pan[0]-w*u/2,-pan[1]-(h/2+13)*u,w*u,h*u].join(' '));
    const unit=scale<.05?500:scale>.6?25:100;
    const label=(x,y,t,c='#404d52',sz=11)=>'<text x="'+x+'" y="'+(-y)+'" text-anchor="middle" font-size="'+sz*u+'" fill="'+c+'" font-weight="650">'+esc(t)+'</text>';
    let out='<defs>'+Z.defs(scale)+'<pattern id="ipGrid" width="'+unit+'" height="'+unit+'" patternUnits="userSpaceOnUse"><path d="M0 '+unit+'V0H'+unit+'" stroke="#a7b5bd" opacity=".5" stroke-width="'+1.2*u+'" fill="none"/></pattern></defs>';
    out+='<rect x="-100000" y="-100000" width="200000" height="200000" fill="url(#ipGrid)"/>';
    for(const reg of ctx.all)out+='<path d="'+reg.ringsCm.map(r=>'M'+pts(r)+'Z').join('')+'" fill-rule="evenodd" stroke="#2a3034" stroke-width="'+2.2*u+'" fill="'+(ctx.regions.includes(reg)?'#fff':'#cdd3d5')+'"/>';
    if(!l.rooms.length)out+='<rect x="-100000" y="-100000" width="200000" height="200000" opacity=".62" fill="url(#ipGrid)"/>';
    let annotations='';
    for(const [i,r] of l.rooms.entries()){
      const cen=r.ring.reduce((a,b)=>[a[0]+b[0]/r.ring.length,a[1]+b[1]/r.ring.length],[0,0]);
      const net=q?.rows?.find(t=>t.id===r.id)?.net;
      const size=(net??P.area(r.ring)/10000).toFixed(1)+' m²',bg=r.id===room?'#fff2a0':D.color(r.name);
      if(r.zone)out+=Z.draw(r,scale,r.id===room,symbols,q?.lines||[],l.walls);
      else out+='<g data-ip-label="'+r.id+'"><title>'+number(i)+'　'+esc(r.name)+' · '+size+'</title><polygon points="'+pts(r.ring)+'" fill="'+bg+'" fill-opacity=".82"/></g>';
      const [wide,high]=[0,1].map(k=>(Math.max(...r.ring.map(a=>a[k]))-Math.min(...r.ring.map(a=>a[k])))*scale);
      const needed=Array.from(r.name).reduce((n,c)=>n+(c.charCodeAt(0)<128?7:12),12);
      const withArea=wide>=60&&high>=62;
      if(high>=35&&wide>=needed){
        annotations+=label(cen[0],cen[1]+(withArea?2:-4)*u,r.name,'#243439',12);
        if(withArea)annotations+=label(cen[0],cen[1]-15*u,size,'#53646a',10);
      }else if(high>=13&&wide>=11){
        const text=wide>=20?number(i):String(i+1);
        annotations+='<g data-ip-index="'+r.id+'">'+label(cen[0],cen[1]-3.8*u,text,'#182d35',wide<16?10:11)+'</g>';
      }
    }
    if(symbols&&window.CityPlanSymbols)out+=CityPlanSymbols.draw(l,scale);
    if(q?.lines.length&&routes){
      const used=new Set();
      for(const line of q.lines)for(let i=1;i<line.length;i++)used.add('M'+pts([line[i-1],line[i]]));
      const d=[...used].join('');
      out+='<g data-ip-routes="" pointer-events="none"><path d="'+d+'" stroke="#228978" stroke-opacity=".13" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="'+Math.min(66,12*u)+'"/><path d="'+d+'" fill="none" stroke="#247d73" stroke-width="'+1.4*u+'" stroke-dasharray="'+4*u+' '+3*u+'"/>'+
        ctx.targets.map(p=>'<circle cx="'+p[0]+'" cy="'+(-p[1])+'" r="'+4*u+'" fill="#247d73" stroke="white" stroke-width="'+1.6*u+'"/>').join('')+'</g>';
    }
    for(const r of model?.parts||[]){
      if(r[10]!==f||r[0].includes('/plan/')||r[0].includes('/access/')||r[0].includes('/priority/')||r[2]!=='box'||!r[11]||
        ['floor','roof'].includes(r[1])||r[5]-r[8]/2>ctx.base+135||r[5]+r[8]/2<ctx.base+35)continue;
      out+='<rect transform="translate('+r[3]+' '+(-r[4])+') rotate('+(-r[9])+')" x="'+(-r[6]/2)+'" y="'+(-r[7]/2)+'" width="'+r[6]+'" height="'+r[7]+'" fill="'+(r[1]==='glass'?'#71a4b6':'#303b40')+'"/>';
    }
    for(const poly of ctx.keepouts)if(P.area(poly)<1000000)out+='<polygon points="'+pts(poly)+'" fill="#328575" opacity=".13" stroke="#22847c" stroke-width="'+u+'"/>';
    if(f===1)out+=label(ctx.entry[0],ctx.entry[1]-18*u,'▲ 主入口','#17685c');
    for(const core of ctx.cores){
      out+=A.coreSVG?A.coreSVG(core,u,f):'<polygon points="'+pts(core.hull)+'" fill="#b2c3c7" stroke="#374549" stroke-width="'+u+'"/>';
      if(core.width*scale>55)out+=label(core.x,Math.max(...core.expanded.map(p=>p[1]))+6*u,A.name(core),'#22373b');
    }
    function plot(x,preview){
      const g=P.frame(x),t=x.thicknessCm,c=preview?(bad?'#c43827':'#16867d'):x.id===wall?'#8a5e00':'#252d30';
      let s='<g data-ip-shape="'+x.id+'" transform="translate('+x.a[0]+' '+(-x.a[1])+') rotate('+(-g.yaw)+')">'+
        '<path d="M0 0H'+g.length+'" stroke="transparent" stroke-width="'+Math.max(13*u,t)+'"/>';
      const active=x.id===wall||preview,width=Math.max(t,(active?6:3.6)*u);
      const style=x.glazed?'玻璃隔断':P.finishes[finishOf(x)].name+' '+shadeOf(x);
      s+='<title>'+x.id+' · '+style+' · '+metres(g.length)+' m</title>';
      const segment=(a,b)=>{
        if(b<=a)return '';
        const stroke=(shade,px,extra='')=>'<path d="M'+a+' 0H'+b+'" stroke="'+shade+'" stroke-width="'+px+'" '+extra+'/>';
        if(x.glazed)return stroke('#328da4',width)+stroke('white',width*.42);
        return stroke(c,width)+stroke(shadeOf(x),width-(active?3.2:2)*u,active?'data-ip-sample=""':'');
      };
      let end=0;
      for(const d of [...x.doors].sort((a,b)=>a.offsetCm-b.offsetCm)){
        const a=d.offsetCm-d.widthCm/2,b=a+d.widthCm,k=d.hinge==='left'?1:-1,h=k>0?a:b,dy=-d.swing*d.widthCm;
        s+=segment(end,a);end=b;
        s+='<g data-ip-shape="'+x.id+'" data-ip-hinge="'+d.id+'" stroke="'+(preview&&bad?'#c43827':'#187d77')+'" fill="none" stroke-width="'+1.6*u+'"><path d="M'+h+' 0v'+dy+' A'+d.widthCm+' '+d.widthCm+' 0 0 '+(d.swing*k>0?1:0)+' '+(h+k*d.widthCm)+' 0" fill="'+(x.id===wall&&d.id===door?'#ffe551':'#cfe7e4')+'" fill-opacity=".56"/>'+
            '<path d="M'+h+' 0v'+dy+'" stroke-width="'+3*u+'"/><path d="M'+a+' 0H'+b+'" stroke="transparent" stroke-width="'+16*u+'"/></g>';
      }
      s+=segment(end,g.length);
      if(x.id===wall||preview){
        // 墙从右向左绘制也保持标注正读，优先放在门扇开启侧的反面。
        const flipped=g.yaw>90||g.yaw<=-90;
        const side=x.doors.length?-x.doors[0].swing:(flipped?-1:1);
        s+='<g class="ip-length" transform="translate('+(g.length/2)+' '+(-side*(Math.max(t/2,6*u)+10*u))+') rotate('+
          (flipped?180:0)+')">'+label(0,-3.5*u,metres(g.length)+' m',c,11)+'</g>';
        for(const k of ['a','b'])s+='<circle data-ip-shape="'+x.id+'" data-ip-end="'+k+'" cx="'+(k==='a'?0:g.length)+'" cy="0" r="'+5*u+'" fill="#ffe000" stroke="#1d2425" stroke-width="'+1.5*u+'"/>';
      }
      return s+'</g>';
    }
    for(const x of l.walls)if(x.id!==ghost?.id)out+=plot(x,false);
    if(ghost)out+=plot(ghost,true);
    out+='<g pointer-events="none" class="ip-tags">'+annotations+'</g>';
    if(zoneRect)out+='<polygon points="'+pts(zoneRect)+'" fill="'+Z.types[zoneTool].color+'" fill-opacity=".6" stroke="#26796f" stroke-width="'+2*u+'" stroke-dasharray="'+6*u+' '+4*u+'"/>';
    if(anchor)out+='<circle cx="'+anchor[0]+'" cy="'+(-anchor[1])+'" r="'+5*u+'" stroke="#17222b" fill="#ffe000" stroke-width="'+1.5*u+'"/>';
    svg.innerHTML=out;svg.dataset.tool=tool;
    $('ipTitle').innerHTML='<b>'+String(f).padStart(2,'0')+' F</b>　'+(compare?'方案 '+String.fromCharCode(65+selected)+'　/　'+esc(q.title):'室内分隔')+'　<span>+'+metres(ctx.base)+' m</span>';
    $('ipHint').textContent=compare?'预览中　·　← →  切换方案　·　Esc 返回':'网格 '+unit/100+' m　·　'+({zone:'拖动划定灰空间　右键结束',wall:'Shift 正交　右键结束',door:'点击墙体开门',pick:'滚轮缩放　F 全览'})[tool];
    hint(feedback,bad);
  }
  return {panel,bind,sync,reset,stop,key,focus,show,previewModel:()=>previewModels.get(proposal()),comparing:()=>!!compare||ai.running(),fit:()=>{zoom=1;pan=[0,0];draw();},unsplit:()=>{split=false;},isSplit:()=>split};
}
