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
    ...['source/Silver-DRESS-E','review/Silver-DRESS-F','source/Silver-FIT-A'].map(u=>loader.loadAsync(u+'.glb').then(g=>g.scene)),
    ...['bones','build'].map(u=>fetch('review/'+u+'.json').then(r=>r.json()))
  ]);
  const n=built.layers,base=fit.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base');
  const versions={
    E:assemble(b,base.clone(),{hair:115,dress:155,cape:15,tails:7}),
    F:assemble(c,fit,{hair:n.flow+n.bangs+n.coif,dress:n.core+n.wear+n.foot,cape:n.cape,tails:n.tails})
  };
  prepare(b,true);prepare(c,true);scene.add(b,c);b.visible=false;
  const motion=makeMotion(c);
  let current=versions.F,active=false,last=0,raf=0,angle='quarter',part='head';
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
  $('push').onclick=()=>{if(c.visible){$('wind').checked=true;wind(true);motion.push()}};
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
    if($('ink').checked)wash(scene,camera,$('hair').checked&&$('veil').checked&&part!=='locks',true,b.visible&&$('hair').checked&&!['clear','eyes','collar'].includes(part),c.visible&&$('hair').checked&&!['clear','eyes','collar'].includes(part));
    else renderer.render(scene,camera);
    $('yaw').textContent='转角 '+Math.round(yaw)+'°　俯仰 '+Math.round(pitch)+'°';
  }
  function size(){
    if(!box.clientWidth||!box.clientHeight)return;
    const ratio=box.clientWidth/box.clientHeight;
    const centre=frame(camera,angle,part,ratio);
    if(part==='collar' && ratio<1.20){camera.top*=1.2/.83;camera.bottom*=1.2/.83;camera.right*=1.2/.83;camera.left*=1.2/.83;camera.updateProjectionMatrix()}
    controls.target.copy(centre);controls.update();
    renderer.setSize(box.clientWidth,box.clientHeight,false);draw();
  }
  controls.addEventListener('change',draw);
  $('reflection').onchange=()=>{
    const on=$('reflection').checked;
    gloss.value=on?1:0;$('keyLight').disabled=!on;draw();
  };
  $('keyLight').oninput=event=>{keyLight.value=Number(event.target.value)/100;draw()};
  $('bones').onchange=$('ink').onchange=$('veil').onchange=draw;
  new ResizeObserver(size).observe(box);
  return {show(flags,chosen,focus,version,reset){
    angle=chosen;part=focus;current=versions[version];
    b.visible=version==='E';c.visible=!b.visible;
    current.showParts(flags);
    current.model.traverse(o=>{
      const p=o.userData.part;
      if(!p)return;
      if(p==='head')o.visible=!['locks','collar'].includes(part);
      if(['coif','bangs','flow'].includes(p))o.visible=flags.hair&&!['clear','collar'].includes(part)&&(part!=='fringe'||p==='bangs');
      if(['core','wear','hands','foot','tails','cape','base'].includes(p)&&['locks','clear','fringe'].includes(part))o.visible=false;
      if(p==='hands'&&!['locks','clear','fringe'].includes(part))o.visible=true;
    });
    if(active&&!c.visible){$('wind').checked=false;wind(false)}
    if(c.visible&&$('wind').checked)wind(true);
    if(reset)size();else draw();
    $('loading').hidden=true;
  }};
}



