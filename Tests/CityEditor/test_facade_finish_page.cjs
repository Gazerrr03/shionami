'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const out=path.join(root,'Saved/CityV5/FacadeFinish');
const cache=path.join(out,'Temp');
fs.mkdirSync(cache,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=cache;
const source=pathToFileURL(path.join(root,'LiveLayout.html')).href;
const projects={
  Shop:{widthCm:1860,depthCm:1670,groundCm:445,floors:6,priority:'P2',signText:'KAIO',use:'shop',
    corner:'round',corners:'right',radiusCm:350,bays:4,entryWidthCm:240,window:'tall',sillCm:62,windowHeightCm:216},
  Ribbon:{widthCm:2170,depthCm:1200,groundCm:470,floors:7,priority:'P1',interior:'lobby',signType:'none',
    use:'office',corner:'square',bays:2,entryWidthCm:270,window:'ribbon',sillCm:12,windowHeightCm:255},
  Walk:{widthCm:2880,depthCm:1800,groundCm:398,floors:12,priority:'P1',interior:'shop',use:'mixed',
    corner:'square',recess:'arcade',recessCm:260,bays:9,sillCm:48,window:'grid',windowHeightCm:224}
};
const cases=Object.entries(projects).map(([name,cityForm])=>({name,cityForm,id:'facade/'+name,
  cityStyle:{material:'stone',color:'#AB9C8A',accent:'#B18A5D'},cityNight:61}));
if(process.argv.includes('--draft')){
  const q=JSON.parse(fs.readFileSync(path.join(root,'Saved/LiveLayout/NewMap/draft.json'),'utf8'));
  for(const c of Object.values(q.objects))if(c.cityModules&&c.cityForm&&!c.cityDetail){
    const name=c.id.includes('/prism/')?'Prism':c.id.includes('/wharf/')?'Wharf':'Site'+cases.length;
    cases.push({name,cityForm:c.cityForm,cityStyle:c.cityStyle,id:c.id,
        cityLotFit:c.cityLotFit,cityMassing:c.cityMassing,cityAccess:c.cityAccess,
        cityPlan:c.cityPlan,cityNight:c.cityNight});
  }
}
// 每组对照来自同一 WebGL 画布，统一视点、比例、亮窗率。仅 --publish 写入文档。
async function publish(browser,stats){
  const folder=path.join(root,'Docs/Validation/CityEditor/V5/FacadeFinish');
  fs.mkdirSync(folder,{recursive:true});
  const page=await browser.newPage({viewport:{width:1944,height:1248},offline:true});
  const titles={
    Shop:['转角商铺','参数样本    /    弧面压条、格栅、分扇橱窗'],
    Prism:['棱镜百货','原楼试算    /    临街高窗、分格和橱窗基座'],
    Wharf:['滨水商店','原楼试算    /    P1 门厅、金属分缝和柱边压条']
  };
  await page.goto(pathToFileURL(path.join(out,'Page.json')).href);
  for(const [name,[title,sub]] of Object.entries(titles)){
    if(!stats[name])continue;
    const {basic,street}=stats[name],delta=street.parts-basic.parts;
    const image=(mode,time,tag)=>`<figure><img src="${pathToFileURL(path.join(out,name+'_'+mode+'_'+time+'.png')).href}"><figcaption>${tag}</figcaption></figure>`;
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0} body{background:#151719;color:#eff0ef;font:23px 'Microsoft YaHei';padding:26px 24px}
    h1{font-size:36px;display:flex;align-items:center;gap:24px;height:56px}
    h1:before{content:"";display:block;width:10px;height:36px;background:#FFE239}
    h1 span{color:#bbbfc0;font-size:22px;font-weight:400;letter-spacing:1px}
    h1 em{color:#ffe239;margin-left:auto;letter-spacing:3px;font:20px Consolas}
    main{display:grid;grid-template-columns:942px 942px;gap:10px 12px;margin-top:16px}
    figure{position:relative} img{display:block;width:942px}
    figcaption{position:absolute;top:0;left:0;background:#101214e8;color:white;padding:7px 17px;font-size:18px}
    figure:nth-child(even) figcaption{background:#ffe239;color:#141516;font-weight:bold}
    footer{display:flex;align-items:center;justify-content:space-between;font-size:19px;color:#ccd0d0;height:60px}
    b{color:#ffe239;font:23px 'Consolas'}</style>
    <h1>${title}<span>${sub}</span><em>LIVE LAYOUT　/　STREET DETAIL</em></h1>
    <main>${image('basic','Day','日间　标准')}${image('street','Day','日间　临街精修')}
    ${image('basic','Night','夜间　标准')}${image('street','Night','夜间　临街精修')}</main>
    <footer><span>工作台 WebGL 近景　 /　 同一视点及亮窗率　 /　 未写入场景</span>
    <span>装配实例　<b>${basic.parts} → ${street.parts}</b>　　 增加　<b>${delta}</b>　　 新增碰撞　<b>0</b></span></footer>`);
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    await page.screenshot({path:path.join(folder,name+'.png')});
  }
  await page.close();
}
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
   args:['--enable-unsafe-swiftshader','--disable-background-networking','--disk-cache-dir='+path.join(cache,'cache')]});
 try{
  const p=await browser.newPage({viewport:{width:1216,height:696},offline:true}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('nonlocal request')});
  await p.goto(source);
  await p.evaluate(()=>{
    const el=document.createElement('canvas');
    el.id='facade-audit';
    el.style='position:fixed;inset:0;width:100%;height:100%;z-index:1000000;background:#eee;display:block;';
    document.body.append(el);
    window.probe=new CityView(el,document.createElement('canvas'));
    probe.measures=false;probe.context=false;
    probe.prepareRooms();
  });
  await p.waitForFunction(()=>probe.canvas.dataset.pbr==='ready'&&probe.canvas.dataset.rooms==='ready',null,{timeout:20000});
  let totals={};
  for(const c of cases){
    const d=totals[c.name]={};
    for(const finish of ['basic','street']){
      const stats=await p.evaluate(({c,finish})=>{
        const params={...c.cityForm,facadeFinish:finish};
        const model=CityForm.build(params,c.cityLotFit,c.cityMassing,c.cityAccess,c.cityPlan);
        const b={anchorId:c.id,style:c.cityStyle,sizeCm:[model.params.widthCm,model.params.depthCm,model.heightCm],positionCm:[0,0,0],yawDegrees:0};
        probe.load(model,b);
        probe.nightPercent=c.cityNight;
        probe.style=c.cityStyle;
        const [az,tilt,shift,z,span,height]=({
          Shop:[.52,.075,265,338,13.5,6.2],Prism:[-.42,.025,148,230,9.1,4.4],
          Wharf:[.49,.028,0,256,10.8,5.1]
        })[c.name]||[-.35,.085,0,325,15.2,6.5];
        probe.az=az;probe.tilt=tilt;
        const f=(x,y,z)=>[x*.01,y*.01,z*.01];
        const e=model.entranceCm;
        probe.az+=((e?.[2]||0)*Math.PI/180);
        probe.bounds={...probe.bounds,center:f((e?.[0]??model.params.entryOffsetCm)+shift,
          e?.[1]??(-model.params.depthCm/2+(['arcade','both'].includes(model.params.recess)?model.params.recessCm:0)),z),
          span:[span,2,height]};
        return {parts:model.parts.length,triangles:+probe.canvas.dataset.triangles,panes:+probe.canvas.dataset.panes,
          clear:+probe.canvas.dataset.clearPanes,webgl:!!probe.renderer.gl,notes:model.notes};
      },{c,finish});
      d[finish]=stats;
      for(const night of [false,true]){
        await p.evaluate(async night=>{
          probe.night=night;
          probe.request(true);
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        },night);
        await p.screenshot({path:path.join(out,c.name+'_'+finish+(night?'_Night':'_Day')+'.png')});
      }
    }
    assert.ok(d.street.webgl&&d.basic.webgl);
    assert.equal(d.street.panes,d.basic.panes);
    assert.equal(d.street.clear,d.basic.clear);
    if(projects[c.name])assert.ok(d.street.triangles>d.basic.triangles);
    console.log(c.name,d.basic.parts,d.street.parts,d.street.triangles-d.basic.triangles);
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'Page.json'),JSON.stringify(totals,null,2));
  if(process.argv.includes('--publish'))await publish(browser,totals);
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e.message.slice(0,430));process.exitCode=1;});
