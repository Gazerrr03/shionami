export async function emulate(p, keepBrowser = false) {
  await p.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' })
  await p.addInitScript(keepBrowser => {
    window.addEventListener('DOMContentLoaded', () => {
      // A PC browser can drive a Quest through its own XR runtime. Keep
      // those tests separate from the standalone Oculus Browser profile.
      const profile = keepBrowser ? { ...IWER.metaQuest3, userAgent:navigator.userAgent } : IWER.metaQuest3
      const device = (window.device = new IWER.XRDevice(profile, { stereoEnabled: true }))
      device.installRuntime({ forceInstall: true })
      const request = navigator.xr.requestSession.bind(navigator.xr)
      navigator.xr.requestSession = async (...args) => {
        const session = (window.session = await request(...args))
        window.framesRendered = 0
        const step = () => {
          window.framesRendered++
          session.requestAnimationFrame(step)
        }
        session.requestAnimationFrame(step)
        return session
      }
    })
  }, keepBrowser)
  async function press(id) {
    for (const v of [1, 0]) {
      await p.evaluate(([id, v]) => device.controllers.right.updateButtonValue(id, v), [id, v])
      await p.waitForTimeout(316)
    }
  }
  async function greet() {
    await p.evaluate(async () => {
      const hand = device.controllers.right.position
      const { x, y, z } = hand
      // IWER flags controller poses as emulated even when this fixture
      // supplies a full trajectory. Model a tracked right grip just for the
      // wave. Preserve missing poses and the runtime's tracking checks.
      const grip = Array.from(session.inputSources).find(s => s.handedness === 'right' && !s.hand)?.gripSpace
      const getPose = XRFrame.prototype.getPose
      XRFrame.prototype.getPose = function (space, ref) {
        const pose = getPose.call(this, space, ref)
        if (pose && space === grip) Object.defineProperty(pose, 'emulatedPosition', { value: false })
        return pose
      }
      await new Promise((done) => {
        let start
        function wave(t) {
          start ??= t
          const u = (t - start) / 1000
          hand.set(0.16 + 0.152 * Math.sin(Math.PI * 4.68 * u), 1.557, -0.457)
          if (u < 1.05) session.requestAnimationFrame(wave)
          else {
            hand.set(x, y, z)
            done()
          }
        }
        session.requestAnimationFrame(wave)
      }).finally(() => { XRFrame.prototype.getPose = getPose })
    })
  }
  async function aim(index, count = 7, hand = false) {
    await p.evaluate(
      ([index, count, hand]) => {
        const ctrl = hand ? device.hands.right : device.controllers.right
        if (hand) ctrl.setPin(null)
        // Aim the ray at the centre of the corresponding world-space button.
        const { cos, sin, atan2, hypot } = Math
        const x = ((index + 0.5) / count - 0.5) * 1.52
        // The panel is attached to the camera. Match a seated viewer
        // pitching their head down towards the guitar as well as upright.
        const py = -0.756 - 0.073 * cos(0.478)
        const pz = -1.45 + 0.073 * sin(0.478)
        const { x: s, w: c } = device.quaternion
        const y = device.position.y + (1 - 2 * s * s) * py - 2 * s * c * pz
        const z = (1 - 2 * s * s) * pz + 2 * s * c * py
        ctrl.position.set(0.218, 1.22, -0.34)
        const dx = x - 0.218,
          dy = y - 1.22,
          dz = z + 0.34
        const yaw = atan2(-dx, -dz) / 2,
          pitch = atan2(dy, hypot(dx, dz)) / 2
        ctrl.quaternion.set(
          cos(yaw) * sin(pitch),
          sin(yaw) * cos(pitch),
          -sin(yaw) * sin(pitch),
          cos(yaw) * cos(pitch),
        )
      },
      [index, count, hand],
    )
    await frames(4)
  }
  async function frames(num) {
    await p.evaluate(
      (n) =>
        new Promise((done) => {
          const tick = () => (--n <= 0 ? done() : session.requestAnimationFrame(tick))
          session.requestAnimationFrame(tick)
        }),
      num,
    )
  }
  async function trigger() {
    for (const v of [1, 0]) {
      await p.evaluate((v) => device.controllers.right.updateButtonValue('trigger', v), v)
      await frames(3)
    }
  }
  async function pinch() {
    for (const v of [1, 0]) {
      await p.evaluate((v) => device.hands.right.updatePinchValue(v), v)
      await frames(4)
    }
  }
  return { press, greet, aim, frames, trigger, pinch }
}
