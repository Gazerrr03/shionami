/* 在主平面图上将一次鼠标/压感笔采样转换为可再次编辑的三次贝塞尔街段。
 * 先按弧长重采样，消除鼠标移动速度的影响，所有容差均以世界厘米度量。 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(root)root.StreetStroke=api;
  if(typeof module!=='undefined' && module.exports)module.exports=api;
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const delta=(a,b)=>[b[0]-a[0],b[1]-a[1]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const add=(p,u,s)=>[p[0]+u[0]*s,p[1]+u[1]*s,p[2]];
  const norm=v=>{const l=Math.hypot(...v)||1;return [v[0]/l,v[1]/l];};
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  function resample(points,width){
    const p=[points[0]],s=[0];
    for(let i=1;i<points.length;i++){
      const d=dist(p.at(-1),points[i]);
      if(d<.01)continue;
      p.push(points[i]);s.push(s.at(-1)+d);
    }
    const length=s.at(-1);
    if(length<400)return [];
    const n=clamp(Math.ceil(length/clamp(width*.075,40,180)),8,256),samples=[p[0]];
    for(let i=1,j=1;i<n;i++){
      const at=length*i/n;
      while(j<s.length-1&&s[j]<at)j++;
      samples.push(add(p[j-1],delta(p[j-1],p[j]),(at-s[j-1])/(s[j]-s[j-1])));
    }
    samples.push(p.at(-1));
    return samples;
  }
  function smooth(pts,width,factor){
    const n=pts.length-1;
    const step=pts.slice(1).reduce((s,p,i)=>s+dist(pts[i],p),0)/n;
    const r=clamp(Math.round(factor*width/step),1,Math.min(36,Math.floor(n/3)));
    return pts.map((p,i)=>{
      const k=Math.min(r,i,n-i);
      if(!k)return p;
      const sum=[0,0];
      for(let j=-k;j<=k;j++){
        const w=k+1-Math.abs(j);
        sum[0]+=pts[i+j][0]*w;sum[1]+=pts[i+j][1]*w;
      }
      return [...sum.map(v=>v/((k+1)**2)),p[2]];
    });
  }
  function bendOK(seg,width){
    const {a,c1,c2,b}=seg;
    if(!c1)return true;
    const d=[delta(a,c1),delta(c1,c2),delta(c2,b)];
    for(let i=0;i<=32;i++){
      const t=i/32,s=1-t;
      const v=[0,1].map(k=>3*(s*s*d[0][k]+2*s*t*d[1][k]+t*t*d[2][k]));
      const acc=[0,1].map(k=>6*(s*(d[1][k]-d[0][k])+t*(d[2][k]-d[1][k])));
      const speed=Math.hypot(...v);
      if(speed<20 || Math.abs(cross(v,acc))*width*.56>speed**3)return false;
    }
    return true;
  }
  function fitCurve(pts,width,limit,tolerance){
    const n=pts.length-1,s=[0];
    for(let i=1;i<=n;i++)s.push(s.at(-1)+dist(pts[i-1],pts[i]));
    const r=clamp(Math.round(.28*width*n/s[n]),1,Math.ceil(n/6));
    const tangent=pts.map((_,i)=>norm(delta(pts[Math.max(0,i-r)],pts[Math.min(n,i+r)])));
    function solve(i,j){
      const a=pts[i],b=pts[j],chord=dist(a,b),u=tangent[i],v=tangent[j];
      const l=Math.max(s[j]-s[i],.0001);
      let aa=0,ab=0,bb=0,ax=0,bx=0;
      const samples=[];
      for(let k=i+1;k<j;k++){
        const t=(s[k]-s[i])/l,f=1-t,x=3*f*f*t,y=-3*f*t*t;
        const d=delta(add(a,delta(a,b),t*t*(3-2*t)),pts[k]);
        aa+=x*x;ab+=x*y*dot(u,v);bb+=y*y;
        ax+=x*dot(d,u);bx+=y*dot(d,v);
        samples.push({k,x,y,d});
      }
      const det=aa*bb-ab*ab;
      const natural=l/3;
      const first=det>1e-6?clamp((ax*bb-bx*ab)/det,l*.16,l*.58):natural;
      const last=det>1e-6?clamp((bx*aa-ax*ab)/det,l*.16,l*.58):natural;
      let best;
      for(const f of [1,.55,0]){
        const left=first*f+natural*(1-f),right=last*f+natural*(1-f);
        const road={a,b,c1:add(a,u,left),c2:add(b,v,-right)};
        const ok=chord>=400 && bendOK(road,width);
        let error=0,split=0,rank=0;
        for(const {k,x,y,d} of samples){
          const e=Math.hypot(d[0]-x*u[0]*left-y*v[0]*right,d[1]-x*u[1]*left-y*v[1]*right);
          error=Math.max(error,e);
          if(e>rank && dist(a,pts[k])>=Math.max(420,width*.55) && dist(pts[k],b)>=Math.max(420,width*.55)){
            rank=e;split=k;
          }
        }
        if(!best||ok&&!best.ok||ok===best.ok&&error<best.error)best={i,j,road,error,split,ok};
      }
      return best;
    }
    const spans=[solve(0,n)];
    while(spans.length<limit){
      let pick=-1,score=0;
      spans.forEach((span,i)=>{
        if(!span.split||span.error<=tolerance&&span.ok)return;
        const rank=span.error+(span.ok?0:width);
        if(rank>score){score=rank;pick=i;}
      });
      if(pick<0)break;
      const {i,j,split}=spans[pick];
      spans.splice(pick,1,solve(i,split),solve(split,j));
    }
    return spans;
  }
  function fit(points,{widthCm=1700,limit=16,preview=false}={}){
    if(limit<=0){
      if(preview)return [];
      throw Error('街段数量已满，请先删除不需要的街段。');
    }
    if(!points || points.length<2)return [];
    const pts=resample(points,widthCm);
    if(!pts.length)return [];
    const a=pts[0],b=pts.at(-1),d=delta(a,b),len=dist(a,b);
    const tolerance=clamp(widthCm*.06,36,180);
    if(len>=400&&pts.every(p=>Math.abs(cross(d,delta(a,p)))<=len*tolerance*.5 &&
      dot(d,delta(a,p))>=-len*5 && dot(d,delta(b,p))<=len*5))return [{a,b}];
    let best,rank=Infinity;
    for(const radius of [.34,.53,.8,1.12]){
      const curves=fitCurve(smooth(pts,widthCm,radius),widthCm,limit,tolerance);
      const score=Math.max(...curves.map(c=>c.error+(c.ok?0:widthCm*10)));
      if(score<rank){rank=score;best=curves;}
      if(score<=tolerance*1.4)break;
      if(preview&&radius>=.53)break;
    }
    if(!preview){
      if(best.some(c=>!c.ok))throw Error('这笔转弯太急，请放大弯道，或减小道路宽度。');
      if(rank>Math.max(2*tolerance,widthCm*.23))throw Error('这笔弯道太多，请分成两笔或减少已有街段。');
    }
    return best.filter(c=>dist(c.road.a,c.road.b)>=400).map(c=>c.road);
  }
  return Object.freeze({fit});
});
