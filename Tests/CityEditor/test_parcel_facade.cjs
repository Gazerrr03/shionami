/** 区域立面回归。仅内存构件，--json 可将装配样本传给后端校验。 */
'use strict';
const assert=require('node:assert/strict');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const S=require('../../Scripts/LevelControl/Web/city_skins.js');
const P=require('../../Scripts/LevelControl/Web/city_parts.js');
const A=require('../../Scripts/LevelControl/Web/parcel_facade.js');
const base={pattern:'project',material:'metal',window:'ribbon',color:'#667788',accent:'#FF9900',rhythm:'regular',litPct:63};
const lot={id:'site/1',positionCm:[1000,2000,125],sizeCm:[1800,1600],yawDegrees:0};
function make(priority='P2',setback=100,custom=false){
  const b=R.create('city/tower',[0,0,0],[]),s=R.init(b,[]);
  if(setback!==null){b.cityLotId=lot.id;R.applyFit(s,lot,setback);}
  Object.assign(s.params,{priority,floors:7,signType:'fascia',signText:'CITY'});
  if(custom){
    const sides=S.list(s),item=P.defaults(sides[0],'window','owner');
    item.enabled=false;
    s.envelope={version:1,faces:[S.defaults(sides[1])],pieces:[item],
      zones:[{id:'podium',fromFloor:1,toFloor:2,material:'brick',color:'#554433'}],
      openings:{style:'double',fromFloor:2,widthPct:66,heightPct:70,offsetX:0,offsetY:0}};
  }
  const c=R.compose(b,[],s,R.solve(s));
  return {...c,terrainShiftCm:125,editorGroup:'原楼组',customTag:'keep'};
}
const p2=make(),original=JSON.stringify(p2),outputs=[];
for(const pattern of ['flat','band','frame','fins','shade','bay','balcony','project','walk']){
  for(const rhythm of ['regular','alternate','center']){
    const options={...base,pattern,rhythm};
    const {building:c}=A.style(p2,options);
    R.validate(c);
    const rows=c.cityEnvelope.pieces;
    assert.ok(rows.length>=1&&rows.length<=4);
    assert.ok(rows.every(r=>r.fromFloor>=2&&r.toFloor<=7&&/^ai_[rz][0-9a-f]{8}$/.test(r.uid)));
    if(['project','bay'].includes(pattern))assert.ok(rows.every(r=>r.kind===pattern&&r.depthCm<=100));
    assert.equal(c.cityEnvelope.zones.length,2);
    assert.equal(c.cityNight,63);
    for(const k of ['id','cityLotId','cityLotFit','cityEntranceCm','terrainShiftCm','customTag','editorGroup',
      'sizeCm','positionCm','yawDegrees','planFootprintsCm'])assert.deepEqual(c[k],p2[k]);
    assert.deepEqual(c.cityForm,{...p2.cityForm,window:base.window});
    assert.deepEqual(A.style(c,options).building,c);
    outputs.push(c);
  }
}
assert.equal(JSON.stringify(p2),original);
const custom=make('P2',100,true);
custom.cityBoards=[{id:'sign_1',offsetCm:[0,750,340],yawDegrees:180,widthCm:240,heightCm:130}];
const edited=A.style(custom,base).building;
assert.deepEqual(edited.cityBoards,custom.cityBoards);
for(const k of ['zones','faces','openings'])assert.deepEqual(edited.cityEnvelope[k],custom.cityEnvelope[k]);
assert.deepEqual(edited.cityEnvelope.pieces[0],custom.cityEnvelope.pieces[0]);
assert.ok(edited.cityEnvelope.pieces.length>1);
const adSide=S.list({params:custom.cityForm,fit:custom.cityLotFit}).find(d=>d.a[1]===700&&d.b[1]===700);
assert.ok(!edited.cityEnvelope.pieces.some(p=>p.id===adSide.id));
const changed=structuredClone(outputs[0]);
changed.cityEnvelope.pieces[0].name='保留这条手工窗带';
const b=R.scan([changed])[0],s=R.init(b,[changed]);
const manual=R.compose(b,[changed],s,R.solve(s));
const redone=A.style(manual,{...base,pattern:'bay',color:'#BB8866'}).building;
assert.deepEqual(redone.cityEnvelope.pieces[0],changed.cityEnvelope.pieces[0]);
assert.ok(redone.cityEnvelope.pieces.slice(1).every(p=>p.kind==='bay'));
const narrow=A.style(make('P2',30),base);
assert.ok(narrow.notes.some(n=>n.includes('退界')));
assert.equal(narrow.building.cityEnvelope,undefined);
assert.ok(A.style(make('P2',null),base).building.cityEnvelope.pieces.length>0);
const p3=A.style(make('P3'),base);
assert.equal(p3.building.cityEnvelope,undefined);
assert.equal(p3.building.cityStyle.color,base.color);
assert.equal(p3.building.cityForm.window,base.window);
assert.ok(p3.notes.length);
const prior=make('P3');
delete prior.cityForm.priority;
const old=R.scan([prior])[0],state=R.init(old,[prior]);
const legacy=R.compose(old,[prior],state,R.solve(state));
assert.equal(A.style(legacy,base).building.cityForm.priority,'P3');
assert.throws(()=>A.style(make('P1'),base),/P1/);
assert.throws(()=>A.style({...p2,locked:true},base));
for(const bad of [{litPct:true},{material:'sky'},{accent:'#FFF'},{rhythm:'fast'},{pattern:'void'}])
  assert.throws(()=>A.style(p2,{...base,...bad}));
if(process.argv.includes('--json'))process.stdout.write(JSON.stringify([...outputs,edited,redone,narrow.building,p3.building]));
else console.log('ParcelFacade: 27 pattern/rhythm combinations, manual preservation, P1/P3 and setback checks OK');
