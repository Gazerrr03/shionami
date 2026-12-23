/* 关卡策划标注和三维落点。区域只持有边界，执行时从当前草案重新解析宿主。 */
(function(){
  'use strict';
  let marks={version:0,items:[]}, drawing=null, busy=false, compare=false, stroke=null;
  const currentMark=()=>marks.items.find(row=>row.id===$('regionList').value);
  const inDraw=()=>document.body.dataset.work==='draw';
  const z0=()=>cam.modelZ??($('level').value==='1'?170:350);
  const status=text=>{$('regionStatus').textContent=text;};
  const setView=k=>document.querySelector('#modes [data-mode="'+k+'"]').click();
  const safe=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(report);
  const readBounds=()=>({low:+$('markLow').value,high:+$('markHigh').value});
  const selectedStyle=()=>LevelStyle.context().scene;
  const nameFor=type=>type==='area'?'区域':'路线';
  const surfaceCache=new WeakMap(),loading=new WeakSet();

  function surfaces(items){
    if(compare||!online)return items;
    const layers=[],request=[];
    for(const c of items){
      if(!c.levelFinish||!visible(c))continue;
      const parts=surfaceCache.get(c);
      if(parts)layers.push(...parts);
      else if(!loading.has(c)&&request.length<12){loading.add(c);request.push(c);}
    }
    if(request.length)api('level-finish',{items:request}).then(({items,missing})=>{
      for(const c of request)surfaceCache.set(c,items.filter(x=>x.levelHost===c.id));
      if(missing?.length)status('缺件，保留白盒 · '+missing[0].join(' · '));
      paint();
    }).catch(e=>{for(const c of request)loading.delete(c);report(e);});
    return items.concat(layers);
  }
  function screen3(canvas,[x,y,z]){
    const cs=Math.cos(cam.az),sn=Math.sin(cam.az),scale=.79*cam.scale*cam.zoom;
    x-=cam.x;y-=cam.y;
    return [canvas.clientWidth/2+(cs*x-sn*y)*scale,
      canvas.clientHeight/2-((sn*x+cs*y)*Math.sin(cam.tilt)+(z-z0())*Math.cos(cam.tilt))*scale];
  }
  function basePoint(canvas,e,z){
    const scale=.79*cam.scale*cam.zoom,cs=Math.cos(cam.az),sn=Math.sin(cam.az);
    const u=(e.offsetX-canvas.clientWidth/2)/scale;
    const v=((canvas.clientHeight/2-e.offsetY)/scale-(z-z0())*Math.cos(cam.tilt))/Math.sin(cam.tilt);
    return [snap(cam.x+cs*u+sn*v),snap(cam.y-sn*u+cs*v),z];
  }
  function drawMarks(ctx,project){
    const active=currentMark();
    for(const row of [...marks.items,...(drawing?[drawing]:[])]){
      if(!row.points.length)continue;
      const area=row.type==='area',accent=row===active||row===drawing;
      const pts=row.points.map(project);
      ctx.save();
      ctx.lineWidth=accent?3:2;ctx.strokeStyle=area?'#171b20':'#ecaa00';
      ctx.fillStyle=accent?'rgba(255,217,0,.15)':'rgba(245,196,0,.06)';
      ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      if(area&&row!==drawing){ctx.closePath();ctx.fill();ctx.setLineDash([7,4]);}
      ctx.stroke();ctx.setLineDash([]);
      ctx.font='bold 12px "Microsoft YaHei",sans-serif';
      for(const [i,[x,y]] of pts.entries()){
        ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fillStyle='#ffdb00';ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#171b20';ctx.stroke();
        if(!i||!area&&i===pts.length-1){
          const t=i?'终点':row.name;
          ctx.fillStyle='#171b20';ctx.fillRect(x+7,y-23,ctx.measureText(t).width+16,21);
          ctx.fillStyle='#ffdb00';ctx.fillText(t,x+15,y-8);
        }
      }
      ctx.restore();
    }
  }
  const overlays=new Map();
  for(const canvas of [model,white]){
    const layer=document.createElement('canvas');
    layer.className='regionOverlay';canvas.parentElement.append(layer);overlays.set(canvas,layer);
    canvas.addEventListener('pointerdown',e=>{
      if(!inDraw()||!LevelTools.placing(tool)||pending||e.button!==0||e.altKey||e.shiftKey||drag)return;
      e.stopImmediatePropagation();
      const a=basePoint(canvas,e,LevelTools.base());
      drag=stroke={type:'blockout',a,b:a,kind:tool,canvas};
      canvas.setPointerCapture(e.pointerId);paint();
    },true);
    canvas.addEventListener('pointermove',e=>{
      if(!stroke||stroke.canvas!==canvas)return;
      e.stopImmediatePropagation();stroke.b=basePoint(canvas,e,stroke.a[2]);paint();
    },true);
    canvas.addEventListener('pointerup',e=>{
      if(!stroke||stroke.canvas!==canvas)return;
      e.stopImmediatePropagation();
      const d=stroke;drag=stroke=null;d.b=basePoint(canvas,e,d.a[2]);paint();
      const c=LevelTools.shape(d);
      if(!c)return note('拖出有长宽的范围，或单击放置默认尺寸。',true);
      c.id=d.kind+'/'+uid();
      patch([c]).then(()=>{choose('pick');select([c.id]);}).catch(report);
    },true);
    for(const name of ['pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>{
      if(stroke?.canvas===canvas){drag=stroke=null;paint();}
    });
  }

  function render(){
    if(!inDraw()&&drawing)cancel();
    for(const [canvas,layer] of overlays){
      layer.hidden=!inDraw()||(!drawing&&!stroke&&!marks.items.length);
      if(layer.hidden||!canvas.clientWidth)continue;
      layer.width=canvas.clientWidth;layer.height=canvas.clientHeight;
      const ctx=layer.getContext('2d'),project=p=>screen3(canvas,p);
      drawMarks(ctx,project);
      if(!stroke)continue;
      const c=LevelTools.shape(stroke);
      if(!c)continue;
      const [l,w,h]=size(c);
      const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
      const ring=dz=>corners.map(([x,y])=>project(world(c,x*l/2,y*w/2,dz)));
      const a=ring(0),b=ring(h);
      ctx.lineWidth=2;ctx.strokeStyle='#ad7700';ctx.fillStyle='rgba(255,215,0,.34)';
      for(const pts of [a,b]){
        ctx.beginPath();for(const p of pts)ctx.lineTo(...p);ctx.closePath();ctx.fill();ctx.stroke();
      }
      a.forEach((p,i)=>{ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...b[i]);ctx.stroke();});
      ctx.fillStyle='#171b20';ctx.font='bold 13px sans-serif';ctx.fillText([l,w,h].map(Math.round).join(' × ')+' cm',...b[1]);
    }
  }
  function show(){
    const row=drawing||currentMark(),area=row?.type==='area';
    $('markLive').hidden=!drawing;$('markParams').hidden=!row;
    $('markDelete').disabled=!!drawing||!row;$('markSelect').disabled=!!drawing||!area;
    $('regionList').disabled=!!drawing;
    for(const id of ['markLow','markHigh'])$(id).parentNode.hidden=!area;
    $('markUpdate').hidden=!area||!!drawing;
    if(!row)return paint();
    if(!drawing){$('markLow').value=row.low;$('markHigh').value=row.high;}
    const pts=row.points;
    let sum=0,delta=0;
    for(let i=0;i<pts.length;i++){
      const p=pts[i],q=pts[(i+1)%pts.length];
      if(area)sum+=p[0]*q[1]-p[1]*q[0];
      else if(i){sum+=Math.hypot(...p.map((x,j)=>x-pts[i-1][j]));delta+=p[2]-pts[i-1][2];}
    }
    $('markTip').textContent=pts.length+' 个点 · 回车或右键完成 · Esc 取消';
    $('markInfo').textContent=row.name+'　'+(area?(Math.abs(sum)/20000).toFixed(1)+' ㎡':(sum/100).toFixed(1)+' m · 高差 '+Math.round(delta)+' cm');
    if(!area&&!drawing&&pts.length>1){
      const fail=pts.slice(1).findIndex((p,i)=>!LevelTools.route(pts[i],p).ok);
      $('markInfo').textContent+=fail<0?' · 分段可达':' · 第 '+(fail+1)+' 段需检查';
    }
    paint();
  }
  function list(id=''){
    $('regionList').replaceChildren(new Option('当前选择',''),...marks.items.map(r=>new Option(r.name,r.id)));
    $('regionList').value=id;show();
  }
  async function storeRows(items,id=''){
    if(busy)return;
    busy=true;
    try{
      const data={version:marks.version,items};
      if(online)marks=await api('level-marks',data);
      else {marks={...data,version:marks.version+1};localStorage.setItem('ll-file-marks',JSON.stringify(marks));}
      drawing=null;list(id);note('本关卡标注已保存。');
    }finally{busy=false;}
  }
  function begin(type){
    if(pending||drag||busy||drawing)return;
    choose('pick');setView('plan');
    const low=LevelTools.base();
    $('markLow').value=low-50;$('markHigh').value=low+400;
    const name=nameFor(type)+' '+(1+marks.items.filter(r=>r.type===type).length);
    drawing={id:crypto.randomUUID(),name,type,points:[]};
    show();note('单击添加顶点 · 回车或右键完成 · Esc 取消');
  }
  function cancel(){drawing=null;show();}
  const finish=safe(async()=>{
    if(!drawing||busy)return;
    if(drawing.points.length<(drawing.type==='area'?3:2))return note('路线至少两点，区域至少三点。',true);
    await storeRows([...marks.items,{...drawing,...readBounds()}],drawing.id);
  });
  plan.addEventListener('pointerdown',e=>{
    if(!drawing||e.altKey||e.button===1)return;
    e.stopImmediatePropagation();e.preventDefault();
    if(e.button===2){finish();return;}
    if(busy||drawing.points.length>=128)return;
    const p=pos(e).map(snap);
    if(drawing.points.at(-1)?.slice(0,2).every((x,i)=>x===p[i]))return;
    p.push(drawing.type==='route'?(LevelTools.levels(p)[0]??LevelTools.base()):LevelTools.base());
    drawing.points.push(p);show();
  },true);
  plan.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('keydown',e=>{
    if(!drawing||!['Enter','Escape','Backspace'].includes(e.key)||e.target.matches('input,textarea'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape')cancel();else if(e.key==='Enter')finish();else{drawing.points.pop();show();}
  },true);
  $('markPath').onclick=()=>begin('route');$('markArea').onclick=()=>begin('area');
  $('markDone').onclick=finish;$('markCancel').onclick=cancel;
  $('regionList').onchange=show;
  $('markUpdate').onclick=safe(()=>storeRows(marks.items.map(r=>r===currentMark()?{...r,...readBounds()}:r),currentMark().id));
  $('markDelete').onclick=safe(()=>storeRows(marks.items.filter(r=>r!==currentMark())));
  async function proposal(style,area,ids=selection){
    if(!online)throw Error('请通过 Start-Whitebox 打开工作台。');
    return api('level-assembly',{draftId:draft.draftId,revision:draft.revision,area,marksVersion:marks.version,ids,style});
  }
  const areaId=()=>currentMark()?.type==='area'?currentMark().id:null;
  $('markSelect').onclick=safe(async()=>{
    const data=await proposal('default',areaId());select(data.ids);status('完整包含 '+data.ids.length+' 个白盒。');
  });
  function detail(){
    if(!white.clientWidth){$('whiteQuality').value='detail';CityWhite.layout();}
    setView('model');
  }
  async function apply(clear){
    if(pending||busy||drawing)return;
    const style=clear?'default':selectedStyle();
    if(!clear&&style==='default')return status('请先选择场景风格，如山谷遗迹。');
    const base={draftId:draft.draftId,revision:draft.revision,strictRevision:true};
    busy=true;
    try{
      const result=await proposal(style,areaId());
      const protectedText=result.missing.length?' · 保留 '+result.missing.length+' 项，'+result.missing[0].join(' · '):'';
      if(!result.put.length)return status('没有需要更新的构件'+protectedText);
      await patch(result.put,[],base);
      compare=false;$('regionCompare').textContent='对照白盒';
      if(!clear)detail();
      status((clear?'还原 ':'装配 ')+result.put.length+' 个白盒 · '+result.count+' 件饰面 · 原碰撞保留'+protectedText);
    }finally{busy=false;}
  }
  $('regionApply').onclick=safe(()=>apply(false));$('regionClear').onclick=safe(()=>apply(true));
  $('regionCompare').onclick=()=>{compare=!compare;$('regionCompare').textContent=compare?'查看深化':'对照白盒';detail();paint();};
  window.LevelRegions={render,surfaces,proposal,plan:ctx=>{if(inDraw())drawMarks(ctx,screen);},
    context:()=>({version:marks.version,current:currentMark()?.id,items:marks.items})};
  safe(async()=>{marks=(online?await api('level-marks'):JSON.parse(localStorage.getItem('ll-file-marks')))||marks;list();})();
})();
