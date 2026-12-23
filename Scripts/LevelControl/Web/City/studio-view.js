// 单栋图纸统一采用 1000 × 640 的纸面。建筑局部空间以临街边左端为原点，右、后、上为正向，单位厘米。
const ink='#172123',muted='#526564',rule='#98a6a1',gold='#ffe000',paper='#f5f6f2',teal='#106e65',rust='#a64322'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const n=x=>Math.round(x*1000)/1000
const metres=x=>Number((x/100).toFixed(2))+' m'
const pad=x=>String(x).padStart(2,'0')
const floorName=f=>pad(f)+'F'
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
const g=(attrs,body)=>`<g ${attrs}>${body}</g>`
const translate=(x,y)=>`transform="translate(${n(x)} ${n(y)})"`
const matrix=(a,b,c,d,x,y)=>`transform="matrix(${[a,b,c,d,x,y].map(v=>Math.round(v*1e6)/1e6).join(' ')})"`
const style=(fill,color,width)=>`fill="${fill}" stroke="${color}" stroke-width="${n(width)}"`
const rect=(x,y,w,h,fill,color='none',width=1,attrs='')=>w>0&&h>0?`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${style(fill,color,width)} ${attrs}/>`:''
const circle=(x,y,r,fill,color='none',width=1)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${style(fill,color,width)}/>`
const path=(d,fill,color='none',width=1,attrs='')=>`<path d="${d}" ${style(fill,color,width)} ${attrs}/>`
const line=(x,y,u,v,c=rule,width=1,attrs='')=>path(`M${n(x)} ${n(y)}L${n(u)} ${n(v)}`,'none',c,width,attrs)
const poly=(pts,fill,color,width,attrs)=>path('M'+pts.map(p=>p.map(n).join(',')).join('L')+'Z',fill,color,width,attrs)
const text=(x,y,label,size=17,fill=ink,align='middle',weight=600,attrs='')=>`<text x="${n(x)}" y="${n(y)}" text-anchor="${align}" font-size="${size}" font-weight="${weight}" fill="${fill}" ${attrs}>${esc(label)}</text>`
const title=label=>`<title>${esc(label)}</title>`
const dash='stroke-dasharray="5 5"',mono='font-family="var(--mono,monospace)"'
const halo=`paint-order="stroke" stroke="${paper}" stroke-width="5" stroke-linejoin="round"`
const surface={
 auto:['白模','#f2f1e8','#c1c8c0','#b8bcb0'],brick:['砖墙','#c77857','#985139','#8a4e3b'],
 stone:['石材','#e3d8bd','#aaa190','#aa966f'],modern:['玻璃幕墙','#d8e4df','#95aaa9','#5b7777']
}
const roofing={auto:'默认屋顶',flat:'平屋顶',joined:'合并屋顶',equipment:'设备屋顶'}
const usage={none:'空置',shop:'商铺',office:'办公',residential:'住宅'}
export const catalog={
 ac:[140,90,90,'空调'],vent:[80,80,110,'通风机'],tank:[150,150,165,'水箱'],
 table:[140,75,75,'桌子'],bed:[160,210,58,'床'],sofa:[190,90,86,'沙发'],shelf:[110,45,180,'置物架']
}
const defs=`<defs>
 <pattern id="stGrid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#c8d0ca"/></pattern>
 <pattern id="stBrick" width="54" height="20" patternUnits="userSpaceOnUse"><path d="M0 0H54M0 10H54M0 0V10M27 10V20" fill="none" stroke="#653927" stroke-width="1.3"/><path d="M0 1H54M0 11H54" fill="none" stroke="#fdb58a"/></pattern>
 <pattern id="stStone" width="98" height="52" patternUnits="userSpaceOnUse"><path d="M98 0H0V52" fill="none" stroke="#776d59" stroke-width="3"/></pattern>
 <pattern id="stPave" width="90" height="60" patternUnits="userSpaceOnUse"><path d="M90 0H0V60" fill="none" stroke="#87918c" stroke-width="2"/></pattern>
 <pattern id="stBoard" width="128" height="34" patternUnits="userSpaceOnUse"><path d="M0 0H128M0 17H128M0 0V17M64 17V34" fill="none" stroke="#ab8757" stroke-width="1.3"/></pattern>
 <pattern id="stCut" width="8" height="8" patternTransform="rotate(35)" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#d8ded4"/><path d="M1 0V8" stroke="#71817e" stroke-width="1.25"/></pattern>
 <linearGradient id="stGlass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1e3846"/><stop offset=".46" stop-color="#547c8a"/><stop offset="1" stop-color="#96bfbd"/></linearGradient>
 <linearGradient id="stLight" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#634936"/><stop offset=".5" stop-color="#d39651"/><stop offset="1" stop-color="#ffe1a2"/></linearGradient>
 <linearGradient id="stSteel"><stop stop-color="#6d8484"/><stop offset=".28" stop-color="#dce6dd"/><stop offset=".67" stop-color="#acbdb8"/><stop offset="1" stop-color="#4e6467"/></linearGradient>
 <linearGradient id="stShade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1f292a" stop-opacity=".38"/><stop offset="1" stop-color="#1f292a" stop-opacity="0"/></linearGradient>
 <clipPath id="stClip"><rect x="24" y="68" width="952" height="510"/></clipPath>
 </defs>`
function measurements({building:b,floor,bay,propId}){
 const [a,c,,d]=b.footprintCm,w=dist(a,c),depth=dist(a,d),h=b.heightCm,levels=b.floors
 const along=(q,p)=>((q[0]-a[0])*(p[0]-a[0])+(q[1]-a[1])*(p[1]-a[1]))/dist(a,q)
 const project=p=>[along(c,p),along(d,p)]
 const opts=b.detail||{},studio=opts.studio||{}
 const props=(studio.props||[]).filter(p=>Object.hasOwn(catalog,p.kind))
 const style=opts.fallback?'auto':opts.facade||'auto'
 const use=i=>i===1?opts.interior||'none':studio.levels?.find(l=>l.floor===i)?.use||'none'
 const bays=opts.bays||Math.max(1,Math.round(w/285))
 const service=opts.serviceDoorCm||b.serviceCm
 return {b,w,depth,h,levels,step:h/levels,bays,style,project,use,studio,props,opts,
  face:surface[style]||surface.auto,roof:opts.roof||'auto',door:b.doorCm?along(c,b.doorCm):w/2,
  service:service?along(c,service):null,setback:b.doorCm&&b.streetCm?dist(b.doorCm,b.streetCm):0,
  floor:Math.min(levels,Math.max(1,floor||1)),bay:Math.min(bays,Math.max(1,bay||1)),propId}
}
function dimension(x,y,w,label,vertical=false){
 let body=line(0,0,w,0,muted,1.2)
 for(const a of [0,w])body+=line(a,-6,a,6,muted)+line(a-4,4,a+4,-4,ink,1.8)
 return g(`transform="translate(${n(x)} ${n(y)}) rotate(${vertical?-90:0})"`,body+text(w/2,-8,label,17,ink,'middle',650,halo+' '+mono))
}
const headings={studio:['01','单栋近景'],facade:['02','临街立面'],interior:['03','室内平面'],roof:['04','屋顶平面'],section:['05','街道剖面']}
function sheet({view,comparison},t,body,meta,note,k){
 const [idx,heading]=headings[view]
 let bar=path('M24 14H80V43L68 55H24Z',gold)+text(51,42,idx,22,ink,'middle',750,mono)
 bar+=text(94,44,heading,25,ink,'start',700)
 if(comparison)bar+=rect(222,19,92,32,ink)+text(268,41,'原方案',17,gold,'middle',700)
 bar+=text(969,42,meta,18,muted,'end',600)+line(24,67,976,67,ink,1.8)
 let foot=line(24,579,976,579,ink,1.8)+rect(25,599,12,12,gold,ink)+text(48,612,note,17,ink,'start')
 if(k){
  const cm=[10,20,50,100,200,500,1000,2000].filter(d=>d*k<134).at(-1)||10
  const w=cm*k,x=971-w
  foot+=rect(x,594,w,6,'white',ink)+rect(x,594,w/4,6,ink)+rect(x+w/2,594,w/4,6,ink)+
    text(x,621,'0',15,muted,'start',600,mono)+text(971,621,metres(cm),15,ink,'end',600,mono)
 }else foot+=text(971,613,metres(t.w)+' × '+metres(t.depth)+' × '+metres(t.h),17,ink,'end',650,mono)
 return g(`id="refineSheet" data-detail="${view}" data-current-floor="${t.floor}" stroke-linejoin="round"`,
  defs+rect(0,0,1000,640,paper)+rect(24,68,952,510,'url(#stGrid)')+bar+g('clip-path="url(#stClip)"',body)+foot)
}

// 近景和正立面共用墙面，局部纵坐标由屋面向下递增。
function masonry(w,h,t,side){
 const pattern=t.style==='brick'?'stBrick':t.style==='stone'?'stStone':''
 let out=rect(0,0,w,h,t.face[side?2:1],ink,3)
 if(pattern)out+=rect(0,0,w,h,`url(#${pattern})`,'none',1,'opacity=".55"')
 return out
}
function glazing(x,y,w,h,lit,wide){
 if(w<=6||h<=6)return ''
 const rim=Math.min(6,w*.08)
 let out=rect(x,y,w,h,lit?'url(#stLight)':'url(#stGlass)',ink,rim)
 out+=poly([[x+rim,y+rim],[x+w*.59,y+rim],[x+rim,y+h*.73]],'#ffffff29')
 if(wide&&w>=70)out+=rect(x+w*.48,y,w*.036,h,ink)
 if(w>240)out+=rect(x+w*.24,y,5,h,ink)+rect(x+w*.73,y,5,h,ink)
 out+=rect(x,y+h*.27,w,4,ink)+rect(x,y,w,15,'url(#stShade)')
 if(lit)out+=rect(x+w*.28,y+h*.17,w*.44,4,'#ffe4a0')
 return out
}
function windowUnit(t,i,j,span,side){
 const kind=side?'auto':t.studio.windows?.find(o=>o.floor===i&&o.bay===j)?.kind||'auto'
 const modern=t.style==='modern',balcony=kind==='balcony'
 const f=kind==='wide'? 0.88:kind==='narrow'? 0.35:side? 0.42:modern? 0.94:balcony? 0.78:.65
 const w=span*f,x=(span-w)/2,y=t.step*(modern? 0.08:.16),h=t.step*(modern? 0.78:balcony? 0.73:.55)
 let body=''
 if(kind!=='solid'){
  const lit=(i*5+j*3+(side?4:0))%8===0||(i+j*5)%11===0&&!side
  const ledge=Math.min(x*.78,14)
  body+=rect(x-ledge+7,y+11,w+ledge*2,h+20,'#18202445')
  body+=rect(x-ledge,y-ledge,w+ledge*2,h+ledge*2,modern?t.face[3]:'#f2e6cc',t.face[3],3)
  body+=glazing(x,y,w,h,lit,kind!=='narrow')
  body+=rect(x-ledge,y+h+2,w+ledge*2,10,'#f4f0dd',t.face[3],2)
  if(balcony){
   const a=span*.06,b=span*.88,c=y+h-98
   body+=rect(a+9,c+103,b,21,'#1a272a50')+rect(a-5,c+91,b+10,15,'#f2e5cf',ink,3)
   body+=rect(a,c,b,91,'#b1c4c044',ink,5)
   const rails=Math.max(2,Math.round(b/18))
   for(let v=1;v<rails;v++)body+=line(a+b*v/rails,c,a+b*v/rails,c+90,ink,3)
   body+=line(a,c-3,a+b,c-3,ink,6)
  }
 }
 if(side)return body
 const current=t.floor===i&&t.bay===j
 const labels={auto:'自动窗',solid:'实墙',balcony:'阳台',wide:'宽窗',narrow:'窄窗'}
 return g(`data-studio-floor="${i}" data-studio-bay="${j}" data-bay="${j}" data-window="${kind}" cursor="pointer"`,
  title(floorName(i)+' · 第 '+j+' 开间 · '+labels[kind])+body+
  rect(3,5,span-6,t.step-10,current?'#ffdd0018':'transparent',current?gold:'none',3,'vector-effect="non-scaling-stroke"'))
}
const doorWidth=t=>Math.min(t.w*.32,170,t.door*1.68,(t.w-t.door)*1.68)
function lowerWall(t,span,side){
 const step=t.step,door=t.door,w=doorWidth(t),top=step-228
 let body=rect(0,0,span,step,'#253333',ink,3)
 const splits=side?[[0,span]]:[[0,door-w/2],[door+w/2,span]]
 for(const [a,b] of splits){
  const count=Math.max(1,Math.round((b-a)/176)),width=(b-a)/count
  for(let i=0;i<count;i++){
   const x=a+i*width+9
   body+=glazing(x,top,width-18,196,!side&&i%3===1,false)
   if(!side&&width>80){
    body+=rect(x+8,step-61,width-34,28,'#2e3939')
    for(let j=0;j<4;j++)body+=rect(x+12+j*(width-42)/4,step-76-(j%2)*7,(width-42)/5,15+(j%2)*7,j%2?'#97805e':'#536762')
   }
  }
 }
 if(!side){
  body+=rect(door-w/2-6,top-9,w+12,237,'#121e20','#d2c7ae',5)
  body+=glazing(door-w/2+5,top,w-10,224,true,true)
  body+=rect(door-w/2,step-21,w,20,ink)+rect(door-12,step-119,6,44,'#ffe7a3')+rect(door+6,step-119,6,44,'#ffe7a3')
 }
 body+=rect(0,0,span,74,t.face[3])+rect(0,72,span,12,ink)+rect(0,84,span,36,'url(#stShade)')
 return body
}
function signage(t){
 const kind=t.studio.sign||'none',w=t.w,span=Math.min(w*.84,560),x=(w-span)/2
 const label={shop:'街角商店',office:'城市工作室',residential:'街角公寓',none:'街角小铺'}[t.use(1)]
 let body=''
 if(kind==='awning'){
  const count=Math.max(5,Math.round(w/55)),b=w/count
  body=rect(0,42,w,108,'url(#stShade)')
  for(let i=0;i<count;i++)body+=rect(i*b,13,b+1,81,i%2?'#fff5da':'#df6038')+
    rect(i*b,94,b+1,23,i%2?'#e4d8b8':'#a33d27')
  body+=line(0,12,w,12,ink,5)+line(0,95,w,95,ink,3)
 }else if(kind==='blade'){
  const x=Math.min(95,w*.18)
  body=rect(x-16,-74,15,175,ink)+rect(x-45,-67,90,160,gold,ink,8,'rx="8"')+
   text(x,-3,'街',54,ink,'middle',800)+text(x,61,'角',54,ink,'middle',800)
 }else if(kind==='board'){
  body=rect(x+7,19,span,83,'#17212366')+rect(x,0,span,82,gold,ink,6)+
   text(w/2,60,label,Math.min(55,span*.78/label.length),ink,'middle',850,'letter-spacing="5"')
  for(const end of [x+20,x+span-20])body+=circle(end,41,5,ink)
 }else{
  body=rect(x,9,span,55,'#243434',ink,4)+line(x+18,37,x+span*.4,37,'#7b8982',4)+
   line(x+span*.6,37,x+span-18,37,'#7b8982',4)+line(w*.5-13,37,w*.5+13,37,gold,5)+line(w*.5,24,w*.5,50,gold,5)
 }
 return g(`data-studio-sign="${kind}" cursor="pointer"`,title('编辑临街招牌')+body+rect(0,0,w,110,'transparent'))
}
function elevation(t,side=false,projectSign=false){
 const width=side?t.depth:t.w,rows=side?Math.max(1,Math.round(width/355)):t.bays
 const span=width/rows
 let out=masonry(width,t.h,t,side)
 if(t.opts.fallback)return out+Array.from({length:side?0:t.levels},(_,i)=>g(`data-floor="${i+1}"`,'')).join('')
 for(let i=t.levels;i>0;i--){
  const y=t.h-i*t.step
  let body=rect(0,0,width,t.step,'transparent')
  if(i===1)body+=lowerWall(t,width,side)
  else{
   body+=rect(0,t.step-18,width,18,t.face[3])+rect(0,t.step-19,width,6,'#efe7d4')+rect(0,0,width,19,'url(#stShade)')
   for(let j=0;j<rows;j++)body+=g(translate(span*j,0),windowUnit(t,i,j+1,span,side))
  }
  if(i===t.floor)body+=rect(0,t.step-8,width,8,gold,'none',1,'pointer-events="none"')
  out+=g(translate(0,y)+(side?'':` data-floor="${i}" data-studio-floor="${i}" cursor="pointer"`),body)
 }
 if(side)out+=rect(0,0,width,t.h,'#11242d33')
 else if(!projectSign)out+=g(translate(0,t.h-t.step),signage(t))
 return out+rect(0,-10,width,20,'#293737')+rect(0,-10,width,6,'#eee9dc')
}
function heightHandle(x,y,step){
 return g(`${translate(x,y)} data-studio-drag="height" data-step="${n(step)}" cursor="ns-resize"`,
  title('上下拖动改变层数')+circle(0,0,23,'transparent')+circle(0,0,16,gold,ink,2)+
  path('M-6 -4L0 -10L6 -4M0 -10V10M-6 4L0 10L6 4','none',ink,2.7))
}
function doorHandle(x,y,x0,x1){
 return g(`${translate(x,y)} data-studio-drag="door" data-x0="${n(x0)}" data-x1="${n(x1)}" cursor="ew-resize"`,
  title('左右移动主入口')+rect(-26,-23,52,48,'transparent')+line(0,-24,0,0,ink,2)+
  rect(-21,-12,42,24,gold,ink,2,'rx="6"')+path('M-7 -5L-13 0L-7 5M-13 0H13M7 -5L13 0L7 5','none',ink,2.7))
}
function floorTags(t,x,y,step,edge){
 let out=''
 for(let i=1;i<=t.levels;i++){
  const v=y-(i-.5)*step,selected=t.floor===i,h=Math.min(29,step-1)
  const label=usage[t.use(i)],small=h<23
  out+=line(x+25,v,edge,v,selected?ink:rule,selected?1.8:1,dash)+
   g(`${translate(x,v)} data-studio-floor="${i}" cursor="pointer"`,
    title('切换至 '+floorName(i)+' · '+label)+rect(-27,-h/2,54,h,selected?gold:paper,selected?ink:rule,selected?2:1,'rx="2"')+
    text(0,small?4:6,floorName(i),small?13:17,ink,'middle',700,mono)+(!small&&t.use(i)!=='none'?text(-38,5,label,15,muted,'end',600,halo):''))
 }
 return out
}

function equipment(t){
 const manual=t.props.filter(p=>p.floor===0)
 if(manual.length||t.roof!=='equipment'||t.opts.fallback)return manual
 return [{kind:'ac',x:62,y:68,turn:0},{kind:'ac',x:62,y:68-Math.min(32,13000/t.depth),turn:0},
  {kind:'vent',x:27,y:68,turn:0}]
}
function fan(x,y,r){
 let out=circle(x,y,r,'#2d4144','#667a7a',3)
 for(let i=0;i<6;i++)out+=g(`transform="translate(${n(x)} ${n(y)}) rotate(${60*i}) scale(${n(r/30)})"`,
  path('M0 0Q-23 -23 0 -27Q14 -20 0 0','#8ea5a2'))
 return out+circle(x,y,r*.18,'#dbe5dd')
}
function hardwareTop(kind,w,d){
 let out=rect(0,0,w,d,'#dbe0d9','#344447',3)
 if(kind==='tank'){
  const r=Math.min(w,d)/2
  return circle(w*.5,d*.5,r,'#acc7c6',ink,3)+circle(w/2,d/2,r*.87,'#dbeeeb','#668481',3)+circle(w*.5,d*.5,r*.22,muted,ink,3)
 }
 if(kind==='ac')return out+fan(w*.32,d*.5,Math.min(d*.39,w*.25))+rect(w*.64,9,w*.27,d-18,'#8ba09f',muted,2)
 for(let i=1;i<7;i++)out+=line(w*.13,i*d/7,w*.87,i*d/7,muted,4)
 return out
}
// 平行投影，同一矩阵下绘制建筑、周边楼体、街面和可交互的立面。
function closeup(a,t){
 const {w,h,depth:d,step}=t,units=equipment(t)
 const extra=Math.max(18,...units.map(p=>catalog[p.kind][2]))
 const k=Math.min(645/(w*.88+d*.49),428/(w*.25+d*.438+(h+extra)*.912))
 const ax=k*.88,ay=k*.25,dx=k*.49,dy=-k*.438,az=k*.912,W=w*ax+d*dx,H=w*ay-d*dy+(h+extra)*az
 const x=519-W/2,y=319+H/2-w*ay
 const pt=(u,v,z=0)=>[x+u*ax+v*dx,y+u*ay+v*dy-z*az]
 const top=(u,v,z,body)=>g(matrix(ax,ay,-dx,-dy,...pt(u,v,z)),body)
 const wall=(u,v,z,body,side=false)=>g(matrix(side?dx:ax,side?dy:ay,0,az,...pt(u,v,z)),body)
 const tile=(u,v,z,width,depth,fill,stroke='none',sw=1)=>top(u,v+depth,z,rect(0,0,width,depth,fill,stroke,sw))
 const padded=170/k,walk=t.setback+(a.road?.walkCm||280),street=walk+(a.road?.bikeCm||0)
 let context=tile(-padded,-street,0,w+2*padded,d+street+padded*.5,'#dbe1d9')+
   top(-padded,d+padded*.5,0,rect(0,0,w+2*padded,d+street+padded*.5,'url(#stPave)','none',1,'opacity=".49"'))
 context+=tile(-padded,-street-600,0,w+padded*2,600,'#9ca8a5')+
  tile(-padded,-street-15,0,w+padded*2,17,'#f8f6ed')+
  top(-padded,-street-245,0,line(0,0,w+padded*2,0,'#ecece2',12,'stroke-dasharray="140 95"'))
 if(street>walk)context+=tile(-padded,-street,0,w+padded*2,street-walk,'#b4bba4')
 // 周边楼只作为参照，不参与近景的楼层与窗命中。
 let neighbors=''
 for(const other of a.geometry?.frontage?.buildings||[]){
  if(other.id===t.b.id)continue
  const corners=other.footprintCm.map(t.project)
  const ground=corners.map(q=>pt(...q)),roof=corners.map(q=>pt(...q,other.heightCm))
  const xx=ground.map(q=>q[0])
  if(Math.min(...xx)>1000||Math.max(...xx)<0)continue
  const faces=corners.map((q,i)=>{
   const j=(i+1)%4
   return poly([ground[i],ground[j],roof[j],roof[i]],'#d5ddd8','#9eaeaa',1)
  })
  neighbors+=faces.join('')+poly(roof,'#f5f7f1','#9eaeaa',1)
 }
 context+=g('opacity=".48"',neighbors)
 const cast=Math.min(w*.58,h*.42)
 context+=poly([pt(0,0),pt(w,0),pt(w+cast,cast*.45),pt(w+cast,d+cast*.45),pt(cast,d+cast*.45),pt(0,d)],'#263a4050')
 for(let i=0;i<2;i++)context+=tile(-32+i*12,-74+i*29,4+i*5,w+64-i*24,74-i*29,'#f4f1e6','#8f9892',3)
 const sign=t.studio.sign
 const projected=!t.opts.fallback&&(sign==='awning'||sign==='blade')
 let block=wall(w,0,h,elevation(t,true),true)+wall(0,0,h,elevation(t,false,projected))
 if(projected){
  // 侧招垂直于临街墙，雨篷从墙根向外出挑。
  let body=''
  if(sign==='awning'){
   const count=Math.max(5,Math.round(w/55)),b=w/count
   body+=wall(0,0,step-12,rect(0,0,w,154,'url(#stShade)'))
   for(let i=0;i<count;i++){
    const u=i*b,v=(i+1)*b
    body+=poly([pt(u,0,step-10),pt(v,0,step-10),pt(v,-97,step-63),pt(u,-97,step-63)],i%2?'#fff5da':'#e36540')
    body+=wall(u,-97,step-63,rect(0,0,b+1,24,i%2?'#e4d8b8':'#ac3c24'))
   }
   body+=line(...pt(0,-97,step-63),...pt(w,-97,step-63),ink,.9)
  }else{
   const u=Math.min(98,w*.16)
   body+=wall(u,-151,step+79,rect(0,0,151,10,ink)+rect(0,137,151,10,ink),true)+
    wall(u,-146,step+87,rect(0,0,126,166,gold,ink,8,'rx="8"')+
     text(63,68,'街',62,ink,'middle',800)+text(63,139,'角',62,ink,'middle',800),true)+
    wall(u-15,-146,step+87,rect(0,0,15,166,ink))
  }
  block+=g(`data-studio-sign="${sign}" cursor="pointer"`,title('编辑临街招牌')+body)
 }
 let roof=tile(0,0,h+10,w,d,'#ebece4',ink,4)+tile(20,20,h+10,w-40,d-40,'#b8c3bf',muted,3)+
  tile(42,36,h+10,w-67,d-64,'#d1d7d0')+
  top(24,d-24,h+10,rect(0,0,w-48,d-48,'url(#stPave)','none',1,'opacity=".4"'))
 for(const p of units){
  const [aw,ad,ah]=catalog[p.kind],sw=p.turn%2?ad:aw,sd=p.turn%2?aw:ad
  const u=w*p.x/100-sw/2,v=d*p.y/100-sd/2
  roof+=tile(u+ah*.44,v+ah*.23,h+11,sw,sd,'#192d3159')
 }
 for(const p of units.slice().sort((a,b)=>b.y-a.y||a.x-b.x)){
  const [aw,ad,ah]=catalog[p.kind],angle=p.turn*90,sw=p.turn%2?ad:aw,sd=p.turn%2?aw:ad
  const u=w*p.x/100-sw/2,v=d*p.y/100-sd/2,z=h+ah+10
  if(p.kind==='tank'){
   const [cx,cy]=pt(u+sw/2,v+sd/2,z),r=Math.hypot(ax,dx)*sw/2
   roof+=top(u,v+sd,h+10,circle(sw/2,sd/2,sw/2,'#657a78',ink,2))+
    rect(cx-r,cy,2*r,ah*az,'url(#stSteel)',muted,1)
  }else{
   roof+=wall(u+sw,v,z,rect(0,0,sd,ah,'#617579',ink,3),true)+
    wall(u,v,z,rect(0,0,sw,ah,'#a7b8b4',ink,3)+[.26,.4,.54,.68].map(q=>rect(10,q*ah,sw-20,6,muted)).join(''))
  }
  roof+=top(u+sw/2,v+sd/2,z,g(`transform="rotate(${angle}) translate(${-aw/2} ${-ad/2})"`,hardwareTop(p.kind,aw,ad)))
 }
 const topY=y-h*az,handleY=Math.max(91,topY+Math.min(0,step*az/2-39))
 let marks=floorTags(t,x-78,y,step*az,x-7)+line(x-78,handleY,x-6,topY,ink,1.4)+
  heightHandle(x-78,handleY,step*az)+text(x-105,handleY+5,metres(h),16,ink,'end',700,halo+' '+mono)
 if(!t.opts.fallback)marks+=doorHandle(x+ax*t.door,y+ay*t.door+24,x,x+ax*w)
 const meta=t.opts.fallback?'缺件 · 保留白模':`${t.face[0]}　${t.bays} 开间　${t.levels} 层　${roofing[t.roof]}`
 return sheet(a,t,g('pointer-events="none" opacity=".8"',context)+block+roof+marks,meta,'拖动黄柄调楼高和门位，点击开间或招牌精修')
}

function facade(a,t){
 const {h,w,step}=t,units=equipment(t)
 const extra=Math.max(22,...units.map(p=>catalog[p.kind][2]))
 const k=Math.min(650/w,398/(h+extra)),W=w*k,H=h*k,x=487-W/2,y=299+(H+extra*k)/2,top=y-H
 let out=rect(x+9,top+10,W,H,'#2233341c')
 for(const unit of units){
  const [aw,ad,ah]=catalog[unit.kind],u=unit.turn%2?ad:aw,px=w*unit.x/100-u/2
  let part=rect(0,0,u,ah,unit.kind==='tank'?'url(#stSteel)':'#a9b7b4',ink,4)
  if(unit.kind==='tank')for(const j of [.1,.78])part+=rect(0,ah*j,u,7,muted)
  else for(let j=1;j<6;j++)part+=line(u*.1,ah*j/6,u*.9,ah*j/6,muted,5)
  out+=g(matrix(k,0,0,k,x+px*k,top-(ah+8)*k),part)
 }
 out+=g(matrix(k,0,0,k,x,top),elevation(t))
 out+=line(x-84,y,x+W+125,y,ink,2)+floorTags(t,x-61,y,step*k,x-6)
 out+=dimension(x+W+99,y,H,metres(h),true)+line(x+W+5,top,x+W+109,top,rule,1,dash)
 out+=heightHandle(x+W+52,top-Math.max(0,42-step*k),step*k)
 for(let i=0;i<t.levels;i++){
  const j=y-step*i*k
  out+=line(x+W,j,x+W+68,j,rule,1,dash)+text(x+W+64,j-5,(i?'+':'±')+(i*step/100).toFixed(2),15,muted,'end',600,halo+' '+mono)
 }
 if(!t.opts.fallback)out+=doorHandle(x+k*t.door,y+20,x,x+W)
 out+=dimension(x,y+66,W,'面宽 '+metres(w))
 const meta=t.opts.fallback?'缺件 · 保留白模':`${t.face[0]}　${t.bays} 开间　${t.levels} 层　${roofing[t.roof]}`
 const note=t.opts.fallback?'指定的立面构件不可用，保留白模。':'点击窗格切换开间，拖动黄柄调整楼高与入口'
 return sheet(a,t,out,meta,note,k)
}

// 物件以底面中心定位。绘制使用从后向前的屏幕纵轴，交互平面保留从前向后的百分比纵轴。
function planFrame(t,bounds=[0,0,t.w,t.depth]){
 const [lo,south,hi,north]=bounds,width=hi-lo,depth=north-south
 const k=Math.min(690/width,369/depth),W=width*k,H=depth*k,x=502-W/2,y=314-H/2
 const X=x-lo*k,Y=y+(north-t.depth)*k
 const origin=[X,Y+t.depth*k]
 const point=([u,v])=>[origin[0]+u*k,origin[1]-v*k]
 const matrixCm=matrix(k,0,0,k,X,Y)
 const plane=g(`data-studio-plane="" ${matrix(t.w*k/100,0,0,-t.depth*k/100,...origin)} pointer-events="none"`,
  rect(0,0,100,100,'transparent'))
 const dims=dimension(x-47,y+H,H,metres(depth),true)+dimension(x,y+H+65,W,metres(width))+
  line(x-58,y,x-7,y)+line(x-58,y+H,x-7,y+H)+line(x,y+H+7,x,y+H+70)+line(x+W,y+H+7,x+W,y+H+70)
 return {k,W,H,x,y,X,Y,point,plane,dims,matrixCm}
}
function furniture(kind){
 const edge='#644b38',fabric='#568e88',oak='#d0a374',ivory='#f5ecdb'
 if(kind==='table')return rect(0,0,140,75,oak,edge,4,'rx="6"')+rect(11,10,118,55,'#e3ba8f',edge,1)+
  rect(17,15,24,32,'white',muted,1)+circle(107,41,10,ivory,edge,2)+circle(107,41,6,edge)
 if(kind==='bed')return rect(0,0,160,210,ivory,edge,4,'rx="6"')+rect(0,0,160,11,edge)+
  rect(11,18,64,38,'#fdfbf5',muted,2,'rx="7"')+rect(85,18,64,38,'#fdfbf5',muted,2,'rx="7"')+
  rect(3,64,154,145,'#89b6ad',teal,3,'rx="8"')+rect(3,63,154,30,'#def0dc',teal,2)+rect(3,164,154,27,fabric)
 if(kind==='sofa')return rect(0,0,190,90,teal,ink,3,'rx="13"')+rect(13,3,164,22,'#85bdb0',teal,3,'rx="9"')+
  rect(17,26,78,61,fabric,teal,3,'rx="6"')+rect(95,26,78,61,fabric,teal,3,'rx="6"')+
  rect(0,18,18,70,'#88bbae',teal,3,'rx="6"')+rect(172,18,18,70,'#88bbae',teal,3,'rx="6"')
 if(kind==='shelf'){
  let out=rect(0,0,110,45,oak,edge,4)
  for(let j=0;j<6;j++)out+=rect(7+j*16,7,13,31,['#8c9c7a','#a9614d','#ddc691'][j%3],edge,1)
  return out
 }
 return ''
}
function propsOnPlan(t,f,items){
 let out=''
 if(items.some(p=>p.id)){
  out+=g(f.matrixCm,rect(35,35,t.w-70,t.depth-70,'none',teal,1.5,dash+' vector-effect="non-scaling-stroke" opacity=".62"'))
 }
 for(const p of items.slice().sort((a,b)=>Number(!!a.id&&a.id===t.propId)-Number(!!b.id&&b.id===t.propId))){
  const [w,d,,label]=catalog[p.kind],selected=!!p.id&&p.id===t.propId
  const [x,y]=f.point([t.w*p.x/100,t.depth*p.y/100])
  const active=p.id?`data-studio-drag="prop" data-prop-id="${esc(p.id)}" cursor="grab"`:'pointer-events="none"'
  const scale=f.k,angle=p.turn*90,W=w*scale,H=d*scale
  let body=title(label+(p.id?' · 拖动定位':' · 自动布置'))
  body+=rect(-W/2+3,-H/2+4,W,H,'#26343544')
  body+=g(matrix(scale,0,0,scale,-W/2,-H/2),p.floor===0?hardwareTop(p.kind,w,d):furniture(p.kind))
  if(p.id){
   const u=Math.max(32,W+6),v=Math.max(32,H+6)
   body+=rect(-u/2,-v/2,u,v,'transparent',selected?ink:'none',4)
   if(selected){
    body+=rect(-u/2,-v/2,u,v,'none',gold,2.5)+circle(u/2,-v/2,5,gold,ink,1.5)+
     poly([[-6,-v/2-3],[6,-v/2-3],[0,-v/2-11]],gold,ink,1.5)
   }
  }
  out+=g(`${active} transform="translate(${n(x)} ${n(y)}) rotate(${angle})"`,body)
 }
 const pick=items.find(p=>p.id&&p.id===t.propId)
 if(pick){
  const x=f.x+f.W+14
  const [,y]=f.point([pick.x*t.w/100,pick.y*t.depth/100])
  const [w,d,,name]=catalog[pick.kind]
  const label=name+' · '+pick.turn*90+'°'
  out+=g(translate(x,y)+' pointer-events="none"',
   rect(0,-35,114,74,paper,ink,1)+rect(0,-35,114,24,gold,ink,1)+text(57,-17,label,16,ink)+
   text(57,9,pick.x+'% / '+pick.y+'%',14,ink,'middle',600,mono)+
   text(57,29,w+'×'+d+' cm',13,muted,'middle',600,mono))
 }
 return out
}

const rooms={shop:[['营业厅'],['仓储','备餐']],office:[['开放办公'],['会议室','资料室']],
 residential:[['起居室','餐厨'],['卧室','卫浴']],none:[['未分隔'],[]]}
function autoLayout(label,x,y,w,h){
 let body=''
 const put=(kind,u,v,turn=0)=>{
  const [a,b]=catalog[kind],s=Math.min(1,w/(turn%2?b:a)*.36,h/(turn%2?a:b)*.49)
  if(s<.42)return
  body+=g(`transform="translate(${n(x+w*u)} ${n(y+h*v)}) rotate(${turn*90}) scale(${n(s)}) translate(${-a/2} ${-b/2})"`,furniture(kind))
 }
 const desk=(u,v)=>{
  put('table',u,v)
  const a=x+u*w,b=y+v*h
  body+=rect(a-21,b+41,42,39,'#f6eee2',muted,3,'rx="8"')
 }
 switch(label){
  case '卧室':put('bed',.29,.37);put('shelf',.83,.38,1);break
  case '卫浴':
   body+=rect(x+w*.58,y+h*.09,w*.32,h*.59,'#def0e8',muted,3,'rx="27"')+circle(x+w*.74,y+h*.18,8,teal)
   body+=rect(x+w*.06,y+h*.1,w*.32,h*.25,'#fff',muted,3)+circle(x+w*.22,y+h*.23,Math.min(w*.08,26),paper,muted,2)
   break
  case '起居室':put('sofa',.16,.53,3);put('table',.37,.53,1);put('shelf',.84,.53,1);break
  case '餐厨':put('shelf',.75,.12);put('shelf',.86,.31,1);put('table',.37,.61,1);break
  case '营业厅':
   for(const i of [.12,.87])for(const j of [.27,.48,.69])put('shelf',i,j)
   put('table',.32,.74);break
  case '备餐':put('shelf',.25,.16);put('table',.74,.48,1);break
  case '会议室':put('table',.48,.46);break
  case '开放办公':for(const i of [.2,.8])for(const j of [.21,.67])desk(i,j);break
  case '资料室':case '仓储':for(const j of [.2,.5,.8])put('shelf',.28,j);break
 }
 return body
}
function doorArc(x,y,width,back=false){
 const r=width/2
 return g(matrix(1,0,0,back?1:-1,x,y),rect(-r,-13,width,26,paper)+
  path(`M${-n(r)} 0V${n(r)}A${n(r)} ${n(r)} 0 0 0 0 0A${n(r)} ${n(r)} 0 0 0 ${n(r)} ${n(r)}V0`,'none',ink,3))
}
function interior(a,t){
 const {w,depth:d,floor}=t,f=planFrame(t),mode=t.use(floor),[front,rear]=rooms[mode]
 const manual=t.props.filter(p=>p.floor===floor)
 const [entry,base]=f.point([t.door,0]),[exit,back]=f.point([t.service,d])
 const corridor=floor===1&&a.inspection?.corridors?.find(c=>c.buildingId===t.b.id&&c.mode!=='closed')
 const labels=[]
 let layout='',walls='',marks=''
 const divide=rear.length?d*.35:0
 for(const [i,row] of [front,rear].entries()){
  const v=i?0:divide,h=i?divide:d-divide
  for(const [j,label] of row.entries()){
   const ratio=row.length===1?1:i? 0.55:.65,width=(j?1-ratio:ratio)*w,u=j?ratio*w:0
   const bg=i?'#e2e9e4':j?'#eee4cf':'#f2e7d6'
   let room=rect(u,v,width,h,bg)+rect(u,v,width,h,i?'url(#stPave)':'url(#stBoard)','none',1,'opacity=".45"')
   if(!manual.length)room+=autoLayout(label,u,v,width,h)
   layout+=g(`data-room="${label}"`,title(label)+room)
   const font=Math.min(17,(width*f.k-10)/label.length)
   if(font>=12&&h*f.k>24){
    const center=f.point([u+width*.5,d-v-h*.5])
    const candidates=[center,[center[0],center[1]-h*f.k*.27],[center[0],center[1]+h*f.k*.27]]
    if(floor===1&&t.opts.corridor&&width*f.k>font*label.length*2){
     candidates.push([center[0]-width*f.k*.22,center[1]],[center[0]+width*f.k*.22,center[1]])
    }
    const free=([x,y])=>(!t.opts.corridor||floor!==1||Math.abs(x-entry)>(Math.min(275,w*.14)/2+18)*f.k+label.length*font/2)&&manual.every(p=>{
     const [px,py]=f.point([p.x*w/100,p.y*d/100]),[a,b]=catalog[p.kind]
     return Math.abs(px-x)>Math.max(a,b)*f.k/2+label.length*font/2+8||Math.abs(py-y)>Math.max(a,b)*f.k/2+17
    })
    const best=candidates.find(free)||(!manual.length?center:null)
    if(best)labels.push(text(best[0],best[1]+font*.36,label,n(font),ink,'middle',650,halo))
   }
  }
 }
 if(divide){
  walls+=line(w*.55,0,w*.55,divide,ink,13)+line(0,divide,w,divide,ink,13)
  for(const cut of [.35,.75])walls+=doorArc(cut*w,divide,Math.min(110,w*.18))
  if(front.length>1)walls+=line(w*.65,divide,w*.65,d,ink,13)+g(matrix(0,1,-1,0,w*.65,d*.59),doorArc(0,0,Math.min(100,d*.2)))
 }
 walls+=rect(0,0,w,d,'none',ink,21)
 for(const v of [0,d])for(const i of [.1,.72]){
  walls+=rect(i*w,v-8,w*.18,16,'#b5dbe2',teal,3)+line(i*w,v,(i+.18)*w,v,teal,3)
 }
 if(floor===1){
  walls+=doorArc(t.door,d,doorWidth(t))
  if(t.service!=null)walls+=doorArc(t.service,0,Math.min(130,w*.22),true)
  if(corridor||t.opts.corridor){
   const pts=t.opts.corridor?[[t.door,0],[t.service??t.door,d]]:corridor.pointsCm.map(t.project)
   const s='M'+pts.map(([x,y])=>[n(x),n(d-y)].join(',')).join('L')
   const passage=Math.min(275,w*.14)
   walls+=g('data-interior-corridor=""',path(s,'none',teal,passage+36)+path(s,'none','#d7eee4',passage)+
    path(s,'none',teal,2,'stroke-dasharray="8 5" vector-effect="non-scaling-stroke"'))
  }
  marks+=doorHandle(entry,base+20,f.X,f.X+w*f.k)
  if(t.service!=null)marks+=poly([[exit,back-7],[exit-8,back-19],[exit+8,back-19]],rust)+text(exit,back-26,'后勤门',16,rust,'middle',600,halo)
 }else marks+=text(f.x+f.W/2,base+28,'临街面',16,muted,'middle',600,halo)
 let out=f.plane+rect(f.x+7,f.y+8,f.W,f.H,'#23333129')+g(f.matrixCm,layout+walls)+labels.join('')
 out+=propsOnPlan(t,f,manual)+f.dims+marks
 const meta=`${floorName(floor)}　${usage[mode]}　${n(w*d/10000)} ㎡　${manual.length?'家具 '+manual.length+' 件':'自动布置'}`
 return sheet(a,t,out,meta,'下方临街。手放家具替换本层自动布置，隔墙保留。',f.k)
}

function rooftop(a,t){
 const tag=t.opts.roofGroup
 const others=tag?(a.geometry?.frontage?.buildings||[]).filter(b=>b.id!==t.b.id&&b.detail?.roofGroup===tag):[]
 const buildings=[t.b,...others],local=buildings.map(b=>b.footprintCm.map(t.project))
 const all=local.flat(),xx=all.map(q=>q[0]),yy=all.map(q=>q[1])
 const f=planFrame(t,[Math.min(...xx),Math.min(...yy),Math.max(...xx),Math.max(...yy)])
 const polys=local.map(p=>p.map(f.point)),items=equipment(t)
 let out=f.plane
 for(const p of polys)out+=poly(p.map(([x,y])=>[x+8,y+10]),'#24362d30')
 for(const p of polys)out+=poly(p,'#c3cfc8',ink,8)
 for(const [i,p] of polys.entries()){
  out+=poly(p,i?'#e1e7df':'#d3ded7',teal,1.5,tag?dash:'')
  if(i)continue
  out+=g(f.matrixCm,rect(0,0,t.w,t.depth,'url(#stPave)','none',1,'opacity=".52"'))
 }
 if(!tag){
  const {w,depth:d}=t
  let parapet=rect(16,16,w-32,d-32,'none','#fcfbef',16)+rect(25,25,w-50,d-50,'none',muted,4)
  parapet+=rect(28,28,w-56,25,'#152e3235')+rect(28,53,27,d-81,'#152e3235')
  for(const x of [60,w-60])for(const y of [60,d-60])
   parapet+=circle(x,y,15,muted,ink,3)+circle(x,y,8,ink)
  out+=g(f.matrixCm,parapet)
 }
 out+=propsOnPlan(t,f,items)+f.dims
 const meta=`${roofing[t.roof]}　屋面 +${metres(t.h)}　${tag?buildings.length+' 栋共用':items.some(p=>p.id)?items.length+' 件设备':'自动布置'}`
 const guide=items.some(p=>p.id)?'虚线距外墙 35 cm':tag?'合并屋顶 · '+buildings.length+' 栋共用':roofing[t.roof]
 out+=text(500,103,guide,17,muted,'middle',650,halo)
 out+=text(500,f.y+f.H+27,'临街面',16,muted,'middle',600,halo)
 return sheet(a,t,out,meta,tag?'虚线为合顶楼栋原分界。':'下方临街。手放设备替换自动设备，可拖动定位。',f.k)
}

function figure(x,y,k){
 return g(matrix(k,0,0,k,x,y),circle(0,-160,12,ink)+path('M-6 -145Q-16 -143 -15 -118L-17 -86H-10L-7 -115L-10 -1H-2L2 -65L10 -1H18L12 -83L9 -122L16 -90H22L16 -136L9 -145Z',ink))
}
function section(a,t){
 const {h,depth:d,setback,step,levels}=t
 const lot=a.geometry?.frontage?.parcels?.find(p=>p.id===t.b.parcelId)
 const walk=a.road?.walkCm||0,bike=a.road?.bikeCm||0,drive=a.road?.widthCm||0,road=2*(walk+bike)+drive
 const yard=Math.max(0,(lot?.depthCm||0)-d-setback)
 const units=equipment(t),extra=Math.max(16,...units.map(p=>catalog[p.kind][2]))
 const span=road+setback+d+yard,k=Math.min(745/span,353/(h+extra)),base=309+(h+extra)*k/2
 const left=465-span*k/2,x=left+(road+setback)*k,W=d*k,H=h*k,top=base-H
 const bands=[[walk,'步道','#d3d4bf'],[bike,'骑行','#bd7354'],[drive,'车道','#46575a'],[bike,'骑行','#bd7354'],
  [walk,'步道','#d3d4bf'],[setback,'退界','#ebd7b4'],[d,'楼体',ink],[yard,'后院','#8ca87e']]
 let out=rect(left,base,span*k,18,'url(#stCut)',ink),u=left
 for(const [cm,label,fill] of bands){
  if(cm<=0)continue
  const width=cm*k
  out+=rect(u,base-4,width,8,fill,ink,.75)+line(u,base+18,u,base+43)
  if(width>=43)out+=text(u+width/2,base+37,label,15,muted,'middle',600,halo)
  u+=width
 }
 out+=line(u,base+18,u,base+43)
 if(road*k>98){
  const mid=left+road*k/2
  out+=dimension(left,base+66,road*k,'道路 '+metres(road))+line(mid,base-97,mid,base-5,muted,1,dash)+
    text(mid,base-105,'道路中线',16,muted,'middle',650,halo)
  if(drive>=500)out+=g(matrix(k,0,0,k,mid-drive*k*.25,base-4),
   rect(-80,-43,26,43,ink)+rect(54,-43,26,43,ink)+path('M-92 -28V-76L-74 -88L-55 -136Q0 -150 55 -136L74 -88L92 -76V-28Z','#c76a44',ink,4)+
   path('M-65 -88L-49 -128Q0 -140 49 -128L65 -88Z','#7b9faa',ink,4)+rect(-42,-55,84,16,ink)+
   rect(-82,-73,36,12,'#ffefb0')+rect(46,-73,36,12,'#ffefb0'))
  if(walk>76)out+=figure(left+(road-walk/2)*k,base-4,k)
 }
 for(const p of units){
  const [a,b,c]=catalog[p.kind],w=p.turn%2?a:b
  out+=rect(x+(d*p.y/100-w*.5)*k,top-c*k,w*k,c*k,'#95aaa9',ink,1.5)
 }
 for(let i=1;i<=levels;i++){
  const y=base-i*step*k,active=i===t.floor
  let room=rect(0,0,d,step,active?'#fff1a3':'#e5eae3',ink,7)
  for(const edge of [0,d-21]){
   room+=rect(edge,0,21,step,ink)+rect(edge,64,21,step*(i===1? 0.8:.5),'#a0c3ce',teal,4)
  }
  room+=rect(0,0,d,20,ink)+rect(0,20,d,18,'url(#stShade)')
  const props=t.props.filter(p=>p.floor===i)
  for(const p of props){
   const [a,b,c]=catalog[p.kind],w=p.turn%2?a:b
   room+=rect(d*p.y/100-w/2,step-c,w,c,'#aa8567',ink,5)
  }
  if(!props.length&&t.use(i)!=='none'){
   const xx=d*.58,ww=Math.min(d*.24,148)
   room+=rect(xx,step-82,ww,11,'#8b6c4c',ink,3)+rect(xx,step-71,8,71,ink)+rect(xx+ww-8,step-71,8,71,ink)
  }
  if(i===1)room+=figure(Math.min(d*.26,180),step,1)
  if(active)room+=rect(0,step-15,d,15,gold)
  let row=g(matrix(k,0,0,k,x,y),room)
  if(W>61&&step*k>36)row+=text(x+W*.5,y+step*k*.48,usage[t.use(i)],15,muted,'middle',600,halo)
  const j=base-H/2+((levels+1)/2-i)*Math.max(step*k,24),half=Math.min(13,Math.max(step*k,24)/2-1)
  row+=line(x+W+3,y+step*k/2,x+W+30,j,rule,1,dash)+rect(x+W+30,j-half,55,2*half,active?gold:paper,ink,1.2)+
   text(x+W+57,j+5,floorName(i),16,ink,'middle',650,mono)
  out+=g(`data-floor="${i}" data-studio-floor="${i}" cursor="pointer"`,row)
 }
 out+=rect(x-5,top-4,W+10,6,ink)+dimension(x,base+66,W,metres(d))+
   dimension(x+W+115,base,H,metres(h),true)+heightHandle(x+W+57,base-H/2-levels*Math.max(step*k,24)/2-22,step*k)
 const meta=`${levels} 层　层高 ${metres(step)}　建筑高度 ${metres(h)}`
 return sheet(a,t,out,meta,`退界 ${metres(setback)}　进深 ${metres(d)}　后院 ${metres(yard)}　物件为投影示意`,k)
}

export function studioView(a){
 if(!a?.building?.footprintCm?.length)return text(500,320,'请先在街区选择一栋楼。',22,muted)
 const t=measurements(a)
 if(a.view==='studio')return closeup(a,t)
 if(a.view==='facade')return facade(a,t)
 if(a.view==='interior')return interior(a,t)
 if(a.view==='roof')return rooftop(a,t)
 if(a.view==='section')return section(a,t)
 return ''
}
