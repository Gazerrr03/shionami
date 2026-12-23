// 街坊层只读取求解结果。白模立面的窗格、店面和屋顶细部是视图符号，不写回工程。
const n=x=>Math.round(x*100)/100
const fmt=([x,y])=>n(x)+' '+n(y)
const attr=s=>String(s??'').replace(/[&"<>]/g,k=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[k]))
const path=pts=>'M'+pts.map(fmt).join('L')
const polygon=pts=>path(pts)+'Z'
const box=(x,y,w,h)=>'M'+n(x)+' '+n(y)+'h'+n(w)+'v'+n(h)+'h'+n(-w)+'Z'
const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const unit=(a,b)=>{const d=len(a,b)||1;return [(b[0]-a[0])/d,(b[1]-a[1])/d]}
const shift=(p,u,d)=>[p[0]+u[0]*d,p[1]+u[1]*d]
const normal=([x,y])=>[-y,x]
const draw=(d,fill,edge='none',w=1,extra='')=>d?
  '<path d="'+d+'" fill="'+fill+'" stroke="'+edge+'" stroke-width="'+n(w)+'" stroke-linejoin="round" '+extra+'/>':''
const line=(d,edge,w=1,extra='')=>draw(d,'none',edge,w,extra)
const text=([x,y],value,size,color,extra='')=>'<text x="'+n(x)+'" y="'+n(y)+'" font-size="'+n(size)+
  '" text-anchor="middle" dominant-baseline="central" font-weight="600" fill="'+color+'" '+extra+'>'+value+'</text>'
const fixed='vector-effect="non-scaling-stroke"'
const group=(attributes,body)=>'<g '+attributes+'>'+body+'</g>'
const matrix=(x,y,p)=>'transform="matrix('+[...x,...y,...p].join(' ')+')"'
const center=pts=>pts.reduce(([x,y],[a,b])=>[x+a/pts.length,y+b/pts.length],[0,0])
const plan=([x,y])=>[x,-y]
const mass=([x,y],z)=>[x-.36*y,-.61*y-z]

// viewport 的地面已经过斜投影。局部抵消线性部分以绘制竖直墙面，保留其平移与缩放。
const inverse='matrix(1 0 '+(-.36/.61)+' '+(1/.61)+' 0 0)'
function layer(content,model,name){
  if(!content)return ''
  const active=model.planning&&!model.compare
  const semantic=name==='blockBuildings'?'data-scene-layer="buildings" ':''
  return group(semantic+'class="'+name+'" cursor="'+(active?'pointer':'inherit')+'" pointer-events="'+(active?'visiblePainted':'none')+
    '"'+(model.mass?' transform="'+inverse+'"':''),content)
}

function interior(ring,p){
  let odd=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j]
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])odd=!odd
  }
  return odd
}

function clearOfEdge(p,ring,d){
  return ring.every((a,i)=>{
    const b=ring[(i+1)%ring.length],x=b[0]-a[0],y=b[1]-a[1]
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
    return len(p,lerp(a,b,t))>=d
  })
}

// 与原河岸底图一致的绿地示意。只落在尚未分出的净院子，避开通巷、宗地及中央编号。
function courtyard(ring,occupied,anchor,project,z,px){
  if(!occupied.length)return ''
  const width=Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0]))
  const depth=Math.max(...ring.map(p=>p[1]))-Math.min(...ring.map(p=>p[1]))
  if(Math.min(width,depth)<3600||px>72)return ''
  let out=''
  for(const [x,y,size] of [[-.20,.10,277],[.19,.13,220],[-.16,-.12,175],[.21,-.11,263]]){
    const point=[anchor[0]+width*x,anchor[1]+depth*y]
    if(!interior(ring,point)||!clearOfEdge(point,ring,size+50))continue
    if(occupied.some(o=>interior(o.polygonCm,point)||!clearOfEdge(point,o.polygonCm,size+50)))continue
    if(project===plan&&Math.abs(x*width)<38*px+size&&Math.abs(y*depth)<14*px+size)continue
    const [a,b]=project(point,z)
    const [u,v]=project(point,z+174)
    out+='<ellipse cx="'+n(a+size*.23)+'" cy="'+n(b+size*.12)+'" rx="'+size+'" ry="'+n(size*(project===plan?.95:.60))+'" fill="#58745839"/>'
    if(project===mass)out+=line(path([[a,b],[u,v]]),'#868c7c',28)
    out+='<circle cx="'+n(u)+'" cy="'+n(v)+'" r="'+size+'" fill="#b1c9a9" stroke="#84a58a" stroke-width="'+n(px*.9)+'"/>'+
      '<circle cx="'+n(u-.18*size)+'" cy="'+n(v-.22*size)+'" r="'+n(.72*size)+'" fill="#cde0bf"/>'+
      '<circle cx="'+n(u)+'" cy="'+n(v)+'" r="'+n(.12*size)+'" fill="#84a58a"/>'
  }
  return out
}

function drawBlock(b,i,model,px,project,occupied){
  const ring=b.polygonCm||b.boundaryCm
  if(!ring?.length)return ''
  const display=ring.map(p=>project(p,b.zCm??0)),outline=polygon(display)
  const selected=b.id===model.blockId
  const edge=selected?'#495848':'#8fa68c'
  let body=draw(outline,selected?'#d7e3c9':'#e0e9d8',edge,px)
  body=group('data-scene-layer="ground"',body+draw(outline,'url(#yard-grain)'))
  if(selected)body+=line(outline,'#f7d62b',3*px)
  const anchor=center(ring)
  const trees=courtyard(ring,occupied,anchor,project,b.zCm??0,px)
  if(trees)body+=group('data-scene-layer="greenery"',trees)
  if(model.planning&&!model.mass){
    // 只在真实空地上放置街坊编号，不在凹形外部或已分出的宗地上标字。
    const w=px*37,h=px*16
    if([[0,0],[-w,-h],[w,h],[-w,h],[w,-h]].every(([x,y])=>{
      const q=[anchor[0]+x,anchor[1]+y]
      return interior(ring,q)&&!occupied.some(v=>interior(v.polygonCm,q))
    })){
      const [x,y]=plan(anchor)
      body+=group('data-scene-layer="labels"',draw(box(x-w,y-h*.8,2*w,h*1.6),selected?'#29322c':'#eef3eb',edge,px)+
        text([x,y],'街坊 '+String(i+1).padStart(2,'0'),12*px,selected?'#ffe300':'#485d50'))
    }
  }
  return group('data-block-id="'+attr(b.id)+'" data-selected="'+selected+'"',body)
}

function ground(model,px,g,f,project){
  const lots=f.parcels||[],lanes=f.lanes||[]
  const byBlock=new Map()
  for(const obj of [...lots,...lanes]){
    if(!byBlock.has(obj.blockId))byBlock.set(obj.blockId,[])
    byBlock.get(obj.blockId).push(obj)
  }
  let out='<defs><pattern id="yard-grain" width="370" height="310" patternUnits="userSpaceOnUse">'+
    '<path d="M33 90l19 -18m-10 32 23 -23m169 140 17 -17m2 10 12 -12" fill="none" stroke="#658563" stroke-width="9" opacity=".26"/></pattern></defs>'
  // 编号与生成范围下拉框保持一致，先从北到南，同一排按西到东。
  const blocks=g.blocks.map(b=>({b,c:center(b.polygonCm||b.boundaryCm)}))
    .sort((a,b)=>Math.round((b.c[1]-a.c[1])/100)||a.c[0]-b.c[0])
  for(const [i,{b}] of blocks.entries())out+=drawBlock(b,i,model,px,project,byBlock.get(b.id)||[])
  for(const lane of lanes){
    const points=lane.polygonCm.map(p=>project(p,lane.zCm??0))
    const body=draw(polygon(points),'#f7f6ef','#acb5ae',.8*px)
    out+=group('data-scene-layer="ground" data-lane-id="'+attr(lane.id)+'" data-owner-block="'+attr(lane.blockId)+'"',body)
  }
  const chosen=f.buildings?.find(b=>b.id===model.lotId)?.parcelId||model.lotId
  for(const lot of lots){
    const points=lot.polygonCm.map(p=>project(p,lot.zCm??0))
    const outline=polygon(points),active=lot.id===chosen
    const front=lot.frontageCm?.map(p=>project(p,lot.zCm??0))
    const boundaries=model.showLots!==false||model.planning
    let body=draw(outline,active?'#fff4b2':'#f4f1e6',boundaries?'#9aa59a':'none',.9*px,
      'stroke-dasharray="'+n(4*px)+' '+n(2.5*px)+'"')
    if(active)body+=line(outline,'#252820',3*px)+line(outline,'#ffe300',1.8*px)
    if(front?.length===2&&boundaries){
      const edge=lot.frontagePathCm?.map(p=>project(p,lot.zCm??0))||front
      body+=line(path(edge),active?'#17191b':'#59877e',px*(active?3.2:1.6))
      if(!model.mass&&(active||!f.buildings?.length)&&len(...front)>px*48){
        const midpoint=lerp(...front,.5),v=unit(...front)
        let angle=Math.atan2(v[1],v[0])*180/Math.PI
        if(angle>90)angle-=180
        if(angle<-90)angle+=180
        const p=shift(midpoint,normal(v),-10*px)
        body+=text(p,n(lot.frontCm/100)+' m',11*px,'#35594e',
          'paint-order="stroke" stroke="#f6f5ec" stroke-width="'+3*px+'" transform="rotate('+angle+' '+fmt(p)+')"')
      }
    }
    out+=group('data-scene-layer="parcels" data-lot-id="'+attr(lot.id)+'" data-owner-block="'+attr(lot.blockId)+'" data-selected="'+active+'"',body)
  }
  return out
}

// 以真实临街端点和门心定位进深方向，院前通道只连接门和已有步道。
function approach(b,project,px,selected){
  const {doorCm:door,streetCm:street,zCm:z=0,footprintCm:[a,c]}=b
  if(!street||!door||b.detail?.fallback)return ''
  const u=unit(a,c),v=normal(u)
  const point=(p,x,y=0)=>project(shift(shift(p,u,x),v,y),z)
  const w=Math.min(95,len(a,c)*.19)
  let body=''
  if(len(door,street)>5){
    body=draw(polygon([point(door,-w),point(door,w),point(street,w),point(street,-w)]),'#deded7','#b6bdb6',.55*px)
    if(len(door,street)>140)for(const t of [30,62,94])
      body+=line(path([point(door,-w,-t),point(door,w,-t)]),'#f9faf5',.8*px)
  }
  if(project===plan){
    const k=Math.min(w,px*4.4)
    body+=draw(polygon([point(door,0,-8),point(door,-k,-8-1.55*k),point(door,k,-8-1.55*k)]),
      selected?'#ffe300':'#344b4b',selected?'#252525':'white',.8*px)
    const service=b.serviceCm
    if(service&&len(a,c)>px*28){
      body+=draw(polygon([point(service,0,8),point(service,-k,8+1.55*k),point(service,k,8+1.55*k)]),
        '#bb4b1d','white',.8*px)
    }
  }
  return group('data-entry="'+attr(b.id)+'" pointer-events="none"',body)
}

// 立面局部 X 顺着真实墙段，Y 向下。按材质合批窗格，远处省去窗框细线。
const materials={
  brick:['#b67860','#955c49','#794c3d'],stone:['#e3dccb','#c9c1a9','#958766'],modern:['#cee0df','#adc1c1','#466564']
}
function facade(b,i,height,px,selected,seam){
  if(i===seam)return ''
  const a=b.footprintCm[i],c=b.footprintCm[(i+1)%4]
  const width=len(a,c),z=b.zCm??0
  const p=mass(a,z),q=mass(c,z),dx=q[0]-p[0],dy=q[1]-p[1]
  if(dx<=.001||width<1)return ''
  const front=i===0,side=i===1||i===3
  const projected=dx/px,detail=projected>=42
  const levels=Math.max(1,b.floors),step=height/levels,base=Math.min(330,step)
  const detailInfo=b.detail||{},material=detailInfo.fallback?null:materials[detailInfo.facade]
  const curtain=material===materials.modern
  const edge=selected?'#384043':material?.[2]||'#7d8886'
  const wall=material?material[side?1:0]:selected&&!detailInfo.fallback?(side?'#d8c871':'#fff4a2'):side?'#d6dbd9':front?'#fcfcf7':'#eceee9'
  let body=draw(box(0,-height,width,height),wall,edge,selected?1.5:.8,fixed)
  if(projected>6&&!detailInfo.fallback){
    let windows='',frames='',glints='',seams=''
    const count=front&&detailInfo.bays||Math.max(1,Math.round(width/(side?360:285)))
    const bay=width/count,win=curtain?bay*.85:Math.min(bay*.58,180)
    for(let floor=1;floor<levels;floor++){
      const y=-step*(floor+1)
      seams+='M0 '+n(y+step)+'h'+n(width)
      for(let j=0;j<count;j++){
        const x=bay*(j+.5)-win/2,top=y+(curtain ? .11 : .20)*step
        const pane=(curtain ? .76 : .51)*step
        windows+=box(x,top,win,pane)
        if(detail){
          frames+=box(x-9,top+pane,win+18,10)
          glints+=box(x+9,top+9,win*.35,pane-18)
        }
      }
    }
    body+=line(seams,material?edge:side?'#c1c9c6':'#d7dcd7',.72,fixed)
    body+=draw(windows,curtain?'#51747c':side?'#8e9c9e':'#7c9096')+draw(glints,'#aebfc3')+draw(frames,'#fdfefb')
    if(front){
      // 主入口按精修后墙上门心定位，两侧展示窗分别分跨。
      const station=b.doorCm?len(a,b.doorCm):width*.5
      const door=Math.min(width*.28,165,station*1.8,(width-station)*1.8),left=station-door/2
      let glass=''
      for(const [start,end] of [[0,left],[left+door,width]]){
        if(end-start<40)continue
        const nBays=Math.max(1,Math.round((end-start)/215)),span=(end-start)/nBays
        for(let j=0;j<nBays;j++)glass+=box(start+j*span+span*.1,-base*.70,span*.82,base*.62)
      }
      body+=draw(box(0,-base,width,base),'#525f60')+draw(glass,'#b3c5c5')
      body+=draw(box(left,-base*.71,door,base*.71),'#263e41')
      if(detail&&door>30)body+=draw(box(left+13,-base*.65,door-26,base*.52),detailInfo.corridor?'#13292a':'#789596')+
        draw(box(station-4,-base*.69,8,base*.69),'#d3ddd9')
      body+=draw(box(0,-base*.94,width,base*.18),selected?'#ffe300':'#e4e3d9')+
        draw(box(0,-base*.76,width,base*.055),'#35494a')
    }else{
      body+=draw(box(0,-base*.15,width,base*.15),'#aeb7b4')
      if(i===2&&b.serviceCm){
        const station=len(a,b.serviceCm),door=Math.min(128,station*1.8,(width-station)*1.8)
        body+=draw(box(station-door*.5,-base*.72,door,base*.72),detailInfo.corridor?'#203737':'#627a7a')
      }
    }
    if(selected)body+=draw(box(0,-height,width,26),'#ffe300')
  }
  return group(matrix([dx/width,dy/width],[0,1],p)+' data-face="'+(front?'street':side?'side':'rear')+'" data-material="'+
    attr(detailInfo.fallback?'white':detailInfo.facade||'auto')+'"',body)
}

function roof(b,project,h,px,selected,highlight,seam){
  const [a,c,,d]=b.footprintCm,w=len(a,c),depth=len(a,d)
  const p=project(a,h),q=project(c,h),r=project(d,h)
  const x=[(q[0]-p[0])/w,(q[1]-p[1])/w],y=[(r[0]-p[0])/depth,(r[1]-p[1])/depth]
  const trim=Math.min(35,w*.06,depth*.06),edge=selected?'#262b2b':'#788686'
  const info=b.detail||{},joined=!!seam,plain=info.fallback
  // 共墙侧只填充屋面。两栋仍保留各自的命中区域，选中时单独标出轮廓。
  const border=inset=>{
    const l=seam===3?-1:inset,r=seam===1?w+1:w-inset
    const pts=[[l,inset],[r,inset],[r,depth-inset],[l,depth-inset]]
    return seam===1?path([...pts.slice(2),...pts.slice(0,2)]):seam===3?path(pts):polygon(pts)
  }
  let body=draw(border(0),selected?'#fff4aa':highlight?'#efd678':'#fafaf5',joined?'#306760':edge,selected?2:1,fixed)
  if(Math.min(w,depth)>px*12){
    body+=draw(border(trim),selected?'#fff8c8':highlight?'#fcf8e7':joined?'#d6e5df':plain?'#ffffff':'#e9ece8','#b6bfba',.75,fixed)
    const vent=Math.min(w*.31,300),tall=Math.min(depth*.25,240),u=w-trim*2-vent,v=depth-trim*2-tall
    if(!plain&&['auto','equipment'].includes(info.roof||'auto')){
      const equipment=info.roof==='equipment'
      body+=draw(box(u+trim*.45,v-trim*.45,vent,tall),'#b5bfb9')
      body+=draw(box(u,v,vent,tall),equipment?'#aac1c2':'#f8f9f6',equipment?'#31484b':'#a1aea9',.75,fixed)
      if(equipment&&w>px*24){
        for(const z of [.25,.75])body+='<circle cx="'+n(u+z*vent)+'" cy="'+n(v+tall*.5)+'" r="'+n(vent*.16)+'" fill="#3f5556"/>'
      }else if(w>px*42)body+=line(path([[u+vent*.2,v+tall*.33],[u+vent*.8,v+tall*.33]])+
        path([[u+vent*.2,v+tall*.66],[u+vent*.8,v+tall*.66]]),'#acb8b6',.8,fixed)
    }
    const color=materials[info.facade]?.[0]
    if(!plain)body+=draw(box(trim*1.2,trim*1.2,w-trim*2.4,trim*.85),selected?'#273b3c':color||'#99aaaa')
  }
  if(selected)body+=line(box(0,0,w,depth),'#ffe300',1.7,fixed)
  return group(matrix(x,y,p)+' data-roof="'+attr(info.roof||'auto')+'" data-roof-group="'+attr(info.roofGroup)+'"',body)
}

function building(b,project,px,selected,highlight,seam){
  const pts=b.footprintCm,[a,c,,d]=pts
  const h=b.heightCm??b.floors*330,z=b.zCm??0
  const elev=project===mass
  let body=''
  if(elev)for(let i=0;i<4;i++)body+=facade(b,i,h,px,selected,seam)
  body+=roof(b,project,h+z,px,selected,highlight,seam)
  const width=Math.min(len(a,c),len(a,d))/px
  if(!elev&&!(selected&&b.detail)&&(width>=26||selected&&width>=19)){
    const label=b.detail?.p1&&width>=44?'P1 · '+b.floors+'F':selected&&width>=68?b.floors+'F · '+n(h/100)+' m':b.floors+'F'
    body+=text(project(center(pts),h+z),label,Math.min(12,width*.42)*px,'#2d4043',
      'paint-order="stroke" stroke="'+(selected?'#fff8c8':'#e9ece8')+'" stroke-width="'+2*px+'"')
  }
  return group('data-building-id="'+attr(b.id)+'" data-parcel-id="'+attr(b.parcelId)+
    '" data-owner-block="'+attr(b.blockId)+'" data-selected="'+selected+'" data-floors="'+b.floors+
    '" data-height-cm="'+n(h)+'" data-p1="'+!!b.detail?.p1+'" data-fallback="'+!!b.detail?.fallback+'"',body)
}

function heightTag(b,px){
  const p=mass(center(b.footprintCm),b.heightCm+(b.zCm??0))
  const tip=[p[0],p[1]-25*px]
  const label=b.floors+' 层 · '+n(b.heightCm/100)+' m'
  const w=px*55
  return group('data-scene-layer="labels" data-height-label="" pointer-events="none"',
    line(path([p,tip]),'#2d3535',1.5*px)+draw(box(tip[0]-w,tip[1]-12*px,2*w,24*px),'#222727','#ffe300',1.4*px)+
    text(tip,label,12*px,'#ffe300'))
}

// 先画底图，再铺装和投影，最后按由北向南、由东向西的顺序叠放建筑。
export function blockLayer(model,px){
  const g=model.data?.geometry,frontage=g?.frontage||{}
  if(!g?.blocks?.length||model.overlay?.roads||(!model.planning&&!frontage.parcels?.length&&!frontage.buildings?.length))return null
  const project=model.mass?mass:plan
  const base=ground(model,px,g,frontage,project)
  let shadows='',entries='',buildings='',tag=''
  const order=(frontage.buildings||[]).map(b=>{
    const [x,y]=center(b.footprintCm)
    return {b,depth:y+.36*x}
  }).sort((a,b)=>b.depth-a.depth)
  const roofs=new Map(),seams=new Map()
  for(const {b} of order){
    const key=b.detail?.roofGroup
    if(!key)continue
    const other=roofs.get(key)
    if(!other){roofs.set(key,b);continue}
    const left=len(b.footprintCm[1],other.footprintCm[0])<=2
    seams.set(b.id,left?1:3)
    seams.set(other.id,left?3:1)
  }
  for(const {b} of order){
    const selected=b.parcelId===model.lotId||b.id===model.lotId
    const h=b.heightCm??b.floors*330,z=b.zCm??0
    const shadow=b.footprintCm.map(([x,y])=>project([x+.17*h,y-.1*h],z))
    shadows+=polygon(shadow)
    entries+=approach(b,project,px,selected)
    buildings+=building(b,project,px,selected,model.mass&&model.blockId===b.blockId&&!model.lotId,seams.get(b.id))
    if(selected&&model.mass)tag=heightTag(b,px)
  }
  return {
    ground:layer(base,model,'blockGround'),
    above:layer(draw(shadows,'#243d3926','none',1,'pointer-events="none" data-scene-layer="shadows"')+entries+buildings+tag,model,'blockBuildings')
  }
}
