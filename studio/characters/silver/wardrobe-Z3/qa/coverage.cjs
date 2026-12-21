const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-metal','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
const tag=process.argv[3]||'X';
await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-'+tag);
await p.waitForFunction(()=>window.shot!=null);
const parts=await p.evaluate(()=>{
 window.bin=a=>{const v=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<v.length;i+=32768)s+=String.fromCharCode(...v.subarray(i,i+32768));return btoa(s)};
 testModel.updateMatrixWorld(true);
 window.inspected=[];
 window.skin=o=>{
    const pt=o.position.clone(),data=new Float32Array(o.geometry.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3){
      o.getVertexPosition(i/3,pt);pt.applyMatrix4(o.matrixWorld);pt.toArray(data,i)
    }
    return bin(data)
 };
 const data=[];
 for(let [o,{part}] of studio.orig){
   const main=part==='flow'||part==='bangs'||part==='coif',g=o.geometry;
   g.computeBoundingBox();
   if(part==='head'||part==='foot'||g.boundingBox.min.y>.885||g.boundingBox.max.y<.25)continue;
   const id=inspected.length;inspected.push(o);
   data.push({id,name:o.name,main,part,unit:o.userData.unit||o.parent.userData.unit,moving:main||part==='cape'||part==='tails'||/Jabot|Cravat/.test(o.name),f:bin(Uint32Array.from(g.index.array)),p:skin(o)})
 }
 return data;
});
console.log(parts.length,parts.filter(o=>o.main).map(o=>o.name));
const folder="work/coverage-"+tag;
fs.mkdirSync(folder,{recursive:true});
const save=(key,buf)=>fs.writeFileSync(folder+'/'+key,Buffer.from(buf,'base64'));
for(let item of parts){save('f'+item.id,item.f);save('p'+item.id,item.p);delete item.f;delete item.p}
fs.writeFileSync(folder+'/objects.json',JSON.stringify(parts));

let moving=parts.filter(x=>x.moving).map(x=>x.id);
for(let sign of [1,-1,2]){
 await p.evaluate(v=>{sim.reset();if(v===2)sim.air(1);else sim.push(v)},sign);
 let prev=0;
 for(let time of (sign===2?[18,48,66,96,149,218,260]:[6,12,16,19,22,25,30,37,46,65,90,130])){
 const frames=await p.evaluate(([ids,n])=>{for(let i=0;i<n;i++)sim.advance(1/90);return ids.map(i=>skin(inspected[i]))},[moving,time-prev]);
 prev=time;for(let i=0;i<moving.length;i++)save('s'+(sign===2?1000+time:time*sign)+'_'+moving[i],frames[i]);
 }
}

assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})


