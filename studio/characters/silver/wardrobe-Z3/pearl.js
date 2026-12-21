import {keyLight,gloss} from './silk.js';
// F stores one smoothed direction per section. The vertex stage interpolates
// along the full length, independent of UV seams, triangles or screen pixels.
export function finishPearl(mat){
  mat.customProgramCacheKey=()=> 'K silver';
  mat.map.anisotropy=8;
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
        float lobe=exp2(-17.*th*th);
        float lit=smoothstep(-.33,.87,dot(n,L));
        float facing=abs(n.z);
        float roll=smoothstep(.06,.66,facing);
        vec3 base=diffuseColor.rgb;
        float halfTone=1.-smoothstep(.59,.92,base.g);
        base*=1.-gloss*(1.-lit)*vec3(.151,.137,.072)*halfTone;
        float glow=lobe*(.079+.081*lobe)*lit*roll*smoothstep(.225,.74,base.g);
        // A narrow iridescent contour on the lit side. The core retains its painted value.
        float sky=exp2(-47.*(facing-.42)*(facing-.42))*lit*lit;
        glow+=.112*sky*smoothstep(.24,.6,base.g);
        base=mix(base,vec3(.976,.99,1.),clamp(gloss*glow,0.,1.));
        // The brightest fibre planes open up as the light crosses the crest.
        float sheen=smoothstep(.42,.632,base.g)*(1.-smoothstep(.76,.89,base.g));
        base+=gloss*sheen*vec3(.018,.020,.009);
        float flash=smoothstep(.669,.84,base.g);
        float shadow=1.-smoothstep(.358,.64,base.g);
        base=mix(base,vec3(.98,.99,1.),gloss*flash*(.225+.068*lit));
        base*=vec3(1.)-gloss*vec3(.101,.100,.048)*shadow;
        float edge=1.-smoothstep(.027,.345,facing);
        diffuseColor.rgb=mix(base,min(base,vec3(.085,.072,.231)),.82*edge);
      `);
  };
}


