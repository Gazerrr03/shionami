// 只使用磁盘上的 UE 回读检查交接页，不连接工作台。
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
process.chdir(path.resolve(__dirname,'../..'));
const folder=path.resolve('Saved/CityV4/QAView'),source=path.resolve('Docs/Validation/CityEditor/V4/Performance');
process.env.TEMP=process.env.TMP=process.env.TMPDIR=path.join(folder,'Temp');
fs.mkdirSync(process.env.TEMP,{recursive:true});
const data=JSON.parse(fs.readFileSync(path.join(source,'Performance.json'),'utf8'));
let total=0;
for(const [caseName,test] of Object.entries(data.cases)){
 for(const [style,m] of Object.entries(test)){
  const values=data.takes.filter(t=>t.state===style&&t.name===caseName)
      .flatMap(t=>t.data).sort((x,y)=>x-y);
  total+=values.length;
  assert.equal(values.length,m.n);assert.equal(m.n,720);
  assert.equal(Math.round(values.length*1000*100/values.reduce((x,y)=>x+y,0))/100,m.fps);
  assert.ok(Math.abs(m.p95-values[Math.ceil(.95*values.length)-1])<=.00501);
 }
}
assert.equal(total,4320);
const lod=JSON.parse(fs.readFileSync(path.join(source,'LOD','Measurements.json'),'utf8'));
assert.equal(lod.used,149);assert.equal(lod.count,302);
assert.equal(lod.assets.reduce((acc,x)=>acc+(x.triangles[0]-x.triangles.at(-1))*x.uses,0),lod.highest-lod.lowest);
for(const [key,view] of Object.entries(lod.views)){
 for(const mode of ['Full','Auto']){
  const pic=fs.readFileSync(path.join(source,'LOD',key+'_'+mode+'.png'));
  assert.equal(require('node:crypto').createHash('sha256').update(pic).digest('hex'),view[mode].sha256);
  for(const [metric,x]of Object.entries(view[mode].samples||{})){
   const sorted=x.slice(0,lod.used).sort((a,b)=>a-b);
   assert.equal(x.length,150);assert.equal(sorted[74],view[mode].median[metric]);
  }
 }
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-gpu']});
 try{
  const p=await b.newPage(),errors=[];p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>errors.push(r.url().slice(-70)));
  await p.goto(pathToFileURL(path.join(source,'index.html')).href);
  for(const width of [1480,768,390]){
   await p.setViewportSize({width,height:width===390?844:1100});
   for(const k of ['NightStill','CabinetMove','NightMove']){
    await p.click('[data-case="'+k+'"]');await p.locator('#photo').evaluate(e=>e.decode());
    assert.equal(await p.locator('#bars button').count(),41);assert.equal(await p.locator('#compare tr').count(),2);
    assert.ok((await p.textContent('#fps')).startsWith(data.cases[k].Upgraded.fps.toFixed(2)));
    assert.ok((await p.textContent('#p95')).startsWith(data.cases[k].Upgraded.p95.toFixed(2)));
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);
   }
   await p.locator('#bars button').nth(16).focus();await p.keyboard.press('ArrowRight');
   assert.match(await p.textContent('#hover'),/^17 /);
   await p.evaluate(()=>window.scrollTo(0,0));
   await p.screenshot({fullPage:true,path:path.join(folder,'Performance_'+width+'.png')});
   await p.click('#expand');assert.equal(await p.locator('.asset').count(),21);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'expanded '+width);
   await p.click('#expand');assert.equal(await p.locator('.asset').count(),5);
   assert.equal(await p.locator('#parts tr').count(),8);
   assert.equal(await p.locator('#reads tr').count(),4);
   for(const key of Object.keys(lod.views)){
    await p.selectOption('#camera',key);
    await p.locator('#wipe img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    assert.ok((await p.textContent('#location-info')).startsWith(lod.views[key].title));
    assert.ok((await p.getAttribute('#open-auto','href')).endsWith(key+'_Auto.png'));
   }
   await p.click('#next'); assert.equal(await p.inputValue('#camera'),'Night');
   await p.click('#prev'); assert.equal(await p.inputValue('#camera'),'Crossing');
   await p.click('#reads button');assert.equal(await p.inputValue('#camera'),'Night');
   for(const n of [0,100,50]){
    await p.click('[data-split="'+n+'"]');assert.equal(await p.inputValue('#split'),String(n));
    assert.equal(await p.locator('#cursor').isVisible(),n===50);
   }
   await p.focus('#split');await p.keyboard.press('ArrowRight');assert.equal(await p.inputValue('#split'),'51');
   await p.click('#lod-parts summary');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'LOD width '+width);
   await p.click('#lod-parts summary');
   await p.click('[data-split="50"]');await p.evaluate(()=>window.scrollTo(0,0));
  }
  await p.goto(pathToFileURL(path.join(source,'index.html')).href+'#lod');
  assert.equal(new URL(p.url()).hash,'#lod');
  assert.deepEqual(errors,[]);
  console.log('PROFILE_PASS',total,'frames',data.textures.length,'texture readbacks',Object.keys(lod.views).length,'LOD pairs');
 }finally{await b.close();}
})().catch(e=>{console.error(e.message.slice(0,450),e.stack.slice(-238));process.exitCode=1;});
