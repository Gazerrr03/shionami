import type { Place, Spot } from './home'

import layout from './layout.json' with { type: 'json' }

import mask from './clearance.json' with {type:'json'}
import { stairAt, onStairs,stairSample,stable } from './spiral.ts'
const {
  storey,
  shore,
  porch,
  kagurazaka: { levels },
} = layout
// Compressed rows are compiled from the final game geometry. Evaluate
// the wider cloth envelope for her separately from the player's body.
function index(runs:number[][][]){
  return runs.map(floor=>{
    const rows:number[][]=[]
    for(let i=0;i<floor.length;i++)for(let j=floor[i][0];j<(floor[i+1]?.[0]??98);j++)
      rows[j-mask.minZ]=floor[i]
    return rows
  })
}
const room=index(mask.levels),skirt=index(mask.skirt)
function supported(floor:number,x:number,z:number,actor:boolean){
  const row=(actor?skirt:room)[floor]?.[Math.round(z/mask.cell)-mask.minZ]
  if(!row)return false
  const col=Math.round(x/mask.cell)
  for(let j=1;j<row.length;j+=2)if(row[j]<=col&&col<row[j+1])return true
  return false
}

export function shoreHeight(z: number) {
  for (let i = 1; i < shore.length; i++) {
    const [a, low] = shore[i - 1],
      [b, high] = shore[i]
    if (z <= b) return low + ((high - low) * (z - a)) / (b - a)
  }
  return null
}

// Return null if an attempted step runs into a wall, a rail or furniture.
// The stairs form a shallow ramp for the camera. No bobbing or moving the XR head.
export function ground(x: number, z: number, lastY: number,actor=false): number | null {
  if (!Number.isFinite(x + z + lastY)) return null
  if (z < -3.149) return null
  if (z < 3.856) {
    const stairs = stairAt(x, z, lastY)
    if (stairs !== undefined) return stairs?.height ?? null
    const floor = levels.findIndex((h) => Math.abs(lastY - h) < 0.24)
    return supported(floor,x,z,actor)?levels[floor]:null
  }
  if (Math.abs(lastY - storey) < 0.24)
    return z > 4.863 || Math.abs(x) > 4.585 || (x > 3.1 && z > 4.37) ? null : storey
  if (lastY > 0.245) return null

  if (z < 5.127 && (x < 1.336 || x > 3.17)) return null
  if (z < 6.904 && (x < 1.347 || x > 3.081)) return null
  if (Math.abs(x) > 9.778 || z > 17.562) return null
  if (z >= 9.008) return shoreHeight(z)
  if (z < 7.269 && (x < 1.33 || x > 3.066)) return null
  const intoYard = (z - porch.edge) / porch.run + 0.5
  const entry = Math.max(porch.paving, -porch.rise * Math.max(0, intoYard))
  return (
    entry -
    0.03 * Math.min(1, Math.max(0, (z - 6.62) / 0.28)) -
    0.128 * Math.min(1, Math.max(0, (z - 8.835) / 0.173))
  )
}

export function walk(from: Spot, dx: number, dz: number, avoid: Spot): Spot {
  let [x, y, z] = from
  const attempt = (a: number, b: number) => {
    const h = ground(a, b, y)
    // Someone already inside the comfort radius can always step away.
    const gap = Math.hypot(a - avoid[0], b - avoid[2])
    if (h === null || (Math.abs(h - avoid[1]) < 0.9 && gap < 0.46 && gap <= Math.hypot(x - avoid[0], z - avoid[2])))
      return
    x = a
    y = h
    z = b
    return true
  }
  const n = Math.ceil(Math.hypot(dx, dz) / 0.05)
  for (let i = 0; i < n; i++) {
    if (!attempt(x + dx / n, z + dz / n)) {
      attempt(x + dx / n, z)
      attempt(x, z + dz / n)
    }
  }
  return [x, y, z]
}

export function locate([, y, z]: Spot): Place {
  if (y >= 6.24) return 'laundry'
  if (y >= 4.04) return 'studio'
  if (y > 1.47) return z > 3.49 ? 'deck' : 'room'
  return z > 10.855 ? 'coast' : z > 3.53 ? 'garden' : 'atelier'
}

export function passage(x: number, y: number, z: number) {
  if (onStairs(x, z)) return '楼梯'
  if (y < 0.62 && z < 3.53 && x > 0.22 && x < 3.5) return z > -0.14 ? '玄关' : '走廊'
  if (Math.abs(y - storey) < 0.24 && z < -1.337) return '厨房'
}

// Navigation for an invited companion. A 15 cm grid is only explored on request.
// Both agents query the same floor, so neither can cut through the stairwell.
export function clearLine(a: Spot, b: Spot,actor=false) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05))
  let h: number | null = a[1]
  for (let i = 1; i <= n; i++) {
    const x = a[0] + (dx * i) / n,
      z = a[2] + (dz * i) / n
    h = ground(x, z, h,actor)
    if (h === null) return false
    // Swept clearance at diagonal shortcuts avoids grazing a furniture corner.
    if (
      i < n &&
      dx &&
      dz &&
      (ground(x - 0.036, z, h,actor) === null ||
        ground(x + 0.036, z, h,actor) === null ||
        ground(x, z - 0.036, h,actor) === null ||
        ground(x, z + 0.036, h,actor) === null)
    )
      return false
  }
  return Math.abs(h - b[1]) < 0.1
}

function flatRoute(start: Spot, target: Spot, radius:number): Spot[] | null {
  const queue = [start],
    parents = [-1]
  const seen = new Set<number>()
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  for (let head = 0; head < queue.length; head++) {
    const [x, y, z] = queue[head]
    if (
      Math.abs(target[1] - y) < 0.44 &&
      Math.hypot(x - target[0], z - target[2]) < radius &&
      clearLine(queue[head], target)
    ) {
      const back = []
      for (let i = head; i !== -1; i = parents[i]) back.push(queue[i])
      const path: Spot[] = []
      for (let i = back.length - 1; i > 0; ) {
        let j = 0
        while (j < i - 1 && !clearLine(back[i], back[j],true)) j++
        path.push(back[j])
        i = j
      }
      return path
    }
    for (const [u, v] of dirs) {
      const ax = x + u * 0.15,
        az = z + v * 0.15
      if(!stable(ax,az))continue
      const ay = ground(ax, az, y,true)
      if (ay === null) continue
      const key =
        Math.round((ax + 11) / 0.15) * 8192 +
        Math.round((az + 4) / 0.15) * 48 +
        Math.round((ay + 2.5) * 4)
      if (seen.has(key) || !clearLine(queue[head],[ax,ay,az],true)) continue
      seen.add(key)
      parents.push(head)
      queue.push([ax, ay, az])
    }
  }
  return null
}


function storeyOf(p:Spot){
  if(p[1]<.25)return 0
  return levels.findIndex(y=>Math.abs(y-p[1])<.18)
}
const landing=(floor:number):Spot=>[2.98,levels[floor],-.73]
export function routeTo(start:Spot,target:Spot,radius=1.16):Spot[]|null {
 const path:Spot[]=[]
 let floor=storeyOf(start)
 const to=storeyOf(target)
 if(to<0)return null
 // Recover smoothly if an earlier turn was stopped partway up a flight.
 const step=stairAt(start[0],start[2],start[1])
 if(step&&step.flight>=0){
   const {flight}=step
   const up=to>flight
   const fraction=Math.min(1,Math.max(0,(step.step-.5)/layout.kagurazaka.shaft.treads[flight]))
   const count=Math.ceil((up?1-fraction:fraction)*36)
   for(let i=1;i<=count;i++)path.push(stairSample(flight,fraction+(Number(up)-fraction)*i/count))
   floor=flight+Number(up)
   path.push([2.003,levels[floor],-.73],landing(floor))
 }
 if(floor<0)return null
 if(floor!==to){
   const approach=flatRoute(path.at(-1)??start,landing(floor),.184)
   if(!approach)return null
   path.push(...approach,landing(floor))
   const dir=Math.sign(to-floor)
   while(floor!==to){
     path.push([2.003,levels[floor],-.73])
     for(let i=0;i<=36;i++) path.push(stairSample(Math.min(floor,floor+dir),dir>0?i/36:1-i/36))
     floor+=dir
     path.push([2.003,levels[floor],-.73])
   }
   path.push(landing(to))
 }
 const rest=flatRoute(path.at(-1)??start,target,radius)
 return rest?[...path,...rest]:null
}
