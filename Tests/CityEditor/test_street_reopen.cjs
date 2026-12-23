/** 原件有意缺两片。精模替代与重新打开后，只提示这两片，不能把旧灯杆和标志补回。 */
'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const file=process.argv[2]||'Examples/RainCrossing.json',source=read(file);
assert.ok(Array.isArray(source.components));
const absent=['rain/street/asphalt/skin','rain/street/cross/diagonal/skin'];
source.components=source.components.filter(c=>!absent.includes(c.id));
const number=source.components.length;
run('StreetReopen',{scene:source},async({p,root,load,ready,shot,prompts})=>{
  async function assets(){await p.click('#leftNav [data-panel="assets"]');}
  async function verifyGaps(){
    await assets();await p.click('#rainCard');await p.waitForSelector('#rbFill');
    assert.match(await p.textContent('#rbFill'),/· 2$/);
    await p.click('#rbClose');
  }
  const snapshot=load();
  assert.equal(Object.keys(snapshot.objects).length,number);
  await verifyGaps();
  for(const mode of ['Upgrade','Restore']){
    await p.click('#propsCard');await p.waitForSelector('#rb'+mode);
    assert.equal((await p.locator('#rb'+(mode==='Upgrade'?'Restore':'Upgrade')).count()),0);
    await p.click('#rb'+mode);await p.waitForFunction(()=>!pending&&!$('rainBrowser').open);await ready();
    const n=mode==='Upgrade'?number+61:number;
    assert.equal(Object.keys(load().objects).length,n);
    assert.match(prompts.at(-1),/179 组/);
    await p.reload();await ready();
    const fresh=load(),rows=Object.values(fresh.objects);
    assert.equal(rows.length,n);
    assert.deepEqual(fresh.street,snapshot.street);
    assert.ok(absent.every(id=>!fresh.objects[id]));
    if(mode==='Upgrade'){
      assert.equal(rows.filter(c=>c.streetPropOriginal).length,179);
      assert.equal(rows.filter(c=>c.streetPropV4).length,359);
      for(const c of Object.values(snapshot.objects))if(!c.id.startsWith('rain/street/'))assert.deepEqual(fresh.objects[c.id],c);
    }else assert.deepEqual(fresh.objects,snapshot.objects);
    await verifyGaps();await shot(mode);
  }
  fs.writeFileSync(path.join(root,'Stats.json'),JSON.stringify({source:number,reopened:number+61,restored:number,absent,prompts},null,2));
  console.log('STREET_REOPEN_PASS',number,number+61,number);
}).catch(e=>{console.error(String(e).slice(0,700),e.stack?.slice(-220));process.exitCode=1;});
