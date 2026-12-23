const status=()=>page.evaluate(()=>api('export-status',{}));
  const id=(await status()).id;
  await page.click('#ueToggle');
  await page.click('#export');
  let job;
  for(let i=0;i<720;i++){
    await sleep(500);job=await status();
    if(!job.id||job.id===id)continue;
    if(job.phase==='error')throw Error(job.message);
    if(job.phase==='done')break;
  }
  assert.ok(job.id!==id&&job.phase==='done','UE export timed out');
  assert.equal(job.requestId,read(root,'receipt').requestId);
  assert.equal(job.previewId,read(root,'preview-ticket').requestId);
  console.log('UE',job.elapsedSeconds,job.parts);
  const results={time:job.elapsedSeconds,parts:job.parts,checks:{}};
  const shots=fs.existsSync(path.join(out,'PlanCheck.json'))?Object.keys(read(out,'PlanCheck').poses):
    ['Window','Facade','Stair','Landing','Office','Door','Walnut','Trim','Closeup','Materials','Oak','Prism'];
  for(const name of shots){
    write('Capture',{name});
    for(let i=0;i<260;i++){
      await sleep(200);
      if(fs.existsSync(path.join(out,'Error.txt')))throw Error('PIE probe error '+name);
      if(fs.existsSync(path.join(out,name+'.json'))){
        const rec=read(out,name);
        console.log(name,rec.capsules.length,rec.errors);results.checks[name]=rec;break;
      }
    }
    assert.ok(results.checks[name],'PIE timeout '+name);
  }
  write('Results',results);
  assert.deepEqual(errors,[]);
  for(const item of Object.values(results.checks))assert.deepEqual(item.errors,[]);
  console.log('INDOOR_PIE_PASS');
