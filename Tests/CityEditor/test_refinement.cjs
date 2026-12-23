/* 通过真实网关 schema 和工作台适配器检查深化提案，测试不向模型发消息。 */
'use strict';
const {run,assert,path,fs}=require('./workbench_v4.cjs');
(async()=>{
 const {check}=await import('../../LevelAgent/mcp-server/tools.mts');
 await run('Refinement',{},async({p,ready,frame,load,shot,dir})=>{
  await p.evaluate(()=>{
    const panel=$('levelAgent');
    let reply,taskId;
    LevelScene.init(panel,r=>reply=r,()=>{});
    $('laScene').disabled=false;$('laScene').click();
    window.qaBegin=()=>{taskId=crypto.randomUUID();LevelScene.begin(taskId);};
    window.qaCall=async([name,args])=>{
      reply=null;await LevelScene.tool({type:'tool',taskId,requestId:crypto.randomUUID(),name,args});
      if(!reply?.ok)throw Error(name+': '+reply?.message);
      return reply.result;
    };
    window.qaDone=()=>LevelScene.state({tasks:[{id:taskId,status:'completed'}]});
  });
  const begin=()=>p.evaluate(()=>qaBegin());
  const call=(k,a={})=>{assert(check(k,a),k);return p.evaluate(pair=>qaCall(pair),[k,a]);};
  const propose=async(k,a,commit=true)=>{
    const revision=load().revision;
    const info=await call('preview_'+k,{revision,...a});
    assert.equal(info.status,'preview_only');assert.equal(load().revision,revision);
    await frame();
    await p.evaluate(commit=>{qaDone();$(commit?'laCommit':'laDiscard').click();},commit);
    await ready();await frame();
    if(commit&&load().revision!==revision+1)throw Error(k+' '+await p.innerText('#laPermission')+' '+await p.innerText('#note'));
    assert.equal(load().revision,revision+Number(commit));
    console.log('PASS',k,info.affected);
    return info.ids;
  };
  await begin();
  const [floor,wall]=await propose('level_parts',{parts:[{kind:'floor',sizeCm:[1800,1200,25],positionCm:[0,0,-25]},
    {kind:'wall',sizeCm:[1200,30,330],positionCm:[0,0,0],yawDegrees:90}]});
  const route={startCm:[-400,0,0],endCm:[400,0,0]};
  await begin();
  assert.equal((await call('check_walk_route',route)).ok,false);
  const context=await call('get_refinement_context',{id:wall});
  await propose('opening',{id:wall,version:context.actor.version,kind:'door',centerCm:600,widthCm:180,heightCm:240});
  await begin();
  assert.equal((await call('check_walk_route',route)).ok,true);
  await p.selectOption('#sceneStyle','ruins');
  await p.evaluate(id=>select([id]),wall);
  await begin();
  assert.equal((await call('get_refinement_context',{id:wall})).style.scene,'ruins');
  await propose('region_finish',{});
  assert.equal(load().objects[wall].levelFinish.style,'ruins');
  await begin();
  assert.equal((await call('check_walk_route',route)).ok,true);
  const [tower]=await propose('building',{name:'测试楼',interior:'lobby',positionCm:[5000,5000,0],floors:4});
  await begin();
  const {actor}=await call('get_refinement_context',{id:tower});
  assert.equal(actor.floors,4);
  await propose('room_layout',{id:tower,version:actor.version,floor:1,walls:[{a:[-300,-200],b:[300,-200],doorOffsetCm:300}]});
  await begin();
  const after=await call('get_refinement_context',{id:tower});
  assert.equal(after.actor.interior.walls.length,1);
  await propose('building',{id:tower,version:after.actor.version,floors:5});
  await begin();
  await propose('kit',{example:'corner_shop',positionCm:[2400,2000,0]});
  await begin();
  const info=await call('get_refinement_context',{query:'garden/gallery'});
  assert(info.library.some(i=>i.key==='garden/gallery'));
  await propose('library',{key:'garden/gallery',positionCm:[-5000,3000,0]},false);
  await begin();
  await propose('terrain',{positionCm:[0,0,0],spanCm:20000,riseCm:300},false);
  await begin();
  await propose('road_network',{pattern:'grid',positionCm:[50000,60000,0]});
  await begin();
  const city=await call('get_refinement_context');
  assert.equal(city.totalBlocks,4);
  await propose('block_layout',{blockId:city.blocks[0].id,layout:'mixed',widthCm:1200,depthCm:1400});
  await begin();
  assert.equal((await call('get_playtest_feedback')).run.phase,'idle');
  await shot('Block');
 });
})().catch(e=>{console.error(e);process.exitCode=1;});
