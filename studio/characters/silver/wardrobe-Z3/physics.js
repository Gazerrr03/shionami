// Secondary motion in model coordinates, before skinning. Height = 1, +z faces the lens.
// The rest shape includes gravitational sag. Simulate only departures from this equilibrium.
import {Vector3, DynamicDrawUsage} from 'three';
const clamp=x=>Math.max(0,Math.min(1,x));
const dt=1/90;
function patch(cols,rows,x0,x1,top,bottom,z,stiffness,force,phase,cloth=false){
  const nodes=[], links=[], delta=new Float32Array(cols*rows*3);
  function link(i,j,rate){
    const a=nodes[i],b=nodes[j];
    if(a.w+b.w)links.push({a,b,len:a.r.distanceTo(b.r),k:rate/(a.w+b.w)});
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const u=i/(cols-1),v=j/(rows-1),k=nodes.length;
    const r=new Vector3(x0+(x1-x0)*u,top+(bottom-top)*v,z);
    nodes.push({r,x:r.clone(),prev:r.clone(),w:j?1:0,v,phase:phase+.96*u-1.3*v});
    if(j)link(k,k-cols,1);
    if(j>1)link(k,k-2*cols,.35);
    if(!cloth)continue;
    if(i)link(k,k-1,.92);
    if(i>1)link(k,k-2,.31);
    if(j && i)link(k,k-cols-1,.65);
    if(j && i<cols-1)link(k,k-cols+1,.65);
  }
  const d=new Vector3(), drag=Math.exp(-dt*(cloth?7.2:6.35));
  function tick(time,gust,breeze){
    for(const n of nodes){
      if(!n.w)continue;
      const {x,prev,r,v,phase:p}=n;
      d.subVectors(x,prev).multiplyScalar(drag);prev.copy(x);
      const amount=force*v*(.45+.55*v);
      const wave=Math.sin(time*2.55+p)+.32*Math.cos(time*4.64+p*2.4);
      const lateral=wave*breeze+gust*(.85+.15*Math.sin(p));
      const outward=(z>0?1:-1)*((.32+.25*Math.sin(time*2.09+p*1.76))*breeze+.31*gust);
      x.add(d);d.subVectors(r,x);x.addScaledVector(d,stiffness*dt*dt);
      x.x+=dt*dt*amount*lateral;
      x.z+=dt*dt*amount*outward;
    }
    for(let iter=0;iter<4;iter++)for(const {a,b,len,k} of links){
      d.subVectors(a.x,b.x);
      d.multiplyScalar(k*(1-len/Math.max(1e-8,d.length())));
      if(a.w)a.x.sub(d);
      if(b.w)b.x.add(d);
    }
    for(let i=0;i<nodes.length;i++){
      const {x,r,v}=nodes[i];
      d.subVectors(x,r);
      d.clampLength(0,v*force/stiffness*1.75);
      if(z>0)d.z=Math.max(0,d.z);else d.z=Math.min(0,d.z);
      x.copy(r).add(d); d.toArray(delta,3*i);
    }
  }
  function bind(ids,weights,offset,x,y){
    const u=clamp((x-x0)/(x1-x0))*(cols-1),v=clamp((y-top)/(bottom-top))*(rows-1);
    const i=Math.min(Math.floor(u),cols-2),j=Math.min(Math.floor(v),rows-2);
    const a=u-i,b=v-j,k=j*cols+i;
    for(let n=0;n<4;n++){
      ids[offset+n]=3*(k+(n%2)+(n>1?cols:0));
      weights[offset+n]=(n%2?a:1-a)*(n>1?b:1-b);
    }
  }
  function reset(){delta.fill(0); for(const n of nodes){n.x.copy(n.r);n.prev.copy(n.r)}}
  return {delta,bind,tick,reset,top};
}
import {makeCloth} from './cloth.js';
export function makeMotion(root,stage='Z1'){
  const cloth=['Z2','Z3'].includes(stage)?makeCloth(root):null;
  const hair=patch(7,12,-.1,.1,.866,.285,-.075,30,1.05,.0);
  const front=patch(3,7,-.075,.075,.84,.635,.04,67,.34,.5);
  const cut=root.getObjectsByProperty('isMesh',true).some(o=>o.userData.part==='cape'&&o.material?.userData.fabricW);
  // The two shoulder ribbons and the pin are fixed. The outer and turned edges
  // share the same displacement field so stitching cannot slip away from the facing.
  const cape=cut?patch(9,14,.042,.179,.77,.468,-.068,40,1.06,1.27,true):patch(6,9,.05,.176,.78,.487,-.05,37,.94,1.3,true);
  const left=patch(4,9,.015,.109,.578,.2,-.04,47,.82,1.75,true);
  const right=patch(4,9,-.109,-.015,.578,.2,-.04,50,.74,2.1,true);
  // Independently suspended jabot, blue silk pendants, and the red tails of the cravat.
  const ribbon=patch(5,9,-.035,.035,.774,.631,.064,66,.42,2.4,true);
  const lace=patch(6,7,-.034,.034,.828,.753,.071,112,.285,1.25,true);
  // The back panel of the jacket flares outward at hip height. When the
  // new full lining travels inward, follow the slope of that panel instead
  // of carrying the corner straight through it. Blend onto the free hem.
  const followHip=root.getObjectsByProperty('isMesh',true).some(o=>o.userData.closedMantle);
  const smoothStep=x=>{x=clamp(x);return x*x*(3-2*x)};
  const patches=[hair,front,cloth||cape,left,right,ribbon,lace], buffers=[];
  const visited=new Set();
  root.traverse(o=>{
    if(!o.isMesh)return;
    const kind=o.userData.part || o.parent.userData.part;
    if(cloth&&kind==='cape')return;
    const name=o.userData.carrier||o.name.replaceAll('_',' ');
    const trim=kind==='wear' && /^(Cravat|Jabot) /.test(name);
    if(!trim&&!['flow','coif','tails','cape'].includes(kind))return;
    const topPart=trim?(/^Cravat|pendant|double band/.test(name)?ribbon:lace):null;
    const tailSide=kind==='tails'&&name.includes('split panel')?(name.includes('.R')||name.endsWith('R')?right:left):null;
    const pos=o.geometry.attributes.position;
    if(visited.has(pos))return;
    if(pos.isInterleavedBufferAttribute || pos.itemSize!==3)throw Error('Unexpected position layout');
    const a=pos.array;
    const groups=new Map();
    for(let i=0;i<a.length;i+=3){
      const x=a[i],y=a[i+1],z=a[i+2];
      const p=topPart||tailSide||(kind==='cape'?cape:kind==='tails'?(x<0?right:left):z>0?front:hair);
      if(y>=p.top)continue;
      if(!groups.has(p))groups.set(p,[]);
      groups.get(p).push(i);
    }
    if(!groups.size)return;
    visited.add(pos);o.frustumCulled=false;pos.setUsage(DynamicDrawUsage);
    const data=[];
    for(const [p,indices] of groups){
      const ids=new Uint16Array(indices.length*4),w=new Float32Array(ids.length);
      indices.forEach((i,j)=>p.bind(ids,w,4*j,a[i],a[i+1]));
      if(cut&&kind==='cape'){
        // Increase travel towards the hem and outboard lip. Ease around the wrist.
        indices.forEach((i,j)=>{
          const x=a[i],y=a[i+1],back=-a[i+2];
          const smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
          const ease=smooth((.769-y)/.133);
          const outside=smooth((x-.078)/.062);
          const clearance=smooth((back-.012)/.045);
          const gain=ease*(.43+.32*outside+.4*clearance+.18*smooth((.56-y)/.1));
          for(let k=4*j;k<4*j+4;k++)w[k]*=gain;
        })
      }
      data.push({indices:Uint32Array.from(indices),ids,w,d:p.delta});
    }
    buffers.push({data,pos,ref:a.slice(),kind:trim?"cravat":kind,name});
  });
  let time=0,bank=0,impulse=0,breeze=0,target=0;
  function advance(seconds){
    bank+=Math.min(.08,Math.max(0,seconds));
    if(bank<dt)return;
    while(bank>=dt){
      bank-=dt;time+=dt;
      breeze+=(target-breeze)*(1-Math.exp(-dt*5.8));
      for(const p of patches)p.tick(time,impulse,breeze);
      impulse*=Math.exp(-dt*5.8);
    }
    cloth?.apply();
    for(const {data,pos,ref,kind} of buffers){
      const a=pos.array;
      for(const {indices,ids,w,d} of data){
        for(let j=0,k=0;j<indices.length;j++,k+=4){
          const l=indices[j],a0=ids[k],a1=ids[k+1],a2=ids[k+2],a3=ids[k+3];
          for(let c=0;c<3;c++)a[l+c]=ref[l+c]+d[a0+c]*w[k]+d[a1+c]*w[k+1]+d[a2+c]*w[k+2]+d[a3+c]*w[k+3];
          if(followHip&&kind==='cape'&&a[l]<ref[l]&&ref[l+1]<.579&&ref[l]<.121){
            const local=smoothStep((.579-ref[l+1])/.074)*smoothStep((.121-ref[l])/.050);
            a[l+2]-=(ref[l]-a[l])*.68*local;
          }
        }
      }
      pos.needsUpdate=true;
    }
  }
  function reset(drop=false){
    target=breeze=bank=time=impulse=0;
    for(const p of patches)p.reset(drop);
    for(const {pos,ref} of buffers){pos.array.set(ref);pos.needsUpdate=true}
  }
  function sample(){
    const max={},root={},counts={};
    for(const {pos,ref,kind} of buffers){
      counts[kind]=(counts[kind]||0)+1;
      const a=pos.array;let peak=max[kind]||0,base=root[kind]||0;
      for(let i=0;i<a.length;i+=3){
        const change=Math.hypot(a[i]-ref[i],a[i+1]-ref[i+1],a[i+2]-ref[i+2]);
        if(!Number.isFinite(change))throw Error('Invalid simulation');
        peak=Math.max(peak,change);
        if(ref[i+1]>=({cape:.78,tails:.578,cravat:.828,coif:.866,flow:.866}[kind]))base=Math.max(base,change);
      }
      max[kind]=peak;root[kind]=base;
    }
    const panel=cloth?.stats();
    if(panel){max.cape=panel.max/971;root.cape=panel.anchor/971;counts.cape=cloth.targets.length}
    return {max,root,counts,panel};
  }
  return {advance,reset,sample,air:v=>{target=clamp(v)},push:(v=1)=>{impulse=4.1*Math.max(-1,Math.min(1,v))}};
}





