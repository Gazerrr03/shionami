// Online, share the engine's routes. For the offline edition the publisher
// replaces these imports with the two source modules in the document.
import { timeLabel, routeIndex } from '../engine/city-routes.mjs'
import { lives, makeDay } from '../engine/city-days.mjs'

const $ = id => document.getElementById(id)
async function survey() {
  if ($('survey')) return JSON.parse($('survey').textContent)
  const response = await fetch('./atlas.json')
  if (!response.ok) {
    $('page').textContent='这版城市还没有图册。请先生成风待町的地形图和街景。'
    $('enter').href='/?walk=1#worlds/kazemachi.json@windroad'
    throw Error('No field book for this edition')
  }
  return response.json()
}
const data = await survey()
const { sights,streets,plates,doors,bounds } = data
const [west,north,east,south] = bounds
const { sites,nodes,links,homes,coverage } = streets
streets.visits = new Map(streets.visits)
const around = routeIndex(streets)
const byHome = new Map(homes.map(h=>[h.id,h]))
const byDoor = new Map(doors.map(d=>[d.id,d]))
const byView = new Map(sights.map(v=>[v.id,v]))
const port = location.protocol==='file:'?'http://127.0.0.1:55026/':location.origin+'/'
const page=$('page'),map=$('map'),canvas=$('canvas'),marks=$('marks')
const ctx=canvas.getContext('2d',{alpha:false})
const paper=new Image()
const thin=()=>matchMedia('(max-width:730px)').matches
const fmt=n=>String(n).padStart(2,'0')
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const xy=([x,,z])=>[x,-z]
const str=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
const field=(id,options={})=>{
  const url=new URL(port)
  url.searchParams.set('walk',1)
  for(const [k,v] of Object.entries(options))if(v!=null)url.searchParams.set(k,v)
  url.hash='worlds/kazemachi.json@'+id
  return url.href
}
const focusOf=(id)=>{
  const p=byDoor.get(id)
  return p?.origin || nodes[sites[id][0]]
}
function add(parent,tag,name,text){
  const element=document.createElement(tag)
  if(name)element.className=name
  if(text!=null)element.textContent=text
  parent.append(element)
  return element
}
function button(parent,text,fn,name,pressed){
  const d=add(parent,'button',name,text)
  if(pressed!==undefined)d.setAttribute('aria-pressed',String(pressed))
  d.onclick=fn
  return d
}
function link(parent,label,url,css='go arrow'){
  const a=add(parent,'a',css,label)
  a.href=url
  return a
}
function option(parent,label,value){
  add(parent,'option','',label).value=value
}
function kicker(label,index){
  const k=add(page,'div','kicker')
  add(k,'span','',label)
  add(k,'b','',index)
}
function rule(){add(page,'hr')}
function subhead(text,call,fn){
  const bar=add(page,'div','textbar')
  add(bar,'h3','',text)
  if(fn)button(bar,call,fn)
}
function header(text){ add(page,'h2','',text) }
function detail(body,cls=''){add(page,'p',cls,body)}
function legends(inks) {
  $('legend').replaceChildren()
  for (const [color,label] of inks) add($('legend'),'span','',label).style.setProperty('--ink',color)
}
function tabs(rows,active,choose) {
  $('layer').replaceChildren()
  for(const [name,id] of rows) button($('layer'),name,()=>choose(id),'',id===active)
}

const chaptersMap={
  machi:{letter:'A',name:'从港口到三重塔',caption:'十条街，十个高度',id:'pagoda',
    story:'潮風通り离海最近。往山上走，平坦的街道被一段段台阶和小径串起。住宅沿台地坐下，上一条街的窗台，恰好越过下一条街的屋顶。',
    labels:[[-115,9,'港湾'],[39,19,'电影街'],[157,24,'本の小径'],[263,47,'山手'],[355,67,'三重塔'],[442,101,'山林']]},
  nishi:{letter:'B',name:'穿过西岬的弯道',caption:'海风穿过两道弯',id:'windroad',
    story:'西岬的公路顺着山腰折返。房子前的台座接平坡面，另一侧用矮墙和白色护栏留住海景。剖面横切几段道路，能读到商店背后的坡地。',
    labels:[[-112,6,'海面'],[-45,26,'岸坡'],[15,40,'風鈴坂'],[114,48,'上坡路']]},
  shima:{letter:'C',name:'穿过冲之岛灯塔',caption:'在松林上方看海',id:'lens',
    story:'岛南的花径从潮间带爬上石砌台座。绕塔心走过七十二级台阶，外廊就在约三十三米高的地方。北岸的渡口朝向小城。',
    labels:[[-673,7,'南岸'],[-637,24,'花径'],[-596,44,'灯塔'],[-545,11,'北岸']]},
}
const viewSets={
  town:[-706,557,455,-178],
  bay:[-473,517,448,-681],
  island:[-110,-500,190,-714],
}
const params=new URLSearchParams(location.hash.slice(1))
let mode='trip',zone='town',selected=byView.get(params.get('view')) || sights[0]
let home=byHome.get(params.get('home')) || homes.find(h=>h.activity==='baker' && Math.abs(h.front[0])<120) || homes[0]
let cut='machi',progress=.686,showDay=false,stage=0,needKey='fresh',street,walkDay,trip
let mapWidth=1,mapHeight=1,dpr=1,zoom=1,cx=0,cy=0,fitNext=true,pending=false
let callouts=[],linksByTime=[],pickups=[],hovered=null
const press=new Map()
const convert=(x,y)=>[(x-cx)*zoom+mapWidth/2,(cy-y)*zoom+mapHeight/2]
const point=(x,y)=>[(x-mapWidth/2)/zoom+cx,cy-(y-mapHeight/2)/zoom]
const minZoom=()=>Math.max(mapWidth/(east-west),mapHeight/(north-south))
function fit(rect){
  const [x0,y0,x1,y1]=rect
  cx=(x0+x1)*.5;cy=(y0+y1)*.5
  const room=thin()?36:66
  zoom=Math.min((mapWidth-room)/Math.max(72,x1-x0),(mapHeight-room)/Math.max(62,y0-y1))
  requestPaint()
}
function reframe(){
  if(mode==='trip')return fit(viewSets[zone])
  if(mode==='cut'){
    const [a,,b,,x]=data.sections[cut]
    const d=(b-a)*.052
    return fit([x-d,b+d,x+d,a-d])
  }
  const xySet=(showDay?walkDay.trips.flatMap(q=>q.path):trip.path).map(xy)
  const x=xySet.map(p=>p[0]),y=xySet.map(p=>p[1])
  const r=showDay?63:96
  fit([Math.min(...x)-r,Math.max(...y)+r,Math.max(...x)+r,Math.min(...y)-r])
}
function zoomAt(factor,x=mapWidth/2,y=mapHeight/2){
  const [a,b]=point(x,y)
  zoom=clamp(zoom*factor,minZoom(),16)
  const [u,v]=point(x,y)
  cx+=a-u;cy+=b-v
  requestPaint()
}
function size(){
  const box=map.getBoundingClientRect()
  mapWidth=Math.floor(box.width)
  mapHeight=Math.floor(box.height)
  dpr=Math.min(2,devicePixelRatio)
  canvas.width=Math.round(mapWidth*dpr)
  canvas.height=Math.round(mapHeight*dpr)
  ctx.setTransform(dpr,0,0,dpr,0,0)
  if(fitNext){ fitNext=false;reframe() }
  requestPaint()
}
function requestPaint(){
  if(pending)return
  pending=true
  requestAnimationFrame(()=>{pending=false;paint()})
}
function path(pts,color,width=2,dash=[]){
  ctx.lineWidth=width
  ctx.strokeStyle=color
  ctx.beginPath()
  for(const [x,y] of pts)ctx.lineTo(...convert(x,y))
  ctx.setLineDash(dash)
  ctx.stroke()
  ctx.setLineDash([])
}
function dot(x,y,r,color,border='#fffaea'){
  ctx.fillStyle=color;ctx.strokeStyle=border
  ctx.lineWidth=1.65
  ctx.beginPath()
  ctx.arc(...convert(x,y),r,0,Math.PI*2)
  ctx.fill()
  ctx.stroke()
}
function label(x,y,title,action,current=false,index=0,number=false){
  const [u,v]=convert(x,y)
  const d=number?24:ctx.measureText(title).width+(thin()?18:27+(index?16:0))
  const t=number?29:35,off=Math.max(8,d/2+5)
  if(u<off||u>mapWidth-off||v<t||v>=mapHeight-2)return false
  const b=[u-d*.5-3,v-t-2,u+d*.5+3,v+3]
  if(!current && callouts.some(([a,e,c,q])=>a<b[2]&&e<b[3]&&c>b[0]&&q>b[1]))return false
  callouts.push(b)
  const css='pin'+(current?' hot':'')+(number?' number':'')
  const node=button(marks,'',action,css)
  node.style.left=Math.round(u)+'px'
  node.style.top=Math.round(v-4)+'px'
  if(number) { node.textContent=fmt(index);node.title=title;node.setAttribute('aria-label',title) }
  else {
    if(index)add(node,'em','',fmt(index))
    node.append(document.createTextNode(title))
  }
  return true
}
function transport(){
  const colors={ferry:'#154567','ropeway-sea':'#b64733',shiosai:'#286d5a',trail:'#d05e39'}
  for(const [id,steps] of Object.entries(data.routes)){
    const sash=id==='shiosai'?[]:[8,5]
    path(steps,'#fffbdfdd',4.25,sash)
    path(steps,colors[id],2.15,sash)
  }
}
function streetPlot(){
  if(zone!=='town')transport()
  const order=[selected,...sights.filter(v=>v!==selected)]
  for(const [i,v] of order.entries()){
    const focused=i===0
    const showNumber=!focused && (v.n>16 && zoom<2.38 || zoom<.613)
    const choose=()=>place(v)
    if(label(v.x,v.y,v.name,choose,focused,v.n,showNumber))continue
    if(!focused&&!showNumber&&label(v.x,v.y,v.name,choose,false,v.n,true))continue
    dot(v.x,v.y,focused?6:3,focused?'#bb432c':'#1b455c')
  }
}
function households(){
  const hues=['#138772','#397bbb']
  for(const [i,group] of linksByTime.entries()) {
    ctx.beginPath()
    for(const [a,b] of group){
      ctx.moveTo(...convert(...nodes[a]));ctx.lineTo(...convert(...nodes[b]))
    }
    ctx.lineWidth=i?2.6:1.85
    ctx.strokeStyle=i?'#117860d6':'#2063ae95'
    ctx.stroke()
  }
  for(const h of homes){
    const d=byDoor.get(h.id)
    const [x,y]=convert(...d.origin)
    if(x<0||x>mapWidth||y<0||y>mapHeight)continue
    if(zoom>2.3 || h.id===home.id || h.id===hovered){
      const hot=h.id===home.id
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(-d.yaw)
      const w=d.dims[0]*zoom,b=d.dims[1]*zoom
      ctx.fillStyle=hot?'#bf442acc':h.id===hovered?'#ffc566cd':'#fff8d546'
      ctx.strokeStyle=hot?'#fff7d4':h.id===hovered?'#8b391c':'#263b542f'
      ctx.lineWidth=hot||h.id===hovered?1.6:.6
      ctx.fillRect(-w/2,-b/2,w,b);ctx.strokeRect(-w/2,-b/2,w,b);ctx.restore()
    }
  }
  const legs=showDay?walkDay.trips:[trip]
  for(const p of legs)path(p.path.map(xy),'#fffae9f0',6.35)
  for(const p of legs)path(p.path.map(xy),'#c04b31',3.07)
  if(!showDay) for(const k in coverage){
    const [id,t]=home[k]
    const [x,y]=nodes[sites[id][0]]
    dot(x,y,4.08,t<=300?hues[0]:hues[1])
    pickups.push([x,y,sites[id][2],()=>service(k)])
  }
  if(showDay)for(const [i,q] of legs.entries()){
    const [x,y]=nodes[sites[q.id][0]]
    dot(x,y,4.7,'#ba4329')
    if(i<legs.length-1)label(x,y,q.what,()=>daily(i),stage===i,i+1)
  }
  const [a,b]=home.front
  const [x,y]=nodes[sites[trip.id][0]]
  dot(a,b,5.4,'#133a52')
  if(!showDay){ dot(x,y,5.1,'#c24e31'); label(x,y,trip.label,()=>goTo(trip),true) }
  label(a,b,home.name,()=>house(home,true),false)
}
function displaySection(){
  const [a,,b,,x]=data.sections[cut]
  const y=a+(b-a)*progress
  path([[x,a],[x,b]],'#fff9de',4)
  path([[x,a],[x,b]],'#a24127',2,[6,4])
  for(const v of [a,b]) dot(x,v,4.7,'#153953')
  dot(x,y,7.64,'#c3462f')
}
function paint(){
  if(!paper.naturalWidth||mapWidth<2||mapHeight<2)return
  zoom=clamp(zoom,minZoom(),16)
  const w=mapWidth/zoom/2,h=mapHeight/zoom/2
  cx=clamp(cx,west+w,east-w);cy=clamp(cy,south+h,north-h)
  const [x,y]=convert(west,north)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(paper,x,y,(east-west)*zoom,(north-south)*zoom)
  ctx.lineJoin='round';ctx.lineCap='round'
  ctx.font='700 '+(thin()?12:14)+'px "Hiragino Sans","PingFang SC",sans-serif'
  callouts=[];pickups=[];marks.replaceChildren()
  if(mode==='life')households()
  else if(mode==='cut')displaySection()
  else streetPlot()
  const length=[500,250,200,100,50,25,20,10,5,2,1].find(n=>n*zoom<=(thin()?83:103)) || 1
  $('scale').style.width=length*zoom+16+'px'
  $('scale').textContent=length+' m'
}

function hash(args){
  try{history.replaceState(null,'','#'+new URLSearchParams(args))}catch{}
}
function reset(next){
  mode=next
  for(const name of ['trip','life','cut'])$(name+'Tab').setAttribute('aria-pressed',String(name===next))
  const before=$('profile').hidden
  $('profile').hidden=$('readout').hidden=next!=='cut'
  if(before!==$('profile').hidden)fitNext=true
  page.replaceChildren()
  page.scrollTop=0
  $('tip').hidden=true
  hovered=null
  $('layer').replaceChildren()
  legends([])
  if(thin())window.scrollTo({top:0})
}
function cover(shot){
  const btn=button(page,'',()=>enlarge(shot),'cover')
  btn.setAttribute('aria-label','放大'+shot.name+'的街景')
  const im=add(btn,'img')
  im.alt=shot.name
  im.src=shot.image
  add(btn,'span','','⤢')
}
let enlarged=0
function enlarge(shot){
  enlarged=shot.n-1
  $('photo').src=shot.image
  $('photo').alt=shot.name
  const f=$('caption');f.replaceChildren()
  button(f,'←',()=>flip(-1)).title='上一张'
  add(f,'span','',fmt(shot.n)+'　'+shot.name)
  button(f,'→',()=>flip(1)).title='下一张'
  if(!$('album').open)$('album').showModal()
}
function flip(d){enlarge(sights[(enlarged+d+sights.length)%sights.length])}
$('hide').onclick=()=>$('album').close()
$('album').addEventListener('click',e=>{if(e.target===$('album'))$('album').close()})
$('album').addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();flip(e.key==='ArrowLeft'?-1:1)
  }
})
function gallery(){
  subhead('町内风景','放映相册',()=>enlarge(selected))
  const search=add(page,'input','find')
  search.type='search'
  search.placeholder='查找地名或沿途小景'
  search.setAttribute('aria-label','查找地名或沿途小景')
  const strip=add(page,'div','photos')
  const choose=()=>{
    const q=str(search.value)
    strip.replaceChildren()
    for(const v of sights){
      if(q&&!str([v.name,v.district,v.id,v.body,v.n].join('')).includes(q))continue
      const item=button(strip,'',()=>place(v,true),v===selected?'active':'')
      item.title=v.name
      const photo=add(item,'img')
      photo.loading='lazy';photo.alt='';photo.src=v.image
      add(item,'i','',fmt(v.n));item.append(document.createTextNode(v.name))
    }
    if(!strip.children.length)add(strip,'p','muted','没有找到，试试「风铃」或「鱼」。')
  }
  search.oninput=choose
  choose()
}
function region(next){
  zone=next
  const rows=[['全町','town'],['海陆交通','bay'],['冲之岛','island']]
  tabs(rows,zone,region)
  legends(zone==='town'?[]:zone==='bay'?[['#286d5a','电车'],['#b64733','缆车'],['#154567','联络船']]:
    [['#154567','联络船'],['#d05e39','灯塔步道']])
  reframe()
}
function place(v,focus=false){
  const previous=mode
  reset('trip')
  selected=v
  $('enter').href=field(v.id,v.id==='hanabi'?{sky:'night',hanabi:1}:{sky:v.sky})
  hash({view:v.id})
  if(v.y<-420&&zone==='town')zone='island'
  if(v.y>=-420&&zone==='island')zone='town'
  const old=[cx,cy,zoom]
  region(zone)
  if(previous==='trip'&&!focus&&old[2]>1&&!fitNext){
    const [x,y,z]=old
    if(Math.abs(x-v.x)<mapWidth*.442/z&&Math.abs(y-v.y)<mapHeight*.41/z){
      cx=x;cy=y;zoom=z
    }
  }
  if(focus){cx=v.x;cy=v.y;zoom=Math.max(minZoom(),Math.min(4.47,mapWidth/192))}
  kicker('町歩き　/　'+v.district,fmt(v.n)+'　/　'+sights.length)
  cover(v)
  header(v.name)
  add(page,'div','extra','脚下标高 '+v.z.toFixed(1)+' m　·　'+({azur:'晴昼',hikari:'午后',morning:'早雾',apricot:'夕照',indigo:'暮色',night:'夜航'})[v.sky])
  detail(v.body)
  link(page,'从这里开始走',$('enter').href)
  const other=add(page,'div','pair')
  button(other,'看近处街巷',()=>{cx=v.x;cy=v.y;zoom=clamp(mapWidth/131,2.41,8);requestPaint()})
  if(v.id==='minato')link(other,'坐船去分校',field('minato',{ferry:1}),'')
  else if(v.y<-420)link(other,'跟着走灯塔线',field('okishima',{hike:1,sky:v.sky}),'')
  else if(['tobiishi','hotaru'].includes(v.id))link(other,'走进磨坊',field('tobiishi',{parcel:'site-brook-usugoya',visit:1,sky:v.sky}),'')
  else if(v.id==='usu')link(other,'沿溪看萤火',field('hotaru',{parcel:'site-brook-ford',visit:1,sky:'indigo'}),'')
  else if(['matsuri','koori','yagura','yomise'].includes(v.id))link(other,'去桟敷看花火',field('hanabi',{sky:'night',hanabi:1}),'')
  else if(v.id==='film')link(other,'进放映厅',field('film',{seat:'hoshinoza'}),'')
  else button(other,'附近住户',()=>house(nearest(v.x,v.y),true))
  rule()
  gallery()
  detail('用鼠标或手指拖动地图。放大后可点选屋顶，查看一户人家的生活圈。','muted')
  requestPaint()
}
function nearest(x,y){
  let best=Infinity,result
  for(const h of homes){
    const [a,b]=h.front,d=(a-x)**2+(b-y)**2
    if(d<best){best=d;result=h}
  }
  return result
}
function service(key){ showDay=false;needKey=key;house(home,true) }
function daily(i){ showDay=true;stage=i;house(home,true) }
function goTo(q){location.href=walkURL(q)}
function walkURL(q){
  const start=showDay&&stage?walkDay.trips[stage-1].id:home.id
  return field('windroad',{parcel:start,to:q.id})
}
function days(){
  const steps=add(page,'div','stops')
  const dict=Object.keys(coverage)
  const choices=showDay?walkDay.trips:dict.map(k=>street.route(home[k][0]))
  choices.forEach((p,i)=>{
    const chosen=showDay?i===stage:dict[i]===needKey
    const b=button(steps,'',()=>showDay?daily(i):service(dict[i]),'',chosen)
    add(b,'span','',showDay?p.what:coverage[dict[i]].label)
    const caption=add(b,'b','',p.label)
    caption.title=p.label
    add(b,'time','',timeLabel(p.seconds))
    if(showDay&&chosen)add(b,'em','',p.note)
  })
}
function house(h,frame){
  if(!byHome.has(h.id))return
  const changed=home!==h
  if(changed){stage=0;needKey='fresh'}
  if(changed||!street){
    street=around(h.id)
    walkDay=makeDay(h,streets,around,street)
    linksByTime=[[],[]]
    for(const edge of links){
      const t=Math.max(street.time[edge[0]],street.time[edge[1]])
      if(t<=600)linksByTime[t<=300?1:0].push(edge)
    }
  }
  home=h
  reset('life')
  trip=showDay?walkDay.trips[stage]:street.route(home[needKey][0])
  hash({home:h.id,...(showDay?{day:stage}:{need:needKey})})
  $('enter').href=field('windroad',{parcel:h.id})
  kicker('暮らし　/　'+h.town,homes.length+' 户')
  header(h.name)
  add(page,'div','extra',walkDay.role+'　·　'+byDoor.get(h.id).levels+' 层　·　门前标高 '+h.front[2].toFixed(1)+' m')
  const options=add(page,'div','address')
  const district=add(options,'select')
  district.setAttribute('aria-label','街区')
  for(const t of new Set(homes.map(h=>h.town)))option(district,t,t)
  district.value=h.town;district.onchange=()=>house(homes.find(q=>q.town===district.value),true)
  const choose=add(options,'select')
  choose.setAttribute('aria-label','住所')
  for(const q of homes)if(q.town===h.town)option(choose,q.name+' · '+lives[q.activity][0]+'　'+q.id,q.id)
  choose.value=h.id;choose.onchange=()=>house(byHome.get(choose.value),true)
  const box=add(page,'div','segment')
  button(box,'5 · 10 分钟',()=>service(needKey),'',!showDay)
  button(box,'住户的一天',()=>daily(0),'',showDay)
  if(showDay)detail('「'+walkDay.title+'」　全程 '+timeLabel(walkDay.total),'muted')
  days()
  link(page,'跟着走　'+Math.round(trip.metres)+' m · '+timeLabel(trip.seconds),walkURL(trip))
  const other=add(page,'div','pair')
  link(other,'在家门前看看',$('enter').href,'')
  link(other,'去书架旁',field('windroad',{parcel:h.id,shelf:1}),'')
  const keepsake=data.shelf[h.id]
  if(keepsake){
    rule()
    const letter=add(page,'div','letter',keepsake.label+' · '+keepsake.title)
    add(letter,'span','',keepsake.note)
  }
  subhead('','换一户人家',()=>house(homes[(homes.indexOf(h)+157)%homes.length],true))
  rule()
  subhead('全町生活圈')
  const stats=add(page,'div','stats')
  for(const title of ['用途','目标','最远一户'])add(stats,'small','',title)
  for(const a of Object.values(coverage)){
    add(stats,'span','',a.label);add(stats,'b','',a.limit/60+' 分');add(stats,'b','',timeLabel(a.max))
  }
  detail('从家门走到设施入口，按每秒 1.19 米步行，加上坡度和过街耗时。蓝绿线沿步行路网标出用时。职业行程另计，可走得更远。','muted')
  tabs([['附近住户','near'],['出门路线','leg'],['全町','all']],frame?'leg':'near',which=>{
    if(which==='near') {cx=h.front[0];cy=h.front[1];zoom=4.81;requestPaint()}
    if(which==='leg')reframe()
    if(which==='all')fit(viewSets.town)
    for(const [i,id] of ['near','leg','all'].entries())$('layer').children[i].setAttribute('aria-pressed',String(id===which))
  })
  legends([['#138772','5 分钟内'],['#397bbb','10 分钟内'],['#c04b31',showDay?'今日行程':'选中路线']])
  if(frame)reframe()
  requestPaint()
}

function heightAt(t){
  const values=data.contours[cut]
  return values[clamp(Math.floor(t*values.length),0,values.length-1)]
}
function measure(t){
  progress=clamp(t,0,1)
  const [a,z,b,g]=data.sections[cut],height=heightAt(progress)
  $('cursor').style.left=100*progress+'%'
  $('cursor').style.setProperty('--h',100*(z-height)/(z-g)+'%')
  const str='距南端 '+(progress*(b-a)).toFixed(1)+' m　·　标高 '+height.toFixed(1)+' m'
  $('measure').textContent=str
  $('readout').textContent=str
  requestPaint()
}
function section(id){
  cut=id
  reset('cut')
  hash({section:id})
  const entry=chaptersMap[id]
  const [a,z,b,g,plane]=data.sections[id]
  const length=b-a
  $('enter').href=field(entry.id)
  $('strip').src=plates[id]
  $('axis').textContent=entry.letter+' — '+entry.letter+'′　'+entry.name
  $('dimensions').textContent='水平 '+length+' m　·　纵横同尺'
  $('notes').replaceChildren()
  for(const [at,h,title] of entry.labels) {
    const marker=add($('notes'),'span','',title)
    marker.style.left=(at-a)/length*100+'%'
    marker.style.top=(z-h)/(z-g)*100+'%'
  }
  function align(){
    const target=$('line')
    target.style.maxWidth=Math.floor(window.innerHeight*.31*length/(z-g))+'px'
    target.style.margin='auto'
    $('strip').style.aspectRatio=length+'/'+(z-g)
  }
  align()
  measure(({machi:.762,nishi:.52,shima:98/174})[id])
  kicker('地形　/　南北剖面','X = '+plane+' m')
  header(entry.caption);detail(entry.story)
  cover(byView.get(entry.id))
  for(const [key,q] of Object.entries(chaptersMap)){
    const b=button(page,'',()=>section(key),'cutrow',key===cut)
    add(b,'i','',q.letter)
    add(b,'span','',q.name)
    const [from,,to]=data.sections[key]
    add(b,'small','',to-from+' m')
  }
  detail('地图上的虚线是剖切位置。沿下图滑动，红点会在地图上同步移动。剖面自东向西看，左南右北，数值取该处的地面或铺装。','muted')
  link(page,'去'+byView.get(entry.id).name,$('enter').href)
  size()
  reframe()
}
function inspect(e){
  const box=$('line').getBoundingClientRect()
  measure((e.clientX-box.left)/box.width)
}
$('line').onpointerdown=$('line').onpointermove=inspect
$('line').addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
  e.preventDefault()
  measure(progress+(e.key==='ArrowLeft'?-.006:.006))
})
$('tripTab').onclick=()=>{zone='town';place(selected)}
$('lifeTab').onclick=()=>house(home,true)
$('cutTab').onclick=()=>section(cut)
$('enter').textContent='进入小城'
$('plus').onclick=()=>zoomAt(1.5)
$('minus').onclick=()=>zoomAt(1/1.5)
$('fit').onclick=()=>reframe()
function at(x,y){
  const [a,b]=point(x,y)
  let nearest=null,d=13
  const test=(u,v,label,fn,id=null)=>{
    const r=Math.hypot(a-u,b-v)*zoom
    if(r<d){ d=r;nearest={label,fn,id} }
  }
  if(mode==='trip'){
    for(const v of sights)test(v.x,v.y,v.name,()=>place(v))
  } else if(mode==='life'){
    for(const p of pickups)test(...p)
  }
  if(mode==='cut')return
  if(nearest&&d<10)return nearest
  for(const p of doors){
    const [u,v]=p.origin
    const lx=(a-u)*Math.cos(p.yaw)+(b-v)*Math.sin(p.yaw)
    const ly=-(a-u)*Math.sin(p.yaw)+(b-v)*Math.cos(p.yaw)
    if(Math.abs(lx)>p.dims[0]*.522||Math.abs(ly)>p.dims[1]*.522)continue
    const h=byHome.get(p.id)
    if(h)return {label:p.name+' · '+lives[h.activity][0],id:p.id,fn:()=>house(h,true)}
    return {label:p.name+'　↗',fn:()=>{location.href=field('windroad',{parcel:p.id})}}
  }
  return nearest
}
const spot=e=>[e.clientX-map.getBoundingClientRect().left,e.clientY-map.getBoundingClientRect().top]
function hover(e){
  const [a,b]=spot(e),hit=at(a,b)
  const tip=$('tip')
  tip.hidden=!hit
  canvas.classList.toggle('hover',!!hit)
  if(hit){
    tip.textContent=hit.label
    tip.style.left=clamp(a+13,5,mapWidth-tip.offsetWidth-7)+'px'
    tip.style.top=clamp(b+15,5,mapHeight-tip.offsetHeight-7)+'px'
  }
  if(hovered!==hit?.id&&mode==='life'){hovered=hit?.id;requestPaint()}
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  press.set(e.pointerId,{p:spot(e),slide:0})
  $('tip').hidden=true
  if(press.size>1)for(const value of press.values())value.slide=50
})
canvas.addEventListener('pointermove',e=>{
  if(!press.has(e.pointerId)){
    if(press.size===0&&e.pointerType==='mouse')hover(e)
    return
  }
  const item=press.get(e.pointerId)
  const [x,y]=spot(e),[a,b]=item.p
  if(press.size===1){
    cx-=(x-a)/zoom;cy+=(y-b)/zoom;requestPaint()
  } else {
    const [u,v]=[...press.values()].find(q=>q!==item).p
    const old=Math.hypot(u-a,v-b)
    if(old>5)zoomAt(Math.hypot(u-x,v-y)/old,(u+x)*.5,(v+y)*.5)
  }
  item.slide+=Math.hypot(x-a,y-b);item.p=[x,y]
})
canvas.addEventListener('pointerup',e=>{
  const item=press.get(e.pointerId)
  press.delete(e.pointerId)
  if(!item||item.slide>5)return
  const [a,b]=spot(e)
  if(mode==='cut'){
    const [,v]=point(a,b)
    const [s,,n]=data.sections[cut]
    measure((v-s)/(n-s))
  } else at(a,b)?.fn()
})
canvas.addEventListener('pointercancel',e=>press.delete(e.pointerId))
canvas.addEventListener('lostpointercapture',e=>press.delete(e.pointerId))
canvas.addEventListener('pointerleave',()=>{ $('tip').hidden=true })
canvas.addEventListener('wheel',e=>{
  e.preventDefault();$('tip').hidden=true
  zoomAt(Math.exp(clamp(-e.deltaY*.0028,-.47,.47)),...spot(e))
},{passive:false})
canvas.addEventListener('keydown',e=>{
  if(['+','=','-','_'].includes(e.key)){
    e.preventDefault();zoomAt(['+','='].includes(e.key)?1.3:1/1.3)
  }
  if(e.key.startsWith('Arrow')){
    e.preventDefault()
    const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
    const dy=Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown')
    cx+=dx*82/zoom;cy+=dy*82/zoom;requestPaint()
  }
})
let observer=new ResizeObserver(()=>size())
observer.observe(map)
paper.src=plates.map
await paper.decode()
size()
if(params.has('home')){
  if(Object.hasOwn(coverage,params.get('need')))needKey=params.get('need')
  if(params.has('day')){showDay=true;stage=clamp(Math.floor(Number(params.get('day'))||0),0,3)}
  house(home,true)
}else if(Object.hasOwn(chaptersMap,params.get('section'))){
  section(params.get('section'))
}else {
  if(selected.y<-420)zone='island'
  place(selected);reframe()
}
document.body.dataset.ready='1'
