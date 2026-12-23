/** 实测本地库和临时工作台，不连接 NewMap。 */
'use strict';
const {run,assert,fs,path,read}=require('./workbench_v4.cjs');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const out=path.resolve('Saved/GardenWuchangQA');
fs.mkdirSync(out,{recursive:true});
process.env.TEMP=process.env.TMP=process.env.TMPDIR=path.resolve('Saved/Temp');
async function choose(p,series,count){
  await p.click('[data-panel=assets]');
  await p.click('#'+series+'Card');
  await p.waitForSelector('#entries button[data-key^="'+series+'/"]');
  assert.equal(await p.locator('#entries button').count(),count);
  await p.waitForFunction(()=>document.querySelector('#entries img').naturalWidth>0);
}
async function inspect(p,key,count){
  await p.click('#entries button[data-key="'+key+'"]');
  await p.waitForFunction(n=>objects.size===n,count);
  await p.selectOption('#whiteQuality','detail');
  await p.waitForFunction(n=>$('white').dataset.ready==='true'&&+$('white').dataset.items===n,count);
  const stats=await p.evaluate(()=>({...$('white').dataset}));
  console.log(key,stats);assert.equal(+stats.fallback,0);assert.ok(+stats.triangles>0);
  await p.screenshot({path:path.join(out,key.replace('/','_')+'.png')});
}
async function offline(){
  const b=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const errors=[];
  try{
    const p=await b.newPage({viewport:{width:1512,height:920},offline:true});
    p.setDefaultTimeout(17000);p.on('pageerror',e=>errors.push(e.message));
    await p.goto(pathToFileURL(path.resolve('LiveLayout.html')).href);
    await choose(p,'garden',67);
    await inspect(p,'garden/gallery',63);
    const rows=await p.evaluate(()=>GardenWuchang.catalog().map(r=>[r.key,GardenWuchang.design({key:r.key,instance:'qa',originCm:[0,0,0]}).components]));
    assert.equal(rows.length,159);
    for(const [k,items] of rows){
      const {components}=read('Content/LevelControl/BuildLibrary/'+k+'.json');
      assert.deepEqual(items.map(({kit,id,...c})=>({...c,id:id.replace('library/qa/','library/')})),JSON.parse(JSON.stringify(components)));
    }
    const check=await p.evaluate(async()=>{
      const unique=new Map();
      for(const {key} of GardenWuchang.catalog()){
        for(const c of GardenWuchang.design({key,instance:'qa',originCm:[0,0,0]}).components)unique.set(c.assetPath,c);
      }
      const result=await GardenWuchang.load([...unique.values()]);
      let triangles=0;
      for(const {positions} of result.values()){
        if(!positions.every(Number.isFinite))throw Error('无效坐标');
        triangles+=positions.length/9;
      }
      return [result.size,triangles];
    });
    console.log('all meshes',check);
    assert.deepEqual(check,[150,1212232]);assert.deepEqual(errors,[]);
  }finally{await b.close();}
}
async function online(){
  await run('GardenWuchang',{scene:{components:[]}},async({p,shot})=>{
    await choose(p,'wuchang',92);
    await shot('Library');
    await p.fill('#search','朱红门楼');
    assert.equal(await p.locator('#entries button').count(),2);
    await p.fill('#search','SM_Portal_Rosso_Open');
    assert.equal(await p.locator('#entries button').count(),1);
    await inspect(p,'wuchang/portal_rosso_open',6);
  });
}
(async()=>{await offline();await online();console.log('GARDEN_WUCHANG_PASS')})().catch(e=>{console.error(e);process.exitCode=1});

