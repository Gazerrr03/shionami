// Project available foot levels under each planted footprint. The offline
// pass uses the same radius, headroom and sloped surfaces as the viewport.
import {readFileSync} from 'node:fs'
import {cityWalk} from '../engine/city-walk.mjs'

const {world,nav,radii}=JSON.parse(readFileSync(0,'utf8'))
const walk=cityWalk(world,nav)
const result={}
for(const [i,r] of world.instances.entries()){
  const [id,x,y,z,a,sx,sy,sz,layer]=r
  const tree=layer==='trees' || layer==='woods'&&id.startsWith('tree/')
  const vine=id.startsWith('ivy/')
  if(!tree&&!vine&&!/^(bush|pot|garden)\//.test(id))continue
  let [l,b,low,u,v,top]=world.meshes[id][4]
  const s=Math.sin(a), c=Math.cos(a)
  const widths=tree ? radii[id.split('/').slice(0,2).join('/')] : id.startsWith('bush/') ? [1,.75,.55,.39] : [1]
  if(tree){u=v=widths[0];l=b=-u}
  const profiles=widths.map(f=>({f,lo:Infinity,hi:-Infinity,levels:new Set()}))
  const delta=tree ? .185 : .096
  const extra=tree ? .34 : .26
  const maxHeight=tree ? Math.max(23,top*sz+5) : vine ? -.96 : top*sz-1.16
  const minHeight=tree ? -1.21 : vine ? low*sz-2.28 : -1.87
  const rx=Math.max(-l,u)*sx, ry=Math.max(-b,v)*sy
  for(let j=Math.floor((l*sx-extra)/delta);j<=Math.ceil((u*sx+extra)/delta);++j){
    for(let k=Math.floor((b*sy-extra)/delta);k<=Math.ceil((v*sy+extra)/delta);++k){
      const dx=j*delta,dy=k*delta
      const radius=(dx/(rx+extra))**2+(dy/(ry+extra))**2
      if(radius>1.94) continue
      const list=walk.landings(x+c*dx-s*dy,-y-s*dx-c*dy,z+maxHeight,false)
      for(const {feet} of list){
        const level=feet[1]-z
        if(level<minHeight)continue
        for(const p of profiles){
          if(tree){
            if(dx*dx+dy*dy>(p.f+extra)**2)break
          }else if(dx<l*sx*p.f-extra || dx>u*sx*p.f+extra || dy<b*sy*p.f-extra || dy>v*sy*p.f+extra)break
          if(tree && level>.03)p.levels.add(Math.ceil(level*8))
          p.hi=Math.max(p.hi,level)
          p.lo=Math.min(p.lo,level)
        }
      }
    }
  }
  if(Number.isFinite(profiles[0].hi)){
    result[i]=profiles.map(({lo,hi,f,levels})=>[f,lo,hi,[...levels].sort((a,b)=>a-b).map(k=>k/8)])
  }
}
process.stdout.write(JSON.stringify(result))
