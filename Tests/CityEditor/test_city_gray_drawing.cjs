/* 复核灰空间示意，含凹角、旋转、双向通行、门洞、贴图开关及旧房间图例兼容。 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const web='../../Scripts/LevelControl/Web/';
const G=require(web+'city_gray_drawing.js'),S=require(web+'city_plan_symbols.js'),P=require(web+'city_plan.js');
const browser={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve(web+'city_gray_drawing.js'),'utf8'),browser);
const box=(x,y,u,v)=>[[x-u,y-v],[x+u,y-v],[x+u,y+v],[x-u,y+v]];
let runs=0,count=0;
for(const [name,zone] of [['展销区 1','stone'],['体验区','wood'],['展厅','soft'],['收银台','outline'],
                           ['接待','stone'],['休闲区','wood'],['营业厅','outline'],['办公区','soft']]){
  for(const angle of [0,31,90,-113,181]){
    const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
    const at=([x,y])=>[x*c-y*s+156,y*c+x*s-501];
    const ring=[[0,0],[2240,0],[2240,1300],[1320,1300],[1320,840],[1120,840],[1120,1300],[0,1300]].map(at);
    if(angle<0)ring.reverse();
    const room={id:'z01',name,zone,ring};
    const lines=[[[0,430],[1820,430],[1820,1300]].map(at)];
    const walls=[{a:at([300,0]),b:at([300,1300]),thicknessCm:12,doors:[{offsetCm:965,widthCm:120}]}];
    const regions=[{ringsCm:[ring]}],occupied=[box(910,430,910,63),box(1820,865,63,435),
      box(300,650,6,650),box(300,965,121,62)].map(q=>q.map(at));
    const snapshot=JSON.stringify({room,lines,walls});
    assert.deepEqual(S.place({rooms:[room],walls}),[]);
    for(const scale of [.1,.18,.4,1]){
      const pieces=G.place(room,scale,lines,walls),svg=G.draw(room,scale,true,true,lines,walls);
      assert.equal(svg,browser.window.CityGrayDrawing.draw(room,scale,true,true,lines,walls));
      assert.match(svg,new RegExp('data-ip-label="z01" data-ip-zone="'+zone+'"'));
      assert.match(svg,/stroke-dasharray=/);
      assert.doesNotMatch(svg+G.defs(scale),/NaN|Infinity|undefined|<script|onclick|data-ip-shape/i);
      assert.doesNotMatch(G.draw(room,scale,false,false,lines,walls),/data-ip-symbol/);
      assert.equal(svg.includes('url(#ipFloor-'),zone!=='outline');
      assert.equal((svg.match(/data-ip-symbol=/g)||[]).length,pieces.length);
      assert(pieces.length>0,name+' '+angle+' '+scale);
      const obstacles=occupied.slice();
      for(const b of pieces){
        const shape=box(0,0,b.u,b.v).map(([x,y])=>[b.x+x*b.c-y*b.s,b.y+x*b.s+y*b.c]);
        assert(P.within(shape,regions));
        assert(!obstacles.some(o=>P.overlaps(shape,o)),name+' blocked circulation');
        obstacles.push(shape);
        count++;
      }
      runs++;
    }
    assert.equal(snapshot,JSON.stringify({room,lines,walls}));
  }
}
const small={zone:'stone',id:'zss',name:'<script>',ring:box(0,0,30,20)};
assert.doesNotMatch(G.draw(small,.2,true,true),/<script>|data-ip-symbol/);
assert.equal(G.draw({...small,zone:'toString'},.2,true,true),'');
assert.equal(G.draw(small,0,false,false),'');
assert.equal(G.defs(0),'');
console.log('CITY_GRAY_DRAWING_PASS',runs,'drawings',count,'symbols');
