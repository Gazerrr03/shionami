const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
const tag=process.argv[3]||'Z1';
await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-'+tag);
await p.waitForFunction(()=>window.shot!=null);
const sign=Number(process.argv[4]); const folder="qa/spin-"+tag+"-"+(sign>0?"out":"in");await p.evaluate(v=>{sim.reset();sim.push(v);for(let i=0;i<(v>0?18:21);i++)sim.advance(1/90)},sign);fs.mkdirSync(folder,{recursive:true});
for(let [yaw,pitch] of [[156.5,-59.4],...[138,144,150,156,162,168,174].flatMap(a=>[-30,-35,-40,-45,-49,-52,-55,-58,-61,-64,-67].map(b=>[a,b]))]){
 const mask=await p.evaluate(([y,h])=>inspectArm(y,h),[yaw,pitch]);
 fs.writeFileSync(folder+'/'+yaw+'_'+pitch+'.png',Buffer.from(mask,'base64'));
}
assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})

