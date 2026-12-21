import * as T from 'three';
import {OrbitControls} from './vendor/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {assemble,frame,poses,pose,prepare,createWash,illuminate} from './core.js';
import {keyLight} from './silk.js';
import {clay,hairParts} from './guide.js';
import {makeMotion} from './physics.js';
import {faceRig} from './dynamics.js';
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),box=$('stagebox');
const versions={Z1:'原始裁片',Z2:'布料模拟'};
const notes={live:'拖动绕看下摆，按空格切换版本。可在暂停后逐帧查看折返。',compare:'同一机位与光照。正、侧、背附原画，30° 为近似角度。'};
const cameraNames={report:'反馈机位',rimA:'143° 仰',rimB:'163° 仰',rimC:'153° 深仰',rimD:'153° 仰',front:'正面',drift:'18°',quarter:'30°',check:'45°',sixty:'60°',lookside:'77°',left:'90°',reverse120:'120°',elbow:'138°',elbowUp:'138° 仰',elbowDown:'138° 俯',away:'147°',underArm:'150° 低机位',lowSide:'138° 深仰',lowRear:'155° 仰',lowDeep:'164° 深仰',nearBack:'168°',back:'背面',pastBack:'−165°',farTurn:'−153°',backHigh:'后俯',backLow:'后仰',minus45:'−45°',other:'−90°',top:'斜俯',undertilt:'斜仰'};
const comparison={Z1:'Z2',Z2:'Z1'};
let stage=q.get('v')==='Z1'?'Z1':'Z2',angle=q.get('angle')||'quarter',mode=q.get('view')==='compare'?'compare':'live';
let old=false,part=q.get('part')||'mantle';
if(![...$('part').options].some(o=>o.value===part))part='mantle';
if(mode!=='live')stage='Z2';
if(q.has('arm'))$('arm').checked=true;else if(q.has('solo'))$('solo').checked=true;
const slot='silver-Mantle-Z2:decisions:1';let decisions={};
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
function syncAddress(){
 history.replaceState(null,'','?v='+stage+'&angle='+angle+'&view='+mode+'&part='+part +($('arm').checked?'&arm=1':'')+($('solo').checked?'&solo=1':''));
}
function tab(){return mode==='compare'?'Compare':stage}
function options(){return Object.keys(cameraNames)}
let observations={};
function describe(){
 const item=$('finding'),selected=observations[angle];
 item.hidden=mode==='live'||!selected;
 item.textContent=item.hidden?'':selected;
}
fetch('review/observations.json').then(r=>r.json()).then(x=>{observations=x;describe()}).catch(()=>{});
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
 const a=document.createElement('a');a.href=url;a.download='Silver-Mantle.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
};
const scene=new T.Scene(),loader=new GLTFLoader(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,16);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
box.append(renderer.domElement);renderer.toneMapping=T.ACESFilmicToneMapping;illuminate(scene);
const lamps=scene.children.filter(o=>o.isDirectionalLight).map(o=>[o,o.position.x,o.intensity]);
const orbit=new OrbitControls(cam,renderer.domElement);orbit.minZoom=.25;orbit.maxZoom=9;orbit.zoomToCursor=true;
const wash=createWash(renderer),ceramic=clay(),cache=new Map();
let current,serial=0,fitPromise;
async function load(v){
 if(cache.has(v))return cache.get(v);
 fitPromise??=loader.loadAsync('source/Silver-FIT-A.glb').then(f=>f.scene.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base'));
 const [g,fit,meta]=await Promise.all([loader.loadAsync('review/Silver-DRESS-Z1.glb'),fitPromise,
    fetch('review/Z1.json').then(r=>r.json())]);
 const mannequin=new T.Group();mannequin.add(fit.clone());
 const n=meta.layers,d=assemble(g.scene,mannequin,{hair:n.coif+n.bangs+n.flow,dress:n.core+n.wear+n.foot,cape:n.cape,tails:n.tails});
 d.base=d.model.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base');
 d.id=v;d.rest=new Map();
 d.model.traverse(o=>{if(o.isMesh&&o.userData.part==="cape")d.rest.set(o,o.material);if(o.isMesh&&hairParts.includes(o.userData.part)){d.rest.set(o,o.material);if(o.material.userData.silverK)o.material.userData.coverage=true}});
 prepare(d.model,true);
 {d.motion=makeMotion(d.model,v);d.drive=faceRig(d.model)}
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
 const bare=part==='clear'||part==='collar',alone=$('solo').checked;
 for(const [o,x,intensity]of lamps){o.position.x=x*($('relight').checked?-1:1);o.intensity=intensity*($('relight').checked?.76:1)}
 current.model.traverse(o=>{
   const p=o.userData.part;if(!p)return;
   if(p==='head')o.visible=part!=='collar';
   if(p==='hands')o.visible=true;
   if(hairParts.includes(p))o.visible=$('hair').checked&&!bare;
   if(!hairParts.includes(p)&&p!=='head'&&(part==='clear'||part==='eyes'))o.visible=false;
   if(p==='cape'&&o.isMesh)o.material=$('clay').checked?ceramic:current.rest.get(o);
   if(alone)o.visible=p==='cape';
   if($('arm').checked&&p!=='cape'){
     o.visible=/Sleeve|Cuff|Gauntlet|Glove|Wrist|Bracer/.test(o.name)&&o.name.includes('L');
   }
 });
}
let ready=false,anim=0,last=0,blinkAt=-1000,pt=[0,0],look=[0,0];
let test='still',paused=false,elapsed=0,side=1,autoStart=stage==='Z2'&&mode==='live'&&!q.has('still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
function draw(){
 if(!ready||box.hidden||!current)return;
 const a=cam.position.clone().sub(orbit.target).normalize();
 const yaw=Math.atan2(a.x,a.z)*180/Math.PI,pitch=Math.asin(a.y)*180/Math.PI;
 pose(current.eyes,yaw,pitch);
 if(current.drive){
    const now=performance.now(),t=0;
    const cycle=(now-blinkAt)/325;
    const b=cycle>=0&&cycle<1?Math.pow(Math.sin(Math.PI*cycle),1.65):0;
    const s=t?Math.sin(t*1.44)*.86:+$('smile').value/100;
    current.drive({x:t?.86*Math.sin(t*1.2):look[0],y:t?.54*Math.sin(t*1.55):look[1],blink:Math.max(+$('shut').value/100,b),smile:Math.max(s,0),concern:Math.max(-s,0)},yaw);
    if(part==='collar'||$('solo').checked||$('arm').checked)current.model.traverse(o=>{if(o.userData.part==='head')o.visible=false});
 }
 const hair=!$('arm').checked&&!$('solo').checked&&$('hair').checked&&!['clear','collar'].includes(part);
 if($('ink').checked&&!$('solo').checked)wash(scene,cam,hair,true,false,hair,true);else renderer.render(scene,cam);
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
function info(){
 const looping=test==='loop',d=(test==='still'?'':elapsed.toFixed(2)+' s');
 $('pause').textContent=test==='still'?'播放':paused?'继续':'暂停';
 $('demo').setAttribute('aria-pressed',String(looping));
 $('drop').disabled=current?.id!=='Z2';
 const dir=side===1?'顺风':'逆风';
 const label=({still:current?.id==='Z2'?'重力平衡':'原始裁片',air:'持续风',drop:'重力下落',fade:'回摆',pulse:dir,loop:dir})[test];
 const phase=(test==='pulse'||looping)&&elapsed>.36?(elapsed<.9?'回摆':'静置'):label;
 $('phase').textContent=(paused?'暂停 · ':'')+phase+(d?'  /  '+d:'');
}
function integrate(dt){
 if(test==='still')return;
 let dt0=dt;
 if(test==='loop'&&elapsed+dt>=1.65){
    const tail=Math.max(0,1.65-elapsed);
    current.motion.advance(tail);
    dt0-=tail;elapsed=0;side=-side;current.motion.push(side);
 }
 current.motion.advance(dt0);elapsed+=dt0;
 if(test!=='loop'&&test!=='air'&&elapsed>=2.2)test='still';
 info();
}
function tick(now){
 anim=0;if(!current?.motion||box.hidden||!ready)return;
 const dt=Math.max(0,Math.min(.072,(now-last)/1000));last=now;
 const b=$('look').checked,follow=b||look.some(a=>Math.abs(a)>.001);
 for(let i=0;i<2;i++)look[i]+=((b?pt[i]:0)-look[i])*(1-Math.exp(-dt*13));
 if($('auto').checked&&now-blinkAt>3500)blinkAt=now;
 if(!paused)integrate(dt*($('slow').checked?.5:1));
 draw();
 if((test!=='still'&&!paused)||now-blinkAt<370||follow&&look.some((v,i)=>Math.abs(v-(b?pt[i]:0))>.001))run()
}
function run(){if(!anim&&current?.motion&&!box.hidden){last=performance.now();anim=requestAnimationFrame(tick)}}
setInterval(()=>{if($('auto').checked&&performance.now()-blinkAt>3500)run()},280);
function start(kind,dir=1){
 if(!current?.motion)return;
 if(anim)cancelAnimationFrame(anim);anim=0;
 test=kind;side=dir;elapsed=0;paused=false;
 $('air').value=$('air').nextElementSibling.value=0;
 current.motion.reset(kind==='drop');
 if(kind==='pulse'||kind==='loop')current.motion.push(dir);
 info();draw();run();
}
function reset(){start('still')}
$('reset').onclick=reset;
$('blink').onclick=()=>{blinkAt=performance.now();run()};
$('backwind').onclick=()=>start('pulse',-1);
$('gust').onclick=()=>start('pulse');
$('drop').onclick=()=>start('drop');
$('demo').onclick=()=>start(test==='loop'?'still':'loop');
$('pause').onclick=()=>{if(test==='still'){start('loop');return}paused=!paused;info();run()};
$('step').onclick=()=>{if(test==='still')start('pulse');paused=true;integrate(1/90);info();draw()};
box.addEventListener('pointermove',e=>{if(!$('look').checked)return;const r=box.getBoundingClientRect();pt=[(e.clientX-r.left)*2/r.width-1,(e.clientY-r.top)*2/r.height-1];run()});
box.addEventListener('pointerleave',()=>{pt=[0,0];run()});
$('look').onchange=run;

for(const el of document.querySelectorAll('input[type=range]'))el.oninput=()=>{
 el.nextElementSibling.value=el.value;

 if(el.id==='air'){
    const v=+el.value/100;
    if(test!=='air')current.motion.reset();
    current.motion.air(v);test=v?'air':'fade';elapsed=0;paused=false;info();
 }
 draw();run()
};
for(const el of document.querySelectorAll('#layers input[type=checkbox]'))el.onchange=()=>{if(el.id==='arm'&&el.checked){$('solo').checked=false;$('cape').checked=true;part='hem';return update()}if(el.id==='solo'&&el.checked)$('arm').checked=false;if(el.id==='cape'&&!el.checked)$('solo').checked=false;if(el.id==='solo'&&el.checked){$('cape').checked=true;if(!['lining','bend','hem'].includes(part))part='mantle';return update()}syncAddress();layers();draw()};
$('restore').onclick=()=>{for(const el of document.querySelectorAll('#layers input[type=checkbox]'))el.checked=!['arm','clay','solo','relight'].includes(el.id);syncAddress();layers();draw()};
async function update(reframe=true){
 const token=++serial,is3=mode==='live',v=old?comparison[stage]:stage;
 if(!options().includes(angle))angle='front';
 pick('stages',v);pick('modes',mode);
 buttons('angles',cameraNames,k=>{angle=k;update()});pick('angles',angle);mark();describe();
 $('title').textContent=is3?v+' · '+versions[v]:'分机位对照';
 $('note').textContent=notes[mode];$('badge').textContent=v+'  ·  '+versions[v];
 $('glb').href='review/Silver-DRESS-Z1.glb';$('blend').href='review/Silver-'+v+'.blend';
 $('part').value=part;$('anim').hidden=!is3;$('lens').hidden=$('layers').hidden=!is3;
 box.hidden=!is3;$('compareWrap').hidden=is3;$('compareWrap').classList.remove('zoom');
 $('hint').textContent=is3?'拖动旋转 · 滚轮缩放 · 空格切版':'点击图像放大，拖动滚动条看细节';
 $('toggle').textContent=is3?'对比 '+comparison[v]:'回到 3D';
 const file='review/'+(is3?'Compare':tab())+'-'+angle+'.png';
 $('large').href=file;$('large').textContent='查看对照 ↗';
 syncAddress();
 if(!is3){$('plate').src=file;return}
 $('load').hidden=false;$('load').textContent='正在载入 '+v+' 版…';
 try{
   const loaded=await load(v);if(token!==serial)return;
   const switched=current!==loaded;
   if(switched){
     if(current){scene.remove(current.model)}
     current=loaded;scene.add(current.model);evict();
     test='still';elapsed=0;paused=false;current.motion.reset();
     $('air').value=$('air').nextElementSibling.value=0;
   }
   layers();if(reframe||!ready)resize();else draw();$('load').hidden=true;info();if(autoStart){autoStart=false;start('loop')}else run()
 }catch(err){console.error(err);$('load').textContent='模型载入失败，仍可查看分角度对照。'}
}
$('plate').onclick=()=>$('compareWrap').classList.toggle('zoom');
$('part').onchange=()=>{part=$('part').value;if(!['mantle','lining','bend','hem','pin','full','bust'].includes(part)){$('solo').checked=false;$('arm').checked=false;}update()};
$('recenter').onclick=resize;
buttons('stages',versions,k=>{old=false;stage=k;mode='live';update(false)});
buttons('modes',{live:'3D 预览',compare:'逐角度对照'},k=>{mode=k;old=false;stage='Z2';update()});
$('toggle').onclick=()=>{if(mode!=='live'){mode='live';old=false;update()}else{stage=comparison[stage];update(false)}};
for(const [k,dir] of [['prev',-1],['next',1]])$(k).onclick=()=>{const a=options();angle=a[(a.indexOf(angle)+dir+a.length)%a.length];update()};
window.onkeydown=e=>{if(e.target.matches('input,select'))return;if(e.code==='Space'){e.preventDefault();$('toggle').click()}if(e.key==='ArrowRight')$('next').click();if(e.key==='ArrowLeft')$('prev').click()};
update();




