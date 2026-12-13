import * as T from 'three'
import { display, levels } from './display'
import { blockDrawing } from './blocks'
import { followHands } from './mug'
import { instrument } from '../game/guitar'
import { steam } from './steam'
import { sunset } from './light'
import { keepsake } from './keepsake'
import { postcard } from './postcard'
import { tide } from './tide'
import { Stars } from '../game/stars'
import wash from './tide.glsl?raw'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import roomLight from './room.glsl?raw'
import houseVertex from './house.vert?raw'
import houseFragment from './house.frag?raw'
import mioVertex from './mio.vert?raw'
import mioFragment from './mio.frag?raw'
import bayFragment from './bay.frag?raw'

const manifest = {
  home: '/models/quest3/kagurazaka.glb',
  partner: '/models/mio.glb',
  covers: '/art/sleeves.webp',
  day: '/art/komorebi.webp',
  night: '/art/hoshizora.webp',
}

async function image(url: string, flip = true) {
  const tex = await new T.TextureLoader().loadAsync(url)
  tex.colorSpace = T.SRGBColorSpace
  tex.flipY = flip
  tex.anisotropy = 4
  return tex
}

export async function stage(canvas: HTMLCanvasElement) {
  const mobile = matchMedia('(pointer: coarse)').matches || /Quest/.test(navigator.userAgent)
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const camera = new T.PerspectiveCamera(52, 1, 0.035, 300)
  const scene = new T.Scene(),
    rig = new T.Group()
  rig.add(camera)
  scene.add(rig)
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local-floor')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const [home, partner, albums, dusk, stars] = await Promise.all([
    loader.loadAsync(manifest.home),
    loader.loadAsync(manifest.partner),
    image(manifest.covers, false),
    image(manifest.day),
    image(manifest.night),
  ])
  const house = home.scene,
    actor = partner.scene
  const night = { value: 0 },
    time = { value: 0 }
  const recordTime = { value: 0 }
  const surf = tide(time)
  const meteors = new Stars()
  const cup = house.getObjectByName('BlueMug')!
  const guitar = house.getObjectByName('Guitar')!
  const carry = instrument(house, actor)
  cup.visible = guitar.visible = false
  const sunlight = sunset(renderer, house, actor, mobile)
  cup.visible = guitar.visible = true
  const mug = followHands(house, actor)
  const warmth = steam()
  scene.add(warmth.mesh)
  const { sunMatrix, shadowMapStill } = sunlight.uniforms
  const shaders = {
    home: new T.ShaderMaterial({
      vertexShader: houseVertex,
      fragmentShader: wash + roomLight + houseFragment,
      uniforms: {
        ...sunlight.uniforms,
        ...surf.uniforms,
        time,
        night,
        recordTime,
        records: { value: albums },
        feet: { value: actor.position },
      },
      vertexColors: true,
      side: T.DoubleSide,
    }),
    mio: new T.ShaderMaterial({
      vertexShader: mioVertex,
      fragmentShader: mioFragment,
      uniforms: { night, sunMatrix, shadowMapStill },
      vertexColors: true,
      side: T.DoubleSide,
    }),
    hands: new T.ShaderMaterial({
      vertexShader: mioVertex,
      fragmentShader: mioFragment,
      uniforms: { night, sunMatrix, shadowMapStill },
      vertexColors: true,
      side: T.DoubleSide,
      defines: { HAND: 1 },
    }),
    ink: new T.ShaderMaterial({
      vertexShader: mioVertex,
      fragmentShader: mioFragment,
      uniforms: { night },
      vertexColors: true,
      side: T.BackSide,
      defines: { INK_LINE: 1 },
    }),
  }
  house.traverse((item) => {
    if (item instanceof T.Mesh) item.material = shaders.home
  })
  const outlines: T.Mesh[] = []
  const contours: T.Mesh[] = []
  actor.traverse((item) => {
    if (!(item instanceof T.Mesh)) return
    item.material = item.name.startsWith('Hand') ? shaders.hands : shaders.mio
    if (/^(Contour|Fringe|Crown|Tress.|Knit|Skirt|Upper.|Lower.|Shoe.|Calf.|Bag)$/.test(item.name))
      contours.push(item)
  })
  // Add children only after traversal, or they inherit the base shader too.
  for (const item of contours) {
    const ink = new T.Mesh(item.geometry, shaders.ink)
    ink.name = 'Ink'
    ink.morphTargetInfluences = item.morphTargetInfluences
    if (!/^(Contour|Fringe)$/.test(item.name)) outlines.push(ink)
    item.add(ink)
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(194, 40, 21),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 ray;
      void main(){ray=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
      fragmentShader: wash + bayFragment,
      uniforms: {
        ...surf.uniforms,
        dusk: { value: dusk },
        stars: { value: stars },
        meteor: { value: meteors.streak },
        time,
        night,
      },
      side: T.BackSide,
      depthWrite: false,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 3
  const water = new T.Mesh(
    new T.PlaneGeometry(340, 340),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 ray;
      void main(){vec4 p=modelMatrix*vec4(position,1.); ray=p.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: wash + bayFragment,
      uniforms: sky.material.uniforms,
    }),
  )
  water.rotation.x = -Math.PI * 0.5
  water.position.y = -2.28
  water.renderOrder = 2
  scene.add(house, actor, sky, water)
  const chime = house.getObjectByName('Furin')!
  const card = postcard(scene, dusk, stars)
  const glass = keepsake(scene, actor, chime)
  const resize = () => {
    if (renderer.xr.isPresenting) return
    const { clientWidth: w, clientHeight: h } = canvas
    camera.aspect = w / Math.max(h, 1)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(screen.pixelRatio)
    renderer.setSize(w, h, false)
  }
  const select = levels(house, actor)
  const draw = renderer.extensions.has('WEBGL_multi_draw')
    ? blockDrawing(house, shaders.home, scene)
    : undefined
  const screen = display(renderer, mobile, outlines, resize, (light) => {
    select(light)
    draw?.rebuild()
  })
  screen.apply()
  window.addEventListener('resize', resize)
  renderer.xr.addEventListener('sessionend', resize)
  return {
    scene,
    draw,
    renderer,
    camera,
    rig,
    actor,
    house,
    chime,
    glass,
    mug,
    guitar,
    carry,
    warmth,
    cup,
    screen,
    night,
    time,
    resize,
    sunlight,
    surf,
    recordTime,
    card,
    meteors,
  }
}

export type Stage = Awaited<ReturnType<typeof stage>>
