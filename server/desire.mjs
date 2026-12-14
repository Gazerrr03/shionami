import { randomUUID } from 'node:crypto'
import { initialDesire, expressionFor, acceptedOffer, offerNames, eyeNames, withdrawn, replyWindow } from '../src/game/desire.mjs'
import { motionStates, stopMotion, motionAccess } from '../src/game/motion.mjs'
import { withoutAddress } from '../src/game/mate.mjs'
import { presence } from './presence.mjs'
import { adultProfile, defaultMateConfig } from './mate-config.mjs'

// An adult creator preset must not leak into an ordinary game or model warmup.
export function ordinaryConfig(config) {
  if (config.profile !== 'adult-romance') return config
  return { ...config, profile: 'companion',
    systemPrompt: defaultMateConfig.systemPrompt }
}

export function canStart(config) {
  return adultProfile(config) && config.skills.compose_motion.enabled
}

const lease = 60_000
const gap = 90_000
const idle = 12_000
const values = Object.keys(initialDesire)
const affectionate = /心动|想你|喜欢你|好想见你|我爱你|好可爱|你真漂亮|大好き|会いたかった/
const noAdvance = /加班|压力|安慰|累|心烦|受伤|疼|失眠|害怕|苦しい|つらい|疲れ/
const allowedBody = new Set(motionStates)
const personal = /性欲|性冲动|性需求|性生活|性方面|性爱|做爱|性关系|性渴望|想要我|想跟我亲密|想不想和我亲密|セックス|性欲|性的/
const reactions = { mutual:'彼此有意愿', curious:'想多了解', change:'换话题', decline:'不想继续' }

function cancelPlan(s) {
  s.plan?.controller.abort()
  s.plan = undefined
}

function planTurn(s, phase, input, prior, step) {
  cancelPlan(s)
  s.plan = {
    controller: new AbortController(), phase, input, prior, step, event:s.eventUntil > s.seen ? s.event : undefined,
    values:{ ...s.values, arousal:Math.round(s.values.arousal) }, recent:s.recent.slice(),
    effect:expressionFor(s.values),
    canAsk:input.touchEnabled !== false && input.body?.touchEnabled !== false && input.body?.free === true && input.body.adult === true && !input.seated &&
      !input.recital && !input.stroll && input.body.distance >= .4 && input.body.distance <= 4,
  }
  return { plan:s.plan }
}

function log(s, at, text) {
  s.log = [{ at, text }, ...s.log.slice(0, 5)]
}
function shift(s, at, delta, reason) {
  s.values.arousal = Math.max(0, Math.min(100, s.values.arousal + delta))
  s.event = reason
  s.eventUntil = at + gap
  log(s, at, reason + ' · 兴奋 ' + Math.round(s.values.arousal))
  s.opportunity = true
}
function rest(s, now, reason) {
  cancelPlan(s)
  s.preview = undefined
  s.event = undefined
  s.offer = null
  s.paused = true
  s.opportunity = false
  s.recent = []
  log(s, now, reason)
}
function reason(s, now, effect) {
  if (s.paused) return '本次已停止主动邀请'
  if (s.plan) return '模型正在考虑如何回应'
  if (s.offer) return s.offer.spoken
    ? '等待回应 · ' + offerNames[s.offer.kind] + ' · ' + Math.ceil((s.offer.until - now) / 1000) + ' 秒'
    : '准备说话 · ' + offerNames[s.offer.kind]
  if (s.comfort > now) return '先听对方说，暂不邀请'
  if (!s.visible) return '游戏不在前台，暂停主动邀请'
  if (!s.ready) return s.wait
  if (s.values.initiative === 0) return '主动倾向为 0，暂不邀请'
  if (!effect.eligible) return effect.tone === '平静' ? '更想保持日常距离' : '有些心动，还没到主动邀请的程度'
  if (s.next > now) return '下次可主动表达还需 · ' + Math.ceil((s.next - now) / 1000) + ' 秒'
  if (!s.opportunity) return '等下一次交流或共同活动'
  const remain = Math.ceil((s.quiet + idle - now) / 1000)
  return remain > 0 ? '等待自然停顿 · ' + remain + ' 秒' : ''
}

// Only the game can open a session. The unguessable player token never
// appears in the loopback editor. No session data or text is written to disk.
export function createDesire(now = Date.now) {
  const sessions = new Map()
  function close(token) {
    const s = sessions.get(token)
    if (s) cancelPlan(s)
    sessions.delete(token)
  }
  function prune() {
    for (const [token, s] of sessions)
      if (now() - s.seen >= lease) close(token)
  }
  const sweep = setInterval(prune, lease)
  sweep.unref()
  function get(token) {
    prune()
    const s = sessions.get(token)
    if (!s) return
    const time = now()
    const v = s.values
    // Half the gap to her own baseline closes every 90 seconds of active time.
    if (s.visible) v.arousal = v.libido + (v.arousal - v.libido) * 2 ** (-Math.min(time - s.at, 5000) / 90000)
    s.at = time
    if (s.offer && time >= s.offer.until) {
      log(s, time, '邀请到期，未执行动作')
      s.offer = null
    }
    return s
  }
  function open(paired) {
    prune()
    if (sessions.size >= 16) return
    const token = randomUUID(), time = now()
    const s = {
      id: randomUUID(), paired, at: time, seen: time, quiet: time, next: 0, comfort: 0,
      ready: false, visible: false, paused: false, opportunity: true, revision: 0,
      values: { ...initialDesire }, offer: null, recent: [], log: [], motion: 'idle',
    }
    log(s, time, '玩家已开启 · 本次会话')
    sessions.set(token, s)
    return token
  }
  function tick(s, data) {
    const time = s.seen = now()
    const b = data.body
    s.visible = data.visible === true
    const nearby = Number.isFinite(b?.distance) && b.distance >= .4 && b.distance <= 4
    const ready = s.visible && data.ready === true && b?.version === 1 && b.free === true &&
      b.adult === true && nearby && data.touchEnabled !== false
    if (!ready || !s.ready) s.quiet = time
    s.ready = ready
    s.wait = data.touchEnabled === false ? '触碰互动已关闭，暂不邀请'
      : !nearby ? '等待双方回到合适的距离' : !b?.free ? '等当前身体动作结束' : '等游戏空闲，留出说话的时间'
    if (s.offer && (!s.visible || data.place !== s.offer.place || data.touchEnabled === false || !nearby))
      s.offer = null
    if (allowedBody.has(b?.status) && s.motion !== b.status) {
      s.motion = b.status
      if (s.motion !== 'idle') log(s, time, '动作反馈 · ' + motionLabel[s.motion])
    }
    if (!s.paused && s.visible) {
      if (b?.mutual === true && !s.mutual) shift(s, time, 16, '彼此回抱')
      if (data.songEnded === true) shift(s, time, 9, '一起听完唱片')
      if (data.hand === true && !s.hand) shift(s, time, 6, '牵手')
    }
    s.mutual = b?.mutual === true
    s.hand = data.hand === true
    if (s.preview && time >= s.preview.until) s.preview = undefined
    if (s.preview && s.ready && !s.paused) {
      const { eyes } = s.preview
      s.preview = undefined
      return { preview: { eyes, blush: .92 } }
    }
    const effect = expressionFor(s.values)
    if (reason(s, time, effect)) return {}
    // This is a chance to decide, never an instruction to speak.
    s.opportunity = false
    s.next = time + gap
    return planTurn(s, 'idle', data)
  }

  function turn(s, input, name) {
    const time = now()
    cancelPlan(s)
    s.quiet = s.seen = time
    const text = withoutAddress(input.text, name, input.voice)
    const offer = s.offer
    const prior = offer?.spoken && offer.until > time && input.replyTo === offer.id &&
      input.place === offer.place ? offer : undefined
    s.ready = false
    s.offer = null
    if (withdrawn(text, !!offer) || stopMotion(text)) {
      rest(s, time, '尊重边界 · 不再主动邀请')
      return planTurn(s, 'decline', input)
    }
    const style = presence(input, s.recent)
    if (style.tender || style.justListen || noAdvance.test(text) || input.held) {
      s.comfort = time + 120000
      log(s, time, '倾听优先 · 暂停主动表达')
    }
    if (s.paused || s.comfort > time || input.reference || input.invite) return {}
    const step = prior && acceptedOffer(text, prior.kind)
    if (step && input.touchEnabled !== false && input.body?.touchEnabled !== false && input.body.free === true && !input.seated &&
        !input.recital && !input.stroll && input.body.distance >= .4 && input.body.distance <= 4) {
      shift(s, time, 8, '同意本次' + offerNames[prior.kind])
      return planTurn(s, 'accept', input, prior, step)
    }
    if (affectionate.test(text) && !/[不没别]|如果|上次|曾经|昨天|说过|[“”「」]/.test(text))
      shift(s, time, 12, '回应好感')
    else s.opportunity = true
    const direct = motionAccess(text,true).direct
    if (!direct && personal.test(text) && (!prior || prior.kind === 'talk'))
      return planTurn(s, 'discuss', input, prior)
    if (prior && !direct)
      return planTurn(s, prior.kind === 'desire' ? 'reply' : 'listen', input, prior)
    const effect = expressionFor(s.values)
    log(s, time, '对话倾向 · ' + effect.tone)
    return { effect }
  }

  function resolve(s, plan, result) {
    if (s.plan !== plan || plan.controller.signal.aborted) return {}
    s.plan = undefined
    const time = now()
    const { phase, input, effect, prior, step } = plan
    if (!result) {
      s.decision = '本轮未采用'
      log(s, time, '模型未给出可用决定，未执行动作')
      return { unavailable:true }
    }
    const {choice, text, eyes, gesture, reaction} = result
    if (phase === 'reply' && reaction) {
      log(s, time, '她的理解 · ' + reactions[reaction])
      if (reaction === 'decline') rest(s,time,'收住话题 · 不再主动邀请')
      if (reaction !== 'mutual') s.opportunity = false
    }
    s.decision = offerNames[choice]
    log(s, time, '模型选择 · ' + s.decision)
    if (choice === 'wait') {
      if (phase !== 'idle' || !eyes) return { quiet:true }
      return {quiet:true, glance:{eyes,blush:effect.blush*.55}}
    }
    if (choice === 'accept' && (!step || !prior || time >= prior.until || !plan.canAsk)) {
      log(s, time, '动作许可已过期')
      return { quiet:true }
    }
    const calm = choice === 'ease' || phase === 'decline' || reaction === 'change' || effect.tone === '平静' ||
      (choice === 'talk' && eyes === 'natural' && !gesture)
    const line = {
      text, language:input.language === 'ja' ? 'ja' : 'zh',
      mood: calm ? 'soft' : eyes === 'star' ? 'bright' : 'smile',
      affect: calm ? undefined : { ...effect, eyes, gesture:choice==='accept' ? null : gesture },
    }
    if (choice === 'accept') return { line, step, accepted:prior.id }
    if (phase === 'idle' || ['hug','cheek','kiss','desire'].includes(choice)) {
      const id = randomUUID()
      s.offer = { id, kind:choice, place:input.place, until:time+replyWindow, text }
      s.opportunity = false
      s.next = time+gap
      return {id,kind:choice,line}
    }
    return {line}
  }
  function inspect(update) {
    prune()
    if (update !== undefined) {
      const s = [...sessions.values()].find(item => item.id === update?.id)
      if (!s || s.revision !== update.revision) return { error: '会话已结束或已在别处调整，请重新同步。' }
      if (Object.hasOwn(update,'preview')) {
        if (s.paused || !['heart','star','natural'].includes(update.preview) || Object.keys(update).length !== 3)
          return { error:'本次无法试演。' }
        s.preview = { eyes:update.preview, until:now()+12000 }
        s.quiet = now()
        return inspect()
      }
      const v = update.values
      if (!v || Object.keys(update).length !== 3 || Object.keys(v).length !== values.length ||
          !values.every(k => Number.isInteger(v[k]) && v[k] >= 0 && v[k] <= 100))
        return { error: '请为四项状态分别选择 0 到 100 之间的整数。' }
      if (s.plan?.phase === 'idle') cancelPlan(s)
      s.values = { ...v }
      s.at = s.quiet = now()
      s.opportunity = true
      s.revision++
      log(s, now(), '控制台调整 · ' + expressionFor(v).tone)
    }
    return { sessions: [...sessions.keys()].map(get).filter(Boolean).map(s => {
      return { id: s.id, paired: s.paired, revision: s.revision, sharing: s.sharing === true,
        values: { ...s.values, arousal: Math.round(s.values.arousal) },
        paused:s.paused, decision:s.decision, reason: reason(s, now(), expressionFor(s.values)) || '等待下一次空闲检查', log: s.log, last: s.last, motion: motionLabel[s.motion] }
    }) }
  }
  return { open, get, tick, turn, resolve, inspect, close, clear: () => { for (const key of sessions.keys()) close(key) },
    pause: s => rest(s, now(), '玩家打断 · 不再主动邀请'),
    mirror(s, enabled) {
      s.sharing = enabled === true
      if (s.last) delete s.last.sample
    },
    presented(s, report) {
      const { tone, mood, face, gesture } = report
      if (report.silent === 'preview' || report.silent === 'glance') {
        if (!s.paused && Object.hasOwn(eyeNames,report.eyes) && Number.isFinite(report.blush)) {
          const label = report.silent === 'preview' ? '试演' : '无台词'
          log(s, now(), label + ' · ' + eyeNames[report.eyes] + ' · 红晕 ' + Math.round(Math.min(1,Math.max(0,report.blush))*100) + '%')
        }
        return
      }
      const sample = s.sharing && typeof report.sample === 'string' ? report.sample.slice(0, 240) : undefined
      if (report.continuation === true) {
        if (s.last?.sample && s.seq === report.seq && sample?.startsWith(s.last.sample)) s.last.sample = sample
        return
      }
      if (!['日常', '平静', '含蓄', '直白'].includes(tone) ||
          !['soft', 'smile', 'bright', 'think', 'care'].includes(mood) ||
          ![null, 'warmth', 'bashful'].includes(face) || ![null, 'care', 'bright'].includes(gesture)) return
      const invitation = s.offer && report.invitation === s.offer.id
      if (invitation && !s.offer.spoken) {
        s.offer.spoken = true
        s.offer.until = now() + replyWindow
        s.next = now() + gap
      }
      s.seq = report.seq
      const eyes = ['natural','heart','star'].includes(report.eyes) ? report.eyes : 'natural'
      const blush = Number.isFinite(report.blush) ? Math.max(0,Math.min(1,report.blush)) : 0
      s.last = { tone, mood, face, gesture, eyes, blush, sample }
      log(s, now(), '已呈现 · ' + s.last.tone)
    },
  }
}

const motionLabel = {
  idle: '空闲', waiting: '等待玩家', running: '动作中', completed: '完成', cancelled: '已取消',
  contact: '已接触', released: '已松开', expired: '已过期', blocked: '受阻',
}
