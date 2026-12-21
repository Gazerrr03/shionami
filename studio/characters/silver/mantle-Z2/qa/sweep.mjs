import {clothSolver,denseBinding} from '../cloth.js';
import {cut} from '../tailoring.js';
import fs from 'node:fs';
const solver=clothSolver(),bind=denseBinding();
const main='fold_and_underside',targets=Object.keys(cut.map);
const out='work/sweep/';fs.mkdirSync(out,{recursive:true});
const log=[];
solver.settle();
let old=[];
for(const mode of ['out','in','drop','air']){
 solver.reset(mode==='drop');
 const frames=mode==='air'?480:105;
 const from=solver.x.slice();
 for(let i=0;i<=frames;i++){
  if(i)solver.tick(i/90,(mode==='out'?4.1:mode==='in'?-4.1:0)*Math.exp(-(i-1)*5.8/90),mode==='air'?1:0);
  if(mode==='air'&&i%6)continue;
  if(mode!=='air'&&i>53&&i%4)continue;
  const tmp=bind.update(solver.x);
  const label=mode+i;
  let max=0,idx=0,net=0;
  if(!old.length)old=tmp.slice();
  for(let k=0;k<tmp.length;k+=3){
   const d=Math.hypot(tmp[k]-old[k],tmp[k+1]-old[k+1],tmp[k+2]-old[k+2])*971;
   if(d>max){max=d;idx=k/3}
   net=Math.max(net,Math.hypot(tmp[k],tmp[k+1],tmp[k+2])*971)
  }
  const r={label,max,idx,net,...solver.stats(),maxDelta:max};log.push(r);
  if(!process.argv.includes('quick')||i===0||i%3===0&&i<=45||mode==='air'&&i%30===0)
    fs.writeFileSync(out+label,Buffer.from(tmp.buffer));
 }
}
fs.writeFileSync(out+'runs.json',JSON.stringify(log));
for(const kind of ['out','in','drop','air']){
 const q=log.filter(x=>x.label.startsWith(kind));
 const g=q.sort((a,b)=>b.maxDelta-a.maxDelta)[0];
 console.log(g.label,'peak change',g.maxDelta.toFixed(2),'peak abs',Math.max(...q.map(x=>x.net)).toFixed(2),'max strain mean',Math.max(...q.map(x=>x.mean)).toFixed(4));
}
