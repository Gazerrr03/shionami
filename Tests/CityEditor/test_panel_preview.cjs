'use strict';
// 只用离线静态资源和内存模型，浏览器请求全部拦截，不连工作台和 UE。
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const out=path.join(root,'Saved/CityV5/PanelPreview');
const temp=path.join(out,'Temp');
fs.mkdirSync(temp,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=temp;
const scripts=['footprint','access','plan','facade_finish','form','recipe','pbr','view'];
const web='Scripts/LevelControl/Web/city_';
const art='ArtSource/CityEditor/InteriorPanel/';
const maps=['Textures/T_IP_Oak_BC.jpg','Textures/T_IP_Walnut_BC.jpg','Textures/T_IP_Plaster_BC.jpg','Trim/T_IP_Trim_BC.png'];
const allowed=new Set([...scripts,'pbr_data'].map(x=>web+x+'.js').concat(maps.map(x=>art+x)));
const html='<!doctype html><meta charset="utf-8"><style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style>'+
  '<canvas id="preview"></canvas>'+scripts.map(s=>'<script src="/'+web+s+'.js"></script>').join('');
const sample=process.argv.includes('--wharf')?JSON.parse(fs.readFileSync(path.join(root,'Saved/CityV4/IndoorV51620/Result.json'),'utf8')):null;
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
   args:['--enable-unsafe-swiftshader','--disable-background-networking','--disk-cache-dir='+path.join(temp,'cache')]});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:692},serviceWorkers:'block'});
  const requests=[],errors=[];
  let missing=false;
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{
    if(missing&&m.text().startsWith('内墙预览暂用面色'))return;
    if(m.type()==='error')errors.push(m.text().slice(0,280));
    if(m.type()==='warning')console.log(m.text().slice(0,280));
  });
  await page.route('**/*',route=>{
    const item=new URL(route.request().url()).pathname.slice(1);
    if(item==='')return route.fulfill({contentType:'text/html',body:html});
    if(!allowed.has(item))return route.abort();
    if(missing&&item===art+maps[2])return route.fulfill({status:200,contentType:'image/jpeg',body:'missing'});
    if(item.startsWith(art))requests.push(item.slice(art.length));
    return route.fulfill({path:path.join(root,item)});
  });
  await page.goto('http://localhost/');
  await page.evaluate(c=>{
    window.view=new CityView(document.querySelector('canvas'),document.createElement('canvas'));
    if(!view.renderer.gl)throw Error('No WebGL 2');
    view.measures=false;view.context=false;
    const p=c?.cityForm||{widthCm:2200,depthCm:1750,groundCm:367,floors:4,priority:'P1',interior:'lobby',corner:'square',signText:'QA'};
    const plain=CityForm.build(p,c?.cityLotFit,c?.cityMassing,c?.cityAccess);
    const b={anchorId:c?.id||'fixture',positionCm:[0,0,0],yawDegrees:0,
      sizeCm:[p.widthCm,p.depthCm,plain.heightCm],style:c?.cityStyle||CityRecipe.style('stone')};
    const sample={id:'w1',a:[-450,250],b:[450,250],thicknessCm:12,finish:'oak',tint:'#B17A4C',
       doors:[{id:'d1',offsetCm:570,widthCm:115,heightCm:210,hinge:'right',swing:-1}]};
    const plan=c?.cityPlan||{version:1,levels:[{floor:1,rooms:[],walls:[sample]}]};
    const whole=CityForm.build(p,c?.cityLotFit,c?.cityMassing,c?.cityAccess,plan);
    const rows=whole.parts.filter(r=>r[0].includes('/plan/')||r[0].includes('/slab/'));
    const ground=rows.filter(r=>r[10]===1);
    window.drawWall=(kind,flip=false)=>{
      const pieces=ground.map(r=>r[1].startsWith('ip_')&&r[1]!=='ip_trim'&&kind?
        [r[0],'ip_'+kind+'_'+CityPlan.finishes[kind].color.slice(1),...r.slice(2)]:r);
      view.load({...whole,parts:pieces},b);
      view.az=flip?Math.PI:0;view.tilt=.025;
      view.bounds={...view.bounds,center:[0,2.5,1.75],span:[7.8,.3,4.2]};
      view.request(true);
    };
    window.drawAll=()=>view.load(whole,b);
    window.drawPlain=()=>view.load(plain,b);
    window.testSeam=(angle,reverse)=>{
      const u=Math.cos(angle*Math.PI/180),v=Math.sin(angle*Math.PI/180);
      const wall=(id,x,yaw)=>['main/f1/plan/'+id+'/wall0','ip_oak_B17A4C','box',
        x*u,x*v,185,415,12,364,yaw,1,true];
      const pieces=[wall('wa',-207.5,angle),wall('wb',207.5,reverse?angle-180:angle)];
      view.load({...whole,parts:pieces},b);
      const a=view.data.raw;
      let delta=0;
      for(let i=0;i<view.data.opaque;i+=11){
        if(Math.abs(u*a[i+3]+v*a[i+4])>.01||Math.abs(a[i+5])>.01)continue;
        const phase=a[i+6]-(a[i]*u+a[i+1]*v)*100/364;
        delta=Math.max(delta,Math.abs(phase-Math.round(phase)));
      }
      return delta;
    };
    window.frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))));
    view.style=b.style;
    window.drawPlain();
  },sample);
  await page.waitForFunction(()=>view.canvas.dataset.pbr==='ready',null,{timeout:10000});
  assert.deepEqual(requests,[]);
  const ready=async()=>{
    await page.waitForFunction(()=>view.canvas.dataset.panelState==='ready',null,{timeout:10000});
    await page.evaluate(()=>frame());
    assert.equal(await page.evaluate(()=>view.renderer.gl.getError()),0);
  };
  await page.evaluate(()=>drawWall());
  await ready();
  assert.deepEqual(requests.slice().sort(),[maps[0],maps[3]].sort());
  const uv=await page.evaluate(()=>{
    const a=view.data.raw,probes=new Set();
    let error=0;
    const bands=new Set();
    for(let i=0;i<view.data.opaque;i+=11){
      if(a[i+9]===67){
        const v=a[i+7]*1024;
        if(v%256<15.999||v%256>240.001)throw Error('Trim crossed gutter');
        bands.add(Math.floor(v/256));
      }
      if(a[i+9]!==64||Math.abs(a[i+4])<.99)continue;
      const u=a[i+6]-a[i]*100/364, v=a[i+7]-(367-a[i+2]*100)/364;
      error=Math.max(error,Math.abs(u-Math.round(u)),Math.abs(v));
      probes.add(Math.sign(a[i+4]));
    }
    return {error,sides:probes.size,bands:bands.size};
  });
  assert.equal(uv.sides,2);assert.equal(uv.bands,4);assert.ok(uv.error<.0001,JSON.stringify(uv));
  const oak=await page.screenshot({path:path.join(out,'Oak.png')});
  await page.evaluate(()=>{view.az=-.62;view.tilt=.2;view.zoom=5.6;
    view.bounds.center=[-4.15,2.5,.23];view.request(true);return frame();});
  await page.screenshot({path:path.join(out,'Trim.png')});
  await page.evaluate(()=>{view.zoom=1;});
  const errorsUV=await page.evaluate(()=>[0,39,90].flatMap(a=>[testSeam(a,true),testSeam(a,false)]));
  assert.ok(errorsUV.every(n=>n<.0001));
  await page.evaluate(()=>drawWall('walnut'));
  await ready();
  const walnut=await page.screenshot({path:path.join(out,'Walnut.png')});
  assert.ok(!oak.equals(walnut));
  missing=true;
  await page.evaluate(()=>drawWall('plaster',true));
  await page.waitForFunction(()=>view.canvas.dataset.panelState==='fallback',null,{timeout:5000});
  missing=false;
  await page.evaluate(()=>drawWall('plaster',true));
  await ready();
  for(const kind of ['stone','concrete','brick','metal']){
    await page.evaluate(k=>drawWall(k),kind);
    await ready();
  }
  if(sample){
    await page.evaluate(()=>drawAll());await ready();
    await page.evaluate(()=>{view.cut=1;view.az=.35;view.tilt=.79;view.zoom=2.4;
      view.bounds.center=[0,.4,1.85];view.request(true);return frame();});
    await page.screenshot({path:path.join(out,'Wharf.png')});
  }
  assert.deepEqual(requests.slice().sort(),maps.slice().sort());
  await page.evaluate(()=>{drawPlain();return frame();});
  assert.ok(await page.evaluate(()=>!view.canvas.dataset.panelState));
  assert.deepEqual(errors,[]);
  console.log('PANEL_PREVIEW_OK',uv,'seamUV',Math.max(...errorsUV),requests);
 }finally{await browser.close();}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
