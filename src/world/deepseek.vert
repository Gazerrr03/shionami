#include <common>
#include <morphtarget_pars_vertex>
varying vec3 vNormal, vWorld, vPigment;
varying float vInk, vSun;
uniform mat4 sunMatrix;
uniform sampler2D shadowMapStill;
void main(){
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vec3 objectNormal = normal;
  #ifdef HAND
    #include <morphnormal_vertex>
  #endif
  vNormal=normalize(mat3(modelMatrix)*objectNormal);
  vWorld=(modelMatrix*vec4(transformed,1.)).xyz;
  vPigment=color.rgb;
  vInk=uv.x*32.;
  #ifdef INK_LINE
    vWorld+=vNormal*.00106;
  #else
    // The house already knows where the sun reaches. Sample per vertex,
    // keeping the shadow soft as hair and clothing pass a window frame.
    vec3 p=(sunMatrix*vec4(vWorld,1.)).xyz*.5+.5;
    vSun=any(greaterThan(abs(p-.5),vec3(.498))) ? 1. :
      smoothstep(-.00034,.00041,texture2D(shadowMapStill,p.xy).x-p.z+.00022);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}
