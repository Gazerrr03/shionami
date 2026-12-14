import {
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  CylinderGeometry,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three'
import { belt } from '../game/contact.ts'
import type { Body } from '../game/body.ts'

const mode = { desktop: '估算', head: '头显估算', torso: '躯干追踪', lost: '追踪中断' }
const touch = { touch: '轻触', pinch: '捏合', stroke: '轻抚', wrap: '环抱' }
const phase = {
  idle: '待机',
  running: '靠近',
  waiting: '等待',
  contact: '贴合',
  completed: '完成',
  expired: '未接触',
  cancelled: '取消',
  released: '松开',
  blocked: '受阻',
}

export function contactLabel(body: Body) {
  const s = body.senses,
    f = body.motion.fit
  let state = body.motion.waitingForHeight ? '等你俯身' : phase[body.motion.status]
  if (s.wrapped) state = f.touching && body.motion.mutual ? '回抱' : '环抱'
  else if (s.embracing) state = '环抱确认中'
  else if (body.touches?.label) state = body.touches.label
  else if (!body.touches && s.atWaist && s.recent && s.recent !== 'wrap' && s.reaction > 0)
    state = touch[s.recent]
  const last = f.count ? f.distance : f.smallest
  const error = Number.isFinite(last) ? ' · ' + (f.count ? '' : '最近 ') + Math.round(100 * last) + ' cm' : ''
  return mode[s.player.source] + ' · ' + state + error
}

// Only allocated when requested. Debug markers and hand positions are never
// sent to the console service or saved. The inspector lives in this XR session.
function markers(scene: Scene) {
  const group = new Group()
  group.name = 'ContactInspector'
  scene.add(group)
  const sphere = new SphereGeometry(1, 10, 7)
  const mark = (name: string, color: number, size: number, shape: BufferGeometry = sphere) => {
    const m = new Mesh(
      shape,
      new MeshBasicMaterial({
        color,
        wireframe: size > 0.065,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: size > 0.065 ? 0.43 : 0.9,
      }),
    )
    m.name = name
    m.renderOrder = 804
    m.scale.setScalar(size)
    group.add(m)
    return m
  }
  const band = mark('Abdomen', 0xf8ce74, 1, new CylinderGeometry(1, 1, 2, 16, 2, true))
  band.scale.set(belt.x, belt.y, belt.z)
  const palms = [mark('VisitorLeft', 0x9ed7ff, 0.022), mark('VisitorRight', 0x9ed7ff, 0.022)]
  const shoulder = [mark('ShoulderTargetL', 0x7af2de, 0.029), mark('ShoulderTargetR', 0x7af2de, 0.029)]
  const torso = mark('VisitorTorso', 0x7af2de, 0.12)
  const aims = [mark('TargetA', 0x82ffd2, 0.021), mark('TargetB', 0x82ffd2, 0.021)]
  const actual = [mark('ActualA', 0xff8090, 0.015), mark('ActualB', 0xff8090, 0.015)]
  const ui = document.createElement('output')
  ui.id = 'contact-reading'
  ui.style.cssText =
    'position:fixed;top:21%;left:50%;transform:translateX(-50%);padding:7px 14px;background:#132935e8;border-radius:12px;color:#fff;pointer-events:none;font:14px system-ui;z-index:6'
  document.body.appendChild(ui)
  const v = new Vector3()
  return {
    group,
    ui,
    draw(body: Body, xr: boolean) {
      const s = body.senses,
        p = s.player,
        f = body.motion.fit
      band.position.copy(s.center)
      band.quaternion.copy(s.rotation)
      const returned = s.wrapped && f.touching && body.motion.mutual
      band.material.color.setHex(
        returned ? 0x76ffce : s.embracing ? 0x86acff : s.atWaist ? 0xff91a8 : 0xf8ce74,
      )
      torso.position.lerpVectors(p.chest, p.hips, 0.5)
      torso.scale.set(p.span * 0.5, 0.235, 0.11)
      torso.rotation.y = Math.atan2(p.forward.x, p.forward.z)
      for (let i = 0; i < 2; i++) {
        const h = i ? s.right : s.left
        palms[i].visible = h.present
        palms[i].position.copy(h.palm)
        shoulder[i].position.copy(p.chest).addScaledVector(p.side, (i ? 1 : -1) * p.span * 0.5)
        aims[i].visible = actual[i].visible = i < f.count
        aims[i].position.copy(f.goal[i])
        actual[i].position.copy(f.actual[i])
        // Never put a marker inside an eye's near clipping plane.
        if (v.subVectors(aims[i].position, p.head).lengthSq() < 0.012) aims[i].visible = false
        if (v.subVectors(actual[i].position, p.head).lengthSq() < 0.012) actual[i].visible = false
      }
      const text = contactLabel(body)
      group.userData.readout = text
      group.userData.ready = body.motion.free && !body.touches?.active && !s.embracing
      if (!xr && ui.textContent !== text) ui.textContent = text
      ui.hidden = xr
    },
  }
}
export function contactView(scene: Scene, body: Body) {
  let view: ReturnType<typeof markers> | undefined
  return (xr: boolean) => {
    if (body.senses.debug) {
      view ??= markers(scene)
      view.group.visible = true
      view.draw(body, xr)
    } else if (view?.group.visible) {
      view.group.visible = false
      view.ui.hidden = true
    }
  }
}
