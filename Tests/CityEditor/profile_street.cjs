// 仅嵌入 verify_street_v4_runner.py 的隔离浏览器驱动。两轮使用相同鼠标入口和相同 UE 进程。
  for(const phase of ['Original','Upgraded','Original2','Upgraded2']){
    if(phase!=='Original'){
      await page.reload();await ready();
      await page.click('#leftNav [data-panel="assets"]');await page.click('#propsCard');
      await page.click(phase.startsWith('Original')?'#rbRestore':'#rbUpgrade');
      await page.waitForFunction(()=>!pending&&!$('rainBrowser').open);
    }
    await stage(phase);
  }
  assert.deepEqual(errors,[]);
  write('Browser',results);
  assert.ok(!Object.values(results).some(r=>r.issues),'Performance checks failed');
