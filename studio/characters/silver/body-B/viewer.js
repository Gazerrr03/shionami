import {makeMotion} from './physics.js';
import * as T from 'three';
import {OrbitControls} from './vendor/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';

// FIT was exported for shoulder inspection and contains a cropped hair copy.
// Take only the body from it. Keep the face, hands, all of V08 and the rig in DRESS.
export function assemble(dress, fit, expected) {
  const groups = {hair: [], dress: [], cape: [], tails: []};
  const layerFor = {
    coif: 'hair', bangs: 'hair', flow: 'hair',
    core: 'dress', wear: 'dress', foot: 'dress',
    cape: 'cape', tails: 'tails'
  };
  const eyes = [];
  let rig;
  dress.traverse(o => {
    // Some GLB nodes (notably the two-material jacket) are groups of primitives.
    const part = o.userData.part;
    if (part === 'cut' || part === 'base') throw Error('Unexpected duplicate in DRESS: '+o.name);
    const layer = layerFor[part];
    if (layer) groups[layer].push(o);
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) rig ??= o.skeleton;
    if (o.morphTargetDictionary) eyes.push(o);
    if (o.material.isMeshBasicMaterial) o.material.toneMapped = false;
  });
  const [base, duplicate] = fit.getObjectsByProperty('isSkinnedMesh', true)
    .filter(o => o.userData.part === 'base');
  if (!base || duplicate || rig?.bones.length !== 22 ||
      base.skeleton.bones.length !== rig.bones.length ||
      rig.bones.some((b,i) => b.name !== base.skeleton.bones[i].name ||
        !rig.boneInverses[i].equals(base.skeleton.boneInverses[i]))) {
    throw Error('Body and clothing bind poses differ');
  }
  for (const [id, count] of Object.entries(expected)) {
    if (groups[id].length !== count) throw Error('Missing or duplicate parts in '+id+' ('+groups[id].length+')');
  }
  // The two exports have identical bind matrices. Use one shared skeleton.
  base.bind(rig, base.bindMatrix);
  dress.attach(base);
  function showParts(flags) {
    for (const [id, nodes] of Object.entries(groups)) {
      for (const node of nodes) node.visible = flags[id];
    }
    base.visible = !flags.dress;
  }
  return {eyes, showParts,model:dress};
}

// An ink wash at depth discontinuities. Orthographic z is linear in camera space.
// The screen pass never reads a reference image and uses the same positions as skinning.
function createWash(renderer){
  const target=new T.WebGLRenderTarget(1,1,{samples:4,depthTexture:new T.DepthTexture(1,1)});
  const size=new T.Vector2(), texel=new T.Vector2();
  const paper=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,blending:T.NoBlending,toneMapped:false,
    uniforms:{colorMap:{value:target.texture},depthMap:{value:target.depthTexture},pixel:{value:texel},weight:{value:1}},
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D colorMap,depthMap;
      uniform vec2 pixel;
      uniform float weight;
      varying vec2 st;
      void main(){
        vec4 color=texture2D(colorMap,st);
        if(color.a<.001){gl_FragColor=vec4(0.);return;}
        vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
        float z=texture2D(depthMap,st).r;
        vec4 d=vec4(texture2D(depthMap,st+dx).r,texture2D(depthMap,st-dx).r,
                    texture2D(depthMap,st+dy).r,texture2D(depthMap,st-dy).r);
        vec4 grad=(d-z)*15.99;
        float across=max(abs(grad.x+grad.y),abs(grad.z+grad.w));
        float rim=clamp(1.-color.a,0.,1.);
        float edge=smoothstep(.002,.012,across);
        float deepest=max(max(grad.x,grad.y),max(grad.z,grad.w));
        float strength=mix(.28,.75,smoothstep(.002,.019,deepest));
        float ink=max(edge*strength,rim);
        vec3 rgb=color.rgb/max(.001,color.a);
        rgb=min(vec3(1.),rgb*vec3(1.025,1.024,1.045)+vec3(.013,.01,.019));
        vec3 tint=vec3(.095,.072,.155)+rgb*.12;
        rgb=mix(rgb,min(rgb,tint),ink*weight);
        gl_FragColor=vec4(rgb,color.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=color.a;
      }`
  }));
  paper.frustumCulled=false;
  return (scene,camera)=>{
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x,size.y);
    texel.set(1/size.x,1/size.y);
    paper.material.uniforms.weight.value=Math.min(.89,.66+.053*camera.zoom);
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    renderer.setRenderTarget(null);renderer.render(paper,camera);
  };
}

export async function create(){
  const $=id=>document.getElementById(id), box=$('space');
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  const camera=new T.OrthographicCamera(-1,1,.55,-.55,.01,16),scene=new T.Scene();
  renderer.setPixelRatio(Math.min(2,Math.max(1.5,devicePixelRatio)));const wash=createWash(renderer);renderer.toneMapping=T.ACESFilmicToneMapping;
  box.appendChild(renderer.domElement);
  const controls=new OrbitControls(camera,renderer.domElement); controls.zoomToCursor=true;controls.minZoom=.8;controls.maxZoom=12;
  const loader=new GLTFLoader();
  const [a,b,fit,bones,built] = await Promise.all([
    ...['source/Silver-DRESS-A','review/Silver-DRESS-B','source/Silver-FIT-A'].map(u=>loader.loadAsync(u+'.glb').then(g=>g.scene)),
    ...['bones','build'].map(u=>fetch('review/'+u+'.json').then(r=>r.json()))
  ]);
  const n=built.layers,base=fit.getObjectsByProperty('isSkinnedMesh',true).find(o=>o.userData.part==='base');
  const versions={
    A:assemble(a,base.clone(),{hair:77,dress:108,cape:7,tails:4}),
    B:assemble(b,fit,{hair:n.flow+n.bangs+n.coif,dress:n.core+n.wear+n.foot,cape:n.cape,tails:n.tails})
  };
  // Keep both versions in exactly the same pose and camera space. Never attach the cropped hair.
  scene.add(a,b);a.visible=false;
  const motion=makeMotion(b);
  let current=versions.B,active=false,last=0,raf=0;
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
  $('push').onclick=()=>{if(b.visible){$('wind').checked=true;wind(true);motion.push()}};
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
  scene.add(overlay);scene.add(new T.HemisphereLight(0xf1f6ff,0xe8dce0,1.03));
  function light(c,w,x,y,z){const l=new T.DirectionalLight(c,w);l.position.set(x,y,z);scene.add(l)}
  light(0xfff7ef,1.84,-2,3,3.4);light(0xcbd7ff,.66,2,1,2);light(0xd9e2ff,2,1,3,-2);
  const step=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
  function draw(){
    if(box.hidden || camera.position.lengthSq()<.01)return;
    const yaw=controls.getAzimuthalAngle()*180/Math.PI,a=Math.abs(yaw),p=step(a/30)*(1-step((a-30)/42)),q=step((a-51)/39)*(1-step((a-100)/45));
    for(const o of current.eyes){
      const ids=o.morphTargetDictionary,w=o.morphTargetInfluences;
      w[ids.YawPlus]=yaw>=0?p:0;w[ids.YawMinus]=yaw<0?p:0;w[ids.Profile]=q;
    }
    overlay.visible=$('bones').checked;
    if($('ink').checked&&b.visible)wash(scene,camera);else renderer.render(scene,camera);
    $('yaw').textContent=Math.round(yaw)+'°';
  }
  function size(){
    if(!box.clientWidth||!box.clientHeight)return;
    const a=box.clientWidth/box.clientHeight,h=Math.max(.545,.221/a);
    Object.assign(camera,{left:-h*a,right:h*a,top:h,bottom:-h});
    camera.updateProjectionMatrix();renderer.setSize(box.clientWidth,box.clientHeight,false);draw();
  }
  controls.addEventListener('change',draw);$('bones').onchange=$('ink').onchange=draw;new ResizeObserver(size).observe(box);
  const crops={whole:[.5,1],hair:[.83,2.75],chest:[.75,3.85],belt:[.564,3.7],boots:[.145,3.15]};
  function frame(angle,crop){
    const [y,zoom]=crops[crop]||crops.whole;
    const rad={front:0,left:90,check:35.5,back:180}[angle]*Math.PI/180;
    camera.position.set(3*Math.sin(rad),y,3*Math.cos(rad));
    camera.zoom=zoom;
    controls.target.set(0,y,0);controls.update();size();
  }
  return {show(flags,angle,reset,version,crop){
    current=versions[version];
    a.visible=version==='A';b.visible=!a.visible;
    current.showParts(flags);
    if(!b.visible && active){$('wind').checked=false;wind(false)}
    if(b.visible && $('wind').checked)wind(true);
    if(reset)frame(angle,crop);else draw();
    $('loading').hidden=true;
  }}
}
