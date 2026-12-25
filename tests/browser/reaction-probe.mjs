// Browser-only bench. Bundle separately, never import this file in the app.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { AmbientLight, Group, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Conversation } from '../../src/app/conversation.ts'
import { Body } from '../../src/game/body.ts'
import { DeepSeek } from '../../src/game/deepseek.ts'
import { locations } from '../../src/game/home.ts'
import { checkLibrary } from '../../src/game/expression-library.mjs'

const send = window.fetch.bind(window)
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const now = () => performance.now()
const ms = n => Math.round(n * 10) / 10
const text = document.querySelector('p')
const button = document.querySelector('button')

// A generated, non-voice 320 Hz PCM probe. Detect its first Web Audio block
// before a zero-gain sink. Nothing is recorded and no sound reaches the room.
function tone() {
  const samples = 9600
  const data = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(data)
  for (const [offset, tag] of [[0,'RIFF'], [8,'WAVEfmt '], [36,'data']])
    for (const [i, c] of [...tag].entries()) view.setUint8(offset + i, c.charCodeAt(0))
  for (const [i,v] of [[4, samples*2+36],[16,16],[24,16000],[28,32000],[40,samples*2]])
    view.setUint32(i,v,true)
  for (const [i,v] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(i,v,true)
  for (let i=0; i<samples; i++) view.setInt16(44+i*2, 4000*Math.sin(i*Math.PI/25), true)
  return data
}

async function replay(enabled, renderer, scene, camera, rig) {
  history.replaceState(null, '', enabled ? '/?acting=on' : '/?acting=off')
  const { feet, partner } = locations.room
  const eyes = new Vector3(...feet)
  eyes.y += 1.54
  const root = new DeepSeek(rig, { value: 0 })
  root.position.set(...partner)
  root.rotation.y = Math.atan2(eyes.x-root.position.x, eyes.z-root.position.z)
  scene.add(root)
  const body = new Body(root)
  const approvals = checkLibrary().filter(s => s.version === 1).map(s => ({...s, status: 'live'}))
  let finished = 0, chunks = 0, packets, answer = '', probe = ''
  // In-memory rehearsal editions only. Do not write an approval event.
  const chat = new Conversation({ recent:[], speech:true, mate:{name:'mate'} }, body, {
    glance(){}, action(){}, collect:() => false, caption(){}, status(){}, toast(){},
    context:() => ({ place:'room' }), replyFinished(){ finished++ },
  }, () => approvals)
  const audio = chat.audio
  audio.open = async (_, deliver) => { packets = deliver }
  const ctx = audio.enable()
  const silence = ctx.createGain()
  silence.gain.value = 0
  audio.master.disconnect()
  audio.master.connect(silence).connect(ctx.destination)
  const meter = ctx.createAnalyser()
  meter.fftSize = 512
  audio.panner.connect(meter)
  const samples = new Float32Array(meter.fftSize)
  window.fetch = async path => {
    if (path === '/api/talk') {
      chunks++
      return new Response(JSON.stringify({ line: { text:answer, mood:'soft' } })+'\n')
    }
    if (path === '/api/say') return new Response(tone())
    if (path === '/api/hear') return Response.json({text:probe})
    throw Error('Unexpected request on isolated route')
  }
  const frames = [], cases = []
  let current, lastActive, last = now(), views = 0
  const face = rig.scene.getObjectByName('Face')
  const relative = new Vector3(0,0,-1)
  const ready = Promise.withResolvers()
  let submitted, warmFrames = 0
  face.onAfterRender = () => { submitted = true }
  // The XR session already owns its frame loop. Registering another
  // window loop after XR startup can submit and count the same frame twice.
  const loop = STEREO ? renderer.xr : renderer
  function draw(_, xrFrame) {
    if (STEREO && !xrFrame) return
    const t = now(), dt = (t - last) / 1000
    last = t
    body.amplitude = audio.speechFrame()
    audio.update(relative, relative, 'room', false)
    body.rounding = audio.rounding
    body.update(Math.min(.1, dt), eyes)
    submitted = false
    renderer.render(scene, camera)
    views = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras.length : 1
    if (submitted && ++warmFrames === 36) ready.resolve()
    if (current) {
      frames.push(ms(dt*1000))
      const elapsed = ms(now()-current.start)
      if (body.performance.active) {
        const id = body.performance.active
        if (lastActive !== id) current.started.push(id)
        // The target scores lift the left brow. Exclude its ambient lift and
        // require the actual mesh to be submitted, even in stereo.
        const base = body.delight * .47 + body.question * .5 + body.happy * .12
        const lift = face.morphTargetInfluences[face.morphTargetDictionary['Brow.Lift.L']]
        if (submitted && lift - base >= .025) current.firstVisibleMs ??= elapsed
      }
      lastActive = body.performance.active
      if (current.firstAudioMs === null && ctx.state === 'running') {
        meter.getFloatTimeDomainData(samples)
        if (samples.some(v => Math.abs(v) > .0001)) current.firstAudioMs = elapsed
      }
    }
  }
  function begin(id, expected) {
    lastActive = undefined
    current = { id, expected, start:now(), started:[], firstVisibleMs:null, firstAudioMs:null }
  }
  function end() {
    current.durationMs = ms(now()-current.start)
    delete current.start
    cases.push(current)
    current = undefined
  }
  try {
    loop.setAnimationLoop(draw)
    // Shader compilation can take longer than a short line on a cold device.
    const warmup = setTimeout(() => ready.reject(Error('No submitted brow geometry')), 20000)
    try { await ready.promise } finally { clearTimeout(warmup) }
    const audioEnabled = ctx.state === 'running'
    if (!audioEnabled) throw Error('Audio suspended. No valid audio comparison.')
    const line = '我还记得你喜欢蓝色。'
    answer = '你居然还记得呀。'
    begin('reply', true)
    const voice = chat.say(line)
    await wait(440)
    chat.cancel()
    const cancelled = now()
    await wait(410)
    current.checkedAfterMs = ms(now()-cancelled)
    current.residual = body.performance.busy
    await voice
    end()
    begin('correction', false)
    await chat.say('我不记得你喜欢蓝色，我记错了。')
    end()
    await wait(150)
    begin('relocation', true)
    answer = '你是指蓝色那张吗？'
    const cut = chat.say('你说的到底是蓝票还是白票？')
    await wait(310)
    current.playingBeforeMove = body.performance.active === 'confusion'
    const oldToken = body.performance.token
    body.relocate()
    // Inspect this cut without chat.cancel(), which would mask a broken
    // relocate(). A request from the old room must also expire.
    current.clearedOnMove = !body.performance.busy && body.performance.token !== oldToken
    chat.acting.present({ speaker:'mate', text:'你居然还记得呀。',
      history:[{ speaker:'user', text:line }] },'audio',oldToken)
    await wait(400)
    current.residual = body.performance.busy
    await cut
    end()
    chat.soundOff(true)
    begin('muted', false)
    answer = '我记得，那时候下着小雨。'
    await chat.say('还记得第一次去看船吗？')
    end()
    chat.soundOff(false)
    // Deliver gate packets, never request microphone permission.
    await chat.mic()
    await wait(250)
    begin('listen', true)
    const before = chunks, beforeReplies = finished
    answer = '太好了，真替你开心。'
    probe = '今天去面试了，原来以为没戏，结果我被录取了。'
    for (let i=0; i<PACKETS; i++) {
      packets(new Int16Array(320).fill(4200))
      await wait(20)
    }
    current.earlySubmissions = chunks - before
    // A gate dropping every utterance would also have no early submits.
    // Let this turn finish through normal silence and require one answer.
    for (let i=0; i<40; i++) {
      packets(new Int16Array(320))
      await wait(20)
    }
    const limit = now() + 4000
    while (finished === beforeReplies && now() < limit) await wait(20)
    current.finalSubmissions = chunks - before
    current.answers = finished - beforeReplies
    current.residual = body.performance.busy
    chat.closeMic()
    end()
    frames.sort((a,b) => a-b)
    const rank = p => frames[Math.ceil(p*frames.length)-1]
    return { enabled, views, audioEnabled, cases, finished, frames:frames.length, frameMs:{ p50:rank(.5), p95:rank(.95) },
      unexpected:cases.filter(c => (!enabled || !c.expected) && c.started.length).length,
      residual:cases.filter(c => c.residual).length, trace:chat.acting.trace }
  } finally {
    loop.setAnimationLoop(null)
    window.fetch = send
    chat.cancel()
    scene.remove(root)
    await ctx.close()
  }
}

async function run() {
  button.disabled = true
  // WebXR requires a user gesture on the device. Never auto-enter VR.
  const session = STEREO ? await navigator.xr.requestSession('immersive-vr') : undefined
  const renderer = new WebGLRenderer({ canvas:document.querySelector('canvas'), antialias:true })
  renderer.setSize(480,480)
  const scene = new Scene()
  scene.add(new AmbientLight(0xffffff,2))
  const camera = new PerspectiveCamera(31,1,.02,12)
  const { feet, partner } = locations.room
  const focus = new Vector3(...partner)
  focus.y += 1.41
  camera.position.set(...feet)
  camera.position.y += 1.49
  camera.position.sub(focus).setLength(1.3).add(focus)
  camera.lookAt(focus)
  const results = []
  try {
    if (session) {
      const anchor = new Group()
      anchor.position.copy(camera.position).sub(focus).setLength(.85).add(focus)
      anchor.quaternion.copy(camera.quaternion)
      camera.position.set(0,0,0)
      camera.quaternion.identity()
      anchor.add(camera)
      scene.add(anchor)
      renderer.xr.enabled = true
      renderer.xr.setReferenceSpaceType('local')
      renderer.xr.setFramebufferScaleFactor(.6)
      await renderer.xr.setSession(session)
    }
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const bytes = await (await send('/deepseek.glb')).arrayBuffer()
    for (const enabled of [false,true]) {
      text.textContent = enabled ? '开启候选表演，回放合成对话' : '关闭候选表演，回放合成对话'
      const rig = await loader.parseAsync(bytes.slice(0), '')
      results.push(await replay(enabled,renderer,scene,camera,rig))
    }
  } finally {
    if (renderer.xr.isPresenting) await session.end()
    renderer.dispose()
  }
  const headset = /Quest/i.test(navigator.userAgent)
  await send('/report', { method:'POST', body:JSON.stringify({results, headset}) })
  text.textContent = '回放完成，可以关闭此页。'
}
let started = false
button.onclick = () => {
  if (started) return
  started = true
  run().catch(error => {
    text.textContent = '回放中断'
    void send('/report',{ method:'POST',body:JSON.stringify({error:String(error).slice(0,200)}) })
  })
}
