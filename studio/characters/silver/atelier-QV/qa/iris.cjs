const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const br=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const results={};
try{
 for(const k of 'PQV'){
 const page=await br.newPage();page.on('pageerror',console.error);
 await page.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-'+k);await page.waitForFunction(()=>window.visibility);
 const row=results[k]={};
 for(const a of 'front,quarter,check,sixty,left,minus30,minus45,minus60,other,top,lower,above'.split(',')){
  const data=await page.evaluate(([a,k])=>{
   let out={};
   const states={rest:{}};
   if(k==='V')Object.assign(states,{watch:{x:1,y:-.6},half:{x:-1,blink:.5},shut:{blink:1,smile:1,x:1},reset:{}});
   for(const [id,v]of Object.entries(states)){
    const {bare,worn,blocked}=window.visibility(a,v);out[id]={bare,worn,blocked};
   }
   return out;
  },[a,k]);
  console.log(k,a,JSON.stringify(data.rest.worn));
  if(k==='V'){
   assert.deepEqual(data.rest,data.reset);
   assert(data.shut.worn.every(p=>p[0]===0));assert(data.shut.bare.every(p=>p[0]===0));
  }row[a]=data;
 }
 await page.close();
 }
 fs.writeFileSync('review/gaze.json',JSON.stringify(results,null,1));
}finally{await br.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
