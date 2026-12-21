import {finishOpal} from './opal.js';
import {finishPearl} from './pearl.js';
import {finishClean} from './clean.js';
import {finishSilk} from './silk.js';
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
export function prepare(model,fine=true){
  const isC=!!model.getObjectsByProperty('isMesh',true).find(o=>o.material?.name==='C · Porcelain');
  if(!isC)return;
  const z3=model.getObjectsByProperty("isMesh",true).some(o=>o.userData.unit==="belt");
  const porcelain=model.getObjectsByProperty('isMesh',true).some(o=>o.userData.porcelainS);
  const seen=new Set();
  model.traverse(o=>{
    if(!o.isMesh)return;
    if(o.userData.part==='head')o.layers.enable(2);
    if(o.userData.part==='head' && /^Brow/.test(o.name))o.layers.enable(3);
    const mat=o.material;
    if(seen.has(mat))return;
    seen.add(mat);
    const hair=mat.name.startsWith('Clay · Fibre '), skin=mat.name==='C · Porcelain',ear=mat.name==='C · Ear', nose=mat.name==='C · Nose',lip=mat.name==='C · Rose';
    if(mat.userData.tailor && mat.isMeshStandardMaterial){
      const category=mat.userData.tailor;
      mat.customProgramCacheKey=()=>'Z3 / '+category;
      mat.toneMapped=false;
      mat.onBeforeCompile=s=>{
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 nDress=normalize(normal);
          vec3 ground=diffuseColor.rgb;
          float frontality=clamp(abs(nDress.z),0.,1.);
          float nl=dot(nDress,normalize(vec3(-.46,.73,.68)));
          float roll=smoothstep(-.42,.86,nl);
          float f=pow(1.-frontality,2.);
          vec3 shade=ground*mix(vec3(.61,.55,.78),vec3(1.075,1.053,1.095),roll);
          float diagonal=(nDress.x+.52*nDress.y);
          float softbox=exp(-pow(abs((diagonal+.12)*3.35),2.));
          float sharp=exp(-pow(abs((diagonal+.15)*10.),2.));
          vec3 garment=shade;
          ${category==='gold'?`
            float dark=smoothstep(.20,.34,nl)*(1.-smoothstep(.35,.49,nl));
            vec3 pale=vec3(1.,.906,.73);
            garment=ground*mix(vec3(.37,.285,.47),vec3(1.01,1.,1.12),roll);
            garment*=1.-.26*dark;
            garment+=pale*(.08*softbox+.194*sharp+.14*smoothstep(.82,.91,nl))+.085*f;
            garment=mix(garment,vec3(.25,.14,.16),.44*(1.-smoothstep(.01,.22,frontality)));
          `:category==='enamel'?`
            garment=shade*(.64+.48*roll)+vec3(1.,.79,.77)*(.032*softbox+.21*smoothstep(.77,.94,nl))+.088*f;
          `:category==='leather'?`
            garment=shade*vec3(.899,.897,.967)+vec3(.039,.04,.048)*softbox+.025*f;
          `:`
            garment=shade*(.966+.068*softbox)+vec3(.044,.047,.094)*f+.025*smoothstep(.78,.86,nl);
          `}
          outgoingLight=mix(garment,outgoingLight,.075);
          #include <opaque_fragment>`);
      };return;
    }
    if(mat.userData.fabricW && mat.isMeshStandardMaterial){
      const type=mat.userData.fabricW, satin=type==='satin', metal=type==='silver';
      mat.customProgramCacheKey=()=>'Mantle '+type;
      mat.toneMapped=false;
      mat.onBeforeCompile=s=>{
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 N=normalize(normal);
          vec3 L=normalize(vec3(-.34,.68,.87));
          float ndl=dot(N,L);
          float lambert=smoothstep(-.52,.85,ndl);
          float rim=1.-smoothstep(.04,.39,abs(N.z));
          float value=dot(diffuseColor.rgb,vec3(.23,.59,.18));
          float white=smoothstep(.36,.95,value);
          vec3 c=diffuseColor.rgb;
          vec3 soft=mix(vec3(.863,.842,.971),vec3(1.04,1.025,1.03),lambert);
          vec3 roll=mix(c*soft,c*.92+.036*vec3(.91,.93,1.04),.34);
          float edge=pow(max(0.,1.-abs(N.z)),3.);
          vec3 draw=roll+vec3(.032,.035,.056)*edge + vec3(.056,.052,.061)*smoothstep(.78,.84,ndl)*white;
          if(${satin?'true':'false'}){
            float st=smoothstep(.18,.69,ndl);
            draw=c*mix(vec3(.54,.53,.67),vec3(1.10,1.10,1.15),st)+vec3(.073,.077,.116)*edge;
          }
          if(${metal?'true':'false'}){
            vec3 metalband=c*mix(vec3(.55,.49,.68),vec3(1.41,1.43,1.51),smoothstep(.14,.32,ndl));
            draw=metalband+.27*smoothstep(.81,.94,ndl);
          }
          draw=mix(draw,draw*vec3(.69,.66,.84),rim*.53);
          outgoingLight=mix(draw,outgoingLight,${metal?'.28':satin?'.16':'.076'});
          #include <opaque_fragment>`);
      };return;
    }
    if(mat.userData.finishU && mat.isMeshStandardMaterial){
      const metal=mat.metalness>.22;
      const lift=mat.name.includes('Iris facing')?'.165,.217,.062':mat.name.includes('Frost')?'.095,.098,.010':mat.name.includes('Twilight damask')?'.095,.089,.063':mat.name.includes('Indigo waistcoat')?'.030,.032,.057':mat.name.includes('Dove white')?'.047,.051,.015':mat.name.includes('Porcelain')?'-.034,-.030,-.022':'0.';
      mat.customProgramCacheKey=()=>'Silver U '+lift+' '+metal+' '+z3;
      mat.userData.beltOcclusion={value:1};
      mat.onBeforeCompile=s=>{
        if(z3){
          s.uniforms.hasBelt=mat.userData.beltOcclusion;
          s.vertexShader='varying vec3 garmentSpace;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n garmentSpace=position;');
          s.fragmentShader='varying vec3 garmentSpace; uniform float hasBelt;\n'+s.fragmentShader;
        }
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 N=normalize(normal);
          float diffuse=max(dot(N,normalize(vec3(-.42,.62,.82))),0.);
          float roll=.63+.19*diffuse+.105*smoothstep(.18,.28,diffuse)+.12*smoothstep(.57,.71,diffuse);
          float contour=1.-smoothstep(.03,.23,abs(N.z));
          vec3 cool=vec3(.87,.85,.995);
          vec3 weave=diffuseColor.rgb*mix(cool,vec3(1.),smoothstep(.0,.81,diffuse))*roll;
          vec3 sheen=weave+vec3(.038,.045,.086)*pow(1.-abs(N.z),2.);
          sheen+=vec3(${lift})*(1.-.3*diffuse);
          ${z3&&!metal?`
            float along=985.-971.*garmentSpace.y+215.56*garmentSpace.x;
            float beltEdge=abs(along-412.);
            float occ=(1.-smoothstep(9.,21.,beltEdge))*hasBelt*(1.-smoothstep(.078,.091,abs(garmentSpace.x)));
            sheen=mix(sheen,sheen*vec3(.56,.51,.68),occ*.77);
          `:''}
          float ink=.29*contour;
          outgoingLight=mix(outgoingLight,sheen,${metal?'.29':'.81'});
          outgoingLight=mix(outgoingLight,min(outgoingLight,vec3(.19,.145,.286)),ink);
          #include <opaque_fragment>`);
      };return;
    }
    if(mat.userData.silverL){finishOpal(mat);return;}
    if(mat.userData.silverK){finishPearl(mat);return;}
    if(mat.userData.cleanSilk){finishClean(mat);return;}
    if(mat.userData.directionalSilk){finishSilk(mat);return;}
    if(!(hair||skin||ear||nose||lip))return;
    mat.customProgramCacheKey=()=>mat.name+(porcelain?' pigmentS':'')+(fine?' / D':' / C');
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 cFacing; varying vec3 cPos; varying vec3 cNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n cNormal=normalMatrix*normal;cPos=position;cFacing=vec2(normalMatrix[0].z, normalMatrix[2].z);');
      let response=nose?`
        float farSide=1.-smoothstep(-.001,.0002,cPos.x*cFacing.x);
        float fade=smoothstep(.15,.45,abs(cFacing.x));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.75,.75),.38+fade*(.52*farSide+.12));
      `:lip?`
        float fade=smoothstep(.000,.009,abs(cPos.x-.001));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.7,.69),.02+.18*fade);
      `:hair?`
        float edge=1.-smoothstep(.02,.31,nv);
        float roll=smoothstep(.0,.58,nv);
        diffuseColor.rgb=diffuseColor.rgb*vec3(.924,.95,1.)+vec3(.011,.016,.011)*roll;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.133,.102,.26),edge*.53);
      `:`
        float centre=(1.-smoothstep(.007,.024,abs(cPos.x)))*smoothstep(.884,.9,cPos.y);
        float edge=(1.-smoothstep(.046,.305-.17*centre,nv))*(1.-.74*centre);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.027,.038),.855*edge);
        // Draw a taper at the turn of the columella. Coordinates belong to the nose in object space.
        float forward=smoothstep(.004,.024,cPos.z);
        float turn=smoothstep(.06,.49,abs(cFacing.x))*smoothstep(.54,.82,cFacing.y);
        float ht=(1.-cPos.y)*4240.033+25.;
        float span=smoothstep(414.,431.,ht)*6.84+smoothstep(425.,439.,ht)*1.88;
        float ridge=cPos.x*4240.033-(.11+(span-.46)*sign(cFacing.x));
        float weight=smoothstep(363.,381.,ht)*(1.-smoothstep(390.,413.,ht))*.46
                  +smoothstep(416.,424.,ht)*(1.-smoothstep(436.,442.,ht))*.86;
        float width=clamp(fwidth(ridge)*.65,.43,1.5);
        float stroke=1.-smoothstep(.04,.64+width,abs(ridge));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.183,.059,.072),turn*forward*weight*stroke);
      `;
      if(fine&&hair)response=`
        vec3 nn=normalize(cNormal);
        diffuseColor.rgb/=vec3(.913,.937,.966);
        float edge=1.-smoothstep(.02,.35,nv);
        float roll=smoothstep(.0,.56,nv);
        float ledge=smoothstep(.784,.995,diffuseColor.g);
        float valley=1.-smoothstep(.28,.74,diffuseColor.g);
        float shadow=smoothstep(.23,.83,nn.x)*roll;
        float root=1.-smoothstep(.893,.950,cPos.y);
        float top=smoothstep(.916,.967,cPos.y);
        float front=smoothstep(.019,.038,cPos.z)*(1.-top);
        diffuseColor.rgb=diffuseColor.rgb*vec3(.924,.95,1.)+vec3(.011,.016,.011)*roll;
        
        vec3 tone=vec3(.913,.937,.966)-vec3(.041,.038,.023)*valley;
        tone-=shadow*vec3(.062,.060,.032)+top*vec3(.036,.036,.021);
        tone+=front*vec3(.015,.022,.012)+root*vec3(.042,.036,.035);
        diffuseColor.rgb*=mix(tone,vec3(1.,1.,.984),ledge);
        vec3 mid=vec3(.604,.62,.81);
        diffuseColor.rgb=mix(diffuseColor.rgb,mid,(1.-ledge)*(.13+.115*front));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.099,.081,.252),edge*.58);
      `;
      if(fine&&skin)response=`
        float height=(1.-cPos.y)*4240.033+25.;
        float sx=cPos.x*4240.033;
        float central=1.-smoothstep(18.,67.,abs(sx));
        float bridge=central*smoothstep(350.,383.,height)*(1.-smoothstep(438.,464.,height));
        float forward=smoothstep(.011,.027,cPos.z);
        float front=smoothstep(.14,.70,cFacing.y);
        float edge=1.-smoothstep(.04,.275,nv);
        edge*=1.-front*bridge;
        float temple=smoothstep(294.,334.,height)*(1.-smoothstep(358.,394.,height));
        edge*=1.-front*temple*.74;
        float amount=smoothstep(.074,.43,abs(cFacing.x))*smoothstep(.45,.82,cFacing.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.087,.024,.036),.93*edge);
        // The short mark describes the transition from the dorsum to the columella.
        float arc=smoothstep(414.,433.,height)*7.42+smoothstep(428.,438.,height)*2.21;
        float offset=sx-(.39+(arc-1.03)*sign(cFacing.x));
        float bridgeWash=smoothstep(362.,384.,height)*(1.-smoothstep(391.,416.,height))*.54;
        float tip=smoothstep(415.,423.,height)*(1.-smoothstep(436.,442.,height))*.91;
        float width=clamp(fwidth(offset)*.76,.52,1.38);
        float mark=1.-smoothstep(.04,.58+width,abs(offset));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.148,.040,.051),amount*forward*(bridgeWash+tip)*mark);
      `;
      if(porcelain && skin) response+=`
        float jaw=smoothstep(409.,464.,height);
        float side=smoothstep(.67,.97,abs(cFacing.x));
        float noseLine=smoothstep(368.,400.,height)*(1.-smoothstep(438.,452.,height));
        // The anatomical rim is attenuated near the orbital bed.
        float edgeBand=(1.-smoothstep(.012,.29,nv))*max(jaw,side*noseLine);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.126,.048,.063),edgeBand*.85);
        float ridgeLine=1.-smoothstep(.02,.62+clamp(.66*fwidth(sx),.45,1.3),abs(sx-1.83));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.078,.083),ridgeLine*forward*front*(1.-smoothstep(.02,.28,abs(cFacing.x)))*noseLine*.51);
      `;
      if(porcelain && ear)response=`
        float pen=1.-smoothstep(.04,.42,nv);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.055,.074),.6*pen);
      `;
      shader.fragmentShader='varying vec2 cFacing; varying vec3 cPos; varying vec3 cNormal;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n float nv=abs(normalize(cNormal).z);\n'+response);
    };
  });
}
export function createWash(renderer){
  const target=new T.WebGLRenderTarget(1,1,{samples:4,depthTexture:new T.DepthTexture(1,1)});
  const under=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1)});
  // One index per visible K lock. This pass uses the live skinned meshes, never a head-space stencil.
  const fibre=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthTexture:new T.DepthTexture(1,1)});
  const maskSkin=new T.MeshBasicMaterial({color:0,side:T.DoubleSide,toneMapped:false});
  const drawingSkin=new T.MeshBasicMaterial({color:0x00ff00,side:T.DoubleSide,toneMapped:false});
  const labels=new WeakMap();let ids=0;
  function boundaries(scene,camera,aa) {
    const active=[];
    const faceInk=scene.getObjectsByProperty('isMesh',true).some(o=>o.userData.porcelainS && o.visible && o.parent?.visible && o.parent?.parent?.visible!==false);
    const occlude=scene.getObjectsByProperty('isMesh',true).some(o=>o.userData.castT && o.visible);
    scene.traverseVisible(o=>{
      if(!o.isMesh)return;
      if(!o.material?.userData.silverK){
        if(aa && (o.userData.part==='head'||occlude)){
          active.push([o,o.material,o.layers.mask]);o.material=(faceInk && o.userData.part==='head' && !o.name.startsWith('Neck'))?drawingSkin:maskSkin;o.layers.enable(4);
        }
        return;
      }
      if(!labels.has(o)){
        const color=new T.Color().setRGB(++ids/255,0,0);
        labels.set(o,new T.MeshBasicMaterial({color,side:T.DoubleSide,toneMapped:false}));
      }
      active.push([o,o.material,o.layers.mask]);o.material=labels.get(o);o.layers.enable(4);
    });
    if(!active.length)return false;
    const mask=camera.layers.mask;
    try{
      fibre.setSize(size.x*(aa?2:1),size.y*(aa?2:1));camera.layers.set(4);
      renderer.setRenderTarget(fibre); renderer.render(scene,camera);
    }finally{
      camera.layers.mask=mask;
      for(const [o,m,l] of active){o.material=m;o.layers.mask=l;}
    }
    return true;
  }
  const size=new T.Vector2(), texel=new T.Vector2();
  const paper=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,blending:T.NoBlending,toneMapped:false,
    uniforms:{seamAA:{value:0},detail:{value:0},lockId:{value:fibre.texture},lockZ:{value:fibre.depthTexture},clean:{value:0},layered:{value:0},fine:{value:0},see:{value:0},dataMap:{value:under.texture},detailDepth:{value:under.depthTexture},colorMap:{value:target.texture},depthMap:{value:target.depthTexture},pixel:{value:texel},weight:{value:1}},
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D colorMap,depthMap,dataMap,detailDepth;uniform float see,fine,layered,clean;
      uniform vec2 pixel;
      uniform float weight,detail,seamAA; uniform sampler2D lockId,lockZ;
      varying vec2 st;
      // Sample subpixel coverage of a boundary in the visible, skinned lock labels.
      // The two sets of normals, albedo texels and line widths remain independent.
      vec2 contour(){
        
        float center=texture2D(lockId,st+pixel*vec2(.25)).r;
        float present=0.,same=0.;
        for(int i=-2;i<=3;i++){
          for(int j=-2;j<=3;j++){
            vec2 delta=.5*(vec2(float(i),float(j))-.5);
            float id=texture2D(lockId,st+pixel*delta).r;
            same+=step(.0019,abs(id-center));
            present+=step(.0019,id);
          }
        }
        float mass=min(same,36.-same)/18.;
        float cover=min(present,36.-present)/18.;
        // Strip intersections have equal depths. Avoid contouring an internal crossing.
        vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
        vec2 uv=st+.25*pixel;
        float l=texture2D(lockZ,uv-1.5*dx).r, r=texture2D(lockZ,uv+1.5*dx).r;
        float t=texture2D(lockZ,uv-1.5*dy).r, b=texture2D(lockZ,uv+1.5*dy).r;
        float deep=max(abs(l-r),abs(t-b))*15.99;
        float strength=.064+.936*smoothstep(.00078,.00265,deep);
        return vec2(smoothstep(.03,1.,mass)*strength,smoothstep(.03,1.,cover));
      }
      float border(float center,float z,vec2 offset){
        float n=texture2D(lockId,st+offset).r;
        float gap=(texture2D(lockZ,st+offset).r-z)*15.99;
        return step(.0019,abs(center-n))*(.033+.967*smoothstep(.00004,.0029,gap));
      }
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
        if(fine>.5){
           float skin=smoothstep(.009,.068,rgb.r-rgb.b)*smoothstep(.62,.87,rgb.r);
           float shade=1.-smoothstep(.006,.021,across);
           ink*=1.-skin*shade*.99;
           // At grazing angles only the front surface receives the line.
           float fringe=smoothstep(.06,.18,rgb.b-rgb.r);
           tint=mix(tint,vec3(.064,.047,.18),fringe*.56);
           if(layered>.5){
             float cool=smoothstep(.008,.092,rgb.b-rgb.r);
             if(see>.5 && (texture2D(detailDepth,st).r-z)*15.99<.00009)cool=0.;
             float cut=smoothstep(.00047,.0036,across)*smoothstep(.0001,.0018,deepest);
             float line=max(ink,cut*.85);
             ink=mix(ink,min(1.,line*1.52),cool);
             tint=mix(tint,vec3(.047,.049,.178)+rgb*.045,.86*cool);
           }
           tint=mix(tint,vec3(.14,.034,.039),skin*.85);
           ink=mix(ink,min(1.,ink*1.4),skin*smoothstep(.016,.04,deepest));
        }
        vec2 aa=vec2(0.);
        if(seamAA>.5){
          aa=contour();
          ink*=1.-.80*smoothstep(0.,.35,aa.x+aa.y);
        }
        rgb=mix(rgb,min(rgb,tint),ink*weight);
        if(see>.5){
          vec4 inFace=texture2D(dataMap,st);
          float gap=(texture2D(detailDepth,st).r-z)*15.99;
          float pearly=smoothstep(.013,.075,color.b-color.g)*smoothstep(.16,.49,color.b);
          float core=1.-smoothstep(.13,.56,inFace.g);
          float pass=smoothstep(.0004,.0025,gap)*(1.-smoothstep(.013,.023,gap));
          rgb=mix(rgb,inFace.rgb,pass*pearly*inFace.a*core*mix(.42,.245,clean));
        }
        if(seamAA>.5){
          vec3 indigo=vec3(.061,.048,.184)+rgb*.06;
          rgb=mix(rgb,min(rgb,indigo),max(aa.x*.52,aa.y*.675));
          if(texture2D(lockId,st).g>.5){
            // Sample inside the skinned facial contour only. No projected drawing or art texture.
            vec2 f=vec2(.85,0.)*pixel.x;
            vec2 g=vec2(0.,.85)*pixel.y;
            float missing=4.-texture2D(lockId,st-f).g-texture2D(lockId,st+f).g-texture2D(lockId,st-g).g-texture2D(lockId,st+g).g;
            rgb=mix(rgb,min(rgb,vec3(.153,.057,.069)),smoothstep(.1,1.6,missing)*.73);
          }
        }else if(detail>.5){
          float id=texture2D(lockId,st).r;
          float hZ=texture2D(lockZ,st).r;
          if(id>.001 && (hZ-z)*15.99<.00010){
            float x=border(id,hZ,dx)+border(id,hZ,-dx);
            float y=border(id,hZ,dy)+border(id,hZ,-dy);
            float q=border(id,hZ,dx+dy)+border(id,hZ,dx-dy)+border(id,hZ,dy-dx)+border(id,hZ,-dx-dy);
            float a=min(1.,.307*(x+y)+.215*q);
            vec3 indigo=vec3(.052,.046,.182)+rgb*.041;
            rgb=mix(rgb,min(rgb,indigo),a*.93*(1.-.46*ink));
          }
        }
        gl_FragColor=vec4(rgb,color.a);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=color.a;
      }`
  }));
  paper.frustumCulled=false;
  return (scene,camera,veil=false,isNew=true,layered=false,clean=false,stable=false)=>{
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x,size.y);
    texel.set(1/size.x,1/size.y);
    const aa=clean&&stable&&size.x*size.y<3300000&&Math.max(size.x,size.y)*2<=renderer.capabilities.maxTextureSize;
    paper.material.uniforms.detail.value=clean&&boundaries(scene,camera,aa)?1:0;
    paper.material.uniforms.seamAA.value=aa?1:0;
    paper.material.uniforms.weight.value=Math.min(.89,.66+.053*camera.zoom);
    paper.material.uniforms.clean.value=clean?1:0;
    paper.material.uniforms.layered.value=layered?1:0;
    paper.material.uniforms.fine.value=isNew?1:0;
    paper.material.uniforms.see.value=veil?1:0;
    if(veil){
      const mask=camera.layers.mask;
      under.setSize(size.x,size.y);camera.layers.set(clean?3:2);
      renderer.setRenderTarget(under);renderer.render(scene,camera);camera.layers.mask=mask;
    }
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    renderer.setRenderTarget(null);renderer.render(paper,camera);
  };
}


export function illuminate(scene){
scene.add(new T.HemisphereLight(0xf1f6ff,0xe8dce0,1.03));
  function light(c,w,x,y,z){const l=new T.DirectionalLight(c,w);l.position.set(x,y,z);scene.add(l)}
  light(0xfff7ef,1.84,-2,3,3.4);light(0xcbd7ff,.66,2,1,2);light(0xd9e2ff,2,1,3,-2);
}
export function pose(eyes,yaw,elevation=0){
  const step=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
  const a=Math.abs(yaw),p=step(a/30)*(1-step((a-30)/42)),q=step((a-51)/39)*(1-step((a-100)/45));
  for(const o of eyes){
    const ids=o.morphTargetDictionary,w=o.morphTargetInfluences;
    if(ids.YawPlus!==undefined){w[ids.YawPlus]=yaw>=0?p:0;w[ids.YawMinus]=yaw<0?p:0;}
    if(ids.Profile!==undefined)w[ids.Profile]=q;
    if(ids.Down!==undefined)w[ids.Down]=step(elevation/19)*(1-step((a-51)/35));
    if(ids.Up!==undefined)w[ids.Up]=step(-elevation/18)*(1-step((a-51)/35));
    if(ids.TurnPlus!==undefined){
       const t=step((a-27)/22)*(1-step((a-49)/33));
       w[ids.TurnPlus]=yaw>=0?t:0;w[ids.TurnMinus]=yaw<0?t:0;
    }
  }
}
export const poses={ waist:[-7,8],seam:[-47,4],rightHigh:[-32,26],flank:[-72,0],offset:[33,7],lift:[0,-18],under:[-28,-19],
 report:[156.5,-59.4],rimA:[143,-60],rimB:[163,-60],rimC:[153,-67],rimD:[153,-53],underArm:[150,-49],lowSide:[138,-41],lowRear:[155,-35],lowDeep:[164,-55],drift:[18,0],farTurn:[-153,0],elbow:[138,0],elbowUp:[138,-12],elbowDown:[138,16],lookside:[77,0],backHigh:[164,23],backLow:[173,-20],nearBack:[168,0],pastBack:[-165,0],reverse120:[120,0],undertilt:[52,-19],sixty:[60,0], mid:[-30,15],diveR:[-38,62],diveL:[38,62],peak:[0,81],above52:[0,52],other:[-90,0],minus30:[-30,0],minus45:[-45,0],minus60:[-60,0],minus72:[-72,0],above:[0,36],over:[0,68],highL:[45,37],highR:[-45,37],away:[147,0],awayR:[-147,0],yaw15:[15,0],yaw24:[24,0],yaw35:[35,0],yaw52:[52,0],yaw72:[72,0],yawMinus21:[-21,0],yawMinus43:[-43,0],front:[0,0,0,263,120/524,25],quarter:[30,0,-4,223.5,120/522,21.5],left:[90,0,0,250,120/509,35],
 check:[45,0],top:[24,18],reverse:[-35,0],lower:[-26,-12],side:[62,0],level:[30,0],back:[180,0]
};
export function frame(camera,angle,part,aspect){
  let [yaw,pitch,roll=0,cx=259.5,q=120/524,y0=25]=poses[angle],a=yaw*Math.PI/180,h=pitch*Math.PI/180;
  if(['full','bust','collar','lowerBody','belt','uniform'].includes(part))roll=0;
  const axis=new T.Vector3(Math.sin(a)*Math.cos(h),Math.sin(h),Math.cos(a)*Math.cos(h));
  const right=new T.Vector3(Math.cos(a),0,-Math.sin(a)),up=axis.clone().cross(right);
  right.applyAxisAngle(axis,roll*Math.PI/180);up.applyAxisAngle(axis,roll*Math.PI/180);
  let centre=new T.Vector3(0,(985-14)/971,0).addScaledVector(right,(259.5-cx)*q/971).addScaledVector(up,(y0-309.5)*q/971);
  let height=620*q/971;
  if(!poses[angle][2]&&angle!=='front'&&angle!=='left'){
    centre.set(0,(985-79+9*Math.sin(h))/971,.006);
    height=151/971;
  }
  if(part==='collar'||part==='look'){centre.set(.01,part==='look'?.816:.762,0);height=part==='look'?.384:.265}
  if(part==='eyes'){centre.addScaledVector(up,-.009);height=.078;}
  if(part==='fall'){centre.set(0,.655,-.05);height=.751}
  if(part==='whole'){centre.set(0,.50,0);height=1.09}
  if(['full','bust','uniform','belt','lowerBody'].includes(part)){let [cy,sz]=({full:[473.5,1024],bust:[776,347],uniform:[692,536],belt:[540,350],lowerBody:[217,475]})[part];centre.set(0,cy/971,0);height=sz/971;}
  if(part==='hem'){centre.set(107/971,(985-351)/971,-66/971);height=263/971}
  if(part==='hem'&&angle==='report'){height=224/971;centre.addScaledVector(right,-3.45/971).addScaledVector(up,-22.6/971)}
  if(part==='bend'){centre.set(113/971,(985-303)/971,-54/971);height=244/971}
  if(part==='lining'){centre.set(116/971,(985-383)/971,-65/971);height=218/971}
  if(part==='mantle'||part==='pin'){
    const detail=part==='pin';
    const centerX=detail?87:90, depth=detail?13:30;
    const high=detail?226:336;
    centre.set(centerX/971,(985-high)/971,-depth/971);
    height=(detail?170:432)/971;
  }
  if(part==='waist'){centre.set(-3/971,(985-403)/971,47/971);height=164/971}
  if(part==='shoulder'){centre.set(-56/971,(985-213)/971,33/971);height=158/971}
  if(part==='torso'){centre.set(0,(985-321)/971,43/971);height=389/971}
  if(part==='jewel'){centre.set(45/971,(985-243)/971,54/971);height=151/971}
  if(part==='hardware'){centre.set(0,(985-434)/971,45/971);height=247/971}
  if(part==='pinch'){centre.set(-27/971,(985-417)/971,73/971);height=87/971}
  const factor=part==='full'?Math.max(1,.4218/aspect):Math.max(1,(part==='pin'?1.14:.83)/aspect);height*=factor;
  camera.zoom=1;camera.position.copy(centre).addScaledVector(axis,3);camera.up.copy(up);
  Object.assign(camera,{left:-height*aspect/2,right:height*aspect/2,top:height/2,bottom:-height/2});
  camera.lookAt(centre);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);return centre;
}
export function layers(model,part){
  const hair=['flow','coif','bangs'];
  model.traverse(o=>{
    const p=o.userData.part;
    if(!p)return;
    if(part==='clear'||part==='eyes')o.visible=p==='head';
    else if(part==='locks')o.visible=hair.includes(p);
    else if(part==='collar')o.visible=!hair.includes(p)&&p!=='head';
    else if(part==='fringe')o.visible=p==='head'||p==='bangs';
    else o.visible=p!=='base'&&p!=='cut';
  })
}




