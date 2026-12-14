import { MathUtils, PerspectiveCamera } from 'three'
import type { Spot } from '../game/home'
import type { Item } from './attention'

// Real, live cutaways for the caller. Position, centre, horizontal and
// vertical coverage in metres. The main camera, avatar and listener stay put.
type Shot = [label: string, from: Spot, at: Spot, width: number, height: number]
const shots: Partial<Record<Item, Shot>> = {
  music: ['看看吉他', [-2.4, 3.581, 0.72], [-3.366, 3.419, 1.64], 0.751, 1.456],
  record: ['看看唱片机', [-1.94, 4.139, -0.996], [-2.206, 3.586, -1.55], 0.754, 0.612],
  chime: ['看看风铃', [-0.716, 4.936, 3.286], [-0.865, 5.032, 3.788], 0.495, 0.961],
  plush: ['看看饭团', [-2.189, 0.982, 0.623], [-1.873, 0.765, -0.384], 0.751, 0.65],
  bike: ['看看车篮', [1.452, 0.947, 6.157], [0.713, 0.38, 5.425], 1.12, 1.401],
  mug: ['看看茶杯', [-3.013, 3.979, -0.138], [-3.345, 3.803, 0.046], 0.221, 0.43],
}

export function insert(
  button: HTMLButtonElement,
  view: HTMLCanvasElement,
  point: (id: Item) => void,
  mateName: () => string,
) {
  const label = button.querySelector('b')!
  const camera = new PerspectiveCamera(48, 0, 0.028, 300)
  let shot: Shot | undefined
  let open: Item | undefined
  function show(id?: Item) {
    // A question can close the shot before the chat asks what "this" means.
    // Count the reference window from the last look, even after a long pause.
    if (open) point(open)
    open = undefined
    shot = id && shots[id]
    button.hidden = !shot
    if (!id || !shot) return
    button.setAttribute('aria-pressed', 'false')
    label.textContent = shot[0]
    const item = id
    button.onclick = () => {
      if (!shot) return
      point(item)
      open = open ? undefined : item
      button.setAttribute('aria-pressed', String(!!open))
      if (open) camera.aspect = 0
      label.textContent = open ? `回到${mateName()}身边` : shot[0]
    }
  }
  // A tap on the object returns to her. Never hit a hand or the character
  // through a different camera, even if the player holds the touch.
  view.addEventListener(
    'pointerdown',
    (e) => {
      if (!open) return
      e.stopImmediatePropagation()
      button.click()
    },
    true,
  )
  return {
    show,
    renamed() {
      if (open) label.textContent = `回到${mateName()}身边`
    },
    lens(main: PerspectiveCamera) {
      if (!open || !shot) return main
      if (camera.aspect !== main.aspect) {
        const [, from, at, width, height] = shot
        camera.position.fromArray(from)
        camera.lookAt(...at)
        const d = Math.hypot(from[0] - at[0], from[1] - at[1], from[2] - at[2])
        camera.aspect = main.aspect
        camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.max(height, width / camera.aspect) / (2 * d)))
        camera.updateProjectionMatrix()
      }
      return camera
    },
  }
}
