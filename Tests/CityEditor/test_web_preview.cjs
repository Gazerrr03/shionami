/** 只读加载内置示例，对照 UE 母件的三角形和有效玻璃逐套检查网页预览。 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),temp=path.join(root,'Saved/Temp');
fs.mkdirSync(temp,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=temp;
const {chromium}=require('playwright');
const hash=x=>createHash('sha256').update(x).digest('hex');
const url=pathToFileURL(path.join(root,'LiveLayout.html')).href;
const presetNames=['straight_run','corner_shop','commercial_street','return_court'];
const snapshots=[10,6,19,15],triangles=[876,1868,1884,3572];
async function load(p){
  await p.goto(url);
  await p.setInputFiles('#jsonfile',path.join(root,'Examples/RainCrossing.json'));
  await p.waitForFunction(()=>objects.size===592&&!!document.body.dataset.painted);
}
async function verify(browser){
  const p=await browser.newPage({viewport:{width:1512,height:920},offline:true});
  p.setDefaultTimeout(16000);
  const errors=[], requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    if(/^https?:/.test(r.url()))errors.push('离线页面尝试外部请求');
    if(/city_(pbr|room|marso)_data\.js$/.test(r.url()))requests.push(path.basename(r.url()));
  });
  p.on('console',m=>{if(m.type()==='error'||/简化亮窗|切换为平面着色|快速材质预览/.test(m.text()))errors.push(m.text().slice(0,120));});
  p.on('dialog',d=>d.accept());
  const click=s=>p.locator(s).first().click(),val=async s=>p.locator(s).inputValue();
  const snapshot=async id=>{
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
    const canvas=p.locator('#'+id);
    const code=await canvas.evaluate(el=>el.getContext('webgl2').getError());
    assert.equal(code,0);
    return hash(await canvas.screenshot({animations:'disabled'}));
  };
  await load(p);
  for(const [width,height] of [[320,740],[390,844],[670,730],[820,740],[840,390]]){
    await p.setViewportSize({width,height});
    const rail=async id=>{
      await p.waitForFunction(id=>[...document.querySelectorAll('.dockPage')]
        .filter(x=>x.getBoundingClientRect().height>0).map(x=>x.id).join(',')===id,id);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    };
    await rail('panelScene');
    for(const [button,id] of [['[data-panel=scene]',''],['[data-panel=build]','panelBuild'],
      ['[data-panel=assets]','panelAssets'],['#showProps','inspector'],['#showChanges','changeSet'],['[data-panel=scene]','panelScene']]){
      await click(button);await rail(id);
    }
  }
  await p.setViewportSize({width:1512,height:920});
  assert.deepEqual(requests,[]);
  await click('#showProps');
  await click('#editKitNow');
  await p.waitForSelector('#fkModel[data-pbr=ready]');
  const meta=await p.evaluate(async()=>{
    const a=await CityPBR.load(),b=await CityPBR.load();
    return [a===b,Object.keys(a.parts).length,a.mesh.length/27,a.manifest,a.textures.map(t=>t.length),a.fp,a.facades.map(t=>t.length)];
  });
  assert.deepEqual(meta,[true,14,2864,hash(fs.readFileSync(path.join(root,'ArtSource/CityEditor/FacadeMeshes.json'))),
    [1048576,1048576,262144,262144],512,[9437184,9437184]]);
  for(const [i,preset] of presetNames.entries()){
    await click('[data-preset='+preset+']');
    const data=await p.evaluate(async preset=>{
      const bundle=await CityPBR.load(), api=CityKitLayout;
      const kit=api.solve(api.examples.get(preset).sequence);
      const expected=kit.placements.reduce((n,p)=>n+(bundle.parts[p.id][1]-bundle.parts[p.id][0])/27,0);
      return [CityPBR.panes(kit.modules,'id','office').length,+$('fkModel').dataset.panes,
              +$('fkModel').dataset.triangles,expected];
    },preset);
    assert.deepEqual(data,[snapshots[i],snapshots[i],triangles[i],triangles[i]],preset);
  }
  assert.deepEqual([...requests].sort(),['city_marso_data.js','city_pbr_data.js']);
  assert.equal(await val('#fkMaterial'),'marso');
  assert.equal(await p.locator('#fkModel').getAttribute('data-marso'),'ready');
  await click('[data-preset=corner_shop]');
  const finishes=new Set();
  const origin=await snapshot('fkModel');
  await p.locator('#fkColor').fill('#884422');
  assert.notEqual(await snapshot('fkModel'),origin);
  await p.locator('#fkColor').fill('#ffffff');
  assert.equal(await snapshot('fkModel'),origin);
  for(const key of ['marso','concrete','metal','stone','brick']){
    await p.selectOption('#fkMaterial',key);finishes.add(await snapshot('fkModel'));
  }
  assert.equal(finishes.size,5);
  await p.locator('#fkCoverage').press('Home');
  await p.waitForSelector('#fkModel[data-rooms=ready]');
  assert.equal(await val('#fkCoverage'),'0');
  const dark=await snapshot('fkModel');
  await p.locator('#fkCoverage').press('End');
  assert.equal(await val('#fkCoverage'),'100');
  const lit=await snapshot('fkModel');
  assert.notEqual(lit,dark);
  await click('#fkUndo');assert.equal(await val('#fkCoverage'),'0');
  await click('#fkRedo');assert.equal(await val('#fkCoverage'),'100');
  await click('#fkSave');await p.waitForFunction(()=>objects.size===593);
  assert.equal(await p.evaluate(()=>current().cityNight),100);
  await click('#facadeEdit');assert.equal(await val('#fkCoverage'),'100');
  await click('#fkBack');await click('[data-panel=build]');await click('#cityOpen');
  await p.waitForSelector('#ceModel[data-pbr=ready]');
  await click('[data-set=mode][data-value=form]');
  await click('[data-set=tab][data-value=facade]');
  const setNight=async n=>{await p.fill('#ceN-nightPercent',String(n));await p.press('#ceN-nightPercent','Tab');};
  await setNight(0);
  await p.waitForSelector('#ceModel[data-rooms=ready]');
  const off=await snapshot('ceModel');
  await setNight(100);
  assert.notEqual(await snapshot('ceModel'),off);
  assert.ok(await p.evaluate(()=>+$('ceModel').dataset.panes>0));
  assert.deepEqual([...requests].sort(),['city_marso_data.js','city_pbr_data.js','city_room_data.js']);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('PASS · 5 个窄屏、4 套组合共 50 片玻璃、2864 母件三角、5 饰面、亮窗变化与撤销重开，两个视图共用一次解码');
}
async function fallback(browser){
  const p=await browser.newPage({viewport:{width:1280,height:800},offline:true});
  p.setDefaultTimeout(10000);
  await p.addInitScript(()=>{
    const impl=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(name,...args){return name==='webgl2'?null:impl.call(this,name,...args);};
  });
  await load(p);
  await p.click('#editKitNow');
  await p.waitForSelector('#fkModel[data-cpu=true]');
  await p.click('[data-preset=straight_run]');
  assert.ok(await p.evaluate(()=>+$('fkModel').dataset.triangles>0));
  await p.click('#fkNight');
  assert.equal(await p.locator('#fkNight').getAttribute('aria-pressed'),'true');
  await p.close();
  console.log('PASS · 无 WebGL 2 时仍可切换组合与观察简化视图');
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  try{await verify(browser);await fallback(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
