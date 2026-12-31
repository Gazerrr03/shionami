import { readFileSync } from 'node:fs'

const median = (records) => {
  const a = records.filter(Number.isFinite).sort((x, y) => x - y)
  return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null
}
const metric = (list, key) => median(list.map((row) => row[key]))

const file = new URL('./results.json', import.meta.url)
const data = JSON.parse(readFileSync(file, 'utf8'))

for (const mode of [false, true]) {
  console.log(
    'history',
    mode,
    metric(
      data.cache.filter((t) => t.cached === mode),
      'first',
    ),
  )
}
console.table(data.candidates)

for (const group of ['initial', 'candidate', 'heldOut']) {
  const valid = data[group].filter((t) => t.valid)
  console.log(group, valid.length, '/', data[group].length, 'pass', valid.filter((t) => t.pass).length)
  const stats = [
    'piMs',
    'secondTextMs',
    'rtf',
    'firstOutputMs',
    'captionMs',
    'fps',
    'earliestGapFreeStartMs',
    'emptyFrames',
  ]
  console.log(Object.fromEntries(stats.map((k) => [k, metric(valid, k)])))
  for (const row of valid) {
    if (
      row.pass !==
      (row.samples > 0 &&
        row.samples === row.consumed &&
        row.durationMs * 24 < row.samples &&
        row.firstOutputMs > 0 &&
        row.firstOutputMs <= 500 &&
        !row.emptyFrames &&
        !row.emptyEvents &&
        !row.xruns)
    )
      throw Error('Inconsistent playback status ' + group + '/' + row.i)
  }
}
