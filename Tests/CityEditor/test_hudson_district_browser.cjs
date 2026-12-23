/* 工作台隔离验证。读取本地 UE 装配回读的副本。聚焦和换版仅校验请求，不修改实际 UE。 */
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:delay}=require('node:timers/promises')
const {chromium}=require('playwright')
const root=path.resolve(__dirname,'../..')
const temp=path.join(root,'Saved/Temp')
fs.mkdirSync(temp,{recursive:true})
const source=process.argv[2]||path.join(temp,'CityHudsonStreetUE/LL59_ExportQA_River/Saved/Temp/Hudson/result.json')
const plan=JSON.parse(fs.readFileSync(source,'utf8').replace(/^\uFEFF/,''))
const work=fs.mkdtempSync(path.join(temp,'HudsonDistrictBrowser-'))
const python=path.join(process.env.UE59_ROOT||'E:/epic game/UE_5.9','Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe')
process.env.TEMP=process.env.TMP=process.env.TMPDIR=work
const session=path.join(work,'session.json')
const safety=s=>s.replace(/http:\/\/127\.0\.0\.1[^\s'"]*/g,'[local]').replace(/[a-zA-Z0-9_-]{43,}/g,'[id]')
async function run(){
 const server=spawn(python,['-B','-X','utf8','Scripts/LevelControl/city_server.py','--root',work],{cwd:root,windowsHide:true,stdio:'ignore'})
 const exited=once(server,'exit')
 const result={errors:[],calls:[],seed:plan.seed||19,geometryDigest:plan.geometryDigest||null}
 let browser,p
 console.log('输出',work)
 try{
  for(let i=0;i<100&&!fs.existsSync(session);i++)await delay(100)
  const {port,token}=JSON.parse(fs.readFileSync(session,'utf8'))
  const rejected=await fetch('http://127.0.0.1:'+port+'/city/v1/hudsonmap',{method:'POST',headers:{
   'Content-Type':'application/json','X-Layout-Token':token,'Origin':'http://127.0.0.1:'+port
  },body:JSON.stringify({key:'unknown'})})
  assert.equal(rejected.status,409)
  assert.equal((await rejected.json()).code,'INVALID_INPUT')
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--no-first-run']})
  p=await browser.newPage({viewport:{width:+process.env.HUD_WIDTH||1366,height:+process.env.HUD_HEIGHT||768},locale:'zh-CN'})
  p.setDefaultTimeout(35000)
  p.on('pageerror',e=>result.errors.push(safety(e.message)))
  p.on('console',e=>{if(e.type()==='error')console.warn(safety(e.text()))})
  let seed=plan.seed||19
  await p.route('**/city/v1/hudsondistrict',r=>r.fulfill({json:{...plan,seed,initialSeed:plan.initialSeed||19}}))
  await p.route('**/city/v1/hudsondistrictfocus',r=>{
   const d=r.request().postDataJSON()
   result.calls.push(d)
   return r.fulfill({json:{ok:true,id:d.id}})
  })
  await p.route('**/city/v1/hudsonreroll',r=>{
   seed=r.request().postDataJSON().seed
   result.calls.push({seed})
   return r.fulfill({json:{ok:true,seed}})
  })
  const el=s=>p.locator('#'+s)
  const click=s=>el(s).click()
  const ready=async()=>p.locator('#street[data-ready="true"]').waitFor()
  const frame=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  async function shot(name){
   await frame()
   await p.screenshot({path:path.join(work,name+'.png')})
   const note=await p.evaluate(()=>({count:document.getElementById('count').textContent,triangles:+document.getElementById('street').dataset.triangles,mode:document.getElementById('mode').textContent}))
   console.log(name,note)
   result[name]=note
  }
  const time=Date.now()
  await p.goto('http://127.0.0.1:'+port+'/hudson.html?district=1#'+token)
  await ready()
  result.firstMs=Date.now()-time
  assert.equal(await el('street').getAttribute('data-brick'),'height16')
  assert((await el('count').innerText()).includes('92'))
  assert.equal(await el('hudBuildings').locator('option').count(),plan.buildings.length+1)
  assert.equal(await el('hudBuildings').locator('optgroup').count(),plan.blocks.length)
  assert((await el('totals').textContent()).includes('本次使用 '+plan.usedMeshCount+' 种'))
  await shot('Overview')
  assert(result.Overview.triangles>0)
  assert(result.Overview.triangles<10000000,'远景复杂度')
  await click('walk')
  await shot('Walk')
  await click('focus')
  await frame()
  await click('hudNext')
  assert.equal(await el('hudBuildings').inputValue(),plan.buildings[0].id)
  await shot('First')
  await click('split')
  await shot('Explode')
  await click('assembled')
  await click('hudPrev')
  assert.equal(await el('hudBuildings').inputValue(),plan.buildings.at(-1).id)
  await shot('Last')
  await el('hudBuildings').selectOption(plan.focusId)
  await shot('Featured')
  await click('focus')
  await frame()
  await click('hudAll')
  await frame()
  await click('focus')
  await frame()
  const closeups=['brickView','roadView','escapeView'].filter(id=>plan.cameras?.[id])
  assert.equal(await el('hudDetail').isVisible(),closeups.length>0)
  for(const id of closeups){
   await el('hudDetail').selectOption(id)
   await shot(id)
   await Promise.all([p.waitForResponse(r=>r.url().endsWith('/hudsondistrictfocus')),click('focus')])
   assert.equal(result.calls.at(-1).id,id)
  }
  await click('hudFit')
  await click('night')
  await shot('Night')
  await click('night')
  const rect=await el('street').boundingBox()
  for(const [x,y] of [[.5,.5],[.4,.43],[.35,.41],[.68,.48],[.23,.45],[.43,.55]]){
   await p.mouse.click(rect.x+rect.width*x,rect.y+rect.height*y)
   await frame()
   if(await el('info').isVisible())break
  }
  assert(await el('info').isVisible(),'选择构件')
  await shot('Pick')
  await click('solo')
  await frame()
  assert.equal(await el('name').textContent(),'单件查看')
  await click('solo')
  await frame()
  await click('hudIsolate')
  await shot('SelectedBuilding')
  assert.deepEqual(result.calls,[{id:'street'},{id:plan.focusId},{id:'all'},...closeups.map(id=>({id}))])
  assert.deepEqual(result.errors,[])
  if(process.env.HUD_QUICK)return
  const initial=seed
  await el('hudSeed').fill('2147483647')
  assert(await el('hudRoll').isDisabled())
  await el('hudSeed').fill(String(initial))
  await Promise.all([p.waitForEvent('load'),click('hudRoll')])
  await ready()
  assert.equal(+await el('hudSeed').inputValue(),initial%2147483646+1)
  assert.equal(new URL(p.url()).search,'?district=1')
  await Promise.all([p.waitForEvent('load'),click('hudReset')])
  await ready()
  assert.equal(+await el('hudSeed').inputValue(),plan.initialSeed||19)
  assert.deepEqual(result.calls.slice(3+closeups.length),[{seed:initial%2147483646+1},{seed:plan.initialSeed||19}])
  await p.goto('http://127.0.0.1:'+port+'/hudson.html#'+token)
  await ready()
  assert((await el('count').innerText()).includes('823'))
  await shot('Original')
  assert.deepEqual(result.errors,[])
 }catch(e){
  if(p) {
   console.warn(safety(await p.evaluate(()=>document.getElementById('progress')?.innerText||'').catch(()=>'')))
   await p.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{})
  }
  console.warn(result.errors)
  throw e
 }finally{
  fs.writeFileSync(path.join(work,'result.json'),JSON.stringify(result,null,2))
  await browser?.close().catch(()=>{})
  if(server.pid&&server.exitCode===null)server.kill()
  await exited.catch(()=>{})
  if(fs.existsSync(session))fs.unlinkSync(session)
 }
}
run().catch(e=>{console.error(safety(e.stack||e.message));process.exitCode=1})
