const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-metal','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});

const click=(id,k='')=>p.click('#'+id+(k?' button[data-k="'+k+'"]':''));
const ready=()=>p.waitForFunction(()=>document.querySelector('#load').hidden);
await p.goto(process.argv[2]+'?v=Z3&angle=waist&part=waist&view=live');await ready();
await p.screenshot({path:'qa/web-Z3.png'});
await p.selectOption('#isolate','waistSet');await ready();await p.screenshot({path:'qa/presentation.png'});
await click('allpieces');await click('angles','seam');await ready();assert.equal(await p.inputValue('#part'),'shoulder');
await click('angles','waist');await ready();assert.equal(await p.inputValue('#part'),'waist');
assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
