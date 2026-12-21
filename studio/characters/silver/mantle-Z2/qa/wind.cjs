const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-Z1');
await p.waitForFunction(()=>window.shot!=null);
const trace=await p.evaluate(()=>{const out=[];let frame=0;
function rec(n){for(let i=0;i<n;i++)sim.advance(1/90);frame+=n;out.push({frame,...sim.sample()})}
rec(0);sim.push();for(const n of [14,9,17,24,66,110,240])rec(n);
sim.reset();rec(0);return out});
fs.writeFileSync("review/motion.json",JSON.stringify(trace,null,2));
console.log(trace.map(r=>[r.frame,r.max.cape,r.root.cape]));assert(trace.every(r=>r.root.cape===0));assert(trace.at(-1).max.cape===0);
assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})


