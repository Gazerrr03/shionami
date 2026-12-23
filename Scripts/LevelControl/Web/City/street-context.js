// 在原单栋 WebGL 视口里显示选中楼栋的真实街道和同坊临街邻楼。
// 背景只参与观察，不进入单栋装配表、包围盒或撤销历史。
window.CityStreetContext=(()=>{
 const rad=n=>n*Math.PI/180
 const cache=new WeakMap()
 function build(b,neighbors){
  const angle=rad(b.yawDegrees),c=Math.cos(angle),s=Math.sin(angle)
  const local=([x,y,z=0])=>{
   x-=b.positionCm[0];y-=b.positionCm[1]
   return [x*c+y*s,y*c-x*s,z-b.positionCm[2]]
  }
  const out=[],front=-b.sizeCm[1]*.5
  const box=(role,x,y,z,w,d,h,a=0)=>out.push(['street',role,'box',x,y,z,w,d,h,a,0])
  // 铺装按本栋进深延伸到人行道外缘。原道路、标线、路缘和灯具保持世界坐标。
  const setback=Math.max(0,front-local(b.frontage.streetCm)[1])
  const sidewalk='env_concrete_BCB8AF'
  box(sidewalk,0,front-setback/2,-7,10400,Math.max(1,setback),12)
  box('env_concrete_92948C',0,front+2000,-10,10400,4000,17)
  for(const r of b.frontage.contextRoads||[]){
   const [x,y,z]=local(r.positionCm),a=(r.yawDegrees||0)-b.yawDegrees
   const [w,d,h]=r.sizeCm
   const role=({road:'env_concrete_454A51',walk:sidewalk,curb:'env_stone_B5B1A6',bike:'env_concrete_657C78',
    marking:r.streetPart==='center'?'zone_wood':'zone_stone',fixture:r.lens?'light':'frame'})[r.role]
   if(!role)continue
   box(role,x,y,z+h/2,w,d,h,a)
  }
  // 同侧道路建筑以原有参数构件排布，现有手改楼直接复用保存过的局部装配表。
  let count=0
  for(const v of neighbors){
   const [x,y,z]=local(v.positionCm),[w,d]=v.sizeCm
   if(Math.hypot(x,y)>4600||y<front-50||v.anchorId===b.anchorId)continue
   const detail=v.frontage.detail||{},angle=v.yawDegrees-b.yawDegrees
   const t=Math.cos(rad(angle)),u=Math.sin(rad(angle))
   const material=detail.author?.style.material||({brick:'brick',modern:'metal',stone:'stone'})[detail.facade]||'concrete'
   const style=detail.author?.style||window.CityRecipe?.style(material)||{color:({brick:'#955D48',stone:'#BEB3A2',metal:'#687784'})[material]||'#B0B5B6'}
   const wall='env_'+material+'_'+style.color.substring(1)
   let parts=detail.modules&&window.CityStreetModules?window.CityStreetModules.parts(v.frontage):detail.author?.parts
   if(!parts){
    if(!window.CityRecipe||w<500||d<500||v.frontage.roadId!==b.frontage.roadId||count>=6){
     box(wall,x,y,z+v.sizeCm[2]/2,w,d,v.sizeCm[2],angle);continue
    }
    const params=CityForm.normalize({widthCm:w,depthCm:d,floors:v.frontage.floors,bays:detail.bays,
     floorCm:330,groundCm:330,parapetCm:0,annex:'none',corner:'square',window:material==='metal'?'curtain':'grid',
     priority:'P3',interior:'facade',signType:'none',use:'mixed'})
    parts=CityRecipe.solve({params,style}).parts.map(row=>row.slice(1,10))
   }
   for(const [role,shape,i,j,k,W,D,H,yaw] of parts){
    const finish=['wall','base'].includes(role)?wall:role==='trim'||role==='accent'?'frame':role
    out.push(['adjacent',finish,shape,x+i*t-j*u,y+i*u+j*t,z+k,W,D,H,angle+yaw,0])
   }
   count++
  }
  return {rows:out,count}
 }
 function draw(data,b,neighbors){
  if(!b.frontage?.streetCm)return
  if(!cache.has(b.frontage))cache.set(b.frontage,build(b,neighbors))
  const {rows,count}=cache.get(b.frontage)
  for(const row of rows)data.piece(row)
  document.getElementById('ceModel').dataset.streetCount=count
 }
 return {draw}
})()
