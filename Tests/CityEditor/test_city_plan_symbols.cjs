/* 线稿仅供阅读。以平面自己的几何算子独立复查占地、墙体、门前和门扇。 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src='../../Scripts/LevelControl/Web/';
const P=require(src+'city_plan.js'),S=require(src+'city_plan_symbols.js');
const browser={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve(src+'city_plan_symbols.js'),'utf8'),browser);
const rect=(g,x,y,u,v)=>[[-u,-v],[u,-v],[u,v],[-u,v]].map(([i,j])=>g.at(x+i,y+j));
const shape=b=>rect({at:(x,y)=>[b.x+b.c*x-b.s*y,b.y+b.s*x+b.c*y]},0,0,b.u,b.v);
let checks=0;
function verify(level){
  const original=JSON.stringify(level),pieces=S.place(level),svg=S.draw(level,.42);
  assert.equal(JSON.stringify(level),original);
  assert.equal(svg,browser.window.CityPlanSymbols.draw(level,.42));
  assert.doesNotMatch(svg,/NaN|Infinity|undefined|<script|onclick/i);
  if(pieces.length)assert.match(svg,/pointer-events="none"/);
  assert.equal((svg.match(/data-ip-symbol=/g)||[]).length,pieces.length);
  const obstacles=level.walls.map(P.shape);
  for(const w of level.walls)for(const d of w.doors){
    const g=P.frame(w);
    obstacles.push(rect(g,d.offsetCm,0,d.widthCm/2,90));
    obstacles.push(rect(g,d.offsetCm,d.swing*d.widthCm/2,d.widthCm/2+3,d.widthCm/2));
  }
  for(const a of pieces){
    const polygon=shape(a),room=level.rooms.find(r=>r.id===a.room);
    assert(P.within(polygon,[{ringsCm:[room.ring]}]),a.name+' crossed '+room.name);
    assert(!obstacles.some(q=>P.overlaps(polygon,q)),a.name+' blocked circulation');
    obstacles.push(polygon);
  }
  checks++;
  return pieces.map(a=>a.name);
}
function sample(name,angle,reverse=false,twoDoors=false){
  const c=Math.cos(angle),s=Math.sin(angle);
  const ring=[[0,0],[540,0],[540,480],[0,480]].map(([x,y])=>[Math.round(x*c-y*s),Math.round(y*c+x*s)]);
  const doors=[{offsetCm:270,widthCm:110,swing:1}];
  const walls=ring.map((a,i)=>({a,b:ring[(i+1)%4],thicknessCm:12,doors:i===0||twoDoors&&i===2?doors:[]}));
  return {rooms:[{id:'r1',name,ring:reverse?ring.slice().reverse():ring}],walls};
}
for(const [name,symbol] of [
  ['前台','counter'],['会议室','board'],['办公室 1','desk'],['开放办公区','bench'],['收银区','till'],
  ['茶水间','pantry'],['等候区','loveseat'],['展厅','display'],['仓库','rack'],['主卧','double'],
  ['客厅','sofa'],['餐厅','dining'],['厨房','kitchen'],['卫生间','wc'],['洗衣房','washer']
])for(const degree of [0,17,44,-92,163])for(const reversed of [false,true]){
  const plan=sample(name,Math.PI*degree/180,reversed);
  assert.ok(verify(plan).includes(symbol),name+' '+degree);
}
const through=sample('会议室',0,false,true);
verify(through);
for(const item of S.place(through))assert(!P.overlaps(shape(item),[[232,0],[308,0],[308,480],[232,480]]));
verify({walls:[],rooms:[{id:'r1',name:'展厅',ring:[[0,0],[600,0],[600,750],[340,750],[340,360],[305,360],[305,750],[0,750]]}]});
const tiny={walls:[],rooms:[{id:'r1',name:'主卧',ring:[[0,0],[75,0],[75,88],[0,88]]}]};
assert.deepEqual(verify(tiny),[]);
assert.equal(S.draw(tiny,.4),'');
assert.equal(S.draw(sample('书房',0),.02),'');
assert.equal(S.draw(null,.3),'');
const c=require('./plan_fixture.json'),state={params:c.cityForm,mass:c.cityMassing,access:c.cityAccess,fit:c.cityLotFit};
const G=require(src+'city_program.js');
for(const f of [1,2,3]){
  const ctx=P.context(state,f,{footprints:c.planFootprintsCm});
  for(const request of ['住宅','前台、3间办公室、会议室20㎡、茶水间，走廊1.5米','商店','门厅']){
    const {walls,rooms}=G.generate(ctx,request);
    const l=P.joinExterior({floor:f,walls,rooms},ctx).level;
    assert(verify(l).length>0);
  }
}
console.log('CITY_PLAN_SYMBOLS_PASS',checks,'layouts');
