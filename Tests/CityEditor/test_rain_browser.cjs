'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const L=require('../../Scripts/LevelControl/Web/rain_library.js'),R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const source=read('Examples/RainCrossing.json'),hub=R.scan(L.place('building/rain/hub'))[0];
const kit=read('library/kits/street_props_v4/index.json');
run('RainWeb',{scene:source},async({p,root,load,ready,frame,shot})=>{
  const rows=()=>Object.values(load().objects);
  const showing=async key=>p.waitForFunction(k=>$('rbModel').dataset.key===k&&+$('rbModel').dataset.triangles>0,key);
  const close=async()=>{await p.click('#rbClose');await p.waitForFunction(()=>!$('rainBrowser').open);};
  const open=async()=>{
    await p.evaluate(()=>RainBrowser.open());
    await p.waitForSelector('#rbList button');
  };
  const tab=k=>p.click('#rbTabs [data-cat="'+k+'"]');
  await p.click('#leftNav [data-panel="assets"]');await p.click('#rainCard');
  await p.waitForSelector('#rbPlan polygon');await shot('District');
  assert.equal(await p.locator('#rbList button').count(),23);
  assert.equal(await p.locator('#rbFill').count(),0);
  await tab('building');assert.equal(await p.locator('#rbList button').count(),46);
  await showing('building/rain/hub');
  await p.waitForFunction(()=>+$('rbModel').dataset.ads===17&&$('rbModel').dataset.adState==='ready');await shot('Hub');
  await p.fill('#rbX','-490');await p.fill('#rbY','-320');await p.fill('#rbZ','6');await p.fill('#rbYaw','63');
  await p.click('#rbCopy');await p.waitForFunction(()=>!$('rainBrowser').open);await ready();
  assert.equal(rows().length,source.components.length+hub.ids.length);
  const copies=R.scan(rows()).filter(b=>b.anchorId.startsWith('lib/'));
  assert.equal(copies.length,1);assert.equal(copies[0].ids.length,hub.ids.length);
  const sign=L.signs(copies[0].anchorId,rows())[0];
  assert.ok(sign.component.id.startsWith('lib/'));
  assert.ok(await p.evaluate(([id,sg])=>CityEditor.openAds(id,sg),[copies[0].anchorId,sign.id]));
  await p.click('[data-ad="toggle"]');await p.click('#ceSave');
  await p.waitForFunction(()=>!$('cityEditor').open);await ready();
  assert.ok(L.signs(copies[0].anchorId,rows())[0].hidden);
  assert.ok(!L.signs(hub.anchorId,rows())[0].hidden);
  await open();await tab('sign');assert.equal(await p.locator('#rbList button').count(),182);
  await p.fill('#rbFind','腕表');await p.waitForSelector('#rbAds');await p.click('#rbAds');
  await p.waitForSelector('#adUnit');assert.ok(['watchA','watchB'].includes(await p.inputValue('#adArt')));
  await p.click('#ceBack');await open();await tab('marking');
  assert.equal(await p.locator('#rbList button').count(),118);
  const first=L.catalog().entries.find(e=>e.kind==='marking');
  await showing(first.key);await shot('Markings');const n=rows().length;
  await p.click('#rbPin');const bounds=await p.locator('#plan').boundingBox();
  const x=bounds.x+bounds.width*.46,y=bounds.y+bounds.height*.43;
  await p.mouse.move(x,y);await p.waitForSelector('#rbGhost');
  await p.mouse.click(x,y);await p.waitForFunction(n=>objects.size>n,n);await ready();
  assert.equal(rows().length,n+1);assert.ok(rows().some(c=>c.rainSourceId===first.key&&!c.rainClone));
  await open();await tab('prop');assert.equal(await p.locator('#rbList button').count(),14);
  for(const item of kit.entries){
    await p.click('#rbList [data-key="'+item.key+'"]');await showing(item.key);
    await p.waitForFunction(()=>[...$('rbDetail').querySelectorAll('img')].every(im=>im.naturalWidth>0));
    assert.doesNotMatch(await p.textContent('#rbState'),/仅显示/);
    if(item.key==='TrafficHead'){
      await shot('Props');
      for(const button of await p.locator('#rbDetail [data-photo]').all()){
        await button.click();await p.waitForSelector('#rbPhoto img');await frame();
        if(await button.getAttribute('data-photo')==='2')await shot('PropsPBR');
      }
      await p.keyboard.press('Escape');assert.ok(await p.isHidden('#rbPhoto'));
      assert.ok(await p.isVisible('#rainBrowser'));
    }
  }
  await p.click('#rbCopy');await p.waitForFunction(()=>!$('rainBrowser').open);await ready();
  assert.ok(rows().some(c=>c.id.startsWith('lib/')&&c.assetPath.includes('StreetPropsV4')));
  await open();await tab('component');await p.fill('#rbFind','R750');
  assert.ok(await p.locator('#rbList button').count()>=1);await close();
  await p.evaluate(async()=>await patch([],['rain/street/asphalt/skin']));
  const count=rows().length;await open();await p.waitForSelector('#rbFill');
  assert.match(await p.textContent('#rbFill'),/1$/);await p.click('#rbFill');
  await p.waitForFunction(()=>!$('rainBrowser').open);await ready();
  assert.equal(rows().length,count+1);assert.ok(rows().some(c=>c.id==='rain/street/asphalt/skin'));
  await p.reload();await ready();assert.equal(R.scan(rows()).length,47);
  fs.writeFileSync(path.join(root,'Stats.json'),JSON.stringify({categories:L.catalog().stats,kit:kit.stats,revision:load().revision,items:rows().length},null,2));
  console.log('RAIN_BROWSER_PASS',load().revision);
}).catch(e=>{console.error(e);process.exitCode=1;});
