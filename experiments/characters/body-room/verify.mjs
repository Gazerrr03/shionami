import { actor, checks } from './verify-geometry.mjs'
function fingers(clip, time, map, replace = false) {
  let values = {}
  for (const k of Object.keys(map)) {
    values['L.' + k] = map[k]
    values['R.' + k] = map[k]
  }
  actor.sample({ clip, time, pose: { values, targets: {}, follow: true, replace } })
  let a = checks.L(),
    b = checks.R()
  return [
    a.hits,
    b.hits,
    Object.keys({ ...a.pairs, ...b.pairs })
      .slice(0, 5)
      .join(' '),
  ]
}
let results = {}
for (let [type, to] of Object.entries({
  grip: (n) => ({ grip: n }),
  opposed: (n) => ({ oppose: n, grip: n }),
  cue: (n) => ({ grip: n * 0.56, cup: n * 0.56 * 0.61, oppose: n * 0.56 * 0.55 }),
  curledCup: (n) => ({ grip: n, cup: n, oppose: n }),
  curledFan: (n) => ({ grip: n, spread: n }),
  fan: (n) => ({ spread: n }),
  cup: (n) => ({ cup: n }),
  opposition: (n) => ({ oppose: n }),
})) {
  let all = 0,
    collides = 0,
    worst = null,
    total = 0
  for (const clip of [-1, 0, 1, 2, 3])
    for (let k = 0; k < (clip < 0 ? 1 : 10); k++)
      for (let i = 0; i <= 10; i++) {
        const [l, r, n] = fingers(clip, (actor.clips[clip]?.duration || 0) * (k / 10), to(i * 10))
        all += 2
        collides += Number(l > 0) + Number(r > 0)
        total += l + r
        if (l + r > 0 && (!worst || worst.hits < l + r))
          worst = { clip, frame: k, intensity: i * 10, hits: l + r, pairs: n }
      }
  results[type] = { all, collides, total, worst }
  console.log(type, JSON.stringify(results[type]))
}

const count = Object.values(results).reduce((sum, r) => sum + r.all, 0)
console.log('Single-hand samples', count)
if (count !== 7216 || Object.values(results).some((r) => r.collides)) process.exitCode = 1
