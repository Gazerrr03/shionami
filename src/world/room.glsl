// Inside only. Pigment and short-range ambient occlusion are baked. The
// shape of the light comes from openings in the real building, evaluated in
// world space. Shader constants below are linear, not display-space colours.
float radial(vec3 delta) { return 1./(1.+dot(delta,delta)); }
float pool(vec3 delta, vec3 n){
  float d=dot(delta,delta);
  return (.26+.74*max(0.,dot(n,delta)*inversesqrt(.008+d)))/(1.+1.68*d);
}
vec3 roomLight(vec3 p,vec3 n,vec3 eye,vec3 pigment,int m,float ao,float beam,float open,float night,vec3 key){
  float rear=1.-smoothstep(-2.8,.45,p.z);
  float sea=smoothstep(.16,3.55,p.z);
  float landing=1.-smoothstep(.86,2.37,length(p.xz-vec2(1.41,-.73)));
  float living=smoothstep(2.71,2.98,p.y)*(1.-smoothstep(5.02,5.43,p.y));
  float skylight=smoothstep(2.78,9.84,p.y);
  float low=1.-smoothstep(.0,.71,abs(p.y-2.94));
  float quartz=step(.83,n.y);
  // Sun-bleached maple, with fine seams and staggered joints. The floor
  // is a connected surface around the stairwell, not a fan of radial planks.
  if(m==1&&quartz>.5&&(abs(p.y-2.94)<.006||abs(p.y-5.14)<.006)){
    vec2 st=vec2(p.x+.34,p.z+.085)*vec2(.513,6.51);
    st.x+=fract(floor(st.y)*.38197)*2.;
    vec2 f=fract(st);
    vec2 aa=clamp(fwidth(st),vec2(.0006),vec2(.112));
    vec2 line=smoothstep(vec2(0.),aa+.005,min(f,1.-f));
    float seam=mix(.95,1.,line.x)*mix(.81,1.,line.y);
    pigment*=seam*(.962+.073*fract(dot(floor(st),vec2(.791,.384))));
  }
  float cavity=pow(ao,1.17);
  float ceiling=.79+.21*n.y;
  float rim=max(0.,1.-abs(dot(eye,n)));
  float sun=beam*smoothstep(.038,.967,open);
  // Amber bounced from the floor fills the shaded side of the face and
  // chair. Walnut trusses go cooler high up in the unlit return.
  vec3 base=mix(vec3(.225,.228,.326),vec3(.561,.515,.571),sea*.89);
  base+=vec3(.142,.14,.164)*(skylight*.73+rear*.36);
  base*=ceiling+.06*n.x;
  base+=vec3(.192,.091,.044)*(1.-.69*n.y)*(.76+.32*sea+.36*low);
  base+=vec3(.173,.121,.075)*(.4+.6*max(0.,-n.z))*living;
  base+=vec3(.053,.062,.081)*(.5+.5*n.z)*landing;
  vec3 dark=vec3(.039,.057,.122)*(.87+.21*n.y)+vec3(.03,.066,.114)*sea;
  vec3 glow=mix(base,dark,night);
  vec3 direct=mix(vec3(2.52,1.653,.786)*sun,vec3(.021,.035,.075)*beam*sea,night);
  // A real, narrow pendant over the table. Keep the next room dark.
  vec3 table=vec3(2.748,5.092,1.997)-p;
  float cone=1.-smoothstep(.28,.72,length(table.xz)*.66-.142*table.y);
  float dinner=pool(table,n)*(.163+cone*2.836)*smoothstep(-.09,.13,table.y);
  vec3 counter=vec3(clamp(p.x,-1.,3.78),4.517,-3.093)-p;
  float strip=smoothstep(-.025,.193,counter.y)*pool(counter,n)*(1.-.46*landing);
  float lamps=pool(vec3(-3.918,4.318,-1.511)-p,n)*1.63
    +pool(vec3(2.15,2.11,2.593)-p,n)
    +pool(vec3(-2.21,2.562,.098)-p,n)*.79
    +pool(vec3(3.952,5.932,-2.905)-p,n)*1.4
    +pool(vec3(2.018,9.466,1.247)-p,n)*.88;
  float spill=radial(table*vec3(.866,1.03,.866));
  float lampPower=(lamps+.293*spill+strip*1.423+dinner)*mix(.265,1.285,night);
  vec3 tungsten=mix(vec3(1.,.651,.34),vec3(1.,.538,.225),night)*lampPower;
  vec3 light=pigment*(glow+tungsten)*cavity*mix(vec3(.693,.713,.953),vec3(1.),cavity);
  light+=pigment*direct*(.26+.74*cavity);
  // Thin view-dependent glints on ceramic glaze, metal and lacquer.
  if(m==1||m==3||m==6||m==8){
    float polished=m==3||m==6?1.:.14;
    float spec=dot(n,normalize(key+eye));
    float band=smoothstep(.914,.996,spec);
    float reflection=dot(n,normalize(normalize(table)+eye));
    float nick=smoothstep(.989,.996,reflection)*spill;
    float outline=pow(rim,3.);
    light+=mix(vec3(1.,.768,.494),vec3(.162,.323,.481),night)*polished*(.083*outline+open*band*.556);
    light+=vec3(1.,.754,.587)*polished*nick*(.31+.652*night);
    light+=vec3(.068,.056,.034)*max(open*sun,.5*lampPower)*smoothstep(.78,.98,rim);
  }
  if(m==4)light=pigment*vec3(1.88,1.614,1.318)*(1.+night*.86)+vec3(.21,.106,.036);
  // Very local air around the lamp; no screen filter, bloom or lens blur.
  float tint=(.012+.053*night)*radial(table*3.9);
  return light+vec3(1.,.67,.297)*tint;
}
