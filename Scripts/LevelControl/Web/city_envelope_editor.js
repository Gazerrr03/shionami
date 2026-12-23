/* 建筑详情的逐面编辑与顶层排布。状态只写到详情页的撤销栈，确认后沿用草案事务。 */
function CityEnvelopeEditor(get,edit,redraw,focus){
  'use strict';
  let id='',band=0,last=null;
  function sides(s){
    if(!last||last.params!==s.params||last.fit!==s.fit||last.mass!==s.mass)
      last={params:s.params,fit:s.fit,mass:s.mass,list:CitySkins.list(s)};
    return last.list;
  }
  const el=k=>document.getElementById(k);
  const materials={stone:'分缝石板',metal:'烤漆金属',concrete:'清水混凝土',brick:'旧砖墙',oak:'橡木'};
  const ink=k=>k==='oak'?'#A17E57':CityRecipe.finishes[k]?.[1];
  const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const hint=t=>`<div class="ce-help">${esc(t)}</div>`;
  const group=(label,unit,body)=>`<section><div class="ev-title">${label}<small>${unit}</small></div>${body}</section>`;
  const action=(k,label,v='',title='')=>`<button type="button" data-ev-act="${k}" data-v="${esc(v)}" title="${esc(title||label)}">${label}</button>`;
  const choice=(obj,k,items)=>`<div class="ev-options">${Object.entries(items).map(([v,name])=>
    `<button type="button" data-ev="${k}" data-v="${v}" aria-pressed="${String(obj[k]===v)}">${name}</button>`).join('')}</div>`;
  const menu=(obj,k,label,items)=>`<label class="ev-pair"><span>${label}</span><select data-ev="${k}" aria-label="${label}">${Object.entries(items).map(([v,t])=>
    `<option value="${esc(v)}"${obj[k]===v?' selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
  const range=(obj,k,label,min,max,unit='cm')=>{
    const v=obj[k],attr=`min="${min}" max="${max}" step="1" data-ev="${k}" aria-label="${label}" value="${v}"`;
    return `<div class="ce-range"><label for="ev-${k}">${label}</label><input type="range" ${attr}><div><input id="ev-${k}" type="number" ${attr}><small>${unit}</small></div></div>`;
  };
  const toggle=(obj,k,name)=>`<label><input type="checkbox" data-ev="${k}" ${obj[k]?'checked':''}>${name}</label>`;
  function paint(obj,inheritable){
    const color=obj.material==='inherit'?CityParts.resolve(get().s,obj).color:obj.color;
    return menu(obj,'material','饰面材料',inheritable?{inherit:'跟随上级',...materials}:materials)+
      `<div class="ev-pair ev-col"><span>倾向颜色</span><label><input type="color" data-ev="color" value="${color}" aria-label="倾向颜色"><input type="text" aria-label="十六进制颜色" data-ev="hex" maxlength="7" value="${color}"></label></div>`+
      `<div class="ev-swatches">${['#ECEAE4','#B8AEA3','#697078','#303B42','#92554A','#BE915D','#547979','#345577'].map(c=>
        `<button type="button" aria-label="选择 ${c}" style="--paint:${c}" data-ev="color" data-v="${c}"></button>`).join('')}</div>`;
  }
  const parts=CityPartsEditor(get,edit,redraw,focus,{hint,group,paint,range,menu,materials,esc});
  function selection(){
    const {s}=get(),list=sides(s),entries=s.envelope?.faces||[];
    const desc=list.find(v=>v.id===id)||list[0];
    if(!desc)throw Error('没有可编辑的外轮廓。');
    id=desc.id;
    const own=entries.filter(v=>v.id===id).sort((a,b)=>a.fromFloor-b.fromFloor);
    band=Math.max(0,Math.min(band,own.length-1));
    const face=own[band]||CitySkins.defaults(desc);
    const value=parts.current(id)||face;
    return {list,entries,desc,own,value,index:entries.indexOf(face)};
  }
  // 沿真实墙线向外探测。以相邻楼的投影提示共墙或出挑风险，不阻止用户先做单体试装。
  function neighbor(d,f){
    const {s,buildings,base,model}=get(),p=s.params;
    if(!buildings?.length||d.finishOnly)return '';
    const z=n=>model?.levelsCm?.[n]??(n?p.groundCm+(n-1)*p.floorCm:0);
    const lo=z(f.fromFloor-1),hi=z(f.toFloor);
    const [x,y]=d.a,u=(d.b[0]-x)/d.length,v=(d.b[1]-y)/d.length;
    const start=f.feature==='none'&&f.kind==='plain'?0:f.startPct*.01,end=f.feature==='none'&&f.kind==='plain'?1:f.endPct*.01;
    const offset=(['project','bay'].includes(f.kind)?f.depthCm:0)+(f.feature==='none'?12:f.projectionCm+5);
    const at=(t,h)=>[x+u*d.length*t+v*h,y+v*d.length*t-u*h];
    const footprints=[[at(start,0),at(start,offset),at(end,offset),at(end,0)]];
    const b={anchorId:base.anchorId,footprints,sizeCm:[p.widthCm,p.depthCm,hi-lo],
      positionCm:[...s.positionCm.slice(0,2),s.positionCm[2]+lo],yawDegrees:s.yawDegrees};
    const hit=CityRecipe.overlaps(b,buildings);
    return hit.length?'这一段紧邻「'+hit[0].name+'」，窗景或出挑可能受遮挡。可打开相邻建筑检查。':'';
  }
  function selector(){
    const {list,entries,desc:d,own,value:f}=selection();
    const selected=list.findIndex(v=>v.id===id);
    const options=Object.fromEntries(list.map(v=>[v.id,(entries.some(x=>x.id===v.id)||CityParts.layers(get().s.envelope,v.id).length?'● ':'')+v.label+' · '+v.minFloor+'–'+v.maxFloor+'F']));
    const pos=`<div class="ev-step">${action('prev','‹','','上一面')}${menu({side:id},'side','选择立面',options)}${action('next','›','','下一面')}</div>`;
    let html=group('点击轮廓选面',String(selected+1).padStart(2,'0')+' / '+list.length,pos+
      `<div class="ev-map"><div id="evDiagram"></div><aside><span>面宽</span><b>${(d.length/100).toFixed(2)} m</b><span>${d.minFloor}–${d.maxFloor} F</span>${action('focus','正对立面')}${action('zoom','定位本段')}</aside></div>`+
      `<div class="ev-legend"><i></i> 当前面　<i></i> 已调整　沿边 A → B</div><div id="evNeighbor"></div>`+(d.finishOnly?hint(d.tip||'转角或短边仅支持饰面调整。'):''));
    if(!d.finishOnly){
      html+=parts.panel(d,own);
      if(f.uid)return html+parts.inspector(d,f);
    }
    const strips=own.map((x,i)=>`<button type="button" data-ev-act="band" data-v="${i}" aria-pressed="${band===i}">${x.fromFloor}–${x.toFloor} F</button>`).join('');
    const prev=own[band-1],next=own[band+1];
    const room=own.length&&own.length<d.maxFloor-d.minFloor+1;
    html+=group('作用楼层','FLOOR RANGE',
      (own.length?`<div class="ev-bands">${strips}${room?action('add','＋ 分段'):''}</div>`:'')+
      range(f,'fromFloor','起始楼层',prev?prev.toFloor+1:d.minFloor,f.toFloor,'F')+
      range(f,'toFloor','结束楼层',f.fromFloor,next?next.fromFloor-1:d.maxFloor,'F')+
      (own.length?`<div class="ev-tools">${action('remove','恢复本段')}${own.length>1?action('clear','恢复整面'):''}</div>`:hint('改动任一参数即为当前面创建独立设置。其余楼层沿用整栋参数。')));
    if(!d.finishOnly&&(!CityParts.layers(get().s.envelope,d.id).length||f.kind!=='plain'||f.feature!=='none')){
      html+=group('阳台与走廊','RECESS',
        choice(f,'kind',{plain:'沿用墙体',balcony:'内收阳台',walk:'内收走廊'})+
        (f.kind==='plain'?'':range(f,'depthCm','内收深度',120,450)+menu(f,'rail','护栏样式',{glass:'玻璃栏板',metal:'金属栏杆',solid:'实体栏板'})+range(f,'railCm','栏杆高度',90,150))+
        menu(f,'feature','附加构件',{none:'无',fins:'竖向格栅',shade:'水平遮阳板',band:'横向腰线',frame:'立面框架'})+
        (f.feature==='none'?'':range(f,'projectionCm','构件出挑',8,120)+(['fins','shade','frame'].includes(f.feature)?range(f,'spacingCm','构件间距',50,600):''))+
        (f.kind==='plain'&&f.feature==='none'?'':`<div class="ev-cap">沿墙范围 <b id="evSpan"></b></div><div class="ev-track"><i id="evSegment"></i></div>`+
          range(f,'startPct','距 A 起点',0,f.endPct-1,'%')+range(f,'endPct','距 A 终点',f.startPct+1,100,'%')+
          hint('百分比控制内收和附加构件的位置，内收需至少 1.8 m。门洞与端部会保留净宽。')));
    }
    html+=group('本段饰面与开窗','SURFACE',paint(f,true)+
      (d.finishOnly?'':menu(f,'window','开窗方式',{inherit:'跟随整栋',grid:'格窗',ribbon:'带形窗',curtain:'幕墙',tall:'落地窗',solid:'实墙'}))+
      hint('材料、颜色和窗型作用于所选楼层的整面墙。')+
      `<div class="ev-tools">${action('broadcast','将材料与颜色应用至全部立面')}</div>`);
    if(entries.length||get().s.envelope?.pieces?.length)html+=`<div class="ev-tools ev-clean">${action('clearAll','恢复所有立面')}</div>`;
    return html;
  }
  function roofPanel(){
    const r=get().s.envelope?.roof,garden=r?.mode==='garden';
    let html=group('屋顶类型','ROOF',choice(r||{mode:'none'},'mode',{none:'普通屋面',garden:'屋顶花园',equipment:'设备层'})+
      (r?'':hint('在最高层楼板上布置，自动避开天井和交通核心。普通屋面保留楼板及女儿墙。'))+
      `<div class="ev-map"><div id="evDiagram"></div><aside><span>${r?(garden?'花池 / 目标':'机组 / 目标'):'最高层'}</span><b id="evCount"></b><span id="evBase"></span>${action('focus','俯看屋面')}</aside></div><div id="evAdvice" role="status"></div>`);
    if(!r)return html;
    html+=group(garden?'花园布置':'机组布置','LAYOUT',
      range(r,'count',garden?'目标花池':'目标机组',1,24,garden?'组':'台')+range(r,'heightCm',garden?'花池高度':'机组高度',garden?35:110,garden?100:300)+
      `<div class="ev-check">${garden?toggle(r,'canopy','遮阳廊架')+toggle(r,'seats','休息座椅'):toggle(r,'screen','设备围挡')+toggle(r,'pipes','检修管线')}</div>`+
      menu(r,'direction','排布方向',{auto:'自动沿长边',x:'沿局部 X 轴',y:'沿局部 Y 轴'})+range(r,'setbackCm','边缘退距',60,600)+range(r,'aisleCm',garden?'园路宽度':'检修通道',90,360));
    html+=group('覆盖与位置','PLACEMENT',range(r,'coverage','使用面积',35,100,'%')+range(r,'offsetX','X 偏移',-100,100,'%')+range(r,'offsetY','Y 偏移',-100,100,'%')+hint('在可用区域的余量内移动。占满区域时，请先减小使用面积。'));
    html+=group(garden?'花池饰面':'设备外壳','SURFACE',paint(r,false));
    return html;
  }
  function diagram(){
    const {s,model,tab}=get(),isRoof=tab==='roof',roof=model?.roof;
    const rings=roof?.rings||s.mass?.tiers?.at(-1)?.regions.flatMap(t=>t.ringsCm)||model?.footprints?.slice(0,1)||[];
    const lines=isRoof?null:selection(),points=isRoof?rings.flat():lines.list.flatMap(x=>[x.a,x.b]);
    if(!points.length)return '';
    const x=points.map(v=>v[0]),y=points.map(v=>v[1]),w=Math.max(...x)-Math.min(...x),h=Math.max(...y)-Math.min(...y);
    const scale=Math.min(186/Math.max(w,1),111/Math.max(h,1));
    const midX=Math.min(...x)+w/2,midY=Math.min(...y)+h/2;
    const xy=([a,b])=>[110+(a-midX)*scale,70-(b-midY)*scale];
    const path=loops=>loops.map(loop=>'M'+loop.map(xy).join('L')+'Z').join(' ');
    let body='';
    if(isRoof){
      body=`<path fill-rule="evenodd" d="${path(rings)}" fill="#d8dfe0" stroke="#555f61" stroke-width="1.5"/>`;
      if(roof){
        body+=`<path d="${path([roof.platform])}" fill="#ffe239" stroke="#757b76" stroke-width=".6"/>`;
        for(const row of roof.rows){
          const [,role,,a,b,,W,D,,yaw]=row,[u,v]=xy([a,b]);
          body+=`<rect transform="translate(${u} ${v}) rotate(${-yaw})" x="${-W*scale/2}" y="${-D*scale/2}" width="${W*scale}" height="${D*scale}" fill="${role.startsWith('env_')?'#'+role.slice(-6):'#536670'}" stroke="#414849" stroke-width=".22"/>`;
        }
      }
    }else{
      const {list,entries,desc,value:f}=lines;
      const sorted=list.slice().sort((a,b)=>Number(a===desc)-Number(b===desc));
      for(const side of sorted){
        const active=side===desc,stroke=active?'#202627':entries.some(t=>t.id===side.id)||CityParts.layers(s.envelope,side.id).length?'#168982':'#868f92';
        const [x1,y1]=xy(side.a),[x2,y2]=xy(side.b),d=side.path?'M'+side.path.map(xy).join('L'):`M${x1} ${y1}L${x2} ${y2}`;
        const range=active&&(f.uid||f.kind!=='plain'||f.feature!=='none');
        body+=`<g data-ev-face="${side.id}"><title>${esc(side.label)}</title><path d="${d}" stroke="transparent" stroke-width="14"/><path class="ev-edge" d="${d}" stroke="${stroke}" stroke-width="${active?8:4}"/>`;
        if(active){
          body+=`<path d="${d}" pathLength="100" stroke="#ffdf00" stroke-width="5" stroke-dasharray="${range?`0 ${f.startPct} ${f.endPct-f.startPct} 100`:'100'}"/>`;
          for(const [i,j,l] of [[x1,y1,'A'],[x2,y2,'B']])body+=`<circle cx="${i}" cy="${j}" r="7" fill="#202627"/><text x="${i}" y="${j+3.4}" text-anchor="middle" font-size="10" fill="white">${l}</text>`;
        }
        body+='</g>';
      }
    }
    return `<svg viewBox="0 0 220 140" aria-label="${isRoof?'屋顶排布':'选择立面'}">${body}</svg>`;
  }
  function sync(force=false){
    parts.swath();
    const root=el('ceEnvelope');
    if(!root)return;
    const {s,tab,model}=get(),roof=tab==='roof',mask=tab==='facade';
    if(!mask&&!el('evDiagram'))return;
    const obj=mask?s.envelope?.openings:roof?s.envelope?.roof:selection().value;
    if(mask&&obj){
      const x=(100-obj.widthPct)*(1+obj.offsetX/100)/2,y=(100-obj.heightPct)*(1-obj.offsetY/100)/2;
      el('evGlass').style.cssText='width:'+obj.widthPct+'%;height:'+obj.heightPct+'%;left:'+x+'%;top:'+y+'%';
      el('evGlass').dataset.style=obj.style;
    }
    if(roof){
      const m=model?.roof;
      el('evCount').textContent=obj?(m?m.count+' / '+m.requested:'待调整'):s.params.floors+' F';
      el('evBase').textContent=m?'+'+(m.baseCm/100).toFixed(2)+' m':'';
      el('evAdvice').textContent=m?.notes?.join(' ')||'';
    }else if(el('evSpan')){
      el('evSpan').textContent=(selection().desc.length*(obj.endPct-obj.startPct)/10000).toFixed(2)+' m';
      el('evSegment').style.cssText=`left:${obj.startPct}%;width:${obj.endPct-obj.startPct}%`;
    }
    if(obj)for(const node of root.querySelectorAll('input[data-ev], select[data-ev]')){
      const k=node.dataset.ev;
      if(k==='side')continue;
      if(node.type==='checkbox'){node.checked=mask?!!obj:obj[k];continue;}
      const v=['hex','color'].includes(k)?(obj.material==='inherit'?CityParts.resolve(s,obj).color:obj.color):obj[k];
      if(node.type==='range'||node.type==='number'){
        if(k==='startPct')node.max=obj.endPct-1;
        if(k==='endPct')node.min=obj.startPct+1;
        if(k==='fromFloor'&&!mask)node.max=obj.toFloor;
        if(k==='toFloor')node.min=obj.fromFloor;
        node.style.setProperty('--fill',(v-node.min)/(node.max-node.min||1)*100+'%');
      }
      if(node!==document.activeElement||force||node.type==='range')node.value=v;
    }
    if(!mask)el('evDiagram').innerHTML=diagram();
    if(!roof&&!mask){const {desc}=selection();parts.sync(desc);el('evNeighbor').textContent=neighbor(desc,obj);}
  }
  function assign(e,key,refresh){
    edit(()=>{const {s}=get();if(CityParts.clean(e))s.envelope=e;else delete s.envelope;},key,refresh);
  }
  function patch(k,v,refresh){
    const {tab,s}=get(),e=structuredClone(s.envelope||{version:1,faces:[]});
    const roof=tab==='roof';
    if(tab==='facade'){
      if(k==='enabled'){
        if(v)e.openings={fromFloor:2,style:'double',widthPct:76,heightPct:74,offsetX:0,offsetY:0};
        else delete e.openings;
      }else e.openings[k]=v;
      get().view.night=true;
      assign(e,refresh?null:'openings/'+k,refresh);return;
    }
    if(k==='mode'){
      if(v==='none')delete e.roof;
      else if(v!==e.roof?.mode)e.roof=CityRoof.defaults(v);
      assign(e,null,true);return;
    }
    const sel=roof?null:selection();
    const next={...(roof?e.roof:sel.value)};
    if(k==='hex'||k==='color'){
      if(!/^#?[a-f\d]{6}$/i.test(v)){sync(true);return;}
      if(next.material==='inherit')next.material=CityParts.resolve(s,next).material;
      k='color';v='#'+v.replace('#','').toUpperCase();
    }
    if(k==='material'&&ink(v))next.color=ink(v);
    if(next.uid&&k==='kind'&&next.kind!==v){
      const t=CityParts.defaults(sel.desc,v,next.uid);
      if(next.name===CityParts.kinds[next.kind])next.name=t.name;
      next.depthCm=t.depthCm;next.window=t.window;next.feature=t.feature;
    }
    if(k==='name')v=v.trim()||next.name;
    next[k]=v;
    if(roof)e.roof=next;
    else if(next.uid)e.pieces[e.pieces.findIndex(t=>t.uid===next.uid)]=next;
    else if(sel.index<0)e.faces.push(next);
    else e.faces[sel.index]=next;
    assign(e,refresh?null:'env/'+(roof?'roof':id+'/'+(next.uid||band))+'/'+k,refresh);
  }
  function choose(side,i=0){
    parts.reset();id=side;band=i;redraw();look();
  }
  function look(){if(get().tab==='roof')focus();else if(get().tab==='skin')focus(selection().desc);}
  function command(k,v){
    if(k==='focus'){look();return;}
    if(k==='zoom'){const {desc,value}=selection();focus(desc,value);return;}
    const {s}=get(),e=structuredClone(s.envelope||{version:1,faces:[]});
    if(k==='clearAll'){e.faces=[];delete e.pieces;parts.reset();band=0;assign(e,null,true);return;}
    const {list,desc,own,value:f,index}=selection();
    if(k==='prev'||k==='next'){choose(list[(list.indexOf(desc)+(k==='next'?1:-1)+list.length)%list.length].id);return;}
    if(k==='band'){choose(id,+v);return;}
    if(k==='clear'||k==='remove'){
      if(k==='clear')e.faces=e.faces.filter(t=>t.id!==id);
      else if(index>=0)e.faces.splice(index,1);
      band=0;
    }
    if(k==='add'){
      let floor=desc.minFloor;
      for(const item of own){if(item.fromFloor>floor)break;floor=item.toFloor+1;}
      if(floor<=desc.maxFloor){
        band=own.filter(t=>t.toFloor<floor).length;
        e.faces.push({...CitySkins.defaults(desc),fromFloor:floor,toFloor:(own[band]?.fromFloor||desc.maxFloor+1)-1});
      }else{
        const part=f.fromFloor<f.toFloor?f:own.find(x=>x.fromFloor<x.toFloor);
        if(!part)return;
        const mid=Math.floor((part.fromFloor+part.toFloor)/2);
        e.faces[s.envelope.faces.indexOf(part)].toFloor=mid;
        e.faces.push({...part,fromFloor:mid+1});band=own.indexOf(part)+1;
      }
    }
    if(k==='broadcast'){
      // 保留各面的不同窗型与内收区间，仅填补未设置的楼层范围。
      const paint={material:f.material,color:f.color},all=[];
      for(const d of list){
        let cursor=d.minFloor;
        for(const x of e.faces.filter(t=>t.id===d.id).sort((a,b)=>a.fromFloor-b.fromFloor)){
          if(cursor<x.fromFloor)all.push({...CitySkins.defaults(d),...paint,fromFloor:cursor,toFloor:x.fromFloor-1});
          all.push({...x,...paint});cursor=x.toFloor+1;
        }
        if(cursor<=d.maxFloor)all.push({...CitySkins.defaults(d),...paint,fromFloor:cursor});
      }
      if(all.length>128){el('evWarning').textContent='已超过 128 段，先减少分段数。';return;}
      band=all.filter(x=>x.id===id&&x.toFloor<f.fromFloor).length;e.faces=all;
    }
    assign(e,null,true);
  }
  function bind(){
    parts.bindZones();
    const root=el('ceEnvelope');
    if(!root)return;
    if(get().tab==='skin'&&el('pxMap'))parts.bindMap(selection().desc,sync);
    root.onclick=event=>{
      const target=event.target.closest('[data-ev-face],button');
      if(!target)return;
      event.stopPropagation();
      const {evFace,evAct,ev,v}=target.dataset;
      if(target.dataset.px)parts.handle(target.dataset.px,target.dataset.pxValue,selection().desc);
      else if(evFace)choose(evFace);
      else if(evAct)command(evAct,v);
      else if(ev)patch(ev,v,true);
    };
    const apply=(node,last)=>{
      const k=node.dataset.ev;
      if(!k)return;
      if(k==='side'){choose(node.value);return;}
      if(node.type==='checkbox'){patch(k,node.checked,true);return;}
      if(node.type==='range'||node.type==='number'){
        const n=node.valueAsNumber;
        if(!Number.isFinite(n)){if(last)sync(true);return;}
        if(!last&&(n<+node.min||n>+node.max))return;
        const first=get().tab==='skin'&&!selection().own.length;
        patch(k,Math.max(+node.min,Math.min(+node.max,Math.round(n))),false);
        if(last){sync(true);if(get().tab==='skin'&&(first||!root.querySelector('.ev-bands')||k.endsWith('Floor')))redraw();}
      }else{patch(k,node.value,last&&node.type!=='color');if(k==='color'&&last&&get().tab==='skin'&&!root.querySelector('.ev-bands'))redraw();}
    };
    root.oninput=e=>{if(['range','number','color'].includes(e.target.type))apply(e.target,false);};
    root.onchange=e=>apply(e.target,true);
  }

  function openings(){
    const {s}=get(),o=s.envelope?.openings;
    return `<div id="ceEnvelope">`+group('高层视差开窗','MASK',
      `<div class="ev-check">${toggle({enabled:!!o},'enabled','叠加开窗贴图')}</div>`+
      (o?choice(o,'style',{single:'单扇',double:'对开',transom:'上亮窗'})+
        `<div class="ev-reveal"><div id="evGlass"></div></div>`+
        range(o,'fromFloor','起始楼层',2,s.params.floors,'F')+
        range(o,'widthPct','开口宽度',10,100,'%')+range(o,'heightPct','开口高度',10,100,'%')+
        range(o,'offsetX','左右偏移',-100,100,'%')+range(o,'offsetY','上下偏移',-100,100,'%')+
        hint('按窗格宽高裁出夜间室内图，正值向右、向上。偏移按剩余空间计算。可进入楼层保持通透。'):
        hint('单独控制窗后室内露出的范围，保留原有窗洞和房间比例。')))+`</div>`;
  }
  const adapt=CityParts.adapt;
  function panel(){
    let html;
    try{html=get().tab==='roof'?roofPanel():selector();}
    catch(err){html=hint(err.message)+action('clearAll','恢复所有立面');}
    return `<div id="ceEnvelope">${html}<div role="alert" id="evWarning"></div></div>`;
  }
  return {panel,bind,sync,look,openings,adapt,zones:parts.zones,reset(){parts.reset();id='';band=0;last=null;}};
}
