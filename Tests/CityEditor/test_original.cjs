/** node Tests/CityEditor/test_original.cjs [--chrome]
 * 以样例和 UE 5.9 审计截面为基准，不访问用户草稿或运行中的编辑器。
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..');
const file=path.join(root,'Scripts/LevelControl/Web/city_original.js');
const sample=require('../../Examples/RainCrossing.json').components;
const buildings=require('../../Scripts/LevelControl/Web/city_catalog.js').scan(sample);
const preview=require(file);
const ids=buildings.flatMap(b=>b.ids);
const authored=sample.filter(c=>ids.includes(c.id));
const all=new Map(authored.map(c=>[c.id,c]));

function audited() {
  const source=path.join(root,'Docs/Validation/RainCrossing/UV/Final/sections.csv');
  const rows=fs.readFileSync(source,'utf8').trim().split(/\r?\n/);
  const header=rows.shift().split(',');
  assert.equal(header[18],'triangles');
  assert.equal(header[19],'area_m2');
  const sections=new Map();
  for (const row of rows) {
    // 此报告的前 20 列是 ID、材料、采样名及数值，当前不含转义逗号。
    const cells=row.split(',',20);
    const [id,mesh,lod,,,,,material]=cells;
    if (!all.has(id) || lod!=='0' || material==='M_Rain_Lumina') continue;
    const stats=sections.get(id)||{triangles:0,paint:0,trim:0,area:0};
    const count=Number(cells[18]);
    assert.ok(Number.isInteger(count)&&count>0);
    stats.triangles+=count;
    stats.area+=Number(cells[19]);
    const disabled=/^SM_Rain_architecture_(arcliner|foyer|clock|video)_/.test(mesh);
    const paintable=/^(MI_Rain_(Wall|Exterior|Tile_ar_.+)|MI_City_Surface)$/.test(material)
                    && !/^MI_Rain_Tile_ar_(smoke|mist|fog|onyx)$/.test(material);
    if (!disabled && paintable) stats.paint+=count;
    if (!disabled && paintable && cells[9]==='B') stats.trim+=count;
    sections.set(id,stats);
  }
  assert.equal(sections.size,220);
  return sections;
}

function geometry(c,model,stats) {
  const {positions:p,colors,roles,trim}=model;
  assert.equal(roles.length,stats.triangles,c.id);
  assert.ok(p instanceof Float32Array);
  assert.ok(roles instanceof Uint8Array && colors instanceof Uint8Array);
  assert.equal(p.length,9*roles.length);
  assert.equal(colors.length,3*roles.length);
  for (let i=0;i<colors.length;i+=3) {
    assert.ok(colors[i]+colors[i+1]+colors[i+2]>0,'缺少面颜色 '+c.id);
  }
  assert.equal(roles.filter(role=>role===1).length,stats.paint,'可换色面数量 '+c.id);
  assert.ok(trim instanceof Uint8Array && trim.length===roles.length);
  assert.ok(trim.every((flag,i)=>!flag || (flag===1 && roles[i]===1)));
  assert.equal(trim.filter(Boolean).length,stats.trim,'保留的条带面数量 '+c.id);
  assert.ok(roles.every(v=>v<=3));
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for (let i=0;i<p.length;i++) {
    lo[i%3]=Math.min(lo[i%3],p[i]);
    hi[i%3]=Math.max(hi[i%3],p[i]);
  }
  c.sourceSizeCm.forEach((size,i)=>{
    assert.ok(Math.abs(lo[i]+size/2)<.001 && Math.abs(hi[i]-size/2)<.001,'原生包围盒 '+c.id);
  });
  const [x,y,z]=c.sizeCm.map((dim,i)=>dim/c.sourceSizeCm[i]);
  const box=c.assetPath.endsWith('.SM_Rain_SharedWall');
  let area=0;
  for (let i=0;i<p.length;i+=9) {
    const ax=(p[i+3]-p[i])*x,ay=(p[i+4]-p[i+1])*y,az=(p[i+5]-p[i+2])*z;
    const bx=(p[i+6]-p[i])*x,by=(p[i+7]-p[i+1])*y,bz=(p[i+8]-p[i+2])*z;
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
    const a=Math.hypot(nx,ny,nz);
    assert.ok(a>1e-7,'三角面退化 '+c.id);
    if (box) assert.ok(nx*p[i]*x+ny*p[i+1]*y+nz*p[i+2]*z>0,'墙芯面序反向 '+c.id);
    area+=a/20000;
  }
  assert.ok(Math.abs(area/stats.area-1)<1e-6,'放置面积 '+c.id);
}

async function main(){
  assert.equal(buildings.length,46);
  assert.equal(authored.length,220);
  assert.ok(fs.statSync(file).size<7_000_000);
  assert.ok(!preview.has('__proto__'));
  assert.ok(!preview.has('constructor'));
  assert.equal((await preview.load([null,{}, {...authored[0],kind:'city_building'},
    {id:'x',assetPath:'unknown'}])).size,0);
  const hub=new Set(buildings.find(b=>b.id==='rain/hub').ids);
  const start=performance.now();
  const [focus,models]=await Promise.all([preview.load(authored.filter(c=>hub.has(c.id))),preview.load(sample)]);
  const cost=performance.now()-start;
  assert.equal(focus.size,33);
  assert.deepEqual([...models.keys()],authored.map(c=>c.id));
  for (const [id,mesh] of focus) assert.equal(models.get(id),mesh);
  const byPath=new Map(),truth=audited();
  let triangles=0;
  for (const c of authored) {
    const record=models.get(c.id);
    assert.ok(preview.has(c.assetPath));
    if (byPath.has(c.assetPath)) assert.equal(record,byPath.get(c.assetPath));
    else byPath.set(c.assetPath,record);
    geometry(c,record,truth.get(c.id));
    triangles+=record.roles.length;
  }
  assert.equal(byPath.size,153);
  assert.equal(triangles,291248);
  assert.equal([...byPath.values()].reduce((n,m)=>n+m.roles.length,0),282378);
  for (const b of buildings) assert.ok(b.ids.some(id=>models.get(id).roles.includes(1)),b.id+' 没有可着色墙面');
  for (let role=0;role<4;role++) assert.ok([...byPath.values()].some(m=>m.roles.includes(role)));
  const copy=await preview.load([{id:'copy',meshPath:authored[0].assetPath,mirrorX:true}]);
  assert.equal(copy.get('copy'),models.get(authored[0].id));
  console.log('PASS 46 栋 220 件 / 153 网格 / 291248 面，包围盒、面积、角色、共享与法向通过。解码',cost.toFixed(1),'ms');
}

async function browser() {
  const work=path.join(root,'Saved/CityEditor/Blocks');
  fs.mkdirSync(work,{recursive:true});
  // Playwright 自动回收临时配置，宿主和子进程的缓存都放在同一个项目目录。
  process.env.TEMP=process.env.TMP=process.env.TMPDIR=work;
  const {chromium}=require('playwright');
  const local=await chromium.launchPersistentContext('',{
    executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,offline:true,args:['--disable-background-networking','--disable-crash-reporter']
  });
  try {
    const page=local.pages()[0]||await local.newPage();
    await page.goto(pathToFileURL(path.join(root,'README.md')).href);
    await page.addScriptTag({url:pathToFileURL(file).href});
    const result=await page.evaluate(async components=>{
      const start=performance.now();
      const models=await window.CityOriginal.load(components);
      const unique=new Set(models.values());
      return [location.protocol,models.size,unique.size,
        [...unique].reduce((sum,m)=>sum+m.roles.length,0),performance.now()-start];
    },authored.map(({id,assetPath})=>({id,assetPath})));
    assert.deepEqual(result.slice(0,4),['file:',220,153,282378]);
    console.log('PASS Chrome 离线 file:// 全楼解码',result[4].toFixed(1),'ms');
  } finally {await local.close();}
}

main().then(()=>process.argv.includes('--chrome')?browser():null).catch(err=>{
  console.error(err);
  process.exitCode=1;
});
