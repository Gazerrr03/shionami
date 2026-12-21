import {clay,hairParts} from './guide.js';
import {keyLight,gloss} from './silk.js';
import * as T from 'three';
import {OrbitControls} from './vendor/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {makeMotion} from './physics.js';
import {prepare,createWash,pose,frame,poses,assemble,illuminate} from './core.js';
export async function create(){
  const $=id=>document.getElementById(id),box=$('space');
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  const camera=new T.OrthographicCamera(-1,1,.55,-.55,.01,16),scene=new T.Scene();
  renderer.setPixelRatio(Math.min(2,Math.max(1.5,devicePixelRatio)));
  const wash=createWash(renderer);renderer.toneMapping=T.ACESFilmicToneMapping;
  box.appendChild(renderer.domElement);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.zoomToCursor=true;controls.minZoom=.21;controls.maxZoom=14;
  const loader=new GLTFLoader();
  const [b,c,fit,bones,built]=await Promise.all([
    ...['source/Silver-DRESS-O','review/Silver-DRESS-P','source/Silver-FIT-A'].map(u=>loader.loadAsync(u+'.glb').then(g=>g.scene)),
    ...['bones','build'].map(u=>fetch('review/'+u+'.json').then(r=>r.json()))
  ]);
  const n=built.layers,base=fit.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base');
  const versions={
    O:assemble(b,base.clone(),{hair:n.flow+n.bangs+n.coif,dress:155,cape:15,tails:7}),
    P:assemble(c,fit,{hair:n.flow+n.bangs+n.coif,dress:n.core+n.wear+n.foot,cape:n.cape,tails:n.tails})
  };
  for(const root of [b,c])root.traverse(o=>{if(o.material?.userData.silverK)o.material.userData.coverage=true});
  prepare(b,true);prepare(c,true);scene.add(b,c);b.visible=false;
  const motionList=[makeMotion(b),makeMotion(c)];
  const motion={reset:()=>motionList.forEach(m=>m.reset()),advance:t=>motionList.forEach(m=>m.advance(t)),push:()=>motionList.forEach(m=>m.push())};
  const initial=new Map(),ceramic=clay();
  for(const model of [b,c])model.traverse(o=>{
    if(o.isMesh&&hairParts.includes(o.userData.part))initial.set(o,o.material);
  });
  const tiers={rear:['body','crown','under','silk','thread','join','tip'],roots:['crown','join','ear'],core:['body','under'],fine:['silk','thread','tip'],
    details:['fringe','ear','tip'],front:['fringe'],ear:['ear'],tips:['tip']};
  let color=true;
  let current=versions.P,active=false,last=0,raf=0,angle='front',part='head';
  const tick=t=>{
    if(!active || document.hidden || box.hidden){last=0;raf=0;return}
    if(last)motion.advance((t-last)/1000);
    last=t;draw();raf=requestAnimationFrame(tick);
  };
  function wind(on){
    if(active!==on){active=on;last=0}
    if(!active){
      cancelAnimationFrame(raf);raf=0;motion.reset();draw();
    }else if(!raf&&!document.hidden&&!box.hidden) raf=requestAnimationFrame(tick);
  }
  $('wind').onchange=()=>wind($('wind').checked);
  $('push').onclick=()=>{if(b.visible||c.visible){$('wind').checked=true;wind(true);motion.push()}};
  document.addEventListener('visibilitychange',()=>{if(active && !document.hidden)wind(true)});
  const overlay=new T.Group(),points=[],segments=[];
  const pos=p=>new T.Vector3(p[0]/971,(985-p[2])/971,-p[1]/971);
  for(const [k,b] of Object.entries(bones)){
    if(k==='Root')continue;
    const start=pos(b.start),end=pos(b.end);
    points.push(start,end);segments.push(start,end);
    if(k.startsWith('Clavicle'))segments.push(start,pos(bones.Chest.end));
    if(k.startsWith('Thigh'))segments.push(start,pos(bones.Pelvis.start));
  }
  const mat=new T.LineBasicMaterial({depthTest:false,depthWrite:false,color:0x344488,toneMapped:false});
  const lines=new T.LineSegments(new T.BufferGeometry().setFromPoints(segments),mat);lines.renderOrder=100;overlay.add(lines);
  const dot=new T.SphereGeometry(.005,12,10);
  const joint=new T.MeshBasicMaterial({depthTest:false,depthWrite:false,color:0xb25b39,toneMapped:false});
  for(const p of points){const ball=new T.Mesh(dot,joint);ball.position.copy(p);ball.renderOrder=102;overlay.add(ball)}
  scene.add(overlay);illuminate(scene);
  function draw(){
    if(box.hidden||camera.position.lengthSq()<.01)return;
    const yaw=controls.getAzimuthalAngle()*180/Math.PI,pitch=90-controls.getPolarAngle()*180/Math.PI;
    pose(current.eyes,yaw,pitch);
    overlay.visible=$('bones').checked;
    if($('ink').checked)wash(scene,camera,color&&$('hair').checked&&$('veil').checked&&!['locks','loose'].includes(part),true,false,$('hair').checked&&!['clear','eyes','collar'].includes(part),true);
    else renderer.render(scene,camera);
    $('yaw').textContent='转角 '+Math.round(yaw)+'°　俯仰 '+Math.round(pitch)+'°';
  }
  function size(){
    if(!box.clientWidth||!box.clientHeight)return;
    const ratio=box.clientWidth/box.clientHeight;
    const centre=frame(camera,angle,part==='loose'?'fall':part,ratio);
    if(part==='seam'){
      // A tighter framing only. Match the head camera's orientation and turn weights.
      const lift=camera.up.clone().multiplyScalar(.0206);
      centre.add(lift);camera.position.add(lift);
      camera.zoom=Math.min(1.77,Math.max(.83,ratio)*1.72);
      camera.updateProjectionMatrix();
    }
    if(part==='crown'){
      const lift=camera.up.clone().multiplyScalar(['diveR','diveL','over','peak','above52','highR','highL','above'].includes(angle)?.033:.043);
      centre.add(lift);camera.position.add(lift);
      camera.zoom=Math.min(2.65,Math.max(.83,ratio)*1.69);
      camera.updateProjectionMatrix();
    }
    if(part==='collar' && ratio<1.20){camera.top*=1.2/.83;camera.bottom*=1.2/.83;camera.right*=1.2/.83;camera.left*=1.2/.83;camera.updateProjectionMatrix()}
    controls.target.copy(centre);controls.update();
    // Keep both versions at the same resolution, leaving room for the 2x seam pass.
    const w=box.clientWidth,h=box.clientHeight;
    const dpr=Math.min(2,Math.max(1.5,devicePixelRatio),Math.sqrt(3250000/(w*h)),
                       renderer.capabilities.maxTextureSize/(2*Math.max(w,h)));
    renderer.setDrawingBufferSize(w,h,dpr);draw();
  }
  controls.addEventListener('change',draw);
  $('reflection').onchange=()=>{
    const on=$('reflection').checked;
    gloss.value=on?1:0;$('keyLight').disabled=!on;draw();
  };
  $('keyLight').oninput=event=>{keyLight.value=Number(event.target.value)/100;draw()};
  $('bones').onchange=$('ink').onchange=$('veil').onchange=draw;
  new ResizeObserver(size).observe(box);
  return {suspend(){wind(false)},show(flags,chosen,focus,version,reset){
    angle=chosen;part=focus;
    color=!$('clay').checked;
    b.visible=version==='O';c.visible=!b.visible;
    current=b.visible?versions.O:versions.P;
    current.showParts(flags);
    const tier=!$('tier').hidden?$('tier').value:'all';
    current.model.traverse(o=>{
      const p=o.userData.part;
      if(!p)return;
      if(p==='head')o.visible=!['loose','locks','collar'].includes(part);
      if(hairParts.includes(p)){
        o.visible=flags.hair&&!['clear','collar'].includes(part)&&(part!=='fringe'||p==='bangs');
        if(tier==='minus')o.visible&&=!o.userData.guide?.startsWith('j');
        else if(tiers[tier])o.visible&&=Boolean(o.userData.guide)&&tiers[tier].includes(o.userData.tier);
        if(o.isMesh)o.material=color?initial.get(o):ceramic;
      }
      if(['core','wear','hands','foot','tails','cape','base'].includes(p)&&['loose','locks','clear','fringe'].includes(part))o.visible=false;
      if(p==='hands'&&!['loose','locks','clear','fringe'].includes(part))o.visible=true;
    });
    if($('wind').checked)wind(true);
    if(reset)size();else draw();
    $('loading').hidden=true;
  }};
}













