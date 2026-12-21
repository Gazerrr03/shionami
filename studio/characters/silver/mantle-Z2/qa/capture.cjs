const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{
const [url,tag,out,parts,angles,scale='2']=process.argv.slice(2);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[];
try{
 const p=await browser.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.goto(url+'bench.html?file=review/Silver-DRESS-'+tag);
 await p.waitForFunction(()=>window.shot!=null);
 for(let name of parts.split(',')){
  let [variant,part='mantle']=name.split('_');
  await p.evaluate(v=>{
    if(window.sim)sim.reset();studio.variant=v;
    if(v==='backwind'||v==='gust'||v==='snap'||v==='return'||v==='settle'){
      sim.push(v==="backwind"?-1:1);for(let i=0;i<({backwind:21,gust:18,snap:38,return:64,settle:480})[v];i++)sim.advance(1/90);
    }
    studio.relight(v==='reverse'?-1:1);
  },variant);
  for(let a of angles.split(',')){
   const data=await p.evaluate(([a,part,s,v])=>shot(a,part,+s,!['id','guard','bareguard','clay','solo','panel','naked'].includes(v)),[a,part,scale,variant]);
   fs.writeFileSync(out+'-'+name+'-'+a+'.png',Buffer.from(data,'base64'));console.log(name,a);
   if(errors.length)throw Error(errors.join(' | '));
  }
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


