// The film samples the playable edition at shutter time. Do not maintain a
// separate approximation of the joints, pistons, tide, or burst trajectories.
import { readFileSync, writeSync } from 'node:fs'
import { cityMotion } from '../engine/city-motion.mjs'
import { summerSky } from '../engine/city-hanabi.mjs'

const input = JSON.parse(readFileSync(0,'utf8'))
function dump(a) {
  const data = Buffer.from(a.buffer,a.byteOffset,a.byteLength)
  for (let j=0; j<data.length;) j += writeSync(1,data,j,data.length-j)
}

if(input.pose) {
  const {actors,routes} = JSON.parse(readFileSync(input.world,'utf8'))
  for (const person of actors) person.offset+=input.offsets[person.id]??0
  const motion=cityMotion({actors,routes})
  const binds=input.pose.map(row=>motion.bind(row))
  const slots=binds.map((fn,i)=>fn?i:-1).filter(i=>i>=0)
  motion.setTime(input.sky,input.tracks[0][4])
  dump(new Int32Array([slots.length,...slots]))
  for (const track of input.tracks) {
    const [[x,y,z],,,,t] = track
    motion.update(t)
    const feet = [x,z-(input.eye??1.61),-y]
    const row=new Float32Array(6*slots.length)
    for(let k=0; k<slots.length; k++) {
      const value=binds[slots[k]](t,feet,1/60)
      row.set(value,6*k)
    }
    dump(row)
  }
} else {
  const sky=summerSky()
  for (const t of input.fireworks) {
    const dots=[], lines=[]
    sky.expose(t,(x,h,d,c,p,s)=>dots.push(x,-d,h,...c,p,s),
      (x,h,d,u,v,w,c,p)=>lines.push(x,-d,h,u,-w,v,...c,p))
    dump(new Int32Array([dots.length/8,lines.length/10]))
    dump(new Float32Array(dots))
    dump(new Float32Array(lines))
  }
}
