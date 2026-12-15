varying vec3 vNormal, vWorld, vPigment;
varying float vInk, vSun;
uniform float night;
void main(){
  vec3 c=vPigment;
  #ifdef INK_LINE
    vec3 finalColor=mix(vec3(.023,.011,.046),c*.122,.43);
  #else
  vec3 n=normalize(vNormal);
  vec3 view=normalize(cameraPosition-vWorld);
  #ifdef HAND
    n=faceforward(n,-view,n);
  #endif
  float rim=max(0.,1.-abs(dot(n,view)));
  float a=dot(n,vec3(-.472,.674,.534));
  float level=smoothstep(-.54,.19,a);
  int id=int(vInk+.5);
  vec3 light=mix(vec3(.758,.712,.804),vec3(1.11,1.026,.934),level);
  if(id==10)light=mix(vec3(.991,.883,.889),vec3(1.066,.998,.97),smoothstep(-.77,.131,a));
  #ifdef HAND
    light=mix(vec3(.91,.644,.723),vec3(1.06,1.014,.979),smoothstep(-.28,.18,a));
    light*=mix(vec3(1.),vec3(.84,.719,.762),smoothstep(.53,.92,rim));
  #endif
  if(id==11||id==16) light=vec3(1.064);
  if(id==12) light=mix(vec3(.64,.542,.755),vec3(1.152,1.14,1.16),smoothstep(-.22,.126,a));
  light*=mix(vec3(1.),vec3(.728,.77,1.069),night);
  vec3 warm=mix(vec3(1.,.601,.315),vec3(.255,.697,1.),night);
  float glow=smoothstep(.07,.855,dot(n,vec3(-.556,.314,.768)));
  vec3 finalColor=c*light;
  if(id!=11){
    finalColor+=pow(rim,3.6)*(.043+glow*.33)*warm;
    vec3 sun=vec3(-.445,.292,.847);
    float direct=dot(n,sun);
    float against=smoothstep(.21,.96,-dot(view,sun));
    float exposure=mix(.18+.82*vSun,.32,night);
    float edge=smoothstep(.068,.67,rim)*(.31+.69*smoothstep(-.28,.28,direct));
    float warmth=id==12 ? 1. : (id==10 ? .19 : .54);
    finalColor+=warm*exposure*warmth*(against*edge*.165+max(0.,direct)*.065);
    if(id==12) finalColor+=.029*glow*vec3(.55,.67,1.);
    if(id==15 || id==14) finalColor+=smoothstep(.829,.881,a)*vec3(.475,.419,.269);
  }
  #endif
  gl_FragColor=vec4(finalColor,1.);
  #include <colorspace_fragment>
}
