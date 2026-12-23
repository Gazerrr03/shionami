// 从项目根目录运行。只访问一次性工作区，禁止写正式关卡。
'use strict';
const assert = require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {spawn}=require('node:child_process'), {once}=require('node:events');
const {chromium}=require('playwright');
const python=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const root=path.resolve('Saved/CityV2/Streets');
fs.mkdirSync(root,{recursive:true});
const scratch=fs.mkdtempSync(path.join(root,'test-'));
process.env.TEMP=process.env.TMP=scratch;
const worker=spawn(python,['-B','-c',[
  "import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
  'import whitebox_server;whitebox_server.run()'
].join(';'),scratch],{windowsHide:true,stdio:['ignore','pipe','inherit']});
async function run(){
  let browser,p;
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim();
    browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    p=await browser.newPage({viewport:{width:1440,height:960}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
    p.setDefaultTimeout(8000);
    await p.goto(url);
    await p.waitForFunction(()=>!!draft.draftId);
    // 真实鼠标和本地 HTTP 工作区，不读取正式草案。
    await p.click('#blankStreet');
    await p.waitForFunction(()=>white.clientWidth&&plan.clientWidth&&!pendingPaint);
    const rules=()=>p.evaluate(()=>LayoutPanels.rules());
    const exact=()=>p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    const box=await p.locator('#plan').boundingBox();
    const pt=(x,y)=>[box.x+box.width*x,box.y+box.height*y];
    const world=pos=>p.evaluate(v=>{const p=screen(v),b=plan.getBoundingClientRect();return [b.x+p[0],b.y+p[1]];},pos);
    const drag=async (a,b)=>{await p.mouse.move(...a);await p.mouse.down();await p.mouse.move(...b,{steps:6});await p.mouse.up();};
    const mode=name=>p.click('[data-road-mode='+name+']');
    assert.equal((await rules()).roads.length,0);
    assert.equal(await p.locator('dialog[open]').count(),0);
    // 卡住首个预览回包，检查浏览器先画出真实宽度，然后校验旧回包不会盖掉新路面。
    let started,release;
    const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r),requests=[];
    await p.route('**/street',async route=>{
      const body=route.request().postDataJSON();requests.push(body);
      if(requests.length===1){started();await gate;}
      await route.continue();
    });
    await mode('curve');
    await p.mouse.click(...pt(.15,.64));
    await p.mouse.move(...pt(.83,.48));await p.mouse.down();
    const watchdog=setTimeout(()=>{release();started();},8000);
    await ready;clearTimeout(watchdog);
    assert.equal(requests.length,1,'首个拖动没有触发道路预览请求');
    await p.mouse.move(...pt(.935,.36),{steps:3});
    await p.waitForFunction(()=>!pendingPaint&&+white.dataset.items>=5&&+white.dataset.triangles>80);
    const live=await p.evaluate(()=>({n:objects.size,w:StreetCanvas.items().find(c=>c.role==='road')?.sizeCm[1],u:+white.dataset.uploads}));
    assert(!live.n&&live.w>500&&live.u>0);
    assert.equal(requests.length,1);
    await p.mouse.up();await p.click('#roadStop');
    release();await exact();
    assert(requests[0].previewCurve&&!requests.at(-1).previewCurve);
    const curve=(await rules()).roads[0];
    assert(curve.c1&&curve.c2);
    const handle=await world(curve.c1);
    await drag(handle,[handle[0],handle[1]-23]);await exact();
    let changed=(await rules()).roads[0];
    assert.notDeepEqual(changed.c1,curve.c1);
    await p.keyboard.press('Control+z');await exact();
    assert.deepEqual((await rules()).roads[0],curve);
    await p.keyboard.press('Control+y');await exact();
    assert.deepEqual((await rules()).roads[0],changed);
    const endpoint=await world(changed.b);
    await drag(endpoint,[endpoint[0]-24,endpoint[1]+15]);await exact();
    assert.notDeepEqual((await rules()).roads[0].b,changed.b);
    await p.screenshot({path:path.join(root,'StreetCurve.png')});
    // 曲线中点自动吸附，需真分叉。
    const spline=(await rules()).roads[0];
    const mid=spline.a.map((x,i)=>(x+3*spline.c1[i]+3*spline.c2[i]+spline.b[i])/8);
    const fork=await world(mid);
    await mode('branch');await p.mouse.click(...fork);await p.mouse.click(fork[0]-24,fork[1]-180);
    await p.keyboard.press('Escape');await exact();
    assert.equal((await rules()).roads.length,2);
    assert.equal(await p.evaluate(()=>StreetCanvas.review().junctions.length),1);
    await p.fill('[data-road=widthCm]','0');
    assert(await p.isDisabled('#generate'));
    await p.fill('[data-road=widthCm]','8');await exact();
    await p.click('#roadClear');assert.equal((await rules()).roads.length,0);
    await p.click('#undo');await exact();assert.equal((await rules()).roads.length,2);
    await p.click('#redo');assert.equal((await rules()).roads.length,0);
    // Shift 在手绘中途生效，鼠标静止也能切换并同步两窗。斜向手势必须锁轴，不能只去掉曲线柄。
    const straight=r=>r&&!r.c1&&!r.c2;
    const isLiveLine=()=>p.waitForFunction(()=>!pendingPaint&&$('roadMeter').hasAttribute('data-ortho')&&
      StreetCanvas.review()?.lots?.length&&!StreetCanvas.review().centerlines);
    await mode('stroke');
    await p.mouse.move(...pt(.09,.57));await p.mouse.down();
    for(let i=1;i<=36;i++)await p.mouse.move(...pt(.09+.8*i/36,.57+.06*Math.sin(i*Math.PI/18)-.09*i/36));
    await p.waitForFunction(()=>StreetCanvas.review()?.centerlines?.length&&!pendingPaint);
    const beforeShift=await p.evaluate(()=>+white.dataset.uploads);
    await p.keyboard.down('Shift');await isLiveLine();
    assert(await p.evaluate(n=>+white.dataset.uploads>n,beforeShift));
    assert.match(await p.innerText('#roadMeter'),/正交 X/);
    assert.match(await p.innerText('#roadStats'),/^1 段/);
    assert.doesNotMatch(await p.innerText('#roadNote'),/手工地块/);
    const horizontal=requests.at(-1).rules.roads[0];
    assert.equal(horizontal.a[1],horizontal.b[1]);
    await p.screenshot({path:path.join(root,'StreetShift.png')});
    await p.keyboard.up('Shift');
    await p.waitForFunction(()=>!$('roadMeter').hasAttribute('data-ortho')&&StreetCanvas.review()?.centerlines?.length);
    await p.keyboard.down('Shift');await p.mouse.up();await p.keyboard.up('Shift');await exact();
    assert.equal((await rules()).roads.length,1);assert(straight((await rules()).roads[0]));
    assert.deepEqual((await rules()).roads[0],horizontal);
    await p.click('#undo');assert.equal((await rules()).roads.length,0);
    await mode('curve');await p.keyboard.down('Shift');
    await drag(pt(.14,.6),pt(.49,.51));await exact();
    const shifted=(await rules()).roads[0];assert(straight(shifted));assert.equal(shifted.a[1],shifted.b[1]);
    await p.keyboard.up('Shift');await p.mouse.move(...pt(.87,.41));
    await p.waitForFunction(()=>StreetCanvas.review()?.centerlines?.length);
    await p.keyboard.down('Shift');await isLiveLine();
    assert.match(await p.innerText('#roadMeter'),/正交 X/);
    await p.mouse.move(...pt(.59,.19));await isLiveLine();
    assert.match(await p.innerText('#roadMeter'),/正交 Y/);
    await p.mouse.click(...pt(.59,.19));await p.keyboard.up('Shift');await p.click('#roadStop');await exact();
    const pair=(await rules()).roads;assert.equal(pair.length,2);assert(pair.every(straight));
    assert.deepEqual(pair[0].b,pair[1].a);
    assert.equal(pair[1].a[0],pair[1].b[0]);
    assert.notEqual(pair[1].a[1],pair[1].b[1]);
    await p.screenshot({path:path.join(root,'StreetRightAngle.png')});
    await p.click('#roadClear');
    // 从非网格的斜路中线出发，Shift 只锁轴，Ctrl 仅停用吸附，既有起点不得移位。
    await mode('draw');await drag(pt(.1,.7),pt(.89,.56));await p.click('#roadStop');await exact();
    const diagonal=(await rules()).roads[0];assert.notEqual(diagonal.a[1],diagonal.b[1]);
    const at=await world(diagonal.a.map((a,i)=>a+(diagonal.b[i]-a)*.445));
    await mode('branch');await p.keyboard.down('Shift');
    await p.mouse.click(...at);await p.keyboard.down('Control');
    await p.mouse.click(at[0]+45,at[1]-210);
    await p.keyboard.up('Control');await p.keyboard.up('Shift');await p.click('#roadStop');await exact();
    const branch=(await rules()).roads[1];
    assert(straight(branch));assert.equal(branch.a[0],branch.b[0]);
    const side=(branch.a[0]-diagonal.a[0])/(diagonal.b[0]-diagonal.a[0]);
    assert(Math.abs(branch.a[1]-diagonal.a[1]-side*(diagonal.b[1]-diagonal.a[1]))<.0001);
    assert.equal(await p.evaluate(()=>StreetCanvas.review().junctions.length),1);
    await p.click('#undo');await exact();
    // 从另一边接回斜路，光标偏出轴，吸附点仍必须是正交轴与道路的真实交点。
    await mode('stroke');await p.keyboard.down('Shift');
    await drag([at[0],at[1]-220],[at[0]+41,at[1]+4]);await p.keyboard.up('Shift');await exact();
    const into=(await rules()).roads[1];
    assert.equal(into.a[0],into.b[0]);
    const fraction=(into.b[0]-diagonal.a[0])/(diagonal.b[0]-diagonal.a[0]);
    assert(Math.abs(into.b[1]-diagonal.a[1]-fraction*(diagonal.b[1]-diagonal.a[1]))<.0001);
    assert.equal(await p.evaluate(()=>StreetCanvas.review().junctions.length),1);
    await p.click('#roadClear');
    // 一笔 S 形路面可由多段曲线组成。撤销、恢复均以整笔为单位。
    await mode('stroke');
    await p.fill('[data-road=widthCm]','7');
    await p.mouse.move(...pt(.08,.55));await p.mouse.down();
    for(let i=1;i<=40;i++)await p.mouse.move(...pt(.08+.84*i/40,.55+.062*Math.sin(i*Math.PI/20)));
    await p.mouse.up();await exact();
    const ink=(await rules()).roads;
    assert(ink.length>1&&ink.every(v=>v.widthCm===700)&&ink.some(v=>v.c1));
    for(let i=1;i<ink.length;i++)assert.deepEqual(ink[i-1].b,ink[i].a);
    await p.screenshot({path:path.join(root,'StreetStroke.png')});
    await p.click('#undo');assert.equal((await rules()).roads.length,0);
    await p.click('#redo');await exact();assert.deepEqual((await rules()).roads,ink);
    const knot=await world(ink.at(-1).b);
    await drag([knot[0]-3,knot[1]+1],[knot[0]-4,knot[1]+4]);
    assert.deepEqual((await rules()).roads,ink);
    await p.click('#roadClear');await mode('stroke');
    await drag(pt(.18,.51),pt(.55,.51));await exact();
    const join=await world((await rules()).roads[0].b);
    await drag([join[0]+2,join[1]+1],pt(.88,.51));await exact();
    const linked=(await rules()).roads;
    assert.deepEqual(linked[1].a,linked[0].b);
    await p.click('#roadAdvanced summary');
    await p.fill('#rules','{broken');
    assert(await p.isDisabled('#generate'));
    assert.deepEqual((await rules()).roads,linked);
    const short=await rules();
    short.roads[0].b=short.roads[0].a;
    await p.fill('#rules',JSON.stringify(short));
    assert(await p.isDisabled('#generate'));
    assert.match(await p.innerText('#roadNote'),/4 米/);
    await p.click('#roadAdvanced summary');
    await p.click('#roadExample');await exact();
    assert.equal(await p.evaluate(()=>StreetCanvas.review().trees.length),0);
    assert(await p.evaluate(()=>StreetCanvas.review().components.filter(x=>x.role==='bike').length>1));
    await p.fill('[data-road=bikeCm]','2.4');
    assert.equal((await rules()).roads[0].bikeCm,240);
    await p.fill('[data-road=widthCm]','14');
    await p.fill('[data-road=walkCm]','4');
    assert.equal(await p.inputValue('#totalSpan'),'26.8');
    const wedges=()=>p.evaluate(()=>StreetCanvas.review().components.filter(x=>x.role==='walk'&&x.kind==='asset_mesh').length);
    await p.fill('[data-road=radiusCm]','0');await exact();
    const baseline=await wedges();
    await p.fill('[data-road=radiusCm]','6');await exact();
    assert(await wedges()>baseline);
    await p.click('#roadFit');await p.waitForFunction(()=>!pendingPaint);
    const m=await world([-5400,-500,0]);
    await drag(m,[m[0]-12,m[1]+14]);await exact();
    const r=await rules();
    assert.notEqual(r.roads[0].a[1],-500);
    assert.equal(r.roads[1].a[1],r.roads[0].a[1]);
    const b=await world(r.roads[1].b);
    await drag(b,[b[0]+21,b[1]+5]);await exact();
    assert.notEqual((await rules()).roads[1].b[0],r.roads[1].b[0]);
    const selected=await p.evaluate(()=>StreetCanvas.review().lots.find(v=>v.polygonCm.length>4));
    assert(selected);
    await p.mouse.click(...await world(selected.positionCm));
    await p.waitForSelector('#roadBuild:visible');
    const lot=await p.evaluate(()=>LayoutPanels.selectedLot());
    assert.ok(lot&&lot.polygonCm.length>4 && lot.areaM2>0 && lot.frontageCm>0);
    assert.ok((await p.innerText('#roadNote')).includes('面积'));
    fs.writeFileSync(path.join(root,'StreetPlan.json'),JSON.stringify(await rules(),null,2));
    await p.screenshot({path:path.join(root,'StreetPlan.png')});
    await p.click('#roadBuild');
    await p.waitForSelector('#cityEditor[open]');
    assert(!requests.at(-1).previewCurve);
    assert(!requests.some(req=>'previewCurve' in req.rules));
    const saved=await p.evaluate(()=>( {
      lots:draft.streetReview.lots,roles:Array.from(new Set(arr().map(c=>c.role))),trees:draft.streetReview.trees.length
    }));
    assert.deepEqual(saved.lots.find(c=>c.id===lot.id),lot);
    for(const name of ['road','marking','walk','curb','bike','fixture'])assert(saved.roles.includes(name));
    assert.equal(saved.trees,0);
    await p.click('#ceBack');
    if(!await p.isVisible('#street'))await p.click('[data-panel="build"]');
    await p.click('#street');await exact();
    await p.click('#roadClear');
    assert(await p.evaluate(()=>draft.streetReview.lots.length>0));
    await p.click('#generate');
    await p.waitForFunction(()=>!StreetCanvas.active && !draft.streetReview?.lots);
    assert.equal(await p.evaluate(()=>arr().filter(c=>c.generatedBy==='street').length),0);
    await p.click('#undo');
    await p.waitForFunction(()=>draft.streetReview?.lots?.length>0);
    await p.click('#redo');
    await p.waitForFunction(()=>!draft.streetReview?.lots && !arr().some(c=>c.generatedBy==='street'));
    // 外部编辑使基准版本过期时，保留当前笔迹，阻止旧路网覆盖其他作者的修改。
    await p.locator('#street').evaluate(el=>el.click());await p.click('#roadExample');await exact();
    await p.evaluate(()=>patch([{id:'other',kind:'box',positionCm:[-30000,0,0],sizeCm:[100,100,100]}]));
    await p.click('#generate');
    await p.waitForFunction(()=>$('roadNote').textContent.includes('别处变更'));
    assert(await p.evaluate(()=>StreetCanvas.active&&LayoutPanels.rules().roads.length===3&&objects.size===1&&objects.has('other')));
    await p.click('#roadExit');await p.waitForFunction(()=>!StreetCanvas.active);
    assert.deepEqual(errors,[]);
    console.log('PASS · 主平面连续绘制、白模先画、切线、端点、弧线接路、圆角、地块建楼与撤销重做 · '+saved.lots.length+' 地块');

  }catch(e){
    if(p){
      console.error(await p.evaluate(()=>[document.querySelector('#roadNote')?.textContent,document.querySelector('#roadStats')?.textContent]));
      await p.screenshot({path:path.join(root,'Failed.png')});
    }
    throw e;
  }finally{
    if(browser)await browser.close();
    worker.kill();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});

