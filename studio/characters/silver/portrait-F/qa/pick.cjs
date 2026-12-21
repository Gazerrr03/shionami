const { chromium }=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{
 const p=await browser.newPage();
 await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-F');await p.waitForFunction(()=>window.shot);
 const samples=JSON.parse(process.argv[3]);
 const out=await p.evaluate(([samples,view])=>{window.shot(view,'head',2,true);return window.pick(samples)},[samples,process.argv[4]??'quarter']);
 for (const row of out) console.log(row.join(' '));
 }finally{await browser.close()}
})();
