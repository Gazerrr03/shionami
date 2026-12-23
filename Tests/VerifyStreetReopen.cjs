// 主路网样例的隔离回归。仅从指定快照读入，使用新的临时工作区和本地端口。
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{chromium}=require('playwright');
const root=path.resolve('Saved/CityV4/Road');
fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'case-'));
process.env.TMP=process.env.TEMP=process.env.TMPDIR=dir;
const python=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
if(process.env.ROAD_SNAPSHOT)fs.copyFileSync(process.env.ROAD_SNAPSHOT,path.join(dir,'draft.json'));
const worker=spawn(python,['-I','-B','-X','utf8','-c',[
  "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  "import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]).resolve()",
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(n+'.json') for n in ('scene','command','receipt')]",
  "import whitebox_server;whitebox_server.run()"
].join(';'),dir],{windowsHide:true,stdio:['ignore','pipe','inherit']});
(async()=>{
  let browser,p;
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim();
    browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    p=await browser.newPage({viewport:{width:1650,height:940},deviceScaleFactor:.85});
    const errors=[],prompts=[];let approve=true;
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>{prompts.push(d.message());return approve?d.accept():d.dismiss();});
    p.setDefaultTimeout(12000);
    await p.goto(url);
    const ready=()=>p.waitForFunction(()=>!!draft.draftId&&!pendingPaint&&!pending);
    await ready();
    const exact=()=>p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint&&!pending);
    const click=async id=>{await p.click('#'+id);await exact();};
    const state=()=>p.evaluate(()=>({revision:draft.revision,roads:StreetCanvas.rules().roads,exact:StreetCanvas.precise,
      junctions:StreetCanvas.review()?.junctions.map(j=>[j.type,j.point,j.corners.length]),parts:StreetCanvas.review()?.components.length,
      note:$('roadNote').textContent,warning:$('roadWarnings').textContent,disabled:$('generate').disabled,uploads:+white.dataset.uploads}));
    const capture=async name=>{
      console.log(name,JSON.stringify(await state()));
      await p.screenshot({path:path.join(dir,name+'.png')});
    };
    if(!process.env.ROAD_SNAPSHOT){
      await p.evaluate(async()=>{
        const settings={widthCm:1200,bikeCm:150,walkCm:300,depthCm:1200,frontCm:1200},x=-45937.34710015698;
        const roads=[{...settings,id:'road_1',a:[-56500,1000,0],b:[-36800,1000,0]},
          {...settings,id:'road_2',a:[x,1000,0],b:[x,-17500,0]}];
        const id='road_2/left/lot/1/0',merge={op:'merge',id,ids:[id,'road_1/right/lot/1/0','road_1/right/lot/1/1']};
        const input={version:1,network:true,roads,radiusCm:600,parcelEdits:[merge]};
        const original=(await api('street',{rules:input})).lots.find(l=>l.id===id);
        const polygonCm=original.polygonCm;
        polygonCm[2]=[-42600,-2300];
        input.parcelEdits.push({op:'shape',id,polygonCm});
        await patch([{id:'rain/street/road/solid',role:'road',kind:'box',positionCm:[9600,9600,-25],sizeCm:[52800,52800,25]}],[],{street:input});
      });
    }
    await p.reload();await ready();
    const world=async v=>p.evaluate(v=>{
      const b=plan.getBoundingClientRect(),q=screen(v);
      if(q[0]<2||q[1]<2||q[0]>b.width-2||q[1]>b.height-2)throw Error('点位超出画布 '+[v,q,b.width,b.height]);
      return [q[0]+b.x,q[1]+b.y];
    },v);
    const drag=async (a,b)=>{
      const src=await world(a),dst=await world(b);
      await p.mouse.move(...src);await p.mouse.down();
      await p.mouse.move(...dst,{steps:6});await p.mouse.up();await exact();
    };
    const hand=()=>p.evaluate(()=>arr().filter(x=>x.generatedBy!=='street').sort((a,b)=>a.id.localeCompare(b.id)));
    const baseline=await hand();
    const roadState=()=>p.evaluate(()=>({rules:street,nodes:draft.streetReview.junctions,
      parts:arr().filter(x=>x.generatedBy==='street').sort((a,b)=>a.id.localeCompare(b.id))}));
    const enter=async()=>{await click('planRoad');await p.click('[data-road-mode="move"]');
      await p.waitForFunction(()=>+white.dataset.uploads>0&&!pendingPaint);
    };
    const snapshot=async name=>{
      const data=await p.evaluate(()=>{
        const review=StreetCanvas.review(),view=viewItems().filter(c=>c.generatedBy==='street');
        const planIds=new Map(review.components.map(c=>[c.id,c]));
        return {nodes:review.junctions,aligned:view.length===planIds.size&&view.every(c=>planIds.get(c.id)===c),
          parts:review.components.slice().sort((a,b)=>a.id.localeCompare(b.id)),triangles:+white.dataset.triangles,
          flow:review.parcelReflow,issues:review.issues};
      });
      assert(data.triangles>0&&data.aligned);
      assert.equal(data.issues.length,0);
      assert(!await p.isDisabled('#generate'));
      if(name)await capture(name);
      return data;
    };
    const save=async name=>{
      const expected=await snapshot(name),rev=await p.evaluate(()=>draft.revision);
      await p.click('#generate');await p.waitForFunction(r=>draft.revision===r+1&&!StreetCanvas.active&&!pending,rev);
      const result=await roadState();
      assert.deepEqual(result.parts,expected.parts);
      assert.deepEqual(result.nodes,expected.nodes);
      assert.deepEqual(await hand(),baseline);
      await p.reload();await ready();
      assert.deepEqual(await roadState(),result);assert.deepEqual(await hand(),baseline);
      return result;
    };
    const change=async(key,expected)=>{
      const rev=await p.evaluate(()=>draft.revision);
      await p.click('#'+key);await p.waitForFunction(r=>draft.revision===r+1&&!pending,rev);
      assert.deepEqual(await roadState(),expected);assert.deepEqual(await hand(),baseline);
    };
    const first=await roadState();
    assert(first.rules.parcelEdits.length===2&&first.nodes.length===1);
    await enter();
    const original=await snapshot('01-loaded'),uploads=(await state()).uploads;
    assert.equal(original.nodes[0].type,'branch');
    await p.fill('[data-road=widthCm]','16');await exact();
    await p.waitForFunction(u=>+white.dataset.uploads>u,uploads);
    const widened=await save('02-width');
    assert.equal(widened.rules.parcelEdits.length,2);
    assert.notDeepEqual(widened.rules.parcelEdits[1],first.rules.parcelEdits[1]);
    await change('undo',first);await change('redo',widened);
    await enter();
    const [a,b]=widened.rules.roads,x=b.a[0];
    await drag(a.a,[a.a[0]+320,1740,0]);
    let node=(await snapshot()).nodes[0];
    assert.equal(node.type,'branch');assert(node.point[1]>1200);
    await click('undo');
    await drag([x,-8300,0],[x+370,-8300,0]);
    node=(await snapshot('03-moved')).nodes[0];
    assert(node.point[0]>x+260);
    await click('undo');
    await p.click('#roadCoords summary');await click('roadConvert');
    const control=(await state()).roads[0].c1;
    await drag(control,[control[0],control[1]+2020,0]);
    const curved=await snapshot('04-curve');
    assert.equal(curved.nodes[0].type,'branch');assert(curved.nodes[0].point[1]>1500);
    assert(curved.flow?.dropped?.length);
    approve=false;
    const prev=prompts.length,sketch=await state();
    await p.click('#generate');
    await p.waitForFunction(()=>!$('roads').inert);
    assert.equal(prompts.length,prev+1);assert.match(prompts.at(-1),/取消将保留/);
    assert.deepEqual((await state()).roads,sketch.roads);assert.deepEqual(await roadState(),widened);
    approve=true;
    await p.click('#roadCoords summary');await click('roadConvert');
    assert.equal((await snapshot()).nodes[0].type,'branch');
    await p.click('#roadExit');
    await enter();
    await drag(b.a,[x,4450,0]);
    const cross=await save('05-cross');
    assert.equal(cross.nodes[0].type,'cross');assert.equal(cross.nodes[0].corners.length,4);
    await change('undo',widened);await change('redo',cross);
    await enter();
    await p.click('[data-road-mode=branch]');
    await p.mouse.click(...await world([-51000,1000,0]));
    await p.mouse.click(...await world([-51000,-6100,0]));
    await p.keyboard.press('Escape');await exact();
    const fork=await save('06-fork');
    assert.equal(fork.nodes.length,2);
    await enter();
    await p.selectOption('#roadSelect','2');await click('roadRemove');
    await p.selectOption('#roadSelect','1');await click('roadRemove');
    const single=await save('07-removed');
    assert.equal(single.nodes.length,0);
    assert(!single.parts.some(c=>c.id.startsWith('street/join/')));
    await change('undo',fork);await change('redo',single);
    await enter();
    const protectedBefore=await hand();
    await p.evaluate(()=>StreetCanvas.importRoads([{a:[-1000,0,0],b:[12000,0,0]}]));
    await exact();assert.match((await state()).warning,/既有建筑|手工铺装/);
    await p.click('#generate');
    await p.waitForFunction(()=>!$('roads').inert);
    assert.deepEqual(await hand(),protectedBefore);assert.deepEqual(await roadState(),single);
    await click('undo');assert.equal((await state()).roads.length,1);
    assert.deepEqual(errors,[]); console.log('PASS',dir);
  }catch(e){
    if(p)console.error(await p.evaluate(()=>[$('note')?.textContent,$('roadNote')?.textContent,$('roadWarnings')?.textContent]));
    throw e;
  }finally{await browser?.close();worker.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
