import { walk as moveHome, ground as homeGround, locate as homePlace } from '../../src/game/walk.ts'
import { cityWalk } from './city-walk.mjs'
import { lane, eye } from './walk.mjs'
import { sightline } from './space.mjs'

export function space(file) {
  const data = file.value
  if (file.kind === 'walk') {
    const l = lane(data)
    const views = l.terrain ? l.terrain.views : (data.views ?? [])
    return { ...l, views }
  }
  if (file.kind !== 'scene' || data.id !== 'seaside-home') throw Error('此文件没有步行空间')
  const look = {
    room: [.9, 4.13, 2.44], deck: [-1, 4.25, 9], studio: [.1, 6.4, 0], atelier: [1, 1.32, .2],
    laundry: [.2, 8.66, -.55], garden: [0, 3, 1], coast: [0, 3.3, 2],
  }
  const views = Object.entries(data.locations).map(([id, l]) => ({ id, label: l.label, position: l.feet, target: look[id] }))
  return {
    views,
    ground: homeGround,
    move: (p, dx, dz) => moveHome(p, dx, dz, [0, -200, 0]),
    locate: p => data.locations[homePlace(p)]?.label ?? '室外',
    landings(x, z, maxY = Infinity) {
      const choices = []
      for (const h of [7.34, 5.14, 2.94, 0, -0.5]) {
        if (h > maxY) continue
        const y = homeGround(x, z, h)
        if (y != null && y <= maxY && !choices.some(c => Math.abs(c.feet[1] - y) < 0.1)) {
          const feet = [x, y, z]
          choices.push({ feet, label: data.locations[homePlace(feet)]?.label ?? '室外' })
        }
      }
      return choices
    },
  }
}

export function restore(suffix, ground) {
  const fields = suffix.split(',')
  if (fields.length < 5 || fields.length > 6 || fields.some(v => !v.trim() || !(Math.abs(Number(v)) < 1e4))) return
  const [x, y, z, yaw, pitch, fov] = fields.map(Number)
  const level = ground(x, z, y)
  if (level == null || Math.abs(level - y) >= .15 || Math.abs(pitch) > 1.48) return
  return { feet: [x, level, z], yaw, pitch, ...(fov ? { fov } : {}) }
}

// Parse only the local fragment. Never fetch a supplied link or infer a file path on disk.
export function at(engine, link = '') {
  const [path, suffix] = decodeURIComponent(link.split('#').at(-1)).split('@')
  const catalog = engine.catalog()
  const file = catalog.find(row => row.path === path)
  if (!file || file.error || !suffix) throw Error('请传入「复制视点」得到的完整链接')
  const { ground, locate, move, terrain } = file.path === 'worlds/kazemachi.json'
    ? cityWalk(engine.cityData('world'), engine.cityData('navigation')) : space(file)
  const pose = restore(suffix, ground)
  if (!pose) throw Error('视点已失效，请重新查看地面与净空')
  const { feet, yaw, pitch } = pose
  const result = {
    path, revision: file.revision, location: locate(feet), ...pose, eye,
    afterOneMetre: move(feet, Math.cos(yaw), -Math.sin(yaw)).map(v => +v.toFixed(5)),
  }
  if (terrain) {
    result.slopePct = terrain.slopePctAt(feet[0], feet[2])
  }
  if (file.kind === 'walk') {
    if (Array.isArray(file.value.origin)) {
      const [east, north, up] = file.value.origin
      result.survey = [east + feet[0], north - feet[2], up + feet[1]]
    }
    if (file.value.solids?.length) {
      result.centreSolid = sightline(file.value, feet, eye, yaw, pitch)
    }
    const b = (file.value.homes ?? []).find(h => h.label === result.location)
    if (b) {
      const briefDoc = catalog.find(row => row.kind === 'brief' && row.path.endsWith('/' + b.id + '.md'))
      result.brief = { ...(briefDoc ? { path: briefDoc.path } : {}), form: b.form, street: b.street, doors: b.doors }
    }
  }
  return result
}
