// 只读项目自带的 2048² 灰度高度图。ImageBitmap 会把灰度压成 8 位，
// 因此按 PNG 行过滤格式解码，保留原始的高、低两字节。上传时对应 Blender 的 UV0 原点。
export async function brickHeightRG(buffer){
 const input=new DataView(buffer),chunks=[],size=2048,stride=size*2
 if(input.getUint32(0)!==0x89504e47||input.getUint32(4)!==0x0d0a1a0a||
    input.getUint32(12)!==0x49484452||input.getUint32(16)!==size||input.getUint32(20)!==size||
    input.getUint8(24)!==16||input.getUint32(25)!==0)throw Error('需要 Hudson 的 16 位砖墙高度图。')
 for(let i=8;i+12<=input.byteLength;){
  const count=input.getUint32(i),tag=input.getUint32(i+4)
  if(tag===0x49444154)chunks.push(new Uint8Array(buffer,i+8,count))
  if(tag===0x49454e44)break
  i+=count+12
 }
 const stream=new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate'))
 const raw=new Uint8Array(await new Response(stream).arrayBuffer())
 if(raw.length!==(stride+1)*size)throw Error('砖墙高度图数据长度不符。')
 const data=new Uint8Array(stride*size)
 let offset=0
 for(let y=0;y<size;y++){
  const filter=raw[offset++],row=(size-1-y)*stride
  if(filter>4)throw Error('砖墙高度图行格式无效。')
  for(let x=0;x<stride;x++){
   const i=row+x,a=x>=2?data[i-2]:0,b=y?data[i+stride]:0,c=x>=2&&y?data[i+stride-2]:0
   let predictor=0
   if(filter===1)predictor=a
   if(filter===2)predictor=b
   if(filter===3)predictor=(a+b)>>1
   if(filter===4){
    const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c)
    predictor=pa<=pb&&pa<=pc?a:pb<=pc?b:c
   }
   data[i]=raw[offset++]+predictor
  }
 }
 return data
}

export const districtMaterials=`
uniform sampler2D brickHeight;
uniform bool brick;
uniform float repeatCm;

float heightAt(vec2 coord,vec2 dx,vec2 dy){
 return dot(textureGrad(brickHeight,coord,dx,dy).rg,vec2(256.,1.)/257.);
}
// 沿视线从高处向低处步进，越过高度面后在最后两次采样间插值。
// 原始高度范围 20 mm。通过 UV0 对世界坐标的变化率同时处理旋转、比例与镜像。
vec2 relief(vec2 start,vec3 V,vec3 N,vec3 T,vec3 B,float det,vec2 dx,vec2 dy,float fade){
 float facing=dot(V,N);
 if(fade<=.001||facing<.025||abs(det)<1.e-8)return start;
 vec2 ray=vec2(dot(T,V),dot(B,V))*(2.*1.3*fade/(det*max(.18,facing)));
 int count=int(mix(19.,7.,clamp(facing,0.,1.)));
 float dz=1./float(count);
 vec2 pos=start+.5*ray,stepUV=dz*ray;
 float before=1.-heightAt(pos,dx,dy);
 for(int i=1;i<=19;i++){
  pos-=stepUV;
  float after=1.-float(i)*dz-heightAt(pos,dx,dy);
  if(after<=0.)return pos+stepUV*clamp(-after/max(1.e-6,before-after),0.,1.);
  if(i>=count)break;
  before=after;
 }
 return pos;
}

// 与 UE 路面材质一致，按世界空间三轴投影，同时将 DirectX 法线从各自投影面转回世界空间。
void projected(vec3 basisU,vec3 basisV,float w,vec3 p,vec3 dx,vec3 dy,
               inout vec3 albedo,inout vec3 mask,inout vec3 perturb){
 if(w<.0001)return;
 mat3x2 proj=transpose(mat2x3(basisU,basisV));
 vec2 coord=proj*p,s=proj*dx,t=proj*dy;
 albedo+=w*pow(textureGrad(bc,coord,s,t).rgb,vec3(2.2));
 mask+=w*textureGrad(orm,coord,s,t).rgb;
 vec3 a=textureGrad(nmap,coord,s,t).rgb*2.-1.;
 perturb+=w*(basisU*a.x+basisV*a.y)/max(a.z,.2);
}
vec3 pavement(vec3 N,vec3 V){
 vec3 w=N*N;w*=w;w/=dot(w,vec3(1.));
 vec3 p=world/repeatCm,dx=dFdx(p),dy=dFdy(p);
 vec3 X=vec3(1.,0.,0.),Y=X.zxy,Z=X.yzx;
 vec3 albedo=vec3(0.),mask=vec3(0.),perturb=vec3(0.);
 projected(sign(N.x)*Y,Z,w.x,p,dx,dy,albedo,mask,perturb);
 projected(sign(N.y)*Z,X,w.y,p,dx,dy,albedo,mask,perturb);
 projected(sign(N.z)*X,Y,w.z,p,dx,dy,albedo,mask,perturb);
 vec3 bump=normalize(N+.8*perturb);
 // 同步 UE 中的干燥铺装参数，压低雨景源图的湿亮反射。
 bool asphalt=repeatCm==950.;
 albedo*=asphalt?vec3(.78,.80,.84):vec3(.82,.81,.79);
 float rough=asphalt?.57+.32*mask.g:.52+.36*mask.g,metal=mask.b;
 float light=max(dot(bump,sun),0.)*visibility(world+N*1.7);
 vec3 ambient=night?vec3(.11,.13,.22):vec3(.59,.64,.72);
 vec3 direct=night?vec3(.21,.23,.39):vec3(1.9,1.72,1.52);
 vec3 f0=mix(vec3(.08*.30),albedo,metal);
 float expn=mix(190.,5.,rough);
 float spec=pow(max(0.,dot(normalize(V+sun),bump)),expn)*(expn+2.)*.11;
 float grazing=pow(clamp(1.-dot(bump,V),0.,1.),5.);
 vec3 reflected=pow(sky(reflect(-V,bump)),vec3(2.2))*mix(f0,vec3(1.),grazing)*(.22*(1.-rough));
 return displayColor((ambient+light*direct)*albedo*mask.r*(1.-metal)+spec*light*direct*f0+reflected);
}
`
