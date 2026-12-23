// 仅在已准备非空草案和白盒服务的 LL59_ExportQA_* 副本内执行。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const project = fs.realpathSync(path.resolve(__dirname,"../.."));
assert.equal(project,process.env.LL59_EXPORT_TEST);
assert.ok(/^E:\\[^\n]*\\LL59_ExportQA_[a-z0-9_]+$/i.test(project));
const root = path.join(project,"Saved/LiveLayout/NewMap");
const target = path.join(project,"Saved/Temp");
const read = name => JSON.parse(fs.readFileSync(path.join(root,name+".json"),"utf8").replace(/^\uFEFF/,""));
const link = read("whitebox-session");
const host = "http://127.0.0.1:"+Number(link.port)+"/";
const status = async () => (await fetch(host+"export-status", {
  method:"POST",headers:{"Content-Type":"application/json","X-Layout-Token":link.token},body:"{}"
})).json();
const run = async () => {
  const browser = await chromium.launch({
    headless:true,executablePath:process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args:["--enable-unsafe-swiftshader","--disable-background-networking"]
  });
  try {
    const page = await browser.newPage({viewport:{width:1550,height:900}});
    await page.goto(host+"#"+link.token);
    await page.waitForFunction(()=>draft.draftId && objects.size);
    const before = await status();
    await page.click("#ueToggle");
    const [file] = await Promise.all([page.waitForEvent("download"),page.click("#export",{modifiers:["Shift"]})]);
    assert.ok(file.suggestedFilename().endsWith(".json"));
    assert.equal((await status()).id,before.id);
    await page.click("#ueToggle");
    await page.click("#export");
    await page.waitForFunction(()=>document.querySelector("#export").dataset.phase);
    await page.screenshot({path:path.join(target,"ExportStart.png")});
    await page.waitForFunction(()=>["done","error"].includes(document.querySelector("#export").dataset.phase),
      null,{timeout:370000});
    const job = await status();
    console.log(job.phase,job.parts,job.elapsedSeconds,job.sceneChanged);
    await page.screenshot({path:path.join(target,"ExportEnd.png")});
    assert.equal(job.phase,"done");
    assert.notEqual(job.id,before.id);
    assert.equal(job.requestId,read("receipt").requestId);
    assert.equal(read("receipt").preview,false);
    assert.equal(read("Exports/NewMap-components").components.length,read("scene").components.length);
    assert.equal(job.previewId,read("preview-ticket").requestId);
  } finally {
    await browser.close();
  }
};
run().catch(err=>{
  console.error(err.message.replace(/http\S+/g,"<local>").slice(0,250));
  process.exitCode=1;
});
