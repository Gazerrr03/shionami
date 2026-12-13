// 《给窗留一条缝》. The recording, fretting hand and picking hand all read this
// score. Strings run low E to high E, frets are numbered from the nut.
const tuning = [40, 45, 50, 55, 59, 64]
export const eighth = 60 / 96 / 2
const bars: [number, string][] = [
  [2, '2345-434'],
  [7, '2-34543-'],
  [9, '13453-43'],
  [2, '234-543-'],
  [7, '2345-434'],
  [4, '0-43534-'],
  [9, '1345-453'],
  [2, '2-34-5--'],
]
export const opening = 1.11
// All the upper voices move as one D shape. Open bass notes give the
// fretting hand time to change position as the previous notes decay.
export const score = bars.flatMap(([chord, bar], i) =>
  Array.from(bar).flatMap((symbol, j) => {
    if (symbol === '-') return []
    const string = Number(symbol)
    const fret = string < 3 ? 0 : chord + (string === 4 ? 1 : 0)
    const time = opening + (8 * i + j) * eighth + (j % 2 ? 0.018 : 0) + (i === 7 ? j * j * 0.014 : 0)
    const midi = tuning[string] + fret
    return [{ time, string, fret, chord, midi, bar: i }]
  }),
)
export const length = score[score.length - 1].time + 2.84
