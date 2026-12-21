import {clothSolver} from '../cloth.js';
const q=clothSolver();let st=performance.now();q.settle();
const origin=q.x.slice();
function display(n){
 let a=q.stats(),d=0,at=0,diff=[];
 for(let i=0;i<q.x.length;i+=3){
  const p=[0,1,2].map(k=>q.x[i+k]-origin[i+k]),v=Math.hypot(...p);
  if(v>d){d=v;at=i;diff=p}
 }
 console.log(n,'peak',a.max.toFixed(2),'shift',d.toFixed(2),'mean', (100*a.mean).toFixed(2),'worst',(100*a.peak).toFixed(2),'contacts',a.contacts,at/3,diff.map(v=>v.toFixed(1)).join(' '));
}
console.log(q.stats());for(let sign of [1,-1,0]){
 q.reset();for(let t=1;t<=240;t++){
 q.tick(t/90,sign*4.1*Math.exp(-(t-1)*5.8/90),sign===0?1:0);
 if([5,12,17,23,31,42,64,90,130,180,240].includes(t))display(sign*t)
 }}
console.log((performance.now()-st)/888,'ms/tick')
