// 详图使用本地纸面坐标，路线叠图使用工程厘米。所有图元仅读取已计算的结果。
const ink='#1c292a', soft='#506563', rule='#9aa9a6', paper='#fafbf8', yellow='#ffe300'
const green='#106a60', blue='#0c60a1', orange='#bb4b1d', red='#ad3d29'
const glass='#d4e3e4', wall='#e5e8df', mono='var(--mono,monospace)'
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const n=x=>Math.round(x*100)/100
const m=cm=>n(cm/100)+' m'
const length=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
const path=pts=>pts.length?'M'+pts.map(([x,y])=>n(x)+','+n(y)).join('L'):''
const group=(attrs,s)=>`<g ${attrs}>${s}</g>`
const translate=(x,y)=>`transform="translate(${n(x)} ${n(y)})"`
const rect=(x,y,w,h,fill,stroke='none',sw=1,extra='')=>w<=0||h<=0?'':`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}" ${extra}/>`
const mark=(x,y,r,fill,stroke='none',sw=1)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}"/>`
const shape=(d,fill='none',stroke='none',sw=1,extra='')=>d?`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}" ${extra}/>`:''
const line=(x,y,X,Y,color=rule,sw=1,extra='')=>shape(path([[x,y],[X,Y]]),'none',color,sw,extra)
const txt=(x,y,s,size=17,color=ink,align='middle',weight=500,extra='')=>`<text x="${n(x)}" y="${n(y)}" fill="${color}" font-size="${size}" text-anchor="${align}" font-weight="${weight}" ${extra}>${esc(s)}</text>`
const dash='stroke-dasharray="6 5"'
const dataFont=`font-family="${mono}"`
const halo=`paint-order="stroke" stroke="${paper}" stroke-width="5" stroke-linejoin="round"`

function dimension(x,y,span,title,vertical=false){
 if(span<3)return ''
 let out=line(0,0,span,0,soft,1.2)
 for(const i of [0,span])out+=line(i,-6,i,6,soft)+line(i-4,4,i+4,-4,ink,1.9)
 out+=txt(span/2,-8,title,17,ink,'middle',600,halo+' '+dataFont)
 return group(`transform="translate(${n(x)} ${n(y)}) rotate(${vertical?-90:0})"`,out)
}
function reference(y,x,end,text){
 return line(x,y,end,y,rule,1,dash)+shape(`M${n(end-16)} ${n(y-8)}h16l-8 8Z`,ink)+
  txt(end+6,y+5,text,16,ink,'start',600,dataFont+' '+halo)
}
function scaleBar(k){
 const d=[10,20,50,100,200,500,1000,2000,5000].filter(cm=>cm*k<=142).at(-1)||10
 const width=d*k,x=963-width
 let out=rect(x,591,width,7,'white',ink,1.2)
 for(let i=0;i<4;i+=2)out+=rect(x+i*width/4,591,width/4,7,ink)
 return out+txt(x,619,'0',15,soft,'start',500,dataFont)+txt(964,619,m(d),15,ink,'end',600,dataFont)
}
const defs=`<defs>
 <pattern id="rfGrid" width="20" height="20" patternUnits="userSpaceOnUse">
  <path d="M20 0H0V20" fill="none" stroke="#d8dfdb" stroke-width=".9"/>
 </pattern>
 <pattern id="rfSection" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
  <rect width="7" height="7" fill="#e8e7dc"/><path d="M1 0V7" stroke="#97a4a0" stroke-width="1.1"/>
 </pattern>
 <pattern id="rfRoof" width="10" height="10" patternUnits="userSpaceOnUse">
  <rect width="10" height="10" fill="#bbc8c3"/><path d="M1 0V10" stroke="#6c8481" stroke-width="1.1"/>
 </pattern>
</defs>`
function sheet(view,code,title,caption,body,k,legend,notes,comparing){
 const width=Math.min(465,caption.length*12+40)
 let top=shape('M31 20H95V46L85 56H31Z',yellow)+txt(63,45,code,19,ink,'middle',700,dataFont)
 top+=txt(111,47,title,25,ink,'start',700)
 if(comparing)top+=rect(955-width-108,22,104,33,ink)+txt(955-width-56,45,'原方案',17,yellow,'middle',700)
 top+=txt(966,44,caption,18,soft,'end',600)+line(31,72,968,72,ink,1.6)
 let foot=line(31,572,968,572,ink,1.6)
 let left=34
 for(const [label,color] of legend){
  foot+=rect(left,586,13,13,color,ink,.65)+txt(left+21,599,label,16,ink,'start',600)
  left+=label.length*16+50
 }
 foot+=txt(33,623,notes,15,soft,'start')+scaleBar(k)
 return group(`id="refineSheet" data-detail="${esc(view)}"`,defs+rect(0,0,1000,640,paper)+
  rect(31,73,937,498,'url(#rfGrid)','none',1,'opacity=".68"')+top+body+foot)
}

const routeColor={walk:blue,service:orange}
const routeName={walk:'步行',service:'后勤'}
const signs={walk:'入',service:'勤'}
function pin(p,color,label,r=10){
 return group(translate(...p),mark(0,0,r+2.2,'white',ink,.7)+mark(0,0,r,color)+
  txt(0,4.2,label,11,color===yellow?ink:'white','middle',700))
}
function routePath(points,mode,both){
 if(points.length<2)return ''
 const color=routeColor[mode],d=path(points),heavy=mode==='walk'&&both
 const style='stroke-linejoin="round" stroke-linecap="round"'+(mode==='service'?' stroke-dasharray="9 6"':'')
 let out=shape(d,'none','#fff',heavy?8:6,style)+shape(d,'none',color,heavy?5.8:3.3,style)
 let travel=0
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],span=length(a,b)
  travel+=span
  if(span<34||travel<64)continue
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI
  out+=group(`transform="translate(${n((a[0]+b[0])/2)} ${n((a[1]+b[1])/2)}) rotate(${n(angle)})"`,
   shape('M-6 -5L6 0L-6 5L-3 0Z',color,'white',1.3))
  travel=0
 }
 return out
}
function statusText(row){
 if(!row||!row.reachable)return '未连通'
 const distance=row.lengthM??(row.lengthCm/100)
 return (Number.isFinite(distance)?n(distance)+' m':'已连通')+(row.overLimit?' · 超限':'')
}
// 在四个候选角中挑选与路线交叠最少的位置，避开起点、门和比例尺。
function legendAnchor([x,y,w,h],height,lines){
 const positions=[[x+12,y+12],[x+w-200,y+12],[x+12,y+h-height-12],[x+w-200,y+h-height-48]]
 const score=([left,top])=>{
  const a=left-13,b=top-13,c=left+201,d=top+height+13
  let cost=0
  for(const points of lines){
   for(let i=0;i<points.length;i++){
    const [u,v]=points[i]
    if(u>a&&u<c&&v>b&&v<d)cost+=(i===0||i===points.length-1)?20:2
    if(!i)continue
    const [p,q]=points[i-1]
    if(Math.min(u,p)>c||Math.max(u,p)<a||Math.min(v,q)>d||Math.max(v,q)<b)continue
    const side=(X,Y)=>(X-u)*(q-v)-(Y-v)*(p-u)
    const signs=[side(a,b),side(a,d),side(c,b),side(c,d)]
    if(Math.min(...signs)<=0&&Math.max(...signs)>=0)cost++
   }
  }
  return cost
 }
 return positions.map(p=>[p,score(p)]).sort((a,b)=>a[1]-b[1])[0][0]
}
function routeKey(v,modes,routes,lines){
 const size=modes.length*24+32
 let out=rect(0,0,188,size,'#ffffffef','#a9b2b1')+rect(0,0,4,size,yellow)
 for(const [i,mode] of modes.entries()){
  const row=routes.find(r=>r.mode===mode),y=17+24*i
  const failed=!row?.reachable||row.overLimit
  out+=line(14,y,44,y,routeColor[mode],3.5,mode==='service'?'stroke-dasharray="7 4"':'')+
    txt(52,y+4,routeName[mode],12,ink,'start',650)+txt(177,y+4,statusText(row),12,failed?red:ink,'end',600,dataFont)
 }
 out+=line(13,size-23,176,size-23,'#d6dfdd')+mark(17,size-11,4,red)+txt(27,size-7,'需检查',11,soft,'start')+
  line(98,size-11,123,size-11,green,2.4,'stroke-dasharray="4 3"')+txt(133,size-7,'穿廊',11,soft,'start')
 return group(translate(...legendAnchor(v,size,lines)),out)
}

// 只绘制求解器实际返回的折线。不可达时保留门位、起点和原因，不补直连线。
export function refineOverlay({building,inspection,route='both',geometry,comparison=false,px=12.5,viewBox}){
 if(!inspection||!building)return ''
 const k=px*.08,screen=([x,y])=>[(68+x*.08)/k,(450-y*.08)/k]
 const v=(viewBox||[0,0,1000,640]).map(t=>t/k)
 const modes=route==='both'?['walk','service']:[route]
 const rows=inspection.routes.filter(r=>r.buildingId===building.id&&modes.includes(r.mode))
 const block=inspection.blocks.find(b=>b.blockId===building.blockId)
 let out='',ends=''
 const issues=new Set((inspection.issues||[]).map(q=>q.buildingId))
 const anchor=b=>b.serviceCm||b.detail?.serviceDoorCm
 const modesFor=b=>modes.map(key=>[key,key==='walk'?b.doorCm:anchor(b)])
 for(const b of geometry?.frontage?.buildings||[]){
  if(b===building||b.id===building.id)continue
  const [a,c,d]=b.footprintCm
  const w=length(a,c)/px
  if(w>=17){
   for(const [kind,p] of modesFor(b))if(p)out+=mark(...screen(p),2.7,routeColor[kind],'white',1)
  }
  if(issues.has(b.id)&&w>=10)out+=pin(screen([(a[0]+d[0])/2,(a[1]+d[1])/2]),red,'!',6.6)
 }
 for(const c of inspection.corridors||[]){
  if(c.mode==='closed'||(!modes.includes(c.mode)&&c.mode!=='both')||!c.pointsCm?.length||c.blockId!==building.blockId)continue
  const d=path(c.pointsCm.map(screen))
  out+=group(`data-corridor-id="${esc(c.buildingId)}"`,shape(d,'none','#ffffffcd',7)+
   shape(d,'none',green,3,'stroke-dasharray="5 4"'))
 }
 const starts=[],lines=[]
 for(const [mode,door] of modesFor(building)){
  const row=rows.find(r=>r.mode===mode),points=(row?.pointsCm||[]).map(screen)
  const actualStart=row?.reachable&&points.length?points[0]:block?.startCm?screen(block.startCm):null
  if(actualStart&&!starts.some(a=>length(a,actualStart)<8))starts.push(actualStart)
  if(points.length)lines.push(points)
  else if(door)lines.push([screen(door)])
  const d=`data-route="${esc(mode)}" data-reachable="${!!row?.reachable}" data-over-limit="${!!row?.overLimit}"`
  out+=group(d,'<title>'+esc(row?.reason||statusText(row))+'</title>'+(row?.reachable?routePath(points,mode,modes.length===2):''))
  if(door){
   const p=screen(door)
   const color=!row?.reachable?red:routeColor[mode]
   const badge=row?.overLimit?pin([p[0]+10,p[1]-10],red,'!',6.5):''
   ends+=group(`data-entry-kind="${mode}"`,pin(p,color,signs[mode])+badge)
  }
 }
 for(const p of starts)ends+=group('data-route-start=""',pin(p,yellow,'起',10))
 return group(`id="refineOverlay" data-comparing="${comparison}" transform="scale(${k})" pointer-events="none"`,
  out+ends+routeKey(v,modes,rows,lines))
}

const palette={
 auto:['白模','#f9faf6','#7b8a85'],brick:['砖墙','#b67860','#794c3d'],
 stone:['石材','#e3dccb','#958766'],modern:['玻璃幕墙','#cee0df','#466564']
}
const roofName={auto:'默认屋顶',flat:'平屋顶',equipment:'设备屋顶',joined:'合并屋顶'}
const usage={none:'空壳',shop:'商店',office:'办公',residential:'住宅'}
const along=(a,b,p)=>((b[0]-a[0])*(p[0]-a[0])+(b[1]-a[1])*(p[1]-a[1]))/length(a,b)
function measurements(b){
 const [a,c,,d]=b.footprintCm,opts=b.detail||{}
 const w=length(a,c),depth=length(a,d),h=b.heightCm,levels=b.floors
 const project=p=>[along(a,c,p),along(a,d,p)]
 const door=b.doorCm?project(b.doorCm)[0]:w*.5
 const service=b.serviceCm||opts.serviceDoorCm
 return {w,depth,h,levels,step:h/levels,door,service:service?project(service)[0]:null,
  project,opts,style:opts.fallback?'auto':opts.facade||'auto',bays:opts.bays||Math.max(1,Math.round(w/285)),
  setback:b.doorCm&&b.streetCm?length(b.doorCm,b.streetCm):0}
}
function datum(x,y,size){
 return group(`transform="translate(${n(x)} ${n(y)}) scale(${size/175})"`,
  mark(1,-162,12,ink)+shape('M-6 -148Q-15 -145 -14 -123L-16 -85H-11L-6 -120L-8 -74L-10 -3L-3 0L1 -68L9 -4L17 0L13 -74L10 -121L16 -88H21L17 -127Q15 -144 6 -148Z',ink))
}
function roofTop(x,y,w,k,opts){
 const cap=Math.min(10,19*k),rH=105*k
 let out=rect(x-k*9,y-cap,w+18*k,cap,ink)
 if(opts.roof==='equipment'){
  const l=x+w*.54,span=Math.min(270*k,w*.35)
  out+=rect(l,y-cap-rH,span,rH,wall,ink,1.25)
  for(let i=1;i<5;i++)out+=line(l+span*.1,y-cap-rH*i/5,l+span*.9,y-cap-rH*i/5,soft,1)
 }else if(opts.roof==='joined')out+=rect(x,y-cap,w,cap,green)
 return out
}
function levelMarks(x,y,w,k,model){
 const {h,levels,step}=model,H=h*k
 let out=dimension(x-33,y,H,m(h),true)
 for(let i=0;i<=levels;i++){
  if(i>0&&i<levels&&step*k<36&&i%2===1)continue
  const j=y-i*step*k
  const caption=i===levels?'屋面 ':String(i+1).padStart(2,'0')+'F '
  out+=reference(j,x+w+7,x+w+49,caption+(i?'+'+(i*step/100).toFixed(2):'±0.00'))
 }
 return out
}
function facadeView(b,t,compare){
 const {w,h,levels,step,door,opts,bays,style}=t
 const [name,tone,edge]=palette[style]||palette.auto
 const k=Math.min(610/w,358/(h+(opts.roof==='equipment'?105:0)))
 const W=w*k,H=h*k,layer=step*k,x=453-W/2,y=318+H/2,top=y-H
 const frame=Math.max(1,7*k),bay=W/bays
 let out=rect(x+9,top+9,W,H,'#d1d9d455')+rect(x,top,W,H,tone,edge,1.7)
 if(opts.fallback){
  out+=dimension(x,y+39,W,'面宽 '+m(w))+levelMarks(x,y,W,k,t)
  return sheet('facade','A-02','临街立面','缺件 · 保留白模',out,k,[['楼体轮廓',tone]],
   '指定的立面构件不可用，待重新选择。',compare)
 }
 if(style==='brick'||style==='stone'){
  const course=style==='brick'?Math.max(4,k*15):Math.max(10,k*54),module=course*(style==='brick'?2.5:2.2)
  let d=''
  for(let row=0;row*course<H;row++){
   const y1=top+row*course
   d+=path([[x,y1],[x+W,y1]])
   for(let i=module*(row%2 ? .5 : 1);i<W;i+=module)d+=path([[x+i,y1],[x+i,Math.min(y,y1+course)]])
  }
  out+=shape(d,'none',edge,.6,'opacity=".42"')
 }
 for(let i=1;i<levels;i++){
  const j=y-(i+1)*layer
  const modern=style==='modern',gutter=bay*(modern ? .05 : .18),win=bay-2*gutter
  const head=layer*(modern ? .1 : .19),tall=layer*(modern ? .75 : .54)
  let row=rect(x,j+layer-frame,W,frame,edge)
  for(let a=0;a<bays;a++){
   const l=x+a*bay+gutter,u=j+head
   row+=group(`data-bay="${a+1}"`,rect(l,u,win,tall,glass,ink,1.25)+
    rect(l+frame*.65,u+frame*.65,.36*win,tall-1.3*frame,'#a4bebb')+
    line(l+win*.45,u,l+win*.45,u+tall,edge,1.4)+line(l,u+.26*tall,l+win,u+.26*tall,edge,1)+
    rect(l-frame,u+tall,win+2*frame,frame,modern?edge:'#ecece1',edge,.65))
  }
  out+=group(`data-floor="${i+1}"`,row)
 }
 const base=y-layer,entry=x+door*k,doorW=Math.min(W*.34,165*k,door*1.7*k,(w-door)*1.7*k)
 let lower=rect(x,base,W,layer,'#354748',ink,1.5)
 for(const [left,right] of [[x,entry-doorW/2],[entry+doorW/2,x+W]]){
  const panels=Math.max(1,Math.round((right-left)/(k*190)))
  const span=(right-left)/panels
  for(let j=0;j<panels;j++){
   const l=left+j*span+frame*.8
   lower+=rect(l,base+.28*layer,span-1.6*frame,.65*layer,'#b5ced0')+
    line(l,base+layer*.47,l+span-1.6*frame,base+layer*.47,soft,1.25)
  }
 }
 const dh=layer*.71
 lower+=rect(entry-doorW*.5,y-dh,doorW,dh,'#758f92',ink,2)+line(entry,y-dh,entry,y,ink,2)
 lower+=rect(x-frame,base+frame,W+frame*2,layer*.16,tone,edge,1.2)+rect(x,base+frame+layer*.16,W,frame,ink)
 out+=group('data-floor="1"',lower)+roofTop(x,top,W,k,opts)
 out+=line(x-107,y,x+W+147,y,ink,2)+datum(x-84,y,170*k)
 out+=line(x,y+6,x,y+44)+line(x+W,y+6,x+W,y+44)+dimension(x,y+39,W,'面宽 '+m(w))
 out+=levelMarks(x,y,W,k,t)
 out+=shape(`M${n(entry)} ${n(y+4)}l-6 9h12Z`,yellow,ink,.95)
 const caption=`${name}　${bays} 开间　${levels} 层　${roofName[opts.roof||'auto']}`
 return sheet('facade','A-02','临街立面',caption,out,k,[['外墙',tone],['玻璃',glass],['主入口',yellow]],
  '按临街边展开，标高相对首层地面。门窗与设备为立面示意。',compare)
}

function sectionView(b,t,lot,road,compare){
 const {depth,h,step,levels,setback,opts}=t
 const walk=road?.walkCm??0,track=road?.bikeCm??0,street=road?.widthCm??0
 const yard=Math.max(0,(lot?.depthCm??0)-depth-setback)
 const rightOfWay=street+2*(walk+track),span=rightOfWay+setback+depth+yard
 const k=Math.min(792/span,352/(h+(opts.roof==='equipment'?105:0)))
 const base=319+h*k/2,left=470-span*k/2,edge=left+rightOfWay*k,right=left+span*k
 const x=edge+setback*k,W=depth*k,H=h*k,top=base-H,layer=step*k
 let out=rect(left,base,right-left,18,'url(#rfSection)',soft,1)
 const bands=[[walk,'步道','#d6dbd0'],[track,'骑行','#d2a48e'],[street,'车道','#627174'],
  [track,'骑行','#d2a48e'],[walk,'步道','#d6dbd0'],[setback,'退界','#ddd2b9'],[depth,'楼体',ink],[yard,'后院','#a1b899']]
 let cursor=left
 for(const [cm,label,color] of bands){
  if(cm<=0)continue
  const width=cm*k
  out+=rect(cursor,base-3,width,6,color,ink,.65)
  out+=line(cursor,base+18,cursor,base+43)
  if(width>=49)out+=txt(cursor+width/2,base+37,label,15,ink,'middle',600,halo)
  cursor+=width
 }
 out+=line(right,base+18,right,base+43)
 if(street){
  const mid=(edge+left)*.5
  out+=line(mid,base-97,mid,base-3,soft,1.3,dash)+txt(mid,base-104,'道路中线',16,soft,'middle',600,halo)
  if(street>=520){
   const carX=mid-street*.25*k
   out+=group(`transform="translate(${n(carX)} ${n(base-3)}) scale(${k})"`,
    rect(-78,-36,22,36,ink)+rect(56,-36,22,36,ink)+
    shape('M-90 -29V-77L-73 -91L-54 -136Q0 -149 54 -136L73 -91L90 -77V-29Z','#dee5e3',ink,5)+
    shape('M-60 -91L-47 -128Q0 -137 47 -128L60 -91Z','#9eb5b7',ink,2.5)+rect(-35,-54,70,17,soft))
  }
  if(walk>80)out+=datum(edge-walk*k*.5,base-3,170*k)
  if(rightOfWay*k>100)out+=dimension(left,base+64,rightOfWay*k,'道路 '+m(rightOfWay))
 }
 const thick=Math.max(3,18*k)
 out+=rect(x,top,W,H,'#f4f2e9',ink,1.8)
 for(let i=0;i<levels;i++){
  const floor=base-i*layer,ceiling=floor-layer
  let body=rect(x,ceiling,W,thick,ink)+rect(x,ceiling,thick,layer,ink)+rect(x+W-thick,ceiling,thick,layer,ink)
  for(const side of [0,1]){
   const opening=i===0&&(!side||t.service!=null)
   const gl=side?x+W-thick:x
   const low=opening?floor:floor-layer*.28
   body+=rect(gl,ceiling+layer*.24,thick,low-ceiling-layer*.24,glass,green,.9)
  }
  if(W>4*layer*.4){
   const j=x+W*.62,chairW=Math.min(160*k,W*.23)
   body+=rect(j,floor-78*k,chairW,7*k,soft)+line(j+3*k,floor-71*k,j+3*k,floor,soft,1.4)+
    line(j+chairW-3*k,floor-71*k,j+chairW-3*k,floor,soft,1.4)
  }
  if(i===0)body+=datum(x+Math.min(W*.28,200*k),floor,172*k)
  if(layer>42&&W>100)body+=txt(x+W*.5,ceiling+layer*.52,i?i+1+'F':'首层',15,soft,'middle',600)
  out+=group(`data-floor="${i+1}"`,body)
 }
 out+=roofTop(x,top,W,k,opts)+rect(x,base-2,W,9,ink)
 out+=line(x-26,top,x,top)+line(x-26,base,x,base)
 out+=levelMarks(x,base,W,k,t)+dimension(x,base+64,W,m(depth))
 return sheet('section','A-01','街道横剖面',`${levels} 层　层高 ${m(step)}　建筑高度 ${m(h)}`,out,k,
  [['剖切楼板',ink],['人行道','#d6dbd0'],['骑行带','#d2a48e'],['后院','#a1b899']],
  `退界 ${m(setback)}　进深 ${m(depth)}　余院 ${m(yard)}　人物与车辆为尺度参照。`,compare)
}

const rooms={
 shop:[['营业厅'],['仓储','备餐']],office:[['开放办公'],['会议室','资料室']],
 residential:[['起居室','餐厨'],['卧室','卫浴']],none:[['未分隔'],[]]
}
function furniture(name,x,y,w,h){
 if(w<62||h<48)return ''
 const color='#839b99',fill='#ffffffb5'
 const box=(u,v,width,height)=>rect(x+u*w,y+v*h,width*w,height*h,fill,color,1.1)
 const table=(u,v)=>box(u,v,.22,.16)+box(u+.077,v+.18,.07,.065)
 switch(name){
  case '卧室':return box(.07,.11,.35,.76)+box(.1,.16,.13,.13)+box(.26,.16,.13,.13)+box(.07,.34,.35,.53)+box(.75,.1,.18,.79)
  case '卫浴':return box(.08,.11,.84,.26)+box(.1,.17,.19,.14)+box(.71,.52,.21,.37)+line(x+.71*w,y+.52*h,x+.92*w,y+.89*h,color)
  case '开放办公':return table(.11,.12)+table(.11,.55)+table(.67,.12)+table(.67,.55)
  case '会议室':return box(.15,.29,.7,.42)+[.2,.45,.7].map(u=>box(u,.1,.1,.15)+box(u,.75,.1,.15)).join('')
  case '起居室':return box(.08,.21,.18,.52)+box(.11,.23,.15,.21)+box(.11,.46,.15,.24)+box(.32,.3,.22,.35)+box(.8,.27,.1,.43)
  case '餐厨':return box(.68,.1,.22,.8)+box(.1,.1,.58,.15)+box(.18,.35,.38,.3)
  case '营业厅':return box(.06,.15,.2,.1)+box(.74,.15,.2,.1)+box(.06,.36,.2,.1)+box(.74,.36,.2,.1)+box(.08,.72,.33,.13)
  case '仓储':case '资料室':return [.12,.38,.64].map(v=>box(.1,v,.8,.15)).join('')
  case '备餐':return box(.12,.12,.77,.25)+box(.66,.37,.23,.53)+box(.18,.47,.31,.23)
  default:return ''
 }
}
function doorSymbol(x,y,width,back,thick){
 const r=width/2,dir=back?1:-1
 const d=`M${n(-r)} 0V${n(dir*r)}A${r} ${r} 0 0 ${back?0:1} 0 0A${r} ${r} 0 0 ${back?0:1} ${r} ${n(dir*r)}V0`
 return group(translate(x,y),rect(-r,-thick/2-1,width,thick+2,paper)+shape(d,'none',ink,1.3))
}
function roomView(b,t,inspection,compare){
 const {w,depth,door,service,opts,project}=t,mode=opts.interior||'none'
 const k=Math.min(712/w,362/depth),W=w*k,H=depth*k,x=500-W/2,y=316-H/2
 const shell=Math.max(3,Math.min(11,18*k))
 const parts=rooms[mode],front=parts[0],rear=parts[1]
 let out=rect(x+8,y+8,W,H,'#85938c21')
 const labels=[]
 for(const [i,row] of [front,rear].entries()){
  const top=i?y:y+(rear.length ? .35*H : 0),height=i ? .35*H : rear.length ? .65*H : H
  for(let j=0;j<row.length;j++){
   const ratio=row.length===1?1:i ? .55 : .65
   const width=W*(j?1-ratio:ratio),left=x+(j?ratio*W:0)
   const title=row[j],fill=mode==='none'?paper:i?'#dfe8e3':j?'#f0eadc':'#f5f1e7'
   const room=rect(left,top,width,height,fill)+furniture(title,left,top,width,height)
   out+=group(`data-room="${title}"`,room)
   const size=Math.max(12,Math.min(19,(width-9)/title.length))
   let center=left+width/2
   const gap=center-(x+door*k)
   if(opts.corridor&&Math.abs(gap)<title.length*size*.5+12&&width>title.length*size*2+18)
    center+=width*(gap>=0 ? .25 : -.25)
   if(width>42)labels.push(txt(center,top+height*.53,title,size,ink,'middle',600,halo))
  }
 }
 if(rear.length){
  const partition=y+H*.35
  out+=line(x+W*.55,y,x+W*.55,partition,ink,shell*.6)+line(x,partition,x+W,partition,ink,shell*.6)
  for(const cut of [.35,.75])out+=doorSymbol(x+W*cut,partition,Math.min(110*k,W*.19),false,shell*.65)
  if(front.length===2){
   const l=x+W*.65
   out+=line(l,partition,l,y+H,ink,shell*.6)+line(l,y+H*.53,l,y+H*.53+Math.min(92*k,H*.2),paper,shell*.61)
  }
 }
 out+=rect(x,y,W,H,'none',ink,shell)
 if(W>70){
  for(const v of [y,y+H])for(const a of [.09,.73]){
   out+=rect(x+W*a,v-shell*.45,W*.18,shell*.9,glass,green,.85)+line(x+W*a,v,x+W*(a+.18),v,green,1)
  }
 }
 const entry=x+door*k,exit=x+service*k
 const doorWidth=(offset,max)=>Math.min(max*k,W*.3,1.62*k*Math.min(offset,w-offset))
 out+=doorSymbol(entry,y+H,doorWidth(door,165),false,shell)
 if(service!=null)out+=doorSymbol(exit,y,doorWidth(service,120),true,shell)
 for(const c of inspection?.corridors||[])if(c.mode!=='closed'&&c.buildingId===b.id&&c.pointsCm?.length){
  const d=path(c.pointsCm.map(p=>{const [a,z]=project(p);return [x+a*k,y+H-z*k]}))
  const width=Math.min(17,doorWidth(door,120)*.90)
  out+=group('data-interior-corridor=""',shape(d,'none','#e1efe6',width)+shape(d,'none',green,2.5,dash))
 }
 out+=labels.join('')
 out+=line(x-49,y,x-6,y)+line(x-49,y+H,x-6,y+H)+dimension(x-41,y+H,H,m(depth),true)
 out+=line(x,y+H+9,x,y+H+66)+line(x+W,y+H+9,x+W,y+H+66)+dimension(x,y+H+63,W,m(w))
 out+=shape(`M${n(entry)} ${n(y+H+6)}l-7 12h14Z`,blue)+txt(entry,y+H+33,'主入口',15,blue,'middle',600,halo)
 if(service!=null)out+=shape(`M${n(exit)} ${n(y-6)}l-7 -12h14Z`,orange)+txt(exit,y-24,'后勤门',15,orange,'middle',600,halo)
 const caption=`${usage[mode]}　首层轮廓面积 ${n(w*depth/10000)} ㎡`
 return sheet('interior','A-03','首层平面',caption,out,k,[['外墙与隔墙',ink],['主入口',blue],['后勤',orange],['穿廊',green]],
  '下方临街。隔断、家具与门扇开启方向为场景布置示意。',compare)
}

function roofView(b,t,geometry,compare){
 const {opts,project}=t,tag=opts.roofGroup,mode=opts.roof||'auto'
 const groupRows=tag?geometry.frontage.buildings.filter(row=>row.detail?.roofGroup===tag):[b]
 const polys=groupRows.map(row=>row.footprintCm.map(project)),vertices=polys.flat()
 const xmin=Math.min(...vertices.map(p=>p[0])),xmax=Math.max(...vertices.map(p=>p[0]))
 const ymin=Math.min(...vertices.map(p=>p[1])),ymax=Math.max(...vertices.map(p=>p[1]))
 const w=xmax-xmin,h=ymax-ymin,k=Math.min(730/w,368/h),W=w*k,H=h*k
 const x=500-W/2,y=314-H/2
 const point=([a,z])=>[x+(a-xmin)*k,y+H-(z-ymin)*k]
 let out=''
 const outlines=polys.map(poly=>path(poly.map(point))+'Z')
 for(const d of outlines)out+=shape(d,'#e6ebe4',ink,8)
 for(const [i,d] of outlines.entries()){
  out+=shape(d,i===0?'#e6ebe4':'#dae8e4',green,1,tag?dash:'')
 }
 if(mode==='equipment'){
  const unit=Math.min(W*.36,285*k),depth=Math.min(H*.3,208*k),l=x+W*.54,r=y+H*.14
  const radius=Math.min(unit*.19,depth*.3)
  out+=rect(l+5,r+6,unit,depth,'#20302b26')+rect(l,r,unit,depth,'url(#rfRoof)',ink,2)
  for(const u of [.28,.72])out+=mark(l+unit*u,r+depth/2,radius,paper,soft,1.8)+mark(l+unit*u,r+depth/2,radius*.36,soft)
  out+=line(l+unit,r+depth*.5,x+W+16,r+depth*.5,ink,1.3)+txt(x+W+21,r+depth*.5+6,'设备区',17,ink,'start',600,halo)
 }
 out+=line(x,y+H+7,x,y+H+45)+line(x+W,y+H+7,x+W,y+H+45)+dimension(x,y+H+40,W,m(w))
 out+=line(x-50,y,x-5,y)+line(x-50,y+H,x-5,y+H)+dimension(x-41,y+H,H,m(h),true)
 out+=txt(500,110,tag?'合并屋顶 · '+groupRows.length+' 栋共用':roofName[mode],18,ink,'middle',650,halo)
 return sheet('roof','A-04','屋顶平面',`${roofName[mode]}　屋面标高 +${m(t.h)}`,out,k,
  [['屋面','#e6ebe4'],['外缘',ink],...(mode==='equipment'?[['设备','url(#rfRoof)']]:tag?[['原楼界',green]]:[])],
  tag?'合并屋顶按共墙楼栋展开，虚线为原楼界。':'下方临街。屋面轮廓按楼体绘制，设备布置为示意。',compare)
}
export function refineDetail({view,building,geometry,inspection,comparison=false,road}){
 if(!building?.footprintCm?.length)return txt(500,320,'请先在总图选择一栋楼。',22,soft)
 const t=measurements(building)
 if(view==='section'){
  const lot=geometry?.frontage?.parcels?.find(p=>p.id===building.parcelId)
  return sectionView(building,t,lot,road,comparison)
 }
 if(view==='facade')return facadeView(building,t,comparison)
 if(view==='interior')return roomView(building,t,inspection,comparison)
 if(view==='roof')return roofView(building,t,geometry,comparison)
 return ''
}
