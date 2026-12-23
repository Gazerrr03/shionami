/* 白盒步行预检。输入为同一份几何拆件，单位 cm。仅计算草案，不访问 UE 或修改场景。 */
(function (root) {
  'use strict';
  const EPS=1e-5, tile=400, grid=20;
  const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const directions=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function distanceToRing(r,x,y){
    let inside=false,min=Infinity;
    for(let i=0;i<r.length;i++){
      const [ax,ay]=r[i], [bx,by]=r[(i+1)%r.length];
      const dx=bx-ax, dy=by-ay;
      if((ay>y)!==(by>y)&&x<ax+(y-ay)*dx/dy)inside=!inside;
      const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
      min=Math.min(min,(x-ax-t*dx)**2+(y-ay-t*dy)**2);
    }
    return inside?0:min;
  }
  // 距离和占据区间分开计算，坡板下的空间也能通行。
  function contact(part,x,y,r){
    let d=0, u=0;
    if(part.ring)d=distanceToRing(part.ring,x,y);
    else{
      const dx=x-part.x,dy=y-part.y;
      u=dx*part.cos+dy*part.sin;
      const v=dy*part.cos-dx*part.sin;
      d=Math.max(0,Math.abs(u)-part.hx)**2+Math.max(0,Math.abs(v)-part.hy)**2;
    }
    if(d>r*r+EPS)return;
    let low=part.z,high=part.top;
    if(part.ramp){
      high=part.z+clamp(u+part.hx,0,2*part.hx)*part.slope;
      low=high-part.drop;
    }
    return {part,d,low,high};
  }
  function queue(){
    const list=[];
    return {
      push(n){
        let i=list.length;
        while(i){
          const parent=(i-1)>>1;
          if(list[parent].score<=n.score)break;
          list[i]=list[parent];i=parent;
        }
        list[i]=n;
      },
      pop(){
        if(!list.length)return;
        const best=list[0],last=list.pop();
        if(list.length){
          let i=0;
          while(i*2+1<list.length){
            let j=i*2+1;
            if(j+1<list.length&&list[j+1].score<list[j].score)j++;
            if(list[j].score>=last.score)break;
            list[i]=list[j];i=j;
          }
          list[i]=last;
        }
        return best;
      }
    };
  }
  function create(parts,settings={}){
    const {radius=34,height=180,step=35,angle=40,limit=48000}=settings;
    const cells=new Map(),large=[];
    for(const b of parts){
      const [x,y,z]=b.p||b.ring[0], [l,w,h]=b.s;
      const cos=Math.cos(b.a||0),sin=Math.sin(b.a||0);
      const hx=l/2,hy=w/2,ramp=b.kind==='ramp',slope=ramp?h/l:0;
      const part={...b,x,y,z,top:z+h,hx,hy,cos,sin,ramp,slope,
        steep:Math.atan(slope)*180/Math.PI>angle+EPS,drop:(b.thickness||20)*Math.hypot(1,slope)};
      const ex=Math.abs(cos)*hx+Math.abs(sin)*hy,ey=Math.abs(cos)*hy+Math.abs(sin)*hx;
      let x0=x-ex,x1=x+ex,y0=y-ey,y1=y+ey;
      if(b.ring)for(const [a,b] of part.ring){
        x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b);
      }
      x0=Math.floor((x0-radius)/tile);x1=Math.floor((x1+radius)/tile);
      y0=Math.floor((y0-radius)/tile);y1=Math.floor((y1+radius)/tile);
      if((x1-x0+1)*(y1-y0+1)>2048){large.push(part);continue;}
      for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++){
        const key=i+','+j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(part);
      }
    }
    function sample(x,y){
      const near=cells.get(Math.floor(x/tile)+','+Math.floor(y/tile))||[];
      const hits=[],tops=[];
      for(const p of large.length?near.concat(large):near){
        const hit=contact(p,x,y,radius);
        if(!hit)continue;
        hits.push(hit);
        if(p.walk&&hit.d<EPS)tops.push(hit);
      }
      tops.sort((a,b)=>b.high-a.high);
      return {hits,tops};
    }
    function levels(x,y,maxLevel=Infinity){
      return [...new Set(sample(x,y).tops.filter(t=>!t.part.hidden&&(t.part.level||1)<=maxLevel)
        .map(t=>t.high))];
    }
    function clearance(hits,t){
      if(t.part.steep)return '坡度过陡，当前坡度 '+Math.round(Math.atan(t.part.slope)*180/Math.PI)+'°';
      const z=t.high;
      for(const {part:p,d,low,high} of hits){
        if(high<=z+EPS||low>=z+height-EPS||d>=radius*radius-EPS)continue;
        if(p.walk&&d>EPS&&!p.steep){
          if(high-z<=step+EPS)continue;
          // 身体边缘可能跨越几级踏步。每一级的实际落脚高度在前进时逐次判断。
          if(p.kind==='stairs'&&p.treadRise<=step+EPS&&
            (p.id===t.part.id||Math.abs(p.z-z)<=step+EPS))continue;
        }
        if(low>z+EPS)return '上方净高仅 '+Math.floor(low-z)+' cm';
        if(p.steep)return '坡度过陡，超过 '+angle+'°';
        if(p.walk&&p.kind!=='box')return '高差过大，单步上限 '+step+' cm';
        return d>EPS?'通道过窄或贴墙，需净宽 '+(2*radius)+' cm':'墙体或体块阻挡';
      }
      return '';
    }
    function at(x,y,z,exact=false,previous,travel=0){
      const {hits,tops}=sample(x,y);
      let reason='';
      for(const t of tops){
        const diff=Math.abs(t.high-z);
        // 连续斜面按坡度限制，步高仅限制两片表面交界处的台阶。
        const along=(previous?.ramp||t.part.ramp)?travel*Math.max(previous?.slope||0,t.part.slope):0;
        if(diff>(exact?EPS:step+along+EPS))continue;
        const issue=clearance(hits,t);
        if(!issue)return {p:[x,y,t.high],surface:t.part};
        if(!reason)reason=issue;
      }
      if(!reason){
        if(tops.some(t=>t.part.steep))reason='坡度过陡，超过 '+angle+'°';
        else if(tops.length)reason=exact?'落脚面已改变，请重新取点':'高差过大，单步上限 '+step+' cm';
        else reason='没有连续的落脚面';
      }
      return {reason,where:[x,y,z]};
    }

    function trace(from,xy){
      const [x,y]=from.p,dx=xy[0]-x,dy=xy[1]-y;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/5));
      let last=from,dist=0;
      for(let i=1;i<=n;i++){
        const next=at(x+dx*i/n,y+dy*i/n,last.p[2],false,last.surface,Math.hypot(dx,dy)/n);
        if(next.reason)return next;
        dist+=length(last.p,next.p);
        last=next;
      }
      return {...last,dist};
    }
    function route(a,b){
      const first=at(...a,true),end=at(...b,true);
      if(first.reason||end.reason){
        const fail=first.reason?first:end;
        return {ok:false,reason:(first.reason?'起点':'终点')+' · '+fail.reason,where:fail.where,path:[]};
      }
      const open=queue(),best=new Map(),done=new Set();
      let closest=null,tail=null,found=false,exhausted=false;
      function push(node,parent,g,i,j){
        const k=i+','+j+','+Math.round(node.p[2]*100);
        if(done.has(k)||best.get(k)<=g)return;
        const h=length(node.p,b);
        best.set(k,g);
        open.push({...node,parent,g,i,j,k,h,score:g+h});
      }
      push(first,null,0,0,0);
      while(true){
        const cur=open.pop();
        if(!cur)break;
        if(done.has(cur.k))continue;
        done.add(cur.k);
        if(!closest||cur.h<closest.h)closest=cur;
        if(Math.hypot(cur.p[0]-b[0],cur.p[1]-b[1])<=grid*Math.SQRT2+EPS){
          const last=trace(cur,b);
          if(last.p&&Math.abs(last.p[2]-b[2])<=EPS){
            found=true;tail={...last,parent:cur,g:cur.g+last.dist};break;
          }
        }
        if(done.size>=limit){exhausted=true;break;}
        for(const [di,dj] of directions){
          const i=cur.i+di,j=cur.j+dj;
          const to=trace(cur,[a[0]+i*grid,a[1]+j*grid]);
          if(to.p)push(to,cur,cur.g+to.dist,i,j);
        }
      }
      const path=[];
      for(let node=tail||closest;node;node=node.parent)path.push(node.p);
      path.reverse();
      if(found)return {ok:true,path,distance:tail.g,delta:b[2]-a[2]};
      const gap=length(closest.p,b);
      const obstruction=trace(closest,closest.p.map((v,i)=>v+(b[i]-v)*Math.min(1,100/(gap||1))));
      return {ok:false,reason:exhausted?'达到搜索上限，请分段验证':obstruction.reason||'未找到连接两处的步行面',
        where:obstruction.where||closest.p,path,exhausted};
    }
    return {route,levels};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={create};
  else root.LevelWalk={create};
})(globalThis);
