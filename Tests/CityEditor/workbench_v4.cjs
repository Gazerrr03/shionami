/* 使用临时的 E 盘副本服务。不得连接主场景或已打开的 UE。 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {once}=require('node:events'),{spawn}=require('node:child_process'),{chromium}=require('playwright');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const py=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const frame=p=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
async function run(suite,data,test,viewport={width:1620,height:1000}){
  const root=path.resolve(process.env.LL59_TEST_DIR||'Saved/CityV4',suite);
  fs.mkdirSync(root,{recursive:true});
  const dir=fs.mkdtempSync(path.join(root,'private-'));
  // 真实草案按场景原始文件的 SHA-256 校验版本。传入 Buffer 时保留空白、编码和负零。
  for(const [name,value] of Object.entries(data))fs.writeFileSync(path.join(dir,name+'.json'),Buffer.isBuffer(value)?value:JSON.stringify(value));
  const worker=spawn(py,['-B','-c',[
    "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
    'import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
    "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
    'import whitebox_server; whitebox_server.run()'
  ].join(';'),dir],{env:{...process.env,TEMP:dir,TMP:dir,TMPDIR:dir},stdio:['ignore','pipe','inherit'],windowsHide:true});
  let browser,p;const errors=[],prompts=[];
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim();
    browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    p=await browser.newPage({viewport});p.setDefaultTimeout(18000);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    p.on('dialog',async d=>{prompts.push(d.message());await d.accept();});
    const ready=()=>p.waitForFunction(()=>!!draft.draftId&&!pendingPaint&&!pending&&online&&window.CityEditor);
    const shot=async name=>{await frame(p);await p.screenshot({path:path.join(root,name+'.png'),animations:'disabled'});};
    await p.goto(url);await ready();
    await test({p,root,dir,urls:[],errors,prompts,ready,frame:()=>frame(p),shot,load:()=>read(path.join(dir,'draft.json'))});
    assert.deepEqual(errors,[]);
  }catch(e){
    if(p){console.log(await p.evaluate(()=>['note','ceStatus','ceMassNote','caMessage','roadError','rvStatus'].map(k=>document.getElementById(k)?.textContent)).catch(()=>null));await p.screenshot({path:path.join(root,'Failure.png')}).catch(()=>{});}
    throw e;
  }finally{await browser?.close();worker.kill();}
}
module.exports={run,read,assert,fs,path};
