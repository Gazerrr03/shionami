uniform vec3 tideMarks[6];
uniform float tideUntil;

// A broken foam ring and a handful of sparkling points on either side of it.
vec3 wake(vec2 point,float clock,float dusk){
  if(clock>tideUntil||point.y<15.3||point.y>20.)return vec3(0.);
  float light=0.;
  vec2 grid=point*46.;
  vec3 p=fract(floor(grid).xyx*vec3(.113,.137,.133));
  p+=dot(p,p.zxy+33.);
  float seed=fract((p.x+p.y)*p.z);
  float spots=1.-smoothstep(.11,.38,length(fract(grid)-.5));
  for(int i=0;i<6;i++){
    vec3 mark=tideMarks[i];
    float age=clock-mark.z;
    if(age<0.||age>2.1)continue;
    vec2 dp=point-mark.xy;
    float r=length(dp);
    if(r>1.02)continue;
    float radius=.046+.63*(1.-exp(-2.28*age));
    float edge=abs(r-radius+.021*sin(dp.x*25.+dp.y*19.1+age*5.)+.052*(seed-.5));
    float foam=(1.-smoothstep(.002,.048,edge))*(.29+.71*seed);
    float pool=(1.-smoothstep(.01,radius+.1,r))*(.48+.38*seed);
    float stars=spots*smoothstep(.723,.955,seed)*(1.-smoothstep(radius*.65,radius+.26,r));
    light+=(foam+pool+3.74*stars)*smoothstep(0.,.073,age)*(1.-smoothstep(.27,2.1,age));
  }
  return mix(vec3(.58,.87,.98),vec3(.038,1.15,2.42),dusk)*light;
}
