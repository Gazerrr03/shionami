/* 单栋查看器。WebGL 2 离线渲染，不依赖 CDN。单位使用米，正面朝局部 -Y。 */
(function () {
  'use strict';
  const TAU=Math.PI*2, rad=n=>n*TAU/360, clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const unit=a=>{const n=Math.hypot(...a)||1;return a.map(x=>x/n);};
  const light=unit([-.64,-.52,1.26]), lx=unit([-light[1],light[0],0]);
  const ly=[-light[2]*lx[1],light[2]*lx[0],light[0]*lx[1]-light[1]*lx[0]];
  const adNames=['Signs','WatchA','WatchB','Horizon'];
  const adUnits={adSigns:6,adWatchA:7,adWatchB:8,adHorizon:9};
  // 与 city_plan.compile_panels 共用墙段坐标，材质索引 64 起，避开成品立面 UV1 图层。
  const panelKinds=['oak','walnut','plaster','trim','concrete','metal','stone','brick'];
  const panelUnits={ipOak:10,ipWalnut:11,ipPlaster:12,ipTrim:13};
  const panelNames=Object.keys(panelUnits);
  const vertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 pos;
    layout(location=1) in vec3 norm;
    layout(location=2) in vec3 tint;
    layout(location=3) in float role;
    layout(location=4) in float floorID;
    uniform vec3 focus, rightVec, upVec, eyeVec, sun, side, sky;
    uniform vec2 size, offset;
    uniform float depthRange, perspective, extent, cut, top, shadow;
    out vec3 N, P, base, shadowPos;
    flat out vec2 opening;
    flat out float paneLevel;
    flat out int windowCode;
    flat out int style;
    void main(){
      vec3 delta=pos-focus;
      vec3 projected=vec3(dot(delta,side),dot(delta,sky),-dot(delta,sun))/extent;
      shadowPos=projected*.5+.5;
      float depth=dot(delta,eyeVec);
      float k=1.-depth*perspective;
      vec2 xy=vec2(dot(delta,rightVec),dot(delta,upVec));
      gl_Position=shadow>.5 ? vec4(projected,1.) : vec4((xy+offset*k)*size,-depth/depthRange,k);
      if(cut>.5 && (floorID>0. && floorID!=cut || role==8.)) gl_Position=vec4(2.,2.,2.,1.);
      N=norm; P=pos; base=tint; style=int(role);
      paneLevel=floorID;
      opening=abs(tint.xy)*2.;windowCode=style>=64?int(tint.z):int(tint.z+.5);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    precision highp int;
    in vec3 N,P,base,shadowPos;
    flat in vec2 opening;
    flat in float paneLevel;
    uniform highp sampler2D openingAtlas;
    uniform vec3 maskDims, maskPlacement;
    flat in int windowCode;
    flat in int style;
    uniform vec3 eyeVec, sun, wallColor, trimColor, focus;
    uniform float extent, top, cut, gridStep, night, roomRatio, mapsReady, perspective;
    uniform int material;
    uniform highp sampler2DShadow depthMap;
    uniform highp sampler2DArray tileBC, tileNRM;
    uniform highp sampler2DArray trimBC, trimNRM;
    uniform highp sampler2D roomMap;
    uniform highp sampler2D adSigns,adWatchA,adWatchB,adHorizon;
    uniform highp sampler2D ipOak,ipWalnut,ipPlaster,ipTrim;
    uniform int panelReady;
    uniform int adReady;
    uniform float roomsReady, customModel, streetFinish;
    out vec4 color;
    float hash21(vec2 v){
      vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
    }
    float grid(vec2 uv, float strength){
      vec2 fw=max(fwidth(uv),vec2(.00001));
      vec2 d=abs(fract(uv+.5)-.5)/fw;
      return (1.-smoothstep(.0,strength,min(d.x,d.y)))*(1.-smoothstep(.25,.7,max(fw.x,fw.y)));
    }
    float exposure(vec3 n){
      if(any(lessThan(shadowPos,vec3(.001)))||any(greaterThan(shadowPos,vec3(.999)))) return 1.;
      vec2 stepSize=1./vec2(textureSize(depthMap,0));
      float slope=1.-max(.0,dot(n,sun));
      float depth=shadowPos.z-(1.52+2.2*slope)*stepSize.x;
      float result=0.;
      for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
        result+=texture(depthMap,vec3(shadowPos.xy+vec2(i,j)*stepSize*1.24,depth));
      }
      return result/9.;
    }
    vec3 surface(vec3 albedo, vec3 n){
      vec2 uv=abs(n.z)>.7 ? P.xy : vec2(abs(n.y)>abs(n.x)?P.x:P.y,P.z);
      // 在局部建筑真实米制坐标上示意面材。缩放建筑时保持砖、板、纹理的物理尺度。
      if(material==1){
        albedo*=.955+.082*noise(uv*1.9)+.03*noise(uv*39.)-.030*grid(uv/vec2(1.2,2.4),.9);
      } else if(material==2){
        albedo*=1.+.12*sin(uv.y*.31+uv.x*.15)+.08*hash21(floor(uv/vec2(1.2,2.4)))-.16*grid(uv/vec2(1.2,2.4),.93);
      } else if(material==3){
        vec2 t=uv/vec2(1.2,.6);
        albedo*=.94+.09*hash21(floor(t))+.04*noise(uv*6.)-.105*grid(t,.92);
      } else if(material==4){
        vec2 t=uv/vec2(.24,.08);
        t.x+=mod(floor(t.y),2.)*.5;
        float fade=1.-smoothstep(.45,1.0,max(fwidth(uv.x/.24),fwidth(uv.y/.08)));
        albedo*=1.+fade*(-.13+.26*hash21(floor(t)));
        albedo=mix(albedo,vec3(.68,.64,.59),grid(t,.85)*fade*.82);
        albedo*=.96+.08*noise(uv*2.);
      }
      return albedo;
    }
    vec3 linearRGB(vec3 v){
      v=max(v,vec3(0.));
      return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));
    }
    vec3 screenRGB(vec3 v){
      v=max(v,vec3(0.));
      return mix(12.92*v,1.055*pow(v,vec3(1./2.4))-.055,step(vec3(.0031308),v));
    }
    // 使用屏幕导数构建切线基。镜像 UV 的手性来自行列式，光照仍在局部米制空间中计算。
    vec3 normalMapped(vec3 n,vec2 uv,vec2 xy,float weight){
      vec3 x=dFdx(P),y=dFdy(P);
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      float d=dx.x*dy.y-dy.x*dx.y;
      if(abs(d)<1e-12)return n;
      vec3 t=(x*dy.y-y*dx.y)*sign(d);
      vec3 b=(y*dx.x-x*dy.x)*sign(d);
      t-=n*dot(n,t);b-=n*dot(n,b);
      if(dot(t,t)<1.e-18||dot(b,b)<1.e-18)return n;
      xy=(xy*2.-1.)*weight;
      return normalize(n*sqrt(max(.003,1.-dot(xy,xy)))+normalize(t)*xy.x+normalize(b)*xy.y);
    }
    // GGX 分布、Smith 可见性和 Schlick 菲涅耳。半球环境单独计入 AO。
    vec3 physical(vec3 baseColor,vec3 n,vec3 view,float ao,float rough,float metal,float spec,float shade){
      const float PI=3.14159265;
      vec3 h=normalize(view+sun);
      float nv=clamp(dot(n,view),.001,1.);
      float nl=clamp(dot(n,sun),0.,1.);
      float nh=clamp(dot(n,h),0.,1.);
      float vh=clamp(dot(view,h),0.,1.);
      float a=rough*rough, a2=a*a;
      float k=nh*nh*(a2-1.)+1.;
      float D=a2/max(PI*k*k,.000001);
      float G=.5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),.00001);
      vec3 f0=mix(vec3(.08*spec),baseColor,metal);
      vec3 F=f0+(1.-f0)*pow(1.-vh,5.);
      vec3 diffuse=baseColor*(1.-metal)*(1.-F)/PI;
      vec3 direct=(diffuse+D*G*F)*nl*shade*mix(vec3(3.48,3.29,3.),vec3(.40,.55,.78),night);
      vec3 sky=mix(vec3(.43,.51,.61),vec3(.07,.122,.18),night);
      sky*=.82+.18*max(0.,n.z)+.19*smoothstep(.01,2.,P.z);
      vec3 ref=reflect(-view,n);
      float horizon=smoothstep(-.4-rough*.4,.38+rough*.4,ref.z);
      vec3 dome=mix(vec3(.16,.17,.19),vec3(.76,.88,1.),horizon);
      dome+=vec3(.36,.33,.29)*(1.-rough)*smoothstep(.92,1.,cos(ref.x*6.+ref.y*3.));
      dome*=mix(vec3(1.),vec3(.12,.24,.39),night);
      vec3 fres=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
      vec3 indirect=baseColor*sky*(1.-metal)*(1.-fres)+fres*dome*(1.-.38*rough);
      vec3 result=direct+indirect*ao;
      vec3 peak=max(result-.75,vec3(0.));
      return screenRGB(min(result,vec3(.75))+peak/(1.+4.*peak));
    }
    vec3 litSurface(vec3 tint,vec3 n,vec3 view,float shade){
      bool trim=style==12, authored=trim||style==11;
      // 48–52 是可独立染色的建筑表面，保留母件贴图和内墙各自的编码区间。
      bool localFinish=style>=48&&style<53;
      bool applyWall=localFinish||style==1||style==10||style==11||(style==5&&material>0);
      bool profile=style>=40&&style<=45;
      bool strip=style==4||trim||profile;
      int i=clamp(localFinish?style-48:material-1,0,3);
      vec3 references[4]=vec3[4](vec3(174,166,155),vec3(58,65,70),vec3(202,188,172),vec3(147,89,61));
      vec4 gains[4]=vec4[4](vec4(1.04,.98,.5,1.18),vec4(.98,.85,.5,.83),
                             vec4(1.02,.92,.5,1.08),vec4(1.,.95,.5,1.30));
      vec4 gain=gains[i];
      vec3 bc=linearRGB(tint);
      float ao=1.,rough=strip?.35:applyWall&&i==1?.37:.63,metal=strip?.55:0.,spec=.5;
      if(style==52){
        vec2 uv=abs(n.z)>.7?P.xy:vec2(dot(P.xy,normalize(vec2(-n.y,n.x))),-P.z);
        if((panelReady&1)!=0)bc*=texture(ipOak,uv/2.4).rgb/linearRGB(vec3(161,126,87)/255.);
        rough=.49;
      } else if(profile){
        bool plinth=style==44, accent=style==40||style==41||style==43;
        bc=linearRGB(plinth?wallColor:accent?trimColor:vec3(.20,.23,.26));
        if(mapsReady>.5){
          vec2 uv=base.xy;
          vec3 at=vec3(uv,float(5+i));
          // 每个像素把滤波足迹约束在独立条带的保护区，墙面仍可用完整 mip。
          float lod=clamp(log2(max(.001,512.*max(length(dFdx(uv)),length(dFdy(uv))))),0.,2.);
          vec4 c=textureLod(trimBC,at,lod),p=textureLod(trimNRM,at,lod);
          bc=c.rgb*(plinth?.63*(.76+.24*bc/.351533):accent?.56+.44*bc/.351533:vec3(1.));
          ao=c.a;rough=p.b;metal=p.a;n=normalMapped(n,uv,p.rg,1.);
        }
      } else if(mapsReady>.5&&style>=20&&style<34){
        vec3 at=vec3(base.xy,float(style-20+4));
        vec4 c=texture(tileBC,at),p=texture(tileNRM,at);
        bc=c.rgb*linearRGB(wallColor);ao=c.a;rough=p.b;metal=p.a;
        n=normalMapped(n,base.xy,p.rg,1.);
      } else if(mapsReady>.5&&(applyWall||trim)){
        float period=i==0?2.4:i==1?2.:i==2?1.6:1.92;
        vec2 projected=abs(n.z)>.7?P.xy:vec2(dot(P.xy,normalize(vec2(-n.y,n.x))),-P.z);
        vec2 uv=authored?base.xy*(trim?1.:4./period):projected/period;
        vec3 at=vec3(uv,trim?0.:float(1+i));
        vec4 c=texture(trimBC,at),p=texture(trimNRM,at);
        ao=c.a;
        rough=clamp(p.b*(trim?gain.w:gain.x),.12,.98);metal=p.a;spec=trim?.5:gain.z;
        bc=c.rgb*(trim?(.52+.48*linearRGB(trimColor)/.351533):
                      linearRGB(localFinish?tint:wallColor)/max(vec3(.004),linearRGB(references[i]/255.)));
        if(style==10)bc*=.58;
        n=normalMapped(n,uv,p.rg,trim?.83:gain.y);
      }
      if(streetFinish>.5&&applyWall&&!authored){
        // 近地面收暗，保留用户选定的底色和纹理周期。仅用于独栋预览，UE 由场景光照负责。
        float foot=1.-smoothstep(0.,.55,P.z);
        ao*=1.-.28*foot;
        rough=mix(rough,max(.42,rough),foot);
      }
      return physical(clamp(bc,0.,1.),n,view,ao,rough,metal,spec,shade);
    }
    // 内墙用独立的色号，不受外墙切换、门洞分割或墙线反向影响。
    vec3 panelSurface(vec3 n,vec3 view,float shade){
      int i=style-64;
      vec3 ref[8]=vec3[8](vec3(161,126,87),vec3(114,110,105),vec3(171,163,160),vec3(255),
        vec3(181,186,191),vec3(69,83,97),vec3(134,127,117),vec3(121,103,91));
      vec3 tint=vec3((windowCode>>16)&255,(windowCode>>8)&255,windowCode&255)/255.;
      vec3 bc=linearRGB(tint);
      float ao=1.,rough=.68,metal=0.,spec=.5;
      if(i<4){
        if((panelReady&(1<<i))!=0){
          vec3 tex;
          if(i==0)tex=texture(ipOak,base.xy).rgb;
          else if(i==1)tex=texture(ipWalnut,base.xy).rgb;
          else if(i==2)tex=texture(ipPlaster,base.xy).rgb;
          else tex=texture(ipTrim,base.xy).rgb;
          bc*=tex/linearRGB(ref[i]/255.);
        }else if(i==3)bc=vec3(.18,.17,.15);
        rough=i==2?.81:i==3?.39:i==0?.49:.54;
        if(i==3)metal=.42;
      }else if(mapsReady>.5){
        vec3 uv=vec3(base.xy,float(i-4));
        vec4 albedo=texture(tileBC,uv),props=texture(tileNRM,uv);
        vec3 gain[4]=vec3[4](vec3(1.44,.94,.42),vec3(.68,.38,.56),vec3(1.90,.78,.46),vec3(1.06,.83,.42));
        vec3 g=gain[i-4];
        bc*=albedo.rgb/linearRGB(ref[i]/255.);
        ao=albedo.a;metal=props.a;rough=clamp(props.b*g.x,.12,.98);spec=g.z;
        n=normalMapped(n,base.xy,props.rg,g.y);
      }
      return physical(clamp(bc,0.,1.),n,view,ao,rough,metal,spec,shade);
    }
    // 与 CityInterior.hlsl 共用房间比例、背景五面和三层预乘透明遮挡。
    vec3 interior(vec3 view,vec3 n,vec2 dims,vec2 pane,int variant,float phase){
      float h=max(280.,dims.y);
      float bays=max(1.,floor(dims.x/(1.5*h)+.75));
      float span=dims.x/bays;
      h=max(h,span/1.5);
      vec2 room=vec2(1.5,1.)*h;
      vec2 aperture=vec2(span,dims.y);
      float tileX=pane.x*bays,bay=min(floor(tileX),bays-1.);
      vec2 screen=vec2(tileX-bay,pane.y);
      float shift=fract(phase*.9999+bay*.618034);
      float facing=max(.0001,dot(n,view));
      vec2 uv=clamp((screen*aperture+(room-aperture)*vec2(.26+.48*shift,.37))/room,0.,1.);
      vec3 right=cross(n,vec3(0,0,1));
      vec2 dir=vec2(-dot(view,right),view.z)*vec2(3.2/4.2,3.2/2.8)/facing;
      vec2 tile=vec2(variant%2,variant/2)*2048.+16.;
      bool bright=variant==2||variant==5||variant==6||variant==7;
      variant=variant%4;
      vec2 t=mix(uv,1.-uv,step(vec2(0.),dir))/max(abs(dir),vec2(1.e-7));
      float depth=min(1.,min(t.x,t.y));
      vec2 hit=clamp(uv+dir*depth,0.,1.);
      vec2 coord=hit;
      vec4 rect=vec4(0,0,1152,768);
      if(depth<1.){
        if(t.x<=t.y){
          coord=vec2(dir.x>0.?1.-depth:depth,hit.y);
          rect=vec4(dir.x>0.?1616.:1184.,0,400,768);
        }else{
          coord=vec2(hit.x,dir.y>0.?1.-depth:depth);
          rect=vec4(1184,dir.y>0.?800.:1216.,832,384);
        }
      }
      vec2 footprint=pane*dims/room*vec2(288,192);
      float lod=clamp(log2(max(1.,max(length(dFdx(footprint)),length(dFdy(footprint))))),0.,2.);
      vec3 light=textureLod(roomMap,(tile+rect.xy+.5+coord*(rect.zw-1.))/vec2(4096.,8192.),lod).rgb;
      float mid=(variant==0?1.87:variant==3?1.65:1.98)/3.2;
      float nearD=(variant==0?.45:variant==1?1.09:variant==2?.74:.89)/3.2;
      float topD=(variant==0?.67:variant==1?1.46:variant==2?.94:.19)/3.2;
      vec2 q=uv+dir*mid;
      vec4 plate=textureLod(roomMap,(tile+vec2(.5,800.5)+clamp(q,0.,1.)*vec2(1151,767))/vec2(4096.,8192.),lod);
      if(depth>=mid)light=light*(1.-plate.a)+plate.rgb;
      q=uv+dir*nearD;q.y=(q.y-1.)*(2.8/1.52)+1.;
      plate=textureLod(roomMap,(tile+vec2(.5,1600.5)+clamp(q,0.,1.)*vec2(1151,415))/vec2(4096.,8192.),lod);
      if(depth>=nearD&&q.y>=0.)light=light*(1.-plate.a)+plate.rgb;
      q=uv+dir*topD;q.y*=2.8/1.94;
      plate=textureLod(roomMap,(tile+vec2(1184.5,1632.5)+clamp(q,0.,1.)*vec2(831,383))/vec2(4096.,8192.),lod);
      if(depth>=topD&&q.y<=1.)light=light*(1.-plate.a)+plate.rgb;
      vec2 edge=min(screen,1.-screen)*aperture;
      float reveal=mix(.22,1.,smoothstep(0.,8.5,min(edge.x,edge.y)));
      float graze=pow(1.-clamp(facing,0.,1.),3.1);
      float gain=(bright?.76+.27*phase:.32+.36*phase)*1.35*(.93+.14*shift);
      return screenRGB(vec3(.004,.011,.023)+light*gain*reveal*(1.-.94*graze));
    }
    void main(){
      // 屏面和实体使用同一套深度与透视插值，框、挑檐和前景建筑都能遮挡原图。
      if(style>=15&&style<=18){
        int index=style-15;
        vec3 art;
        if((adReady&(1<<index))==0){
          int rgb=int(base.z);
          art=vec3((rgb>>16)&255,(rgb>>8)&255,rgb&255)/255.;
        }else if(index==0)art=texture(adSigns,base.xy).rgb;
        else if(index==1)art=texture(adWatchA,base.xy).rgb;
        else if(index==2)art=texture(adWatchB,base.xy).rgb;
        else art=texture(adHorizon,base.xy).rgb;
        color=vec4(mix(art,art*(1.13-.13*art),night),1.);
        return;
      }
      vec3 n=normalize(N);
      float facing=max(0.,dot(n,sun)), shade=exposure(n);
      if(style==7){
        float fade=1.-smoothstep(.18,1.18,length((P.xy-focus.xy)/extent));
        vec3 ground=mix(vec3(.935,.951,.96),vec3(.875,.906,.927),fade);
        ground=mix(ground,vec3(.12,.176,.235),night);
        float d=grid(P.xy/gridStep,1.)*.039+grid(P.xy/gridStep/5.,1.)*.066;
        ground-=vec3(d*fade)*(1.-.55*night);
        ground*=1.-(.22-.092*night)*(1.-shade)*fade;
        color=vec4(ground,1.);return;
      }
      if(style==8){
        color=vec4(mix(vec3(.82,.865,.887),vec3(.21,.27,.32),night)*(.94+.06*facing),1.);
        return;
      }
      vec3 a=base;
      if(style==1 || style==10 || (style==5 && material>0)){
        a=mapsReady>.5?wallColor:surface(wallColor,n);
        if(style==10) a*=.77;
      }
      if(style==4) a=trimColor;
      if((style==5 || style==6) && material==0) a*=wallColor;
      if(style==6 && material>0) a*=pow(.2+.8*pow(wallColor,vec3(2.2))/.351533,vec3(.4545));
      vec3 view=normalize(eyeVec-(P-focus)*perspective);
      vec3 result;
      if(style>=64)result=panelSurface(n,view,shade);
      else if(style==2||style==13||style==14){
        // 清玻的正视反射约 4%。光源方向与立面法线决定反射，室内透射单独计算。
        float paneTint=style==13?float(windowCode%1000)/1000.:.5;
        vec3 dir=reflect(-view,n);
        float elevation=dir.z+(paneTint-.5)*.014;
        float f=.04+.96*pow(1.-clamp(abs(dot(view,n)),0.,1.),5.);
        float horizon=smoothstep(-.15,.16,elevation);
        vec2 ray=dir.xy/max(.13,elevation+.26);
        float clouds=smoothstep(.38,.79,.67*noise(ray*1.4)+.33*noise(ray*3.4));
        vec3 daylight=mix(vec3(.28,.26,.25),mix(vec3(.64,.89,1.18),vec3(1.32,1.37,1.4),clouds),horizon);
        vec3 env=daylight*mix(1.7,.13,night)+
                 vec3(2.8,2.42,2.05)*pow(max(dot(dir,sun),0.),160.)*shade*(1.-night);
        vec3 window=screenRGB(env*f);
        if(style==14){
          // 首层开放门厅透视实际几何。混合在画布色域内进行，保留正视的清透感。
          float alpha=clamp(.105+.89*f,.13,.97);
          color=vec4(screenRGB(env*.47),alpha);
          return;
        }
        float room=hash21(vec2(floor((P.x+P.y)*.26),floor(P.z/3.2)));
        int variant=style==13?windowCode/100000:int(floor(hash21(floor(P.xy/4.))*4.));
        float shift=style==13?float(windowCode%1000)/1000.:room;
        bool lit=style==13?float(windowCode/1000%100)+.5<roomRatio*100.:
                           customModel<.5&&room<roomRatio;
        vec3 inside=mix(vec3(.019,.027,.034),vec3(.002,.004,.007),night);
        if(style==13||(lit&&night>.5)){
          vec2 dims=style==13?opening:vec2(420.,310.);
          vec2 pane=style==13?clamp(base.xy/dims+.5,0.,1.):fract(vec2(dot(P.xy,vec2(n.y,-n.x))/4.2,-P.z/3.1));
          if(roomsReady>.5){
            vec3 roomLight=linearRGB(interior(view,n,dims,pane,variant,shift));
            vec3 ambient=vec3(.18,.21,.24)*(.72+.28*shade);
            inside+=roomLight*mix(ambient,lit?vec3(1.):vec3(.008),night);
          }else if(lit&&night>.5)inside=variant%2==0?vec3(.93,.55,.20):vec3(.32,.61,.82);
        }
        float edge=1.;
        if(style==13){
          vec2 gap=max(vec2(0.),opening*.5-abs(base.xy));
          edge=mix(.49,1.,smoothstep(0.,3.,min(gap.x,gap.y)));
        }
        vec3 transmission=inside*vec3(.86,.94,.93)*(.91+.09*paneTint);
        result=screenRGB(edge*mix(transmission,env,f));
        // 房间采样始终使用原有净宽高。窗框贴图只在外层裁出亮窗，不改变室内透视和楼层种子。
        if(style==13&&lit&&night>.5&&maskDims.z>0.&&paneLevel>=maskDims.z){
          vec2 uv=clamp(vec2(-base.x,base.y)/opening+.5,0.,1.);
          vec2 q=(uv-.5*(1.-maskDims.xy)*(1.+maskPlacement.xy))/maskDims.xy;
          vec2 at=(vec2(256.*maskPlacement.z,0.)+8.5+239.*clamp(q,0.,1.))/vec2(1024.,256.);
          vec3 m=texture(openingAtlas,at).rgb;
          if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))m=vec3(0.);
          vec3 cover=vec3(.012,.023,.035)*(1.-.55*m.b)+vec3(.069,.095,.117)*m.g;
          result=mix(screenRGB(cover)*.62+window*.05,result,m.r);
        }
      } else if(style==3){
        result=mix(a,a*1.22+.13,night);
      } else result=litSurface(a,n,view,shade);
      color=vec4(result,1.);
    }`;
  const depthFragment=`#version 300 es
    precision highp float;
    void main(){}
  `;
  const palettes={
    wall:[1,'#B0B5B6'],base:[10,'#777E85'],trim:[4,'#B88753'],frame:[0,'#293D49'],
    glass:[2,'#4F7A93'],roof:[0,'#788994'],floor:[0,'#969A97'],rail:[0,'#536771'],
    accent:[4,'#BF925D'],light:[3,'#FFDB9A'],door:[0,'#3B525C'],sign:[4,'#BE9569'],
    zone_stone:[0,'#CEC4AD'],zone_wood:[0,'#B5845C'],zone_soft:[0,'#63898A'],inner:[0,'#63635E'],ip_trim:[0,'#615951'],ground:[7,'#DEE6EA'],neighbor:[8,'#CDD6DA']
  };
  for(const p of Object.values(palettes))p[1]=rgb(p[1]);
  // 单次生成紧凑的交错顶点。颜色/材质、剖层、视角变化只更新 uniform。
  const shapes={box:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],
    wedge:[[-.5,-.5],[.5,-.5],[-.5,.5]],
    quarter:[[-.5,-.5],...Array.from({length:17},(_,i)=>[Math.cos(i*TAU/64)-.5,Math.sin(i*TAU/64)-.5])]};
  let capProfile;
  function interiorCap(){
    if(capProfile)return capProfile;
    // 使用 wall_mesh.py 的成品 2×13 cm 截面和唯一接缝，并在变宽时保持同一张 UV0。
    const ring=[];
    for(let k=0;k<4;k++)for(let n=0;n<6;n++){
      const j=k%2?5-n:n,t=rad([0,22.5,45,45,67.5,90][j]);
      const x=(j<3 ? .84 : .6)+.16*Math.cos(t),y=(j<3?6.1:6.34)+.16*Math.sin(t);
      ring.push([(k===1||k===2?-x:x)/2,(k<2?y:-y)/13]);
    }
    ring.push(...ring.splice(0,11));
    const lengths=[0];
    ring.forEach(([x,y],i)=>{
      const [a,b]=ring[(i+1)%ring.length];
      lengths.push(lengths[i]+Math.hypot((a-x)*2,(b-y)*13));
    });
    return capProfile={ring,v:lengths.map(x=>x/lengths.at(-1))};
  }
  function panelUV(r,model,index){
    const [key,,,x,y,z,w,,h,yaw,floor]=r;
    const term=key.slice(key.lastIndexOf('/')+1);
    const u=Math.cos(rad(yaw)),v=Math.sin(rad(yaw));
    const sign=u>1e-6||Math.abs(u)<=1e-6&&v>0?1:-1;
    const left=(x*u+y*v-w*.5)*sign;
    const fract=x=>x-Math.floor(x);
    if(index===3){
      const band=term.startsWith('base')?0:term.startsWith('crown')?1:term.startsWith('end')?3:2;
      const jamb=term==='left'||term==='right',cap=band===3;
      return {cap,jamb,angle:yaw+(term==='endA'?180:0),sx:jamb||cap?h/100:sign*w/100,
        ox:jamb||cap?0:fract(left/100),sy:224/1024,oy:(band*256+16)/1024};
    }
    // 实墙、门洞过梁和玻璃隔断上方封板共用同一个室内净顶，不另猜屋面板厚度。
    const base=(model.levelsCm?.[floor-1]||0)+(floor===1?3:18);
    const top=z+h/2;
    const nominal=window.CityPlan?.finishes?.[panelKinds[index]]?.periodCm??[180,180,240,100,300,240,240,320][index];
    const period=Math.max(nominal,top-base);
    return {angle:yaw,sx:sign*w/period,ox:fract(left/period),sy:h/period,oy:(period-(top-base))*.5/period};
  }
  // 顶部像素、高度，顺序与 FacadePBR 的 UV.json 以及 UE 临时材质键一致。
  const profiles={sign:[40,8,192],trim:[41,216,144],door:[42,376,96],accent:[43,488,96],
                  base:[44,600,208],frame:[45,824,192],rail:[45,824,192]};
  class Buffer {
    constructor(count=4096){this.raw=new Float32Array(count*11);this.used=0;this.ads=new Map();}
    vertex(x,y,z,n,col,r,f){
      let i=this.used;
      if (i+11>this.raw.length){
        const next=new Float32Array(this.raw.length*2);
        next.set(this.raw);this.raw=next;
      }
      const a=this.raw;
      a[i++]=x; a[i++]=y; a[i++]=z; a[i++]=n[0]; a[i++]=n[1]; a[i++]=n[2];
      a[i++]=col[0];a[i++]=col[1];a[i++]=col[2];a[i++]=r;a[i++]=f;
      this.used=i;
    }
    prism(ring,lo,hi,role,level=0,profile=null){
      if(role.startsWith('env_oak_'))this.panelMask=(this.panelMask||0)|1;
      const local=role.startsWith('env_')?['concrete','metal','stone','brick','oak'].indexOf(role.split('_')[1]):-1;
      const [r,col]=local>=0?[48+local,rgb('#'+role.slice(-6))]:palettes[role] || (/^ip_[a-z]+_[A-F0-9]{6}$/.test(role)?[0,rgb('#'+role.slice(-6))]:palettes.wall);
      const put=(i,z,n,u=0)=>{
        if(!profile)return this.vertex(ring[i][0],ring[i][1],z,n,col,r,level);
        const [code,top,h,repeat]=profile;
        const v=(top+2+(h-4)*(n[2]!==0?.5:z===lo?1:0))/1024;
        this.vertex(ring[i][0],ring[i][1],z,n,[repeat*u,v,0],code,level);
      };
      const up=[0,0,1],down=[0,0,-1];
      for(let i=1; i<ring.length-1;i++){
        put(0,hi,up);put(i,hi,up);put(i+1,hi,up);
        put(0,lo,down);put(i+1,lo,down);put(i,lo,down);
      }
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length, n=unit([ring[j][1]-ring[i][1],ring[i][0]-ring[j][0],0]);
        put(i,lo,n);put(j,lo,n,1);put(j,hi,n,1);put(i,lo,n);put(j,hi,n,1);put(i,hi,n);
      }
    }
    pane([key,role,shape,x,y,z,w,d,h,yaw,level]){
      // 一扇玻璃只画一层，以免正、反表面重复混合。UE 保留原始体积和碰撞。
      const c=Math.cos(rad(yaw)),s=Math.sin(rad(yaw)),n=[s,-c,0];
      const corner=(u,v)=>this.vertex((x+c*u+s*d/2)*.01,(y+s*u-c*d/2)*.01,(z+v)*.01,
                                      n,palettes.glass[1],14,level);
      corner(-w/2,-h/2);corner(w/2,-h/2);corner(w/2,h/2);
      corner(-w/2,-h/2);corner(w/2,h/2);corner(-w/2,h/2);
    }
    panel(row,model){
      const [,role,,x,y,z,w,d,h,,floor]=row;
      const [,kind,color]=role.split('_'),index=panelKinds.indexOf(kind);
      if(index<0)return this.piece(row);
      const tr=panelUV(row,model,index),a=rad(tr.angle),c=Math.cos(a),s=Math.sin(a);
      const profile=tr.cap?interiorCap():null,ring=profile?.ring||shapes.box;
      const tint=color?parseInt(color,16):0xffffff;
      if(index<4)this.panelMask=(this.panelMask||0)|(1<<index);
      const xy=ring.map(([i,j])=>[(x+i*w*c-j*d*s)*.01,(y+i*w*s+j*d*c)*.01]);
      const put=(i,k,n,u,v)=>{
        this.vertex(xy[i][0],xy[i][1],(z+h*k)*.01,n,[tr.ox+u*tr.sx,tr.oy+v*tr.sy,tint],64+index,floor);
      };
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length;
        const n=unit([xy[j][1]-xy[i][1],xy[i][0]-xy[j][0],0]);
        const side=ring[i][0]===ring[j][0];
        const edge=(q,k)=>{
          const [u,v]=ring[q];
          if(profile)put(q,k,n,k+.5,profile.v[q===i?i:i+1]);
          else if(tr.jamb)put(q,k,n,k+.5,.5+(side?v:u));
          else put(q,k,n,.5+(side?v:u),.5-k);
        };
        edge(i,-.5);edge(j,-.5);edge(j,.5);edge(i,-.5);edge(j,.5);edge(i,.5);
      }
      for(const k of [-.5,.5]){
        const n=[0,0,k*2];
        const lid=i=>{
          const [u,v]=ring[i];
          put(i,k,n,.5+(tr.jamb?v:u),.5+(tr.jamb?u:v));
        };
        for(let i=1;i<ring.length-1;i++){lid(0);lid(k>0?i:i+1);lid(k>0?i+1:i);}
      }
    }
    piece([key,role,shape,x,y,z,w,d,h,yaw,level]){
      const a=rad(yaw),c=Math.cos(a),s=Math.sin(a);
      if(role==='roof'||/^main\/f\d+\/crown\//.test(key)||/\/(?:front|part\/u-\w+)\/(?:canopy(?:\/\w+)?|drip|support|glow)$/.test(key))level=41;
      let profile=null;
      if(profiles[role]){
        if(role==='base'&&(shape!=='box'||h>48||w<h||key.includes('/finish/')))role='wall';
        else if((['frame','door','rail'].includes(role)&&h>Math.max(w,d))||(role==='door'&&h>55))role='frame';
        else{
          const band=role==='base'&&key.endsWith('/lintel')?'sign':role;
          const repeat=['sign','base','door'].includes(band)?clamp(Math.round(w/200),1,16):1;
          profile=[...profiles[band],repeat];
        }
      }
      this.prism(shapes[shape].map(([i,j])=>[(x+i*w*c-j*d*s)*.01,(y+i*w*s+j*d*c)*.01]),
        (z-h*.5)*.01,(z+h*.5)*.01,role,level,profile);
    }
    original(c, mesh, b, gpu){
      const a=rad((c.yawDegrees||0)-b.yawDegrees),co=Math.cos(a),si=Math.sin(a);
      const ca=Math.cos(rad(b.yawDegrees)),sa=Math.sin(rad(b.yawDegrees));
      const [dx,dy,dz]=sub(c.positionCm,b.positionCm);
      const x=(ca*dx+sa*dy)*.01, y=(ca*dy-sa*dx)*.01, z=(dz+c.sizeCm[2]/2)*.01;
      const [sx,sy,sz]=c.sizeCm.map((v,k)=>v*.01/c.sourceSizeCm[k]*(k===0&&c.mirrorX?-1:1));
      const p=mesh.positions, col=mesh.colors, sign=sx<0?-1:1;
      const q=new Float64Array(9),n=[0,0,0],albedo=[0,0,0];
      for(let i=0,k=0;i<p.length;i+=9,k++){
        for(let j=0;j<9;j+=3){
          const u=p[i+j]*sx,v=p[i+j+1]*sy;
          q[j]=x+co*u-si*v; q[j+1]=y+si*u+co*v; q[j+2]=z+p[i+j+2]*sz;
        }
        const a=q[3]-q[0],b=q[4]-q[1],c0=q[5]-q[2],d=q[6]-q[0],e=q[7]-q[1],f=q[8]-q[2];
        n[0]=(b*f-c0*e)*sign;n[1]=(c0*d-a*f)*sign;n[2]=(a*e-b*d)*sign;
        const length=Math.hypot(...n);
        if(length<1e-10)continue;
        for(let j=0;j<3;j++){n[j]/=length;albedo[j]=col[3*k+j]/255;}
        const role=mesh.roles[k]===1 ? (mesh.trim[k]?6:5) : mesh.roles[k];
        const art=mesh.adAtlas?.[k];
        if(art){
          this.ads.set(c.id,art-1);
          if(gpu){
            // UE 正面观察的水平轴与网页相反。只翻转图集内本广告的 U，保留弧屏连续性及作者 UV0。
            const tint=(col[3*k]<<16)|(col[3*k+1]<<8)|col[3*k+2];
            for(let j=0;j<3;j++){
              const at=k*6+2*j,u=mesh.uv0[at];
              albedo[0]=sign<0?u:mesh.adUSum-u;
              albedo[1]=mesh.uv0[at+1];albedo[2]=tint;
              this.vertex(q[3*j],q[3*j+1],q[3*j+2],n,albedo,14+art,0);
            }
            continue;
          }
        }
        for(let j=0;j<9;j+=3)this.vertex(q[j],q[j+1],q[j+2],n,albedo,role,0);
      }
    }
  }

  function program(gl,fs){
    const p=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fs]]){
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const loc={};
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const name=gl.getActiveUniform(p,i).name;
      loc[name]=gl.getUniformLocation(p,name);
    }
    return (settings)=>{
      gl.useProgram(p);
      for(const [k,location] of Object.entries(loc)){
        const v=settings[k];
        if(k==='openingAtlas'||k==='material'||k==='depthMap'||k==='adReady'||k==='panelReady'||Object.hasOwn(CityPBR.units,k)||
           Object.hasOwn(adUnits,k)||Object.hasOwn(panelUnits,k))gl.uniform1i(location,v);
        else if(typeof v==='number')gl.uniform1f(location,v);
        else if(v.length===2)gl.uniform2fv(location,v);
        else gl.uniform3fv(location,v);
      }
    };
  }
  class Renderer {
    constructor(canvas){
      const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
      if(!gl)throw Error('WebGL 2 不可用');
      this.gl=gl;
      this.maps=CityPBR.upload(gl,null,null);
      this.interior=CityPBR.roomTexture(gl,null,null);
      this.artwork=new Map();
      this.adReady=0;
      this.panelReady=0;
      const fallback=gl.createTexture();
      this.fallback=fallback;
      for(const unit of [...Object.values(adUnits),...Object.values(panelUnits),14]){
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,fallback);
      }
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([60,70,80,255]));
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.activeTexture(gl.TEXTURE0);
      this.lit=program(gl,fragment); this.depth=program(gl,depthFragment);
      gl.enable(gl.DEPTH_TEST);
      this.vbo=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,this.vbo);
      for(const [index,n] of [3,3,3,1,1].entries()){
        gl.enableVertexAttribArray(index);
        gl.vertexAttribPointer(index,n,gl.FLOAT,false,44,[0,12,24,36,40][index]);
      }
      this.res=1536;
      this.map=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,this.map);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,this.res,this.res,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
      this.frame=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.map,0);
      gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('阴影缓存不可用');
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    advertisement(index){
      if(this.artwork.has(index))return this.artwork.get(index);
      const gl=this.gl,name=adNames[index];
      const image=new Image();
      image.src='/ArtSource/RainCrossing/'+(index?'Displays':'Signs')+'/T_Rain_'+name+'.png';
      const ready=image.decode().then(()=>{
        if(gl.isContextLost())return;
        const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if(Math.max(image.width,image.height)>max)throw Error('超过显示设备的贴图尺寸');
        const texture=gl.createTexture();
        try{
          gl.activeTexture(gl.TEXTURE0+adUnits['ad'+name]);
          gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
          gl.generateMipmap(gl.TEXTURE_2D);
          // Signs 图集带 24px 保护带。限制到第 4 级，缩远时避免串入相邻店招。
          if(!index)gl.texParameterf(gl.TEXTURE_2D,gl.TEXTURE_MAX_LOD,4);
          this.adReady|=1<<index;
        }finally{gl.activeTexture(gl.TEXTURE0);}
      }).catch(err=>{
        this.artwork.delete(index);
        console.warn('广告预览暂用面色',name,err.message);
      });
      this.artwork.set(index,ready);
      return ready;
    }
    loadPanel(index){
      const key=panelNames[index],name=key.slice(2),gl=this.gl,bit=1<<index;
      if(this.panelReady&bit)return Promise.resolve();
      this.panels??=new Map();
      if(this.panels.has(key))return this.panels.get(key);
      const image=new Image();
      const url='ArtSource/CityEditor/InteriorPanel/'+(index===3?'Trim/T_IP_Trim_BC.png':'Textures/T_IP_'+name+'_BC.jpg');
      image.src=location.protocol==='file:'?new URL(url,document.baseURI).href:'/'+url;
      const task=image.decode().then(async()=>{
        if(gl.isContextLost())return;
        const trim=index===3;
        // 普通墙面保留 1K 预览，Trim 保留原始 16 像素扩边。解码和下采样均不改源文件。
        const max=Math.min(trim?2048:1024,gl.getParameter(gl.MAX_TEXTURE_SIZE));
        const scale=Math.min(1,max/Math.max(image.width,image.height));
        const source=scale<1&&window.createImageBitmap?await createImageBitmap(image,{
          resizeWidth:Math.round(image.width*scale),resizeHeight:Math.round(image.height*scale),
          resizeQuality:'high'}):image;
        let texture;
        try{
          if(gl.isContextLost())return;
          texture=gl.createTexture();
          gl.activeTexture(gl.TEXTURE0+panelUnits[key]);
          gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,trim?gl.CLAMP_TO_EDGE:gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,source);
          gl.generateMipmap(gl.TEXTURE_2D);
          if(trim)gl.texParameterf(gl.TEXTURE_2D,gl.TEXTURE_MAX_LOD,4);
          this.panelReady|=bit;
        }catch(e){
          if(texture)gl.deleteTexture(texture);
          gl.bindTexture(gl.TEXTURE_2D,this.fallback);
          throw e;
        }finally{
          source.close?.();
          gl.activeTexture(gl.TEXTURE0);
        }
      }).catch(err=>{
        this.panels.delete(key);
        console.warn('内墙预览暂用面色',name,err.message);
      });
      this.panels.set(key,task);
      return task;
    }
    put(data){
      const gl=this.gl;
      this.raw=data;
      gl.bindBuffer(gl.ARRAY_BUFFER,this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER,data.raw.subarray(0,data.used),gl.DYNAMIC_DRAW);
    }
    draw(camera,w,h,updateShadow){
      const gl=this.gl;
      if(updateShadow){
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);
        gl.viewport(0,0,this.res,this.res);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        this.depth({...camera,shadow:1});
        gl.drawArrays(gl.TRIANGLES,0,this.raw.opaque/11);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      }
      gl.viewport(0,0,w,h);
      gl.clearColor(...(camera.night?[.12,.176,.235]:[.935,.951,.96]),1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D,this.map);
      this.lit({...camera,shadow:0,depthMap:0,openingAtlas:14,mapsReady:this.bundle?1:0,roomsReady:this.roomsReady?1:0,
        adReady:this.adReady,panelReady:this.panelReady,...adUnits,...panelUnits,...CityPBR.units});
      const stop=camera.context?this.raw.used:this.raw.ground;
      const {opaque,end}=this.raw;
      const base=camera.context&&this.raw.streetFloor?this.raw.ground:end;
      if(opaque===end&&base===end){gl.drawArrays(gl.TRIANGLES,0,stop/11);return;}
      gl.drawArrays(gl.TRIANGLES,0,opaque/11);
      gl.drawArrays(gl.TRIANGLES,base/11,(stop-base)/11);
      if(opaque===end)return;
      // 先远面后近面。闭合凸地块从任意视角不超过两层表皮。
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);gl.enable(gl.CULL_FACE);
      for(const side of [gl.FRONT,gl.BACK]){
        gl.cullFace(side);
        gl.drawArrays(gl.TRIANGLES,opaque/11,(end-opaque)/11);
      }
      gl.disable(gl.CULL_FACE);gl.depthMask(true);gl.disable(gl.BLEND);
    }
  }

  // 无 GPU 的远程桌面仍能用同一装配表查看正立面和俯视图。
  class Fallback {
    constructor(canvas){this.ctx=canvas.getContext('2d');}
    put(data){this.data=data;}
    draw(p,w,h){
      const g=this.ctx, a=this.data.raw, faces=[];
      g.fillStyle=p.night?'#233540':'#E7EDF1';g.fillRect(0,0,w,h);
      for(let i=0;i<this.data.end;i+=33){
        if(p.cut && a[i+10]>0 && p.cut!==a[i+10])continue;
        const n=[a[i+3],a[i+4],a[i+5]];
        if(dot(n,p.eyeVec)<-.001&&a[i+9]!==14)continue;
        const v=[];
        let depth=0;
        for(let j=i;j<i+33;j+=11){
          const q=sub([a[j],a[j+1],a[j+2]],p.focus), d=dot(q,p.eyeVec);
          depth+=d;
          const k=1-d*p.perspective;
          v.push([(1+(dot(q,p.rightVec)/k+p.offset[0])*p.size[0])*w/2,
            (1-(dot(q,p.upVec)/k+p.offset[1])*p.size[1])*h/2]);
        }
        const role=a[i+9];
        let col=[a[i+6],a[i+7],a[i+8]];
        if(role>=64)col=role===67?[.42,.40,.38]:[16,8,0].map(k=>(a[i+8]>>k&255)/255);
        else if(role===1||role===10||(role===5&&p.material))col=p.wallColor;
        else if(role===5||role===6)col=col.map((x,k)=>x*p.wallColor[k]);
        else if(role===4||role===40||role===41||role===43)col=p.trimColor;
        else if(role===44)col=p.wallColor;
        else if(role===42||role===45)col=[.17,.22,.26];
        const scale=.77+.39*Math.max(0,dot(n,p.sun));
        faces.push({depth,v,alpha:role===14?.34:1,col:'rgb('+col.map(x=>Math.min(255,Math.round(x*255*scale))).join(',')+')'});
      }
      faces.sort((a,b)=>a.depth-b.depth);
      for(const {v,col,alpha} of faces){
        g.globalAlpha=alpha;
        g.fillStyle=g.strokeStyle=col;g.lineWidth=.5;
        g.beginPath();g.moveTo(...v[0]);g.lineTo(...v[1]);g.lineTo(...v[2]);g.closePath();g.fill();g.stroke();
      }
      g.globalAlpha=1;
    }
  }
  function cameras(az,tilt){
    const c=Math.cos(az),s=Math.sin(az),t=Math.cos(tilt),r=Math.sin(tilt);
    return {rightVec:[c,s,0],upVec:[-s*r,c*r,t],eyeVec:[s*t,-c*t,r]};
  }
  function bounds(data){
    const a=data.raw, min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<data.end;i+=11)for(let j=0;j<3;j++){
      min[j]=Math.min(min[j],a[i+j]);max[j]=Math.max(max[j],a[i+j]);
    }
    const span=sub(max,min);
    return {min,max,span,center:min.map((v,i)=>v+span[i]*.5)};
  }

  class View {
    constructor(canvas,labels,onChange,street=false) {
      this.canvas=canvas;this.labels=labels;this.changed=onChange;
      this.night=false;this.context=false;this.cut=0;this.style={color:'#B0B5B6',accent:'#B88753'};
      this.street=street;this.measures=!street;this.context=street;
      try{this.renderer=new Renderer(canvas);}
      catch(e){
        // WebGL 上下文已创建但着色器编译失败时，需要一张干净的画布。
        console.warn('单栋预览已切换为平面着色',e);
        const copy=canvas.cloneNode();
        canvas.replaceWith(copy);this.canvas=canvas=copy;
        this.renderer=new Fallback(canvas);canvas.dataset.cpu='true';
      }
      this.reset('orbit');
      this.prepareMaps();
      this.resize=new ResizeObserver(()=>this.request());
      this.resize.observe(canvas);
      let drag;
      canvas.addEventListener('contextmenu',e=>e.preventDefault());
      canvas.addEventListener('pointerdown',e=>{
        canvas.setPointerCapture(e.pointerId);
        drag={x:e.clientX,y:e.clientY,az:this.az,tilt:this.tilt,pan:this.pan,
          panOnly:this.mode!=='orbit'||e.button!==0&&!(this.street&&e.button===2)||e.shiftKey};
        canvas.style.cursor='grabbing';
      });
      canvas.addEventListener('pointermove',e=>{
        if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
        const x=e.clientX-drag.x,y=e.clientY-drag.y;
        if(drag.panOnly)this.pan=[drag.pan[0]+x,drag.pan[1]-y];
        else {
          this.az=drag.az+(this.ueFacing?1:-1)*x*.009;
          if(Math.abs(y)>1)this.autoEye=false;
          this.tilt=clamp(drag.tilt+y*.008,this.street?-.83:.005,Math.PI/2-.001);
        }
        this.request();
      });
      canvas.addEventListener('lostpointercapture',()=>{drag=null;canvas.style.cursor='grab';});
      canvas.addEventListener('wheel',e=>{
        e.preventDefault();
        const k=this.zoom;
        this.zoom=clamp(k*Math.exp(-.00155*e.deltaY),.28,22);
        const point=[e.offsetX-canvas.clientWidth/2,canvas.clientHeight/2-e.offsetY];
        this.pan=point.map((v,i)=>v-(v-this.pan[i])*this.zoom/k);
        this.request();
      },{passive:false});
      canvas.addEventListener('dblclick',()=>this.reset(this.mode));
      canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
      canvas.addEventListener('webglcontextrestored',()=>{
        this.renderer=new Renderer(canvas);
        if(this.data)this.renderer.put(this.data);
        this.prepareMaps();
        this.prepareAds();
        this.preparePanels();
        this.request(true);
      });
    }
    prepareOpening(){
      const r=this.renderer,gl=r.gl;
      if(!gl||r.maskState)return;
      const status=value=>{r.maskState=this.canvas.dataset.openingMask=value;};
      status('loading');
      const img=new Image();img.src='ArtSource/CityEditor/T_CE_OpeningMask.png';
      img.decode().then(()=>{
        if(r!==this.renderer||gl.isContextLost())return;
        const t=gl.createTexture();r.maskTexture=t;
        gl.activeTexture(gl.TEXTURE0+14);gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,3);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
        gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
        status('ready');this.request();
      }).catch(()=>{gl.activeTexture(gl.TEXTURE0);status('error');});
    }
    prepareMaps(){
      const renderer=this.renderer;
      if(!renderer.gl)return;
      this.canvas.dataset.pbr='loading';
      const kit=this.canvas.id==='fkModel';
      (kit?CityPBR.kit():CityPBR.load()).then(bundle=>{
        if(!bundle){this.canvas.dataset.pbr='fallback';return;}
        if(this.renderer!==renderer||renderer.gl.isContextLost())return;
        CityPBR.upload(renderer.gl,renderer.maps,bundle);
        renderer.bundle=bundle;
        this.canvas.dataset.pbr='ready';
        if(kit)this.canvas.dataset.marso=bundle.uv1?'ready':'fallback';
        if(this.model?.assembly)this.load(...this.inputs);
        else this.request();
      });
    }
    prepareAds(){
      const r=this.renderer,data=this.data;
      if(!data)return;
      const indices=[...new Set(data.ads.values())].sort();
      const state=this.canvas.dataset;
      state.adMaps=indices.map(i=>adNames[i]).join(',');
      const update=done=>{
        if(data!==this.data||r!==this.renderer)return;
        const loaded=[...data.ads.values()].filter(i=>r.adReady&(1<<i)).length;
        state.ads=String(loaded);
        state.adState=!indices.length?'idle':!r.gl?'fallback':loaded===data.ads.size?'ready':done?'fallback':'loading';
        this.request();
      };
      update(false);
      if(r.gl&&indices.length&&state.adState!=='ready'){
        let pending=indices.length;
        for(const i of indices)r.advertisement(i).then(()=>update(--pending===0));
      }
    }
    preparePanels(){
      const r=this.renderer,mask=this.data?.panelMask||0,state=this.canvas.dataset;
      if(!mask){delete state.panelMaps;delete state.panelState;return;}
      const ids=[0,1,2,3].filter(i=>mask&(1<<i));
      state.panelMaps=ids.map(i=>panelNames[i].slice(2)).join(',');
      if(!r.gl){state.panelState='fallback';return;}
      if((r.panelReady&mask)===mask){state.panelState='ready';return;}
      state.panelState='loading';
      Promise.all(ids.map(i=>r.loadPanel(i))).then(()=>{
        if(this.renderer!==r||this.data?.panelMask!==mask)return;
        state.panelState=(r.panelReady&mask)===mask?'ready':'fallback';
        this.request();
      });
    }
    prepareRooms(){
      const r=this.renderer;
      if(!r.gl||r.requestedRooms)return;
      r.requestedRooms=true;
      this.canvas.dataset.rooms='loading';
      CityPBR.rooms().then(bundle=>{
        if(!bundle){this.canvas.dataset.rooms='fallback';return;}
        if(r!==this.renderer||r.gl.isContextLost())return;
        CityPBR.roomTexture(r.gl,r.interior,bundle);
        r.roomsReady=true;
        this.canvas.dataset.rooms='ready';
        this.request();
      });
    }
    reset(mode='orbit',right=false) {
      this.adBounds=null;
      this.roofFocus=false;this.faceFocus=null;this.mode=mode;this.az=mode==='orbit'?rad(right?32:-32):0;
      this.tilt=mode==='orbit'?rad(23):mode==='plan'?Math.PI/2:0;
      this.eyeLevel=this.autoEye=false;
      if(this.street&&mode==='orbit'){this.az=rad(right?26:-26);this.tilt=rad(-4);}
      this.zoom=1;this.pan=[0,0];
      this.request(true);
    }
    request(shadow=false) {
      if(shadow)this.dirty=true;
      if(!this.raf)this.raf=requestAnimationFrame(()=>{this.raf=0;this.draw();});
    }
    load(model,b,members=[],meshes,neighbors=[]) {
      members??=[];
      neighbors??=[];
      this.inputs=[model,b,members,meshes,neighbors];
      const objects=model?members.filter(c=>c.rainBoard):members;
      const budget=(model?model.parts.length*36:0)+objects.reduce((n,c)=>n+(meshes?.get(c.id)?.positions.length||108)/3,0);
      const data=new Buffer(Math.max(256,Math.ceil(budget*1.02)));
      const previewRows=model&&!model.assembly?CityPBR.apertures(model.frontRows||model.parts):model?.parts;
      const openGround=!model?.access&&model?.params?.priority==='P1'&&['lobby','shop'].includes(model.params.interior);
      const glazing=[];
      if(model?.assembly&&this.renderer.bundle){
        CityPBR.place(data,this.renderer.bundle,model.assembly,palettes,b.style?.material==='marso');
      } else if(model){
        for(const row of previewRows){
          if((openGround&&row[10]===1||row[0].includes('/real/'))&&row[1]==='glass'&&row[2]==='box'&&row[11])glazing.push(row);
          else if(row[1].startsWith('ip_'))data.panel(row,model);
          else data.piece(row);
        }
      }
      for(const t of model?.pitchTriangles||[]){
        const [a,b,c]=t,[x,y,z]=sub(b,a),[u,v,w]=sub(c,a);
        const n=unit([y*w-z*v,z*u-x*w,x*v-y*u]);
        for(const [x,y,z] of t)data.vertex(x*.01,y*.01,z*.01,n,palettes.roof[1],palettes.roof[0],model.params.floors);
      }
      for(const item of objects){
        const m=meshes?.get(item.id);
        if(m){
          const c={...item,positionCm:[item.positionCm[0],item.positionCm[1],item.elevationCm??item.positionCm[2]]};
          data.original(c,m,b,!!this.renderer.gl);
        }
      }
      if(model?.detail)CityDetail.fill(data,model,false);
      if(!data.used&&!(model?.detail&&CityDetail.peek(model.detail)))data.piece(['proxy','wall','box',0,0,b.sizeCm[2]/2,...b.sizeCm,0,0,false]);
      if(this.renderer.gl){
        const panes=model?CityPBR.stamp(data,previewRows,b.anchorId,model.params?.use||'office',openGround):0;
        this.canvas.dataset.panes=String(panes);
      }
      data.opaque=data.used;
      for(const row of glazing)data.pane(row);
      if(model?.detail)CityDetail.fill(data,model,true);
      this.canvas.dataset.clearPanes=String(glazing.length);
      data.end=data.used;
      this.canvas.dataset.triangles=String(data.end/33);
      this.bounds=bounds(data);
      const R=Math.max(5,...this.bounds.span)*16;
      data.prism([[-R,-R],[R,-R],[R,R],[-R,R]],-.06,-.02,'ground');
      data.ground=data.used;
      if(this.street&&window.CityStreetContext){
        // 街景地面与建模网格各自占用一个绘制区间。切回楼层图时无需重新装配。
        data.streetFloor=true;
        data.prism([[-R,-R],[R,-R],[R,R],[-R,R]],-.27,-.23,'floor');
        window.CityStreetContext.draw(data,b,neighbors);
      }
      const a=rad(b.yawDegrees),c=Math.cos(a),s=Math.sin(a);
      for(const other of this.street?[]:neighbors){
        if(other.anchorId===b.anchorId)continue;
        for(const poly of CityRecipe.polygons(other)){
          const pts=poly.points.map(([x,y])=>{x-=b.positionCm[0];y-=b.positionCm[1];return [(x*c+y*s)*.01,(y*c-x*s)*.01];});
          if(pts.some(q=>Math.hypot(...q)<R*.16))data.prism(pts,.008,.045,'neighbor');
        }
      }
      this.model=model;this.b=b;this.data=data;
      this.renderer.put(data);this.prepareAds();this.preparePanels();this.request(true);
    }
    draw() {
      const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
      if(w<2||h<2||!this.data)return;
      const dpr=Math.min(devicePixelRatio,2);
      for(const el of [this.canvas,this.labels]){
        if(el.width!==Math.round(w*dpr))el.width=Math.round(w*dpr);
        if(el.height!==Math.round(h*dpr))el.height=Math.round(h*dpr);
      }
      if(this.night||(!this.model?.assembly&&+this.canvas.dataset.panes>0))this.prepareRooms();
      const p=this.model?.params;
      // 拖动灯箱时背板可能移出楼体包围盒。保留按下时的取景，防止操作轴追着指针缩放。
      const {span,center,max,min}=this.adBounds||this.bounds;
      const street=this.street&&this.mode==='orbit'&&!this.cut&&!this.roofFocus&&!this.faceFocus;
      // 在街面预设中用真实尺度计算眼高，拖动俯仰后把镜头完全交给用户。
      const distanceFactor=street?(this.eyeLevel?1.05:1.62):4.6;
      if(street&&this.eyeLevel&&this.autoEye){
        const distance=Math.max(1,Math.hypot(...span)*.85)*distanceFactor;
        this.tilt=Math.asin(clamp((1.65-center[2])/distance,-.8,.8));
      }
      const focus=[...center], view=cameras(this.az,this.tilt);
      // 单独街具从 -Y 看向 +Y 时，UE 摄像机的右向是 -X。平面图保持东向 +X。
      if(this.ueFacing&&this.mode!=='plan')view.rightVec=view.rightVec.map(n=>-n);
      const size=[...span];
      let low=min[2],high=max[2];
      if(p && this.cut){
        const f=this.cut;
        low=(this.model.levelsCm?.[f-1]??(f===1?0:p.groundCm+(f-2)*p.floorCm))*.01;
        high=(this.model.levelsCm?.[f]??(p.groundCm+(f-1)*p.floorCm))*.01;
        size[2]=high-low;focus[2]=(high+low)*.5;
      }else if(p&&this.faceFocus){
        const {side,segment}=this.faceFocus;
        const at=f=>.01*(this.model.levelsCm?.[f]??(f?p.groundCm+(f-1)*p.floorCm:0));
        const lo=at(segment.fromFloor-1),hi=at(segment.toFloor);
        for(let i=0;i<2;i++){
          focus[i]=(side.a[i]+side.b[i])*.005;
          size[i]=Math.abs(side.a[i]-side.b[i])*.01+3;
        }
        focus[2]=(lo+hi)/2;size[2]=hi-lo+3;
      }else if(p&&this.roofFocus){
        const roof=this.model.roof;
        focus[2]=roof?roof.baseCm*.01+1.1:max[2];
        size[2]=Math.min(size[2],7);
        if(roof?.rings?.[0]?.length){
          const ring=roof.rings[0];
          for(let i=0;i<2;i++){
            const axis=ring.map(v=>v[i]*.01),lo=Math.min(...axis),hi=Math.max(...axis);
            if(Number.isFinite(hi-lo)){focus[i]=(hi+lo)/2;size[i]=hi-lo;}
          }
        }
      }
      const extent=Math.max(1,Math.hypot(...size)*.85);
      const perspective=this.mode==='orbit' ? 1/(extent*distanceFactor) : 0;
      const dx=size[0],dy=size[1],dz=size[2];
      const basis=this.mode==='orbit'&&!this.roofFocus&&!this.faceFocus?cameras(rad(32),rad(23)):view;
      const across=Math.abs(dx*basis.rightVec[0])+Math.abs(dy*basis.rightVec[1]);
      const projectedHeight=size.reduce((t,v,i)=>t+Math.abs(v*basis.upVec[i]),0);
      const marginX=w>580?132:64,marginY=h>490?186:130;
      const fit=Math.max(.02,Math.min((w-marginX)/Math.max(.1,across),(h-marginY)/Math.max(.1,projectedHeight)));
      const pixels=fit*this.zoom*(street&&!this.eyeLevel?1.075:this.mode==='orbit'?.935:1);
      const offset=[this.pan[0]/pixels,(this.pan[1]-(this.mode==='orbit'?5:0))/pixels];
      const mask=this.model?.openings;
      if(mask)this.prepareOpening();
      const projection={...view,focus,offset,
        maskDims:mask&&this.renderer.maskState==='ready'?[mask.widthPct*.01,mask.heightPct*.01,mask.fromFloor]:[1,1,0],
        maskPlacement:mask?[mask.offsetX*.01,-mask.offsetY*.01,['single','double','transom'].indexOf(mask.style)]:[0,0,0],size:[pixels*2/w,pixels*2/h],depthRange:extent*3,perspective,
        extent,cut:this.cut,top:max[2],gridStep:pixels<3?5:pixels>65?.25:1,night:this.night?1:0,
        roomRatio:(this.nightPercent??52)*.01,customModel:this.model?1:0,
        streetFinish:p?.facadeFinish==='street'?1:0,
        sun:light,side:lx,sky:ly,wallColor:rgb(this.style.color),trimColor:rgb(this.style.accent),
        material:['original','concrete','metal','stone','brick','marso'].indexOf(this.style.material),context:this.context&&(!this.street||street)};
      this.renderer.draw(projection,this.canvas.width,this.canvas.height,this.dirty);
      this.dirty=false;
      const xy=(x,y,z)=>{
        const v=sub([x,y,z],focus),k=1-dot(v,view.eyeVec)*perspective;
        return [w/2+pixels*(dot(v,view.rightVec)/k+offset[0]),h/2-pixels*(dot(v,view.upVec)/k+offset[1])];
      };
      this.annotate(w,h,dpr,pixels,view,xy,low,high);
      this.overlay?.(w,h,dpr,pixels,projection,xy,low,high);
      this.changed?.(this);
    }
    annotate(w,h,dpr,pixels,view,project,low,high){
      const g=this.labels.getContext('2d');
      g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
      const ink=this.night?'#bde5eb':'#315266',line=this.night?'#9cbfc9':'#6e8898';
      const meter=v=>(Math.round(v*100)/100).toFixed(2)+' m';
      g.lineWidth=1;g.strokeStyle=line;g.fillStyle=ink;g.textAlign='center';g.textBaseline='middle';
      g.font='500 11px "Segoe UI", sans-serif';
      function draw(a,b){g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();}
      function dimension(a,b,dist,text) {
        const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len<70)return;
        const ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len,nx=-uy,ny=ux;
        const pos=(p,t)=>[p[0]+nx*t,p[1]+ny*t];
        const A=pos(a,dist),B=pos(b,dist);
        if([A,B].some(([x,y])=>x<8||y<40||x>w-8||y>h-26))return;
        const s=Math.sign(dist);
        g.save();g.strokeStyle=line;g.globalAlpha=.82;
        for(const pt of [a,b]){
          draw(pos(pt,5*s),pos(pt,dist+4*s));
          const q=pos(pt,dist);
          draw([q[0]-3,q[1]+3],[q[0]+3,q[1]-3]);
        }
        draw(A,B);g.globalAlpha=1;
        const center=pos([(A[0]+B[0])/2,(A[1]+B[1])/2],s*10.5);
        g.translate(...center);g.rotate(Math.atan2(uy,ux)+(ux<-.01?Math.PI:0));
        g.fillText(text,0,0);g.restore();
      }
      if(this.measures && w>350 && h>315){
        const a=this.b.sizeCm[0]/200, b=this.b.sizeCm[1]/200;
        const left=view.eyeVec[0]<0,front=view.eyeVec[1]<=0,side=left?a:-a;
        const dy=front?-b:b;
        if(front||this.mode==='plan')dimension(project(-a,dy,low),project(a,dy,low),22,meter(a*2));
        if(this.mode==='plan')dimension(project(a,-b,low),project(a,b,low),22,meter(b*2));
        else {
          const roof=this.model?high:this.b.sizeCm[2]/100, base=this.model?low:0;
          dimension(project(side,dy,base),project(side,dy,roof),left?26:-26,meter(roof-base));
          if(this.mode==='orbit' && Math.abs(view.eyeVec[0])>.3)
            dimension(project(-side,-b,low),project(-side,b,low),left?-22:22,meter(b*2));
        }
      }
      // 固定一把十进制比例尺与朝向，随缩放更新。
      const x=26,y=h-51;
      const step=[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500].filter(n=>n*pixels<=87).pop()||.01;
      g.strokeStyle=ink;g.lineWidth=1.5;draw([x,y],[x+step*pixels,y]);draw([x,y],[x,y-5]);draw([x+step*pixels,y],[x+step*pixels,y-5]);
      g.fillText(step+' m',x+step*pixels/2,y-12);
      const center=[w-55,h-67];
      for(const [i,col,txt] of [[0,'#cd6c56','X'],[1,'#138b78','Y'],[2,'#5684be','Z']]){
        const dir=[view.rightVec[i],-view.upVec[i]];
        if(Math.hypot(...dir)<.22)continue;
        const at=d=>center.map((v,j)=>v+dir[j]*d);
        g.strokeStyle=g.fillStyle=col;g.lineWidth=2;draw(center,at(24));g.fillText(txt,...at(34));
      }
    }
  }
  window.CityView=View;
})();
