/* 只读显示原草案里的广场、院落、手绘巷道及公园。 */
(function(){
  'use strict';
  const colors={square:'#bf7018',yard:'#167965',lane:'#1d69ab',park:'#687a40',court:'#877441'};
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],dist=(a,b)=>Math.hypot(...sub(a,b));
  const center=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  function trace(ctx,points,stroke,fill,width=1.6,dash=[]){
    if(!points?.length)return;
    ctx.beginPath();ctx.setLineDash(dash);ctx.lineJoin='round';
    points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...screen(p)));
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill('evenodd');}
    ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();ctx.setLineDash([]);
  }
  function label(ctx,point,text,color){
    const [x,y]=screen(point);
    ctx.font='600 12px "Microsoft YaHei UI",sans-serif';
    const w=ctx.measureText(text).width+12;
    ctx.fillStyle=color;ctx.fillRect(x-w/2,y-10,w,20);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(text,x,y);
  }
  const vertices=s=>s.pointsCm||s.polygonCm;
  function anchor(s){
    const p=vertices(s);
    if(s.pointsCm){
      let i=1;
      for(let j=2;j<p.length;j++)if(dist(p[j-1],p[j])>dist(p[i-1],p[i]))i=j;
      return center(p[i-1],p[i]);
    }
    return p.reduce((a,b)=>[a[0]+b[0]/p.length,a[1]+b[1]/p.length],[0,0]);
  }
  function overlay(ctx,list,id,allowed){
    if(!list?.length)return;
    ctx.save();
    for(const s of list){
      const active=s.id===id,open=!allowed||allowed(s),c=open?colors[s.kind]:'#71777e';
      trace(ctx,s.polygonCm,c,c+(active?'55':'28'),active?2.8:1.5,open?[]:[4,3]);
      if(s.pointsCm)trace(ctx,s.pointsCm,c,'',1.25,[6,4]);
      const xs=s.polygonCm.map(p=>p[0]),ys=s.polygonCm.map(p=>p[1]);
      const limit=(Math.max(...xs)-Math.min(...xs))*cam.scale;
      const height=(Math.max(...ys)-Math.min(...ys))*cam.scale;
      if(active||limit>=52&&height>=27||s.kind==='lane'&&height>=52&&limit>=19){
        const text=(open?'':'× ')+s.name, n=Math.min(active?14:11,Math.floor(limit/13));
        const vertical=limit<52&&height>limit;
        if(vertical){
          const [x,y]=screen(anchor(s));
          ctx.save();ctx.translate(x,y);ctx.rotate(-Math.PI/2);ctx.translate(-x,-y);
          label(ctx,anchor(s),text.slice(0,Math.max(3,Math.floor((height-12)/12))),c);
          ctx.restore();
        }else label(ctx,anchor(s),active||text.length<=n?text.slice(0,15):text.slice(0,n-1)+'…',c);
      }
    }
    ctx.restore();
  }
  window.SavedSpaces={overlay};
})();
