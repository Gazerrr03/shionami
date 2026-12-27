import { contactView } from './world/contact-view'
import { MathUtils, Vector3 } from 'three'
import { stage } from './world/stage'
import { Player } from './world/player'
import { headset } from './world/headset'
import { insert } from './world/insert'
import { locations, type EventName, type Place } from './game/home'
import type { Trip } from './game/intent'
import { identify, pointingQuestion } from './game/curios.mjs'
import { defaultMateName } from './game/mate.mjs'
import { Director } from './game/director'
import { Body } from './game/body'
import { Conversation, request } from './app/conversation'
import { connect, el, Hud, loadIcons } from './app/interface'

async function boot() {
  loadIcons()
  const ui = new Hud()
  const info = await connect()
  void request('health').then(response => {
    if (response.headers.get('X-Shionami-Map') !== 'kazemachi') return
    const town = el('town')
    town.hidden = false
    town.onclick = () => location.assign('/?town=1')
  }).catch(() => {})
  const world = await stage(el<HTMLCanvasElement>('view'), info.selection, info.avatarRevision)
  const { actor, camera, renderer, scene, chime } = world
  const body = new Body(actor)
  const showContacts = contactView(scene, body, (text) => ui.debugContact(text))
  let night = false,
    active = true,
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let chimeAt = -6,
    last = 0,
    transition = 0
  let director: Director
  const ring = () => (chimeAt = world.time.value)
  const where = el('place')
  const player = new Player(
    world,
    body,
    fire,
    (id) => {
      if (chat.busy || body.holding || body.listening) return
      const item = identify(id, info.story)
      if (!item) return
      if (chat.live) ui.caption('mate', item.name + '？', 3400)
      else void chat.script({ text: item.text, mood: 'smile' })
    },
    (p) => {
      director?.here()
      if (director && p !== 'room') chat.audio.stopMusic()
      if (director && !body.guitar) chat.audio.guitar.stop()
    },
  )
  const detail = insert(
    el('peek'),
    renderer.domElement,
    (item) => player.inspect(item),
    () => info.mate.name,
  )
  const chat = new Conversation(info, body, {
    context: (text, voice) => {
      const reference = director.consumeReference()
      const subject =
        reference || !text ? undefined : player.subject(pointingQuestion(text, info.mate.name, voice))
      return {
        reference,
        subject,
        place: player.current,
        night,
        invite: director.inviting,
        body: body.motion.snapshot(player.eyes),
        ...player.situation(),
      }
    },
    action: (text, voice) => director.action(text, voice),
    idle: () => ({
      night,
      visible: !document.hidden && (!player.xr || renderer.xr.getSession()?.visibilityState === 'visible'),
      ready: active && !player.locked && !director.label && !director.inviting &&
        !el<HTMLInputElement>('message').value.trim() && player.situation().companion === player.current,
      place: player.current,
      body: body.motion.snapshot(player.eyes),
      reduced,
    }),
    motion: (text) => {
      const here = player.current
      const eyes = player.eyes.clone()
      const facing = camera.getWorldDirection(new Vector3())
      return (steps, invitation) => {
        if (here !== player.current || eyes.distanceTo(player.eyes) > 0.28) return false
        return body.motion.start(steps, text, player.eyes, world.rig.position.y, facing, invitation)
      }
    },
    nearChime: () => player.current === 'deck' || player.current === 'room',
    glance: (item) => {
      if (item) player.glance(item)
      detail.show(player.phone && !player.xr && !(body.guitar && item === 'music') ? item : undefined)
    },
    ring,
    suggestSave: (id) => director.suggestSave(id),
    replyFinished: () => director.replyFinished(),
    collect: (pcm) => director.collect(pcm),
    caption: (...args) => ui.caption(...args),
    toast: (t) => ui.toast(t),
    cleared: () => {
      director.dismiss()
      ui.caption('', '')
    },
    change: () => {
      director.changed()
      ui.changed(director.label)
      detail.renamed()
    },
    status: (...args) => ui.status(...args),
  })
  director = new Director(
    ui,
    player,
    chat,
    go,
    () => {
      if (!night) day()
    },
    ring,
    cut,
  )
  function fire(event: EventName) {
    director.fire(event)
  }
  function day() {
    night = !night
    if (!night && body.sky) player.together(false)
    ui.light(night)
  }
  function cut(move: () => void) {
    const smooth = !reduced && !player.xr
    clearTimeout(transition)
    if (player.xr) return vr.blink(move)
    if (smooth) el('fade').classList.add('on')
    transition = window.setTimeout(
      () => {
        move()
        el('fade').classList.remove('on')
      },
      smooth ? 190 : 0,
    )
  }
  function go(p: Place, options?: Trip) {
    director.dismiss()
    chat.audio.enable()
    chat.cancel()
    ui.caption('', '')
    if (options?.stars) {
      chat.closeMic()
      if (!night) day()
    }
    cut(() => {
      player.travel(p, options?.stroll ? 'walk' : options?.recital ? 'guitar' : options?.tea)
      if (p === 'deck') chimeAt = world.time.value
      if (options?.stroll) {
        chat.audio.stopMusic()
        fire('depart')
      } else if (options?.stars) {
        director.dismiss()
        player.waitForStars()
        fire('stargaze')
      } else if (options?.recital) void chat.recital()
      else if (options?.record) void chat.record(true)
      else if (options?.tea) fire('tea')
      else if (options?.tide) fire('tide')
      else if (options?.watch) director.watch()
      else chat.arrive(p)
    })
  }
  const vr = headset(world, player, chat, {
    fire,
    day,
    go,
    read: () => ({
      ...ui.inWorldCaption,
      status: ui.state,
      offer: director.label,
    }),
    accept: director.accept,
    decline: director.decline,
    listen: director.listen,
    tell: director.tell,
    stroll: director.stroll,
    recital: director.recital,
    watch: director.watch,
    toast: (t) => ui.toast(t),
  })
  if (await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)) el('vr').hidden = false
  const end = () => {
    chat.setAdult(false)
    clearTimeout(transition)
    director.dismiss()
    el('toast').hidden = true
    el('fade').classList.remove('on')
    body.palm.stop()
    chat.audio.stopMusic()
    chat.endSession()
    active = false
    renderer.setAnimationLoop(null)
    chat.audio.suspend(true)
    player.locked = true
    el('hud').hidden = true
    el('lobby').hidden = false
    el('loading').textContent = '通话已结束'
    el('again').hidden = false
    el('again').onclick = () => {
      el('again').hidden = el('lobby').hidden = true
      el('hud').hidden = false
      player.locked = false
      chat.startSession()
      active = true
      last = performance.now()
      renderer.setAnimationLoop(draw)
      chat.audio.suspend(false)
      ui.mode()
      go(player.anchor)
    }
  }
  ui.bind(player, chat, {
    screen: world.screen,
    resume: director.resume,
    listen: director.listen,
    tell: director.tell,
    stroll: director.stroll,
    recital: director.recital,
    discard: director.decline,
    go,
    day,
    night: () => night,
    watch: director.watch,
    mode: () => {
      detail.show()
      player.callMode(!player.phone)
      ui.mode()
    },
    wear: async (file) => {
      chat.setAdult(false)
      body.motion.stop(true)
      body.touches?.reset()
      body.senses.reset()
      if (player.body.seated) player.travel('room')
      try {
        body.costume?.remove()
        body.costume = undefined
        if (file) {
          ui.toast('正在本机读取模型…')
          body.palm.stop()
          body.costume = await (await import('./world/wardrobe')).fit(world, file)
        }
        ui.toast(file ? '已换上本机模型' : `已恢复${info.mate.name}的形象`)
      } catch (e) {
        console.warn('VRM load failed', e)
        ui.toast('模型没有载入。请选用带贴图、48 MB 以内的 VRM 1.0 模型。')
      }
    },
    startXR: () => {
      detail.show()
      void vr.enter()
    },
    fire,
    end,
    quiet: () => reduced,
    toggleQuiet: () => (reduced = !reduced),
  })
  const greet = info.recent.at(-1)
  const welcome = info.greetingName
    ? info.greetingName + '，回来啦。'
    : greet
      ? '嗯，我还在。我们接着聊？'
      : locations.room.line
  ui.caption('mate', welcome, 11200)
  body.react('wave')
  let revoked = false
  void chat.sync(() => {
    revoked = true
    if (player.xr) void renderer.xr.getSession()?.end()
    if (el<HTMLDialogElement>('sheet').open) ui.close()
    end()
    ui.caption('', '')
    info.recent = []
    info.saved = []
    info.story = 'beach'
    delete info.greetingName
    info.mate = { name: defaultMateName }
    ui.changed('')
    document.title = '潮间 · 海边小屋'
    el('content').replaceChildren()
    el<HTMLInputElement>('message').value = ''
    el('loading').textContent = '与家里的电脑断开了，麦克风已关闭。'
    el('again').onclick = () => location.reload()
  }, revision => {
    void world.syncAvatar(revision, () => body.bindAvatar()).catch(() => {
      ui.caption('', '新模型加载失败，暂时保留当前外观。', 3600)
    })
  })
  document.addEventListener('visibilitychange', () => {
    if (!player.xr && active) chat.audio.suspend(document.hidden)
    if (document.hidden && !player.xr) {
      player.takeOver()
      body.palm.stop()
      chat.audio.stopMusic()
      chat.closeMic()
      chat.cancel()
    } else if (!document.hidden && !revoked && !chat.busy)
      void chat.refresh().catch(() => chat.closeMic())
  })
  window.addEventListener('pagehide', () => {
    chat.setAdult(false)
    chat.audio.stopMusic()
    chat.endSession()
    chat.audio.suspend(true)
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && active && !revoked) chat.startSession()
  })
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    chat.closeMic()
    ui.toast('图形暂停，恢复后将自动重载')
  })
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())
  const voice = new Vector3()
  const waves = new Vector3()
  const foot = new Vector3()
  const lightHouse = new Vector3(-0.47, 0.31, 0.835).normalize()
  const looking = new Vector3()
  let moving = false
  const draw: XRFrameRequestCallback = (ms, frame) => {
    const dt = Math.min(0.05, Math.max(0, (ms - last) * 0.001))
    last = ms
    const t = (world.time.value += dt)
    const current = player.current
    world.night.value = reduced
      ? Number(night)
      : MathUtils.damp(world.night.value, Number(night), 3.6, dt)
    chime.rotation.z =
      (reduced ? 0 : 0.052 * Math.sin(2 * t)) +
      0.377 * Math.sin((t - chimeAt) * 8.5) * Math.exp(-(t - chimeAt) * 1.24)
    player.update(dt)
    // The headset draws its subtitle inside vr.frame. Advance the voice
    // first, then position the audio using this frame's tracked head pose.
    body.amplitude = chat.audio.speechFrame()
    const headRoll = frame && player.xr ? vr.frame(dt, frame, reduced) : undefined
    if (where.textContent !== player.label) where.textContent = player.label
    if (world.meteors.active && !document.hidden) {
      const facing = camera.getWorldDirection(looking).dot(lightHouse) > 0.811
      if (world.meteors.tick(dt, facing, reduced)) {
        void request('event', { name: 'stars' }).catch(() => {})
      }
    }
    chat.audio.update(
      player.relativeSound(voice, 'voice'),
      player.relativeSound(waves, 'sea'),
      current,
      !document.hidden,
    )
    const record = chat.audio.record
    if (record.playing)
      record.update(player.relativeSound(voice, 'stereo'), body.speaking || body.listening, chat.live)
    body.songTime = world.recordTime.value = reduced ? 0 : record.seconds
    const { guitar } = chat.audio
    if (body.guitar?.follow(guitar.playing, guitar.seconds) && !chat.muted)
      void request('event', { name: 'recital' }).catch(() => {})
    body.rounding = chat.audio.rounding
    body.update(dt, player.eyes, reduced, headRoll, world.rig.position.y)
    const aside = body.touches?.takeLine()
    if (aside && !document.hidden && !player.locked && !chat.busy && !body.listening && !body.speaking) {
      if (chat.live) ui.caption('mate', aside, 3100)
      else void chat.script({ text: aside, mood: 'think' })
    }
    showContacts(player.xr)
    if (moving !== body.motion.active) {
      moving = body.motion.active
      el('stop').hidden = !moving && !chat.busy
      if (!moving && body.motion.status === 'blocked') ui.toast('这里走不过去，换个空一点的位置吧。')
      if (!moving && body.motion.status === 'expired' && Number.isFinite(body.motion.fit.smallest))
        ui.toast('没能贴合，换个高度或朝向再试。')
    }
    if (body.gait.landed && !document.hidden)
      chat.audio.step(
        player.relativeSound(foot, body.gait.landed),
        actor.position.z,
        body.gait.landed === 'ShoeR',
      )
    director.updateWalk(reduced)
    if (body.palm.met) {
      ui.handHint(false)
      void request('event', { name: 'hold' }).catch(() => {})
    }
    if (!reduced) world.surf.update(player.eyes, actor.position)
    if (body.footfall) {
      body.position('ShoeR', foot)
      world.surf.touch(foot.x, foot.z)
    }
    world.card.update(info.saved.at(-1))
    world.mug(body)
    world.carry(body.guitar)
    if (guitar.playing)
      guitar.update(player.relativeSound(voice, 'guitar'), body.speaking || body.listening, chat.live)
    world.warmth.update(
      world.cup,
      t,
      body.tea?.sip ?? 0,
      !!body.tea && !reduced && !world.screen.light && !body.costume,
    )
    world.glass.update(info.story, reduced ? 0 : t, body)
    world.sunlight.update(t, world.screen.light ? 1 : world.night.value)
    const lens = player.phone && !player.xr ? detail.lens(camera) : camera
    world.draw?.view(lens === camera ? player.eyes : lens.position)
    renderer.render(scene, lens)
    world.screen.frame(ms)
  }
  renderer.setAnimationLoop(draw)
}
boot().catch((err) => {
  console.error(err)
  el('loading').textContent = '小屋暂时无法打开。请检查 Mac 服务和浏览器的 WebGL 2 支持。'
  el('again').hidden = false
  el('again').onclick = () => location.reload()
})
