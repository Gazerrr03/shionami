const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const views=['front','quarter','left','reverse','check','top','lower','other','minus30','minus45','minus60','minus72','side','yaw52','yaw72','above','highL','highR','yaw15','yawMinus21','yaw24','yaw35','yawMinus43'];
try{
 const p=await browser.newPage(),table={};
 p.on('pageerror',console.error);
 for(const v of ['O','P']){
  await p.goto(process.argv[2]+'bench.html?file=review/Silver-DRESS-'+v);
  await p.waitForFunction(()=>window.visibility);
  table[v]={};
  for(const view of views) {
    const {found,...r}=await p.evaluate(x=>window.visibility(x),view);
    if(v==='O'&&view==='front')console.log(found);
    if(v!=='O')assert.deepEqual(r.bare,table.O[view].bare);
    table[v][view]=r;
    if(views.slice(0,3).includes(view))console.log(v,view,r.bare,r.worn,r.blocked);
  }
 }
 assert(table.O.front.bare.every(n=>n>300));
 fs.writeFileSync('qa/'+process.argv[3]+'.json',JSON.stringify(table,null,2));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})








