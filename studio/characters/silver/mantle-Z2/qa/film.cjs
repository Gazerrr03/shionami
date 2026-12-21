const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{
const [url,tag,out,parts,angles,scale='2']=process.argv.slice(2);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=metal']});
const errors=[];
try{
 const p=await browser.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await p.goto(url+'bench.html?file=review/Silver-DRESS-'+tag);
 await p.waitForFunction(()=>window.shot!=null);
 const dir='work/motion-'+out;fs.mkdirSync(dir,{recursive:true});
 for(let n=0;n<3;n++){
    for(let j=0;j<=53;j++){
      const data=await p.evaluate(([a,n,j])=>{
        if(!j){sim.reset(n===0);if(n)sim.push(n===1?1:-1)}
        else for(let i=0;i<2;i++)sim.advance(1/90);
        return shot(a,'hem',2,true);
      },[out,n,j]);
      fs.writeFileSync(dir+'/'+n+'-'+j+'.png',Buffer.from(data,'base64'));
      if(j%10===0)console.log(out,n,j);
      if(errors.length)throw Error(errors.join(' | '));
    }
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
