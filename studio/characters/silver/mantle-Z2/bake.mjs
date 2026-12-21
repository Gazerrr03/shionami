// Sample the interactive solver, 3 ticks per key. No armature or hair baked here.
import {clothSolver,denseBinding} from './cloth.js';
import {cut} from './tailoring.js';
import fs from 'node:fs';
const q=clothSolver(),skin=denseBinding(),keys=Object.keys(cut.map);
const io=keys.map(name=>({name,fd:fs.openSync('work/'+name+'.cache','w'),data:new Float32Array(3*cut.map[name].length)}));
let force=0;
const report=[];
for(let i=0;i<=450;i++){
 if(i===151)force=4.1;
 if(i===301)force=-4.1;
 if(i!==0){q.tick(i/90,force,0);force*=Math.exp(-5.8/90)}
 if(i%3!==0)continue;
 const delta=skin.update(q.x);
 for(const {name,fd,data} of io){
   skin.deform(name,data,null);
   fs.writeSync(fd,Buffer.from(data.buffer));
 }
 report.push({frame:i/3+1,...q.stats()});
}
for(const {fd} of io)fs.closeSync(fd);
fs.writeFileSync('work/bake.json',JSON.stringify(report,null,2));
