/* node Tests/CityEditor/test_city_scene_prompt.cjs [--ui]。可选浏览器测试只在内存中运行，不启动服务。 */
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const root=path.resolve(__dirname,'../..')
const dir=path.join(root,'Scripts/LevelControl/Web/City')
const js=path.join(dir,'scene-prompt.js')
const options={id:'d_12345678',boundsCm:[-9800,-21800,20600,-3000],pattern:'grid',exit:'south',branches:false,
 blockWidthCm:9600,blockDepthCm:8200,floors:4,form:'mixed',through:'buildings',seed:19}
const state={tool:'district',data:{baseRevision:6,previewId:'pending',rules:{refine:{edits:{}}}},busy:false,
 district:{options},building:{id:'one',floors:3,detail:{bays:4,facade:'brick',interior:'none',roof:'auto'}}}

async function unit(){
 const {parseScenePrompt:parse,reviewScenePrompt:review}=await import(pathToFileURL(js))
 const district=text=>parse(text,'district')
 const building=text=>parse(text,'building')
 assert.deepEqual(district('弧形路网，北侧出口，补支路，沿街联排五层'),
  {pattern:'curve',exit:'north',branches:true,form:'row',floors:5,through:'buildings'})
 assert.deepEqual(district('街坊 95.25 × 80 米，斜交网格，只分地'),
  {blockWidthCm:9525,blockDepthCm:8000,pattern:'skew',through:'parcels'})
 assert.deepEqual(district('请把路网改为正交网格，独栋三层，不补支路，东侧出口，种子１２'),
  {pattern:'grid',form:'detached',floors:3,through:'buildings',branches:false,exit:'east',seed:12})
 assert.deepEqual(district('街坊面宽一百二十米，进深九十米，出口朝西，只修路'),
  {blockWidthCm:12000,blockDepthCm:9000,exit:'west',through:'roads'})
 assert.deepEqual(building('红砖立面，四开间，首层商铺'),{facade:'brick',bays:4,interior:'shop'})
 assert.deepEqual(building('请把这栋楼改成十二层，现代玻璃，设备屋顶，首层办公'),
  {floors:12,facade:'modern',roof:'equipment',interior:'office'})
 assert.deepEqual(building('主入口百分之三十五，打开步行穿廊'),{doorPct:35,corridor:'walk'})
 assert.deepEqual(building('后勤门 80％，关闭穿廊，石材外墙'),{servicePct:80,corridor:'closed',facade:'stone'})
 for(const text of ['','-3层','3.5层','十三层','门99%','楼高28米','7开间','请拆除其他楼','北侧出口',
  '全城都改成4层','石材或红砖','4层，6层','4层，自动采纳','改成3层<script>alert(1)</script>'])assert.throws(()=>building(text))
 for(const text of ['只分地，五层','北侧出口，南侧出口','街坊 30 × 400 米','新增片区','片区宽120米','主入口 40%'])assert.throws(()=>district(text))
 const updated=review(state,district('西侧出口，联排六层'))
 assert.deepEqual(updated.payload,{...options,exit:'west',form:'row',floors:6})
 assert.notEqual(updated.payload.boundsCm,options.boundsCm)
 assert.equal(updated.diff.length,3)
 assert.equal(state.district.options.exit,'south')
 assert.throws(()=>review(state,{boundsCm:[1,2,3,4]}))
 assert.throws(()=>review(state,{seed:-1}))
 assert.throws(()=>review(state,{exit:'up'}))
 assert.throws(()=>review(state,{branches:'false'}))
 assert.throws(()=>review(state,{id:'another'}))
 assert.throws(()=>review({...state,district:null},{floors:5}))
 const make=edit=>({...state,tool:'refine',data:{rules:{refine:{edits:{one:edit}}}}})
 assert.deepEqual(review(make({}),building('主入口35%，打开步行穿廊')).payload,{corridor:'walk',doorPct:35,servicePct:35})
 assert.deepEqual(review(make({corridor:'service'}),building('后门40%')).payload,{doorPct:40,servicePct:40})
 assert.deepEqual(review(make({}),building('三层，红砖')).diff,[])
 for(const [edit,patch] of [[{locked:true},{floors:4}],[{p1:{}},{floors:4}],[{partner:'two'},{roof:'flat'}],
  [{part:'custom'},{facade:'stone'}],[{corridor:'walk'},{doorPct:30,servicePct:50}],[{},{floors:true}],[{},{seed:2}]]){
  assert.throws(()=>review(make(edit),patch))
 }
 console.log('PASS local intent, scope and review')
}

async function ui(){
 const work=fs.mkdtempSync(path.join(root,'Saved/Temp/ScenePrompt-'))
 process.env.TEMP=process.env.TMP=process.env.TMPDIR=work
 const {chromium}=require('playwright')
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||
  'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--no-first-run']})
 try{
  const page=await browser.newPage({viewport:{width:900,height:740}})
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/*',route=>{issues.push('unexpected network');return route.abort()})
  await page.setContent('<!DOCTYPE html><html lang="zh"><meta charset="utf-8"><body></body></html>')
  for(const file of ['city.css','scene-prompt.css'])await page.addStyleTag({content:fs.readFileSync(path.join(dir,file),'utf8')})
  await page.evaluate(async({source,state})=>{
   const {createScenePrompt}=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})))
   window.calls=[]
   window.state=state
   window.panel=createScenePrompt({read:()=>state,toast:text=>calls.push(text),district:p=>calls.push(['district',p]),
    building:p=>calls.push(['building',p]),post:(route,data)=>{
     calls.push([route,data])
     return new Promise(resolve=>{window.reply=resolve})
    }})
   panel.open()
  },{source:fs.readFileSync(js,'utf8'),state:structuredClone(state)})
  const calls=()=>page.evaluate(()=>window.calls)
  await page.fill('#promptText','斜交路网，联排五层')
  assert.equal(await page.locator('#promptDiff > div').count(),3)
  await page.click('#promptAI')
  assert.deepEqual(await calls(),[])
  await page.click('#promptAsk')
  assert.deepEqual(await calls(),[['sceneai',{target:'district',request:'斜交路网，联排五层',allowCodex:true}]])
  await page.evaluate(()=>window.reply({target:'district',patch:{id:'bad',form:'row'}}))
  assert.equal(await page.isDisabled('#promptApply'),true)
  await page.click('#promptAsk')
  await page.evaluate(()=>window.reply({target:'district',patch:{pattern:'skew',form:'row',floors:5}}))
  assert.equal((await calls()).length,2)
  await page.click('#promptApply')
  assert.deepEqual((await calls())[2],['district',{...options,pattern:'skew',form:'row',floors:5}])
  await page.evaluate(()=>{window.state.tool='refine';window.panel.open()})
  await page.fill('#promptText','主入口35%，打开步行穿廊')
  await page.screenshot({path:path.join(work,'review.png')})
  await page.click('#promptApply')
  assert.deepEqual((await calls())[3],['building',{doorPct:35,servicePct:35,corridor:'walk'}])
  await page.evaluate(()=>window.panel.open())
  await page.fill('#promptText','4层')
  await page.evaluate(()=>{window.state.data.baseRevision++;window.panel.render()})
  assert.equal(await page.isDisabled('#promptApply'),true)
  await page.keyboard.press('Escape')
  await page.evaluate(()=>window.panel.open())
  await page.fill('#promptText','五层')
  await page.click('#promptAI')
  await page.click('#promptAsk')
  await page.click('#promptCancel')
  await page.evaluate(()=>{window.panel.open();window.reply({target:'building',patch:{floors:5}})})
  assert.equal(await page.isDisabled('#promptApply'),true)
  assert.equal((await calls()).length,5)
  assert.deepEqual(issues,[])
  console.log('PASS isolated browser, no service, no model, no network',work)
 }finally{await browser.close()}
}

unit().then(()=>process.argv.includes('--ui')?ui():null).catch(e=>{console.error(e);process.exitCode=1})
