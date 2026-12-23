/** test_detail_page.py 传入受限预览数据，直接执行网页的 CityDetail / CityRecipe。 */
'use strict';
const assert=require('node:assert/strict');
const input=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
global.window={};
require('../../Scripts/LevelControl/Web/city_detail.js');
const D=window.CityDetail;
const preview=D.put(input.preview);
let c=input.component;
if(!c&&input.exchange){
  const b=R.create('demo',[0,0,0],[]),s=R.init(b,[]);
  Object.assign(s.params,{priority:'P1',interior:'lobby'});
  const next=R.fromMass(b,s,input.exchange);
  c=R.compose(b,[],next.state,next.model);
}
if(c)R.validate(c);
else c={cityDetail:{version:1,digest:preview.digest,mode:preview.mode},cityMassing:{offsetCm:[0,0],levelsCm:[0,800]},
        positionCm:[0,0,0],yawDegrees:0};
const poses=[];
const transform=(item,x,y,z)=>[...R.transform(item,[x,y]),item.positionCm[2]+z];
assert(D.white(c,(id,pos,a,size,tint,build)=>{
  if(id!=='box'){
    const verts=build();
    assert(verts.length>0&&verts.length%12===0);
  }
  poses.push({id,pos,yaw:a*180/Math.PI,size});
},transform));
assert.equal(poses.length,preview.instances.filter(i=>i.visible).length);
let opaque=0,transparent=0,proxies=0;
const model={detail:c.cityDetail,detailMass:c.cityMassing,levelsCm:c.cityMassing.levelsCm};
for(const glass of [false,true]){
  D.fill({piece(row){assert.equal(row[2],'box');proxies++},
    vertex(x,y,z,n,color,role,floor){
      assert([x,y,z,...n,...color].every(Number.isFinite));
      assert(floor>=1&&floor<model.levelsCm.length);
      if(glass){assert.equal(role,14);transparent++}
      else {assert.notEqual(role,14);opaque++}
    }},model,glass);
}
assert.equal(opaque%3,0);assert.equal(transparent%3,0);
process.stdout.write(JSON.stringify({poses,opaque:opaque/3,transparent:transparent/3,proxies,component:c}));
