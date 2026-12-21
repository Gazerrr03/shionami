import * as T from 'three';
import {OrbitControls} from './vendor/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {assemble,frame,poses,pose,prepare,createWash,illuminate} from './core.js';
import {keyLight} from './silk.js';
import {clay,hairParts} from './guide.js';
import {makeMotion} from './physics.js';
import {faceRig} from './dynamics.js';
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),box=$('stagebox');
const versions={P:'基准',Q:'眉眼',R:'脸型',S:'肤色',T:'领肩',U:'衣装',V:'动态'};
const notes={P:'保留的银发母版。与 V 版切换，检查发型与角色整体。',Q:'对照瞳孔、眼角、远眼与上眼睑。下排是去发检查。',R:'比较唇线与下颌。侧面重点看鼻唇转折、耳廓和颌下。',S:'在相同机位观察眼下暖色、鼻梁收笔和耳廓阴影。',T:'检查领边、三层领巾与肩链。下排去发，单看衣领和肩部。',U:'检查腰带、袖口、膝褶、靴口和后摆。三视图在膝区采用第二版设定。',V:'比较静止、半闭、闭眼、微笑与蹙眉。开启跟随指针后，在模型上移动光标。',Wind:'逐一观察静止、阵风和回弹。查看长发、领巾、披风和后摆。'};
const cameraNames={front:'正面',quarter:'30°',check:'45°',sixty:'60°',left:'90°',minus30:'−30°',minus45:'−45°',minus60:'−60°',other:'−90°',back:'背面',top:'斜俯',lower:'仰视',above:'俯视',away:'后斜侧'};
const face='front,quarter,check,sixty,left,minus30,minus45,minus60,other,top,lower,above'.split(','),cloth='front,quarter,check,sixty,left,minus45,other,back,top,away'.split(','),act='front,quarter,check,sixty,left,minus45,other,top,lower'.split(',');
const comparison={P:'V',Q:'P',R:'Q',S:'R',T:'S',U:'T',V:'P'};
let stage=Object.hasOwn(versions,q.get('v'))?q.get('v'):'V',angle=q.get('angle')||'front',mode=['compare','wind'].includes(q.get('view'))?q.get('view'):'live';
if(mode==='wind')stage='V';
let old=false,part=q.get('part')||(mode==='wind'?'full':stage==='T'?'bust':stage==='U'?'full':'head');
if(![...$('part').options].some(o=>o.value===part))part='head';
const slot='silver-QV:decisions:1';let decisions={};
try{decisions=JSON.parse(localStorage.getItem(slot)||'{}')}catch{}
function buttons(id,map,fn){
 const el=$(id);el.replaceChildren();
 for(const [k,label] of Object.entries(map)){
   const b=document.createElement('button');b.dataset.k=k;
   if(id==='stages'){const tag=document.createElement('b');tag.textContent=k;b.append(tag)}
   b.append(label);b.onclick=()=>fn(k);el.append(b)
 }
}
function pick(id,k){for(const b of $(id).children)b.setAttribute('aria-pressed',String(b.dataset.k===k))}
function tab(){return mode==='wind'?'Wind':stage}
function options(){
 return mode==='live'?Object.keys(cameraNames):tab()==='V'?act:['T','U','Wind'].includes(tab())?cloth:face;
}
let observations={};
function describe(){
 const item=$('finding'),selected=observations[tab()+'-'+angle];
 item.hidden=mode==='live'||!selected;
 item.textContent=item.hidden?'':selected;
}
fetch('review/angles.json').then(r=>r.json()).then(x=>{observations=x;describe()}).catch(()=>{});
function mark(){
 const key=tab()+'-'+angle;
 pick('rating',decisions[key]||'todo');
 const angles=options(),done=angles.filter(a=>['pass','fix'].includes(decisions[tab()+'-'+a])).length;
 $('status').textContent=done+' / '+angles.length+' 已评';
 $('count').textContent=(angles.indexOf(angle)+1)+' / '+angles.length;
}
buttons('rating',{todo:'待确认',pass:'保留',fix:'再调整'},k=>{
 decisions[tab()+'-'+angle]=k;
 try{localStorage.setItem(slot,JSON.stringify(decisions))}catch{$('ratingNote').textContent='本次记录暂存在页面，请导出后保存。'}
 mark()
});
$('export').onclick=()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify({versions,cameraNames,decisions},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='Silver-Review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
};
const scene=new T.Scene(),loader=new GLTFLoader(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,16);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
box.append(renderer.domElement);renderer.toneMapping=T.ACESFilmicToneMapping;illuminate(scene);
const orbit=new OrbitControls(cam,renderer.domElement);orbit.minZoom=.25;orbit.maxZoom=9;orbit.zoomToCursor=true;
const wash=createWash(renderer),ceramic=clay(),cache=new Map();
let current,serial=0,fitPromise;
async function load(v){
 if(cache.has(v))return cache.get(v);
 fitPromise??=loader.loadAsync('source/Silver-FIT-A.glb').then(f=>f.scene.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base'));
 const [g,fit,meta]=await Promise.all([loader.loadAsync('review/Silver-DRESS-'+v+'.glb'),fitPromise,
    fetch('review/'+v+'.json').then(r=>r.json())]);
 const mannequin=new T.Group();mannequin.add(fit.clone());
 const n=meta.layers,d=assemble(g.scene,mannequin,{hair:n.coif+n.bangs+n.flow,dress:n.core+n.wear+n.foot,cape:n.cape,tails:n.tails});
 d.base=d.model.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base');
 d.id=v;d.rest=new Map();
 d.model.traverse(o=>{if(o.isMesh&&hairParts.includes(o.userData.part)){d.rest.set(o,o.material);if(o.material.userData.silverK)o.material.userData.coverage=true}});
 prepare(d.model,true);
 if(v==='V'){d.motion=makeMotion(d.model);d.drive=faceRig(d.model)}
 cache.set(v,d);return d;
}
function evict(){
 for(const [id,item] of cache){
   if(cache.size<=2)return;
   if(id===current?.id||id===stage||id===comparison[stage])continue;
   cache.delete(id);
   for(const [o,mat] of item.rest)o.material=mat;
   item.model.traverse(o=>{if(o.isMesh&&o!==item.base){o.geometry.dispose();for(const x of Object.values(o.material))if(x?.isTexture)x.dispose();o.material.dispose()}});
 }
}
function layers(){
 if(!current)return;
 current.showParts({hair:$('hair').checked,dress:$('dress').checked,cape:$('cape').checked,tails:$('tails').checked});
 const bare=part==='clear'||part==='collar',loose=part==='loose';
 current.model.traverse(o=>{
   const p=o.userData.part;if(!p)return;
   if(p==='head')o.visible=part!=='collar'&&!loose;
   if(p==='hands')o.visible=true;
   if(hairParts.includes(p)){
     o.visible=$('hair').checked&&!bare;
     if(o.isMesh)o.material=$('clay').checked?ceramic:current.rest.get(o);
   }
   if(!hairParts.includes(p)&&p!=='head'&&(loose||part==='clear'||part==='eyes'))o.visible=false;
 });
}
let ready=false,anim=0,last=0,gustUntil=0,blinkAt=-1000,demoStart=0,pt=[0,0],look=[0,0],dirty=false;
function draw(){
 if(!ready||box.hidden||!current)return;
 const a=cam.position.clone().sub(orbit.target).normalize();
 const yaw=Math.atan2(a.x,a.z)*180/Math.PI,pitch=Math.asin(a.y)*180/Math.PI;
 pose(current.eyes,yaw,pitch);
 if(current.drive){
    const now=performance.now(),t=demoStart?(now-demoStart)/1000:0;
    const cycle=(now-blinkAt)/325;
    const b=cycle>=0&&cycle<1?Math.pow(Math.sin(Math.PI*cycle),1.65):0;
    const s=t?Math.sin(t*1.44)*.86:+$('smile').value/100;
    current.drive({x:t?.86*Math.sin(t*1.2):look[0],y:t?.54*Math.sin(t*1.55):look[1],blink:Math.max(+$('shut').value/100,b),smile:Math.max(s,0),concern:Math.max(-s,0)},yaw);
    if(['collar','loose'].includes(part))current.model.traverse(o=>{if(o.userData.part==='head')o.visible=false});
 }
 const hair=$('hair').checked&&!['clear','collar'].includes(part);
 if($('ink').checked)wash(scene,cam,hair&&part!=='loose'&&!$('clay').checked,true,false,hair,true);else renderer.render(scene,cam);
 $('bearing').textContent=Math.round(yaw)+'°　俯仰 '+Math.round(pitch)+'°';
}
function resize(){
 if(box.hidden||!current||box.clientWidth<1)return;
 const w=box.clientWidth,h=box.clientHeight,a=w/h;
 const center=frame(cam,angle,part==='loose'?'fall':part,a);
 if(part==='collar'&&a<1.22){cam.zoom=Math.max(a,.83)/1.22;cam.updateProjectionMatrix()}
 if(part==='eyes'){cam.zoom=Math.min(1.42,.94*Math.max(a,.83));cam.updateProjectionMatrix()}
 const dpr=Math.min(2,Math.max(1.4,devicePixelRatio),Math.sqrt(3170000/(w*h)),renderer.capabilities.maxTextureSize/(2*Math.max(w,h)));
 renderer.setDrawingBufferSize(w,h,dpr);ready=false;
 orbit.target.copy(center);orbit.update();ready=true;draw()
}
orbit.addEventListener('change',draw);
new ResizeObserver(()=>{if(ready)resize()}).observe(box);
function tick(now){
 anim=0;if(!current?.motion||box.hidden||!ready)return;
 const dt=Math.max(.001,Math.min(.072,(now-last)/1000));last=now;
 if(demoStart && now-demoStart>8600){demoStart=0;setDemo(false);pt=[0,0];gustUntil=now+2950}
 const b=$('look').checked,follow=b||look.some(a=>Math.abs(a)>.001);
 for(let i=0;i<2;i++)look[i]+=((b?pt[i]:0)-look[i])*(1-Math.exp(-dt*13));
 if((demoStart||$('auto').checked)&&now-blinkAt>3500)blinkAt=now;
 const air=demoStart?.88:+$('air').value/100;
 current.motion.air(air);
 if(air||now<gustUntil||dirty){current.motion.advance(dt);dirty=true;if(!air&&now>=gustUntil){current.motion.reset();dirty=false}}
 draw();
 if(demoStart||air||now<gustUntil||now-blinkAt<370||follow&&look.some((v,i)=>Math.abs(v-(b?pt[i]:0))>.001))run()
}
function run(){if(!anim&&current?.motion&&!box.hidden)anim=requestAnimationFrame(tick)}
setInterval(()=>{if($('auto').checked&&performance.now()-blinkAt>3500)run()},280);
function setDemo(on){$('demo').setAttribute('aria-pressed',String(on));$('demo').textContent=on?'停止':'演示'}
function reset(){
 if(anim)cancelAnimationFrame(anim);anim=0;demoStart=0;gustUntil=0;blinkAt=-1000;dirty=false;
 setDemo(false);pt=[0,0];look=[0,0];current?.motion?.reset();
 for(const k of ['air','smile','shut']){$(k).value=0;$(k).nextElementSibling.value=0}
 for(const k of ['look','auto'])$(k).checked=false;draw();
}
$('reset').onclick=reset;
$('blink').onclick=()=>{blinkAt=performance.now();run()};
$('gust').onclick=()=>{current?.motion?.push();gustUntil=performance.now()+3150;run()};
$('demo').onclick=()=>{if(demoStart){reset();return}reset();demoStart=performance.now();setDemo(true);current?.motion?.push();run()};
box.addEventListener('pointermove',e=>{if(!$('look').checked)return;const r=box.getBoundingClientRect();pt=[(e.clientX-r.left)*2/r.width-1,(e.clientY-r.top)*2/r.height-1];run()});
box.addEventListener('pointerleave',()=>{pt=[0,0];run()});
$('look').onchange=run;
$('light').value=-45;$('light').nextElementSibling.value=-45;
for(const el of document.querySelectorAll('input[type=range]'))el.oninput=()=>{
 el.nextElementSibling.value=el.value;
 if(el.id==='light')keyLight.value=+el.value/100;
 if(el.id==='air')gustUntil=performance.now()+3100;
 draw();run()
};
for(const el of document.querySelectorAll('#layers input[type=checkbox]'))el.onchange=()=>{layers();draw()};
$('restore').onclick=()=>{for(const el of document.querySelectorAll('#layers input[type=checkbox]'))el.checked=el.id!=='clay';layers();draw()};
async function update(reframe=true){
 const token=++serial,is3=mode==='live',v=old?comparison[stage]:stage;
 if(!options().includes(angle))angle='front';
 if(mode==='compare'&&stage==='P')stage='Q';
 pick('stages',stage);pick('modes',mode);
 buttons('angles',Object.fromEntries(options().map(a=>[a,cameraNames[a]])),k=>{angle=k;update()});pick('angles',angle);mark();describe();
 $('title').textContent=mode==='wind'?'V · 衣发动态':stage+' · '+versions[stage];
 $('note').textContent=!is3&&(tab()==='V'||tab()==='Wind')?'U 与 V 的静止帧逐像素相同。'+notes[tab()]:notes[tab()];$('badge').textContent=v+'  ·  '+versions[v];
 $('glb').href='review/Silver-DRESS-'+v+'.glb';$('blend').href='review/Silver-'+v+'.blend';
 $('part').value=part;$('anim').hidden=!is3||v!=='V';$('lens').hidden=$('layers').hidden=!is3;
 box.hidden=!is3;$('compareWrap').hidden=is3;$('compareWrap').classList.remove('zoom');
 $('hint').textContent=is3?'拖动旋转 · 滚轮缩放 · 空格切版':'点击图像放大，拖动滚动条看细节';
 $('toggle').textContent=is3?(old?'返回 '+stage:'对比 '+comparison[stage]):'回到 3D';
 const sheet=tab()==='P'?'Q-'+angle:tab()+'-'+angle;
 if(tab()==='P'&&!is3){$('note').textContent='左列为设定或 P 版，右列为 Q 版。用去发图检查眼部遮挡。'}
 if(stage==='P'&&!face.includes(angle))$('large').hidden=true;
 const file='review/'+sheet+'.png';
 $('large').hidden=is3&&!(stage==='V'?[...act,...cloth]:['T','U'].includes(stage)?cloth:face).includes(angle);
 $('large').href=is3&&stage==='V'&&!act.includes(angle)&&cloth.includes(angle)?'review/Wind-'+angle+'.png':file;
 $('large').textContent='查看对照 ↗';
 history.replaceState(null,'','?v='+stage+'&angle='+angle+'&view='+mode+'&part='+part);
 if(!is3){$('plate').src=file;return}
 $('load').hidden=false;$('load').textContent='正在载入 '+v+' 版…';
 try{
   const loaded=await load(v);if(token!==serial)return;
   if(current!==loaded){if(current){reset();scene.remove(current.model)}current=loaded;scene.add(current.model);evict()}
   layers();if(reframe||!ready)resize();else draw();$('load').hidden=true;run()
 }catch(err){console.error(err);$('load').textContent='模型载入失败，仍可查看分角度对照。'}
}
$('plate').onclick=()=>$('compareWrap').classList.toggle('zoom');
$('part').onchange=()=>{part=$('part').value;update()};
$('recenter').onclick=resize;
buttons('stages',versions,k=>{old=false;stage=k;if(mode==='wind')mode='compare';if(k==='P')mode='live';part=k==='T'?'bust':k==='U'?'full':'head';update()});
buttons('modes',{live:'3D 预览',compare:'逐角度对照',wind:'衣发回弹'},k=>{mode=k;old=false;if(k==='wind'){stage='V';part='full'}update()});
$('toggle').onclick=()=>{if(mode!=='live'){mode='live';old=false;update()}else{old=!old;update(false)}};
for(const [k,dir] of [['prev',-1],['next',1]])$(k).onclick=()=>{const a=options();angle=a[(a.indexOf(angle)+dir+a.length)%a.length];update()};
window.onkeydown=e=>{if(e.target.matches('input,select,button'))return;if(e.code==='Space'){e.preventDefault();$('toggle').click()}if(e.key==='ArrowRight')$('next').click();if(e.key==='ArrowLeft')$('prev').click()};
update();
