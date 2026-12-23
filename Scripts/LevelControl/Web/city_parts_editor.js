function CityPartsEditor(get,edit,redraw,focus,helpers){
  'use strict';
  const {hint,group,paint,range,menu,materials,esc}=helpers;
  const P=CityParts;
  let uid='',drag=null;
  const el=k=>document.getElementById(k);
  const blank=()=>structuredClone(get().s.envelope||{version:1,faces:[]});
  function commit(e,key=null,refresh=true){
    const next=P.clean(e);
    edit(()=>{const s=get().s;if(next)s.envelope=next;else delete s.envelope;},key,refresh);
  }
  function current(side){
    return uid&&get().s.envelope?.pieces?.find(p=>p.id===side&&p.uid===uid)||null;
  }
  const counts=(z)=>z?z.toFloor-z.fromFloor+1:0;
  const title={crown:'顶部',main:'主体',podium:'裙房'};
  function zones(){
    const {s}=get(),n=s.params.floors,zones=s.envelope?.zones||[];
    function zoneRow(id){
      const main=id==='main',zone=main?s.style:zones.find(z=>z.id===id);
      const finish=zone||s.style;
      const max=n-counts(zones.find(z=>z.id!==id));
      const opts=Object.entries(materials).filter(([v])=>!main||v!=='oak');
      return `<div class="px-zone" data-px-zone="${id}">
        <label>${main?'<i class="px-base"></i>':`<input type="checkbox" data-px-prop="on" aria-label="启用${title[id]}配色" ${zone?'checked':''}>`}${title[id]}</label>
        ${main?'<span class="px-unit">其余层</span>':`<label class="px-n"><input type="number" min="1" max="${Math.max(1,max)}" step="1" data-px-prop="count" aria-label="${title[id]}层数" value="${counts(zone)||1}" ${zone?'':'disabled'}>层</label>`}
        <select data-px-prop="material" aria-label="${title[id]}材料" ${zone?'':'disabled'}>
          ${zone?opts.map(([v,name])=>`<option value="${v}" ${finish.material===v?'selected':''}>${name}</option>`).join(''):'<option>跟随主体</option>'}
        </select>
        <input type="color" value="${finish.color}" data-px-prop="color" aria-label="${title[id]}颜色" ${zone?'':'disabled'}>
      </div>`;
    }
    return `<div id="ceZones" class="ce-block">
      <div class="ce-sub"><b>体量配色</b><small>BASE PALETTE</small></div>
      <div id="pxSwath"></div>
      ${n>1?zoneRow('crown'):''}${zoneRow('main')}${n>1?zoneRow('podium'):''}
      <div class="px-bottom">${n>1?'<button type="button" data-px-preset="split">分区配色</button><button type="button" data-px-preset="reset">统一为主体色</button>':''}<button type="button" data-set="tab" data-value="skin">逐面调整 ↗</button></div>
      ${hint('从底层向上划分裙房，从顶层向下划分顶部。单独上色的立面和构件会保留自己的颜色。')}
      </div>`;
  }
  function swath(){
    if(!el('pxSwath'))return;
    const {s}=get(),zones=s.envelope?.zones||[],n=s.params.floors;
    const pod=counts(zones.find(z=>z.id==='podium')),top=counts(zones.find(z=>z.id==='crown'));
    el('pxSwath').innerHTML=[['podium',1,pod],['main',pod+1,n-top],['crown',n-top+1,n]].filter(([id,a,b])=>b>=a).map(([id,a,b])=>{
      const {color}=zones.find(z=>z.id===id)||s.style;
      return `<div style="flex:${b-a+1};--zone:${color}" title="${title[id]} ${a}–${b} F · ${color}">${a===b?a:a+'–'+b} F</div>`;
    }).join('');
    if(el('ceZones').querySelectorAll('[data-px-zone]').length!==(n>1?3:1))redraw();
  }
  function bindZones(){
    const root=el('ceZones');
    if(!root)return;
    const make=(id,n,length)=>({id,fromFloor:id==='podium'?1:n-length+1,toFloor:id==='podium'?length:n,
      material:id==='podium'?'stone':'metal',color:id==='podium'?'#B39F87':'#495964'});
    root.onclick=ev=>{
      const key=ev.target.dataset.pxPreset;
      if(!key)return;
      ev.stopPropagation();
      const e=blank(),n=get().s.params.floors;
      if(key==='reset')delete e.zones;
      else e.zones=[make('podium',n,n>=6?2:1),...(n>=3?[make('crown',n,1)]:[])];
      commit(e,null,true);
    };
    function apply(node,final){
      const prop=node.dataset.pxProp;
      if(!prop)return;
      const {s}=get(),n=s.params.floors,id=node.closest('[data-px-zone]').dataset.pxZone;
      const val=prop==='color'?node.value.toUpperCase():node.value;
      if(id==='main'){
        edit(()=>{
          if(prop==='material'){s.style.material=val;s.style.color=P.inks[val];}
          else s.style.color=val;
        },prop==='color'?'palette/main':null,prop!=='color');return;
      }
      const e=blank(),rest=(e.zones||[]).filter(z=>z.id!==id);
      const prev=e.zones?.find(z=>z.id===id);
      const z=prev||make(id,n,1),limit=n-counts(rest[0]);
      if(prop==='on'){
        if(node.checked&&limit<1){node.checked=false;el('ceStatus').textContent='没有剩余楼层，请先缩小另一色区。';return;}
        e.zones=node.checked?[...rest,z]:rest;
      }else if(!prev)return;
      else if(prop==='count'){
        if(!final)return;
        const count=Math.min(limit,Math.max(1,Math.round(node.valueAsNumber)||1));
        node.value=String(count);
        if(id==='crown')z.fromFloor=n-count+1;
        else z.toFloor=count;
      }else{
        z[prop]=val;
        if(prop==='material')z.color=P.inks[val];
      }
      commit(e,prop==='color'?'palette/'+id:null,prop!=='color');
    }
    root.oninput=ev=>{if(ev.target.type==='color')apply(ev.target,false);};
    root.onchange=ev=>apply(ev.target,true);
    swath();
  }

  const btn=(act,text,v='',tip='',extra='')=>`<button type="button" data-px="${act}" data-px-value="${v}" title="${esc(tip||text)}" ${extra}>${text}</button>`;
  function panel(d,own){
    const rows=P.layers(get().s.envelope,d.id),active=current(d.id),old=own.some(t=>t.kind!=='plain'||t.feature!=='none');
    const tools=Object.entries(P.kinds).map(([k,n])=>btn('new','＋ '+n,k,'新增'+n)).join('');
    return group('立面构件表',rows.filter(t=>t.enabled).length+' / '+rows.length,
      `<div class="px-actions">${tools}</div>`+
      (old?`<div class="px-old">${btn('convert','将原有内收与装饰转为表行')}${hint('添加构件时也会自动转入，保留分层底色和窗式。')}</div>`:'')+
      (rows.length?`<div class="px-axes"><b>A</b><span>拖动色块移位 · 拖左右边调宽</span><b>B</b></div>
        <div id="pxMap" aria-label="构件分布图"></div>
        <div class="px-rows">${rows.map((p,i)=>`<div class="px-row" data-row="${p.uid}" aria-current="${p.uid===active?.uid}" data-on="${p.enabled}">
          ${btn('pick',`<i>${String(i+1).padStart(2,'0')}</i><div><b>${esc(p.name)}</b><small></small></div>`,p.uid,p.name+' · '+P.kinds[p.kind])}
          ${btn('toggle',p.enabled?'开':'关',p.uid,p.enabled?'停用':'启用',`aria-pressed="${p.enabled}"`)}
          ${btn('copy','复制',p.uid)}${btn('del','×',p.uid,'移除 '+p.name)}
        </div>`).join('')}</div>
        <div class="px-mode">${btn('base','本面底色与分层','','',`aria-pressed="${!active}"`)}${active?btn('locate','定位所选 ↗'):''}</div>`
        :hint('先添加一项。相同楼层可以并排布置多个构件，复制时自动寻找空位。'))+
      '<div id="pxNotice" role="status" aria-live="polite"></div>');
  }
  function inspector(d,f){
    const [lo,hi]=P.limits(f.kind),guard=['walk','balcony','project'].includes(f.kind);
    const opts={inherit:'跟随上级',grid:'格窗',ribbon:'带形窗',curtain:'幕墙',tall:'落地窗'};
    if(!['window','bay'].includes(f.kind))opts.solid='实墙';
    return group('所选构件',esc(f.uid.toUpperCase()),
      `<label class="ev-pair"><span>构件名称</span><input type="text" maxlength="24" data-ev="name" aria-label="构件名称" value="${esc(f.name)}"></label>`+
      menu(f,'kind','构件类型',P.kinds)+
      range(f,'fromFloor','起始楼层',d.minFloor,f.toFloor,'F')+range(f,'toFloor','结束楼层',f.fromFloor,d.maxFloor,'F')+
      `<div class="ev-cap">沿墙范围 <b id="evSpan"></b></div><div class="ev-track"><i id="evSegment"></i></div>`+
      range(f,'startPct','距 A 起点',0,f.endPct-1,'%')+range(f,'endPct','距 A 终点',f.startPct+1,100,'%')+
      (guard||f.kind==='bay'?range(f,'depthCm',['project','bay'].includes(f.kind)?'外挑深度':'内收深度',lo,hi):'')+
      (guard?menu(f,'rail','护栏样式',{glass:'玻璃栏板',metal:'金属栏杆',solid:'实体栏板'})+range(f,'railCm','栏杆高度',90,150):'')+
      menu(f,'window','开窗方式',opts))+
      group('局部饰面','FINISH',paint(f,true)+'<div class="ce-help" id="pxSource"></div>'+
        menu(f,'feature','附加构件',{none:'无',fins:'竖向格栅',shade:'水平遮阳板',band:'横向腰线',frame:'立面框架'})+
        (f.feature==='none'?'':range(f,'projectionCm','构件出挑',8,120)+(f.feature==='band'?'':range(f,'spacingCm','构件间距',50,600))));
  }
  function sync(d){
    const map=el('pxMap');
    if(!map)return;
    const {s}=get(),rows=P.layers(s.envelope,d.id),n=d.maxFloor-d.minFloor+1;
    map.style.setProperty('--count',n);
    map.style.height=Math.min(180,Math.max(86,n*12))+'px';
    map.innerHTML=rows.map((p,i)=>{
      const selected=p.uid===uid;
      const alert=p.enabled&&rows.some(r=>r!==p&&r.enabled&&P.overlap(r,p));
      const node=el('ceEnvelope').querySelector(`[data-row="${p.uid}"]`);
      if(node){
        node.querySelector('small').textContent=`${p.fromFloor}–${p.toFloor} F   /   ${p.startPct}–${p.endPct} %`;
        node.classList.toggle('px-error',alert);
      }
      return `<button type="button" data-glyph="${p.uid}" aria-label="${esc(p.name)}" title="${esc(p.name)} · ${p.fromFloor}–${p.toFloor} F" aria-pressed="${selected}" data-on="${p.enabled}" class="${alert?'px-error':''}" style="left:${p.startPct}%;width:${p.endPct-p.startPct}%;bottom:${(p.fromFloor-d.minFloor)*100/n}%;height:${(p.toFloor-p.fromFloor+1)*100/n}%">
        ${selected?'<i data-edge="a"></i><i data-edge="b"></i>':''}${String(i+1).padStart(2,'0')}</button>`;
    }).join('');
    const a=current(d.id);
    if(a&&el('pxSource')){
      const tags=new Set();
      for(let z=a.fromFloor;z<=a.toFloor;z++)tags.add(P.resolve(s,a,z).source);
      el('pxSource').textContent=Array.from(tags).join('、')+' · 仅限本段。选择「跟随上级」恢复继承。';
    }
  }
  const message=t=>{const node=el('pxNotice')||el('evWarning');if(node)node.textContent=t;};
  function handle(key,v,d){
    try{
      const e=blank(),p=e.pieces?.find(x=>x.id===d.id&&x.uid===v);
      if(key==='base'||key==='pick'){uid=p?.uid||'';redraw();return;}
      if(key==='locate'){focus(d,current(d.id));return;}
      if(key==='convert'){P.migrate(e,d.id);uid=P.layers(e,d.id)[0]?.uid||'';}
      else if(key==='new'||key==='copy'){
        const t=P.add(e,d,key==='new'?v:p.kind,p,current(d.id));
        if(key==='new'&&['project','bay'].includes(t.kind)){
          const s=get().s,min=P.limits(t.kind)[0];
          const margin=Math.floor(s.mass?.clearanceCm??s.fit?.setbackCm??Infinity);
          if(margin<min)throw Error(P.kinds[t.kind]+'需要至少 '+min+' cm 退距，当前为 '+margin+' cm。');
          t.depthCm=Math.min(t.depthCm,margin);
        }
        uid=t.uid;
      }else if(!p)return;
      else if(key==='toggle')p.enabled=!p.enabled;
      else if(key==='del'){
        e.pieces=e.pieces.filter(x=>x.uid!==v);
        if(v===uid)uid=P.layers(e,d.id).at(-1)?.uid||'';
      }else return;
      commit(e);
    }catch(err){message(err.message);}
  }
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  let sequence=0;
  function bindMap(d,update){
    const map=el('pxMap');
    if(!map)return;
    map.onkeydown=ev=>{const key=ev.target.closest('[data-glyph]')?.dataset.glyph;
      if(key&&['Enter',' '].includes(ev.key)){ev.preventDefault();handle('pick',key,d);}};
    map.onpointerdown=ev=>{
      const key=ev.target.closest('[data-glyph]')?.dataset.glyph;
      if(!key||ev.button!==0||drag)return;
      ev.preventDefault();ev.stopPropagation();
      const p=P.layers(get().s.envelope,d.id).find(x=>x.uid===key);
      drag={x:ev.clientX,y:ev.clientY,p,edge:ev.target.dataset.edge,box:map.getBoundingClientRect(),
        ptr:ev.pointerId,key:'px/'+key+'/'+(++sequence),was:uid};
      map.setPointerCapture(ev.pointerId);
    };
    map.onpointermove=ev=>{
      if(!drag||ev.pointerId!==drag.ptr)return;
      const {x,y,p,edge,box,key,was}=drag;
      const dx=Math.round((ev.clientX-x)*100/box.width),dy=Math.round((y-ev.clientY)*(1+d.maxFloor-d.minFloor)/box.height);
      let next={...p};
      if(edge==='a')next.startPct=clamp(p.startPct+dx,0,p.endPct-1);
      else if(edge==='b')next.endPct=clamp(p.endPct+dx,p.startPct+1,100);
      else{
        const along=clamp(dx,-p.startPct,100-p.endPct),up=clamp(dy,d.minFloor-p.fromFloor,d.maxFloor-p.toFloor);
        next.startPct+=along;next.endPct+=along;next.fromFloor+=up;next.toFloor+=up;
      }
      const e=blank();
      if(next.enabled&&e.pieces.some(r=>r.uid!==p.uid&&r.enabled&&P.overlap(next,r))){message('此处已有构件，请错开楼层或水平范围。');return;}
      message('');
      e.pieces[e.pieces.findIndex(t=>t.uid===p.uid)]=next;
      commit(e,key,false);
      if(was===p.uid)update(true);else sync(d);
    };
    map.onlostpointercapture=map.onpointerup=map.onpointercancel=ev=>{
      if(!drag||ev.pointerId!==drag.ptr)return;
      const {p,key}=drag;
      drag=null;
      if(ev.type==='pointercancel'){
        const e=blank();e.pieces[e.pieces.findIndex(t=>t.uid===p.uid)]=p;commit(e,key,false);
      }
      uid=p.uid;redraw();
    };
  }
  return {panel,inspector,current,handle,bindMap,sync,zones,bindZones,swath,reset(){uid='';drag=null;}};
}
