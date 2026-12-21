const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const [url,mode='face',angles]=process.argv.slice(2);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{
 const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>{console.error(e);errors.push('page')});page.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push('console')}});
 await page.goto(url+'bench.html?file=review/Silver-DRESS-V');await page.waitForFunction(()=>window.shot);
 async function shoot(id,state,part,views=angles,scale=1.4){
    for(const a of views.split(',')){
     const img=await page.evaluate(([a,state,part,scale])=>{window.liveControl=state;return window.shot(a,part,scale,true)},[a,state,part,scale]);
     fs.writeFileSync('qa/'+id+'-'+part+'-'+a+'.png',Buffer.from(img,'base64'));console.log(id,part,a);
    }
 }
 if(mode==='face'){
   for(let [id,s] of Object.entries({Shut:{blink:1,smile:.8,x:1},Half:{blink:.53,x:-1},Watch:{x:.95,y:-.5,smile:1},Pensive:{x:-.9,y:.87,concern:1}})){
     await shoot(id,s,'head',angles,2);
     if(id==='Shut'||id==='Watch')await shoot(id,s,'clear','front,quarter,left,other',2)
   }
 }else{
   const trace=[];
   async function measure(n,gust=false){
    trace.push(await page.evaluate(([n,g])=>{
      const s=window.sim;
      if(g)s.push();
      for(let i=0;i<n;i++)s.advance(1/90);
      return {n,...s.sample()};
    },[n,gust]))
   }
   await measure(0);
   await measure(14,true);await measure(9);await shoot('Gust',{},'full',angles,1.5);
   await measure(17);await measure(24);await shoot('Return',{},'full',angles,1.5);
   await measure(66);await measure(110);await measure(240);
   await page.evaluate(()=>sim.reset());await measure(0);
   fs.writeFileSync('review/motion.json',JSON.stringify(trace,null,2));
   console.log(trace.map(s=>s.max));
   for(const k of ['cape','flow','tails','cravat']){
      assert(Math.max(...trace.map(f=>f.max[k]))>.001,k);
      assert(Math.max(...trace.map(f=>f.root[k]))===0,k);
      assert(trace.at(-2).max[k]<.0002,k);
      assert(!trace.at(-1).max[k]);
   }
 }
 assert(!errors.length);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
