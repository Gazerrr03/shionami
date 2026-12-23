'use strict';
// 默认只用内存样本。--draft 只读当前草案，--emit 向 Python 校验器传递装配表。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const form=require('../../Scripts/LevelControl/Web/city_form.js');
const recipe=require('../../Scripts/LevelControl/Web/city_recipe.js');
const finish=require('../../Scripts/LevelControl/Web/city_facade_finish.js');
const shared={widthCm:1860,depthCm:1670,groundCm:445,floors:6,bays:4,radiusCm:350,
  entryWidthCm:240,window:'tall',sillCm:62,windowHeightCm:216};
const specs=[
  {...shared,priority:'P2',signType:'fascia',signText:'KAIO',use:'shop',corner:'round',corners:'right'},
  {...shared,priority:'P1',interior:'lobby',use:'office',window:'ribbon',corner:'chamfer',bays:2},
  {...shared,use:'home',annex:'back',recess:'both',recessCm:245,window:'grid'},
  {...shared,priority:'P3',window:'solid',corner:'square',canopy:false},
  {...shared,priority:'P1',interior:'shop',window:'curtain',use:'mixed',recess:'arcade',bays:13},
  {...shared,floors:1,widthCm:760,bays:1,entryOffsetCm:-98,window:'ribbon',corner:'round'},
  {...shared,floors:40,widthCm:5600,depthCm:2100,bays:11,window:'ribbon',recess:'balcony'}
];
const pairs=[],report=[];
function check(params,original){
  const args=[original?.cityLotFit,original?.cityMassing,original?.cityAccess,original?.cityPlan];
  const normal=form.build({...params,facadeFinish:undefined},...args);
  const street=form.build({...params,facadeFinish:'street'},...args);
  const {parts,notes,...geometry}=street;
  const prior=normal.parts,n=prior.length,delta=parts.slice(n);
  assert.equal(street.params.facadeFinish,'street');
  assert.ok(!Object.hasOwn(normal.params,'facadeFinish'));
  assert.deepEqual(form.build(street.params,...args).parts,parts,'重复生成的实体与顺序必须一致');
  const back=form.build({...street.params,facadeFinish:'basic'},...args);
  assert.deepEqual(back.params,normal.params,'关闭后恢复标准参数');
  assert.deepEqual(back.parts,prior,'关闭后恢复标准外形');
  assert.deepEqual(geometry.footprints,normal.footprints);
  assert.deepEqual(geometry.entranceCm,normal.entranceCm);
  assert.equal(JSON.stringify(geometry.access),JSON.stringify(normal.access));
  assert.equal(geometry.heightCm,normal.heightCm);
  assert.ok(parts.length<=12000&&delta.length<=390);
  assert.equal(parts.length,new Set(parts.map(r=>r[0])).size);
  if(!original)assert.ok(delta.length>0);
  if(params.priority==='P3')assert.ok(delta.length<=112);
  if(original&&!params.facadeFinish)assert.equal(JSON.stringify(prior),original.cityModules);
  for(let i=0;i<n;i++){
    const r=parts[i],b=prior[i];
    assert.equal(r[0],b[0]);
    if(b[11]||!/\/(?:display|strip|cap)$/.test(b[0])||!b[0].includes('/f1/'))assert.deepEqual(r,b);
    if(r[6]!==b[6]){
      assert.equal(r[11],false);
      assert.ok(r[6]<=b[6]&&r[7]<b[7]&&r[8]<=b[8]);
    }
  }
  for(const r of delta){
    assert.match(r[0],/^(?:main|annex)\/f\d+\/finish\/[a-zA-Z0-9_./-]+$/);
    assert.ok(r[0].length<=80);
    assert.ok(!/(\/plan\/|\/priority\/|\/access\/|\/real\/|\/post$)/.test(r[0]));
    assert.ok(['inner','wall','base','frame','trim'].includes(r[1]));
    assert.equal(r[2],'box');
    assert.equal(r[11],false);
    assert.ok(r.slice(3,10).every(Number.isFinite));
    assert.ok(r.slice(6,9).every(x=>x>.2));
  }
  const copy=structuredClone(parts);
  assert.deepEqual(finish.apply(copy,street.params),[]);
  assert.deepEqual(copy,parts);
  const b={anchorId:original?.id||'facade/test'+pairs.length,id:original?.cityKey||'tmp',
    name:'街角',group:'test',cityLotId:original?.cityLotId};
  const state={name:b.name,positionCm:original?.positionCm||[0,0,0],yawDegrees:original?.yawDegrees||22,
    style:original?.cityStyle||recipe.style('stone'),nightPercent:original?.cityNight??55,
    fit:args[0],mass:args[1],access:args[2],plan:args[3]};
  const edit=model=>recipe.compose(b,original?[original]:[],state,model);
  const pair=[edit(normal),edit(street)];
  pair.forEach(c=>recipe.validate(JSON.parse(JSON.stringify(c))));
  pairs.push(pair);
  report.push({name:original?.editorLabel||'fixture'+pairs.length,base:n,added:delta.length,total:parts.length});
  return {normal,street,delta};
}
const demo=check(specs[0]);
for(const key of ['grille','fin','slat','transom','foot','weight','arc0']){
  assert.ok(demo.delta.some(r=>r[0].includes(key)),'缺少 '+key);
}
const arc=demo.delta.filter(r=>r[0].includes('/head/arc'));
assert.equal(arc.length,16,'弧顶按原 16 段弦完整收口');
for(let i=1;i<16;i++)assert.ok(Math.abs(arc[i][9]-arc[i-1][9]-90/16)<.002);
for(const p of specs.slice(1))check(p);
const spare=structuredClone(demo.normal.parts),base=spare.length;
finish.apply(spare,demo.street.params,{limit:base});
assert.deepEqual(spare,demo.normal.parts,'无预算时不改变任何实体');
const plan=['main/f1/plan/guard','wall','box',0,0,200,200,25,400,0,1,true];
spare.push(plan);
finish.apply(spare,demo.street.params,{limit:base+21});
assert.ok(spare.length<=base+21);
assert.deepEqual(spare[base],plan);
if(process.argv.includes('--draft')){
  const draft=JSON.parse(fs.readFileSync(path.join(root,'Saved/LiveLayout/NewMap/draft.json'),'utf8'));
  for(const c of Object.values(draft.objects)){
    if(c.kind===recipe.kind&&c.cityForm&&!c.cityDetail)check(c.cityForm,c);
  }
}
if(process.argv.includes('--emit'))process.stdout.write(JSON.stringify(pairs));
else console.table(report);
