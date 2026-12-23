/* LL_REAL_AI=1 使用本机 Codex 在匿名样例地块上实测，默认用固定回答回归。 */
'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const free=process.env.LL_FREE_AI==='1';
run(free?'ParcelFreeV9':process.env.LL_REAL_AI==='1'?'ParcelRealV9':'ParcelV9',{},async({p,root,load,shot,frame,ready})=>{
  const click=async(sel,opt)=>{await p.click(sel,opt);await frame();};
  const idle=async()=>{await p.waitForFunction(()=>ParcelEditor.active&&!ParcelEditor.busy&&!pendingPaint&&!pending);};
  await click('#blankStreet');await click('#roadExample');await p.waitForFunction(()=>StreetCanvas.precise);
  await click('#generate');await p.waitForFunction(()=>draft.streetReview?.lots?.length&&!StreetCanvas.active);await ready();
  await click('#planParcel');await idle();
  const choose=async (n,add=false)=>{await click('#parcelIndex button:nth-child('+n+')',add?{modifiers:['Shift']}:{});await idle();};
  await choose(1);await choose(2,true);await choose(3,true);
  await click('#paDesign summary');
  assert.equal(await p.evaluate(()=>ParcelEditor.selection().length),3);
  const fill=async(key,v)=>{await p.fill('#pa'+key,String(v));await frame();};
  const summary=()=>p.textContent('#paStatus');
  const items=()=>p.evaluate(()=>ParcelEditor.items().filter(b=>b.kind==='city_building'&&!objects.has(b.id)));
  const readyModel=async()=>{
    await frame();assert.equal((await items()).length,3,await summary());
    assert.equal(await p.evaluate(()=>arr().filter(b=>b.kind==='city_building').length),0);
  };
  await click('#paLocal');await readyModel();
  await p.selectOption('#paUse','office');await fill('Min',15);await fill('Max',28);await fill('Volume',5500);await fill('Coverage',85);
  await fill('Total',1);assert.match(await summary(),/最低可建体积/);
  await fill('Total',13900);
  await readyModel();
  await fill('Max',14);assert.equal((await items()).length,0);assert.match(await summary(),/最低高度/);
  await fill('Max',28);await readyModel();
  await fill('Request','办公街角，转角较高，其余错落，玻璃和石材搭配');
  await shot('Local');
  const selected=await p.evaluate(()=>ParcelEditor.selection());
  const base=load().revision;
  if(free)await click('#paClear');
  if(!free&&process.env.LL_REAL_AI==='1')await p.selectOption('#paGrade','P2');
  if(!free&&process.env.LL_REAL_AI!=='1'){
    let mode;
    await p.route('**/parcel-ai',async route=>{
      const data=route.request().postDataJSON();
      if(data.context)mode=data.context.locks.operation;
      const json=data.action==='start'?{job:'1'.repeat(32)}:data.action==='poll'?{phase:'done',answer:{note:'东西错落的办公街角',rows:[1,2,3].map((n,i)=>({id:'p0'+n,...(mode?{}:{usage:'office',heightCm:2300-i*100,coveragePct:84}),material:'stone',window:'ribbon',facade:{priority:i?'P3':'P2',color:mode?'#FFEEDD':'#B3AAA8',accent:'#7D8899',litPct:mode?22:50,pattern:i?'flat':mode?'shade':'frame',rhythm:'regular'}}))}}:{phase:'canceled'};
      await route.fulfill({json});
    });
  }
  if(!free&&process.env.LL_REAL_AI!=='1'){
    let canceled=0;
    const stalled=async route=>{
      const {action}=route.request().postDataJSON();
      if(action==='cancel')canceled++;
      await route.fulfill({json:action==='start'?{job:'2'.repeat(32)}:{phase:action==='cancel'?'canceled':'running'}});
    };
    await p.route('**/parcel-ai',stalled);
    await click('#paStart');await readyModel();
    assert.equal(await p.isVisible('#paApply'),false);
    await choose(4,true);await frame();
    assert.equal((await items()).length,0);
    await p.unroute('**/parcel-ai',stalled);
    assert.equal(canceled,1);
    await choose(4,true);assert.equal(load().revision,base);
  }
  await click('#paStart');
  await p.waitForFunction(()=>!document.getElementById('paStart').disabled,null,{timeout:121000});
  await frame();console.log('生成结果',await summary());
  assert.equal(await p.getAttribute('#paReview','data-source'),'codex',await summary());
  await readyModel();
  const buildings=await items();
  assert.ok(buildings.every((b,i)=>b.cityLotId===selected[i]&&(free||b.cityForm.use==='office'&&b.sizeCm[2]<=2800&&b.sizeCm[2]>=1500)));
  assert.ok(buildings.every(b=>['P2','P3'].includes(b.cityForm.priority)));
  if(!free&&process.env.LL_REAL_AI==='1')assert.ok(buildings.every(b=>b.cityForm.priority==='P2'));
  if(!free&&process.env.LL_REAL_AI!=='1')assert.ok(buildings[0].cityEnvelope.pieces.length>0);
  assert.equal(load().revision,base);
  await p.locator('#paStart').evaluate(el=>el.scrollIntoView({block:'center'}));await frame();await shot('Proposal');
  await p.locator('#paApply').scrollIntoViewIfNeeded();
  fs.writeFileSync(path.join(root,'Sample.json'),JSON.stringify(buildings));
  await click('#paApply');await ready();
  console.log(await p.textContent('#paStatus'));
  assert.equal(load().revision,base+1);
  for(const b of buildings)assert.equal(load().objects[b.id].cityLotId,b.cityLotId);
  const after=load();
  fs.writeFileSync(path.join(root,'Applied.json'),JSON.stringify({components:Object.values(after.objects),street:after.street}));
  await shot('Applied');
  await click('#undo');await ready();assert.ok(buildings.every(b=>!load().objects[b.id]));
  await click('#redo');await ready();
  await p.reload();await ready();
  const lots=await p.evaluate(()=>draft.streetReview.lots.slice(0,3).map(l=>l.buildingId));
  assert.deepEqual(lots,buildings.map(b=>b.id));
  await click('#planParcel');await idle();await choose(1);await choose(4,true);
  await click('#paDesign summary');await click('#paLocal');
  assert.equal((await items()).length,1,await summary());
  assert.match(await p.textContent('#paScope'),/跳过 1/);
  await click('#paCancel');assert.equal((await items()).length,0);

  await choose(4,true);await choose(2,true);await choose(3,true);
  await p.selectOption('#paMode','facade');await frame();
  assert.match(await p.textContent('#paScope'),/调整/);
  await fill('Request','改成暖色石板墙面，P2 采用水平遮阳，P3 用竖向格窗，减少亮窗。');
  await click('#paStart');
  await p.waitForFunction(()=>!document.getElementById('paStart').disabled,null,{timeout:121000});await frame();
  assert.equal(await p.getAttribute('#paReview','data-source'),'codex',await summary());
  await p.locator('#paApply').scrollIntoViewIfNeeded();await frame();await shot('Restyle');
  const styles=await p.evaluate(()=>ParcelEditor.items().filter(b=>b.kind==='city_building'));
  assert.equal(styles.length,3);
  for(const b of buildings){
    const changed=styles.find(x=>x.id===b.id);assert.ok(changed);
    for(const k of ['positionCm','cityLotFit','cityLotId','sizeCm','yawDegrees'])assert.deepEqual(changed[k],b[k]);
    assert.equal(changed.cityForm.priority,b.cityForm.priority);
  }
  await click('#paApply');await ready();
  assert.ok(buildings.every(b=>load().objects[b.id].cityForm.priority===b.cityForm.priority));
  await click('#undo');await ready();
  assert.deepEqual(load().objects[buildings[0].id].cityStyle,buildings[0].cityStyle);
  await click('#redo');await ready();

  await p.evaluate(id=>CityEditor.openByAnchor(id),buildings[0].id);
  await p.waitForSelector('#cityEditor[open]');
  await click('#ceTabs [data-value=style]');
  await p.waitForSelector('#cfRun');
  if(!free&&process.env.LL_REAL_AI!=='1'){
    await p.unroute('**/parcel-ai');
    await p.route('**/parcel-ai',async route=>{
      const req=route.request().postDataJSON();let json;
      if(req.action==='start'){
        assert.equal(req.context.locks.operation,'facade');
        assert.equal(req.context.lots.length,1);assert.equal(req.context.lots[0].priority,'P2');
        json={job:'3'.repeat(32)};
      }else json={phase:'done',answer:{note:'主体浅色石材，格栅加强竖向关系。',rows:[{id:'p01',material:'stone',window:'grid',
        facade:{priority:'P2',color:'#C1C1AA',accent:'#314D55',litPct:48,pattern:'fins',rhythm:'alternate'}}]}};
      await route.fulfill({json});
    });
  }
  const oldColor=await p.inputValue('#ceFields [data-key=color]');
  await p.fill('#cfRequest','把这一栋改成浅色石板，主体颜色用 #C1C1AA，深蓝灰线脚，亮窗率 48%，P2 加格栅。');
  await click('#cfRun');
  await p.waitForFunction(()=>$('cfRun').getAttribute('aria-busy')==='false',null,{timeout:120000});await frame();
  console.log('单栋',await p.textContent('#cfNote'));
  assert.equal(await p.locator('#cfNote.error').count(),0);
  assert.notEqual(await p.inputValue('#ceFields [data-key=color]'),oldColor);
  await shot('OneFacade');
  await click('#ceUndo');assert.equal(await p.inputValue('#ceFields [data-key=color]'),oldColor);
  await click('#ceRedo');await click('#ceSave');await ready();
  assert.equal(load().objects[buildings[0].id].cityForm.priority,buildings[0].cityForm.priority);
  console.log('PARCEL_DESIGN_PASS');
}).catch(e=>{console.error(e);process.exitCode=1;});
