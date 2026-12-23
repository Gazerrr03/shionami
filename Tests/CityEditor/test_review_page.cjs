'use strict';
const fs=require('node:fs'),path=require('node:path');
process.chdir(path.resolve(__dirname,'../..'));
process.env.TEMP=process.env.TMP=path.resolve('Saved/CityV4/QAView/Temp');
fs.mkdirSync(process.env.TEMP,{recursive:true});
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),a=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking','--disable-gpu']});
try{
 const root=path.resolve('Docs/Validation/CityEditor/V4'),url=pathToFileURL(root+'/index.html').href;
 const p=await b.newPage({viewport:{width:1580,height:972}});p.setDefaultTimeout(8000);
 const errors=[],miss=[];p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>{if(!String(r.failure()?.errorText).includes('ABORTED'))miss.push(r.url().slice(-90))});
 await p.goto(url);await p.waitForSelector('#list button');
 const report=path.resolve('Saved/CityV4/QAView');fs.mkdirSync(report,{recursive:true});
 async function shot(name){
  await p.evaluate(async()=>{await Promise.all([...document.querySelectorAll('#viewer img[src], #list img')].map(i=>{i.loading='eager';return i.decode()}));});
  await p.screenshot({path:path.join(report,name+'.png')});
  a.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,name);
 }
 await shot('Review_D');
 await p.locator('#split').fill('65');
 a.ok(await p.evaluate(()=>{const frame=document.querySelector('#viewer').getBoundingClientRect(),s=document.querySelector('#seam').getBoundingClientRect();return Math.abs(s.left-frame.left-.65*frame.width)<2;}));
 await p.getByRole('button',{name:'原街',exact:true}).click();
 a.equal((await p.locator('#numbers b').first().textContent()).replaceAll(',',''),'972');
 await p.getByRole('button',{name:'道路回编',exact:true}).click();
 a.equal((await p.locator('#numbers b').nth(1).textContent()),'0');
 await p.getByRole('button',{name:'灯晕返修',exact:true}).click();
 a.ok(await p.evaluate(()=>document.querySelector('#front').src.endsWith('Glints_Night.png')));
 await p.getByRole('button',{name:'主工程',exact:true}).click();
 a.ok(p.url().endsWith('#scene/Night/5'));await p.reload();
 a.equal(await p.locator('#switches [aria-pressed=true]').textContent(),'主工程');
 a.equal((await p.locator('#numbers b').first().textContent()).replaceAll(',',''),'1033');
 await shot('Review_Main');
 await p.keyboard.press('ArrowRight');a.ok(p.url().includes('#scene/LampStreet/'));
 await p.keyboard.press('ArrowLeft');a.ok(p.url().endsWith('#scene/Night/0'));
 await p.click('#full');await p.keyboard.press('Escape');
 a.equal(await p.getAttribute('#full','aria-pressed'),'false');
 const links=new Set();let measures=[];
 for(const [mode,n]of Object.entries({scene:24,assets:14,walk:11,editor:7})){
   await p.click('[data-mode="'+mode+'"]');a.equal(await p.locator('#list button').count(),n);
   for(let row=0;row<n;row++){
    await p.locator('#list button').nth(row).click();
    const count=await p.locator('#switches button').count();
    for(let i=0;i<count;i++){
      const trace=await p.evaluate(async i=>{
        document.querySelectorAll('#switches button')[i].click();
        const images=[...document.querySelectorAll('#back,#viewer.compare #front')];await Promise.all(images.map(x=>x.decode()));
        return [images.every(x=>x.naturalWidth>0&&x.naturalHeight>0),...Array.from(document.links,l=>l.getAttribute('href'))];
      },i);
      a.equal(trace.shift(),true);trace.forEach(x=>links.add(x));measures.push(mode+row+'_'+i);
    }
   }
 }
 for(const x of links){if(!x.startsWith('#'))a.ok(fs.existsSync(path.resolve(root,x)),'Missing '+x);}
 await p.click('[data-mode="assets"]');await p.locator('#list button').nth(1).click();await shot('Review_A');
 await p.fill('#filter','护柱');a.equal(await p.locator('#list button').count(),1);
 await p.setViewportSize({width:390,height:844});await p.click('[data-mode="scene"]');await shot('Review_M');
 await p.click('[data-mode="assets"]');await shot('Review_AM');
 await p.click('[data-mode="walk"]');await shot('Review_WM');
 await p.click('[data-mode="editor"]');await p.locator('#list button').nth(3).click();await shot('Review_EM');
 a.deepEqual(errors,[]);a.deepEqual(miss,[]);
 console.log('REPORT_PASS',measures.length,links.size);fs.writeFileSync(report+'/Verified.json',JSON.stringify({screens:measures.length,links:links.size,errors,miss,desktop:[1580,972],mobile:[390,844]},null,2))
}finally{await b.close()}
})().catch(e=>{console.error(e.message.slice(0,480),e.stack?.slice(-255));process.exitCode=1;})
