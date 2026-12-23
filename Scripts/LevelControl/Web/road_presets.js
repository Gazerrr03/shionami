/* 社区模板只生成可编辑的中心线，预览、路口和围合地块都交给道路求解器。 */
(function(){
  'use strict';
  const rectangle=(x,y)=>[[-x,-y,x,-y],[x,-y,x,y],[x,y,-x,y],[-x,y,-x,-y]];
  const patterns={
    grid:{title:'方格街区',parts:[...rectangle(112,94),[-112,0,112,0],[0,-94,0,94]]},
    square:{title:'广场环路',parts:[...rectangle(136,122),...rectangle(38,32),
      [-136,0,-38,0],[38,0,136,0],[0,-122,0,-32],[0,32,0,122]]},
    fish:{title:'鱼骨支路',parts:[...rectangle(153,94),[-153,0,153,0],
      [-63,-94,-63,0],[39,-94,39,0],[-39,0,-39,94],[63,0,63,94]]}
  };
  const panel=document.createElement('section');
  panel.id='roadPresets';
  panel.innerHTML='<h3 class="railHead">路网预设<small>社区</small></h3><div>'+
    Object.entries(patterns).map(([id,t])=>'<button data-net="'+id+'" aria-pressed="false"><svg viewBox="-168 -132 336 264" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="11" d="'+
      t.parts.map(([x,y,a,b])=>'M'+x+' '+y+'L'+a+' '+b).join('')+'"/></svg>'+t.title+'</button>').join('')+
    '</div><button id="rpPlace" class="wide" hidden>放在视图中心</button>';
  $('bpRoadActions').before(panel);
  const fields=document.createElement('section');
  fields.id='rpParams';fields.hidden=true;
  fields.innerHTML='<h3 class="railHead" id="rpName"></h3><label>尺寸比例<select id="rpScale"><option value=".75">75%</option><option value="1" selected>100%</option><option value="1.25">125%</option><option value="1.5">150%</option></select></label>'+
    '<label>旋转角度<input type="number" min="-180" max="180" step="1" id="rpAngle" value="0"></label><p id="rpSize"></p><p>在图上点击中心点放置，Esc 取消。添加后可逐段编辑。</p>';
  $('roads').prepend(fields);
  let current='',pos;
  function cancel(){
    if(!current)return false;
    current='';fields.hidden=$('rpPlace').hidden=true;
    panel.querySelectorAll('[data-net]').forEach(b=>b.setAttribute('aria-pressed','false'));
    return true;
  }
  function roads(p){
    const k=+$('rpScale').value*100,ang=+$('rpAngle').value*Math.PI/180;
    return generate(current,p.map(snap),k/100,ang*180/Math.PI,StreetCanvas.presetBase());
  }
  function generate(current,p,scale,degrees,{style,z}){
    const k=scale*100,ang=degrees*Math.PI/180,c=Math.cos(ang),s=Math.sin(ang);
    const point=(x,y)=>[p[0]+k*(x*c-y*s),p[1]+k*(y*c+x*s),z];
    const tag=crypto.randomUUID().slice(0,8);
    return patterns[current].parts.map(([x,y,a,b],i)=>({
      id:(current==='square'&&i>=4&&i<8?'sqpark_':'net_')+tag+'_'+i,
      ...Object.fromEntries(['widthCm','bikeCm','walkCm','depthCm','frontCm'].filter(f=>Number.isFinite(style?.[f])).map(f=>[f,style[f]])),
      a:point(x,y),b:point(a,b)
    }));
  }
  function update(){
    if(!current)return;
    const {title,parts}=patterns[current],k=+$('rpScale').value;
    $('rpName').textContent=title+' · '+parts.length+' 段';
    $('rpSize').textContent=[0,1].map(i=>Math.round(Math.abs(parts[0][i])*2*k)).join(' × ')+' 米';
    paint();
  }
  fields.oninput=update;
  panel.onclick=e=>{
    const id=e.target.closest('[data-net]')?.dataset.net;
    if(!id)return;
    if(current===id){cancel();paint();return;}
    StreetCanvas.finish();current=id;pos=StreetCanvas.presetBase().center;
    fields.hidden=$('rpPlace').hidden=false;
    panel.querySelectorAll('[data-net]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.net===id)));
    $('siteInspector').scrollTop=0;update();
  };
  function place(p){
    if(!current)return false;
    try{
      if(!$('rpAngle').checkValidity())throw Error('旋转角度请填 -180 到 180 之间的整数。');
      const title=patterns[current].title;
      const result=StreetCanvas.importRoads(roads(p));
      if(result){StreetCanvas.draw();note(title+' · 已添加 '+result.added+' 段。可继续画路或直接排楼。');}
    }catch(e){note(e.message,true);}
    return true;
  }
  $('rpPlace').onclick=()=>place(StreetCanvas.presetBase().center);
  function overlay(ctx){
    if(!current)return;
    ctx.beginPath();
    for(const {a,b} of roads(pos)){ctx.moveTo(...screen(a));ctx.lineTo(...screen(b));}
    ctx.setLineDash([]);ctx.strokeStyle='#161715';ctx.lineWidth=5;ctx.stroke();
    ctx.setLineDash([7,4]);ctx.strokeStyle='#ffe000';ctx.lineWidth=3;ctx.stroke();
  }
  window.RoadPresets={generate,place,overlay,cancel,hover(p){if(!current)return false;pos=p;paint();return true;}};
})();