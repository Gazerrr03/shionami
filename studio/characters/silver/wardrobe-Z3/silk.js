// Reflection along a deformed hair lock. Compute the longitudinal tangent after skinning
// and wind from the derivatives of position and the width coordinate on the atlas.
export const keyLight={value:-.45};
export const gloss={value:1};
export function finishSilk(mat){
  mat.customProgramCacheKey=()=> 'E flow 1';
  mat.map.anisotropy=4;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.keyLight=keyLight;
    shader.uniforms.gloss=gloss;
    shader.vertexShader='varying vec3 ePoint; varying vec3 eNormal;\n'+shader.vertexShader
       .replace('#include <project_vertex>','#include <project_vertex>\n ePoint=mvPosition.xyz;eNormal=normalMatrix*normal;');
    shader.fragmentShader='varying vec3 ePoint; varying vec3 eNormal; uniform float keyLight; uniform float gloss;\n'+shader.fragmentShader
       .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 n=normalize(eNormal);
        if(n.z<0.)n=-n;
        vec3 eye=vec3(0.,0.,1.);
        vec3 dx=dFdx(ePoint),dy=dFdy(ePoint);
        vec3 fiber=(dy*dFdx(vMapUv.x)-dx*dFdy(vMapUv.x))*1e7;
        fiber*=inversesqrt(max(dot(fiber,fiber),1e-10));
        vec3 L=normalize(vec3(keyLight,.53,.82));
        vec3 H=normalize(L+eye);
        float crossLight=abs(dot(fiber,H));
        float halo=exp2(-14.*crossLight*crossLight);
        float silk=exp2(-106.*crossLight*crossLight);
        vec3 base=diffuseColor.rgb;
        float lit=dot(n,L);
        float shadow=1.-smoothstep(-.3,.8,lit);
        float white=smoothstep(.59,.92,base.g);
        float roll=smoothstep(.05,.62,n.z);
        float gate=smoothstep(.19,.63,base.g)*roll*smoothstep(-.24,.64,lit);
        base*=1.-gloss*shadow*vec3(.15,.125,.079)*(1.-white);
        float glow=(.068*halo+.181*silk)*gate;
        base=mix(base,vec3(.976,.99,1.),clamp(gloss*glow,0.,1.));
        float edge=1.-smoothstep(.025,.23,n.z);
        diffuseColor.rgb=mix(base,min(base,vec3(.052,.055,.235)),.65*edge);
        `);
  };
}

