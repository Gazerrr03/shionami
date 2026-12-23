/* 中心线图纸只在当前道路会话中存在，点“加入路网”才进入可撤销编辑。 */
(function(){
  'use strict';
  const button=$('streetImport'), box=document.createElement('div');
  box.hidden=true;box.id='rvPanel';button.after(box);
  const field=(key,label,v,step='any',min='-10000',max='10000')=>`<label>${label}<input type="number" id="rv${key}" value="${v}" step="${step}" min="${min}" max="${max}"></label>`;
  const select=(key,label,options)=>`<label>${label}<select id="rv${key}">${Object.entries(options).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label>`;
  box.innerHTML=`<div class="street-title">中心线图纸<small>VECTOR / IN</small></div>
    <input type="file" id="rvFile" hidden accept=".dwg,.dxf,.svg,.3dm,.geojson,.json,.gpx,.kml,.shp,.zip">
    <button id="rvDrop" type="button" class="wide">选择或拖入图纸</button>
    <div class="rv-txt">DWG · DXF · SVG · 3DM · GeoJSON · KML · GPX · SHP / ZIP　≤ 32 MB</div>
    <div id="rvStatus" role="status">仅本机解析。图纸内的块参照请先展开。</div>
    <div id="rvControls" hidden>
      <canvas id="rvLines" aria-label="图纸预览，单击选线，滚轮缩放，拖动平移"></canvas>
      <div class="rv-tools"><button id="rvAll">全选</button><button id="rvNone">清空</button><button id="rvFit">全图</button><small id="rvCount"></small></div>
      <div id="rvLayers"></div>
      <div id="rvMarks" class="rv-txt" hidden></div>
      <details id="rvPicker"><summary>逐条选线</summary><input type="search" id="rvQuery" placeholder="图层、编号或名称"><div id="rvFeatures"></div></details>
      <div class="street-pair">
        ${select('Unit','源单位',{auto:'自动',m:'米',cm:'厘米',mm:'毫米',ft:'英尺',in:'英寸',km:'千米'})}
        ${select('Coordinates','坐标类型',{auto:'自动',local:'平面',geo:'经纬度'})}
        ${select('Origin','对齐点',{center:'所选中心',first:'线起点',source:'原点'})}
        ${field('Yaw','旋转 / °',0)}
        ${field('X','锚点 X / m',0)}${field('Y','锚点 Y / m',0)}
      </div>
      <div class="street-pair"><button id="rvAnchor">取视图中心</button><button id="rvFocus">定位到图纸</button></div>
      <details><summary>比例、标高和横断面</summary><div class="street-pair">
        ${field('Scale','导入比例',1,'any',.000001,1e6)}${field('Z','标高 / m',0)}
        ${field('Snap','吸附 / cm',5,'any',0,500)}${field('Simplify','简化 / cm',10,'any',0,1000)}
        ${field('Width','车行道 / m',8,'any',3,60)}${field('Bike','单侧非机 / m',1.5,'any',0,12)}
        ${field('Walk','单侧人行 / m',3,'any',2,20)}${field('Radius','路口半径 / m',6,'any',0,30)}
      </div></details>
      <div class="street-flags"><label><input type="checkbox" id="rvReplace">替换现有绘制路网</label></div>
      <div id="rvSummary" class="rv-txt"></div>
      <button class="wide main" id="rvAdd">加入路网</button>
    </div>
    <button id="rvClose" class="wide">收起图纸</button>`;
  const cv=$('rvLines'),ct=cv.getContext('2d');
  let source=null,doc=null,selected=new Set(),epoch=0,submitting=false,hot=null,dragging=null,view=null,points=[],preview=null;
  let marks=new Map();
  const markTypes={arrow:'导向箭头',stop:'停止线',zebra:'人行横道',center:'中心标线',edge:'边缘线',lane:'车道线',other:'其他标识'};
  function classify(){
    const api=window.StreetMarkings;
    marks=new Map();
    if(!api||!doc||!api.settings().enabled)return;
    const settings=api.settings(),scale=doc.unitCm*num('Scale');
    for(const f of doc.features){
      const match=api.classifyFeature(f,scale,settings);
      if(match.matched)marks.set(f.id,match);
    }
  }
  const num=id=>{
    const el=$('rv'+id);
    if(!Number.isFinite(el.valueAsNumber)||!el.validity.valid)throw Error(el.parentNode.firstChild.textContent+' 超出范围');
    return el.valueAsNumber;
  };
  function status(s,bad=false){$('rvStatus').textContent=s;$('rvStatus').classList.toggle('rv-error',bad);}
  function lock(value){
    submitting=value;
    for(const el of box.querySelectorAll('input,button,select'))if(el.id!=='rvClose')el.disabled=value;
    if(!value)$('rvAdd').disabled=!selected.size;
  }
  const active=()=>!box.hidden&&StreetCanvas.active;
  const limit=()=>(StreetCanvas.rules()?.district?2400:16)-($('rvReplace').checked?0:StreetCanvas.rules()?.roads.length||0);
  const options=()=>({
    ...source,coordinates:$('rvCoordinates').value,unit:$('rvUnit').value,
    anchorCm:['X','Y','Z'].map(k=>num(k)*100),originMode:$('rvOrigin').value,
    yawDegrees:num('Yaw'),scale:num('Scale'),toleranceCm:num('Snap'),simplifyCm:num('Simplify'),
    widthCm:num('Width')*100,bikeCm:num('Bike')*100,walkCm:num('Walk')*100,radiusCm:num('Radius')*100
  });
  function measure(rows){
    const b=[Infinity,Infinity,-Infinity,-Infinity];
    for(const f of rows)for(const p of f.points)for(let i=0;i<2;i++){b[i]=Math.min(b[i],p[i]);b[i+2]=Math.max(b[i+2],p[i]);}
    return b;
  }
  function fit(){
    const [x,y,X,Y]=measure(doc.features);
    view={x:(x+X)/2,y:(y+Y)/2,s:Math.min((cv.clientWidth-30)/Math.max(X-x,1e-8),(cv.clientHeight-28)/Math.max(Y-y,1e-8))};
  }
  const pixel=([x,y])=>[(x-view.x)*view.s+cv.clientWidth/2,(view.y-y)*view.s+cv.clientHeight/2];
  function draw(){
    if(!active()||!doc||!cv.clientWidth)return;
    if(!view)fit();
    const w=cv.clientWidth,h=cv.clientHeight,k=Math.min(devicePixelRatio,2);
    cv.width=w*k;cv.height=h*k;ct.scale(k,k);points=[];
    for(const f of doc.features){
      const path=new Path2D();
      f.points.forEach((p,i)=>path[i?'lineTo':'moveTo'](...pixel(p)));
      ct.strokeStyle=hot===f.id?'#fff':selected.has(f.id)?'#ffe100':marks.has(f.id)?'#f89a55':'#778286';
      ct.lineWidth=hot===f.id?3:selected.has(f.id)?2:1;ct.stroke(path);
      points.push([f,path]);
    }
    ct.fillStyle='#b6c3c5';ct.font='11px Consolas';ct.fillText('N ↑',8,14);
  }
  function layers(){
    const counts=new Map();
    for(const f of doc.features)if(selected.has(f.id))counts.set(f.layer,1+(counts.get(f.layer)||0));
    const el=$('rvLayers');
    if(el.childElementCount!==doc.layers.length)el.innerHTML=doc.layers.map((l,i)=>`<label><input type="checkbox" data-rvl="${i}"><span title="${esc(l.name)}">${esc(l.name)}</span><b>${l.count}</b></label>`).join('');
    for(const input of el.querySelectorAll('input')){
      const l=doc.layers[+input.dataset.rvl],count=counts.get(l.name)||0;
      input.checked=count===l.count;input.indeterminate=count>0&&!input.checked;
    }
    $('rvCount').textContent=selected.size+' / '+doc.features.length;
    $('rvMarks').hidden=!marks.size;
    if(marks.size){
      const excluded=[...marks.keys()].filter(id=>!selected.has(id)).length;
      $('rvMarks').textContent=`识别到 ${marks.size} 条标线，其中 ${excluded} 条未作为道路导入。可在逐条选线中更改。`;
    }
  }
  function features(){
    if(!doc||!$('rvPicker').open)return;
    const query=$('rvQuery').value.trim().toLowerCase();
    const rows=doc.features.filter(f=>(f.id+' '+f.layer+' '+f.name).toLowerCase().includes(query));
    $('rvFeatures').innerHTML=rows.slice(0,150).map(f=>{
      const guess=marks.get(f.id),tag=guess?' · '+markTypes[guess.type]+' '+Math.round(guess.confidence*100)+'%':'';
      return `<label><input type="checkbox" data-rvf="${f.id}" ${selected.has(f.id)?'checked':''}><span title="${esc(f.layer+' · '+f.name+tag)}">${esc(f.name+tag)}</span><b>${f.id}</b></label>`;
    }).join('')+(rows.length>150?'显示前 150 条，请搜索名称。':'');
  }
  function update(){
    preview=null;paint('plan');
    if(!doc||!active())return;
    layers();features();draw();
    $('rvAdd').disabled=!selected.size||submitting;
    $('rvSummary').textContent='';
    if(!selected.size){status('请勾选图层或在图纸中单击一条中心线。');return;}
    try{
      const o=options(),rows=doc.features.filter(f=>selected.has(f.id));
      const [x,y,X,Y]=measure(rows),origin=o.originMode==='first'?rows[0].points[0]:o.originMode==='source'?[0,0]:[(x+X)/2,(y+Y)/2];
      const scale=o.scale*doc.unitCm,angle=o.yawDegrees*Math.PI/180,u=scale*Math.cos(angle),v=scale*Math.sin(angle);
      const pos=([a,b])=>[o.anchorCm[0]+u*(a-origin[0])-v*(b-origin[1]),o.anchorCm[1]+u*(b-origin[1])+v*(a-origin[0])];
      const projected=rows.map(f=>({points:f.points.map(pos)})),[a,b,A,B]=measure(projected);
      const m=z=>Number((z/100).toFixed(2));
      preview={paths:projected,anchor:o.anchorCm};
      status([source.name,doc.unit+' · '+m(A-a)+' × '+m(B-b)+' m',...doc.warnings].join('　'));
      $('rvAdd').disabled=submitting||limit()<=0;
      $('rvSummary').textContent=`可用 ${limit()} 段　·　青色虚线为定位预览。加入后可继续调弯、撤销或改宽度。`;
    }catch(e){status(e.message,true);$('rvAdd').disabled=true;}
  }
  function overlay(ctx){
    if(!active()||!preview)return;
    ctx.save();ctx.lineWidth=2.5;ctx.setLineDash([7,4]);ctx.strokeStyle='#008d98';ctx.beginPath();
    for(const row of preview.paths)row.points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...screen(p)));
    ctx.stroke();const [x,y]=screen(preview.anchor);ctx.fillStyle='#008d98';ctx.fillRect(x-4,y-4,8,8);ctx.restore();
  }
  async function inspect(restore=false){
    if(!source)return;
    const version=++epoch;lock(true);status('读取图层和中心线…');preview=null;paint('plan');
    try{
      const d=await api('road-vector',{...source,action:'inspect',coordinates:$('rvCoordinates').value,unit:$('rvUnit').value});
      if(version!==epoch||!active())return;
      doc=d;view=hot=null;
      $('rvControls').hidden=false;$('rvLayers').replaceChildren();
      const known=marks;
      classify();
      selected=new Set(d.features.filter(f=>restore&&known.has(f.id)===marks.has(f.id)?selected.has(f.id):!marks.has(f.id)).map(f=>f.id));
      lock(false);update();if(!restore&&preview)focusDrawing();
    }catch(e){if(version===epoch){doc=null;lock(false);$('rvAdd').disabled=true;status(e.message,true);}}
  }
  async function choose(file){
    if(!file||submitting)return;
    const version=++epoch;doc=source=preview=null;selected.clear();paint('plan');$('rvControls').hidden=true;
    if(!file.size||file.size>32*1024**2){status('请选择非空图纸，大小不超过 32 MB。',true);return;}
    lock(true);status('读取 '+file.name);
    try{
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(Error('无法读取图纸。'));reader.readAsDataURL(file);
      });
      if(version!==epoch)return;
      source={name:file.name,file:data};
      $('rvDrop').textContent='更换图纸';$('rvQuery').value='';$('rvUnit').value=$('rvCoordinates').value='auto';
      await inspect();
    }catch(e){if(version===epoch){lock(false);status(e.message,true);}}
  }
  function anchor(){for(const key of ['X','Y'])$('rv'+key).value=Math.round(cam[key.toLowerCase()])/100;update();}
  function focusDrawing(){
    if(!preview||!plan.clientWidth)return;
    const [a,b,A,B]=measure(preview.paths);
    cam.x=(a+A)/2;cam.y=(b+B)/2;
    cam.scale=Math.max(.0001,Math.min(1.4,plan.clientWidth*.82/Math.max(A-a,1),plan.clientHeight*.77/Math.max(B-b,1)));
    paint('plan');
  }
  function open(){
    if(!StreetCanvas.active)return;
    if(!box.hidden){close();return;}
    box.hidden=false;button.setAttribute('aria-expanded','true');anchor();
    $('siteInspector').scrollTop=0;
  }
  function close(){
    ++epoch;box.hidden=true;button.setAttribute('aria-expanded','false');
    doc=preview=source=view=hot=dragging=null;points=[];selected.clear();lock(false);$('rvControls').hidden=true;
    $('rvReplace').checked=false;$('rvDrop').textContent='选择或拖入图纸';$('rvFile').value='';
    status('仅本机解析。图纸内的块参照请先展开。');paint('plan');
  }
  $('rvAdd').onclick=async()=>{
    if(!doc||!selected.size||submitting)return;
    const version=++epoch,replace=$('rvReplace').checked,snapshot=JSON.stringify(StreetCanvas.rules());
    lock(true);status('合并相接线段，试算道路和路口…');
    try{
      const data=await api('road-vector',{...options(),action:'build',ids:[...selected],limit:limit()});
      if(version!==epoch||!active())return;
      if(snapshot!==JSON.stringify(StreetCanvas.rules()))throw Error('当前路网已变化，请核对锚点与余量，再次加入。');
      if(data.overLimit)throw Error(data.warnings.at(-1));
      const added=StreetCanvas.importRoads(data.roads,{replace});
      if(!added){lock(false);update();return;}
      close();note(`已加入 ${added.added} 段，已联动主平面和三维白模。核对路口后写入草案。`);
    }catch(e){if(version===epoch){lock(false);status(e.message,true);}}
  };
  $('rvFile').onchange=e=>{choose(e.target.files[0]);e.target.value='';};
  const drop=$('rvDrop');drop.onclick=()=>$('rvFile').click();
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('rv-hover');};
  drop.ondragleave=()=>drop.classList.remove('rv-hover');
  drop.ondrop=e=>{e.preventDefault();drop.ondragleave();choose(e.dataTransfer.files[0]);};
  $('rvClose').onclick=close;$('rvAnchor').onclick=anchor;$('rvFocus').onclick=focusDrawing;
  $('rvAll').onclick=()=>{selected=new Set(doc.features.map(f=>f.id));update();};
  $('rvNone').onclick=()=>{selected.clear();update();};
  $('rvFit').onclick=()=>{fit();draw();};
  $('rvPicker').ontoggle=features;$('rvQuery').oninput=features;
  $('rvControls').onchange=e=>{
    const el=e.target;if(!source||submitting)return;
    if(['rvUnit','rvCoordinates'].includes(el.id)){inspect(true);return;}
    if(!doc)return;
    if(el.id==='rvScale'&&el.validity.valid&&el.value){
      const before=marks;classify();
      for(const key of before.keys())if(!marks.has(key))selected.add(key);
      for(const key of marks.keys())if(!before.has(key))selected.delete(key);
    }
    if(el.dataset.rvl){
      const name=doc.layers[+el.dataset.rvl].name;
      for(const f of doc.features)if(f.layer===name)selected[el.checked?'add':'delete'](f.id);
    }
    if(el.dataset.rvf)selected[el.checked?'add':'delete'](el.dataset.rvf);
    update();
  };
  $('rvControls').oninput=e=>{if(e.target.type==='number')update();};
  function pick(e){
    if(!doc||submitting)return null;
    ct.lineWidth=9;let id=null;
    for(const [f,path] of points)if(ct.isPointInStroke(path,e.offsetX*cv.width/cv.clientWidth,e.offsetY*cv.height/cv.clientHeight))id=f.id;
    return id;
  }
  cv.onpointerdown=e=>{if(doc&&!submitting){dragging={x:e.clientX,y:e.clientY,v:{...view}};cv.setPointerCapture(e.pointerId);}};
  cv.onpointermove=e=>{
    if(dragging){const {v,x,y}=dragging;view={x:v.x-(e.clientX-x)/v.s,y:v.y+(e.clientY-y)/v.s,s:v.s};draw();return;}
    const row=pick(e);if(row!==hot){hot=row;draw();}
  };
  cv.onpointerleave=()=>{hot=null;draw();};
  cv.onpointerup=e=>{
    if(!dragging)return;
    const {x,y}=dragging;dragging=null;
    if(Math.hypot(e.clientX-x,e.clientY-y)>4)return;
    const id=pick(e);if(id){selected[selected.has(id)?'delete':'add'](id);update();}
  };
  cv.onpointercancel=()=>{dragging=null;};
  cv.onwheel=e=>{
    if(!view||submitting)return;e.preventDefault();
    const t=view.s,k=Math.min(1e8,Math.max(1e-13,t*(e.deltaY>0?.8:1.25)));
    view.x+=(e.offsetX-cv.clientWidth/2)*(1/t-1/k);view.y-=(e.offsetY-cv.clientHeight/2)*(1/t-1/k);
    view.s=k;draw();
  };
  new ResizeObserver(draw).observe(cv);
  new MutationObserver(()=>{if($('roads').hidden&&!box.hidden)close();}).observe($('roads'),{attributes:true,attributeFilter:['hidden']});
  window.RoadImport=Object.freeze({open,close,overlay});
})();
