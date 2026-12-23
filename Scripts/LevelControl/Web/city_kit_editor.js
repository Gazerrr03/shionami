/* 临街立面的母件选择、端口对接与草稿编辑。与单栋编辑器共用 WebGL 视口和临时试装。 */
(function(){
  'use strict';
  const A=CityKitLayout,R=CityRecipe,dialog=$('facadeEditor'),presets=A.catalog.examples;
  let view, b, home, id, prior, revision, draftId, version, model, item, dirty=false, busy=false, previous=[];
  let assemblyNote='', blockers=[], activePreset='', liveText='', liveError=false, startNew=false;
  const metric=v=>String(Math.round(v*100)/10000);
  const shortName=p=>p.label.split(' · ')[0];
  const locations=['x','y','z','yaw'];
  const families={wall:'墙板',window:'窗墙',entry:'店铺和门厅',trim:'壁柱',corner:'转角',end:'收边'};
  let future=[],grouping=null;
  function remember(field=null){
    if(!field||grouping!==field){
      previous.push(clone(b));
      if(previous.length>64)previous.shift();
      future=[];
    }
    grouping=field;
  }
  function historyStep(from,to){
    if(busy||!from.length)return;
    startNew=false;grouping=null;
    to.push(clone(b));b=from.pop();
    draw(true);
  }
  function filterParts(){
    const selected=$('fkFamily').value;
    let count=0;
    for(const btn of $('fkParts').children){
      btn.hidden=!!selected&&btn.dataset.family!==selected;
      if(!btn.hidden)count++;
    }
    $('fkCount').textContent=count+' 件 · 点击接入';
  }
  function mini(p){
    const colors={glass:'#4a8396',wall:'#adbfca',frame:'#3a5367',base:'#8397a8',door:'#566976',trim:'#ba835a',
                  light:'#ffe2a3',accent:'#b38a66',sign:'#a66a44'};
    let poly=[],xs=[],ys=[];
    for(const [,role,shape,x,y,z,w,d,h,yaw] of p.modules){
      const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const ring=[[-w/2,-d/2],[w/2,-d/2],[-w/2,d/2]];
      if(shape==='box')ring.splice(2,0,[w/2,d/2]);
      const n=ring.length;
      const pts=[-h/2,h/2].flatMap(t=>ring.map(([u,v])=>{
        const i=x+u*c-v*s,j=y+u*s+v*c;
        const X=i*.88+j*.47,Y=-(z+t)*.95+i*.145-j*.29;
        xs.push(X);ys.push(Y);
        return [Math.round(X*10)/10,Math.round(Y*10)/10,i*.47-j*.88+(z+t)*.32];
      }));
      const faces=[pts.slice(n),...ring.map((_,i)=>[pts[i],pts[(i+1)%n],pts[(i+1)%n+n],pts[i+n]])];
      for(const f of faces){
        const [a,b,c]=f;
        if((b[0]-a[0])*(c[1]-b[1])>(b[1]-a[1])*(c[0]-b[0]))continue;
        const points=f.map(q=>q.slice(0,2).join(',')).join(' ');
        poly.push([f.reduce((s,q)=>s+q[2],0)/f.length,'<polygon points="'+points+'" fill="'+(colors[role]||'#708c9e')+'" stroke="#32495a50" stroke-width="2"/>']);
      }
    }
    const left=Math.min(...xs)-40,top=Math.min(...ys)-35;
    return '<svg aria-hidden="true" viewBox="'+[left,top,Math.max(...xs)-left+40,Math.max(...ys)-top+35].join(' ')+'">'+
      poly.sort((a,b)=>a[0]-b[0]).map(p=>p[1]).join('')+'</svg>';
  }
  function initialize(){
    dialog.innerHTML=`
      <div class="fk-top">
        <button id="fkBack" title="返回街区">←　返回街区</button>
        <strong>立面拼装</strong><small>现代城市　/　Metro Facade</small><span></span>
        <div class="fk-history">
          <button id="fkUndo" title="撤销 Ctrl + Z" aria-label="撤销">↶</button>
          <button id="fkRedo" title="重做 Ctrl + Y" aria-label="重做">↷</button>
        </div>
        <button id="fkLive" aria-pressed="false">UE 试装</button><button id="fkSave">写入草案</button>
      </div>
      <div class="fk-side">
        <div class="fk-title">组合样例<small>4 组</small></div>
        <div id="fkPresets"></div><div class="fk-title">母件<small id="fkCount"></small></div>
        <select id="fkFamily" aria-label="按母件类别筛选"></select>
        <div class="fk-caption">接口高 3.60 m，墙厚 20 cm。<br>新增构件自动接到收口前。</div>
        <div id="fkParts"></div>
      </div>
      <div class="fk-main">
        <div class="fk-stage">
          <canvas id="fkModel" tabindex="0" aria-label="立面三维模型，拖动旋转，滚轮缩放"></canvas>
          <canvas id="fkLabels" aria-hidden="true"></canvas>
          <div class="fk-tools"><button data-camera="orbit">三维</button><button data-camera="front">正立面</button>
            <button data-camera="plan">俯视</button><span></span><button id="fkNight">夜景</button><button id="fkFit">适配</button></div>
          <div id="fkInfo" class="fk-data"></div>
        </div>
        <div id="fkNote" role="status" aria-live="polite"></div>
      </div>
      <div class="fk-side">
        <div class="fk-title">装配序列<small id="fkSize"></small></div>
        <input id="fkName" aria-label="立面名称" maxlength="42" />
        <div id="fkSequence"></div>
        <div class="fk-pair"><button id="fkNew" aria-pressed="false">选择首件</button><button id="fkReset">重置</button></div>
        <div class="fk-divider"></div>
        <div class="fk-title">墙面与收边<small id="fkFinishLabel">颜色 / 压条</small></div>
        <div class="fk-pair"><select id="fkMaterial" aria-label="墙面材质"></select>
          <input type="color" id="fkColor" title="墙面颜色" aria-label="墙面颜色" />
          <input type="color" id="fkAccent" title="收边颜色" aria-label="收边颜色" /></div>
        <div class="fk-title"><label for="fkCoverage">夜景亮窗</label><output for="fkCoverage" id="fkPercent"></output></div>
        <input id="fkCoverage" type="range" min="0" max="100" step="1" aria-describedby="fkCoverageHelp" />
        <div id="fkCoverageHelp" class="fk-caption">按窗格独立点亮，0% 关闭全部窗景。</div>
        <div class="fk-title">街区定位<small>外包框底部中心</small></div>
        <div class="fk-loc"></div>
        <div class="fk-pair"><button id="fkCenter">移到视图中心</button><button id="fkRotate">旋转 90°</button></div>
      </div>`;
    $('fkPresets').innerHTML=presets.map(e=>'<button data-preset="'+e.id+'">'+e.label+'</button>').join('');
    $('fkFamily').innerHTML='<option value="">全部类别</option>'+Object.entries(families).map(([k,label])=>
      '<option value="'+k+'">'+label+'　'+A.catalog.parts.filter(p=>p.family===k).length+'</option>').join('');
    $('fkFamily').onchange=filterParts;
    $('fkParts').innerHTML=A.catalog.parts.map(p=>'<button data-mount="'+p.id+'" data-family="'+p.family+
      '" title="'+p.label+'" aria-label="接入 '+p.label+'">'+
      '<img loading="lazy" decoding="async" alt="" src="library/kits/metro_facade/previews/'+p.id+'.png">'+
      '<label>'+shortName(p)+'</label></button>').join('');
    for(const image of $('fkParts').querySelectorAll('img')){
      const fallback=()=>{
        if(image.isConnected)image.outerHTML=mini(A.parts.get(image.parentElement.dataset.mount));
      };
      image.onerror=fallback;
      if(image.complete&&!image.naturalWidth)fallback();
    }
    $('fkMaterial').innerHTML=Object.keys(A.finishes).filter(k=>k!=='original').map(k=>'<option value="'+k+'">'+A.finishes[k][0]+'</option>').join('');
    dialog.querySelector('.fk-loc').innerHTML=locations.map((k,i)=>'<label>'+['中心 X · m','中心 Y · m','基底 Z · m','朝向 · °'][i]+
      '<input id="fk-'+k+'" type="number" step="'+(i===3?'1':'.05')+'" /></label>').join('');
    view=new CityView($('fkModel'),$('fkLabels'));
    $('fkBack').onclick=leave;
    dialog.oncancel=e=>{e.preventDefault();if(startNew){startNew=false;status();}else leave();};
    $('fkSave').onclick=save;
    $('fkLive').onclick=()=>trial.active?trial.stop():trial.start(draftId,revision);
    $('fkNew').onclick=()=>{startNew=!startNew;status();};
    $('fkReset').onclick=()=>edit(clone(home));
    $('fkUndo').onclick=()=>historyStep(previous,future);
    $('fkRedo').onclick=()=>historyStep(future,previous);
    dialog.addEventListener('change',()=>{grouping=null;});
    dialog.addEventListener('focusout',()=>{grouping=null;});
    $('fkName').oninput=e=>{remember(e.target);b.name=e.target.value;touch();};
    $('fkMaterial').onchange=e=>{remember();const style=A.finishStyle(e.target.value);b.style.material=style.material;b.style.color=style.color;b.style.accent=style.accent;draw(true);};
    for(const k of ['Color','Accent'])$('fk'+k).oninput=e=>{remember(e.target);b.style[k.toLowerCase()]=e.target.value.toUpperCase();touch();};
    for(const [i,k] of locations.entries())$('fk-'+k).oninput=e=>{
      if(!Number.isFinite(e.target.valueAsNumber))return;
      remember(e.target);
      if(i===3)b.yawDegrees=Math.min(360,Math.max(-360,e.target.valueAsNumber));
      else b.positionCm[i]=Math.round(clamp(e.target.valueAsNumber,-1e4,1e4)*1e5)/1000;
      touch();
    };
    dialog.querySelector('.fk-loc').onchange=sync;
    $('fkCenter').onclick=()=>{remember();b.positionCm=[snap(cam.x),snap(cam.y),b.positionCm[2]];draw();};
    $('fkRotate').onclick=()=>edit({...b,yawDegrees:(b.yawDegrees+630)%360-180});
    $('fkFit').onclick=()=>camera(view.mode);
    $('fkNight').onclick=()=>{view.night=!view.night;view.request();status();};
    $('fkCoverage').oninput=e=>{remember(e.target);b.nightPercent=e.target.valueAsNumber;view.night=true;touch();};
    dialog.addEventListener('click',e=>{
      const btn=e.target.closest('button');
      if(!btn||busy)return;
      const {preset,mount,camera:mode,do:action,idx}=btn.dataset;
      if(mode)camera(mode);
      if(preset){
        const obj=A.examples.get(preset);
        edit({...b,sequence:[...obj.sequence],name:obj.label},false);
      }
      if(mount||action){
        const sequence=[...b.sequence];
        if(mount){
          if(startNew)return edit({...b,sequence:[mount],name:'自定立面'},false);
          const capped=A.parts.get(sequence.at(-1)).ports.length===1;
          if(capped&&A.parts.get(mount).ports.length===1)return message('已经包含末端收口。',true);
          sequence.splice(sequence.length-Number(capped),0,mount);
        }else{
          const i=Number(idx);
          if(action==='remove')sequence.splice(i,1);
          else{const other=i+(action==='up'?-1:1);[sequence[i],sequence[other]]=[sequence[other],sequence[i]];}
        }
        const box=$('fkSequence'),scroll=box.scrollTop;
        edit({...b,sequence});
        box.scrollTop=mount?box.scrollHeight:scroll;
      }
    });
    dialog.addEventListener('keydown',e=>{
      const key=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)&&!e.target.matches('input:not([type=color])')){
        e.preventDefault();e.stopPropagation();$(key==='y'||e.shiftKey?'fkRedo':'fkUndo').click();
      }
    });
    window.addEventListener('pagehide',()=>trial.stop(true));
  }
  function open(c){
    if(pending)return note('上一步仍在等待回执',true);
    if(!view)initialize();
    prior=c&&c.kind===A.kind?c:null;
    id=prior?.id||'facade/'+uid();
    version=draft.versions[id]||0;revision=draft.revision;draftId=draft.draftId;
    const preset=presets[1];
    const loc=prior?[prior.positionCm[0],prior.positionCm[1],prior.elevationCm??prior.positionCm[2]]:[snap(cam.x),snap(cam.y),0];
    if(!prior){
      const bounds=R.scan(arr()).flatMap(x=>R.polygons(x));
      if(bounds.length){
        loc[0]=Math.ceil((Math.max(...bounds.map(x=>x.max[0]))+800)/100)*100;
        loc[2]=bounds[0].min[2];
      }
    }
    b={name:prior?.editorLabel||preset.label,sequence:[...(prior?.cityKit.sequence||preset.sequence)],
       nightPercent:prior?.cityNight??52,
       style:{...(prior?.cityStyle||A.finishStyle('marso'))},positionCm:loc,yawDegrees:prior?.yawDegrees??0};
    home=clone(b);previous=[];busy=false;liveText='';liveError=false;assemblyNote='';startNew=false;
    blockers=R.scan(arr());
    future=[];grouping=null;$('fkFamily').value='';filterParts();
    dialog.showModal();
    for(const el of dialog.querySelectorAll('.fk-side'))el.scrollTop=0;
    draw(true);camera('orbit');$('fkModel').focus({preventScroll:true});
  }
  function edit(next,keepView=true){
    if(busy)return;
    try{
      const shape=A.solve(next.sequence);
      startNew=false;
      remember();
      b=clone(next);draw(true,shape);
      if(!keepView)camera('orbit');
    }catch(e){message(e.message,true);}
  }
  function camera(mode){view.reset(mode,true);status();}
  function sync(){
    $('fkCoverage').value=b.nightPercent;
    $('fkName').value=b.name;
    $('fkMaterial').value=b.style.material;
    const baked=b.style.material==='marso';
    $('fkFinishLabel').textContent=baked?'实例偏色':'颜色 / 压条';
    $('fkAccent').hidden=baked;
    $('fkColor').title=baked?'仅调整本组实例的偏色，白色还原原始贴图':'墙面颜色';
    $('fkColor').value=b.style.color;
    $('fkAccent').value=b.style.accent;
    locations.forEach((k,i)=>$('fk-'+k).value=i===3?b.yawDegrees:metric(b.positionCm[i]));
  }
  function draw(rebuild=false,shape=null){
    sync();
    if(rebuild){
      model=shape||A.solve(b.sequence);
      const box=$('fkSequence');
      box.innerHTML=b.sequence.map((k,i)=>{
        const label=shortName(A.parts.get(k));
        const move=(doIt,tip,symbol,disabled)=>'<button data-do="'+doIt+'" data-idx="'+i+'" aria-label="'+tip+'第 '+(i+1)+
          ' 件" title="'+tip+'" '+(disabled?'disabled':'')+'>'+symbol+'</button>';
        return '<div class="fk-row"><b>'+String(i+1).padStart(2,'0')+'</b><span title="'+label+'">'+label+'</span>'+
          move('up','上移','↑',!i)+move('down','下移','↓',i===b.sequence.length-1)+move('remove','移除','×',b.sequence.length===1)+'</div>';
      }).join('');
      activePreset=presets.find(e=>e.sequence.join('/')===b.sequence.join('/'))?.id;
      for(const button of dialog.querySelectorAll('[data-preset]'))button.setAttribute('aria-pressed',String(button.dataset.preset===activePreset));
      $('fkInfo').textContent=model.sizeCm.map(n=>Number((n/100).toFixed(2))).join(' × ')+' m　 ·　'+b.sequence.length+' 个母件实例';
      $('fkSize').textContent=b.sequence.length+' 件　'+(model.closed?'已闭环':model.ports.length===1?'已收口':'可继续拼接');
      view.load({parts:model.modules,assembly:model}, {...b,anchorId:id,sizeCm:model.sizeCm},[],null,[]);
    }
    touch();
  }
  function touch(){
    item=A.component({...b,id,prior},model);
    dirty=!prior||JSON.stringify(b)!==JSON.stringify(home);
    $('fkPercent').value=b.nightPercent+'%';
    view.nightPercent=b.nightPercent;
    view.style=b.style;view.request();
    const next={...b,anchorId:id,footprints:model.footprints,sizeCm:model.sizeCm,
      params:{groundCm:360,parapetCm:0,floorCm:360,annexFloors:1}};
    const other=R.overlaps(next,blockers);
    assemblyNote=other.length?'与 '+other[0].name+' 等 '+other.length+' 栋建筑的占地重叠。':'';
    status();if(trial.active)trial.send();
  }
  function message(text,bad=false){$('fkNote').textContent=text;$('fkNote').dataset.error=String(bad);}
  function status(){
    if(!dialog.open)return;
    for(const button of dialog.querySelectorAll('[data-camera]'))button.setAttribute('aria-pressed',String(button.dataset.camera===view.mode));
    dialog.querySelector('.fk-stage').classList.toggle('fk-night',view.night);
    $('fkNight').setAttribute('aria-pressed',String(view.night));
    $('fkUndo').disabled=!previous.length||busy;
    $('fkRedo').disabled=!future.length||busy;
    const error=revision!==draft.revision||draftId!==draft.draftId?'草案已变化，请重新打开。':
        prior?.locked?'请先在街区解锁此组。':prior?.generatedBy?'请编辑生成此组的规则。':'';
    $('fkSave').disabled=!!error||busy||!dirty||startNew;
    $('fkNew').setAttribute('aria-pressed',String(startNew));
    $('fkNew').textContent=startNew?'取消选取':'选择首件';
    dialog.classList.toggle('fk-picking',startNew);
    dialog.dataset.first=String(startNew);
    $('fkLive').disabled=!!error||busy||!online;
    $('fkLive').setAttribute('aria-pressed',String(trial.active));
    $('fkLive').textContent=trial.active?'停止试装':'UE 试装';
    message(error||(startNew?'点击母件作为新立面的第一件。原序列可撤销恢复。':'')||assemblyNote||liveText||'接口已对齐。拖动旋转，滚轮缩放，按住 Shift 拖动平移。',
      Boolean(error||assemblyNote||liveError));
  }
  const trial=CityTrial(()=>({ids:prior?[id]:[],building:item}),(text,bad)=>{liveText=text;liveError=bad;status();});
  function leave(){
    if(!busy&&(JSON.stringify(home)===JSON.stringify(b)||confirm('放弃未写入的立面调整？'))){
      trial.stop();dialog.close();
    }
  }
  async function save(){
    if(busy||$('fkSave').disabled)return;
    if(assemblyNote&&!confirm(assemblyNote+'仍要写入草案核对位置吗？'))return;
    busy=true;status();
    try{
      await trial.stop();
      if(draft.revision!==revision||draft.draftId!==draftId)throw Error('草案已更新，请重新进入立面拼装。');
      await patch([item],[],{versions:{[id]:version},draftId,revision,strictRevision:true});
      dialog.close();
      $('level').value='all';select([id]);focusSelection([id]);
      note(item.editorLabel+' · '+b.sequence.length+' 件已写入草案，可预览变化。');
    }catch(e){liveText=e.message;liveError=true;}
    finally{busy=false;if(dialog.open)status();}
  }
  $('facadeOpen').onclick=()=>open(current());
  window.FacadeEditor=Object.freeze({open,status});
})();
