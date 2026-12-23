// 在 verify_street_v4_runner.py 独立会话中执行。
  const active='rain/architecture/hub/core/skin',ad='rain/architecture/clock/dial';
  const status=()=>page.evaluate(()=>api('export-status',{}));
  const stats={};
  async function push(){
    const id=(await status()).id;
    await page.click('#ueToggle');
    await page.click('#export');
    for(let i=0;i<660;i++){
      await sleep(500);
      const job=await status();if(!job.id||job.id===id)continue;
      if(job.phase==='error')throw Error(job.message);
      if(job.phase==='done'){
        assert.equal(job.requestId,read(root,'receipt').requestId);
        assert.equal(job.previewId,read(root,'preview-ticket').requestId);
        console.log('UE',job.elapsedSeconds,job.parts);await ready();return;
      }
    }
    throw Error('no UE response');
  }
  async function capture(name,active=true){
    write('Capture',{name,active});
    for(let k=0;k<170;k++){
      await sleep(200);
      if(fs.existsSync(path.join(out,'Error.txt')))throw Error('probe error '+name);
      if(fs.existsSync(path.join(out,name+'.json'))){
        const rec=read(out,name);
        console.log(name,rec.ads,rec.hidden,rec.errors);
        assert.deepEqual(rec.errors,[]);assert.equal(rec.live,active);
        return rec;
      }
    }throw Error('shot timeout '+name);
  }
  async function checkTrial(name,ads,hosts){
    for(let k=0;k<150;k++){
      await sleep(120);
      if(fs.existsSync(path.join(root,'city-live-result.json'))){
        const result=read(root,'city-live-result');
        const msg=read(root,'city-live');
        if(msg.action==='show'&&msg.ticket===result.ticket){
          if(!result.ok)throw Error(result.error);
          if(result.adInstances===ads&&result.adHosts===hosts){
            assert.equal(result.adHidden,hosts);
            stats[name]=result;await capture(name);return;
          }
        }
      }
    }
    throw Error('trial timeout '+name+' '+await page.textContent('#ceStatus'));
  }
  await push();await capture('Baseline',false);
  assert.ok(await page.evaluate(([key,ad])=>CityEditor.openAds(key,ad),[active,ad]));
  await page.waitForSelector('#adUnit');
  await page.click('#ceLive');await checkTrial('Live',17,5);
  await page.click('[data-ad="toggle"]');await checkTrial('Hidden',16,5);
  await page.click('[data-ad="toggle"]');
  await page.selectOption('#adArt','sign00');
  // 在实际三维画面拖动蓝色高度轴，再通过 UE 预览与正式回执核对。
  await page.waitForFunction(()=>JSON.parse($('ceModel').dataset.adGizmo||'null')?.z);
  const point=await page.locator('#ceModel').evaluate(c=>{
    const {z}=JSON.parse(c.dataset.adGizmo),rect=c.getBoundingClientRect();
    return [rect.left+z[0],rect.top+z[1]];
  });
  const height=()=>page.inputValue('[data-ad-field="2"]').then(Number);
  const previous=await height();
  await page.mouse.move(...point);
  await page.mouse.down();
  await page.mouse.move(point[0],point[1]-13,{steps:4});
  await page.mouse.up();
  await page.waitForFunction(v=>+document.querySelector('[data-ad-field="2"]').value>v,previous,{timeout:4000});
  stats.gizmo={before:previous,after:await height()};
  await page.screenshot({path:path.join(out,'Gizmo.png')});
  await page.click('[data-art="sign10"]');
  await page.click('#adAdd');
  await checkTrial('New',18,5);
  await page.click('#ceLive');
  await capture('Cleanup',false);
  await page.click('#ceSave');await page.waitForFunction(()=>!$('cityEditor').open);await ready();
  const custom=await page.evaluate(()=>CityEditor.list().find(b=>b.source==='param').anchorId);
  assert.ok(await page.evaluate(key=>CityEditor.openAds(key),custom));
  await page.click('#adAdd');await page.click('#ceLive');await checkTrial('Param',1,0);
  await page.click('#ceLive');await capture('End',false);
  await page.click('#ceSave');await page.waitForFunction(()=>!$('cityEditor').open);await ready();
  await push();await capture('Stored',false);
  assert.deepEqual(errors,[]);
  const items=Object.values(read(root,'draft').objects);
  assert.equal(items.filter(c=>c.rainBoard).length,2);
  assert.ok(items.some(c=>c.rainSign));
  stats.persisted={added:2,split:items.filter(c=>c.rainSign).length};
  write('Results',stats);
  console.log('UE_ADS_PASS');
