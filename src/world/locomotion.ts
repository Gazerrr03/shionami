import * as T from 'three'

// These constraints apply to controller input only. Physical head
// tracking and deliberate choices of a place always remain available.
export const controls = {
  still: ['定点聊天', '摇杆已锁定。按 X 打开腕表选择地点。'],
  blink: ['只用瞬移', '右摇杆前推瞄准，松开瞬移。左右拨动转身。'],
  shade: ['步行带暗角', '左摇杆走动时，视野边缘会变暗。停下就恢复。'],
  free: ['自由步行', '左摇杆行走，右摇杆转身或瞬移，按 X 打开腕表。'],
} as const
type Mode = keyof typeof controls
const key = 'shionami.motion'

export class Sticks {
  mode: Mode = 'free'
  private rearm = false
  private held = false
  constructor(reduced: boolean) {
    if (reduced) this.mode = 'blink'
    try {
      const saved = localStorage.getItem(key)
      if (saved && Object.hasOwn(controls, saved)) this.mode = saved as Mode
    } catch {}
  }
  suspend() {
    this.rearm = true
  }
  select(mode: Mode) {
    this.mode = mode
    this.rearm = true
    try {
      localStorage.setItem(key, mode)
    } catch {}
    return controls[mode][1]
  }
  // A stick held while the selection changes must not become a new input.
  get walking() {
    return !this.rearm && (this.mode === 'free' || this.mode === 'shade')
  }
  turn(sources: XRInputSourceArray) {
    if (this.rearm) {
      for (const source of sources) {
        const pad = source.gamepad
        if (pad && Math.hypot(pad.axes[2] ?? 0, pad.axes[3] ?? 0) > 0.2) return false
      }
      this.rearm = false
    }
    return this.mode !== 'still'
  }
  // Remap a radial dead zone without suddenly jumping to 20% speed.
  gain(x: number, y: number, aiming: boolean) {
    const r = Math.hypot(x, y)
    if (r <= 0.2) {
      this.held = false
      return 0
    }
    if (aiming) this.held = true
    if (!this.walking || this.held) return 0
    return Math.min(1, (r - 0.2) / 0.8) / r
  }
}

// Evaluate the angle in each eye's own view, independent of viewport or
// headset resolution. The centre and the subtitle layer remain untouched.
export function shade(camera: T.Camera) {
  const amount = { value: 0 }
  const edge = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { amount },
      vertexShader: `
      varying vec3 ray;
      void main(){
        vec4 eye = modelViewMatrix * vec4(position,1.);
        ray = eye.xyz;
        gl_Position = projectionMatrix * eye;
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform float amount;
      void main(){
        vec2 slope=ray.xy/ray.z;
        float fade=smoothstep(.235,1.3,dot(slope,slope));
        gl_FragColor=vec4(.022,.046,.089,fade*amount);
      }`,
    }),
  )
  edge.position.z = -0.16
  edge.visible = false
  edge.renderOrder = 998
  camera.add(edge)
  return (speed = 0, dt = 0) => {
    amount.value = dt
      ? T.MathUtils.damp(amount.value, Math.min(0.82, 1.28 * speed), speed ? 12 : 9, dt)
      : 0
    edge.visible = amount.value > 0.012
  }
}
