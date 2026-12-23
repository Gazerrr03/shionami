/* Landscape 的世界高程与铺装裁剪。厘米坐标，X 增长最快。可离线复用和测试。 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SiteTerrain=api;
})(globalThis,function(){
  'use strict';
  const DECK=9,EPS=1e-7;
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const cross=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
  function field(t){
    if(!t)return null;
    const {cols:n,rows:m,stepCm:d,heightsCm:h,originCm:[x,y]}=t;
    if(n<2||m<2||!(d>0)||h.length!==n*m||n*m>505*505)throw Error('地形网格无效。');
    const z=Float64Array.from(h);
    for(const [i,v] of t.gradedCm||[])z[i]=v;
    let lo=Infinity,hi=-Infinity;
    for(const v of z){lo=Math.min(lo,v);hi=Math.max(hi,v);}
    function sample(px,py){
      let u=clamp((px-x)/d,0,n-1),v=clamp((py-y)/d,0,m-1);
      const i=Math.min(n-2,Math.floor(u)),j=Math.min(m-2,Math.floor(v)),k=j*n+i;
      u-=i;v-=j;
      return u<v?(1-v)*z[k]+(v-u)*z[k+n]+u*z[k+n+1]:(1-u)*z[k]+(u-v)*z[k+1]+v*z[k+n+1];
    }
    const contains=(a,b)=>a>=x-EPS&&b>=y-EPS&&a<=x+(n-1)*d+EPS&&b<=y+(m-1)*d+EPS;
    return {x,y,n,m,z,d,lo,hi,sample,contains,cache:new WeakMap()};
  }
  function grid(g,stride=1){
    const {x,y,n,m,z,d,lo,hi}=g;
    const out=new Float32Array(24*Math.ceil((n-1)/stride)*Math.ceil((m-1)/stride));
    let at=0;
    for(let j=0;j<m-1;j+=stride)for(let i=0;i<n-1;i+=stride){
      const a=Math.min(n-1,i+stride),b=Math.min(m-1,j+stride);
      const shade=.74+.17*(z[j*n+i]-lo)/Math.max(10,hi-lo);
      function add(u,v){
        out[at++]=x+u*d;out[at++]=y+v*d;out[at++]=z[v*n+u];out[at++]=shade;
      }
      add(i,j);add(a,j);add(a,b);add(i,j);add(a,b);add(i,b);
    }
    return out;
  }
  // 轮廓剖分既用于凹地块的高亮，也用于坡地上的地块、铺装和三维拾取。
  function triangles(ring){
    const ids=ring.map((_,i)=>i),out=[];
    let sum=0;
    for(let i=1;i+1<ring.length;i++)sum+=cross(ring[0],ring[i],ring[i+1]);
    if(sum<0)ids.reverse();
    while(ids.length>3){
      let cut=false;
      for(let j=0;j<ids.length;j++){
        const a=ids[(j+ids.length-1)%ids.length],b=ids[j],c=ids[(j+1)%ids.length];
        const p=ring[a],q=ring[b],r=ring[c],det=cross(p,q,r);
        if(det<-EPS)continue;
        if(det>EPS&&ids.some(i=>i!==a&&i!==b&&i!==c&&cross(p,q,ring[i])>=-EPS&&
             cross(q,r,ring[i])>=-EPS&&cross(r,p,ring[i])>=-EPS))continue;
        if(det>EPS)out.push([a,b,c]);
        ids.splice(j,1);cut=true;break;
      }
      if(!cut)break;
    }
    if(ids.length===3)out.push(ids);
    return out;
  }
  function clip(poly,f){
    if(!poly.length)return poly;
    const out=[];let a=poly[poly.length-1],u=f(a);
    for(const b of poly){
      const v=f(b);
      if(u*v<0){
        const k=u/(u-v);
        out.push([a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])]);
      }
      if(v>=0)out.push(b);
      a=b;u=v;
    }
    return out;
  }
  function extrema(poly,k,origin,d,limit){
    let a=Infinity,b=-Infinity;
    for(const q of poly){a=Math.min(a,q[k]);b=Math.max(b,q[k]);}
    return [clamp(Math.floor((a-origin)/d),0,limit-2),clamp(Math.ceil((b-origin)/d)-1,0,limit-2)];
  }
  function pieces(g,ring,z,concave=false){
    const {x,y,n,m,d}=g,out=[];
    const parts=concave?triangles(ring).map(t=>t.map(i=>ring[i])):[ring];
    for(const face of parts){
      const [top,bottom]=extrema(face,1,y,d,m);
      for(let j=top;j<=bottom;j++){
        const b=y+j*d;
        let strip=clip(clip(face,p=>p[1]-b),p=>b+d-p[1]);
        if(strip.length<3)continue;
        const [left,right]=extrema(strip,0,x,d,n);
        for(let i=left;i<=right;i++){
          const a=x+i*d;
          const cell=clip(clip(strip,p=>p[0]-a),p=>a+d-p[0]);
          if(cell.length<3)continue;
          for(const sign of [-1,1]){
            const sub=clip(cell,p=>sign*((p[1]-b)-(p[0]-a)));
            if(sub.length<3)continue;
            const poly=sub.filter((p,k)=>{const q=sub[(k+1)%sub.length];return Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1])>EPS;});
            if(poly.length<3||!poly.slice(2).some(q=>Math.abs(cross(poly[0],poly[1],q))>EPS))continue;
            const outer=poly.map((p,k)=>{
              const q=poly[(k+1)%poly.length];
              return ring.some((r,l)=>{
                const s=ring[(l+1)%ring.length];
                return Math.abs(cross(r,s,p))<.0001&&Math.abs(cross(r,s,q))<.0001;
              });
            });
            out.push({ring:poly.map(([u,v])=>[u,v,g.sample(u,v)+z]),outer});
          }
        }
      }
    }
    return out;
  }
  const drapes=c=>c.role==='lot'&&!c.terrace||(c.generatedBy==='street'&&['road','walk','marking','bike','curb'].includes(c.role));
  function surface(g,item,boxes){
    if(!g||!drapes(item))return null;
    if(g.cache.has(item))return g.cache.get(item);
    const list=[];
    for(const box of boxes){
      const [l,w]=box.s;
      const sn=Math.sin(box.a),cs=Math.cos(box.a);
      const ring=box.ring||[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
        box.p[0]+(u*l*cs-v*w*sn)/2,box.p[1]+(u*l*sn+v*w*cs)/2,box.p[2]]);
      const z=ring[0][2]-(item.terrainShiftCm||0)+DECK;
      for(const piece of pieces(g,ring,z,item.role==='lot'&&item.concave)){
        list.push({ring:piece.ring,outer:piece.outer,s:box.s,a:box.a,role:box.role,p:box.p});
      }
    }
    g.cache.set(item,list);
    return list;
  }
  return Object.freeze({DECK,field,grid,triangles,pieces,drapes,surface});
});
