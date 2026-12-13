uniform sampler2D dusk;
uniform sampler2D stars;
uniform float night,time;
uniform vec4 meteor;
varying vec3 ray;
const float PI=3.14159265;
// A single ribbon in angular space. It appears in reflected sky samples too.
vec3 trail(vec2 point){
  vec2 dp=point-meteor.xy;
  float along=dot(dp,vec2(.811,.585));
  float side=abs(dot(dp,vec2(-.585,.811)));
  float fade=1.-smoothstep(0.,meteor.z+.001,along);
  float beam=exp(-side*610.)*fade*step(0.,along);
  float haze=exp(-side*96.)*fade*step(0.,along);
  float d=length(dp);
  float head=exp(-d*228.)+.21*exp(-d*33.);
  vec3 tint=mix(vec3(.22,.61,1.),vec3(1.,.73,.39),fade*fade);
  return (vec3(2.9,2.43,1.68)*head+tint*(beam*2.1+haze*.29))*meteor.w;
}
vec3 sky(vec3 d) {
  vec2 point=vec2(atan(-d.x,d.z),asin(clamp(d.y,-1.,1.)));
  float u=.5+point.x/PI;
  u=1.-abs(1.-abs(u));
  float v=clamp((point.y+.019)/1.13,0.,.997);
  vec3 c=mix(texture2D(dusk,vec2(u,v)).rgb,texture2D(stars,vec2(u,v)).rgb,night);
  if(meteor.w>0.)c+=trail(point)*night;
  return mix(c,mix(vec3(.052,.213,.588),vec3(.003,.009,.058),night),smoothstep(.781,1.,v));
}
float hash(vec2 v) {
  vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise(vec2 p) {
  vec2 a=floor(p),b=fract(p); b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
}
// A broken path from the viewer to one lantern. The changing waves live on
// the sea, so the two eyes see the same crests from slightly different angles.
float lantern(vec2 p,vec2 lamp,float height,float ripples,float width){
  vec2 track=lamp-cameraPosition.xz;
  float len=max(.1,length(track));
  vec2 q=(p-cameraPosition.xz)/len,axis=track/len;
  float u=dot(q,axis);
  float eye=max(.05,cameraPosition.y+2.28);
  float at=eye/(eye+height);
  float lateral=abs(dot(q,vec2(axis.y,-axis.x))+.036*ripples);
  float path=1.-smoothstep(.16,.613,abs(u-at));
  float band=1.-smoothstep(.001,.004+width*u,lateral);
  return band*path*smoothstep(.01,.17,u)*(1.-smoothstep(.923,1.,u));
}
// Project the sea in world coordinates. Both eyes meet at the same moving crests.
vec3 water(vec3 d) {
  float along=(-2.28-cameraPosition.y)/min(d.y,-.0001);
  vec2 p=cameraPosition.xz+along*d.xz;
  float sweep=smoothstep(4.,48.,along);
  float heading=time*.43;
  float roll=noise(p*vec2(.32,.436)+vec2(.04,heading*.116));
  vec2 q=p*vec2(1.68,2.16)+vec2(roll,heading+roll);
  float swell=noise(q);
  float rough=noise(q*vec2(2.11,2.71)+vec2(-.24,heading));
  float chop=(swell*.752+rough*.248-.5)*(1.-sweep*.65);
  vec3 reflected=sky(normalize(vec3(d.x+.052*chop,-d.y+.115*chop+.067,d.z)));
  vec3 deep=mix(vec3(.028,.182,.298),vec3(.003,.019,.083),night);
  vec3 shallows=mix(vec3(.137,.446,.505),vec3(.009,.122,.202),night);
  float nearShore=1.-smoothstep(17.9,24.,p.y);
  vec3 c=mix(mix(deep,shallows,nearShore),reflected,.245+.28*sweep+.398*chop);
  float glint=pow(clamp(dot(normalize(vec2(d.x,d.z)),vec2(-.427,.904)),0.,1.),115.);
  float shine=smoothstep(.116,.189,chop)*(1.-sweep);
  vec3 sunlight=mix(vec3(1.5,1.026,.55),vec3(.062,.488,.684),night);
  c+=sunlight*(glint*(.122+shine*1.25)+.089*shine)*(1.-.96*sweep);
  float bank=p.y-17.84+.168*sin(p.x*1.38)+.126*sin(p.x*2.54+heading*.6);
  float tide=sin(bank*2.68+time*1.08+2.36*roll+1.31*chop);
  float crest=smoothstep(.695,1.,tide)*smoothstep(.31,.91,swell+.237*rough);
  float lace=1.-smoothstep(.033,.223+.318*swell+.172*sin(time),bank);
  float fleck=noise(p*vec2(14.6,8.1)+vec2(0.,time*.76));
  float spark=smoothstep(.688,.895,fleck)*smoothstep(.36,.636,swell);
  float foam=(.145*lace+.367*crest+(.264+.854*crest)*spark)*(.146+.854*nearShore)*(1.-sweep);
  vec3 surf=mix(vec3(.962,1.,.93),vec3(.075,1.36,2.16),night);
  c+=surf*foam*(.756+night*.815);
  c+=night*vec3(.019,.497,.86)*nearShore*(.136+.272*crest)*(.44+swell);
  if(night>.02&&d.z>0.&&p.y<54.4){
    float shimmer=rough-.5+.316*(swell-.5);
    float strips=smoothstep(.48,.694,fleck+.27*rough)*(.317+.84*rough);
    float beacon=lantern(p,vec2(-18.721,54.37),7.34,shimmer,.031);
    float quay=lantern(p,vec2(-24.113,51.65),2.,shimmer,.014)+
               lantern(p,vec2(-13.381,51.65),2.,shimmer,.013)+
               lantern(p,vec2(-6.278,51.65),2.,shimmer,.013);
    c+=vec3(1.,.541,.176)*night*(.058+.73*strips)*(.24*quay+.85*beacon);
  }
  c+=wake(p,time,night);
  return mix(c,sky(normalize(vec3(d.x,max(0.,-.23*d.y),d.z))),smoothstep(46.,405.,along));
}
void main(){
  vec3 d=normalize(ray);
  vec3 c=d.y<-.001 ? water(d) : sky(d);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
