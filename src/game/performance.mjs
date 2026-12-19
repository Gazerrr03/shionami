// These are art controls, deliberately excluding blink, speech, transforms and world actions.
const signed = new Set(['eyes', 'brow', 'avert', 'curl', 'fins', 'tilt', 'locks'])

const allowed = new Set(['id','version','status','speaker','intent','source','user','reply','avoid','example','strength','duration','beats','release'])
const bounded = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
const words = list => Array.isArray(list) && list.length > 0 && list.length <= 24 &&
  Array.from(list).every(s => typeof s === 'string' && s.trim().length >= 2 && s.length <= 80)

export function checkSkill(skill) {
  function require(ok, field) {
    if (!ok) throw Error(`Invalid expression ${skill?.id ?? '?'}.${field}`)
  }
  require(skill && typeof skill === 'object' && !Array.isArray(skill) && typeof skill.id === 'string' && /^[a-z][a-z0-9-]{1,47}$/.test(skill.id), 'id')
  for (const k of Object.keys(skill)) require(allowed.has(k), k)
  require(Number.isSafeInteger(skill.version) && skill.version > 0, 'version')
  require(['draft','live','retired'].includes(skill.status), 'status')
  require(['mate', 'listener'].includes(skill.speaker), 'speaker')
  require(words([skill.intent,skill.source]), 'intent/source')
  for (const key of ['user','reply','avoid','example']) require(words(skill[key]), key)
  require(skill.example.length === 2, 'example')
  for (const [key, min, max] of [['strength',.2,1],['duration',1,2.8]]) {
    const pair = skill[key]
    require(Array.isArray(pair) && pair.length === 2 && bounded(pair[0],min,max) && bounded(pair[1],pair[0],max), key)
  }
  require(bounded(skill.release, .08, .35), 'release')
  require(Array.isArray(skill.beats) && bounded(skill.beats.length,1,6), 'beats')
  let last = 0
  for (const [i, beat] of skill.beats.entries()) {
    const field = 'beats.'+i
    require(Array.isArray(beat) && beat.length === 2 && bounded(beat[0],last + .12 - Number.EPSILON,.82), field)
    const pose = beat[1]
    require(pose && typeof pose === 'object' && !Array.isArray(pose) && Object.keys(pose).length, field)
    for (const [k,v] of Object.entries(pose))
      require(controls.has(k) && bounded(v, signed.has(k) ? -1 : 0, 1), field+'.'+k)
    last = beat[0]
  }
  require(skill.beats.some(([,pose]) => Object.values(pose).some(v => v !== 0)), 'beats.empty')
  return skill
}

export function samplePerformance(skill, phase, amount) {
  if (!bounded(phase,0,1) || !Number.isFinite(amount)) return {}
  const scale = Math.max(skill.strength[0], Math.min(amount,skill.strength[1]))
  let start = 0, from = {}
  for (const [end,to] of [...skill.beats,[1,{}]]) {
    if (phase <= end) {
      const t = (phase-start)/(end-start), u = t*t*(3-2*t)
      const pose = {}
      for (const k of controls) {
        const value = ((from[k] ?? 0)*(1-u)+(to[k] ?? 0)*u)*scale
        if (value) pose[k] = value
      }
      return pose
    }
    start=end
    from=to
  }
  return {}
}

// Occupancy is derived from the score. A draft cannot claim a channel it
// never uses or hide a gaze change by declaring a smaller footprint.
const regions = {
  eyes: 'lids', brow: 'brows', warm: 'brows', smile: 'corners', down: 'gaze',
  suppress: 'corners', pinch: 'corners', slipL: 'corners', puff: 'cheeks', cheekRaise: 'cheeks',
  squint: 'lids', happyLids: 'lids', worry: 'brows',
  press: 'corners', roll: 'corners', width: 'corners', show: 'corners',
  kind: 'corners', wonder: 'corners', burst: 'corners', oralLift: 'corners',
  tongueOut: 'corners', mouthOpen: 'corners',
  avert: 'gaze', blush: 'cheeks', curl: 'hair', locks: 'hair', fins: 'fins', tilt: 'fins',
}
const controls = new Set(Object.keys(regions))

export function occupied(skill) {
  const parts = new Set()
  for (const [,pose] of skill.beats) {
    for (const [key,value] of Object.entries(pose)) if (value) parts.add(regions[key])
  }
  return [...parts].sort()
}

export function performanceTake(skill, strength, duration) {
  checkSkill(skill)
  function within(value, [lo, hi]) {
    return Number.isFinite(value) ? Math.max(lo, Math.min(value,hi)) : lo
  }
  return { skill: structuredClone(skill), strength: within(strength,skill.strength), duration: within(duration,skill.duration) }
}
