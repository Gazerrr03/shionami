import * as T from 'three'

// A single stereo billboard. The small beads lead from the crown to the
// three pearls. Their staggered crests show activity without implying a %.
export function replyBubbles() {
  const phase = { value: 0 }, fade = { value: 0 }
  const cloud = new T.Mesh(
    new T.PlaneGeometry(1, .68),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: { phase, fade },
      vertexShader: `
        varying vec2 p;
        void main(){
          p = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 p;
        uniform float phase, fade;
        float joinBubbles(float a, float b) {
          float h = max(.066 - abs(a-b), 0.);
          return min(a,b) - h*h/.264;
        }
        float spot(vec2 p, vec2 centre, vec2 radii) {
          vec2 v = (p-centre)/radii;
          return 1. - smoothstep(.48, 1., dot(v,v));
        }
        void main(){
          vec2 q = p-vec2(-.055, .075);
          float d = joinBubbles(length(q-vec2(-.205,-.01))-.165, length(q-vec2(-.032,.014))-.21);
          d = joinBubbles(d, length(q-vec2(.17,-.006))-.185);
          d = min(d, length(p-vec2(.298,-.128))-.062);
          d = min(d, length(p-vec2(.389,-.244))-.032);
          float aa = max(.002, fwidth(d)*.64);
          float inside = 1.-smoothstep(-aa,aa,d);
          float edge = smoothstep(-.053,0.,d);
          float rim = smoothstep(-.022,0.,d);
          vec3 sea = mix(vec3(.032,.086,.18), vec3(.116,.39,.48), smoothstep(-.09,.24,q.y));
          sea += edge * mix(vec3(.21,.19,.36),vec3(.12,.47,.42),smoothstep(-.1,.06,p.y));
          sea += rim*.45 + .88*spot(q,vec2(-.25,.094),vec2(.052,.017));
          sea += .77*spot(q,vec2(-.123,.164),vec2(.026,.016));
          for (int i=0; i<3; i++){
            float pulse = .5+.5*cos(phase-1.19*float(i));
            pulse *= pulse;
            vec2 centre = vec2(.151*(float(i)-1.),-.025+.048*pulse);
            float pearl = 1.-smoothstep(.04-aa,.04+aa,length(q-centre)-.008*pulse);
            sea = mix(sea,mix(vec3(.49,.83,.94),vec3(1.,.99,.86),pulse),pearl);
          }
          float shadow = .26*(1.-smoothstep(0.,.036,d));
          gl_FragColor = vec4(mix(vec3(.008,.029,.072),sea,inside), fade*mix(shadow,.96,inside));
          #include <colorspace_fragment>
        }`,
    }),
  )
  cloud.name = 'ReplyBubbles'
  cloud.renderOrder = 806
  cloud.visible = false
  function animate(age: number, reduced: boolean) {
    cloud.visible = true
    phase.value = reduced ? 1.19 : age * 4.65
    fade.value = reduced ? 1 : T.MathUtils.smoothstep(age, 0, .15)
  }
  return { mesh: cloud, animate }
}
