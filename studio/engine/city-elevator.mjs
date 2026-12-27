// Shared with the walking audit. A ride carries the existing feet continuously
// in height. The landing at the destination is checked before leaving.
export function elevators(world) {
  const shafts=new Map()
  for (const site of world.precincts??[]) if (site.elevator) {
    const {door,rise,count,depth,width}=site.elevator
    const c=Math.cos(site.yaw),s=Math.sin(site.yaw)
    const local=feet=>{
      const a=feet[0]-door[0],b=-feet[2]-door[1]
      return [a*c+b*s,b*c-a*s,(feet[1]-door[2])/rise]
    }
    shafts.set(site.id,{door,local,rise,count,depth,width,level:0,opening:0})
  }
  let ride,inside
  function sense(feet) {
    if (ride) return
    inside=null
    for (const shaft of shafts.values()) {
      const [x,y,z]=shaft.local(feet),i=Math.round(z)
      const near=x>-3.65&&x<shaft.depth&&Math.abs(y)<1.58&&i>=0&&i<shaft.count&&Math.abs(i-z)<.06
      if (near) shaft.level=i
      shaft.opening=near?1:0
      if (near&&x>.39&&x<shaft.depth-.25&&Math.abs(y)<1.26) inside=shaft
    }
    return inside
  }
  function start(goal,feet) {
    if (ride||!sense(feet)||!Number.isInteger(goal)||goal<0||goal>=inside.count||goal===inside.level) return false
    const time=.78+Math.abs(goal-inside.level)*1.85
    ride={shaft:inside,first:inside.level,goal,time,elapsed:0,feet:[...feet]}
    return true
  }
  function tick(dt) {
    if(!ride)return
    const {shaft,first,goal,time,feet}=ride
    const t=ride.elapsed=Math.min(time,ride.elapsed+dt)
    shaft.opening=Math.max(0,1-Math.min(t,time-t)/.39)
    const u=Math.min(1,Math.max(0,(t-.39)/(time-.78)))
    shaft.level=first+(goal-first)*u*u*(3-2*u)
    feet[1]=shaft.door[2]+shaft.level*shaft.rise
    if(t===time)ride=null
    return {feet:[...feet],cabin:true}
  }
  function bind(record) {
    const [,x,y,z,a,,,,,id,tag]=record
    const elevator=shafts.get(id)
    if(!elevator)return null
    if(tag==='liftcar')return ()=>[x,y,z+elevator.level*elevator.rise,0,0,a]
    const [,level,side]=tag.split('#').map(Number)
    return ()=>{
      const q=Math.abs(elevator.level-level)<.005 ? elevator.opening*1.108*side : 0
      return [x-Math.sin(a)*q,y+Math.cos(a)*q,z,0,0,a]
    }
  }
  return {sense,start,tick,bind,get active(){return !!ride}}
}
