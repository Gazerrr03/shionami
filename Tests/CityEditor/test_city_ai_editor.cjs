/* 隔离浏览器测试。--codex 才会向本机已登录的 Codex 发出真实的出图与精修请求。 */
'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const c=read(path.join(__dirname,'plan_fixture.json')),key=c.id,b=R.scan([c])[0],s=R.init(b,[c]);
const live=process.argv.includes('--codex'),small=process.argv.includes('--laptop');
const loaded=R.compose(b,[c],s,R.solve(s));
const brief='展厅、2个展销区、体验区、库房、营业厅、收银区、休息室、仓库、试衣间，通道1.8米';
run(live?'GrayCodex':small?'GraySmall':'GrayV7',{scene:{components:[loaded]}},async({p,root,frame,shot,ready,load,dir})=>{
  const click=async sel=>{await p.click(sel);await frame();};
  const action=k=>click('[data-ip="'+k+'"]'),ai=k=>click('[data-ai="'+k+'"]');
  const open=async()=>{
    await p.evaluate(id=>CityEditor.openByAnchor(id),key);
    await p.waitForSelector('#cityEditor[open]');await click('#cityEditor [data-set="tab"][data-value="plan"]');
    await p.waitForSelector('#ipSvg');
  };
  const floor=async n=>{await p.selectOption('#ipFloor',String(n));await frame();};
  const text=()=>p.textContent('#ipAIStatus');
  const expand=async()=>{if(!await p.locator('#ipAI').evaluate(el=>el.open))await click('#ipAI summary');};
  const edit=async(k,v)=>{
    await expand();await p.fill('#ipPrompt',v);const started=Date.now();
    await ai(k);
    await p.waitForSelector('[data-ai=cancel]',{state:'visible'});
    const sample={firstMs:Date.now()-started,firstZones:await p.locator('[data-ip-zone]').count()};
    await shot(k+'Pending');
    await p.waitForSelector('[data-ai=cancel]',{state:'detached',timeout:220000});await frame();
    const msg=await text();console.log(k,sample,Date.now()-started,msg);
    await shot(k);assert(!await p.locator('#ipAIStatus.is-bad').count(),msg);
    assert(await p.isDisabled('#ceSave'));
  };
  const getZone=(el,n)=>el.rooms.find(r=>r.name.startsWith(n));
  const api=body=>p.evaluate(data=>api('plan-ai',data),body);
  // 启用本机 MCP 后，仍然必须在工作台应用。
  const bridge=async()=>{
    await expand();await ai('link');
    await p.waitForFunction(()=>document.querySelector('[data-ai=link]').textContent==='断开连接');
    const list=(await api({action:'list'})).views;assert.equal(list.length,1);
    return list[0].view;
  };
  const send=async(view,proposal,ok=true)=>{
    const prev=await api({action:'read',view});
    const packet={action:'preview',view,version:prev.version,proposal};
    assert((await api(packet)).queued);
    await assert.rejects(api(packet));
    let v=prev;
    for(let i=0;i<60&&v.version===prev.version;i++){
      await p.waitForTimeout(80);v=await api({action:'read',view});
    }
    assert(v.version>prev.version,await text());
    assert.match(v.receipt,ok?/^预览/:/^未采用/);await assert.rejects(api(packet));
    return v.context.level;
  };
  await open();await floor(1);
  if(live){
    await edit('design','零售首层设展厅、两个展销区、体验区、库房和试衣间。公共区采用灰空间。体验区用石材。门宽1.1米，通道1.8米。');
    await edit('refine','只把体验区改成木地板，不改动任何其他区域或墙门。');
    assert(await p.locator('[data-ip-zone=wood]').count());
    await action('assign');await click('#ceSave');await p.waitForFunction(()=>!document.getElementById('cityEditor').open&&!pending);
    const x=load().objects[key];assert.equal(getZone(x.cityPlan.levels[0],'体验').zone,'wood');
    fs.writeFileSync(path.join(root,'Result.json'),JSON.stringify(x));
    return;
  }
  await action('shop');await p.fill('#ipBrief',brief);await action('generate');
  assert.equal(await p.locator('[data-ip-zone]').count(),6,await p.textContent('#ipNote'));
  assert.equal(await p.locator('[data-ip-hinge]').count(),4);
  assert.equal(await p.locator('.ip-options button').count(),3);await shot('Retail');
  await action('split');await shot('Preview3d');
  assert(await p.isDisabled('#ceSave'));
  await action('opt1');await frame();await action('opt0');await action('map');
  await action('assign');await shot('Placed');
  await click('.ip-rooms button:has-text("体验区")');await action('zone-wood');
  await action('split');await shot('Split');await action('map');
  const view=await bridge(),a=(await api({action:'read',view})).context.level;
  const target=getZone(a,'体验区');assert.equal(target.zone,'wood');
  const same=await send(view,{edits:[{id:target.id,op:'moveX',cm:7000}]},false);
  assert.deepEqual(a,same);
  const c=await send(view,{edits:[{id:target.id,op:'zone',text:'soft'},{id:getZone(a,'展厅').id,op:'name',text:'主展厅'}]});
  assert.deepEqual(c.walls,a.walls);assert.equal(getZone(c,'体验区').zone,'soft');assert(getZone(c,'主展厅'));
  assert(await p.isDisabled('#ceSave'));
  await shot('Bridge');await ai('link');await action('assign');
  assert.equal((await api({action:'list'})).views.length,0);
  await click('#ceUndo');assert(await p.locator('.ip-rooms button:has-text("主展厅")').count()===0);
  await click('#ceRedo');assert(await p.locator('.ip-rooms button:has-text("主展厅")').count()===1);
  await floor(2);
  await action('shop');await p.fill('#ipBrief','展销区、体验区、展厅、前台，通道1.6米');await action('generate');
  assert.equal(await p.locator('[data-ip-zone]').count(),4,await p.textContent('#ipNote'));
  assert.equal(await p.locator('[data-ip-shape]').count(),0);await shot('Open');await action('assign');
  await floor(3);
  const v=await bridge();
  const t=await send(v,{layout:'gray',rooms:[{name:'展厅',areaM2:230},{name:'体验区',areaM2:120},{name:'仓库',areaM2:42}],corridorCm:180});
  assert.equal(t.rooms.length,3);assert.equal(t.rooms.filter(e=>e.zone).length,2);
  await action('assign');await floor(2);
  assert.equal((await api({action:'list'})).views.length,0);
  await click('#ceSave');await p.waitForFunction(()=>!document.getElementById('cityEditor').open&&!pending);
  const x=load().objects[key];assert.equal(x.cityPlan.levels.length,3);assert.equal(x.cityPlan.levels[1].walls.length,0);
  fs.writeFileSync(path.join(root,'Result.json'),JSON.stringify(x));
  await p.reload();await ready();await open();await floor(2);
  assert.equal(await p.locator('[data-ip-zone]').count(),4);
  assert.equal(await p.locator('[data-ip-shape]').count(),0);
  // 受控延迟测试楼层隔离和停止按钮，不发起新的账户调用。
  let canceled=0,late;
  await p.route('**/plan-ai',async route=>{
    const r=route.request().postDataJSON();
    if(r.action==='cancel')canceled++;
    if(r.action==='poll'){
      await new Promise(resolve=>{late=resolve;});
      await route.fulfill({json:{phase:'done',answer:{edits:[{op:'name',id:'z01',text:'过期预览'}]}}}).catch(()=>{});return;
    }
    if(r.action==='start'||r.action==='cancel')await route.fulfill({json:{job:'test'}});
    else await route.continue();
  });
  await expand();await p.fill('#ipPrompt','体验区换木地板');await ai('refine');
  for(let i=0;i<45&&!late;i++)await p.waitForTimeout(35);
  assert(late);await floor(1);late();await p.waitForTimeout(130);
  assert.equal(canceled,1);assert.equal(await p.locator('#ipCompare').count(),0);
  assert.equal(await p.locator('[data-ip-hinge]').count(),4);
  assert(!(await p.textContent('#ipSvg')).includes('过期预览'));
  console.log('PASS gray editor',x.cityPlan.levels.map(l=>[l.floor,l.rooms.length,l.walls.length]));
},small?{width:1280,height:780}:{width:1650,height:1000}).catch(e=>{console.error(e.stack);process.exitCode=1;});
