/* 在真实主平面上导入、撤销、持久化、重新载入、调整路宽。 */
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
run('RoadWeb',{scene:{components:[]}},async({p,root,frame,shot,ready,load,prompts})=>{
  const click=async sel=>{await p.click(sel);await frame();};
  const solve=async n=>p.waitForFunction(n=>StreetCanvas.precise&&StreetCanvas.review()?.junctions?.length===n,n);
  const rules=()=>p.evaluate(()=>StreetCanvas.rules());
  async function importDrawing(file){
    await click('#streetImport');
    await p.setInputFiles('#rvFile','Examples/Roads/'+file);
    await p.waitForSelector('#rvControls:not([hidden]) #rvAdd:enabled');
  }
  const enter=async()=>{await p.evaluate(()=>$('street').click());await p.waitForSelector('#streetImport');};
  await enter();await importDrawing('Boulevard.svg');
  await p.waitForSelector('#rvLayers [data-rvl="1"]');
  await click('#rvLayers [data-rvl="1"]');assert.match(await p.innerText('#rvCount'),/1 \/ 2/);
  await click('#rvNone');assert(await p.isDisabled('#rvAdd'));await click('#rvAll');
  await p.fill('#rvX','45');await p.fill('#rvY','50');await p.fill('#rvYaw','12');
  await click('#rvFocus');await shot('Layers');await click('#rvAdd');await solve(1);
  const initial=await rules();
  assert.equal(initial.roads.length,2);assert(initial.roads.some(r=>!!r.c1));
  await shot('Imported');await click('#undo');assert.equal((await rules()).roads.length,0);
  await click('#redo');await solve(1);assert.deepEqual((await rules()).roads,initial.roads);
  const save=async n=>{await click('#generate');await p.waitForFunction(n=>!pending&&draft.revision>=n,n);await ready();};
  await save(1);await p.reload();await ready();await enter();await solve(1);
  assert.deepEqual((await rules()).roads,initial.roads);
  const width='[data-road=widthCm]';
  await p.fill(width,'11.2');await p.locator(width).press('Tab');
  await p.waitForFunction(()=>StreetCanvas.rules().roads.some(r=>r.widthCm===1120));
  await solve(1);await shot('Resized');await save(2);await p.reload();await ready();await enter();await solve(1);
  assert((await rules()).roads.some(r=>r.widthCm===1120));
  const saved=load();assert.equal(saved.street.roads.length,2);
  await importDrawing('ArcCrossing.dxf');await click('#rvReplace');await click('#rvAdd');await solve(1);
  await p.waitForSelector('#rvPanel',{state:'hidden'});assert.equal((await rules()).roads.length,2);
  await shot('CAD');await click('#undo');await solve(1);
  assert((await rules()).roads.some(r=>r.widthCm===1120));
  await importDrawing('Intersection.geojson');await click('#rvReplace');await click('#rvAdd');
  await p.waitForSelector('#rvPanel',{state:'hidden'});await solve(1);await shot('Geo');
  const result={savedRevision:saved.revision,objects:Object.keys(saved.objects).length,junctions:await p.evaluate(()=>StreetCanvas.review().junctions.length),prompts};
  fs.writeFileSync(path.join(root,'Result.json'),JSON.stringify(result,null,2));console.log(result);
}).catch(e=>{console.error(e);process.exitCode=1;});
