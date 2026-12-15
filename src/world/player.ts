import { MathUtils, Vector2, Vector3, Raycaster, Quaternion } from 'three'
import { locations, props, type EventName, type Place, type Spot } from '../game/home'
import { attention, type Item } from './attention'
import { reachable } from '../game/landing'
import { Tea, sofa } from '../game/tea'
import { Guitar } from '../game/guitar'
import { departure, Stroll, Trail } from '../game/stroll'
import { facingRoll } from '../game/tilt'
import { locate, walk, shoreHeight, passage } from '../game/walk'
import type { Body } from '../game/body'
import type { Stage } from './stage'

const { clamp } = MathUtils
const cursor = new Vector2(),
  target = new Vector3(),
  temp = new Vector3(),
  axis = new Vector3(0, 1, 0)
const q = new Quaternion()
const vec = (p: Vector3): Spot => [p.x, p.y, p.z]
const editable = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')
export class Player {
  private keys = new Set<string>()
  private pitch = 0
  private yaw = 0
  private pointer?: { id: number; x: number; y: number; total: number; start: number }
  private handPointer?: number
  private stick?: { id: number; x: number; y: number }
  private axis = new Vector2()
  private placeHead = false
  private ray = new Raycaster()
  private interest: ReturnType<typeof attention>
  private place: Place = 'room'
  private station: Place = 'room'
  private zoom = 0
  private beachCall = false
  private skyCall = false
  locked = false
  phone = false
  readonly eyes = new Vector3()
  readonly touch = matchMedia('(pointer:coarse)').matches
  constructor(
    private world: Stage,
    readonly body: Body,
    private fire: (name: EventName) => void,
    private describe: (id: Item) => void,
    private arrived: (place: Place) => void,
  ) {
    this.interest = attention(world, body)
    this.phone =
      matchMedia('(pointer:coarse) and (max-width:960px)').matches && !/Quest/.test(navigator.userAgent)
    const canvas = world.renderer.domElement
    window.addEventListener('keydown', (e) => {
      if (this.locked || editable() || e.metaKey || e.altKey || e.ctrlKey || this.phone || this.xr) return
      if (e.code.startsWith('Arrow') || /^Key[WASDF]$/.test(e.code)) this.takeOver()
      this.keys.add(e.code)
      if (e.code === 'KeyF') this.focus()
      if (e.code === 'KeyC' && !e.repeat) this.fire('come')
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    const disc = document.getElementById('stick')!
    const resetStick = () => {
      this.axis.set(0, 0)
      disc.hidden = true
      this.stick = undefined
    }
    window.addEventListener('blur', () => {
      this.keys.clear()
      resetStick()
      this.pointer = undefined
      this.handPointer = undefined
      body.palm.release()
      body.touches?.release(false)
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.locked || this.xr || this.phone) return
        this.zoom = clamp(this.zoom + e.deltaY * 0.028, -13, 17)
        this.frame()
      },
      { passive: true },
    )
    canvas.addEventListener('pointerdown', (e) => {
      if (this.locked || this.xr) return
      canvas.setPointerCapture(e.pointerId)
      if (body.palm.ready) {
        cursor.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
        this.ray.setFromCamera(cursor, world.camera)
        if (this.pressPalm(this.ray)) {
          this.handPointer = e.pointerId
          return
        }
      }
      if (
        !this.phone &&
        e.pointerType === 'touch' &&
        e.clientX < innerWidth * 0.37 &&
        e.clientY > innerHeight * 0.43
      ) {
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }
        disc.style.left = e.clientX + 'px'
        disc.style.top = e.clientY + 'px'
        disc.firstElementChild!.removeAttribute('style')
        disc.hidden = false
        return
      }
      if (this.pointer) return
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, total: 0, start: performance.now() }
      if (e.button === 0 && body.touches && body.touchable) {
        this.screenRay(e)
        const hit = body.touches.surface.pick(this.ray, this.wall(this.ray))
        if (hit) body.touches.press(hit, this.ray.ray)
      }
    })
    canvas.addEventListener('pointermove', (e) => {
      const s = this.stick
      if (s?.id === e.pointerId) {
        this.axis.set((e.clientX - s.x) / 39, (s.y - e.clientY) / 39).clampLength(0, 1)
        const nub = disc.firstElementChild as HTMLElement
        nub.style.transform = 'translate(' + this.axis.x * 32 + 'px,' + -this.axis.y * 32 + 'px)'
        return
      }
      const p = this.pointer
      if (!p || e.pointerId !== p.id) return
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      p.total += Math.abs(dx) + Math.abs(dy)
      p.x = e.clientX
      p.y = e.clientY
      if (body.touches?.held && !this.locked) {
        this.screenRay(e)
        body.touches.drag(this.ray.ray)
        return
      }
      if (p.total >= 11) body.touches?.release(false)
      if (this.phone || this.locked) return
      if (p.total > 4) this.takeOver()
      this.yaw -= dx * 0.0041
      this.pitch = clamp(this.pitch - dy * 0.0039, -1.38, 1.38)
      this.frame()
    })
    canvas.addEventListener('lostpointercapture', (e) => {
      if (this.handPointer === e.pointerId) {
        this.handPointer = undefined
        body.palm.release()
      }
      if (this.stick?.id === e.pointerId) resetStick()
      if (this.pointer?.id === e.pointerId) {
        body.touches?.release(false)
        this.pointer = undefined
      }
    })
    canvas.addEventListener('pointerup', (e) => {
      if (this.pointer?.id !== e.pointerId) return
      if (body.touches?.release(this.pointer.total < 11 && !this.locked && body.touchable)) {
        this.pointer = undefined
        return
      }
      if (this.pointer.total < 11 && !this.locked) {
        this.screenRay(e)
        if (performance.now() - this.pointer.start > 530 && this.point(this.ray)) {
          this.pointer = undefined
          return
        }
        const name = this.aim(this.ray)
        if (name) this.fire(name)
      }
      this.pointer = undefined
    })
    window.addEventListener('resize', () => this.frame())
    this.travel('room')
  }
  private screenRay(e: PointerEvent) {
    const r = this.world.renderer.domElement.getBoundingClientRect()
    cursor.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
    this.ray.setFromCamera(cursor, this.world.camera)
  }
  private wall(pointer: Raycaster) {
    return pointer.intersectObject(this.world.house, true)[0]?.distance ?? Infinity
  }
  pressPalm(pointer: Raycaster) {
    if (!this.body.palm.ready || !this.body.senses.enabled) return false
    const { ray } = pointer
    const palm = this.body.handCenter(this.body.palm.side, temp)
    const d = ray.origin.distanceTo(palm)
    if (d > 2.2 || ray.distanceSqToPoint(palm) > 0.083 ** 2) return false
    const wall = pointer.intersectObject(this.world.house, true)[0]?.distance ?? Infinity
    return d < wall + 0.076 && this.body.palm.press()
  }
  point(pointer: Raycaster, limit?: number) {
    const id = this.interest.focus(pointer, limit)
    if (id) this.describe(id)
    return !!id
  }
  glance(item: Item) {
    if (!this.body.view && !this.body.sky && !this.body.palm.offered) this.interest.glance(item)
  }
  inspect(item: Item) {
    this.interest.select(item)
  }
  subject(question: boolean) {
    if (!question || this.interest.current) return this.interest.current
    this.ray.ray.origin.copy(this.eyes)
    this.world.camera.getWorldDirection(this.ray.ray.direction)
    return this.interest.focus(this.ray)
  }
  get current() {
    return this.place
  }
  private get section() {
    const p = this.xr ? this.eyes : this.world.rig.position
    return passage(p.x, this.world.rig.position.y, p.z)
  }
  get label() {
    return this.section ?? locations[this.current].label
  }
  get anchor() {
    return this.station
  }
  situation() {
    const { actor } = this.world
    const companion = locate(vec(actor.position))
    const spot = locations[companion]
    const aligned =
      actor.position.distanceTo(temp.fromArray(spot.partner)) < 0.12 &&
      Math.cos(
        actor.rotation.y - Math.atan2(spot.feet[0] - spot.partner[0], spot.feet[2] - spot.partner[2]),
      ) > 0.94
    // No head coordinates, camera views or hand poses leave the browser.
    return {
      companion,
      seated: this.body.seated,
      backdrop: aligned ? companion : undefined,
      section: this.section,
      companionSection: passage(actor.position.x, actor.position.y, actor.position.z),
    }
  }
  get xr() {
    return this.world.renderer.xr.isPresenting
  }
  // A cue below the view, only if she has walked out of sight. A turn
  // during the walk belongs to the wearer, even at a right-angle bend.
  direction(mateName: string) {
    if (!this.body.gait.stroll) return ''
    const dir = this.world.camera.getWorldDirection(temp)
    const to = target.copy(this.world.actor.position).sub(this.eyes)
    const a = Math.atan2(dir.x * to.z - dir.z * to.x, dir.x * to.x + dir.z * to.z)
    if (Math.abs(a) > 2.52) return `${mateName}在身后`
    if (a < -0.75) return `← ${mateName}在左边`
    if (a > 0.75) return `${mateName}在右边 →`
    return ''
  }
  private frame() {
    const { rig, camera } = this.world
    rig.rotation.y = this.yaw
    if (this.xr) return
    camera.rotation.set(this.pitch, 0, 0)
    camera.fov = (this.phone ? (camera.aspect > 1 ? 43 : 55) : camera.aspect < 1 ? 57 : 44) + this.zoom
    if (this.phone && this.body.guitar) {
      // Leave enough horizontal space to see both hands on a long phone.
      camera.fov = Math.max(39, MathUtils.radToDeg(2 * Math.atan(0.256 / camera.aspect))) + this.zoom
    }
    camera.updateProjectionMatrix()
  }
  // Move only the phone's virtual camera. Coming back from a cutaway isn't
  // another arrival and must not restart a story or dismiss a private draft.
  private frameCall(seated: boolean, offset: Vector3) {
    const { rig, camera, actor } = this.world
    offset.y = 0
    rig.position
      .copy(actor.position)
      .addScaledVector(offset.normalize(), this.body.guitar ? 1.705 : seated ? 0.954 : 0.862)
    camera.position.set(0, 1.536 - (seated ? sofa.drop : 0), 0)
  }
  travel(place: Place, seat: boolean | 'guitar' | 'walk' = false) {
    const { rig, camera, actor } = this.world
    this.interest.clear()
    this.body.relocate()
    this.beachCall = false
    this.skyCall = false
    this.world.meteors.stop()
    this.station = place
    this.place = place
    const lead = seat === 'walk'
    if (lead) this.body.gait.stroll = new Stroll()
    const seated = !!seat && !lead && place === 'room' && !this.body.costume
    this.body.tea = seated && seat === true ? new Tea() : undefined
    this.body.guitar = seated && seat === 'guitar' ? new Guitar() : undefined
    const spot = lead ? departure : seated ? sofa : locations[place]
    this.keys.clear()
    rig.position.fromArray(spot.feet)
    actor.position.fromArray(spot.partner)
    target.copy(rig.position).sub(actor.position)
    actor.rotation.y = Math.atan2(target.x, target.z)
    if (seated) actor.rotation.y = sofa.facing
    if (!lead && this.phone && !this.xr) this.frameCall(seated, target)
    else if (!this.xr) camera.position.set(0, 1.532 - (seated ? sofa.drop : 0), 0)
    this.zoom = 0
    this.focus()
    this.placeHead = this.xr
    this.arrived(place)
  }
  // A deliberate cut to a marked point, never an animation of the headset.
  follow(spot: Spot, continuous: boolean) {
    const route = this.body.gait.stroll
    if (spot !== route?.waiting) return
    this.relocate(this.feet(), spot)
    if (!this.xr) {
      this.focus()
      if (continuous) route.trail = new Trail(spot, vec(this.world.actor.position))
    }
  }
  takeOver() {
    if (this.body.gait.stroll) this.body.gait.stroll.trail = undefined
  }
  finishStroll() {
    this.body.gait.stroll = undefined
    this.station = this.current
    if (this.phone && !this.xr) this.beachCall = true
  }
  // Snap the *current* headset location onto the destination, even if the
  // wearer has moved several steps since defining the room-scale origin.
  xrPose(pose: XRRigidTransform) {
    const { position: p, orientation: r } = pose
    const { rig } = this.world
    q.set(r.x, r.y, r.z, r.w)
    if (this.placeHead) {
      temp.set(0, 0, 1).applyQuaternion(q)
      this.yaw -= Math.atan2(temp.x, temp.z)
      this.frame()
      rig.position.sub(temp.set(p.x, 0, p.z).applyAxisAngle(axis, this.yaw))
      this.placeHead = false
    }
    this.eyes.set(p.x, p.y, p.z).applyAxisAngle(axis, this.yaw).add(rig.position)
    target.copy(this.world.actor.position).sub(this.eyes)
    target.y += 1.52 - (this.body.seated ? sofa.drop : 0)
    return facingRoll(q, this.yaw, target)
  }
  focus() {
    const { rig, actor } = this.world
    target.copy(rig.position).sub(actor.position)
    this.yaw = Math.atan2(target.x, target.z) - (this.body.guitar && this.phone ? 0.035 : 0)
    const distance = Math.hypot(target.x, target.z)
    const aim = this.body.guitar
      ? 1.008
      : this.body.tea
        ? (this.phone ? 1.267 : 1.269) - sofa.drop
        : this.phone
          ? 1.394
          : distance < 1.62
            ? 1.348
            : 1.19
    this.pitch = Math.atan2(aim - this.world.camera.position.y - target.y, distance)
    this.frame()
  }
  together(watch = true) {
    this.world.meteors.stop()
    this.body.sky = undefined
    const { actor } = this.world
    if (this.skyCall) {
      this.skyCall = false
      if (this.phone && !this.xr) {
        this.frameCall(false, target.fromArray(locations.coast.feet).sub(actor.position))
        this.zoom = 0
        this.focus()
      }
    }
    const rail =
      this.current === 'deck' && actor.position.distanceTo(temp.fromArray(locations.deck.partner)) < 0.08
    this.body.view = !watch ? undefined : this.phone ? 'glance' : rail ? 'rail' : 'shore'
    // Frame the sunset beside her without rotating a headset.
    if (this.xr || this.phone) return
    this.focus()
    if (watch) {
      this.yaw += rail ? 0.461 : 0.36
      this.pitch = -0.081
      this.zoom = rail ? 12 : 6
    } else this.zoom = 0
    this.frame()
  }
  waitForStars() {
    this.world.meteors.start()
    this.body.sky = this.world.meteors
    this.body.view = 'shore'
    if (this.xr) return
    // A deliberate scene cut lets a caller see both the sky and DeepSeek.
    // The headset keeps its actual pose throughout.
    if (this.phone) {
      this.skyCall = true
      this.world.rig.position.set(2.68, -2.036, 14.977)
    }
    this.yaw = Math.PI - 0.522
    this.pitch = this.phone ? 0.117 : 0.146
    this.zoom = this.phone ? 3 : 14
    this.frame()
  }
  invite() {
    if (this.body.sky) this.together(false)
    this.body.view = undefined
    const here = this.world.rig.position
    return this.body.gait.invite(this.xr ? [this.eyes.x, here.y, this.eyes.z] : vec(here))
  }
  wade() {
    const { actor, rig } = this.world
    const origin = this.xr ? this.eyes : rig.position
    const a = actor.position
    if (this.body.seated || locate(vec(a)) !== 'coast') return false
    const z = 17.43
    const slope = clamp((a.x - origin.x) / Math.max(0.35, a.z - origin.z), -1, 1)
    const x = clamp(a.x + slope * clamp(z - a.z, 0, 1.47), -9.3, 9.3)
    if (!this.body.gait.invite([x, shoreHeight(z)!, z], 0.123)) return false
    this.world.meteors.stop()
    this.skyCall = false
    this.body.sky = this.body.view = undefined
    if (!this.xr) {
      this.beachCall = this.phone
      this.yaw = Math.atan2(origin.x - x, origin.z - z)
      this.pitch = -0.347
      this.zoom = 13
      this.frame()
    }
    return true
  }
  callMode(on: boolean) {
    this.phone = on
    this.travel(this.station, this.body.guitar ? 'guitar' : !!this.body.tea)
  }
  feet(): Spot {
    const { rig } = this.world
    return this.xr ? [this.eyes.x, rig.position.y, this.eyes.z] : vec(rig.position)
  }
  land(end: Spot) {
    const from = this.feet()
    // The partner or the player may have moved during the fade.
    if (this.xr && reachable(from, end, vec(this.world.actor.position))) this.relocate(from, end)
  }
  navigate(strafe: number, forward: number, dt: number) {
    if (!strafe && !forward) return 0
    this.takeOver()
    const { actor, camera } = this.world
    camera.getWorldDirection(temp)
    temp.y = 0
    temp.normalize()
    const speed = (dt * (this.xr ? 1.31 : 1.87)) / Math.max(1, Math.hypot(strafe, forward))
    const dx = (forward * temp.x - strafe * temp.z) * speed,
      dz = (forward * temp.z + strafe * temp.x) * speed
    const start = this.feet()
    const end = walk(start, dx, dz, vec(actor.position))
    this.relocate(start, end)
    return Math.hypot(end[0] - start[0], end[2] - start[2])
  }
  private relocate(start: Spot, end: Spot) {
    this.world.rig.position.add(temp.fromArray(end).sub(target.fromArray(start)))
    if (this.xr) this.eyes.add(temp)
    const place = locate(end)
    if (place !== this.place) {
      this.interest.clear()
      this.place = place
      this.arrived(place)
    }
  }
  snap(dir: number) {
    const rig = this.world.rig
    const angle = (-dir * Math.PI) / 6
    temp.copy(rig.position).sub(this.eyes).applyAxisAngle(axis, angle)
    rig.position.copy(this.eyes).add(temp)
    this.yaw += angle
    this.frame()
  }
  aim(pointer: Raycaster) {
    // Treat hair and hands as volumes. Reject objects behind walls first.
    const ray = pointer.ray
    const nearest = this.wall(pointer)
    let best = Infinity,
      name: EventName | undefined
    const check = (p: Vector3, r: number, n: EventName, max = 3.85) => {
      const d = ray.origin.distanceTo(p)
      if (d < best && d <= max && d < nearest + r + 0.035 && ray.distanceSqToPoint(p) < r * r) {
        name = n
        best = d
      }
    }
    const card = this.world.card.mesh
    if (
      card.visible &&
      ray.origin.distanceTo(card.position) < 3.6 &&
      ray.origin.distanceTo(card.position) < nearest + 0.093 &&
      ray.distanceSqToPoint(card.position) < 0.125 ** 2
    )
      return 'postcard'
    const gem = this.world.glass.gem
    if (this.world.glass.available) {
      check(gem.getWorldPosition(target), 0.252, 'pick', 4.2)
    }
    const precise = this.body.touchable ? this.body.touches : undefined
    if (precise) {
      const hit = precise.surface.pick(pointer, nearest)
      if (hit && hit.point.distanceTo(ray.origin) < best) {
        if (hit.zone === 'crown') return 'pat'
        if (hit.zone === 'hand') return 'hand'
        precise.trigger(hit, 'touch')
        return null
      }
    } else if (this.body.senses.enabled && (!this.body.touches || this.body.costume)) {
      this.body.position('Head', target).y += 0.092
      check(target, 0.189, 'pat', 2.47)
    }
    if (this.body.guitar)
      check(this.world.guitar.localToWorld(target.set(0, 0.21, 0.047)), 0.161, 'music', 2.34)
    else if (this.body.senses.enabled && !precise) {
      for (const side of ['L', 'R'] as const)
        if (this.body.motion.acceptsTap(side)) check(this.body.handCenter(side, target), 0.119, 'hand', 2.34)
    }
    const chest = this.body.position('Chest', target)
    if (this.body.senses.enabled && (!this.body.touches || this.body.costume || ray.origin.distanceTo(chest) > 2.65))
      check(chest, 0.255, 'wave', 3.99)
    for (const p of props)
      if (p.name !== 'music' || !this.body.guitar) check(target.fromArray(p.pos), p.radius, p.name, 4.35)
    if (!name && this.current === 'coast' && this.world.surf.tap(ray, nearest)) return null
    return name
  }
  relativeSound(out: Vector3, source: 'voice' | 'stereo' | 'sea' | 'guitar' | 'ShoeL' | 'ShoeR') {
    if (source === 'stereo') out.set(-2.048, 3.72, -1.623)
    else if (source === 'guitar') this.world.guitar.localToWorld(out.set(0, 0.21, 0.047))
    else if (source === 'sea') out.set(this.eyes.x, -2.28, 20.75)
    else this.body.position(source === 'voice' ? 'Head' : source, out)
    return out.sub(this.eyes).applyQuaternion(this.world.camera.getWorldQuaternion(q).invert())
  }
  update(dt: number) {
    this.interest.update()
    const { camera, actor, rig } = this.world
    const trail = !this.xr && this.body.gait.stroll?.trail
    if (trail) this.relocate(this.feet(), trail.advance(vec(actor.position)))
    // A caller cannot pan. Ease from a full-body shot to eye contact on the
    // return walk. Never apply this camera treatment to tracked views.
    if (trail || ((this.beachCall || this.body.gait.stroll) && this.phone && !this.xr)) {
      const offset = target.copy(rig.position).sub(actor.position)
      const dist = Math.hypot(offset.x, offset.z)
      const wide = MathUtils.smoothstep(dist, 0.97, 2.25)
      const yaw = Math.atan2(offset.x, offset.z) - this.yaw
      this.yaw += Math.atan2(Math.sin(yaw), Math.cos(yaw)) * (1 - Math.exp(-(trail ? 8 : 5) * dt))
      this.pitch = MathUtils.damp(
        this.pitch,
        Math.atan2((trail ? 1.193 : 1.394) - wide * 0.57 - camera.position.y - offset.y, dist),
        5,
        dt,
      )
      this.zoom = MathUtils.damp(this.zoom, trail ? 19 : wide * 13, 5, dt)
      this.frame()
    }
    this.body.compact = !this.xr && camera.aspect < 0.78
    if (!this.xr && !this.locked && !this.phone && !editable()) {
      const key = (s: string) => Number(this.keys.has(s))
      this.navigate(key('KeyD') - key('KeyA') + this.axis.x, key('KeyW') - key('KeyS') + this.axis.y, dt)
      const dx = key('ArrowLeft') - key('ArrowRight'),
        dy = key('ArrowUp') - key('ArrowDown')
      if (dx || dy) {
        this.yaw += dx * dt * 1.62
        this.pitch = clamp(this.pitch + dy * dt * 1.34, -1.28, 1.28)
        this.frame()
      }
    }
    camera.getWorldPosition(this.eyes)
  }
}
