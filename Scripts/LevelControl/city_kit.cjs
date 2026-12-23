'use strict';
const api=require('./Web/city_kit_layout.js'),fs=require('node:fs');
try{
  const args=JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  if(args.action==='export')process.stdout.write(JSON.stringify(api.data(),null,2)+'\n');
  else{
    const seq=args.sequence||api.examples.get(args.example)?.sequence;
    const solution=api.solve(seq);
    process.stdout.write(JSON.stringify({component:api.component(args,solution),closed:solution.closed,
      instances:solution.modules.length,placements:solution.placements,ports:solution.ports,offsetCm:solution.center}));
  }
}catch(e){process.stdout.write(JSON.stringify({error:e.message}));process.exitCode=2;}
