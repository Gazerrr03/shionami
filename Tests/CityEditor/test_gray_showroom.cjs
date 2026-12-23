/* 参考图同类测试壳，28 × 49 m 为估算。未注明的四个小房间面积为回归测试值。 */
'use strict';
const {run,assert,path,fs}=require('./workbench_v4.cjs');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js'),{spawnSync}=require('child_process');
const b=R.create('test/gallery',[0,0,0],[]);b.priority='P1';b.name='城市展销中心';
Object.assign(b.params,{widthCm:2800,depthCm:4900,floors:2,use:'shop',corner:'square',priority:'P1',interior:'shop',entryWidthCm:230});
const s=R.init(b,[]),c=R.compose(b,[],s,R.solve(s));
const brief='展厅51.6㎡、展销区120.8㎡、体验区122㎡、展销区757.9㎡、库房14.2㎡、营业厅43.2㎡、收银区9.4㎡、休息室12.4㎡、仓库12.8㎡、试衣间16.7㎡';
run('ShowroomV7',{scene:{components:[c]}},async({p,frame,shot,load,root,dir})=>{
  const click=async sel=>{await p.click(sel);await frame();},act=k=>click('[data-ip="'+k+'"]');
  await p.evaluate(id=>CityEditor.openByAnchor(id),c.id);await click('#cityEditor [data-set="tab"][data-value="plan"]');
  // 手绘、编辑、清除纯灰空间。
  await act('zone');await act('zone-outline');
  const point=async(x,y)=>p.evaluate(([x,y])=>{
    const svg=document.getElementById('ipSvg'),v=new DOMPoint(x,-y).matrixTransform(svg.getScreenCTM());
    return [v.x,v.y];
  },[x,y]);
  await p.mouse.move(...await point(-520,800));await p.mouse.down();await p.mouse.move(...await point(520,-150),{steps:6});await p.mouse.up();await frame();
  assert.equal(await p.locator('#ipSvg [data-ip-zone=outline]').count(),1,await p.textContent('#ipNote'));
  await act('zone-wood');await act('shrink');
  assert.equal(await p.locator('[data-ip-zone=wood]').count(),1);
  const center=()=>p.locator('[data-ip-zone] polygon').first().evaluate(e=>{const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2];});
  const start=await center();
  await p.mouse.move(...start);await p.keyboard.down('Shift');await p.mouse.down();
  await p.mouse.move(start[0]+35,start[1]+12,{steps:4});await p.mouse.up();await p.keyboard.up('Shift');await frame();
  const moved=await center();assert(Math.abs(moved[0]-start[0]-35)<2&&Math.abs(moved[1]-start[1])<1,await p.textContent('#ipNote'));
  await act('del-zone');assert.equal(await p.locator('[data-ip-zone]').count(),0);
  await act('showroom');await p.fill('#ipBrief',brief);await act('generate');
  assert.equal(await p.locator('[data-ip-zone]').count(),6,await p.textContent('#ipNote'));
  assert.equal(await p.locator('[data-ip-hinge]').count(),4);
  await shot('Showroom');await act('routes');await shot('Floor');
  await act('split');await shot('Plan3D');await act('map');
  await click('#ipAI summary');await click('[data-ai=link]');
  await p.waitForFunction(()=>document.querySelector('[data-ai=link]').textContent==='断开连接');
  // 通过工程的 stdio MCP 服务读图，提交一次铺地精修并等待回执。
  function tool(args){
    const call={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'layout_room',arguments:args}};
    const code="import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl');import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]);import live_layout_mcp;live_layout_mcp.main()";
    const result=spawnSync(process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe',
      ['-B','-c',code,dir],{input:JSON.stringify(call)+'\n',encoding:'utf8',windowsHide:true,timeout:12000});
    assert.equal(result.status,0,result.stderr);const value=JSON.parse(result.stdout).result;
    assert(!value.isError,value.content[0]?.text);return JSON.parse(value.content[0].text);
  }
  const [{view}]=tool({action:'list'}).views,{context,version}=tool({action:'read',view});
  const room=context.level.rooms.find(r=>r.name==='展销区 2');
  assert(room.zone);
  assert(tool({action:'preview',view,version,proposal:{edits:[{op:'zone',id:room.id,text:'outline'}]}}).queued);
  await p.waitForFunction(()=>document.getElementById('ipAIStatus').textContent.includes('仅虚线'));await p.waitForTimeout(150);
  const current=tool({action:'read',view});
  assert(current.version>version);assert.match(current.receipt,/预览/);
  assert.deepEqual(context.level.walls,current.context.level.walls);
  assert.equal(current.context.level.rooms.find(r=>r.id===room.id).zone,'outline');
  await shot('Outline');await click('[data-ai=link]');await act('opt1');await act('assign');
  await click('#ceSave');await p.waitForFunction(()=>!document.getElementById('cityEditor').open&&!pending);
  const saved=load().objects[c.id],l=saved.cityPlan.levels[0];R.validate(saved);
  fs.writeFileSync(path.join(root,'Result.json'),JSON.stringify(saved));
  const net=require('../../Scripts/LevelControl/Web/city_plan.js').area(l.rooms.find(r=>r.id===room.id).ring)/10000;
  assert(Math.abs(net-757.9)<8);assert.equal(l.rooms.filter(r=>r.zone).length,6);
  console.log('PASS showroom / MCP stdio',net,l.walls.length);
},{width:1680,height:1140}).catch(e=>{console.error(e.stack);process.exitCode=1});
