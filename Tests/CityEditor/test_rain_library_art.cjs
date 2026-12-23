/** node Tests/CityEditor/test_rain_library_art.cjs [输出目录]，只提供白名单预览资源，无工程写入接口。 */
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'), web='/Scripts/LevelControl/Web/';
const out=path.resolve(process.argv[2]||path.join(root,'Saved/CityV4/Detail/BoardPreview'));
const R=require('../../Scripts/LevelControl/Web/rain_library.js');
const F=require('../../Scripts/LevelControl/Web/city_recipe.js');
const G=require('../../Scripts/LevelControl/Web/rain_library_mesh.js');
const db=require('../../library/kits/rain_city/index.json');
const regions=require('../../ArtSource/RainCrossing/Signs/manifest.json').regions;
const arts=['Signs','WatchA','WatchB','Horizon'];
const sources=arts.map((name,i)=>'/ArtSource/RainCrossing/'+(i?'Displays':'Signs')+'/T_Rain_'+name+'.png');
const scripts=['city_original','rain_library_mesh','city_pbr','city_view'].map(n=>web+n+'.js');
const report={instances:db.signs.length,triangles:[0,0,0,0]};
async function checkUV(){
  const meshes=await G.load(db.signs.map(s=>s.component));
  for(const s of db.signs){
    const m=meshes.get(s.component.id),at=Math.max(0,arts.map(k=>k.toLowerCase()).indexOf(s.art.toLowerCase()));
    assert.equal(m.uv0.length,m.positions.length*2/3);
    assert.equal(m.adAtlas.length,m.uv0.length/6);
    const u=[],v=[];
    for(let i=0;i<m.adAtlas.length;i++)if(m.adAtlas[i]){
      report.triangles[at]++;
      assert.equal(m.adAtlas[i],at+1);
      for(let j=i*6;j<(i+1)*6;j+=2){u.push(m.uv0[j]);v.push(m.uv0[j+1]);}
    }
    const bounds=[Math.min(...u),Math.min(...v),Math.max(...u),Math.max(...v)];
    const target=at?[0,0,1,1]:regions[s.art].uv;
    assert(bounds.every((x,i)=>Math.abs(x-target[i])<.00001),s.art+' '+bounds);
    assert(Math.abs(m.adUSum-bounds[0]-bounds[2])<.00001);
  }
}
function hub(){
  const initial=R.place('scene/rain'),id='rain/architecture/hub/core/skin',p=R.split(initial,id,{});
  const scene=new Map(initial.map(c=>[c.id,c]));
  p.remove.forEach(k=>scene.delete(k)); p.put.forEach(c=>scene.set(c.id,c));
  const b=F.scan([...scene.values()]).find(b=>b.anchorId===id);
  const members=[...scene.values()].filter(c=>b.ids.includes(c.id)||b.ids.includes(c.rainSign?.hostId));
  assert.equal(members.filter(c=>c.rainSign).length,17);
  return {b,members};
}
const sample=[['sign10',-270,1180,920],['watchA',-1080,105,675],['watchB',855,105,1224],['horizon',-270,295,920]].map(([art,x,z,width])=>{
  const c=db.signs.find(s=>s.art===art).component;
  return {...c,rainBoard:true,yawDegrees:0,positionCm:[x,-165,z],sizeCm:c.sizeCm.map(q=>q*width/c.sizeCm[0])};
});
const seen=[];
const html='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>canvas{position:absolute;inset:0;width:100%;height:100%}</style><canvas id="v"></canvas><canvas id="labels"></canvas>'+
  scripts.map(src=>'<script src="'+src+'"></script>').join('');
const server=http.createServer((req,res)=>{
  if(req.url==='/'){res.setHeader('content-type','text/html');return res.end(html);}
  if(![...scripts,...sources,web+'city_pbr_data.js'].includes(req.url)){res.statusCode=404;return res.end();}
  if(sources.includes(req.url))seen.push(req.url);
  res.setHeader('content-type',req.url.endsWith('.js')?'text/javascript':'image/png');
  const file=path.join(root,req.url);
  const serve=()=>fs.createReadStream(file).pipe(res);
  if(req.url.endsWith('city_pbr_data.js'))setTimeout(serve,350); else serve();
});
async function main(){
  fs.mkdirSync(out,{recursive:true});
  await checkUV();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  try{
    for(const cpu of [false,true]){
      const page=await browser.newPage({viewport:{width:1440,height:900}});
      const errors=[];
      page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
      page.on('console',e=>{if(['warning','error'].includes(e.type()))console.log(e.text());});
      if(cpu)await page.addInitScript(()=>{
        const old=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(t,...a){return t==='webgl2'?null:old.call(this,t,...a);};
      });
      await page.goto('http://127.0.0.1:'+server.address().port+'/');
      await page.evaluate(async sample=>{
        const view=window.view=new CityView(document.querySelector('#v'),document.querySelector('#labels'));
        view.measures=false;view.reset('front');
        view.style={color:'#435265',accent:'#6690AF',material:'metal'};
        view.overlay=(w,h,d,p,v,xy,lo,hi)=>{window.xy=xy;window.overlaid=w===1440&&h===900&&hi>lo;};
        const b=window.building={positionCm:[0,0,0],sizeCm:[2980,200,1750],anchorId:'test',yawDegrees:0};
        const model=window.model={parts:[['back','wall','box',0,0,875,2980,200,1750,0,1,true]],params:{}};
        const meshes=window.meshes=await RainLibraryGeometry.load(sample);
        window.sample=sample;
        view.load(model,b,[],meshes);
      },sample);
      assert.equal(seen.length,cpu?4:0);
      const state=()=>page.evaluate(()=>({...view.canvas.dataset}));
      const shot=async name=>{
        await page.evaluate(()=>{view.draw();if(!window.overlaid)throw Error('overlay 未运行');});
        await page.screenshot({path:path.join(out,name+'.png')});
      };
      if(cpu){
        await page.evaluate(()=>view.load(model,building,sample,meshes));
        report.cpu=await state();
        assert.equal(report.cpu.adState,'fallback');
        assert.equal(report.cpu.ads,'0');
        await shot('BoardCPU');
      }else{
        assert.equal((await state()).cpu,undefined);
        await page.route('**/T_Rain_Signs.png',route=>route.abort(),{times:1});
        await page.evaluate(()=>view.load(model,building,[sample[0]],meshes));
        await page.waitForFunction(()=>view.canvas.dataset.adState==='fallback');
        report.missing=await state();
        assert.equal(report.missing.ads,'0');
        assert.equal(seen.length,0);
        await page.evaluate(()=>{
          view.load(model,building,sample,meshes);
          view.load({...model,assembly:{center:[0,0],placements:[]}},building,[sample[0]],meshes);
        });
        await page.waitForFunction(()=>view.canvas.dataset.adState==='ready'&&view.canvas.dataset.pbr==='ready',null,{timeout:12000});
        report.reload=await state();
        assert.equal(report.reload.ads,'1');assert.equal(report.reload.adMaps,'Signs');
        await page.evaluate(()=>view.load(model,building,sample,meshes));
        await page.waitForFunction(()=>view.canvas.dataset.adState==='ready');
        report.detail=await state();
        assert.equal(report.detail.ads,'4');assert.equal(report.detail.adMaps,arts.join(','));
        await shot('BoardArtwork');
        report.occlusion=await page.evaluate(()=>{
          const gl=view.renderer.gl;
          function capture(){
            view.draw();
            const [x,y]=xy(-2.7,-1.65,5.8),out=new Uint8Array(64*64*4);
            gl.readPixels(Math.round(x)-32,900-Math.round(y)-32,64,64,gl.RGBA,gl.UNSIGNED_BYTE,out);
            if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL 出错');
            return out;
          }
          const before=capture();
          const cover={...model,parts:[...model.parts,['cover','wall','box',-270,-400,580,300,100,300,0,1,true]]};
          view.load(cover,building,sample,meshes);
          const after=capture();
          view.load(cover,building,sample.slice(0,3),meshes);
          const empty=capture();
          const diff=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(b[i]-v),0)/a.length;
          return {coverChange:diff(before,after),coveredResidual:diff(empty,after)};
        });
        assert(report.occlusion.coverChange>5&&report.occlusion.coveredResidual<.1,JSON.stringify(report.occlusion));
        const data=hub();
        await page.evaluate(async({b,members})=>{
          const m=new Map([...await CityOriginal.load(members),...await RainLibraryGeometry.load(members)]);
          view.reset('orbit');view.az=-.75;view.tilt=.15;view.zoom=1.30;
          view.load(null,b,members,m);
        },data);
        await shot('BoardFacade');
        report.original=await state();
        assert.equal(+report.original.ads,data.members.filter(c=>c.rainSign).length);
        assert.deepEqual([...seen].sort(),[...sources].sort());
        await page.evaluate(()=>view.load(model,building,[],meshes));
        assert.equal((await state()).adState,'idle');
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
    assert.equal(seen.length,4);report.imageFetches=seen.length;
    fs.writeFileSync(path.join(out,'BoardReview.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
