/* 主画布白模。独立于提交和历史，按资产路径共享顶点，按视图批量更新实例。 */
(function(){
  'use strict';
  const quality=$('whiteQuality'),controls=$('soloControls'),status=$('whiteStatus');
  const viewports=[plan,model,white],scope='ll59-white-quality-1';
  const labels={proxy:'包围体',detail:'高精白模',compare:'双模对照'};
  const mode=()=>document.querySelector('#modes .on').dataset.mode;
  const currentZ=()=>cam.modelZ??($('level').value==='1'?170:350);
  let expanded='',savedButton,renderer,failed=false;
  const expandIcon='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 8V2h6m4 0h6v6m0 4v6h-6m-4 0H2v-6"/></svg>';
  function layout(){
    const q=quality.value,m=mode();
    const keep={plan:m!=='model',model:m!=='plan'&&q!=='detail',white:m!=='plan'&&q!=='proxy'};
    for(const v of viewports)v.parentElement.hidden=expanded?v.id!==expanded:!keep[v.id];
    quality.toggleAttribute('data-fine',q!=='proxy');
    quality.title='三维白盒精度 · '+labels[q];
    controls.hidden=!expanded;
    for(const b of controls.querySelectorAll('[data-solo]'))b.setAttribute('aria-pressed',String(b.dataset.solo===expanded));
    for(const b of $('modes').children)b.setAttribute('aria-pressed',String(b.dataset.mode===m));
    window.LayoutWorkspace?.views();
    paint();
  }
  function solo(id){
    if(!expanded)savedButton=document.querySelector('[data-expand="'+id+'"]');
    expanded=id;
    if(id)document.body.dataset.solo=id;
    else delete document.body.dataset.solo;
    layout();
    if(id)controls.querySelector('[data-solo="'+id+'"]').focus({preventScroll:true});
    else savedButton?.focus({preventScroll:true});
  }
  quality.onchange=()=>{
    try{localStorage.setItem(scope,quality.value);}catch(_){}
    if(mode()==='plan')document.querySelector('#modes [data-mode=both]').click();
    else layout();
  };
  for(const b of document.querySelectorAll('[data-expand]')){
    b.innerHTML=expandIcon;
    b.onclick=()=>solo(b.dataset.expand);
  }
  for(const b of controls.querySelectorAll('[data-solo]'))b.onclick=()=>solo(b.dataset.solo);
  $('soloRestore').onclick=()=>solo('');
  $('soloFit').onclick=fit;
  window.addEventListener('keydown',e=>{
    if(!expanded||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'&&!drag){e.preventDefault();e.stopPropagation();solo('');}
    if(e.altKey&&['1','2','3'].includes(e.key))solo('');
  },true);
  // 地块仅作为视图底座。用对象身份区分地块与草案 ID，避免参与选集、保存和资产导出。
  let pads=[],sourceLots,sourceBuildings,chosen;
  const enterLot=$('lotAction');
  const inside=(lot,p)=>{
    if(shaped(lot))return touches(lot,p);
    const [x,y]=local(lot,p);
    return Math.abs(x)<=lot.sizeCm[0]/2&&Math.abs(y)<=lot.sizeCm[1]/2;
  };
  function lots(){
    if(window.BlockPlanner?.active)return [];
    const editing=window.ParcelEditor?.active;
    const list=(editing?ParcelEditor.review():window.StreetCanvas?.active?StreetCanvas.review():
      window.TerrainEditor?.active?TerrainEditor.review():draft.streetReview)?.lots,buildings=editing?null:window.CityEditor?.list();
    if(list!==sourceLots||buildings!==sourceBuildings){
      sourceLots=list;sourceBuildings=buildings;
      pads=[];
      const assigned=new Set(buildings?.map(b=>b.cityLotId));
      for(const [i,lot] of (list||[]).entries()){
        if(!editing&&lot.buildingId&&assigned.has(lot.id))continue;
        if(!lot.positionCm||!lot.sizeCm)continue;
        const pad={...lot,id:lot,kind:'box',role:'lot',positionCm:[lot.positionCm[0],lot.positionCm[1],(lot.positionCm[2]||0)+(lot.terrace?.levelCm!=null?.25:-2)],
          sizeCm:[lot.sizeCm[0],lot.sizeCm[1],1],lotNumber:String(i+1).padStart(2,'0')};
        // 地籍多边形是世界坐标。转换一次，平面、轴测、深度拾取共享同一底环。
        // 旧版内接框仅作拾取定位，沿地界建楼按 polygonCm 计算。
        const ring=lot.polygonCm;
        if(Array.isArray(ring)&&ring.length>=3&&ring.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]))){
          pad.kind='lot';
          pad.planFootprintsCm=[openRing(ring).map(p=>local(pad,p))];
        }
        if(!buildings?.some(b=>b.cityLotId===lot.id||inside(pad,b.positionCm)))pads.push(pad);
      }
      if(chosen&&!pads.some(v=>v.id===chosen))clearLot();
    }
    return pads;
  }
  function clearLot(){if(chosen){chosen=null;enterLot.hidden=true;window.LayoutWorkspace?.sync();paint();}}
  function isLot(id){return window.ParcelEditor?.active?ParcelEditor.isLot(id):window.StreetCanvas?.active?!!id&&id===StreetCanvas.selectedLot():!!chosen&&id===chosen;}
  function canPick(e){return tool==='pick'&&!pending&&e.button===0&&!e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey;}
  function lotAt(p,e){return canPick(e)?lots().find(v=>inside(v,p))?.id:null;}
  const outlines=new WeakMap();
  function lotOutline(lot){
    if(!outlines.has(lot)){
      let ring;
      try{
        const b=CityRecipe.createOnLot('city/outline',lot);
        ring=CityRecipe.polygons(b)[0]?.points;
      }catch(_){ring=null;}
      outlines.set(lot,ring);
    }
    return outlines.get(lot);
  }
  function lotLabel(lot){
    const number=lots().find(p=>p.id===lot)?.lotNumber;
    const area=lot.areaM2??lot.sizeCm[0]*lot.sizeCm[1]/1e4;
    return (number?number+' 号地块 · ':'')+area.toFixed(1)+' m²';
  }
  function pickLot(lot,e){
    if(!canPick(e)||!lots().some(v=>v.id===lot))return;
    if(selection.length)select([]);
    chosen=lot;
    enterLot.textContent='＋ 在此建楼　'+lotLabel(lot);
    enterLot.title=lot.id+' · 双击地块或点击这里进入建筑详情';
    enterLot.hidden=false;window.LayoutWorkspace?.sync();paint();
  }
  function openLot(){
    if(chosen&&tool==='pick'&&!pending&&lots().some(v=>v.id===chosen)){
      if(!window.CityEditor?.openLot)return note('建筑编辑器未就绪，请刷新页面。',true);
      CityEditor.openLot(chosen);
    }
  }
  enterLot.onclick=openLot;
  for(const canvas of viewports)canvas.addEventListener('dblclick',e=>{
    if(chosen&&canPick(e)){e.stopImmediatePropagation();openLot();}
  },true);
  function orbit(canvas){
    let start;
    canvas.onpointerdown=e=>{
      if(!e.isPrimary)return;
      start={x:e.clientX,y:e.clientY,dx:0,dy:0,pan:e.shiftKey&&!window.ParcelEditor?.active||e.button!==0};
      canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onpointermove=e=>{
      if(!start||!canvas.hasPointerCapture(e.pointerId))return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(Math.hypot(dx,dy)<=3&&!start.drag)return;
      start.drag=true;
      const mx=dx-start.dx,my=dy-start.dy;
      start.dx=dx;start.dy=dy;
      if(start.pan){
        const scale=.79*cam.scale*cam.zoom;
        const s=Math.sin(cam.az),c=Math.cos(cam.az),u=-mx/scale,v=my*Math.sin(cam.tilt)/scale;
        cam.x+=c*u+s*v;cam.y+=-s*u+c*v;cam.modelZ=currentZ()+my*Math.cos(cam.tilt)/scale;
        manualView=true;paint();
      }else{
        cam.az+=mx*.012;cam.tilt=clamp(cam.tilt+my*.01,.08,1.52);
        paint('model');
      }
    };
    canvas.onpointercancel=canvas.onlostpointercapture=()=>{canvas.style.cursor='grab';start=null;};
    canvas.onpointerup=e=>{
      const click=start&&!start.drag&&!start.pan&&e.button===0&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<=3;
      start=null;canvas.style.cursor='grab';
      if(!click)return;
      const id=canvas===white?renderer?.pick(e.offsetX,e.offsetY):
        modelView([2*e.offsetX/model.clientWidth-1,1-2*e.offsetY/model.clientHeight]);
      if(window.BlockPlanner?.active)return BlockPlanner.pickId(id,e);
      if(window.StreetCanvas?.active)return StreetCanvas.pick(id);
      if(window.ParcelEditor?.active)return ParcelEditor.pick(id,e);
      if(id&&typeof id==='object')return pickLot(id,e);
      if(!window.CityEditor?.pick(id,e))select(id?[id]:[]);
    };
    canvas.onwheel=e=>{
      e.preventDefault();manualView=true;
      cam.zoom=clamp(cam.zoom*Math.exp(-e.deltaY*.001),Math.min(cam.zoom,.1),Math.max(cam.zoom,240));
      paint('model');
    };
  }
  orbit(model);orbit(white);
  white.addEventListener('dblclick',e=>{
    if(e.button||tool!=='pick'||pending||e.shiftKey||e.altKey)return;
    const c=current();
    if(c?.kind==='city_kit')return FacadeEditor.open(c);
    const b=CityEditor.list().find(x=>x.ids.includes(selection[0]));
    if(b)CityEditor.openByAnchor(b.anchorId);
  });

  // 点选与轮廓共用一张深度目标。R 是灰度，GB 编码构件索引，A 标记普通、空地或选中。
  const vertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec4 local;
    layout(location=1) in vec4 offset;
    layout(location=2) in vec4 sizeAndId;
    layout(location=3) in vec2 flags;
    uniform vec3 center;
    uniform mat3 project;
    out vec3 P;
    flat out float tone;
    flat out vec3 id;
    void main(){
      vec3 p=local.xyz*sizeAndId.xyz;
      float c=cos(offset.w),s=sin(offset.w);
      P=vec3(c*p.x-s*p.y,c*p.y+s*p.x,p.z)+offset.xyz;
      tone=local.w*flags.x;
      id=vec3(mod(sizeAndId.w,256.)/255.,floor(sizeAndId.w/256.)/255.,flags.y);
      gl_Position=vec4(project*(P-center),1.);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    precision highp sampler2DShadow;
    uniform sampler2DShadow shadows;
    uniform vec3 sunCenter, sunDir;
    uniform mat3 sun;
    uniform float bias;
    in vec3 P;
    flat in float tone;
    flat in vec3 id;
    out vec4 color;
    void main(){
      vec3 N=normalize(cross(dFdx(P),dFdy(P)));
      float facing=dot(N,sunDir);
      vec3 q=.5+.5*(sun*(P-sunCenter));
      float lit=0.;
      if(facing>0.){
        q.z-=bias*.08;
        vec2 stepUV=vec2(.65)/vec2(textureSize(shadows,0));
        for(int i=0;i<4;i++)lit+=.25*texture(shadows,q+vec3((vec2(i%2,i/2)*2.-1.)*stepUV,0.));
      }
      float sky=.625+.145*N.z+.035*N.x+.055*N.y;
      float light=sky+(.055+.166*max(0.,facing))*lit;
      if(abs(id.z*255.-50.)<.4){
        vec3 axes=abs(N);
        vec2 q=(axes.z>max(axes.x,axes.y)?P.xy:axes.x>axes.y?P.yz:P.xz)/100.;
        vec2 fw=max(fwidth(q),vec2(.0001));
        vec2 d=abs(fract(q+.5)-.5)/fw;
        light*=1.-.31*(1.-smoothstep(.05,1.,min(d.x,d.y)))*(1.-smoothstep(.15,.3,max(fw.x,fw.y)));
      }
      color=vec4(tone*light,id);
    }`;
  const screen=`#version 300 es
    out vec2 uv;
    void main(){
      uv=vec2((gl_VertexID==1)?2.:0.,(gl_VertexID==2)?2.:0.);
      gl_Position=vec4(uv*2.-1.,0.,1.);
    }`;
  const finish=`#version 300 es
    precision highp float;
    precision highp sampler2D;
    uniform sampler2D scene, depths;
    uniform vec2 px;
    uniform float extent,pixelCm;
    uniform mat3 basis;
    uniform vec3 center;
    in vec2 uv;
    out vec4 color;
    void main(){
      vec4 v=texture(scene,uv);
      float z=texture(depths,uv).x;
      if(z>=1.){
        vec3 p=center+basis*vec3(uv*2.-1.,0.);
        vec2 at=p.xy-(p.z+30.)*basis[2].xy/basis[2].z;
        float spacing=100.*max(1.,exp2(ceil(log2(16.*pixelCm/100.))));
        vec2 q=at/spacing;
        vec2 a=abs(fract(q+.5)-.5)/max(fwidth(q),vec2(1.e-6));
        float line=1.-smoothstep(.1,1.,min(a.x,a.y));
        color=vec4(mix(vec3(.922,.933,.941),vec3(.83,.852,.868),uv.y)-line*.047,1.);
        return;
      }
      float ao=0.,dark=0.,edge=0.,parcel=0.;
      float selected=step(.5,v.a);
      for(int i=0;i<8;i++){
        float angle=float(i)*.78539816;
        vec2 dir=vec2(cos(angle),sin(angle))*px;
        float k=(i%2==0)?1.:4.;
        float delta=(z-texture(depths,uv+dir*k).x)*2.*extent/pixelCm/k;
        ao+=smoothstep(1.8,8.,delta)*(1.-smoothstep(18.,140.,delta));
        if(i%2==0){
          dark+=smoothstep(3.,12.,abs(delta));
          vec4 neighbor=texture(scene,uv+dir);
          edge=max(edge,abs(step(.5,neighbor.a)-selected));
          if(v.a>.1&&v.a<.5&&any(notEqual(neighbor.gb,v.gb)))parcel=1.;
        }
      }
      float brightness=v.r*(1.-.044*ao-.055*dark-.16*parcel);
      vec3 gray=vec3(brightness)+vec3(-.014,.002,.018)*(1.-brightness);
      int style=int(v.a*255.+.5);
      if(style==20)gray=vec3(min(1.,brightness*1.09));
      if(style>=30&&style<=34)gray*=style==30?1.:style==31?.86:style==32?.76:style==33?.68:.90;
      if(style>=40&&style<=44){
        vec3 tint=style==40?vec3(.91,.93,.94):style==41?vec3(.52,.73,.87):style==42?vec3(.95,.67,.38):
          style==43?vec3(.51,.56,.60):vec3(.57,.78,.70);
        gray=tint*brightness;
      }
      vec3 gold=vec3(1.,.861,.08)*(.42+.66*brightness);
      color=vec4(mix(mix(gray,gold,selected*.85),vec3(.9,.61,.01),edge),1.);
    }`;
  function program(g,vs,fs){
    const p=g.createProgram();
    for(const [type,code] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
      const shader=g.createShader(type);
      g.shaderSource(shader,code);g.compileShader(shader);
      if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
      g.attachShader(p,shader);g.deleteShader(shader);
    }
    g.linkProgram(p);
    if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
    const params={};
    for(let i=0;i<g.getProgramParameter(p,g.ACTIVE_UNIFORMS);i++){
      const n=g.getActiveUniform(p,i).name;
      params[n]=g.getUniformLocation(p,n);
    }
    return {program:p,...params};
  }

  const square=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const shapes={
    box:square,wedge:[square[0],square[1],square[3]],
    quarter:[square[0],...Array.from({length:17},(_,i)=>[Math.cos(i*Math.PI/32)-.5,Math.sin(i*Math.PI/32)-.5])],
    pillar:Array.from({length:32},(_,i)=>[.5*Math.cos(i*Math.PI/16),.5*Math.sin(i*Math.PI/16)])
  };
  function prism(ring,z=-.5,height=1,out=[],outer,concave=false){
    const base=ring.map(([x,y,v])=>[x,y,z===null?v:z,1]),top=base.map(([x,y,v])=>[x,y,v+height,1]);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length;
      if(!outer||outer[i])out.push(...base[i],...base[j],...top[j],...top[j],...top[i],...base[i]);
      if(!concave&&i>0&&j!==0)out.push(...base[0],...base[i],...base[j],...top[0],...top[j],...top[i]);
    }
    if(concave)for(const [i,j,k] of SiteTerrain.triangles(ring))out.push(...base[i],...base[j],...base[k],...top[i],...top[k],...top[j]);
    return out;
  }
  const meshes=new Map(),context=new WeakSet();
  // 复用 ArtSource/City/district.py 的树池、树干与五组树冠截面，在白模中按母件原点实例化。
  function parkTree(){
    const out=prism([[-76,-76],[76,-76],[76,76],[-76,76]],0,22);
    function circle(n,x,y,r){
      return Array.from({length:n},(_,i)=>[x+r*Math.cos(2*Math.PI*i/n),y+r*Math.sin(2*Math.PI*i/n)]);
    }
    prism(circle(16,0,0,17),22,360,out);
    for(const [x,y,z,r] of [[0,0,443,160],[-42,-38,516,112],[46,35,532,108],[28,-52,410,96],[-58,30,389,94]]){
      let prev;
      for(const [h,w] of [[-1,.22],[-.65,.8],[-.1,1],[.48,.92],[.85,.57],[1,.16]]){
        const ring=circle(12,x,y,w*r).map(p=>[...p,z+h*r,.82]);
        for(let i=0;i<12;i++){
          const j=(i+1)%12;
          if(prev)out.push(...prev[i],...prev[j],...ring[j],...ring[j],...ring[i],...prev[i]);
          if(i>0&&j&&Math.abs(h)===1)out.push(...ring[0],...ring[h>0?i:j],...ring[h>0?j:i]);
        }
        prev=ring;
      }
    }
    return out;
  }
  const pathOf=c=>c.assetPath||c.meshPath;
  const grayByRole={lot:.93,terrace:.73,road:.70,walk:.86,bike:.79,curb:.92,fixture:.8};
  let kit,fetching;
  function script(name,file){
    if(window[name])return Promise.resolve(window[name]);
    return new Promise((resolve,reject)=>{
      const node=document.createElement('script');
      node.src='Scripts/LevelControl/Web/'+file;
      node.onload=()=>resolve(window[name]);
      node.onerror=()=>reject(Error('无法读取 '+file));
      document.head.append(node);
    });
  }
  async function reserve(unseen,wantKit,details){
    for(const ref of details.values()){
      try{await CityDetail.load(ref);}catch(e){note('精模无法读取，保留定位框。'+e.message,true);}
    }
    if(wantKit)kit=await CityPBR.load();
    if(!unseen.size)return;
    const originals=await script('CityOriginal','city_original.js');
    let more=[...unseen.values()].filter(c=>!originals.has(pathOf(c)));
    const add=async(api,items)=>{
      const batch=await api.load(items);
      for(const c of items){
        const mesh=batch.get(c.id);
        if(mesh&&api===window.CityContext)context.add(mesh);
        meshes.set(pathOf(c),mesh||null);
      }
    };
    await add(originals,[...unseen.values()].filter(c=>originals.has(pathOf(c))));
    if(more.some(c=>pathOf(c)?.startsWith('/Game/AI_layout/RainLibrary/'))){
      const lib=await script('RainLibraryGeometry','rain_library_mesh.js');
      await add(lib,more.filter(c=>lib.has(pathOf(c))));
      more=more.filter(c=>!lib.has(pathOf(c)));
    }
    if(more.some(c=>pathOf(c)?.includes('/StreetProps'))){
      const props=await script('StreetPropsGeometry','street_props_mesh.js');
      await add(props,more.filter(c=>props.has(pathOf(c))));
      more=more.filter(c=>!props.has(pathOf(c)));
    }
    if(more.some(c=>pathOf(c)?.startsWith('/Game/AI_layout/Aurelle/'))){
      const lib=await script('Aurelle','aurelle.js');
      await add(lib,more.filter(c=>lib.has(pathOf(c))));
      more=more.filter(c=>!lib.has(pathOf(c)));
    }
    if(more.some(c=>pathOf(c)?.startsWith('/Game/AI_layout/GardenWuchang/'))){
      const lib=await script('GardenWuchang','garden_wuchang.js');
      await lib.ready;
      await add(lib,more.filter(c=>lib.has(pathOf(c))));
      more=more.filter(c=>!lib.has(pathOf(c)));
    }
    if(more.length)await add(await script('CityContext','city_context.js'),more);
  }
  function vertices(mesh){
    const pos=mesh.positions,verts=new Float32Array(pos.length/3*4);
    const shades=context.has(mesh)?[1,.70,.86]:[1,1,.76];
    for(let i=0,j=0;i<pos.length;i+=3,j+=4){
      verts[j]=pos[i];verts[j+1]=pos[i+1];verts[j+2]=pos[i+2];
      verts[j+3]=shades[mesh.roles[Math.floor(i/9)]]??1;
    }
    return verts;
  }
  function kitVertices(id){
    const [start,end]=kit.parts[id],arr=kit.mesh,out=[];
    for(let i=start;i<end;i+=9)out.push(arr[i],arr[i+1],arr[i+2],arr[i+8]===2 ? .76:1);
    return out;
  }
  // 保留构件 ID，复用母件顶点，白模不写材质、草案或撤销栈。
  function assemble(items,ground){
    const selected=new Set(selection),batches=new Map(),ids=[null];
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity);
    let fallback=0;
    if(ground){
      const {x,y,lo:bottom,hi:top,n,m,d}=ground;
      lo.splice(0,3,x,y,bottom);hi.splice(0,3,x+(n-1)*d,y+(m-1)*d,top);
      batches.set(ground,{instances:[0,0,0,0,1,1,1,0,1,0],build:()=>SiteTerrain.grid(ground,ground.stride||1)});
    }
    for(const item of items){
      const id=ids.push(item.levelHost||item.id)-1,picked=(selected.has(item.id)||isLot(item.id))?1:(item.role==='lot'? .25:0);
      const angle=rad(item.yawDegrees||0);
      let pigment=0;
      function add(key,p,rotation,s,tone=1,build=()=>prism(shapes[key])){
        if(!batches.has(key))batches.set(key,{build,instances:[]});
        batches.get(key).instances.push(...p,rotation,...s,id,tone,picked||(window.LevelStyle?.pigment(item)||pigment)/255);
      }
      if(item.kind==='line'){
        const [x,y,z]=item.a,[u,v,w]=item.b;
        add('box',[(x+u)/2,(y+v)/2,(z+w)/2],Math.atan2(v-y,u-x),[Math.hypot(u-x,v-y),5,5],.6);
        for(let i=0;i<3;i++){
          lo[i]=Math.min(lo[i],item.a[i],item.b[i]);
          hi[i]=Math.max(hi[i],item.a[i],item.b[i]);
        }
        continue;
      }
      const pos=point(item),dims=size(item),radius=.5*Math.hypot(dims[0],dims[1]);
      const b=boxes(item);
      for(let i=0;i<3;i++){
        lo[i]=Math.min(lo[i],pos[i]-(i===2?0:radius));
        hi[i]=Math.max(hi[i],pos[i]+(i===2?dims[2]:radius));
      }
      const surface=ground&&SiteTerrain.surface(ground,item,b);
      if(surface){
        add(surface,[0,0,0],0,[1,1,1],grayByRole[item.role]||1,()=>{
          const out=[];
          for(const piece of surface)prism(piece.ring,null,piece.s[2],out,piece.outer);
          return out;
        });
        continue;
      }
      // 圆弧及斜交路口的大量直角三角补面共享一个楔形母件。
      if(item.generatedBy==='street'&&item.planFootprintsCm?.length===1&&item.planFootprintsCm[0].length===3&&
        shapes.wedge.every(([x,y],i)=>Math.hypot(item.planFootprintsCm[0][i][0]-x*dims[0],
                                                   item.planFootprintsCm[0][i][1]-y*dims[1])<.001)){
        add('wedge',world(item,0,0,dims[2]/2),angle,dims,grayByRole[item.role]||1);
        continue;
      }
      if(item.streetPart==='parkTree'){
        add('city/parkTree',world(item,0,0,0),angle,[1,1,1],1,parkTree);
        continue;
      }
      if(item.kind==='asset_mesh'&&!(item.generatedBy==='street'&&b[0]?.ring)){
        const key=pathOf(item),mesh=meshes.get(key);
        if(mesh&&item.sourceSizeCm){
          const s=dims.map((d,i)=>d/item.sourceSizeCm[i]);
          if(item.mirrorX)s[0]*=-1;
          if(item.finishPitch){
            const a=rad(item.finishPitch),sn=Math.sin(a),cs=Math.cos(a);
            add(key+'/'+s.join('/')+'/'+a,world(item,0,0,dims[2]/2),angle,[1,1,1],1,()=>{
              const v=vertices(mesh);
              for(let i=0;i<v.length;i+=4){
                const x=v[i]*s[0],z=v[i+2]*s[2];
                v[i]=cs*x-sn*z;v[i+1]*=s[1];v[i+2]=sn*x+cs*z;
              }
              return v;
            });
          }else add(key,world(item,0,0,dims[2]/2),angle,s,1,()=>vertices(mesh));
          continue;
        }
        fallback++;
      }
      if(item.kind==='city_kit'&&kit){
        const assembly=CityKitLayout.solve(item.cityKit.sequence);
        for(const part of assembly.placements){
          const [x,y,z]=part.xyz;
          const p=world(item,x-assembly.center[0],y-assembly.center[1],z);
          add('kit/'+part.id,p,angle+rad(part.yaw),[1,1,1],1,()=>kitVertices(part.id));
        }
        continue;
      }
      if(item.kind==='city_building'&&item.cityModules){
        if(item.roofMesh?.triangles?.length){
          const triangles=item.roofMesh.triangles;
          add(triangles,world(item,0,0,0),angle,[1,1,1],.71,()=>{
            const out=[];
            for(const ring of triangles)prism(ring.map(([x,y,z])=>[x,y,z-8]),null,8,out);
            return out;
          });
          hi[2]=Math.max(hi[2],...triangles.map(t=>pos[2]+Math.max(...t.map(v=>v[2]))));
        }
        const frontage=new Set();
        if(kit&&item.blockHouse){
          for(const part of BlockPlanner.facade(item)){
            frontage.add(part.floor);
            add('kit/'+part.id,world(item,...part.xyz),angle+rad(part.yaw),[1,1,1],1,()=>kitVertices(part.id));
          }
        }
        if(item.cityLotFit?.survey&&items.length>1200&&!picked){
          pigment=item.cityForm.priority==='P2'?14:3;
          for(const ring of item.planFootprintsCm)
            for(const part of CityForm.lots.floorPieces(ring))
              add(part.shape,world(item,part.x,part.y,dims[2]/2),angle+rad(part.angle),[part.w,part.d,dims[2]]);
          continue;
        }
        if(item.cityDetail){
          const ok=CityDetail.white(item,add,world);
          if(item.cityDetail.mode==='complete'){
            if(!ok){add('box',world(item,0,0,dims[2]/2),angle,dims,1);fallback++;}
            continue;
          }
        }
        for(const [key,role,shape,x,y,z,l,w,h,yaw] of JSON.parse(item.cityModules)){
          if(frontage.size&&/^main\/f\d+\/(front|corner[01])\//.test(key)&&frontage.has(Number(key.split('/')[1].slice(1))))continue;
          if(item.cityLotFit?.survey) pigment=role==='glass'?11:role==='door'?13:role==='trim'?12:
            item.cityForm.priority==='P2'?(role==='roof'?1:14):3;
          const tone=role==='glass' ? .76 : key.startsWith('period/')&&!pigment ? .68 : 1;
          add(shape,world(item,x,y,z),angle+rad(yaw),[l,w,h],tone);
        }
        continue;
      }
      if(item.kind==='ramp'){
        // 与 live_layout.py 一致，坡顶跨越净高，板厚沿坡面法线向下偏移。
        const [length,width,rise]=dims,thickness=item.thicknessCm??20;
        const norm=thickness/Math.hypot(length,rise);
        add('ramp/'+[...dims,thickness].join('/'),pos,angle,[1,1,1],1,()=>{
          const verts=prism(square);
          for(let i=0;i<verts.length;i+=4){
            const u=verts[i],k=(.5-verts[i+2])*norm;
            verts[i]=u*length+k*rise;verts[i+1]*=width;verts[i+2]=(u+.5)*rise-k*length;
          }
          return verts;
        });
        lo[2]=Math.min(lo[2],pos[2]-thickness);
      }else if(b[0]?.ring){
        for(const part of b)for(const p of part.ring)for(let i=0;i<2;i++){
          lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);
        }
        add(b,[0,0,0],0,[1,1,1],grayByRole[item.role]||1,()=>{
          const out=[];
          for(const part of b)prism(part.ring,part.ring[0][2],part.s[2],out,part.outer,item.role==='lot'&&item.concave);
          return out;
        });
      }else for(const part of b){
        const [x,y,z]=part.p;
        const tone=grayByRole[part.role]||1;
        add(item.kind==='round_pillar'?'pillar':'box',[x,y,z+part.s[2]/2],part.a,part.s,tone);
      }
    }
    const center=items.length||ground?lo.map((v,i)=>(hi[i]+v)*.5):[0,0,0];
    const radius=items.length||ground?Math.hypot(...lo.map((v,i)=>v-center[i]))+10:100;
    return {batches,ids,center,radius,fallback};
  }
  function projection(az,tilt,w,h,extent){
    const s=Math.sin(az),c=Math.cos(az),v=Math.sin(tilt),t=Math.cos(tilt);
    const x=[c,-s,0],y=[s*v,c*v,t],d=[s*t,c*t,-v];
    return {
      matrix:[0,1,2].flatMap(i=>[x[i]/w,y[i]/h,d[i]/extent]),
      inverse:[...x.map(a=>a*w),...y.map(a=>a*h),...d.map(a=>a*extent)],
      sunDir:d.map(a=>-a)
    };
  }

  function createRenderer(){
    const g=white.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if(!g)throw Error('浏览器未启用 WebGL 2');
    const draw=program(g,vertex,fragment),post=program(g,screen,finish);
    const depthOnly=program(g,vertex,'#version 300 es\nprecision highp float;\nvoid main(){}');
    const buffers=new Map();
    let refs,marked,markedLot,scene,frame,shadow,light,uploads=0,previousGround,previousFinish;
    g.disable(g.DITHER);
    function target(w,h,depthOnly){
      const fb=g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER,fb);
      function attach(depth){
        const t=g.createTexture(),T=g.TEXTURE_2D;
        g.bindTexture(T,t);
        g.texStorage2D(T,1,depth?g.DEPTH_COMPONENT24:g.RGBA8,w,h);
        for(const flag of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(T,flag,depthOnly?g.LINEAR:g.NEAREST);
        for(const flag of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(T,flag,g.CLAMP_TO_EDGE);
        if(depthOnly){
          g.texParameteri(T,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);
          g.texParameteri(T,g.TEXTURE_COMPARE_FUNC,g.LEQUAL);
        }
        g.framebufferTexture2D(g.FRAMEBUFFER,depth?g.DEPTH_ATTACHMENT:g.COLOR_ATTACHMENT0,T,t,0);
        return t;
      }
      const depth=attach(true),color=depthOnly?null:attach(false);
      if(depthOnly){g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);}
      if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('无法创建深度纹理');
      return {w,h,fb,depth,color};
    }
    function attribute(loc,count,stride,offset,divisor){
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc,count,g.FLOAT,false,stride*4,offset*4);
      g.vertexAttribDivisor(loc,divisor);
    }
    function upload(){
      let triangles=0,instances=0;
      for(const [key,b] of buffers)if(!scene.batches.has(key)){
        g.deleteVertexArray(b.vao);g.deleteBuffer(b.vertices);g.deleteBuffer(b.transforms);buffers.delete(key);
      }
      for(const [key,batch] of scene.batches){
        if(!buffers.has(key)){
          const vao=g.createVertexArray(),vertices=g.createBuffer(),transforms=g.createBuffer();
          const data=batch.build();
          g.bindVertexArray(vao);
          g.bindBuffer(g.ARRAY_BUFFER,vertices);
          g.bufferData(g.ARRAY_BUFFER,data instanceof Float32Array?data:new Float32Array(data),g.STATIC_DRAW);
          attribute(0,4,4,0,0);
          g.bindBuffer(g.ARRAY_BUFFER,transforms);
          attribute(1,4,10,0,1);attribute(2,4,10,4,1);attribute(3,2,10,8,1);
          buffers.set(key,{vao,vertices,transforms,count:data.length/4});
          g.bindVertexArray(null);
          uploads++;
        }
        const b=buffers.get(key);
        g.bindBuffer(g.ARRAY_BUFFER,b.transforms);
        g.bufferData(g.ARRAY_BUFFER,new Float32Array(batch.instances),g.DYNAMIC_DRAW);
        b.total=batch.instances.length/10;
        instances+=b.total;
        triangles+=b.count/3*b.total;
      }
      const {fallback}=scene;
      Object.assign(white.dataset,{triangles,instances,uploads,batches:buffers.size,fallback,items:refs.length});
      status.classList.toggle('warn',!!fallback);
      status.textContent=refs.length||previousGround?(refs.length?instances.toLocaleString()+' 件':'地形')+' · '+triangles.toLocaleString()+' 三角面'+
        (fallback?' · '+fallback+' 项仅显示包围体':''):'等待添加构件';
    }
    function raster(prog,target,matrix,center){
      g.bindFramebuffer(g.FRAMEBUFFER,target.fb);
      g.viewport(0,0,target.w,target.h);
      g.enable(g.DEPTH_TEST);
      g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
      g.uniform3fv(prog.center,center);
      g.uniformMatrix3fv(prog.project,false,matrix);
      for(const b of buffers.values()){
        g.bindVertexArray(b.vao);
        g.drawArraysInstanced(g.TRIANGLES,0,b.count,b.total);
      }
      g.bindVertexArray(null);
    }
    function sample(loc,n,tex){
      g.activeTexture(g.TEXTURE0+n);
      g.bindTexture(g.TEXTURE_2D,tex);g.uniform1i(loc,n);
    }
    shadow=target(Math.min(2048,g.getParameter(g.MAX_TEXTURE_SIZE)),Math.min(2048,g.getParameter(g.MAX_TEXTURE_SIZE)),true);
    function render(items){
      const [w,h]=dimensions(white);
      if(!frame||frame.w!==white.width||frame.h!==white.height){
        if(frame){g.deleteFramebuffer(frame.fb);g.deleteTexture(frame.color);g.deleteTexture(frame.depth);}
        frame=target(white.width,white.height,false);
      }
      const ground=window.TerrainEditor?.field();
      const changed=previousFinish!==$('whiteStyle').value||ground!==previousGround||!refs||items.length!==refs.length||items.some((c,i)=>refs[i]!==c);
      previousGround=ground;previousFinish=$('whiteStyle').value;
      white.dataset.terrain=ground?ground.n+'x'+ground.m:'';
      const lotMark=window.ParcelEditor?.active?ParcelEditor.markKey():window.StreetCanvas?.active?StreetCanvas.selectedLot():chosen;
      if(changed||markedLot!==lotMark||selection.length!==marked.length||selection.some((id,i)=>marked[i]!==id)){
        refs=items;marked=selection.slice();markedLot=lotMark;
        scene=assemble(items,ground);upload();
      }
      if(changed){
        light=projection(.55,.92,scene.radius,scene.radius,scene.radius);
        g.useProgram(depthOnly.program);
        // 深度斜率决定偏移，抑制高楼和大屋面自投影条纹。
        g.enable(g.POLYGON_OFFSET_FILL);
        g.polygonOffset(2.5,3);
        raster(depthOnly,shadow,light.matrix,scene.center);
        g.disable(g.POLYGON_OFFSET_FILL);
      }
      const center=[cam.x,cam.y,currentZ()];
      const extent=scene.radius+Math.hypot(...center.map((x,i)=>x-scene.center[i]));
      const scale=.79*cam.scale*cam.zoom;
      const view=projection(cam.az,cam.tilt,w/(2*scale),h/(2*scale),extent);
      g.useProgram(draw.program);
      g.uniformMatrix3fv(draw.sun,false,light.matrix);
      g.uniform3fv(draw.sunDir,light.sunDir);g.uniform3fv(draw.sunCenter,scene.center);
      g.uniform1f(draw.bias,1/shadow.w);
      sample(draw.shadows,0,shadow.depth);
      raster(draw,frame,view.matrix,center);
      g.bindFramebuffer(g.FRAMEBUFFER,null);
      g.disable(g.DEPTH_TEST);
      g.useProgram(post.program);
      g.uniformMatrix3fv(post.basis,false,view.inverse);
      g.uniform3fv(post.center,center);
      g.uniform1f(post.extent,extent);
      g.uniform1f(post.pixelCm,w/(scale*frame.w));
      g.uniform2f(post.px,1/frame.w,1/frame.h);
      sample(post.scene,0,frame.color);sample(post.depths,1,frame.depth);
      g.drawArrays(g.TRIANGLES,0,3);
      white.dataset.ready='true';
    }
    function pick(x,y){
      if(!frame||white.dataset.ready!=='true')return;
      const px=new Uint8Array(4);
      g.bindFramebuffer(g.FRAMEBUFFER,frame.fb);
      g.readPixels(Math.floor(x*frame.w/white.clientWidth),frame.h-1-Math.floor(y*frame.h/white.clientHeight),
        1,1,g.RGBA,g.UNSIGNED_BYTE,px);
      g.bindFramebuffer(g.FRAMEBUFFER,null);
      return scene.ids[px[1]+256*px[2]];
    }
    return {render,pick};
  }

  function fallback(err){
    failed=true;
    const msg='白模不可用，已切回包围体。'+err.message;
    note(msg,true);
    white.dataset.ready='false';
    quality.value='proxy';quality.disabled=true;
    controls.querySelector('[data-solo="white"]').disabled=true;
    if(expanded==='white')solo('model');else layout();
    quality.title=msg;
  }
  function render(){
    if(failed||fetching)return;
    try{
      const items=(window.LevelRegions?.surfaces(viewItems())||viewItems()).filter(c=>visible(c)&&!c.id.startsWith('rain/weather/'));
      const unseen=new Map(),details=new Map();
      let wantKit=false;
      for(const c of items){
        if(c.kind==='asset_mesh'&&c.streetPart!=='parkTree'&&!(c.generatedBy==='street'&&c.planFootprintsCm)&&!meshes.has(pathOf(c)))unseen.set(pathOf(c),c);
        if((c.kind==='city_kit'||c.blockHouse)&&!kit)wantKit=true;
        if(c.cityDetail&&CityDetail.missing(c.cityDetail))details.set(c.cityDetail.digest,c.cityDetail);
      }
      if(unseen.size||wantKit||details.size){
        white.dataset.ready='false';
        status.textContent='正在加载白模…';
        fetching=reserve(unseen,wantKit,details).catch(fallback).finally(()=>{fetching=null;paint('model');});
        return;
      }
      renderer??=createRenderer();
      renderer.render(items.concat(viewLots()));
    }catch(e){fallback(e);}
  }
  white.addEventListener('webglcontextlost',e=>{e.preventDefault();renderer=null;white.dataset.ready='false';});
  white.addEventListener('webglcontextrestored',()=>{failed=false;quality.disabled=false;controls.querySelector('[data-solo="white"]').disabled=false;paint();});
  try{
    const q=localStorage.getItem(scope);
    if(Object.hasOwn(labels,q))quality.value=q;
    // 双模对照是显式选择，刷新后仍显示包围体和白模。首次进入显示三维。
    if(q==='compare')for(const b of $('modes').children)b.classList.toggle('on',b.dataset.mode==='both');
  }catch(_){}
  function viewLots(){return window.ParcelEditor?.active?ParcelEditor.volumes(lots()):lots();}
  window.CityWhite=Object.freeze({render,layout,lots,viewLots,lotAt,pickLot,isLot,clearLot,lotOutline,lotLabel,
    selectedLot:()=>chosen,
    split(){if(expanded)solo('');}});
  layout();
})();
