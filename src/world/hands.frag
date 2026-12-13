uniform float night;
varying vec3 n,eye;
varying vec2 shade;
void main(){
  vec3 normal=normalize(n);
  float facing=max(0.,dot(normal,normalize(eye)));
  float key=dot(normal,vec3(-.482,.719,.501));
  float rim=pow(1.-facing,2.);
  float t=shade.x;
  vec3 sea=mix(vec3(.095,.315,.459),vec3(.422,.823,.86),.67*t+.24*smoothstep(-.19,.04,key));
  sea+=smoothstep(.83,.96,t)*vec3(.19,.12,.08);
  sea+=.085*key;
  vec3 cuff=mix(vec3(.021,.053,.112),vec3(.03,.194,.24),smoothstep(-.47,.6,key));
  float stripe=smoothstep(.091,.095,t)-smoothstep(.103,.107,t);
  cuff=mix(cuff,vec3(.963,.711,.317),stripe);
  vec3 ink=mix(cuff,sea,smoothstep(.138,.154,t));
  ink+=rim*vec3(.421,.659,.765);
  ink*=mix(vec3(1.),vec3(.62,.75,.942),night);
  ink=mix(ink,vec3(1.,.724,.36),shade.y*(.26*rim+.61*smoothstep(.65,1.,t)));
  float opacity=.905+.095*rim;
  gl_FragColor=vec4(ink,opacity*smoothstep(0.,.06,t)*smoothstep(.065,.165,length(eye)));
  #include <colorspace_fragment>
}
