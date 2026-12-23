// 独立验证导入弹窗及真实解析服务。测试宿主只接收回调，不写入工作台工程。
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const root=path.resolve(__dirname,'../..');
const temp=path.join(root,'Saved/Temp');
fs.mkdirSync(temp,{recursive:true});
const work=fs.mkdtempSync(path.join(temp,'CityImportTest-'));
process.env.TEMP=process.env.TMP=process.env.TMPDIR=work;
const {chromium}=require('playwright');
const py=path.join(process.env.UE59_ROOT||'E:/epic game/UE_5.9','Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe');
const session=path.join(work,'session.json');
const host=`
 import {openImport} from './road-import.js';
 const token=location.hash.slice(1);
 history.replaceState({},'','/');
 document.body.innerHTML='<button id="show">导入中心线</button>';
 const rules={version:1,network:true,roads:[{id:'vector_1',a:[-6200,-2200,0],b:[6200,-2200,0]}]};
 async function post(route,data){
  const response=await fetch('/city/v1/'+route,{method:'POST',headers:{'X-Layout-Token':token,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok)throw Error(result.message);
  return result;
 }
 window.applied=[];
 document.querySelector('#show').onclick=()=>openImport({post,rules,center:[300,400,0],
   onApply(roads,{replace}){window.applied.push({roads,replace});rules.roads=replace?roads:rules.roads.concat(roads)}});
`;
const safe=s=>String(s).replace(/https?:\/\/127\.0\.0\.1[^\s"']*/gi,'[local]').replace(/[a-zA-Z0-9_-]{43,}/g,'[id]');

async function run(){
 const service=spawn(py,['-B','-X','utf8','Scripts/LevelControl/city_server.py','--root',work],
   {cwd:root,windowsHide:true,stdio:'ignore'});
 const exited=once(service,'exit');
 let browser,page;
 const errors=[];
 try{
  for(let i=0;i<150&&!fs.existsSync(session);i++)await delay(100);
  const {port,token}=JSON.parse(fs.readFileSync(session,'utf8'));
  assert(Number.isInteger(port)&&port>=1024&&port<=65535&&/^[a-zA-Z0-9_-]{43}$/.test(token));
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--disable-background-networking','--no-first-run']});
  page=await browser.newPage({viewport:{width:1440,height:930}});
  const p=page;
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(safe(e.message)));
  await p.route('**/app.js',route=>route.fulfill({contentType:'text/javascript',body:host}));
  await p.goto('http://127.0.0.1:'+port+'/#'+token);
  const click=s=>p.locator(s).click();
  const ready=()=>p.locator('#rvAdd:enabled').waitFor();
  const load=async name=>{
   await click('#show');
   await p.setInputFiles('#rvFile',path.join(root,'Examples/Roads',name));
   await ready();
  };
  const apply=async()=>{
   await click('#rvAdd');
   await p.locator('#rvPanel').waitFor({state:'detached'});
   return p.evaluate(()=>window.applied.at(-1));
  };
  await load('Boulevard.svg');
  assert.equal(await p.inputValue('#rvX'),'3');
  await click('[data-rvl="1"]');
  assert.equal(await p.innerText('#rvCount'),'1 / 2');
  await click('#rvNone');assert(await p.isDisabled('#rvAdd'));await click('#rvAll');
  await click('#rvPicker summary');
  await p.fill('#rvQuery','v2');
  assert.equal(await p.locator('[data-rvf]').count(),1);
  await click('[data-rvf="v2"]');
  await p.fill('#rvX','1.5');await p.fill('#rvY','-7.5');await p.fill('#rvScale','0.5');
  await p.fill('#rvYaw','90');await p.selectOption('#rvOrigin','first');
  await click('#rvFocus');
  await p.screenshot({path:path.join(work,'Import.png')});
  const svg=await apply();
  assert.equal(svg.replace,false);
  assert.equal(svg.roads.length,1);
  assert.notEqual(svg.roads[0].id,'vector_1');
  assert.deepEqual(svg.roads[0].a,[150,-750,0]);
  assert.deepEqual(svg.roads[0].c1,[-750,1250,0]);
  await load('ArcCrossing.dxf');
  await p.check('#rvReplace');
  const cad=await apply();
  assert(cad.replace&&cad.roads.length===2&&cad.roads.some(r=>r.c1));
  await load('Intersection.geojson');
  await p.check('#rvReplace');
  await p.screenshot({path:path.join(work,'Geo.png')});
  assert.equal((await apply()).roads.length,2);
  await click('#show');await click('#rvExample');await ready();
  await p.screenshot({path:path.join(work,'Junctions.png')});
  const demo=await apply();
  assert.deepEqual(demo.roads.map(r=>r.id),['main','side','road_1']);
  assert.deepEqual(demo.roads[0].a,[-6600,-100,0]);
  assert.deepEqual(demo.roads.map(r=>r.widthCm),[1400,740,840]);
  await click('#show');
  await p.setInputFiles('#rvFile',{name:'bad.dxf',mimeType:'application/octet-stream',buffer:Buffer.from('invalid')});
  await p.waitForSelector('#rvStatus.ri-error');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rvPanel',{state:'detached'});
  assert.equal(await p.evaluate(()=>window.applied.length),4);
  assert.deepEqual(errors,[]);
  console.log('中心线导入、双路口、错误回退通过',work);
 }catch(e){
  if(page){
   console.error(safe(await page.evaluate(()=>document.getElementById('rvStatus')?.textContent||'').catch(()=>'')));
   await page.screenshot({path:path.join(work,'Failure.png')}).catch(()=>{});
  }
  console.error(errors);
  throw e;
 }finally{
  await browser?.close().catch(()=>{});
  if(service.pid&&service.exitCode===null)service.kill();
  await exited.catch(()=>{});
  if(fs.existsSync(session))fs.unlinkSync(session);
 }
}
run().catch(e=>{console.error(safe(e.stack||e),work);process.exitCode=1});
