// WebGL2. Local geometry uses the kits' Z-up data. Transforms already include the basis change.
export function programs(program, multi, mv, atlas = {}) {
  const { dim = 2048, height = 5120, split = 3072, threshold = 96 } = atlas
  if (![dim, height, split, threshold].every(Number.isSafeInteger)) throw Error('Invalid forest dimensions')
  const select = multi ? '#extension GL_ANGLE_multi_draw : require\n' : ''
  const vert = `layout(location=0) in vec3 point;
 layout(location=1) in vec2 uv;
 layout(location=2) in vec4 tint;
 uniform highp sampler2D xforms;
 #ifdef GL_ANGLE_multi_draw
 layout(std140) uniform StartTable{ivec4 starts[1024];};
 #endif
 uniform int start,drawBase;
 uniform mat4 vp;
 uniform mat4 light;
 uniform vec3 midpoint;
 uniform vec3 eye,origin;
 uniform float clock;
 out vec2 tex;
 out vec3 pos;
 out vec4 ink;
 flat out float materialId;
 out vec3 shadow;
 out vec3 baseLit;
 vec4 fetchAt(int i){return texelFetch(xforms,ivec2(i&1023,i>>10),0);}
 void main(){
   materialId=floor(tint.a*255.+.5);
   ${multi ? 'int j=gl_DrawID+drawBase;int idx=starts[j>>2][j&3]+gl_InstanceID;' : 'int idx=start+gl_InstanceID;'}
   int i=idx*3;
   vec4 a=fetchAt(i),b=fetchAt(i+1),c=fetchAt(i+2);
   vec4 local=vec4(point,1.);
   #if PASS==1 || PASS==2 || PASS==4
   if(abs(tint.a-39./255.)<.0001){
    float q=smoothstep(36.,87.,distance(midpoint,vec3(a.w,b.w,c.w)));
    local.x*=q;
    local.z=2.79+(local.z-2.79)*q;
    local.y-=.29*q;
   }
   if(tint.a==21./255. && point.z>.2){
    float sway=sin(clock*1.56+.33*a.w+.162*c.w+.21*point.y);
    local.x+=clamp(point.z*.007,0.,.049)*sway;
   }
   #endif
   vec3 shift=vec3(a.w,b.w,c.w)-origin;
   pos=vec3(dot(a.xyz,local.xyz),dot(b.xyz,local.xyz),dot(c.xyz,local.xyz))+shift;
   #if PASS==3
   {
    float code=round(tint.a*255.)-40.;
    vec2 uvCorner=vec2(code==0.||code==3.?0.:1.,step(1.5,code));
    vec3 look=normalize((midpoint-origin)-pos);
    vec3 side=normalize(cross(vec3(0.,1.,0.),look));
    vec3 up=cross(look,side);
    float extent=uv.y*max(length(a.xyz),length(c.xyz));
    pos+=((2.*uvCorner.x-1.)*side+(2.*uvCorner.y-1.)*up)*extent;
    float slot=uv.x+step(.0,a.x);
    bool low=slot>=${threshold}.;
    float grid=low?${dim / 128}.:${dim / 256}.;
    slot-=low?${threshold}.:0.;
    tex=(vec2(mod(slot,grid),floor(slot/grid))+uvCorner)/grid;
    tex.y=${(dim / height).toFixed(12)}*tex.y+(low?${(split / height).toFixed(12)}:0.);
    ink=vec4(1.,1.,1.,40./255.);
    baseLit=vec3(smoothstep(.035,.49,look.y),2./grid,distance(eye-origin,pos));
    shadow=vec3(0.);
    gl_Position=vp*vec4(pos,1.);return;
   }
   #else
   gl_Position=vp*vec4(pos,1.);
   #if PASS!=0
   if(abs(tint.a-39./255.)<.0001)gl_Position.z-=gl_Position.w*.0000011;
   // Far glass sits 12 mm in front of plaster. Preserve a few D24
   // steps at a kilometre, without changing nearby glass occlusion.
   if(abs(tint.a-27./255.)<.0001)gl_Position.z-=gl_Position.w*.00000072;
   #endif
   tex=uv;ink=tint;shadow=(light*vec4(pos+origin,1.)).xyz*.5+.5;
   // Metric repeating tiles. UV contains the other two components of a plane normal,
   // normalized to 1 on the major axis. No dependence on camera or world translation.
   if(materialId>=64. && materialId<112.){
      int major=int(floor(materialId/16.))-4;
      materialId=mod(materialId,16.);
      // Preserve the original frame marker in ink.a for the fragment stage.
      vec3 sz=max(vec3(.00001),sqrt(a.xyz*a.xyz+b.xyz*b.xyz+c.xyz*c.xyz));
      vec3 localN=major==0 ? vec3(1.,uv) : (major==1 ? vec3(uv.x,1.,uv.y) : vec3(uv,1.));
      vec3 normalM=normalize(localN/sz);
      vec3 along=major==0 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
      along=normalize(along-normalM*dot(normalM,along));
      vec3 across=cross(normalM,along)*(major==1 ? -1. : 1.);
      vec3 coord=point*sz;
      const float stepM[16]=float[16](3.,4.8,2.5,6.,3.3,3.8,3.25,2.4,3.6,6.,7.,6.,1.82,3.6,4.,4.6);
      tex=vec2(dot(coord,along),dot(coord,across))/stepM[int(materialId)];
   }
   baseLit=vec3(point.x,point.z,length((eye-origin)-pos));
   #endif
 }`
  const frag = `in vec2 tex;in vec3 pos;in vec4 ink;flat in float materialId;in vec3 baseLit;in vec3 shadow;
 uniform highp sampler2DArray swatch;
 uniform sampler2D signs,fascia,forest;
 uniform highp sampler2DShadow sun;
 uniform float clock,shadowing,maskOut,evening,mist;
 uniform vec3 direction,lightTint,skyFill,haze;
 uniform vec3 soles[2],warm[10];
 uniform vec4 lamp[10];
 uniform float lamplight,houseLevel;
 uniform vec3 eye,origin;
 out vec4 pixel;
 // Integral of the repeated central strip [0.39,0.61], for any pixel width.
 float strip(float x){return .22*floor(x)+clamp(fract(x)-.39,0.,.22);}
 // Twice-integrated periodic pulse. The linear ramp of its first
 // integral is removed to keep differences well conditioned at grazing angles.
 float primitive(float x){
  float t=fract(x),a=clamp(t-.39,0.,.22);
  return .5*a*a+.22*max(t-.61,0.)-.11*t*t;
 }
 float panes(float x,vec2 jac){
  vec2 h=abs(jac)*.5;
  float a=max(h.x,h.y),b=min(h.x,h.y);
  if(b<.003||a*b<.00018){
   a=max(.0005,a);
   return (strip(x+a)-strip(x-a))/(2.*a);
  }
  return .22+(primitive(x+a+b)-primitive(x+a-b)
             -primitive(x-a+b)+primitive(x-a-b))/(4.*a*b);
 }
 float sinc(float x){return abs(x)<.003?1.:sin(x)/x;}
 void main(){
  float d=baseLit.z;
  float tag=materialId;
  vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
  vec2 a=dFdx(tex),b=dFdy(tex);
  #if PASS==3
  {
   // The colour attachment owns coverage. Empty canopy texels leave both
   // the colour and the actual depth of whatever lies behind them intact.
   vec4 leaves=mix(textureGrad(forest,tex,a,b),textureGrad(forest,tex+vec2(baseLit.y,0.),a,b),baseLit.x);
   if(leaves.a<.33)discard;
   vec3 colour=leaves.rgb/max(.11,leaves.a);
   vec3 air=mix(haze,colour*mix(vec3(1.),vec3(.28,.36,.56),evening),exp2(-mist*d));
   pixel=vec4(air,.25+.75*smoothstep(.33,.78,leaves.a));return;
  }
  #else
  vec3 col=ink.rgb;
  #if PASS==2
  if(tag==28.&&d<14.5)discard;
  if((tag==18.||tag==23.)&&!gl_FrontFacing&&d<16.)discard;
  #endif
  if(tag<16.&&d<112.){
   vec2 tileSpace=fract(tex);
   if(ink.a>63.5/255.&&(tag==13.||tag==2.||tag==6.||tag==5.)){
      // Mirror at noisy tile borders rather than stepping between unrelated edge colours.
      // Each sample keeps unit UV scale, and the mip footprint follows the signed derivative.
      vec2 phase=mod(tex+vec2(.411,.323),2.);
      vec2 dir=1.-2.*step(vec2(1.),phase);
      tileSpace=1.-abs(phase-1.);
      a*=dir;
      b*=dir;
   }
   vec3 tc=vec3(.003+.994*tileSpace,tag);
   col*=mix(textureGrad(swatch,tc,a*.994,b*.994).rgb*1.056,vec3(1.),smoothstep(74.,112.,d));
  }
  float slope=abs(dFdx(shadow.z))+abs(dFdy(shadow.z));
  float shade=1.;
  // A shadow cannot change emissive panes or surfaces facing away
  // from the sun. Skip their four comparison samples exactly.
  float cosine=max(0.,dot(n,direction));
  bool useSun=cosine>0.&&tag!=17.&&tag!=22.;
  #if PASS!=0
  useSun=useSun&&tag!=18.&&tag!=23.&&tag!=27.&&tag!=28.&&tag!=39.&&tag!=19.;
  #endif
  if(useSun&&shadowing>.5&&max(abs(shadow.x-.5),abs(shadow.y-.5))<.499&&shadow.z>0.&&shadow.z<1.)
  {
   vec3 at=shadow-vec3(0,0,.00065+min(.0012,slope));
   vec2 d1=vec2(.43,.19)/1536.;
   vec2 d2=vec2(-d1.y,d1.x);
   shade=.25*(texture(sun,at+vec3(d1,0.))+texture(sun,at-vec3(d1,0.))+
              texture(sun,at+vec3(d2,0.))+texture(sun,at-vec3(d2,0.)));
  }
  float diff=cosine*shade;
  vec3 hemi=skyFill*(.95+.31*n.y);
  vec3 lit=col*sqrt(max(vec3(.034),hemi+lightTint*diff));
  #if PASS!=0
  if(tag==16.||tag==20.)lit=col*textureGrad(signs,tex,a,b).rgb*(.94+.13*diff);
  if(tag==39.)lit=textureGrad(fascia,tex,a,b).rgb;
  #endif
  if(tag==17.||tag==22.)lit=col*1.11;
  #if PASS!=0
  float grid=baseLit.x*.59;
  vec2 delta=vec2(dFdx(grid),dFdy(grid));
  vec2 dx=dFdx(pos.xz)*.5,dy=dFdy(pos.xz)*.5;
  if(tag==18.||tag==23.||tag==28.||tag==27.){
   lit=mix(col*vec3(.54,.75,.87),vec3(.62,.76,.89),.22);
   if(tag==27.){
    float covered=clamp(panes(grid,delta),0.,1.);
    lit*=.985-.155*covered;
   }
  }
  if(tag==19.){
   // Integrate the product of the original waves over the pixel footprint.
   vec2 wave=pos.xz+origin.xz;
   vec2 lo=vec2(-1.03,1.93),hi=vec2(1.47,2.71);
   float r=.5*(cos(dot(wave,lo)+clock*2.35)*sinc(dot(dx,lo))*sinc(dot(dy,lo))
              -cos(dot(wave,hi)+clock*.35)*sinc(dot(dx,hi))*sinc(dot(dy,hi)));
   r*=1.-smoothstep(55.,198.,d);
   float edge=1.-clamp((eye.y-origin.y-pos.y)/max(d,.01),.0,1.);
   lit=mix(col*vec3(.82,1.05,1.14),vec3(.55,.795,.945),edge*edge*.60)+.042*r;
  }
  #endif
  if(evening>.0){
   if(tag==18.||tag==23.||tag==27.||tag==28.)lit=mix(lit,vec3(.91,.71,.44)*col,evening*.84);
   if(tag==19.||tag==16.||tag==20.)lit*=mix(vec3(1.),vec3(.31,.4,.62),evening);
  }
  if(d<32.&&lamplight>.01){
   vec3 local=vec3(0.);
   for(int j=0;j<10;j++){
    vec3 l=lamp[j].xyz-(pos+origin);
    float d2=dot(l,l);
    if(d2<110.)local+=warm[j]*lamp[j].w*max(0.,1.-.009*d2)*
      (.24+.76*max(0.,dot(n,l)*inversesqrt(max(.001,d2))))/(1.6+d2);
   }
   lit=sqrt(lit*lit+col*col*local*lamplight*(1.-smoothstep(21.,32.,d)));
  }
  if(n.y>.62&&d<12.)for(int k=0;k<2;k++){
   vec3 foot=soles[k]-(pos+origin);
   float shadowContact=(1.-smoothstep(.065,.37,foot.y))*smoothstep(-.04,.02,foot.y);
   lit*=1.-.28*shadowContact*(1.-smoothstep(.001,.07,dot(foot.xz,foot.xz)));
  }
  lit*=sqrt(houseLevel);
  float air=exp2(-mist*d);
  float keep=1.;
  if(tag!=16.&&tag!=20.&&tag!=39.)keep=1.-maskOut*smoothstep(11.,52.,d);
  // Preserve the distance filter in [0.25,1]. Only a clear pixel has alpha zero.
  pixel=vec4(mix(haze,lit,air),.25+.75*keep);
  #endif
 }`
  // Separate solid, mixed opaque, window cutouts and foliage. Only the
  // last two can discard a fragment.
  const passes = (header, v) =>
    [0, 1, 2, 3].map(k => {
      const macro = '#define PASS ' + k + '\n'
      return program(header + macro + v, macro + frag)
    })
  // Depth prefill for the closest window and wall batches. The same
  // geometry, deformation and pane rules as the colour shader are required.
  const zOnly = `in vec4 ink;flat in float materialId;in vec3 baseLit;out vec4 mask;
 void main(){
  float tag=materialId;
  if(tag==28.&&baseLit.z<14.5)discard;
  if((tag==18.||tag==23.)&&!gl_FrontFacing&&baseLit.z<16.)discard;
  mask=vec4(0.);
 }`
  const out = {
    world: passes(select, vert),
    depth: program(select + '#define PASS 4\n' + vert, 'void main(){}'),
  }
  if (mv)
    try {
      const right = vert
        .replace('uniform mat4 vp;', 'uniform mat4 vp,vpR;')
        .replaceAll('gl_Position=vp*', 'gl_Position=(gl_ViewID_OVR==0u?vp:vpR)*')
      out.pre = program(
        '#extension GL_OVR_multiview2 : require\n' +
          select +
          '#define PASS 2\nlayout(num_views=2) in;\n' +
          right,
        zOnly,
      )
      out.pair = passes(
        '#extension GL_OVR_multiview2 : require\n' + select,
        'layout(num_views=2) in;\n' + right,
      )
    } catch (e) {
      console.warn('立体绘制将改为逐眼提交', e)
    }
  return out
}
