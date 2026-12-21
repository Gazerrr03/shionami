const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try {
 const p=await browser.newPage();
 p.on('console',m=>{if(m.type()==='error')console.error(m.text())});p.on('pageerror',console.error);
 const [url,version='E',modes='all,matte,raw,major,veilOff,unlined,flat',angle='quarter',scale='2']=process.argv.slice(2);
 const file=(version==='E'?'source/':'review/')+'Silver-DRESS-'+version;
 await p.goto(url+'bench.html?file='+file);await p.waitForFunction(()=>window.shot);
 for(const m of modes.split(',')){
   let data=await p.evaluate(([m,a,sc])=>{window.inspectMode=m;return window.shot(a,'head',Number(sc),true)},[m,angle,scale]);
   fs.writeFileSync('qa/'+version+'-'+m+'-head-'+angle+'.png',Buffer.from(data,'base64'));console.log(version,m,angle)
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
