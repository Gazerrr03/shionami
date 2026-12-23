// Hudson 原尺总装，网络只读取白名单配方和由母件生成的预览缓存。
import {districtMode,districtRows,districtUI,simpleGeometry,compactMesh,streets,cameraNames} from './hudson-district.js'
import {brickHeightRG,districtMaterials} from './hudson-materials.js'
const $=id=>document.getElementById(id)
const token=location.hash.slice(1)||sessionStorage.getItem('city-key')
if(location.hash){
 sessionStorage.setItem('city-key',token)
 history.replaceState(null,'',location.pathname+location.search)
}
async function load(route,data={}){
 const response=await fetch('/city/v1/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Layout-Token':token},body:JSON.stringify(data)})
 if(!response.ok){
  const err=await response.json().catch(()=>({}))
  throw Object.assign(Error(err.message||'本机城市服务未就绪，请使用启动器重新进入。'),{code:err.code})
 }
 return (route==='hudsonmesh'||route==='hudsonmap')?response.arrayBuffer():response.json()
}
let timer
function notify(msg){
 $('feedback').textContent=msg
 $('feedback').hidden=false
 clearTimeout(timer)
 timer=setTimeout(()=>$('feedback').hidden=true,3600)
}

const add=(a,b,f=1)=>a.map((v,i)=>v+b[i]*f)
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0)
const middle=([a,b])=>a.map((v,i)=>(v+b[i])*.5)
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
function axes(yaw,pitch){
 const x=Math.sin(yaw),y=Math.cos(yaw),c=Math.cos(pitch),s=Math.sin(pitch)
 return [[y,-x,0],[-x*s,-y*s,c],[x*c,y*c,s]]
}
function corners([a,b]){
 return Array.from({length:8},(_,i)=>a.map((v,j)=>i&(1<<j)?b[j]:v))
}

const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 p;
layout(location=1) in vec2 tex;
layout(location=2) in vec3 n;
layout(location=3) in float dirt;
layout(location=4) in vec3 pivot;
layout(location=5) in vec3 pose;
layout(location=6) in vec3 scale;
layout(location=7) in vec3 color;
uniform vec3 base,span,eye;
uniform vec4 uvRect;
uniform mat3 camera;
uniform vec2 zoom;
uniform float clipNear;
uniform bool isShadow;
uniform mat4 lightVP;
out vec3 world,normal;
out vec2 uv;
out float grime;
flat out int item;
flat out vec3 painted;
void main(){
 mat2 turn=mat2(pose.x,pose.y,-pose.y,pose.x);
 vec3 q=(p*span+base)*scale;
 painted=color;
 world=pivot+vec3(turn*q.xy,q.z);
 normal=vec3(turn*(n.xy/scale.xy),n.z/scale.z);
 uv=uvRect.xy+tex*uvRect.zw;
 grime=dirt;
 item=int(pose.z);
 vec3 view=(world-eye)*camera;
 float a=clipNear/(220000.-clipNear);
 gl_Position=isShadow?lightVP*vec4(world,1.):vec4(view.xy*zoom,-view.z*(1.+2.*a)-440000.*a,-view.z);
}`
const skyLight=`
uniform mat4 lightVP;
uniform highp sampler2DShadow shadows;
uniform bool night;
uniform vec3 sun;
float visibility(vec3 p){
 vec3 q=(lightVP*vec4(p,1.)).xyz*.5+.5;
 if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
 vec2 texel=.58/vec2(textureSize(shadows,0));
 float sum=0.;
 for(int x=-1;x<=1;x+=2)for(int y=-1;y<=1;y+=2)
  sum+=texture(shadows,q+vec3(texel*vec2(x,y),-.00011));
 return sum*.25;
}
vec3 displayColor(vec3 linear){
 vec3 mapped=linear*(1.+.16*linear)/(1.+linear);
 return pow(max(vec3(0.),mapped),vec3(.4545));
}
vec3 sky(vec3 dir){
 vec3 horizon=night?vec3(.18,.26,.43):vec3(.92,.94,.95);
 vec3 high=night?vec3(.032,.054,.12):vec3(.33,.57,.78);
 return mix(horizon,high,pow(clamp(dir.z*1.5,0.,1.),.65));
}`
const fragment=`#version 300 es
precision highp float;
${skyLight}
in vec3 world,normal;
in vec2 uv;
in float grime;
flat in int item;
flat in vec3 painted;
out vec4 pixel;
uniform bool picking,isShadow,same;
uniform int selected,surface;
uniform vec3 eye,tint;
uniform sampler2D bc,nmap,orm;
${districtMaterials}
void main(){
 if(isShadow){pixel=vec4(1.);return;}
 if(picking){pixel=vec4(vec3(item%256,item/256%256,item/65536)/255.,1.);return;}
 vec3 N=normalize(normal),V=normalize(eye-world);
 vec3 color;
 float alpha=1.;
 if(surface==4){
  color=pavement(N,V);
 }else if(surface==3){
  float light=max(dot(N,sun),0.)*visibility(world+N*1.7);
  vec3 incident=night?vec3(.11,.13,.22)+light*vec3(.21,.23,.39):vec3(.46,.51,.57)+light*vec3(1.9,1.72,1.52);
  vec3 texel=fract(world*.62);
  float grain=.94+.12*fract(dot(texel,texel.yzx*vec3(2.5,3.,16.)));
  color=displayColor(painted*grain*incident);
 }else if(surface==1){
  vec3 ref=reflect(-V,N);
  float fresnel=pow(1.-max(0.,dot(V,N)),4.);
  color=mix(night?vec3(.12,.18,.23):vec3(.22,.32,.39),sky(ref),clamp(ref.z*.85+.3,0.,1.));
  alpha=(night?.28:.54)+fresnel*.4;
 }else if(surface==2)color=vec3(1.,.86,.56);
 else{
  vec3 dx=dFdx(world),dy=dFdy(world);
  vec2 st=dFdx(uv),tt=dFdy(uv);
  vec3 px=cross(dy,N),py=cross(N,dx);
  vec3 T=px*st.x+py*tt.x,B=px*st.y+py*tt.y;
  float scale=inversesqrt(max(1.e-16,max(dot(T,T),dot(B,B))));
  vec2 coord=uv;
  float fade=0.;
  if(brick){
   // UE 的左右手变换会翻转屏幕空间导数的方向。保持 DirectX 法线与凹凸位移一致。
   float det=dot(cross(dx,dy),N);
   fade=1.-smoothstep(650.,1900.,distance(eye,world));
   coord=relief(uv,V,N,T,B,det,st,tt,fade);
   scale*=sign(det);
  }
  vec3 normalMap=textureGrad(nmap,coord,st,tt).rgb*2.-1.;
  vec3 bump=normalize(N*max(.2,normalMap.z)+scale*mix(.88,1.15,fade)*(T*normalMap.x-B*normalMap.y));
  vec3 mask=textureGrad(orm,coord,st,tt).rgb;
  vec3 albedo=pow(textureGrad(bc,coord,st,tt).rgb,vec3(2.2))*tint*(1.-.42*grime);
  float rough=clamp(mask.g,.13,1.),metal=mask.b;
  float shadow=visibility(world+N*1.7);
  float lit=max(0.,dot(bump,sun))*shadow;
  vec3 direct=night?vec3(.24,.29,.5):vec3(1.96,1.77,1.54);
  vec3 ambient=(night?vec3(.095,.125,.21):vec3(.53,.59,.68))*(.95+.38*bump.z);
  float exponent=mix(156.,4.,rough);
  vec3 spec=mix(vec3(.04),albedo,metal)*pow(max(0.,dot(normalize(V+sun),bump)),exponent)*(exponent+2.)*.11;
  vec3 light=(ambient+direct*lit)*albedo*(1.-.44*metal)*(.32+.68*mask.r)+direct*spec*lit;
  if(night)light+=vec3(1.6,.78,.28)*albedo*exp(-abs(world.z-220.)*.006);
  color=displayColor(light);
 }
 if(item!=0&&(selected==item||same)){color=mix(color,vec3(1.,.83,.03),.62);alpha=1.;}
 pixel=vec4(color,alpha);
}`
const groundVertex=`#version 300 es
out vec2 xy;
void main(){
 xy=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;
 gl_Position=vec4(xy,0.,1.);
}`
const groundFragment=`#version 300 es
precision highp float;
${skyLight}
uniform vec3 eye;
uniform mat3 camera;
uniform vec2 zoom;
uniform float curb;
uniform bool inspect;
in vec2 xy;
out vec4 pixel;
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float line(float x,float width){
 return 1.-smoothstep(width,width+max(.01,fwidth(x)),abs(x));
}
void main(){
 vec3 dir=normalize(camera*vec3(xy/zoom,-1.));
 vec3 result=sky(dir);
 if(inspect){
  result=(night?vec3(.13,.16,.20):vec3(.93,.95,.96))*(.965-.035*xy.y);
 }else if(dir.z<0.){
  float dist=(-15.-eye.z)/dir.z;
  vec3 point=eye+dist*dir;
  vec2 p=point.xy;
  float lane=curb>1.e6?-1200.:p.y-curb;
  vec3 asphalt=vec3(.096,.101,.11)*(.85+.3*hash(floor(p*.6))+.08*hash(floor(p*.1)));
  float edge=line(lane-56.,4.);
  float yellow=max(line(lane-542.,5.),line(lane-561.,5.));
  float dash=max(line(lane-302.,5.),line(lane-802.,5.))*step(.46,fract(p.x/625.));
  float grit=.72+.27*hash(floor(p*.25));
  asphalt=mix(asphalt,vec3(.74,.75,.73),max(dash,edge)*grit);
  asphalt=mix(asphalt,vec3(.94,.54,.08),yellow*grit);
  if(lane<0.||lane>1090.){
   vec2 slab=curb>1.e6?p:vec2(p.x,lane<0.?-lane:lane-1090.);
   vec2 edgeDist=abs(fract(slab/115.+.5)-.5)*115.;
   float seams=min(line(edgeDist.x,.34)+line(edgeDist.y,.34),1.);
   float fade=1.-smoothstep(2300.,7800.,dist);
   float stone=.94+.1*hash(floor(slab/115.))+.035*hash(floor(slab*.25));
   asphalt=vec3(.21,.222,.23)*stone*(1.-.14*seams*fade);
   if(curb<1.e6)asphalt*=1.-.28*exp(-slab.y/12.);
  }
  vec3 ambient=night?vec3(.18,.21,.34):vec3(.7,.73,.81);
  vec3 direct=night?vec3(.21,.24,.36):vec3(1.36,1.23,1.04);
  result=mix(displayColor(asphalt*(ambient+direct*visibility(point))),result,curb>1.e6?smoothstep(9500.,49000.,dist):smoothstep(4800.,16300.,dist));
 }
 pixel=vec4(result,1.);
}`

// 母件保留高精度索引，只上传一次。切楼、拆解只更新实例属性。
function renderer(canvas,payload,rows,head,len){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true})
 if(!gl)throw Error('需要 WebGL 2。请启用浏览器图形加速。')
 if(head.version!==1||rows.some(r=>{
  if(districtMode&&r.key==='__slab')return false
  const p=head.parts[r.key]
  return p?.assetPath!==r.assetPath||p.slots.join()!==r.slots.join()||
   p.span.some((v,i)=>Math.abs(v-r.sizeCm[i])>.02||Math.abs(p.base[i]+v*.5-r.sourceOriginCm[i])>.02)
 }))
  throw Error('网格缓存与当前配方不符，请重新生成预览。')
 const bytes=([offset,size])=>new Uint8Array(payload,4+len+offset,size)
 const matColors={Corbel:[.19,.202,.224],LampBase:[.46,.5,.53],Capital:[.64,.695,.77],Keystone:[.7,.73,.8],CivicCapital:[.64,.69,.74],Lion:[.71,.77,.81],Eagle:[.66,.7,.75]}
 function program(vs,fs){
  const p=gl.createProgram()
  for(const [kind,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
   const shader=gl.createShader(kind)
   gl.shaderSource(shader,source);gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(p,shader)
   gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const ref={p}
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
   const key=gl.getActiveUniform(p,i).name
   ref[key]=gl.getUniformLocation(p,key)
  }
  gl.useProgram(p)
  gl.uniform1i(ref.shadows,3)
  return ref
 }
 const scene=program(vertex,fragment),ground=program(groundVertex,groundFragment)
 const upload=(kind,arr)=>{
  const handle=gl.createBuffer()
  gl.bindBuffer(kind,handle)
  gl.bufferData(kind,arr,gl.STATIC_DRAW)
  return handle
 }
 const attr=(index,count,type,stride,offset,instanced=false)=>{
  gl.enableVertexAttribArray(index)
  gl.vertexAttribPointer(index,count,type,!instanced,stride,offset)
  if(instanced)gl.vertexAttribDivisor(index,1)
 }
 const meshes=new Map(),lod=new Map()
 gl.vertexAttrib3f(6,1,1,1)
 function register(key,mesh,vertices,indices){
  const plain=mesh.plain
  const vao=gl.createVertexArray()
  gl.bindVertexArray(vao)
  upload(gl.ARRAY_BUFFER,vertices)
  upload(gl.ELEMENT_ARRAY_BUFFER,indices)
  attr(0,3,gl.UNSIGNED_SHORT,14,0)
  attr(1,2,gl.UNSIGNED_SHORT,14,6)
  attr(2,3,gl.BYTE,14,10)
  attr(3,1,gl.UNSIGNED_BYTE,14,13)
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  attr(4,3,gl.FLOAT,plain?48:24,0,true)
  attr(5,3,gl.FLOAT,plain?48:24,12,true)
  if(plain){
   attr(6,3,gl.FLOAT,48,24,true)
   attr(7,3,gl.FLOAT,48,36,true)
  }
  let offset=0
  const groups=mesh.counts.map((count,i)=>{
   const slot=mesh.slots[i],first=offset
   offset+=count*mesh.width
   const surface=mesh.repeatCm?4:plain?3:slot==='M_HD_CylinderGlass'?1:slot==='M_HD_Opal'?2:0
   return {slot,count,first,surface}
  })
  return {...mesh,key,groups,vao,buffer,type:mesh.width===2?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT}
 }
 const used=new Set(rows.map(r=>r.key))
 for(const [key,mesh] of Object.entries(head.parts)){
  if(!used.has(key))continue
  const verts=bytes(mesh.vertices),idx=bytes(mesh.indices)
  meshes.set(key,register(key,mesh,verts,idx))
  if(districtMode&&idx.length/mesh.width>3*380){
   const typed=mesh.width===2?Uint16Array:Uint32Array
   const coarse=compactMesh(mesh,verts,new typed(idx.buffer,idx.byteOffset,idx.length/mesh.width))
   if(coarse.indices.length&&coarse.indices.length*mesh.width<idx.length)
    lod.set(key,register(key,{...mesh,counts:coarse.counts},coarse.vertices,coarse.indices))
  }
 }
 if(districtMode){
  function registerSolid(key,path,slot,repeatCm){
   const solid=simpleGeometry(path)
   if(slot){solid.slots=[slot];solid.repeatCm=repeatCm}
   meshes.set(key,register(key,solid,solid.vertices,solid.indices))
  }
  for(const [key,path] of [['__slab',undefined],['__wedge',[[0,0],[1,0],[0,1]]]]){
   registerSolid(key,path)
   registerSolid(key+'Asphalt',path,'Asphalt',950)
   registerSolid(key+'Sidewalk',path,'Sidewalk',240)
  }
 }
 gl.bindVertexArray(null)
 const surfaces={}
 const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic')
 const maxAniso=anisotropy?gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT):1
 function filter(level){
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  if(anisotropy&&level>1)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(level,maxAniso))
 }
 async function brickMap(){
  const data=await brickHeightRG(await load('hudsonmap',{key:'Brick_H'}))
  const tex=gl.createTexture()
  gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,2048,2048,0,gl.RG,gl.UNSIGNED_BYTE,data)
  filter(1)
  canvas.dataset.brick='height16'
 }
 async function material([name,maps]){
  const textures=[]
  for(const channel of ['BC','N','ORM']){
   const blob=maps?new Blob([bytes(maps[channel])],{type:'image/jpeg'}):
    new Blob([await load('hudsonmap',{key:name+'_'+channel})],{type:'image/png'})
   const src=await createImageBitmap(blob,{imageOrientation:maps?'flipY':'none',colorSpaceConversion:'none'})
   const tex=gl.createTexture()
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)
   filter(!maps?8:districtMode&&name==='MI_HD_Brick'?4:1)
   src.close();textures.push(tex)
  }
  surfaces[name]={textures,tint:matColors[name.slice(6)]||[1,1,1]}
 }
 const pending=Object.entries(head.maps).map(material)
 if(districtMode)pending.push(brickMap(),material(['Asphalt']),material(['Sidewalk']))
 const ready=Promise.all(pending)
 const shadowSize=Math.min(districtMode?2048:3072,gl.getParameter(gl.MAX_TEXTURE_SIZE))
 const shadow=gl.createTexture(),fb=gl.createFramebuffer()
 gl.activeTexture(gl.TEXTURE3)
 gl.bindTexture(gl.TEXTURE_2D,shadow)
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,shadowSize,shadowSize)
 for(const [param,value] of [[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],
  [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR]])
  gl.texParameteri(gl.TEXTURE_2D,param,value)
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0)
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('未能创建预览阴影。')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 const light=axes(-.76,.72)
 let vp,active=[],depthDirty=true,rowsVisible=[],bldgs=[],lastLod='',allLots=false,topZ=0
 function update(rowsVisible,near){
  active=[]
  const groups=new Map()
  for(const r of rowsVisible){
   const mesh=allLots&&!near.has(r.b)&&lod.get(r.key)||meshes.get(r.key)
   if(!groups.has(mesh))groups.set(mesh,[])
   const row=groups.get(mesh)
   row.push(...r.pos,Math.cos(r.angle),Math.sin(r.angle),r.index)
   if(mesh.plain)row.push(...r.sizeCm,...(r.color||[.122,.117,.112]))
  }
  let total=0
  for(const [mesh,instances] of groups){
   gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer)
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(instances),gl.DYNAMIC_DRAW)
   mesh.num=instances.length/(mesh.plain?12:6)
   total+=mesh.groups.reduce((n,g)=>n+g.count/3,0)*mesh.num
   active.push(mesh)
  }
  canvas.dataset.triangles=total
  depthDirty=true
 }
 function setRows(list,box,overview){
  rowsVisible=list
  allLots=districtMode&&overview
  topZ=box[1][2]
  bldgs=allLots?[...new Set(list.map(r=>r.b).filter(Boolean))]:[]
  lastLod=''
  update(list,new Set())
  const center=middle(box)
  const scales=light.map((axis,i)=>(i===2?-1:1)/(100+Math.max(...corners(box).map(p=>Math.abs(dot(add(p,center,-1),axis))))))
  vp=[0,1,2,3].flatMap(i=>[...light.map((axis,j)=>scales[j]*(i===3?-dot(axis,center):axis[i])),i===3?1:0])
  depthDirty=true
 }
 function setup(shader,cam,opts){
  gl.useProgram(shader.p)
  gl.uniformMatrix4fv(shader.lightVP,false,vp)
  gl.uniform3fv(shader.sun,light[2])
  gl.uniform3fv(shader.eye,cam.eye)
  gl.uniformMatrix3fv(shader.camera,false,cam.axes.flat())
  gl.uniform2fv(shader.zoom,cam.zoom)
  gl.uniform1i(shader.night,opts.night)
 }
 function render(cam,opts,pick=null){
  const {width:w,height:h}=canvas
  const {selected,match,inspect,curb}=opts
  if(allLots){
   const nearby=[]
   if(!inspect)for(const b of bldgs){
    const vec=add(middle(b.boundsCm),cam.eye,-1),d=Math.hypot(...vec)
    if(d<4100&&dot(vec,cam.axes[2])<500)nearby.push({b,d})
   }
   const near=new Set(nearby.sort((a,b)=>a.d-b.d).slice(0,4).map(o=>o.b))
   if(selected?.b)near.add(selected.b)
   const id=[...near].map(b=>b.id).sort().join('|')
   if(lastLod!==id){lastLod=id;update(rowsVisible,near)}
  }
  function draw(shadowPass=false){
   setup(scene,cam,opts)
   // 全区远景提高深度精度，保留原路网毫米级标线的高差。
   gl.uniform1f(scene.clipNear,allLots?clamp((cam.eye[2]-topZ)*.35,12,4000):2)
   gl.uniform1i(scene.selected,selected?.index||0)
   gl.uniform1i(scene.picking,!!pick)
   gl.uniform1i(scene.isShadow,shadowPass)
   gl.uniform1i(scene.bc,0);gl.uniform1i(scene.nmap,1);gl.uniform1i(scene.orm,2)
   gl.uniform1i(scene.brickHeight,districtMode?4:0)
   gl.enable(gl.CULL_FACE);gl.frontFace(gl.CW)
   gl.enable(gl.DEPTH_TEST);gl.depthMask(true)
   for(let pass=0;pass<(shadowPass?1:2);pass++){
    if(pass&&!pick){
     gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
     gl.depthMask(false)
    }
    for(const mesh of active){
     if(pass&&!mesh.groups.some(g=>g.surface===1))continue
     gl.bindVertexArray(mesh.vao)
     gl.uniform3fv(scene.base,mesh.base)
     gl.uniform3fv(scene.span,mesh.span)
     gl.uniform4fv(scene.uvRect,[...mesh.uv0,...mesh.uvspan])
     gl.uniform1i(scene.same,!!(match&&selected?.key===mesh.key))
     for(const {slot,surface,count,first} of mesh.groups){
      if(!count||(pass===1)!==(surface===1))continue
      gl.uniform1i(scene.surface,surface)
      if((!surface||surface===4)&&!pick&&!shadowPass){
       const data=surfaces[slot]
       gl.uniform1i(scene.brick,districtMode&&slot==='MI_HD_Brick')
       if(surface===4)gl.uniform1f(scene.repeatCm,mesh.repeatCm)
       gl.uniform3fv(scene.tint,data.tint)
       data.textures.forEach((tex,i)=>{
        gl.activeTexture(gl.TEXTURE0+i)
        gl.bindTexture(gl.TEXTURE_2D,tex)
       })
      }
      gl.drawElementsInstanced(gl.TRIANGLES,count,mesh.type,first,mesh.num)
     }
    }
   }
   gl.bindVertexArray(null)
   gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);gl.depthMask(true)
  }
  if(depthDirty){
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,null)
   gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
   gl.viewport(0,0,shadowSize,shadowSize)
   gl.clear(gl.DEPTH_BUFFER_BIT)
   gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,2)
   draw(true)
   gl.disable(gl.POLYGON_OFFSET_FILL)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,shadow)
   depthDirty=false
  }
  gl.viewport(0,0,w,h)
  if(pick){gl.enable(gl.SCISSOR_TEST);gl.scissor(...pick,1,1)}
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  if(!pick){
   setup(ground,cam,opts)
   gl.uniform1i(ground.inspect,inspect)
   gl.uniform1f(ground.curb,curb)
   gl.drawArrays(gl.TRIANGLES,0,3)
  }
  draw()
  if(pick){
   const pixel=new Uint8Array(4)
   gl.readPixels(...pick,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
   gl.disable(gl.SCISSOR_TEST)
   return pixel[0]+pixel[1]*256+pixel[2]*65536
  }
 }
 return {ready,render,setRows,meshes}
}

async function districtSnapshot(){
 const end=Date.now()+180000
 for(;;){
  try{return await load('hudsondistrict')}
  catch(e){
   if(e.code!=='UE_OFFLINE'||Date.now()>end)throw e
   $('progress').textContent=e.message
   await new Promise(resolve=>setTimeout(resolve,2000))
  }
 }
}
async function start(){
 if(!token)throw Error('请从 Start-City-Hudson 或运行中的工作台进入。')
 const [plan,bytes]=await Promise.all([districtMode?districtSnapshot():load('hudson'),load('hudsonmesh')])
 $('progress').textContent='正在载入原件网格和材质…'
 const canvas=$('street')
 const len=new DataView(bytes).getUint32(0,true)
 const head=JSON.parse(new TextDecoder().decode(bytes.slice(4,4+len)))
 const list=districtMode?districtRows(plan,head):plan.buildings.flatMap(b=>b.components.map(r=>({...r,b})))
 const roads=districtMode?streets(plan):[]
 list.forEach((r,i)=>{
  r.index=i+1;r.angle=r.yawDegrees*Math.PI/180
  const [x,y,z]=r.sourceOriginCm,c=Math.cos(r.angle),s=Math.sin(r.angle)
  r.center=add(r.pivotCm,[c*x-s*y,s*x+c*y,z])
  r.half=[Math.abs(c)*r.sizeCm[0]+Math.abs(s)*r.sizeCm[1],Math.abs(s)*r.sizeCm[0]+Math.abs(c)*r.sizeCm[1],r.sizeCm[2]].map(v=>v/2)
 })
 const view=renderer(canvas,bytes,list,head,len)
 await view.ready
 const all={id:'all',title:districtMode?'全区':'全街'}
 let current=all,chosen=null,solo=false,split=false,match=false,night=false,walking=''
 let center,yaw,pitch,distance,box,frame,drag=null
 const fov=Math.tan(40*Math.PI/360)
 function camera(){
  const matrix=axes(yaw,pitch)
  return {eye:add(center,matrix[2],distance),axes:matrix,zoom:[canvas.height/(canvas.width*fov),1/fov]}
 }
 const opts=()=>({selected:solo?null:chosen,match:!solo&&match,inspect:split||solo,night,curb:districtMode?1.e8:plan.curbYCm})
 function refresh(){
  if(!frame)frame=requestAnimationFrame(()=>{
   frame=0
   view.render(camera(),opts())
   canvas.dataset.ready='true'
  })
 }
 function setStreet(key=''){
  walking=key
  $('feedback').hidden=true
  $('walk').setAttribute('aria-pressed',String(key==='street'))
  const detail=$('hudDetail')
  if(detail){
   detail.value=key==='street'?'':key
   detail.classList.toggle('highlight',!!detail.value)
  }
 }
 function fit(){
  setStreet()
  yaw=solo?-.55:current===all?-.43:-.36
  pitch=solo?.28:split?.35:current===all?.245:.15
  if(districtMode&&!solo){
   yaw=current===all?2.86:-(current.yaw||0)-.36
   pitch=current===all?.756:split?.35:.20
  }
  const [right,up,back]=axes(yaw,pitch)
  center=middle(box)
  const ratio=canvas.width/canvas.height
  const values=corners(box).map(p=>add(p,center,-1))
  function extent(dir,limit){
   const hi=Math.max(...values.map(v=>dot(v,dir)+dot(v,back)*limit))
   const lo=Math.min(...values.map(v=>dot(v,dir)-dot(v,back)*limit))
   center=add(center,dir,(hi+lo)*.5)
   return (hi-lo)*.5/limit
  }
  distance=Math.max(22,extent(right,ratio*fov*.91),extent(up,fov*.81))
  refresh()
 }
 const pressed=(element,on)=>element.setAttribute('aria-pressed',String(on))
 const fmt=a=>a.map(v=>Math.round(v*10)/10).join(' × ')
 function controls(){
  $('info').hidden=!chosen
  if(chosen){
   const row=view.meshes.get(chosen.key)
   $('owner').textContent=chosen.b.title+'　/　'+row.group
   $('title').textContent=row.title
   $('key').textContent=chosen.recipe
   $('key').title=chosen.id
   $('measure').textContent='尺寸　'+fmt(chosen.sizeCm)+' cm'
   $('coords').textContent='原点　'+chosen.pivotCm.map(v=>Math.round(v*10)/10).join('，')+' cm'
   const count=list.filter(r=>r.key===chosen.key&&(current===all||r.b===current)).length
   $('match').textContent='同类 '+count
   $('match').disabled=solo||count===1
   $('solo').textContent=solo?(split?'返回拆分':'返回总装'):'单独查看'
  }
  $('split').disabled=solo
  $('walk').disabled=solo
  for(const [id,on] of Object.entries({assembled:!split,split,solo,match,night}))pressed($(id),on)
  for(const btn of $('views').querySelectorAll('[data-id]'))pressed(btn,btn.dataset.id===current.id)
  $('name').textContent=solo?'单件查看':current===all?'Hudson 街景':current.title
  $('count').textContent=solo?'原尺　1 : 1':(current===all?'4 栋　':'')+(current.meshCount||plan.meshCount)+' 种构件　'+(current.instanceCount||plan.instanceCount)+' 个实例'
  $('mode').textContent='WebGL · '+(solo?'母件':split?'拆分':'自由透视')
  updateDistrict?.(current,chosen,solo,split)
 }
 function arrange(){
  const rows=solo?[chosen]:list.filter(r=>current===all||r.b===current)
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(const r of rows){
   let d=[0,0,0]
   if(split&&!solo){
    const rel=add(r.center,middle(r.b.boundsCm),-1)
    d=rel.map((v,i)=>v*[.38,.88,.56][i])
    if(current===all){
     if(districtMode){
      const [x,y]=middle(r.b.boundsCm)
      d[0]+=.94*x;d[1]+=.94*y
     }else d[0]+=.46*middle(r.b.boundsCm)[0]
    }
   }
   r.pos=add(r.pivotCm,d)
   for(let i=0;i<3;i++){
    const x=r.center[i]+d[i]
    lo[i]=Math.min(lo[i],x-r.half[i])
    hi[i]=Math.max(hi[i],x+r.half[i])
   }
  }
  box=[lo,hi]
  view.setRows(districtMode&&!solo&&!split&&current===all?rows.concat(roads):rows,box,current===all&&!solo)
  controls();fit()
 }
 function choose(b){
  current=b;chosen=null;match=solo=false
  arrange()
 }
 function street(key='street'){
  if(key!=='street'&&(solo||current!==all||chosen)){
   split=false
   choose(all)
  }
  if(solo)return
  if(split){split=false;arrange()}
  setStreet(key)
  if(districtMode){
   if(current===all){
    const {eyeCm,aimCm}=plan.cameras?.[key]||plan.streetCamera
    const [x,y,z]=add(eyeCm,aimCm,-1)
    center=aimCm.slice()
    distance=Math.hypot(x,y,z);yaw=Math.atan2(x,y);pitch=Math.asin(z/distance)
   }else{
    yaw=-current.yaw-.24
    const [x,y,z]=middle(box)
    const [tx,ty]=axes(yaw,0)[2]
    distance=2550
    pitch=Math.asin((155-z*.77)/distance)
    center=[x-tx*95,y-ty*95,z*.77]
   }
   refresh();return
  }
  yaw=current===all?-.97:-.26
  const eye=[current===all?box[0][0]-270:middle(box)[0]-440,current===all?1060:1710,150]
  pitch=current===all?-.145:-.278
  distance=current===all?3740:1920
  center=add(eye,axes(yaw,pitch)[2],-distance)
  refresh()
 }
 function clear(){
  const reset=solo
  chosen=null;match=solo=false
  if(reset)arrange()
  else{controls();refresh()}
 }
 function select(e){
  if(solo)return
  const rect=canvas.getBoundingClientRect()
  const x=Math.floor((e.clientX-rect.left)*canvas.width/rect.width)
  const y=canvas.height-1-Math.floor((e.clientY-rect.top)*canvas.height/rect.height)
  const index=view.render(camera(),opts(),[x,y])
  chosen=list[index-1]||null
  match=false;controls();refresh()
 }
 async function reroll(seed){
  $('loading').hidden=false
  $('progress').textContent='UE PCG 正在重新组合街区…'
  $('hudSeedTools').inert=true
  $('focus').disabled=true
  try{
   const result=await load('hudsonreroll',{seed})
   if(!result.ok||result.seed!==seed)throw Error('未收到新版本的组装确认。')
   location.reload()
  }catch(e){
   $('hudSeedTools').inert=false
   $('focus').disabled=false
   $('loading').hidden=true
   notify(e.message)
  }
 }
 const updateDistrict=districtMode?districtUI(plan,all,choose,reroll,street):null
 if(!districtMode)for(const b of [all,...plan.buildings]){
  const btn=document.createElement('button')
  btn.textContent=b.title;btn.dataset.id=b.id;btn.onclick=()=>choose(b)
  $('views').append(btn)
 }
 $('hudFit').onclick=fit
 $('walk').onclick=()=>street()
 $('split').onclick=()=>{if(!split){split=true;arrange()}}
 $('assembled').onclick=()=>{if(split||solo){solo=split=false;arrange()}}
 $('night').onclick=()=>{night=!night;controls();refresh()}
 $('solo').onclick=()=>{solo=!solo;match=false;arrange()}
 $('close').onclick=clear
 $('match').onclick=()=>{match=!match;controls();refresh()}
 $('copy').onclick=async()=>{
  const key=chosen.recipe
  try{await navigator.clipboard.writeText(key);notify('已复制 '+key)}catch{prompt('复制构件键',key)}
 }
 $('focus').onclick=async()=>{
  $('focus').disabled=true
  const target=walking&&current===all?{id:walking,title:cameraNames[walking]}:chosen?.b||current
  try{
   await load(districtMode?'hudsondistrictfocus':'hudsonfocus',{id:target.id})
   notify('UE 已聚焦　'+target.title)
  }catch(e){notify(e.message)}finally{$('focus').disabled=false}
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,pan:e.button===1||e.shiftKey,moved:false}
 }
 canvas.onpointermove=e=>{
  if(!drag)return
  const x=e.clientX-drag.x,y=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(x,y)<3)return
  if(drag.pan){
   const k=2*distance*fov/canvas.clientHeight,[r,u]=axes(yaw,pitch)
   center=add(add(center,r,-x*k),u,y*k)
  }else{
   yaw-=x*.006
   pitch=clamp(pitch+y*.005,-1.46,1.46)
  }
  Object.assign(drag,{x:e.clientX,y:e.clientY,moved:true})
  refresh()
 }
 canvas.onpointerup=e=>{
  if(drag&&!drag.moved&&e.button===0)select(e)
  drag=null
 }
 canvas.onlostpointercapture=()=>{drag=null}
 canvas.onwheel=e=>{
  e.preventDefault()
  distance=clamp(distance*Math.exp(clamp(e.deltaY,-330,330)*.0013),7,districtMode?130000:24000)
  refresh()
 }
 canvas.ondblclick=()=>{
  if(chosen&&!solo){
   if(districtMode&&current===all)choose(chosen.b)
   else $('solo').click()
  }else fit()
 }
 window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select'))return
  const key=e.key.toLowerCase()
  if(key==='escape'){if(solo)$('solo').click();else clear()}
  if(key==='x')$(split?'assembled':'split').click()
  if(key==='n')$('night').click()
  if(key==='f')fit()
  if(districtMode){if(key==='0')choose(all)}
  else if('01234'.includes(key))$('views').children[Number(key)]?.click()
 })
 const resize=()=>{
  const scale=Math.min(1.5,window.devicePixelRatio||1)
  canvas.width=Math.max(1,Math.round(canvas.clientWidth*scale))
  canvas.height=Math.max(1,Math.round(canvas.clientHeight*scale))
  if(box)fit()
 }
 resize();arrange()
 new ResizeObserver(resize).observe(canvas)
 if(!districtMode)$('totals').textContent=plan.materialCount+' 种材质　·　'+plan.textureCount+' 张贴图'
 $('focus').disabled=false
 $('hudTools').hidden=$('caption').hidden=false
 $('loading').hidden=true
}
$('assets').onclick=()=>window.open('/assets.html#'+token,'_blank','noopener')
start().catch(error=>{
 $('loading').hidden=false
 const retry=document.createElement('button')
 retry.textContent='重新加载'
 retry.onclick=()=>location.reload()
 $('loading').querySelector('i').replaceWith(retry)
 $('progress').textContent=error.message
})
