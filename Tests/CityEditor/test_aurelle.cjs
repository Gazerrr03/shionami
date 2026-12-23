/** 独立验证离线配方、白模几何和真实工作台选取流程。所有写入均在临时浏览器上下文和 Saved 下。 */
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {pathToFileURL,fileURLToPath}=require('node:url');
const root=path.resolve(__dirname,'../..');
const work=path.join(root,'Saved/Aurelle');
fs.mkdirSync(work,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=path.join(root,'Saved/Temp');
const {chromium}=require('playwright');
const kit=require('../../Scripts/LevelControl/Web/aurelle.js');
const all=kit.catalog(),source=path.join(root,'Content/LevelControl/BuildLibrary');
async function run(){
  assert.equal(all.length,50);
  let masters=[];
  for(const entry of all){
    const key=entry.key;
    const data=JSON.parse(fs.readFileSync(path.join(source,key+'.json'),'utf8'));
    const result=kit.design({key,originCm:[0,0,0],instance:'proof'});
    const clean=result.components.map(({kit,id,...item})=>({...item,id:id.replace('library/proof/','library/')}));
    assert.deepEqual(JSON.parse(JSON.stringify(clean)),JSON.parse(JSON.stringify(data.components)));
    if(entry.entryType==='module')masters.push(clean[0]);
  }
  const loaded=await kit.load(masters);
  assert.equal(loaded.size,44);
  let triangles=0;
  for (const {positions} of loaded.values()){
    assert.ok(positions.every(Number.isFinite));
    triangles+=positions.length/9;
  }
  assert.equal(triangles,122284);
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const p=await browser.newPage({viewport:{width:1512,height:920},offline:true});
  const errors=[];
  p.on('pageerror',err=>{console.error(err.message);errors.push(err.message)});
  p.on('dialog',d=>d.accept());
  p.setDefaultTimeout(12000);
  try{
    await p.goto(pathToFileURL(path.join(root,'LiveLayout.html')).href);
    await p.click('[data-panel=assets]');
    await p.click('#aurelleCard');
    await p.waitForSelector('#entries button[data-key="aurelle/clock"]');
    assert.equal(await p.locator('#entries [data-key^="aurelle/"]').count(),50);
    await p.waitForFunction(()=>document.querySelector('#entries img').naturalWidth>0);
    await p.screenshot({path:path.join(work,'resources.png'),animations:'disabled'});
    await p.click('#entries button[data-key="aurelle/clock"]');
    await p.waitForFunction(()=>objects.size===211);
    await p.selectOption('#whiteQuality','detail');
    await p.waitForFunction(()=>$('white').dataset.ready==='true' && +$('white').dataset.items>0);
    const stats=await p.evaluate(()=>({...$('white').dataset}));
    console.log({stats,triangles,entries:all.length,errors});
    assert.equal(+stats.fallback,0);
    assert.equal(+stats.instances,211);
    assert.equal(+stats.triangles,323732);
    assert.deepEqual(errors,[]);
    await p.screenshot({path:path.join(work,'white.png')});
    if(fs.existsSync(path.join(root,'library/kits/aurelle/index.html'))){
      await p.goto(pathToFileURL(path.join(root,'library/kits/aurelle/index.html')).href);
      await p.waitForSelector('#parts article');
      assert.equal(await p.locator('#parts article').count(),44);
      for(const b of await p.locator('#choose button').all()){
        await b.click();
        for(const href of await p.evaluate(()=>[document.querySelector('#large').href,document.querySelector('#recipe').href])){
          assert.ok(fs.existsSync(fileURLToPath(href)),href);
        }
      }
      await p.click('[data-key="clock"]');
      for(const href of await p.evaluate(()=>Array.from(document.querySelectorAll('a[href],img[src],script[src]'),n=>n.href||n.src))){
        assert.ok(href.startsWith('file:')&&fs.existsSync(fileURLToPath(href)),href);
      }
      await p.evaluate(()=>window.scrollTo(0,0));
      await p.locator('#hero').evaluate(el=>el.decode());
      await p.screenshot({path:path.join(work,'gallery.png')});
      await p.click('#subset');
      assert.equal(await p.locator('#parts article').count(),30);
      await p.click('#reset');
      await p.click('[data-key="gallery"]');
      await p.click('[data-view="2"]');
      await p.locator('#shot').evaluate(el=>el.decode());
      await p.locator('#windows').screenshot({path:path.join(work,'window-switch.png')});
      await p.click('[data-mode="arch"]');
      await p.click('[data-tool="Blender"]');
      assert.ok((await p.locator('#shot').getAttribute('src')).endsWith('arch2.png'));
      await p.locator('#find').fill('拱窗');
      assert.ok(await p.locator('#parts article').count()>0);
      for (const [width,height] of [[390,844],[1280,760]]){
        await p.setViewportSize({width,height});
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      }
      assert.deepEqual(errors,[]);
    }
  }catch(e){
    console.log(await p.evaluate(()=>[typeof objects==='undefined'?null:objects.size,document.querySelector('#white')?.dataset,document.querySelector('#whiteStatus')?.textContent]));
    await p.screenshot({path:path.join(work,'failure.png')});
    throw e;
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
