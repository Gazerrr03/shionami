import {
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
  MathUtils,
} from 'three'
import type { Story } from '../app/conversation'
import type { Body } from '../game/body'

// A single object passes from the tideline to the bag and finally to the wind chime.
export function keepsake(scene: Object3D, actor: Object3D, chime: Object3D) {
  const bag = actor.getObjectByName('Bag')!
  const fallback = new Group()
  fallback.position.set(0.146, 0.975, 0.143)
  let anchor = bag
  const pendant = new Group()
  pendant.name = 'Sea glass'
  const gem = new Mesh(
    new DodecahedronGeometry(0.044),
    new ShaderMaterial({
      vertexShader: `
    varying vec3 normalV, eye, stone;
    void main(){
      stone=position/.044;
      normalV=normalize(normalMatrix*mix(normal,stone,.32));
      vec4 p=modelViewMatrix*vec4(position,1.);
      eye=-p.xyz;
      gl_Position=projectionMatrix*p;
    }`,
      fragmentShader: `
    varying vec3 normalV, eye, stone;
    void main(){
      vec3 n=normalize(normalV);
      float edge=1.-max(0.,dot(n,normalize(eye)));
      vec3 c=mix(vec3(.004,.127,.433),vec3(.146,.992,.836),.32+.48*stone.y+.19*n.x);
      float fleck=pow(max(0.,dot(n,normalize(vec3(-.35,.39,.89)))),46.);
      float caustic=pow(max(0.,dot(stone,normalize(vec3(.37,-.69,.61)))),9.);
      c+=vec3(.84,1.,1.)*(pow(edge,1.42)+fleck)+vec3(.069,.55,.635)*caustic;
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  gem.scale.set(0.81, 1.16, 0.58)
  const loop = new Mesh(
    new TorusGeometry(0.015, 0.003, 6, 20),
    new MeshBasicMaterial({ color: 0xffce88 }),
  )
  loop.position.y = 0.053
  const halo = new Mesh(
    new TorusGeometry(0.151, 0.004, 5, 48),
    new MeshBasicMaterial({ color: 0xb2ffed, transparent: true, depthWrite: false }),
  )
  halo.rotation.x = -Math.PI * 0.5
  pendant.add(gem, loop)
  scene.add(halo)
  let current: Story | undefined
  const bagSpot = new Vector3(-0.066, -0.182, 0.116)
  const palm = new Vector3()
  function update(stage: Story, t: number, body: Body) {
    if (current !== stage) {
      current = stage
      loop.visible = stage !== 'beach'
      halo.visible = stage === 'beach'
      if (stage === 'beach') {
        scene.add(pendant)
        pendant.position.set(1.298, -2.192, 17.19)
        pendant.scale.setScalar(1.32)
        halo.position.copy(pendant.position)
        halo.position.y -= 0.009
      } else if (stage === 'bag') {
        anchor.add(pendant)
        pendant.position.copy(bagSpot)
        pendant.scale.setScalar(0.538)
      } else {
        chime.add(pendant)
        pendant.position.set(0, -0.766, 0)
        pendant.scale.setScalar(1.062)
      }
    }
    const ground = stage === 'beach'
    pendant.rotation.set(
      ground ? -1.08 : 0.04,
      ground ? 0.53 : Math.sin(t * 1.62) * 0.247,
      0.137 * Math.sin(t * 2.12),
    )
    if (ground) {
      halo.scale.setScalar(0.854 + 0.195 * Math.sin(3 * t))
      halo.material.opacity = 0.7 + 0.288 * Math.cos(3 * t)
    }
    if (stage === 'bag') {
      // Move the souvenir from the palm to a clasp on the bag. A reloaded
      // session starts on the clasp without replaying the discovery.
      if (body.showing > 0.005) {
        if (pendant.parent !== scene) scene.add(pendant)
        body.handCenter('L', palm).y += 0.052
        const held = MathUtils.smoothstep(body.showing, 0.02, 0.92)
        anchor.localToWorld(pendant.position.copy(bagSpot)).lerp(palm, held)
        pendant.scale.setScalar(0.538 + 0.115 * held)
        pendant.rotation.y += actor.rotation.y
      } else if (pendant.parent !== anchor) {
        anchor.add(pendant)
        pendant.position.copy(bagSpot)
        pendant.scale.setScalar(0.538)
      }
    }
  }
  return {
    update,
    gem,
    get available() {
      return current === 'beach'
    },
    costume(on: boolean) {
      anchor = on ? fallback : bag
      if (on) actor.add(fallback)
      else fallback.removeFromParent()
      current = undefined
    },
  }
}
