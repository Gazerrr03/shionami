import {keyLight,gloss} from './silk.js';
// F stores one smoothed direction per section. The vertex stage interpolates
// along the full length, independent of UV seams, triangles or screen pixels.
export function finishClean(mat){
  mat.customProgramCacheKey=()=> 'F continuous';
  mat.map.anisotropy=4;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.keyLight=keyLight;
    shader.uniforms.gloss=gloss;
    shader.vertexShader='attribute vec4 _flow; varying vec3 fFlow; varying vec3 fNormal;\n'+shader.vertexShader
      .replace('#include <project_vertex>',`#include <project_vertex>
        vec3 strand = _flow.xyz*2.-1.;
        vec3 fN = normal;
        #ifdef USE_SKINNING
          mat4 fk=skinWeight.x*boneMatX+skinWeight.y*boneMatY+skinWeight.z*boneMatZ+skinWeight.w*boneMatW;
          mat3 skinDir=mat3(bindMatrixInverse*fk*bindMatrix);
          strand=skinDir*strand;
          fN=skinDir*fN;
        #endif
        fFlow=normalMatrix*strand;
        fNormal=normalMatrix*fN;
      `);
    shader.fragmentShader='varying vec3 fFlow; varying vec3 fNormal; uniform float keyLight; uniform float gloss;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 n=normalize(fNormal);
        n=gl_FrontFacing?n:-n;
        vec3 L=normalize(vec3(keyLight,.53,.82));
        vec3 H=normalize(L+vec3(0.,0.,1.));
        float th=dot(normalize(fFlow),H);
        float lobe=exp2(-12.*th*th);
        float lit=smoothstep(-.33,.87,dot(n,L));
        float facing=abs(n.z);
        float roll=smoothstep(.06,.66,facing);
        vec3 base=diffuseColor.rgb;
        float halfTone=1.-smoothstep(.59,.92,base.g);
        base*=1.-gloss*(1.-lit)*vec3(.151,.137,.072)*halfTone;
        float glow=lobe*(.16+.055*lobe)*lit*roll*smoothstep(.18,.61,base.g);
        base=mix(base,vec3(.976,.99,1.),clamp(gloss*glow,0.,1.));
        float edge=1.-smoothstep(.01,.28,facing);
        diffuseColor.rgb=mix(base,min(base,vec3(.085,.072,.231)),.67*edge);
      `);
  };
}
