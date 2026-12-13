varying vec3 vWorld, vNormal, vTint;
varying vec2 vSurface;
varying vec3 vShadow;
varying vec3 vCast;
uniform mat4 sunMatrix,castMatrix;
uniform float time;

void main() {
  vWorld = (modelMatrix * vec4(position,1.)).xyz;
  vNormal = normalize(mat3(modelMatrix)*normal);
  vSurface = uv;
  vTint = color.rgb;
  int id=int(uv.x*32.+.5);
  if(id==5||id==26){
    float sway=sin(1.53*time+.72*vWorld.x+.54*vWorld.z);
    vWorld.x+=.012*sway+.004*sin(time*3.+6.*vWorld.y);
    vWorld.z+=.007*cos(1.16*time+vWorld.x);
  }
  if(id==2&&vWorld.y>2.961&&vWorld.x<.097&&abs(vWorld.z-3.19)<.157){
    float t=clamp((3.947-vWorld.y)*1.02,0.,1.);
    vWorld.z-=t*t*(.08*sin(time*1.82+vWorld.x*3.8)+.087);
  }
  vShadow = (sunMatrix * vec4(vWorld+vNormal*.012, 1.)).xyz*.5+.5;
  vCast=(castMatrix*vec4(vWorld,1.)).xyz*.5+.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
}
