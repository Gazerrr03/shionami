import * as T from 'three'
import { lightAvatar } from './city-avatar.mjs'
import { cityChat } from './city-chat.mjs'
import { Body } from '../../src/game/body.ts'
import { DeepSeek } from '../../src/game/deepseek.ts'
import { meetingSpot, walkingPartner } from './city-trail.mjs'

// Load only on invitation. The town, its routes and the other maps are still
// usable without a published avatar. All character resources belong to the
// viewport and are disposed along with the stage on abort.
export function cityCompanion(st, walk, source, signal, face, uniforms, invalidate, environment) {
  const { scene, camera, canvas } = st
  let chatting, chat, actor, body, toggle, greet, last, loading, enabled = false
  let position, invited = false, retry
  const forward = new T.Vector3()
  function status(message) {
    if (toggle.textContent !== message) toggle.textContent = message
    toggle.setAttribute('aria-pressed', String(enabled))
    greet.hidden = !enabled || !position
  }
  function disconnect() {
    chat?.dispose()
    chat = undefined
  }
  signal.addEventListener('abort', disconnect, { once: true })
  function leave() {
    disconnect()
    position = last = retry = undefined
    if (actor) actor.visible = false
    uniforms.soles.value.forEach(p => p.y = -1000)
    if (body) body.gait.travel = undefined
    delete canvas.dataset.partner
  }
  async function invite() {
    if (loading) return
    enabled = !enabled
    invited = enabled
    if (!enabled) {
      leave()
      status('同行')
    } else if (!actor) {
      loading = toggle.disabled = true
      status('等她来…')
      let gltf
      try {
        gltf = await source.load()
        signal.throwIfAborted()
        const model = new DeepSeek(gltf, { value: 0 })
        lightAvatar(model, uniforms)
        if (st.vista) await st.vista.avatar(model)
        signal.throwIfAborted()
        body = new Body(model)
        actor = model
        actor.visible = false
        scene.add(actor)
        canvas.dataset.avatar = source.revision
        status('找落脚点')
      } catch (error) {
        if (gltf) source.release(gltf.scene)
        if (signal.aborted) return
        console.warn('同行角色加载失败', error)
        enabled = false
        status('重试同行')
      } finally {
        loading = toggle.disabled = false
      }
    }
    invalidate()
    canvas.focus()
  }
  function wave() {
    if (!enabled || !position) return
    face(actor.position)
    if (chat) chat.wave()
    else body.react('wave')
    invalidate()
    canvas.focus()
  }
  function mount(button, tools, options) {
    chatting = st.player ? options.get('chat') !== '0' : options.get('chat') === '1'
    toggle = button(tools, '同行', '邀请当前住户同行，再点一次独自散步', invite, 'townPartner')
    greet = button(tools, '招手 Q', '转向她，和她打招呼', wave, 'townWave')
    status('同行')
    if (st.player ? options.get('companion') !== '0' : options.get('companion') === '1') invite()
  }
  function update(dt, feet, active) {
    if (!enabled || !actor) return
    if (!active) {
      if (position) leave()
      if (!greet.hidden || toggle.textContent !== '暂停同行') status('暂停同行')
      return
    }
    // A jump between named views starts a new meeting. Ordinary movement
    // (including sprinting) never resets the actor or bypasses an obstacle.
    if (last && Math.hypot(feet[0]-last[0], feet[1]-last[1], feet[2]-last[2]) > 2) leave()
    if (!position) {
      if (retry && Math.hypot(feet[0]-retry[0], feet[2]-retry[2]) < .25) return
      position = meetingSpot(walk, feet, camera.getWorldDirection(forward))
      if (!position) { retry = feet.slice(); status('到空处见'); return }
      actor.position.fromArray(position)
      body.relocate()
      body.gait.travel = walkingPartner(walk, actor, position, feet)
      body.react('wave')
      if (invited) face(actor.position, .14)
      invited = false
      if (chatting) chat = cityChat(st, body, source.revision, environment)
      status('同行中')
    }
    chat?.frame(feet)
    last = feet.slice()
    body.update(dt, camera.position, false, undefined, feet[1])
    actor.position.toArray(position)
    const d = Math.hypot(feet[0]-position[0], feet[2]-position[2])
    actor.visible = d > .46
    const soles = uniforms.soles.value
    body.position('ShoeL', soles[0])
    body.position('ShoeR', soles[1])
    if (!actor.visible) soles[0].y = soles[1].y = -1000
    const label = d > 4 ? '等她一下' : '同行中'
    if (toggle.textContent !== label) status(label)
    if (body.gait.moving || !canvas.dataset.partner) canvas.dataset.partner = position.map(v => v.toFixed(3)).join(',')
    return position
  }
  return { mount, wave, update, invite, get chat() { return chat }, get enabled() { return enabled }, get walking() { return enabled && !!position } }
}
