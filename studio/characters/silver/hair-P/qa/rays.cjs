const {chromium}=require("playwright-core");
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
 const [url,v,a,s]=process.argv.slice(2),p=await browser.newPage();p.on('pageerror',console.error);
 await p.goto(url+'bench.html?file=review/Silver-DRESS-'+v);await p.waitForFunction(()=>window.sampleRays);
 const data=await p.evaluate(([a,s])=>window.sampleRays(a,s),[a,JSON.parse(s)]);
 console.log(data.map(r=>r.join(' ')).join('\n'));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
