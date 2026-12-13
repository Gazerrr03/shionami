varying vec3 vWorld, vNormal, vTint;
varying vec2 vSurface;
varying vec3 vShadow;
varying vec3 vCast;
uniform sampler2D shadowMapStill;
uniform sampler2D castMap;
uniform float castStep;
uniform sampler2D records;
uniform float night, time, mapStep, recordTime;
uniform vec3 feet;
const vec3 sun = vec3(-.445,.292,.847);
float hash(vec2 v) {
  vec3 p = fract(v.xyx*vec3(.1031,.1030,.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float paper(vec2 p) {
  vec2 a=floor(p), b=fract(p);
  b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
}
float windowLight() {
  if(any(greaterThan(abs(vShadow-.5),vec3(.498)))) return 0.;
  float s=0.;
  for(int x=-1;x<=1;x+=2) for(int y=-1;y<=1;y+=2) {
    float d=texture2D(shadowMapStill, vShadow.xy+vec2(float(x),float(y))*.65*mapStep).x;
    s+=smoothstep(-.00023,.00016,d-vShadow.z+.00028);
  }
  return s*.25;
}
float silhouette(){
  if(castStep<=0.||any(greaterThan(abs(vCast-.5),vec3(.499))))return 1.;
  float s=0.;
  for(int x=-1;x<=1;x+=2)for(int y=-1;y<=1;y+=2){
    float d=texture2D(castMap,vCast.xy+vec2(float(x),float(y))*castStep*.74).x;
    s+=smoothstep(-.001,.002,d-vCast.z+.0004);
  }
  return s*.25;
}
float lamp(vec3 delta, vec3 n) {
  return (.47+.53*max(0.,dot(n,normalize(delta))))/(.69+dot(delta,delta)*1.76);
}
void main() {
  vec3 p = vWorld, n=normalize(vNormal);
  vec3 view = normalize(cameraPosition-p);
  float ao = clamp(vSurface.y,.28,1.);
  int id=int(vSurface.x*32.+.5);
  vec3 c=vTint;
  if(vSurface.x>1.){
    c=texture2D(records,vec2(vSurface.x-1.,vSurface.y)).rgb;
    ao=.91;
  }else if(id==1 || id==8){
    vec2 st=abs(n.y)>.55?p.xz:(abs(n.x)>.65?p.zy:p.xy);
    if(id==8) st=st.yx;
    st.y+=.052*paper(st*vec2(2.,4.));
    float grain=paper(st*vec2(6.,116.))-.53;
    c*=1.+grain*.263+(paper(st*vec2(1.8,14.))-.5)*.168;
  }else if(id==9){
    float wet=smoothstep(15.4,17.34,p.z+paper(p.xz*.85)*.66);
    c*=.83+.31*paper(p.xz*28.)+.082*paper(p.xz*5.);
    c=mix(c,c*vec3(.77,.897,1.25),wet);
  }else if(id==2){
    c*=.958+.082*paper((p.xy+p.zy)*88.);
  }else if(id==26){
    // A few bands of cool shadow and golden leaf tips on an opaque crown.
    // World-space pigment stays put when the two eyes see different angles.
    vec2 q=vec2(p.x+.646*p.z,p.y*1.67-.49*p.z);
    float m=paper(q*11.)*.71+paper(q*24.)*.29;
    c*=mix(vec3(.47,.62,.72),vec3(.818,.886,.955),smoothstep(.22,.42,m));
    c*=1.+.31*smoothstep(.43,.47,m);
    c*=mix(vec3(1.),vec3(1.53,1.26,1.04),smoothstep(.64,.71,m));
  }else if(id==27){
    c*=.812+.27*paper(p.xz*36.)+.14*paper(p.xz*4.5);
  }
  // Spindle in the Living | Stereo mesh. The needle stays still over
  // the spinning paper label. Audiovisual time stops with the audio clock.
  if(n.y>.95&&abs(p.y-3.650)<.007){
    vec2 uv=p.xz-vec2(-2.257,-1.623);
    float r=length(uv);
    if(r<.157){
      float a=atan(uv.y,uv.x)-recordTime*3.4906585;
      if(r<.053){
        vec2 printPos=vec2(cos(a),sin(a))*r;
        float mark=smoothstep(.001,.0025,.009-length(printPos-vec2(0.,.028)));
        if(abs(printPos.x)<.015&&abs(printPos.y+.025)<.002)mark=1.;
        c=mix(c,vec3(1.,.87,.57),mark);
        if(r<.004)c=vec3(.47,.32,.22);
      }else {
        c+=vec3(.044,.056,.083)*pow(abs(cos(a+recordTime*3.4906585+.85)),16.)*(.68+.32*sin(1680.*r));
      }
    }
  }
  float exposed=all(lessThan(abs(vShadow-.5),vec3(.498))) ? windowLight() : 1.;
  if(exposed>.03)exposed*=silhouette();
  float facing=dot(sun,n);
  float beam=max(0.,facing)*.38+smoothstep(.006,.144,facing)*.62;
  float day=beam*exposed;
  vec3 edge=abs(p-vec3(0.,2.84,0.))-vec3(4.56,2.81,3.47);
  float indoor=1.-smoothstep(-.06,.19,max(edge.x,max(edge.y,edge.z)));
  float nearGlass=smoothstep(.15,3.5,p.z);
  vec3 sky=mix(vec3(.565,.69,.887),vec3(.423,.412,.466)+nearGlass*vec3(.179,.189,.197),indoor);
  sky*=.835+.236*n.y+.072*n.x;
  if(id==5||id==26){
    c*=.822+.317*paper(p.xy*3.+p.zy*6.);
    c+=vec3(.032,.04,.024)*smoothstep(.4,.94,n.y);
    day=max(day,exposed*.43);
    sky+=vec3(.051,.104,.023);
  }
  vec3 bounce=vec3(1.,.495,.176);
  float lamps=lamp(vec3(-3.92,4.32,-1.51)-p,n)*1.21+lamp(vec3(2.4,4.65,1.32)-p,n)
    +lamp(vec3(2.12,4.77,-1.32)-p,n)*.71+lamp(vec3(2.,1.81,2.47)-p,n)*.69
    +lamp(vec3(-2.3,1.57,.15)-p,n)*.64+lamp(vec3(2.,1.98,4.03)-p,n)*.564;
  vec3 illumination=mix(sky,vec3(.074,.128,.279)*(.91+.331*n.y),night);
  illumination+=bounce*lamps*(.347+.745*night);
  illumination+=day*mix(vec3(1.896,1.278,.682),vec3(.079,.165,.286),night);
  illumination+=indoor*vec3(.132,.061,.024)*(1.-night*.73);
  float contact = exp(-dot((p-feet)*vec3(2.72,8.,3.5),(p-feet)*vec3(2.72,8.,3.5)));
  float fresnel=pow(1.-max(0.,dot(view,n)),3.);
  vec3 light=c*illumination*mix(vec3(.75,.756,.909),vec3(1.),ao)*ao;
  light*=1.-contact*.6;
  float spec=pow(max(0.,dot(n,normalize(sun+view))),23.);
  if(id==1||id==3||id==6||id==8)
    light+=vec3(1.,.751,.51)*(.065*fresnel+.248*spec)*exposed*(1.-night);
  if(id==4) light=c*vec3(1.66,1.514,1.237)*(1.+night*.685)+vec3(.15,.082,.02);
  if(id==28)light=mix(light,c*vec3(1.43,1.14,.89)*(.932+.069*sin(39.*(p.x+p.z))),.45+.454*night);
  if(id==9)light+=vec3(.192,.147,.167)*smoothstep(15.5,17.7,p.z)*fresnel;
  vec3 roomBounds=abs(p-vec3(-.058,5.167,.038))-vec3(4.497,5.21,3.364);
  float portal=1.-smoothstep(-.035,.103,max(roomBounds.x,max(roomBounds.y,roomBounds.z)));
  if(portal>0. && (p.x>.13||p.y<6.)){
    vec3 inRoom=roomLight(p,n,view,c,id,ao,beam,exposed,night,sun);
    light=mix(light,inRoom*(1.-.65*contact),portal);
  }
  float dist=distance(cameraPosition,p);
  float haze=smoothstep(8.,133.,dist)*.62;
  vec3 air=mix(vec3(.425,.485,.685),vec3(.038,.081,.194),night);
  light=mix(light,air,haze);
  if(length(p.xz)>59.){
    float mist=smoothstep(59.,139.,length(p.xz));
    light=mix(c*vec3(1.02,1.,1.08),vec3(.49,.55,.764),.11+.69*mist);
    light*=mix(vec3(1.),vec3(.08,.156,.274),night);
  }
  light=light*(1.127+.045*light)/(1.+.316*light);
  if(id==9&&p.z>15.3){
    // A shallow moving layer extends the sea up the slope. Its leading edge
    // rolls back unevenly and leaves a wet strip behind the foam.
    float swash=sin(time*1.36+p.x*.46)+.34*sin(time*.96+p.x*2.14);
    float chop=paper(p.xz*vec2(3.1,9.6)+vec2(time*.22,time*1.7));
    float depth=p.z-(17.036-.49*swash)+.124*(chop-.5);
    float flow=smoothstep(-.067,.294,depth);
    float edge=1.-smoothstep(.014,.087+chop*.167,abs(depth));
    float lace=paper(p.xz*vec2(39.,68.)+vec2(.3,time*.9));
    vec3 film=mix(vec3(.106,.426,.516),vec3(.013,.216,.417),night);
    light=mix(light,film*(.65+chop*.68),flow*.89);
    light+=mix(vec3(.95,1.,.96),vec3(.069,.774,1.58),night)*
           (.21+chop)*(.24+lace)*(.75*edge+flow*.31*smoothstep(.39,.89,lace));
    light=(light+wake(p.xz,time,night))*(1.-.59*contact);
  }
  gl_FragColor=vec4(light,1.);
  #include <colorspace_fragment>
}
