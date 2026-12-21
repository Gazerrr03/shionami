const { chromium }=require('playwright-core'), fs=require('fs');
(async()=>{
const [url,model,out,parts,angles,scale='1',mode='ink']=process.argv.slice(2);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
 const page=await browser.newPage();
 page.on('console',m=>{if(m.type()==='error')console.error(m.text())});page.on('pageerror',console.error);
 await page.goto(url+'bench.html?file='+model+'&mode='+(process.argv[9]||'all'));await page.waitForFunction(()=>window.shot);
 for(let part of parts.split(','))for(let a of angles.split(',')){
 const result=await page.evaluate(([a,part,s,ink])=>window.shot(a,part,s,ink),[a,part,+scale,mode==='ink']);
 fs.writeFileSync(out+'-'+part+'-'+a+'.png',Buffer.from(result,'base64')); console.log(part,a);
 }
} finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

