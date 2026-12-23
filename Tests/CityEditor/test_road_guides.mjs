// node --test Tests/CityEditor/test_road_guides.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {suggest} from '../../Scripts/LevelControl/Web/City/road-guides.js'

const p=(x,y,z=0)=>[x,y,z]
const origin=p(0,0)
const line=(a,b,extra={})=>({a,b,...extra})
const state=(roads=[],extra={})=>({rules:{roads},px:10,index:0,mode:'draw',quick:true,...extra})
const draw=(s,start,end,grid=end)=>suggest(s,start,end,{p:grid})
function hit(result,expected,label){
  assert.ok(result.guide,'需要显示引导线')
  assert.match(result.guide.label,label)
  assert.equal(result.p.length,3)
  expected.forEach((v,i)=>assert.ok(Math.abs(v-result.p[i])<.0001,JSON.stringify(result)))
  assert.deepEqual(result.target,result.p)
  assert.deepEqual(result.guide.b,result.p)
}

test('关闭快速、Ctrl、Shift、关吸附、手绘、移动时保留旧手势结果',()=>{
  const normal={p:p(2000,20)}
  for(const option of [{quick:false},{free:true},{ortho:true},{snap:false},{mode:'stroke'},{mode:'move'}]){
    assert.equal(suggest(state([],option),origin,p(2003,23),normal),normal)
  }
  const snapped={p:p(2012,26),target:p(2012,26)}
  assert.equal(suggest(state(),origin,p(2003,23),snapped),snapped)
})

test('水平垂直双向吸附，另一轴仍取既有网格坐标',()=>{
  const s=state(),a=p(17,26)
  hit(draw(s,a,p(2001,46),p(2000,50)),p(2000,26),/水平/)
  hit(draw(s,a,p(-3002,34),p(-3000,30)),p(-3000,26),/水平/)
  hit(draw(s,a,p(-12,4053),p(-10,4050)),p(17,4050),/垂直/)
  hit(draw(s,a,p(34,-4053),p(30,-4050)),p(17,-4050),/垂直/)
})

test('屏幕阈值随缩放变化，偏离较大的短线和普通自由角不受影响',()=>{
  const normal={p:p(5000,60)}
  hit(suggest(state(),origin,normal.p,normal),p(5000,0),/水平/)
  assert.equal(suggest(state([],{px:5}),origin,normal.p,normal),normal)
  for(const q of [p(5000,71),p(420,60),p(100,2),p(3500,2450),p(2000,2003)]){
    const regular={p:q}
    assert.equal(suggest(state(),origin,q,regular),regular)
  }
})

test('从斜路任一端续画，按现有段延长，反向不延伸',()=>{
  const r=line(p(-4000,-2000),origin)
  const s=state([r])
  hit(draw(s,r.b,p(3990,2020)),p(4000,2000),/延长/)
  hit(draw(s,r.a,p(-7990,-4020)),p(-8000,-4000),/延长/)
  assert.equal(draw(s,r.b,p(-3990,-2020)).guide,undefined)
})

test('以斜路为基准做相对正负 45°、正负 90° 转向，角度独立于世界轴',()=>{
  const s=state([line(p(-4000,-2000),origin)])
  hit(draw(s,origin,p(970,3010)),p(1000,3000),/45°/)
  hit(draw(s,origin,p(3010,-970)),p(3000,-1000),/45°/)
  hit(draw(s,origin,p(-980,2010)),p(-1000,2000),/90°/)
  hit(draw(s,origin,p(1020,-1990)),p(1000,-2000),/90°/)
})

test('曲线使用端点切线，控制柄重合时回退到下一有效方向',()=>{
  const curve=line(p(-6000,0),origin,{c1:p(-4000,-2000),c2:p(-2000,-1000)})
  const s=state([curve],{mode:'curve'})
  hit(draw(s,origin,p(3990,2020)),p(4000,2000),/延长/)
  hit(draw(s,curve.a,p(-8030,1970)),p(-8000,2000),/延长/)
  hit(draw(state([{...curve,c2:origin}]),origin,p(3990,2020)),p(4000,2000),/延长/)
})

test('只向同标高的近邻端点对齐，可从邻路切线向外延长',()=>{
  const ref=p(3100,1200)
  const s=state([line(p(600,200),ref)])
  const first=draw(s,origin,p(3140,2350))
  hit(first,p(3100,2350),/垂直对齐/)
  assert.deepEqual(first.guide.a,ref)
  hit(draw(s,origin,p(4400,1245)),p(4400,1200),/水平对齐/)
  hit(draw(s,origin,p(4088,1630)),p(4100,1600),/延长/)
  assert.equal(draw(s,origin,p(3140,4200)).guide,undefined)
  assert.equal(draw(s,p(0,0,600),p(3140,2350,600)).guide,undefined)
  hit(draw(s,p(0,0,600),p(3140,28,600)),p(3140,0,600),/水平/)
})

test('矩形转角双约束命中，若交点超出阈值则仅保留一个方向',()=>{
  const ref=p(4000,1500)
  const s=state([line(p(1000,1500),ref)])
  const first=draw(s,origin,p(4030,40))
  hit(first,p(4000,0),/对齐/)
  assert.deepEqual(first.guide.a,ref)
  const second=draw(s,origin,p(4060,60))
  assert.ok(second.p[0]!==4000||second.p[1]!==0)
  assert.ok(Math.hypot(second.p[0]-4060,second.p[1]-60)<=70)
})

test('按住 Ctrl 后恢复网格前的结果，重复计算不会修改冻结输入',()=>{
  const freeze=obj=>{
    if(obj&&typeof obj==='object'){
      Object.freeze(obj)
      for(const value of Object.values(obj))freeze(value)
    }
    return obj
  }
  const s=freeze(state([line(p(-4000,-2000),origin)])),q=freeze(p(970,3010)),normal=freeze({p:q})
  const first=suggest(s,origin,q,normal)
  assert.equal(suggest({...s,free:true},origin,q,normal),normal)
  assert.deepEqual(suggest(s,origin,q,normal),first)
  assert.deepEqual(normal.p,p(970,3010))
})

test('不把有效路段拖到 4 米下限以内，不跨越工程坐标边界',()=>{
  const normal={p:p(399,30)}
  assert.equal(suggest(state(),origin,normal.p,normal),normal)
  const a=p(998000,0),s=state([line(p(994000,-2000),a)])
  const near={p:p(999999,1050)}
  assert.equal(suggest(s,a,near.p,near),near)
})
