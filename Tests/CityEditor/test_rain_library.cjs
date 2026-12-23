/** node Tests/CityEditor/test_rain_library.cjs */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const R=require('../../Scripts/LevelControl/Web/rain_library.js');
const F=require('../../Scripts/LevelControl/Web/city_recipe.js');
const db=require('../../library/kits/rain_city/index.json');
const old=require('../../Saved/CityV4/Before_scene.json').components;
const examples=require('../../Examples/RainCrossing.json').components;
const clone=x=>JSON.parse(JSON.stringify(x));
const close=(x,y)=>assert(Math.abs(x-y)<.0003,[x,y].join(' versus '));
const byId=cs=>new Map(cs.map(c=>[c.id,c]));
function use(cs,{put,remove}){
  const rows=byId(cs);
  for(const k of remove)assert(rows.delete(k),k);
  for(const c of put)rows.set(c.id,c);
  return [...rows.values()];
}
const initial=JSON.stringify(old);
assert.deepEqual(byId(old),byId(examples));
assert.deepEqual(old,R.place('scene/rain'));
const library=R.catalog();
assert.equal(library.count,961);
for(const e of library.entries){
  const placed=R.place(e.key);
  assert.equal(placed.length,e.count);
  for(const q of placed)assert(R.asset(q.assetPath));
}
assert.equal(R.catalog('KAIRO').count>0,true);
assert.equal(R.catalog('斜向人行横道').entries.some(e=>e.kind==='marking'),true);
const example=R.place(old[0].id,[1,2,3],'new/id')[0];
assert.equal(example.id,'new/id');
assert.deepEqual(example.positionCm,[1,2,3]);
const id='rain/architecture/hub/core/skin';
const boards=R.signs(id,old);
assert(boards.length>=4);
assert.equal(boards.length,R.signs('rain/hub').length);
const ref=boards.find(a=>a.art==='sign01');
const other=boards.find(a=>a.hostId===ref.hostId&&a.id!==ref.id);
const edits={[ref.id]:{offsetCm:[5,10,15],widthCm:309,heightCm:542,yawDegrees:-14},
             [other.id]:{hidden:true}};
const changed=use(old,R.split(old,id,edits));
assert.equal(JSON.stringify(old),initial);
assert.equal(byId(changed).get(ref.id).sizeCm[0],309);
assert(!byId(changed).has(other.id));
const adjusted=R.signs(id,changed).find(a=>a.id===ref.id);
close(adjusted.yawDegrees,-14);
assert.equal(adjusted.heightCm,542);
assert.deepEqual(R.sync(changed),{put:[],remove:[]});
const moved=clone(changed);
const host=byId(moved).get(ref.hostId);
const prev=[...host.positionCm];
host.positionCm[0]+=141;
host.positionCm[1]-=15;
host.positionCm[2]+=250;
host.terrainShiftCm=250;
host.yawDegrees+=90;
const synced=use(moved,R.sync(moved)), child=byId(synced).get(ref.id);
close(child.positionCm[0],host.positionCm[0]-(adjusted.positionCm[1]-prev[1]));
close(child.positionCm[1],host.positionCm[1]+adjusted.positionCm[0]-prev[0]);
close(child.positionCm[2],adjusted.positionCm[2]+250);
close(child.yawDegrees,76);
assert.equal(child.terrainShiftCm,250);
assert.deepEqual(R.sync(synced),{put:[],remove:[]});
const replaced=use(changed,R.split(changed,id,{[ref.id]:{replacementId:other.id}}));
assert.equal(byId(replaced).get(ref.id).assetPath,other.component.assetPath);
assert.deepEqual(byId(use(replaced,R.split(replaced,id,null))),byId(old));
assert.throws(()=>R.split(old,id,{[ref.id]:{widthCm:-1}}));
assert.throws(()=>R.split(old,id,{[ref.id]:{yawDegrees:Infinity}}));
assert.throws(()=>R.split([...old,{id:ref.id}],id,edits));
assert.throws(()=>R.split(old.map(c=>c.id===ref.hostId?{...c,locked:true}:c),id,edits));
assert.throws(()=>R.split(old,id,{['unknown/id']:{hidden:true}}));
assert.throws(()=>R.place(old[1].id,[1,2,3],'../collide'));
const roots=[...new Set(db.signs.map(s=>s.buildingId))];
let all=old;
for (const anchor of roots) all=use(all,R.split(all,anchor,{}));
assert.equal(all.length,774);
assert.equal(R.signs(null,all).filter(s=>s.split).length,182);
assert.deepEqual(F.scan(all).map(b=>b.id),F.scan(old).map(b=>b.id));
assert.deepEqual(R.sync(all),{put:[],remove:[]});
for (const anchor of roots) all=use(all,R.split(all,anchor,null));
assert.deepEqual(byId(all),byId(old));
const context={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../../Scripts/LevelControl/Web/rain_library.js'),'utf8'),context);
const browser=context.window.RainLibrary;
assert(!browser.ready);
browser.load(clone(db));
assert.equal(JSON.stringify(browser.split(old,id,edits)),JSON.stringify(R.split(old,id,edits)));
console.log('RAIN_LIBRARY_OK',library.stats,'buildingSelect',F.scan(all).length);
async function verifyGeometry() {
  const G=require('../../Scripts/LevelControl/Web/rain_library_mesh.js');
  const pieces=Object.keys(db.assets).filter(k=>!db.assets[k].original)
    .map(assetPath=>({id:assetPath,assetPath}));
  assert.equal(pieces.length,198);
  assert(pieces.every(c=>G.has(c.assetPath)));
  const loaded=await G.load(pieces);
  const second=await G.load(pieces);
  assert.equal(loaded.size,198);
  let count=0;
  for(const [key,m] of loaded){
    assert.equal(second.get(key),m);
    assert(m.positions.every(Number.isFinite));
    assert.equal(m.positions.length,9*m.roles.length);
    assert.equal(m.colors.length,3*m.roles.length);
    count+=m.roles.length;
  }
  console.log('RAIN_CB01_OK',loaded.size,count);
}
verifyGeometry().catch(err=>{console.error(err);process.exitCode=1;});
