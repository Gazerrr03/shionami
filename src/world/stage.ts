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
import { DeepSeek } from '../game/deepseek'
import bayFragment from './bay.frag?raw'
import { scene as homeScene } from '../game/scene.mjs'
import previewMate from '../../assets/mates/whale-01/mate.json' with { type: 'json' }

async function image(url: string, flip = true) {
  const tex = await new T.TextureLoader().loadAsync(url)
  tex.colorSpace = T.SRGBColorSpace
  tex.flipY = flip
  tex.anisotropy = 4
  return tex
}

function releaseAvatar(group: T.Group) {
  const textures = new Set<T.Texture>()
  const skeletons = new Set<T.Skeleton>()
  group.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    if (node instanceof T.SkinnedMesh) skeletons.add(node.skeleton)
    node.geometry.dispose()
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      if (mat.map) textures.add(mat.map)
      mat.dispose()
    }
  })
  for (const texture of textures) {
    texture.dispose()
    if (texture.image instanceof ImageBitmap) texture.image.close()
  }
  for (const skeleton of skeletons) skeleton.dispose()
}

export async function stage(
  canvas: HTMLCanvasElement,
  selection?: { sceneId: string; avatar: { adapter: string; url: string } },
  revision?: string,
) {
  // Standalone geometry previews have no server or active save.
  const avatar = selection?.avatar ?? previewMate.avatar
  if ((selection && selection.sceneId !== homeScene.id) || avatar.adapter !== 'deepseek')
    throw Error('当前构建无法加载这一场景或骨架，请先检查项目清单。')
  const avatarUrl = (id?: string) => id ? avatar.url + '?v=' + encodeURIComponent(id) : avatar.url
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
    loader.loadAsync(homeScene.model),
    loader.loadAsync(avatarUrl(revision)),
    image(homeScene.art.covers, false),
    image(homeScene.art.day),
    image(homeScene.art.night),
  ])
  const house = home.scene
  const night = { value: 0 },
    time = { value: 0 }
  const actor = new DeepSeek(partner, night)
  const recordTime = { value: 0 }
  const surf = tide(time)
  const meteors = new Stars()
  const cup = house.getObjectByName(homeScene.nodes.cup)!
  const guitar = house.getObjectByName(homeScene.nodes.guitar)!
  const carry = instrument(house, actor)
  cup.visible = guitar.visible = false
  const sunlight = sunset(renderer, house, actor, mobile)
  cup.visible = guitar.visible = true
  const mug = followHands(house, actor)
  const warmth = steam()
  scene.add(warmth.mesh)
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
  }
  house.traverse((item) => {
    if (item instanceof T.Mesh) item.material = shaders.home
  })
  const outlines: T.Mesh[] = []
  // The skinned asset carries its own texture, vertex colours and ink shells.
  function bindInk() {
    outlines.length = 0
    actor.traverse(item => {
      if (item instanceof T.Mesh && /^(Body|Skirt|Sleeves|Hosiery|Shoes|Tail|Locks)_\|_Line$/.test(item.name)) outlines.push(item)
    })
  }
  bindInk()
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
  const chime = house.getObjectByName(homeScene.nodes.chime)!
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
  const select = levels(house)
  let detail = levels(actor)
  const draw = renderer.extensions.has('WEBGL_multi_draw')
    ? blockDrawing(house, shaders.home, scene)
    : undefined
  const screen = display(renderer, mobile, outlines, resize, (light) => {
    select(light)
    detail(light)
    draw?.rebuild()
  })
  // A slow download must never roll the room back to a superseded outfit.
  let requested = revision, attempt = 0
  async function syncAvatar(next: string, rebind: () => void) {
    if (next === requested) return
    requested = next
    const id = ++attempt
    if (next === revision) return
    const data = await loader.loadAsync(avatarUrl(next)).catch(error => {
      // The next poll can retry a dropped connection. A superseded
      // download no longer owns either the UI or the live avatar.
      if (id !== attempt) return
      requested = revision
      throw error
    })
    if (!data) return
    if (id !== attempt) return releaseAvatar(data.scene)
    let old: T.Group
    const nextDetail = levels(data.scene)
    try {
      nextDetail(screen.light)
      old = actor.replaceAvatar(data)
    } catch (error) {
      releaseAvatar(data.scene)
      throw error
    }
    revision = next
    rebind()
    bindInk()
    sunlight.bindAvatar()
    detail = nextDetail
    for (const layer of outlines) layer.visible = !screen.light
    releaseAvatar(old)
  }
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
    syncAvatar,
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
