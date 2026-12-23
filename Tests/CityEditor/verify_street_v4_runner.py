"""仅供 verify_street_v4.py 调用。工作台、备份、浏览器缓存、探针、截图均放在隔离副本。"""
import hashlib
from html import escape
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

# 浏览器走与用户相同的确认、导出、回执流程。令牌只留在内存中。
DRIVER=r"""
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{once}=require('node:events');
const out=process.env.SP4_OUT,root=process.env.SP4_MAP,dry=process.env.SP4_DRY==='1';
const read=(base,n)=>JSON.parse(fs.readFileSync(path.join(base,n+'.json'),'utf8').replace(/^\uFEFF/,''),(k,v)=>v===0?0:v);
const write=(name,value)=>{
  fs.writeFileSync(path.join(out,name+'.tmp'),JSON.stringify(value,null,1));
  fs.renameSync(path.join(out,name+'.tmp'),path.join(out,name+'.json'));
};
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
const start=[
  "import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  "import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]).resolve()",
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(n+'.json') for n in ('scene','command','receipt')]",
  "import whitebox_server;whitebox_server.run()"
].join(';');
const worker=spawn(process.env.SP4_PY,['-B','-c',start,root],{windowsHide:true,stdio:['ignore','pipe','inherit']});
let browser,page;
const errors=[];
async function run(){
 try{
  const url=(await Promise.race([once(worker.stdout,'data'),once(worker,'exit').then(()=>{throw Error('server stopped')})]))[0].toString().trim();
  assert.ok(url.startsWith('http://127.0.0.1:'));
  browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  page=await browser.newPage({viewport:{width:1650,height:1000}});
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>/雨夜|封存|更新为精模|恢复原街具|与相邻|轮廓重叠|仍要写入/.test(d.message())?d.accept():d.dismiss());
  await page.goto(url);
  const ready=()=>page.waitForFunction(()=>draft.draftId&&window.OriginalRoads&&objects.size&&!pending);
  await ready();
  async function transfer(restore){
    await page.reload();await ready();
    if(!await page.isVisible('#street'))await page.click('[data-panel="build"]');
    await page.click('#street');
    const precise=()=>page.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    await precise();await page.click('#originalRoads');
    if(!restore){
      await precise();
      assert.equal(await page.evaluate(()=>StreetCanvas.review().issues.length),0);
      await page.click('#generate');
    }
    await page.waitForFunction(()=>!StreetCanvas.active&&!pending);
  }
  const before=read(out,'Original'),candidate=read(out,'Upgraded');
  const results={};
  async function stage(phase){
    const d=read(root,'draft'),o=d.objects,reference=phase.startsWith('Original')?before:candidate;
    const rows=Object.values(o),rain=rows.filter(c=>c.id.startsWith('rain/street/'));
    const env=before.components.find(c=>c.liveEnvironment).liveEnvironment;
    assert.deepEqual(rows.filter(c=>c.liveEnvironment).map(c=>c.liveEnvironment),[env]);
    for(const c of reference.components)if(phase!=='Converted'||(
      !c.id.startsWith('rain/street/')&&c.id!=='rain/weather/sky/skin'&&c.generatedBy!=='street'))
      assert.deepEqual(o[c.id],c,c.id);
    if(phase==='Converted'){
      assert.equal(rain.length,0);
      assert.equal(o['rain/weather/sky/skin'].rainRoadArchive.rows.length,candidate.components.filter(c=>c.id.startsWith('rain/street/')).length);
      assert.equal(d.street.roads.length,before.street.roads.length+2);
    }else{
      assert.equal(rows.length,reference.components.length);
      assert.deepEqual(d.street,before.street);
    }
    const record=results[phase]={objects:rows.length,streetOriginal:rain.length,lightCount:env.localLights.length};
    console.log(phase,'draft',record.objects,record.streetOriginal);
    if(dry)return;
    const status=()=>page.evaluate(()=>api('export-status',{})),last=(await status()).id;
    await page.click('#ueToggle');
    await page.click('#export');
    const expiry=Date.now()+335000;
    while(Date.now()<expiry){
      await sleep(750);
      const job=await status();
      if(!job.id||job.id===last)continue;
      if(job.phase==='error')throw Error(job.message);
      if(job.phase!=='done')continue;
      assert.equal(job.requestId,read(root,'receipt').requestId);
      assert.equal(job.previewId,read(root,'preview-ticket').requestId);
      assert.equal(read(root,'Exports/NewMap-components').components.length,rows.length);
      Object.assign(record,{seconds:job.elapsedSeconds,parts:job.parts,receipts:true});
      write('Shot',{phase,requestId:job.requestId,full:process.env.SP4_FULL==='1'});
      const walking=phase==='Restored'&&process.env.LL59_STREET_WALK==='1';
      for(let j=0;j<(walking?2000:360);j++){
        await sleep(500);
        if(fs.existsSync(path.join(out,'Error.txt')))throw Error('PIE probe failed. See Error.txt');
        if(fs.existsSync(path.join(out,phase+'PIE.json'))){
          const check=read(out,phase+'PIE');
          record.issues=check.errors.length;
          if(walking){
            const routes=read(out,'Traversal');
            assert.equal(routes.length,11);record.routes=routes.length;
            record.walkedMeters=Math.round(routes.reduce((n,r)=>n+r.distanceXYCm,0))/100;
            assert.ok(routes.every(r=>r.ok),'walkthrough failed');
          }
          console.log(phase,'PIE',check.shots,'issues',record.issues);return;
        }
      }
      throw Error('waiting for PIE screenshots timed out');
    }
    throw Error('waiting for export timed out');
  }
  await stage('Original');
  if(dry)await page.evaluate(async patchData=>{await patch(patchData.put,patchData.remove,{strictRevision:true});},read(out,'Patch'));
  else{
    await page.reload();await ready();
    await page.click('#leftNav [data-panel="assets"]');
    await page.click('#propsCard');
    await page.click('#rbUpgrade');
    await page.waitForFunction(()=>!pending&&!$('rainBrowser').open);
  }
  await stage('Upgraded');
  await transfer(false);await stage('Converted');
  await transfer(true);await stage('Restored');
  assert.deepEqual(errors,[]);
  write(dry?'BrowserDry':'Browser',results);
  assert.ok(!Object.values(results).some(r=>r.issues),'Issues recorded in PIE reports');
 }finally{
  if(browser)await browser.close();
  if(worker.exitCode===null&&worker.signalCode===null){
    const stop=once(worker,'exit');if(worker.kill())await stop;
  }
  fs.rmSync(path.join(root,'whitebox-session.json'),{force:true});
 }
}
run().catch(e=>{console.error(e.message.replace(/http\S+/g,'[local]').slice(0,260));process.exitCode=1;});
"""


def snapshot(folder):
    def sha(p):
        with p.open("rb") as f:
            return hashlib.file_digest(f,"sha256").hexdigest()
    return {p.relative_to(folder):sha(p) for p in folder.rglob("*") if p.is_file()}


def compare(out):
    """同一机位并排审阅。只引用本轮已完成截图，不把模拟阶段显示成有效画面。"""
    shots=json.loads((out/"Shots.json").read_text("utf8"))
    phases={"Original":"原街","Upgraded":"新街具","Converted":"中心线回编","Restored":"恢复新街具"}
    rows=[]
    for phase,label in phases.items():
        file=out/(phase+"PIE.json")
        if file.exists():
            review=json.loads(file.read_text("utf8"))
            rows.append(f'<a href="{file.name}">{label} · {len(review["shots"])} 张 · {len(review["errors"])} 条异常</a>')
        else:rows.append(f"<span>{label} · 未完成</span>")
    body=['''<!doctype html><html lang="zh"><meta charset="utf-8"><title>雨街 · 同机位对比</title>
    <style>body{background:#17191b;color:#ddd;margin:0;font:14px system-ui}header{position:sticky;top:0;
    background:#17191bf5;padding:18px;display:flex;flex-wrap:wrap;gap:22px;border-bottom:1px solid #555}
    a{color:#ffe000}section{padding:16px;border-bottom:1px solid #444}b{font:700 16px monospace;color:white}
    main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,500px),1fr));gap:10px}
    img{width:100%;display:block}small{font:12px monospace;margin-left:16px;color:#aaa}
    p{margin:10px 0}h1{margin:0;font-size:15px}</style>
    <header><h1>街具材质与位置对比 · 待人工审阅</h1>''',*rows,"</header>"]
    for name,pose in shots.items():
        cards=[]
        for phase,label in phases.items():
            photo=out/phase/(name+".png")
            if photo.is_file():
                path=escape(photo.relative_to(out).as_posix())
                cards.append(f'<div><p>{label}</p><a href="{path}"><img loading="lazy" src="{path}" alt="{label}"></a></div>')
        if cards:
            body.extend([f'<section><b>{escape(name)}</b><small>{escape(str(pose))}</small><main>',*cards,"</main></section>"])
    (out/"Compare.html").write_text("\n".join(body)+"</html>",encoding="utf8")


def driver(work,out,folder,dry,full,walk=False,script=DRIVER):
    tmp=out/"Temp"
    tmp.mkdir(exist_ok=True)
    env=dict(os.environ,SP4_OUT=str(out),SP4_MAP=str(folder),SP4_PY=sys.executable,
             SP4_DRY=str(int(dry)),SP4_FULL=str(int(full)),TMP=str(tmp),TEMP=str(tmp),TMPDIR=str(tmp),
             PYTHONDONTWRITEBYTECODE="1",PYTHONUTF8="1",LL59_EXPORT_TEST="" if dry else str(work))
    env.pop("ST_LIVELAYOUT_ROOT",None)
    env['LL59_STREET_WALK']='1' if walk and not dry else '0'
    node_deps=Path.home()/".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"
    if node_deps.is_dir() and not env.get("NODE_PATH"):
        env["NODE_PATH"]=str(node_deps)
    result=subprocess.run(["node","-e",script],env=env,cwd=work,stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
    log=result.stdout.decode("utf8","replace")
    (out/"Browser.log").write_text(log,encoding="utf8")
    print(log,flush=True)
    if result.returncode:
        raise RuntimeError("浏览器流程未完成，见 Browser.log 与 Error.txt")


def rehearsal(project,out):
    folder=out/"BrowserMap"
    folder.mkdir()
    shutil.copy2(out/"Original.json",folder/"scene.json")
    assert (out/"Upgraded.json").is_file() and (out/"Patch.json").is_file()
    driver(project,out,folder,True,False)


def run(project,qa,out,full,walk=False,*,boards=False,profile=False,lod_study=False,candidate_lod=False,indoor=False,envelope=False):
    """仅在指定 QA 路径临时切换存档。正在运行同副本的编辑器时禁止移动工作区。"""
    import time
    assert qa==Path("E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213")==qa.resolve()
    assert out.resolve().is_relative_to(qa/"Saved/StreetQA/StreetReview")
    folder=qa/"Saved/LiveLayout/NewMap"
    template=qa/"Tests/CityEditor/export_qa_ue.py"
    marker=qa/"Saved/Temp/ExportQA.done"
    before=out/"Before"
    assert all(p.resolve()==p for p in [folder,template,marker])
    assert folder.is_dir() and not before.exists() and not (folder/"whitebox-session.json").exists()
    def busy():
        check=subprocess.run(["powershell.exe","-NoProfile","-Command",
          "$ErrorActionPreference='Stop'; $p=Get-CimInstance Win32_Process -Filter \"Name='UnrealEditor.exe' or Name='UnrealEditor-Cmd.exe'\"; "
          "if($p | Where-Object {$_.CommandLine -like '*LL59_ExportQA_20261213*'}){exit 1}"],
          capture_output=True,creationflags=subprocess.CREATE_NO_WINDOW)
        return check.returncode!=0
    if busy():
        raise RuntimeError("隔离副本可能已有 UE 在运行")
    # 同步已发布工程资源，不复制主草案或配置中的凭据。
    indoor=indoor or envelope
    envelope_files=("ArtSource/CityEditor/T_CE_OpeningMask.png","Content/AI_layout/CityEditor/T_CE_OpeningMask.uasset",
                    "Content/AI_layout/CityEditor/M_CE_OpeningInterior.uasset") if envelope else ()
    for name in (*envelope_files,"Content/AI_layout/RainLibrary" if boards else "Content/AI_layout/StreetPropsV4","Scripts/LevelControl","Content/Python","library/kits/street_props_v4",
                 "Source/LiveLayout59/LevelControl/CityBuildingLibrary.h","Source/LiveLayout59/LevelControl/CityBuildingLibrary.cpp",
                 "LiveLayout.html","Scripts/Workbench.ps1","Tests/CityEditor/export_qa_ue.py",
                 "library/kits/rain_city/index.json","ArtSource/StreetPropsV4/apply_props.py",
                 "ArtSource/StreetPropsV4/refs/props","ArtSource/StreetPropsV4/renders/preview",
                 "ArtSource/RainCrossing/Signs/manifest.json","ArtSource/RainCrossing/Signs/T_Rain_Signs.png",
                 "ArtSource/RainCrossing/Displays","Tests/RainTraversal/rain_traversal.py",
                 "Tests/RainTraversal/routes.json"):
        item=project/name
        assert item.exists(),name
        for src in item.rglob("*") if item.is_dir() else (item,):
            if not src.is_file() or src.suffix not in (".py",".js",".css",".json",".uasset",".html",".ps1",".png",".h",".cpp"):continue
            dst=qa/src.relative_to(project)
            assert dst.resolve().is_relative_to(qa) and src.resolve().is_relative_to(project)
            assert not dst.exists() or not dst.samefile(src)
            dst.parent.mkdir(exist_ok=True,parents=True)
            shutil.copy2(src,dst)
    baseline=snapshot(folder)
    assert Path("scene.json") in baseline
    old=template.read_bytes()
    backup=out/"SafetyCopy"
    shutil.copytree(folder,backup)
    assert snapshot(backup)==baseline
    origin=out/"Original.json"
    if marker.exists():marker.rename(out/"Before.done")
    folder.rename(before)
    try:
        folder.mkdir()
        shutil.copy2(origin,folder/"scene.json")
        probe=Path(__file__).with_name("verify_envelope_pie.py" if envelope else "verify_indoor_pie.py" if indoor else "verify_boards_pie.py" if boards else
                                      "street_lod_pie.py" if lod_study else
                                      "profile_street_pie.py" if profile else "verify_street_v4_pie.py")
        shutil.copy2(probe,out/probe.name)
        template.write_bytes(old+b"\n"+probe.read_bytes())
        if candidate_lod:
            assert not (boards or lod_study)
            from street_lod_study import stage_meshes
            stage_meshes(project,qa,out,True)
        if lod_study:
            assert not (profile or boards or walk)
            from street_lod_study import stage_meshes
            stage_meshes(project,qa,out,full)
            script=(DRIVER[:DRIVER.index("  await stage('Original');")] +
                    DRIVER[DRIVER.index("  if(dry)await page.evaluate"):DRIVER.index("  await transfer(false)")] +
                    DRIVER[DRIVER.index("  assert.deepEqual(errors,[]);"):])
            driver(qa,out,folder,False,full,script=script)
        elif profile:
            assert not boards and not walk and not full
            source=Path(__file__).with_name("profile_street.cjs").read_text(encoding='utf8')
            script=DRIVER[:DRIVER.index("  await stage('Original');")] + source + DRIVER[DRIVER.index(" }finally{"):]
            driver(qa,out,folder,False,False,script=script)
        elif boards or indoor:
            source=Path(__file__).with_name("verify_indoor.cjs" if indoor else "verify_boards.cjs").read_text(encoding='utf8')
            script=DRIVER[:DRIVER.index("  async function transfer")] + source + DRIVER[DRIVER.index(" }finally{"):]
            driver(qa,out,folder,False,False,script=script)
        else:
            driver(qa,out,folder,False,full,walk)
    finally:
        marker.write_text("QA",encoding="ascii")
        for _ in range(75):
            time.sleep(1)
            if not busy():break
        else:
            raise RuntimeError(f"QA 尚未退出，保留环境待复核。原存档位于 {before}")
        template.write_bytes(old)
        marker.unlink(missing_ok=True)
        if (out/"Before.done").exists():(out/"Before.done").rename(marker)
        if folder.exists():folder.rename(out/"TestMap")
        before.rename(folder)
        assert snapshot(folder)==baseline, "恢复校验失败"
        if lod_study or candidate_lod:
            from street_lod_study import restore_meshes
            restore_meshes(qa,out)
        (out/"Recovery.json").write_text(json.dumps(dict(files=len(baseline),sha256Equal=True)),encoding="utf8")
        if profile:
            log=(qa/'Saved/Logs/ExportUE.log').read_text(encoding='utf8',errors='ignore')
            selection=[s for s in log.splitlines() if any(key in s for key in
                       ('Textures/T_SP4_','LL59_TEX_','LogD3D11RHI:     Description :','Texture pool size now'))]
            (out/'Streaming.log').write_text('\n'.join(selection),encoding='utf8')
        if not boards and not profile and not lod_study and not indoor:compare(out)
        print("QA 基准已恢复，SHA-256 一致",len(baseline),"个文件")
