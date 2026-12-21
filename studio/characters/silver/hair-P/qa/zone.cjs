const {chromium}=require("playwright-core"),fs=require('fs');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
 const [url,v,k,angles='front,quarter',s='2']=process.argv.slice(2),p=await browser.newPage();
 p.on('pageerror',console.error);await p.goto(url+'bench.html?file=review/Silver-DRESS-'+v);await p.waitForFunction(()=>window.regions);
 for (let a of angles.split(",")){
 for(let color of [false,true]){
 const [data,ids]=await p.evaluate(([a,s,b])=>window.regions(a,+s,b),[a,s,color]);
 fs.writeFileSync("qa/"+(color?"Zone":"Id")+k+"-head-"+a+".png",Buffer.from(data,'base64'));
 fs.writeFileSync("qa/Id"+k+".json",JSON.stringify(ids,null,1));}
 console.log(a)
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
