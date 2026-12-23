'use strict';
const {run,assert}=require('./workbench_v4.cjs');
run('LevelStyle',{},async({p,ready,load,shot,frame})=>{
  const click=async sel=>{await p.click(sel,{timeout:4000});await ready();await frame();};
  for(const [key,count] of Object.entries({garden:63,city:139,wuchang:342,aurelle:211,'gothic-church':32})){
    await click('[data-theme="'+key+'"]');
    assert.equal(await p.inputValue('#sceneStyle'),key);
    await click('#sceneAssemble');
    await p.waitForFunction(()=>objects.size>0,null,{timeout:4000});
    const items=Object.values(load().objects);
    assert.equal(items.length,count);assert(items.every(c=>c.kit.entry.startsWith(key+'/')));
    console.log('PASS',key,count);
    if(key==='garden'){
      await click('[data-mode=model]');
      for(const style of ['white','gray','grid','function']){
        await p.selectOption('#whiteStyle',style);await frame();await shot(style);
      }
      await p.selectOption('#whiteQuality','detail');
      await p.waitForFunction(()=>white.dataset.ready==='true',null,{timeout:6000});
      await shot('detail');
      await p.selectOption('#whiteQuality','proxy');
      await p.reload();await ready();
      await p.waitForFunction(()=>$('whiteStyle').value==='function'&&$('sceneStyle').value==='garden',null,{timeout:3000});
    }
    await click('#undo');
    assert.equal(await p.evaluate(()=>objects.size),0);
  }
},{width:1440,height:900}).catch(e=>{console.error(e);process.exitCode=1;});
