// Exercise the staged renderer, XR input events and stereo views. Three's
// normal devtools hook is installed only inside a disposable test page.
export async function observe(p) {
  await p.addInitScript(() => {
    const bus = (window.__THREE_DEVTOOLS__ = new EventTarget())
    const scenes = []
    bus.addEventListener('observe', ({ detail: o }) => {
      if (o.isScene) scenes.push(o)
      if (o.isWebGLRenderer && !o.domElement.classList.contains('mapCanvas')) window.renderer = o
    })
    const canvas = CanvasRenderingContext2D.prototype,
      write = canvas.fillText,
      clear = canvas.clearRect
    const ink = new WeakMap()
    canvas.clearRect = function (...args) {
      if (this.canvas.width === 960) ink.set(this.canvas, [])
      return clear.apply(this, args)
    }
    canvas.fillText = function (value, x, y, ...rest) {
      ink.get(this.canvas)?.push({ value, x, y })
      return write.call(this, value, x, y, ...rest)
    }
    window.part = (name) => scenes.map((o) => o.getObjectByName(name)).find(Boolean)
    window.watch = () => {
      const panel = part('WristProjection'),
        dial = part('TideWatch')
      if (!panel) return {}
      const canvas = panel.material.map.image
      return {
        open: panel.visible,
        items: panel.visible ? ink.get(canvas) : [],
        position: panel.position.toArray(),
        wrist: dial.position.toArray(),
        tracked: dial.visible,
        normal: dial.position.clone().set(0, 0, 1).applyQuaternion(dial.quaternion).toArray(),
        caption: part('OptInCaption').visible,
        rig: panel.parent.position.toArray(),
        rotation: panel.parent.quaternion.toArray(),
        eyes: renderer.xr.getCamera().cameras.length,
        bounds: !panel.visible
          ? []
          : renderer.xr.getCamera().cameras.map((eye) =>
              Math.max(
                ...[-0.48, 0.48].flatMap((x) =>
                  [-0.45, 0.45].flatMap((y) => {
                    const v = panel.localToWorld(panel.position.clone().set(x, y, 0)).project(eye)
                    return [Math.abs(v.x), Math.abs(v.y)]
                  }),
                ),
              ),
            ),
      }
    }
  })
}
export function wrist(p, xr) {
  const state = () => p.evaluate(() => window.watch())
  async function button(key, value, side = ['x', 'y'].includes(key) ? 'left' : 'right') {
    await p.evaluate(
      ([key, value, side]) =>
        device.controllers[side].updateButtonValue(key.length === 1 ? key + '-button' : key, value),
      [key, value, side],
    )
    await xr.frames(3)
  }
  async function tap(key, side) {
    await button(key, 1, side)
    await button(key, 0, side)
  }
  async function aim(label, hand = false, side = 'right') {
    await p.evaluate(
      ([label, hand, side]) => {
        const panel = part('WristProjection'),
          canvas = panel.material.map.image,
          items = watch().items
        const point = typeof label === 'number' ? items[label] : items.find((x) => x.value === label)
        if (!point) throw Error(String(label) + ' missing: ' + items.map((i) => i.value).join(','))
        const target = panel.position
          .clone()
          .set(
            point.x / canvas.width - 0.5,
            0.5 - (point.y - (items[0].value === '潮间' || /^\d\d:\d\d/.test(items[0].value) ? 41 : 2)) / canvas.height,
            0,
          )
        target.multiply(panel.scale).applyQuaternion(panel.quaternion).add(panel.position)
        const ctrl = (hand ? device.hands : device.controllers)[side]
        if (hand) ctrl.setPin(null)
        ctrl.position.set(side === 'right' ? 0.19 : -0.19, device.position.y - 0.295, -0.22)
        const delta = target.sub(ctrl.position).normalize()
        const q = panel.quaternion.clone().setFromUnitVectors(delta.clone().set(0, 0, -1), delta)
        ctrl.quaternion.set(q.x, q.y, q.z, q.w)
      },
      [label, hand, side],
    )
    await xr.frames(3)
  }
  async function select(label, side = 'right') {
    await aim(label, false, side)
    await tap('trigger', side)
  }
  return { state, aim, button, tap, select }
}
