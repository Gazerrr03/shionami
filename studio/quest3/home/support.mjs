// Offline only. Derive clearance from the mesh actually shipped, including
// bookshelves, door jambs and the space below the loft. No runtime ray casts.
import {BufferGeometry,BufferAttribute,DoubleSide,Vector3,Ray,Box3,Line3} from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {source} from '../../../scripts/rex/format.mjs'
import {writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import plan from '../../../src/game/layout.json' with {type:'json'}

export const {shaft,levels}=plan.kagurazaka
export const step=.04
const center=shaft.center
export async function surface(){
 const stage=await source('quest3/kagurazaka')
 const parts=[]
 for(const item of stage.children){
  if(!item.geometry||item.name.startsWith('Town')||item.name.startsWith('Bay')||['Furin','BlueMug','Guitar'].includes(item.name))continue
  const geometry=item.geometry.clone()
  for(const k in geometry.attributes)if(k!=='position')geometry.deleteAttribute(k)
  geometry.applyMatrix4(item.matrixWorld)
  // Deinterleave and avoid mixing 16- and 32-bit indices.
  parts.push(geometry.toNonIndexed())
 }
 const mesh=mergeGeometries(parts)
 const tree=new MeshBVH(mesh,{maxLeafSize:12})
 const ray=new Ray(new Vector3(),new Vector3(0,-1,0))
 function height(x,y,z){
  ray.origin.set(x,y+.195,z)
  const hit=tree.raycastFirst(ray,DoubleSide,0,.401)
  return hit?hit.point.y:null
 }
 const bounds=new Box3(),axis=new Line3(),nearest=new Vector3()
 function wall(x,y,z,r=.22,top=1.77,base=.158){
  // Ignore foot clearance below the riser. Check the whole capsule segment
  // against triangles so even a thin iron baluster blocks a shortcut.
  bounds.min.set(x-r,y+base,z-r)
  bounds.max.set(x+r,y+top,z+r)
  axis.start.set(x,y+base+r,z);axis.end.set(x,y+top-r,z)
  return tree.shapecast({
    intersectsBounds:b=>b.intersectsBox(bounds),
    intersectsTriangle:t=>t.closestPointToSegment(axis,nearest)<r
  })?[nearest.x,nearest.y,nearest.z]:null
 }
 function ceiling(x,y,z){
  ray.origin.set(x,y+.33,z);ray.direction.y=1
  const h=tree.raycastFirst(ray,DoubleSide,0,12)?.point.y
  ray.direction.y=-1
  return h===undefined?Infinity:h-y
 }
 return {height,wall,ceiling}
}

export async function bake(){
 const {height,wall}=await surface()
 const data={cell:step,minZ:-85,levels:[],skirt:[]}
 for(const actor of [false,true])
 for(const h of levels){
  const rows=[]
  let count=0
  for(let j=data.minZ;j<=97;j++){
   const row=[],z=j*step
   let inside=false
   for(let i=-115;i<=111;i++){
    const x=i*step
    const r=Math.hypot(x-center[0],z-center[1])
    const y=height(x,h,z)
    const open= r>shaft.outer-.01 && y!==null && Math.abs(y-h)<.11 &&
      !wall(x,h,z,.232)&&(!actor||!wall(x,h,z,.307,1.032,.188)) && !(h===0&&z>3.06&&(x<1.82||x>2.44)) &&
      !(h===levels[1]&&z>3.06&&(x< -2.58||x> -1.83))
    if(open!==inside){row.push(i);inside=open}
    if(open)count++
   }
   if(inside)row.push(112)
   rows.push(row)
  }
  // Merge repeated rows. Runtime builds a tiny direct index per floor.
  const runs=[]
  for(const [j,row] of rows.entries()){
   if(!j||row.join(',')!==rows[j-1].join(','))runs.push([j+data.minZ,...row])
  }
  const list=actor?data.skirt:data.levels;list.push(runs)
  console.log('surface',h,count,'cells',runs.length,'bands')
 }
 const file='src/game/clearance.json'
 const pretty=JSON.stringify(data).replaceAll('],[','],\n[')+'\n'
 writeFileSync(file,pretty)
 const hashes=['public/models/quest3/kagurazaka.glb',file].map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')])
 writeFileSync('output/quest3/home/collision.json',JSON.stringify({hashes:Object.fromEntries(hashes),step,levels,radius:.232,top:1.77,stepOver:.158,skirtRadius:.307,skirtY:[.188,1.032]},null,2)+'\n')
}
if(process.argv.includes('--bake'))await bake()
