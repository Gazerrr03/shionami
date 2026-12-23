/* 仅在原有离屏 QA 副本启动并连到该副本的浏览器与 NewMap。 */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{once}=require('node:events')
const root=process.env.LL59_EXPORT_TEST, temp=path.join(root,'Saved/Temp')
assert.match(root,/^E:\\AAA_UE\\LiveLayout59_Local\\QA\\LL59_ExportQA_Block_[a-zA-Z0-9_]+$/)
const delay=n=>new Promise(r=>setTimeout(r,n))
async function main(){
  const worker=spawn(process.env.LABPY,['-B','Scripts/LevelControl/whitebox_server.py'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','inherit']})
  let browser
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim()
    assert(url.startsWith('http://127.0.0.1:'))
    browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']})
    const p=await browser.newPage({viewport:{width:1600,height:980}})
    p.setDefaultTimeout(15000)
    const errors=[]
    p.on('pageerror',e=>{errors.push(e.message);console.log('page',e.message)})
    p.on('response',async r=>{if(r.url().endsWith('/playtest')&&r.status()!==200)console.log('playtest',r.status(),await r.text())})
    p.on('dialog',d=>d.accept())
    const start=Date.now()
    while(!fs.existsSync(path.join(temp,'WebStart.ready'))){
      if(Date.now()-start>100000)throw Error('UE 未准备好')
      await delay(240)
    }
    await p.goto(url)
    await p.waitForFunction(()=>draft.revision===0&&objects.size===6&&!!window.LevelRegions)
    await p.click('[data-work=walk]')
    await p.click('#pieTab')
    if(!process.env.LL59_JOIN){
      await p.check('#pieLive')
      await p.click('#pieStart')
    }
    await p.waitForFunction(()=>document.getElementById('pieResult').textContent.includes('实际角色跑测中'),null,{timeout:30000,polling:150})
    const player=await p.evaluate(()=>api('playtest'))
    assert(player.live&&player.phase==='recording'&&player.character)
    await p.evaluate(()=>select(['entry']))
    await p.click('#agentEntry')
    await p.waitForFunction(()=>document.querySelector('#levelAgent').dataset.agent==='ready',null,{timeout:10000}).catch(()=>{})
    await p.check('#laScene')
    await p.fill('#laInput','现场 把这扇门加宽三十厘米')
    await p.evaluate(()=>{
      window.commandTime=performance.now()
      window.timeApplied=null
      const watch=()=>{if(draft.revision>0)window.timeApplied=performance.now();else requestAnimationFrame(watch)}
      watch()
    })
    if(process.env.LL59_ENTER)await p.press('#laInput','Enter')
    else await p.click('#laSend')
    await p.waitForFunction(()=>draft.revision>=6&&objects.get('rise')?.kind==='stairs',null,{timeout:18000})
      .catch(async e=>{console.error('state',errors,await p.evaluate(()=>[draft.revision,$('laLive').textContent,$('pieResult').textContent]));throw e})
    const info=await p.evaluate(async()=>{
      const replay=await api('playtest')
      return {browserMs:Math.round(window.timeApplied-window.commandTime),revision:draft.revision,runRevision:replay.revision,source:replay.liveEdit?.source,
        pos:replay.positionCm,opening:objects.get('entry').openingWidthCm,
        spare:objects.get('spare').editorLabel,dirty:Array.from(changed),opId:replay.liveEdit.opId,
        same:draft.current.scene===draft.base.scene}
    })
    assert.equal(info.revision,6)
    assert.equal(info.runRevision,6)
    assert(info.same&&info.dirty.includes('spare'))
    assert.equal(info.spare,'保留这次手工编辑')
    assert.equal(info.opening,140)
    assert.deepEqual(errors,[])
    await p.waitForFunction(id=>$('liveHint').dataset.op===id&&$('level').value==='all',info.opId)
    await p.waitForTimeout(1000)
    await p.screenshot({path:path.join(temp,'UE-Browser.png')})
    await p.reload()
    await p.waitForFunction(()=>draft.revision===6&&objects.get('entry').openingWidthCm===140)
    fs.writeFileSync(path.join(temp,'WebSync.json'),JSON.stringify({status:'PASS',...info},null,2))
    fs.writeFileSync(path.join(temp,'WebSync.done'),'')
    console.log('PASS • SSE + reconnect',info)
  }finally{await browser?.close();worker.kill()}
}
main().catch(e=>{console.error(String(e.stack||e).replace(/#[-\w]{30,}/g,'#<private>').slice(0,500));process.exitCode=1})
