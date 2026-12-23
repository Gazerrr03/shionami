// node --test Tests/CityEditor/test_road_tools.mjs
// 仅用合成厘米坐标和纯函数，无浏览器、服务或场景依赖。
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createRoadTools,moveRoadPoint,replaceRoad,sampleRoad} from '../../Scripts/LevelControl/Web/City/road-tools.js'
import {fit} from '../../Scripts/LevelControl/Web/City/street-stroke.js'

const original=createRequire(import.meta.url)('../../Scripts/LevelControl/Web/street_stroke.js')
const p=(x,y,z=0)=>[x,y,z]
const line=(id,a=p(0,0),b=p(6000,0),extra={})=>({id,a,b,...extra})
const curve=()=>line('arc',p(0,0),p(6000,0),{c1:p(2000,2000),c2:p(4000,2000)})
const rules=roads=>({version:1,network:true,radiusCm:600,roads,planting:{enabled:false},overrides:{},exclusions:[]})
const approx=(a,b,tolerance=.001)=>assert.ok(Math.abs(a-b)<tolerance,a+' ≠ '+b)
const event={button:0,isPrimary:true,pointerId:9}
const noSnap={ctrlKey:true},axis={shiftKey:true}
function freeze(obj){
  if(obj&&typeof obj==='object'){
    Object.freeze(obj)
    for(const v of Object.values(obj))freeze(v)
  }
  return obj
}
function setup(mode='draw',roads=[],opts={}){
  const s={mode,index:roads.length?0:-1,rules:freeze(rules(roads)),px:10,snap:true,ortho:false,
    overlay:null,commits:0,messages:[],...opts}
  const tools=createRoadTools({get:()=>s,
    onChange(rules,index){s.commits++;s.rules=freeze(rules);s.index=index},
    onSelect(i){s.index=i},paint(o){s.overlay=o},toast(m){s.messages.push(m)},onMode(m){s.mode=m}})
  const action=key=>(point,mods)=>tools[key]({...event,...mods},point)
  const down=action('down'),move=action('move'),up=action('up')
  const click=(a,e)=>{down(a,e);up(a,e)}
  const drag=(a,b,e)=>{down(a,e);move(b,e);up(b,e)}
  return {s,tools,down,move,up,click,drag,road:()=>s.rules.roads[s.index]}
}

test('单击连画、悬停、切换模式、二次结束和网格吸附',()=>{
  const {s,tools,click,move,down,road}=setup('draw',[],{template:{widthCm:1200,radiusCm:330,bikeCm:0,name:'不复制名称'}})
  click(p(2,3))
  assert.equal(s.commits,0)
  assert.deepEqual(s.overlay.anchor,p(0,0))
  move(p(2004,40))
  assert.equal(s.overlay.roads.length,1)
  assert.equal(s.rules.roads.length,0)
  tools.leave()
  assert.equal(s.overlay.roads,undefined)
  click(p(2004,40))
  assert.deepEqual(road(),{id:'road_1',a:p(0,0),b:p(2000,40),widthCm:1200,walkCm:300,bikeCm:0,
    depthCm:1200,frontCm:1200,radiusCm:330})
  tools.changeMode('curve')
  click(p(4900,1000))
  assert.deepEqual(road().a,p(2000,40))
  assert.ok(road().c1)
  tools.changeMode('draw')
  click(p(4900,3300))
  assert.equal(road().c1,undefined)
  assert.equal(s.commits,3)
  assert.equal(road().id,'road_3')
  down(p(0,0),{button:2})
  assert.equal(tools.active,false)
  assert.equal(s.overlay,null)
  tools.finish()
  assert.equal(s.commits,3)
})

test('拖画曲线、终点切线限幅、平滑续画和从 A、B 两侧延伸',()=>{
  const {s,tools,drag,click,road}=setup('curve')
  drag(p(0,0),p(6000,0))
  const first=road()
  assert.deepEqual(first.c1,p(2000,1200))
  assert.deepEqual(first.c2,p(4000,1200))
  assert.equal(sampleRoad(first).length,29)
  drag(p(12000,-1000),p(12000,11000))
  const second=road()
  assert.deepEqual(second.c1,p(8000,-1200))
  assert.deepEqual(second.b,p(12000,-1000))
  approx(second.b[1]-second.c2[1],.7*Math.hypot(6000,1000))
  tools.finish()
  tools.changeMode('move')
  assert.ok(tools.extend())
  click(p(12000,7000))
  assert.deepEqual(road().a,second.b)
  assert.equal(s.mode,'curve')
  s.index=0
  assert.ok(tools.extend('a'))
  click(p(-6000,-2000))
  assert.deepEqual(road().a,first.a)
  assert.deepEqual(road().c1,p(-2000,-1200))
})

test('Shift 即时正交，Ctrl 暂停道路和网格吸附，保留非网格起点',()=>{
  const {s,tools,click,move,road}=setup('curve',[line('diagonal',p(5000,0),p(9000,4000))])
  click(p(103,1213),noSnap)
  move(p(6201,1178))
  assert.ok(s.overlay.roads.at(-1).c1)
  tools.modifiers(axis)
  assert.deepEqual(s.overlay.target,p(6213,1213))
  assert.equal(s.overlay.roads.at(-1).c1,undefined)
  tools.modifiers({...axis,...noSnap})
  assert.deepEqual(s.overlay.roads.at(-1).b,p(6201,1213))
  assert.equal(s.overlay.target,undefined)
  click(p(6201,1178),axis)
  assert.deepEqual(road().a,p(103,1213))
  assert.deepEqual(road().b,p(6213,1213))
  tools.finish()
  s.ortho=true;s.snap=false
  click(p(1984,2781));click(p(2010,7003))
  assert.deepEqual(road().b,p(1984,7003))
})

test('正交轴命中弧线切点和同一曲线的第二个交点',()=>{
  const {s,click,tools,road}=setup('draw',[curve()])
  click(p(300,1500))
  click(p(3070,1580),axis)
  assert.deepEqual(road().b,p(3000,1500))
  tools.finish()
  click(p(7400,1125),noSnap)
  click(p(4520,1178),axis)
  approx(road().b[0],4500)
  assert.equal(road().b[1],1125)
  assert.equal(s.messages.length,0)
})

test('分支必须落在母路，改母路时按原参数跟随且保持支路切线',()=>{
  const {s,drag,tools,road}=setup('branch',[curve()])
  drag(p(12000,6000),p(16000,6000))
  assert.equal(s.commits,0)
  assert.match(s.messages.at(-1),/中线/)
  drag(p(3000,1540),p(3000,5900))
  assert.equal(s.mode,'draw')
  approx(road().a[0],3000);approx(road().a[1],1500)
  tools.changeMode('move')
  s.index=0
  drag(p(2000,2000),p(2000,4000))
  approx(s.rules.roads[1].a[1],2250)
  assert.deepEqual(road().c1,p(2000,4000))
  drag(p(4000,2000),p(4000,4000))
  approx(s.rules.roads[1].a[1],3000)
  assert.deepEqual(road().c2,p(4000,4000))
  const straight=replaceRoad(s.rules,0,line('arc'))
  approx(straight.roads[1].a[0],3000)
  assert.equal(straight.roads[1].a[1],0)
  assert.equal(s.commits,3)
})

test('移动整段同步端点和中间支路，Shift 脱开，取消拖动不进入历史',()=>{
  const roads=[line('main'),line('next',p(6000,0),p(9000,0)),
    line('branch',p(3000,0),p(3000,5000),{c1:p(3000,1300),c2:p(3000,3500)})]
  const {s,tools,down,move,up,drag}=setup('move',roads)
  assert.equal(down(p(4500,6000)),false)
  down(p(1500,0));move(p(1800,1320))
  assert.deepEqual(s.overlay.roads[1].a,p(6300,1320))
  assert.deepEqual(s.overlay.roads[2].a,p(3300,1320))
  assert.deepEqual(s.overlay.roads[2].c1,p(3300,2620))
  assert.equal(s.commits,0)
  assert.ok(tools.cancel())
  assert.equal(up(p(1800,1320)),false)
  assert.equal(s.rules.roads,roads)
  drag(p(1500,0),p(1500,2000))
  assert.deepEqual(s.rules.roads[1].a,p(6000,2000))
  drag(p(6000,2000),p(6057,3102),axis)
  assert.deepEqual(s.rules.roads[0].b,p(6057,3102))
  assert.deepEqual(s.rules.roads[1].a,p(6000,2000))
  assert.equal(s.commits,2)
})

test('面板改数值时平滑切线与三维高度不丢失，隔层与锁定段不动',()=>{
  const r=freeze(rules([curve(),
    line('adjoin',p(6000,0),p(10000,0),{c1:p(7000,-1000),c2:p(9000,-1000)}),
    line('elevated',p(6000,0,400),p(10000,0,400)),line('locked',p(6000,0),p(6000,4000),{locked:true})]))
  const moved=moveRoadPoint(r,0,'c2',p(4000,0))
  approx(moved.roads[1].c1[0],6000+Math.sqrt(2)*1000)
  assert.equal(moved.roads[1].c1[1],0)
  const changed=moveRoadPoint(moved,0,'b',p(6400,310,900))
  assert.deepEqual(changed.roads[0].b,p(6400,310))
  assert.deepEqual(changed.roads[0].c2,p(4400,310))
  assert.deepEqual(changed.roads[1].a,changed.roads[0].b)
  assert.deepEqual(changed.roads.slice(2),r.roads.slice(2))
  assert.equal(moveRoadPoint(r,3,'a',p(5000,500)),r)
  assert.equal(moveRoadPoint(r,0,'a',p(-1200,0),true).roads[1],r.roads[1])
  assert.deepEqual(r.roads[0],curve())
})

test('移动工具区分点选、外侧路面拖动和控制键临时取消吸附',()=>{
  const {s,click,drag,down,up,road}=setup('move',[line('a'),line('b',p(0,2000),p(6000,2000))])
  click(p(3000,2000))
  assert.equal(s.index,1)
  assert.equal(s.commits,0)
  const target={closest:()=>({dataset:{roadIndex:'1'}})}
  down(p(3000,2260),{target})
  up(p(3000,2660))
  assert.deepEqual(road().a,p(0,2400))
  drag(p(0,2400),p(34,78),noSnap)
  assert.deepEqual(road().a,p(34,78))
  drag(p(34,78),p(0,2020))
  drag(p(0,2020),p(34,78))
  assert.deepEqual(road().a,p(0,0))
})

test('异高道路可以点选编辑，吸附限于目标层，延伸继承选中断面',()=>{
  const elevated={widthCm:1360,bikeCm:135,walkCm:265,radiusCm:432}
  const {s,tools,drag,click,road}=setup('move',[line('ground'),
    line('bridge',p(0,2000,600),p(6000,2000,600),elevated),
    line('landing',p(6100,75,600),p(11200,3500,600))],{template:{widthCm:800,bikeCm:0}})
  drag(p(6000,2000),p(6040,50))
  assert.equal(s.index,1)
  assert.deepEqual(road().b,p(6100,75,600))
  assert.deepEqual(s.rules.roads[0].b,p(6000,0))
  tools.extend('a')
  click(p(-5200,2000))
  assert.deepEqual(road().b,p(-5200,2000,600))
  for(const [k,v] of Object.entries(elevated))assert.equal(road()[k],v)
})

test('拖回原位不重算支路，不写入空历史',()=>{
  const {s,down,move,up}=setup('move',[curve(),line('branch',p(3000,1500),p(3000,6500))])
  down(p(2000,2000));move(p(2500,3400));up(p(2000,2000))
  assert.equal(s.commits,0)
  assert.deepEqual(s.rules.roads[1].a,p(3000,1500))
})

const wave=Array.from({length:81},(_,i)=>p(i*250,i===80?0:Math.sin(i*Math.PI/40)*2400))
test('手绘拟合与旧工作台一致，松手前可随时切换正交，整笔一次入栈',()=>{
  for(const preview of [true,false])for(const pts of [wave,[p(0,0),p(1000,1000)]]){
    const opts={widthCm:1700,limit:47,preview}
    assert.deepEqual(fit(pts,opts),original.fit(pts,opts))
  }
  const {s,tools,down,move,up}=setup('stroke',[line('road_2',p(0,-5000),p(6000,-5000))])
  down(wave[0])
  wave.slice(1,-1).forEach(q=>move(q))
  tools.modifiers(axis)
  assert.equal(s.overlay.roads.length,2)
  assert.equal(s.overlay.roads.at(-1).c1,undefined)
  tools.modifiers({})
  assert.ok(s.overlay.roads.length>2)
  assert.equal(s.commits,0)
  up(wave.at(-1))
  assert.equal(s.messages.length,0)
  assert.equal(s.commits,1)
  assert.equal(s.rules.roads[1].id,'road_1')
  assert.equal(s.rules.roads[2].id,'road_3')
  const fitted=s.rules.roads.slice(1).map(({a,b,c1,c2})=>({a,b,c1,c2}))
  assert.deepEqual(fitted,original.fit(wave,{widthCm:1700,limit:47}))
  assert.equal(tools.active,false)
})

test('错误手势、容量、坐标和版本冲突不覆盖原路网',()=>{
  const {s,tools,down,up,drag,click}=setup()
  assert.equal(down(p(0,0),{isPrimary:false}),false)
  down(p(0,0))
  assert.equal(up(p(1000,0),{pointerId:7}),false)
  assert.equal(tools.active,true)
  tools.cancel()
  for(const b of [p(300,0),p(100001,0),p(1000001,100)])drag(p(0,0),b,noSnap)
  assert.equal(s.messages.length,3)
  assert.equal(s.commits,0)
  click(p(0,0));click(p(100,0))
  assert.ok(tools.active)
  tools.cancel()
  assert.equal(tools.active,false)
  down(p(0,0));s.rules=rules([line('other')]);up(p(0,2000))
  assert.match(s.messages.at(-1),/变更/)
  assert.equal(s.rules.roads.length,1)
  s.rules=rules(Array.from({length:48},(_,i)=>line('r'+i)))
  drag(p(0,0),p(0,2000))
  assert.match(s.messages.at(-1),/48/)
  assert.equal(s.commits,0)
})
