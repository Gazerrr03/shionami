// 真实白盒服务与浏览器，只使用 E 盘隔离草案，无需启动 UE。
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{chromium}=require('playwright');
const root=path.resolve('Saved/CityV3/StreetClear');
fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'case-'));
process.env.TMP=process.env.TEMP=process.env.TMPDIR=dir;
const python=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const worker=spawn(python,['-I','-B','-X','utf8','-c',[
  "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  "import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]).resolve()",
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(n+'.json') for n in ('scene','command','receipt')]",
  "import whitebox_server;whitebox_server.run()"
].join(';'),dir],{windowsHide:true,stdio:['ignore','pipe','inherit']});
const create=(id,x,y)=>({op:'create',id,zCm:0,polygonCm:[[x,y],[x+1200,y],[x+1200,y+1200],[x,y+1200]]});
const independent=[
  create('parcel_A',7900,7900),create('parcel_B',9100,7900),
  {op:'merge',ids:['parcel_A','parcel_B'],id:'parcel_A'},
  {op:'shape',id:'parcel_A',polygonCm:[[7900,7900],[10300,7900],[10300,9100],[9500,9400],[7900,9100]]}
];
const source='main/left/lot/0/0',neighbor='main/left/lot/0/1';
const base={version:1,network:true,roads:[{id:'main',a:[-6400,0,0],b:[6400,0,0],widthCm:800,
  walkCm:350,bikeCm:150,frontCm:1600,depthCm:1800}],parcelEdits:independent,terraceLevels:{parcel_A:-101.5}};
const mixed=key=>({...base,parcelEdits:[...independent,create('parcel_C',-6400,2700),
    {op:'merge',id:key,ids:[source,'parcel_C']},
    {op:'shape',id:neighbor,polygonCm:[[-4800,900],[-3200,900],[-3200,2500],[-4800,2700]]}],
  terraceLevels:{parcel_A:-101.5,[key]:256.25,[neighbor]:0}});
(async()=>{
  let browser,p;
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim();
    browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    p=await browser.newPage({viewport:{width:1600,height:980},deviceScaleFactor:.8});
    const errors=[],prompts=[];let approve=true;
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',d=>{prompts.push(d.message());return approve?d.accept():d.dismiss();});
    p.setDefaultTimeout(10000);
    await p.goto(url);
    await p.waitForFunction(()=>!!draft.draftId);
    const exact=()=>p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint&&!pending);
    const click=async id=>{await p.click('#'+id);await exact();};
    const rules=()=>p.evaluate(()=>StreetCanvas.rules());
    const local=()=>p.evaluate(()=>[StreetCanvas.rules(),StreetCanvas.review()?.lots,$('roadMeter').textContent,$('undo').disabled,$('redo').disabled]);
    const saved=()=>p.evaluate(()=>[draft.revision,street,draft.streetReview.lots]);
    const set=async data=>{
      await p.evaluate(async street=>{
        const terrain={version:1,source:'design',id:'test',cols:127,rows:127,originCm:[-12600,-12600],stepCm:200,
          heightsCm:Array(127*127).fill(-180),terraces:true,grade:true,scope:'city'};
        await patch([],[],{street,terrain,strictRevision:true});
      },data);
      await click('planRoad');
    };
    const commit=async()=>{
      await p.click('#generate');
      await p.waitForFunction(()=>!StreetCanvas.active&&!pending);
      const before=await saved();
      await p.reload();await p.waitForFunction(()=>!!draft.draftId&&!pendingPaint);
      assert.deepEqual(await saved(),before);
      return before;
    };
    await set(base);
    const initial=await saved();
    await click('roadExample');
    assert.deepEqual((await rules()).parcelEdits,independent);
    assert.deepEqual((await rules()).terraceLevels,base.terraceLevels);
    await click('undo');await click('roadRemove');
    assert.deepEqual((await rules()).roads,[]);
    assert.deepEqual((await rules()).parcelEdits,independent);
    assert.deepEqual(await saved(),initial);
    const [rev,kept,lots]=await commit();
    assert.equal(rev,initial[0]+1);assert.deepEqual(kept.terraceLevels,base.terraceLevels);
    assert.equal(lots.length,1);assert.equal(lots[0].terrace.levelCm,-101.5);
    assert.deepEqual(lots[0].polygonCm,independent.at(-1).polygonCm);
    assert.deepEqual(prompts,[]);
    for(const key of [source,'parcel_C']){
      await set(mixed(key));
      const before=await saved(),draft0=await local(),ring=before[2].find(l=>l.id===key).polygonCm;
      assert.equal(ring.length,6);
      approve=false;
      for(const button of ['roadClear','roadRemove','roadExample']){
        await click(button);
        assert.deepEqual(await saved(),before);assert.deepEqual(await local(),draft0);
        assert.match(prompts.at(-1),/混合地块/);assert(prompts.at(-1).includes(key));
        assert(prompts.at(-1).includes(neighbor));assert(prompts.at(-1).includes('台地标高'));
      }
      approve=true;await click('roadClear');
      const after=await rules();
      assert.deepEqual(after.roads,[]);
      assert.deepEqual(after.terraceLevels,{parcel_A:-101.5,parcel_C:256.25});
      assert.deepEqual(after.parcelEdits.slice(0,-1),independent);
      assert.equal(after.parcelEdits.at(-1).zCm,0);
      await click('undo');assert.deepEqual(await rules(),before[1]);
      await click('redo');assert.deepEqual(await rules(),after);
      assert.deepEqual(await saved(),before);
      const [revision,final,parcels]=await commit();
      assert.equal(revision,before[0]+1);assert.deepEqual(final,after);
      assert.equal(parcels.length,2);
      const frozen=parcels.find(l=>l.id==='parcel_C');
      assert.deepEqual(frozen.polygonCm.slice().sort(),ring.slice().sort());
      assert.equal(frozen.terrace.levelCm,256.25);
      assert.equal(frozen.positionCm[2],256.25);
    }
    // 临街 ID 一旦绑定楼栋，转换为手画地块会导致关联失效。保留原草图并说明阻止原因。
    await set(mixed(source));
    await p.evaluate(id=>StreetCanvas.pick(StreetCanvas.review().lots.find(l=>l.id===id)),source);
    await p.click('#roadBuild');
    await p.waitForSelector('#cityEditor[open]');
    const current=(await saved())[0];
    await p.click('#ceSave');
    await p.waitForFunction(r=>draft.revision>r&&!$('cityEditor').open&&!pending,current);
    assert(await p.evaluate(id=>arr().some(c=>c.cityLotId===id),source));
    await click('planRoad');
    const original=await saved(),sketch=await local();
    await click('roadClear');
    assert.match(await p.innerText('#roadNote'),/绑定了楼栋/);
    assert.deepEqual(await saved(),original);assert.deepEqual(await local(),sketch);
    assert.deepEqual(errors,[]);
    console.log('PASS · 保留独立地块、台地、凹形混合地块与合并编号，取消/撤销/重做/写入重载均通过。');
  }catch(e){
    if(p)console.error(await p.evaluate(()=>[$('note')?.textContent,$('roadNote')?.textContent,$('roadWarnings')?.textContent]));
    throw e;
  }finally{await browser?.close();worker.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
