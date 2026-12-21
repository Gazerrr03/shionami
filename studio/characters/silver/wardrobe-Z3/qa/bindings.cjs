const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
const tag=process.argv[3]||'X';
await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-'+tag);
await p.waitForFunction(()=>window.shot!=null);
const parts=await p.evaluate(()=>{
 window.bin=a=>{const v=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<v.length;i+=32768)s+=String.fromCharCode(...v.subarray(i,i+32768));return btoa(s)};
 window.inspected=[];
 const data=[];
 for(let [o,{part}] of studio.orig){
   let main=part==='cape'&&/(bound_selvedge|folded_bias|bright_turn)/.test(o.name);
   if(!main&&['head','coif','bangs','foot','cape'].includes(part))continue;
   let g=o.geometry;g.computeBoundingBox();
   let {min:a,max:b}=g.boundingBox;if(b.x<.02||b.y<.4||a.y>.87||a.z>.05)continue;
   const id=inspected.length;inspected.push(o);
   data.push({id,name:o.name,main,part,moving:main||['flow','tails'].includes(part),f:bin(Uint32Array.from(g.index.array)),p:bin(g.attributes.position.array)})
 }
 return data;
});
console.log(parts.length,parts.filter(o=>o.main).map(o=>o.name));
const folder="work/bindings-"+tag;
fs.mkdirSync(folder,{recursive:true});
const save=(key,buf)=>fs.writeFileSync(folder+'/'+key,Buffer.from(buf,'base64'));
for(let item of parts){save('f'+item.id,item.f);save('p'+item.id,item.p);delete item.f;delete item.p}
fs.writeFileSync(folder+'/objects.json',JSON.stringify(parts));
assert.equal(parts.filter(o=>o.main).length,3);
let moving=parts.filter(x=>x.moving).map(x=>x.id);
for(let sign of [1,-1]){
 await p.evaluate(v=>{sim.reset();sim.push(v)},sign);
 let prev=0;
 for(let time of [10,17,23,31,42,64,92]){
 const frames=await p.evaluate(([ids,n])=>{for(let i=0;i<n;i++)sim.advance(1/90);return ids.map(i=>bin(inspected[i].geometry.attributes.position.array))},[moving,time-prev]);
 prev=time;for(let i=0;i<moving.length;i++)save('s'+time*sign+'_'+moving[i],frames[i]);
 }
}

assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})

