/* 关卡模式和深化工具共用同一份临时草案。--snapshot 只把当前街区的两个 JSON 复制到隔离目录。 */
'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const snapshot=process.argv.includes('--snapshot');
function fixture(){
  if(snapshot){
    const copy=k=>fs.readFileSync(path.resolve('Saved/LiveLayout/NewMap',k+'.json'));
    return {scene:copy('scene'),draft:copy('draft')};
  }
  const c=read(path.join(__dirname,'plan_fixture.json')),b=R.scan([c])[0],s=R.init(b,[c]);
  return {scene:{components:[R.compose(b,[c],s,R.solve(s))]}};
}
const root=path.resolve('Saved/Temp/WorkspaceQA',snapshot?'NewMap':'Workspace');
run(root,fixture(),async({p,frame,shot,ready,prompts})=>{
  const click=async sel=>{await p.click(sel);await frame();};
  const mode=async name=>{
    const sel='#workModes [data-work="'+name+'"]';
    if(!await p.isVisible(sel))await click("#refineToggle");
    await click(sel);
    assert.equal(await p.getAttribute(sel,'aria-pressed'),'true');
  };
  const width=sel=>p.locator(sel).evaluate(el=>el.clientWidth);
  const view=async k=>assert.equal(await p.getAttribute('#modes [data-mode='+k+']','aria-pressed'),'true');
  const close=async()=>{
    await p.keyboard.press('Escape');await p.waitForSelector('#cityEditor[open]',{state:'hidden'});
  };
  await view('model');
  assert.equal(await p.locator('#workModes [data-work]').count(),6);
  assert.equal(await p.locator('#workModes button:visible').count(),4);
  assert.equal(await p.getAttribute('body','data-work'),'draw');
  await mode('city');
  assert.equal(await p.locator('#panelBuild .siteStep:visible').count(),4);
  assert(await p.isVisible('#openBlocks'));assert.equal(await p.locator('#blockUpdate,#openGrowth,#openSpaces').count(),0);
  await shot('01-city');
  const cityWidth=await width('#plan');
  for(const side of ['Left','Right']){
    await click('#toggle'+side);assert.ok(await width('#plan')>cityWidth);
    await click('#toggle'+side);
    const handle=p.locator('#resize'+side);
    await handle.press(side==='Left'?'ArrowRight':'ArrowLeft');await frame();
    assert.ok(await width('#plan')<cityWidth);
    await handle.press('Home');await frame();
  }
  await click('#modes [data-mode=both]');
  const size=await width('#plan');
  await p.locator('#viewDivider').press('ArrowRight');await frame();
  assert.ok(await width('#plan')>size);
  assert.ok(Number(await p.getAttribute('#viewDivider','aria-valuenow'))>50);
  await p.locator('#viewDivider').press('Home');await frame();
  assert.equal(await p.getAttribute('#viewDivider','aria-valuenow'),'50');
  await click('#modes [data-mode=plan]');
  await click('#openTerrain');assert.ok(await p.isVisible('#siteInspector #terrainPanel'));
  await click('#street');assert.ok(await p.isVisible('#siteInspector #roads'));
  if(!snapshot){
    await click('#roadExample');await p.waitForFunction(()=>StreetCanvas.precise);
    await click('#generate');await p.waitForFunction(()=>!StreetCanvas.active&&draft.streetReview?.lots?.length>=4);
    await ready();
  }else await click('#roadExit');
  await view('plan');
  const revision=await p.evaluate(()=>draft.revision);
  await click('#openParcels');assert.ok(await p.isVisible('#siteInspector #parcelPanel'));
  await click('#parcelIndex button:nth-child(4)');
  for(const sel of ['#objectPath','#selected'])assert.match(await p.textContent(sel),/04 号地块/);
  await shot('02-parcel');
  await click('#parcelExit');
  await view('plan');
  await click('#showChanges');
  const counts=await p.locator('#deltaList summary b').allTextContents();
  const total=Number(await p.textContent('#deltaCount'));
  assert.equal(counts.reduce((a,b)=>a+Number(b),0),total);
  assert.ok(await p.locator('#deltaList details:not([open])').count());
  await shot('03-review');
  await click('#deltaList details:not([open]) summary');
  const more=p.locator('#deltaList [data-more]:visible').first();
  if(await more.count()){
    const count=await p.locator('#deltaList [data-locate]').count();
    await more.click();assert.ok(await p.locator('#deltaList [data-locate]').count()>count);
  }
  await click('#showProps');
  const key=await p.evaluate(()=>CityEditor.list().find(b=>b.source==='param'&&
    !b.ids.some(id=>objects.get(id)?.cityDetail?.mode==='complete')&&b.priority==='P1')?.anchorId);
  assert.ok(key,'需要一栋可编辑的 P1 样例楼');
  await mode('building');await view('model');
  await p.fill('#designSearch',key);
  await click('#designList [data-select-building]');
  assert.equal(await p.locator('#designList .picked').count(),1);
  const name=await p.innerText('#designSelection');
  assert.ok((await p.textContent('#objectPath')).includes(name));
  await p.fill('#designSearch','');await shot('04-building');
  await click('#objectPath [data-path=group]');
  assert.ok(await p.isVisible('#buildingTree .picked'));
  await click('#leftNav [data-panel=build]');
  await click('#designActions [data-page=volume]');
  assert.deepEqual(await p.locator('#ceTabs .ce-category>b').allTextContents(),['基础','形体','外观','内部','附属']);
  assert.equal(await p.getAttribute('#ceTabs [data-value=volume]','aria-pressed'),'true');
  await shot('05-volume');await close();
  await mode('interior');await view('plan');
  await click('#designActions [data-page=plan]');
  await p.waitForSelector('#ipSvg');
  assert.equal(await p.innerText('#ceWork'),'室内设计');
  await shot('06-interior');await close();
  await mode('draw');await click('#drawBar [data-draw-tool=arc_wall]');
  assert.ok(await p.isVisible('#tools [data-tool=arc_wall].on'));
  await click('#fit');await shot('07-draw');await p.keyboard.press('Escape');
  await mode('assets');await view('model');await shot('08-assets');
  await p.fill('#assetFilter','立面');
  assert.ok(await p.isVisible('#kitCard'));assert.ok(!await p.isVisible('#gardenCard'));
  const exports=[];
  p.on('request',r=>{if(r.url().endsWith('/export-ue'))exports.push(r.url());});
  await click('#fileToggle');assert.ok(await p.isVisible('#downloadScene'));
  const [dl]=await Promise.all([p.waitForEvent('download'),click('#downloadScene')]);
  assert.match(dl.suggestedFilename(),/components.*\.json$/);assert.deepEqual(exports,[]);
  assert.ok(!await p.isVisible('#fileCommands'));
  await click('#ueToggle');assert.ok(await p.isVisible('#preview'));assert.ok(!await p.isVisible('#save'));
  await p.keyboard.press('Escape');
  await mode('city');
  for(const w of [1920,1280,1024,960,820,680,390,320]){
    await p.setViewportSize({width:w,height:800});await frame();
    assert.ok(await p.evaluate(()=>[...$('workModes').children,$('ueToggle'),$('fileToggle')].every(b=>{
      const r=b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    })),w+' 模式或菜单被遮挡');
    if(w===390||w===1024)await shot('09-width-'+w);
  }
  if(!await p.isVisible('#openParcels'))await click('#leftNav [data-panel=build]');
  await click('#openParcels');
  assert.ok(await p.isVisible('#siteActions #parcelExit'));
  await click('#parcelExit');
  await click('#fileToggle');
  const menu=await p.locator('#fileCommands').boundingBox();
  assert.ok(menu.x>=0&&menu.x+menu.width<=320);
  await p.keyboard.press('Escape');
  await p.setViewportSize({width:820,height:780});
  await mode('building');await p.fill('#designSearch',key);
  await p.locator('#designList [data-select-building]').dblclick();
  await p.waitForSelector('#cityEditor[open]');await click('#ceMenu');
  await click('#ceTabs [data-value=volume]');assert.ok(await p.isVisible('#ceFields'));
  await close();
  assert.equal(await p.evaluate(()=>draft.revision),revision);
  assert.deepEqual(prompts,[]);
  console.log('PASS workspace',root,'·',total,'changes',counts.join(' + '));
},{width:1440,height:900}).catch(e=>{console.error(e.stack);process.exitCode=1;});
