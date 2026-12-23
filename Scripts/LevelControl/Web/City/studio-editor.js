import {studioView,catalog} from './studio-view.js'

const $=id=>document.getElementById(id)
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max))
const init=()=>({sign:'none',windows:[],levels:[],props:[]})
const uses={none:'空置',shop:'商铺',office:'办公',residential:'住宅'}
const signs={none:'无招牌',board:'横招',blade:'侧招',awning:'雨篷'}
const windows={auto:'随立面',wide:'宽窗',narrow:'窄窗',balcony:'阳台',solid:'实墙'}
const options=list=>Object.entries(list).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')
const drawings={
 auto:'M4 5H28V23H4ZM12 5V23M20 5V23M4 11H28',
 wide:'M2 5H30V22H2ZM16 5V22M2 10H30',
 narrow:'M10 3H22V24H10ZM10 10H22',
 balcony:'M7 3H25V17H7ZM16 3V17M2 16H30V24H2ZM8 16V24M16 16V24M24 16V24',
 solid:'M3 4H29V23H3ZM3 10H29M3 17H29M16 4V10M10 10V17M21 10V17M16 17V23',
 table:'M2 7H30V12H2ZM5 12V23M27 12V23M9 12V19M23 12V19',
 bed:'M2 19V3M2 11H9V7H3M9 11H27L30 15V23M2 23V16H30M2 19H30',
 shelf:'M6 3H26V24H6ZM6 10H26M6 17H26M12 4V10M16 11V17M21 17V24',
 sofa:'M6 11V5H26V11M2 11H7V15H25V11H30V21H2ZM16 6V15M6 21V24M26 21V24',
 ac:'M2 5H30V22H2ZM17 13.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0M21 10H26M21 14H26M21 18H26',
 vent:'M6 9L12 3H20L26 9V12H6ZM11 12V21H21V12M6 24H26',
 tank:'M6 7C6 1 26 1 26 7V20C26 26 6 26 6 20ZM6 7C6 13 26 13 26 7M6 16C6 22 26 22 26 16'}
const icon=id=>`<svg aria-hidden="true" viewBox="0 0 32 27"><path d="${drawings[id]}"/></svg>`
const newId=()=> 'p_'+crypto.randomUUID().slice(0,8)
function size(b,row){
 const [a,c,,d]=b.footprintCm
 const len=v=>Math.hypot(v[0]-a[0],v[1]-a[1])
 return row.p1?[row.p1.widthCm,row.p1.depthCm]:b.detail.p1?b.envelopeCm:[len(c),len(d)]
}
// 与后端采用同一建筑局部坐标系。拖动中先给出错误反馈，松手时只生成一条可撤销规则。
export function studioConflict(b,row){
 const s=row.studio
 if(!s)return ''
 const floors=row.floors??b.floors,bays=row.bays??b.detail.bays
 if([...s.windows,...s.levels,...s.props].some(a=>a.floor>floors))return '要移除的楼层仍有手改内容，请先清除该层窗格、用途和家具。'
 if(s.windows.some(a=>a.bay>bays))return '减少开间会移除手改窗格，请先将对应窗格设为随立面。'
 if(s.props.length>24)return '每栋最多布置 24 个手工物件。'
 const [w,d]=size(b,row),placed=[]
 for(const p of s.props){
  if(!p.floor&&row.partner)return '合顶前请先移除屋面设备。'
  const x=p.x*w/100,y=p.y*d/100,[u,v]=catalog[p.kind]
  const a=(p.turn%2?v:u)/2,h=(p.turn%2?u:v)/2
  if(Math.min(x-a,w-x-a,y-h,d-y-h)<34.999)return '物件边缘与外墙需留出 35 cm。'
  if(p.floor===1&&row.corridor&&row.corridor!=='closed'&&Math.abs(x-w*(row.doorPct??50)/100)<a+Math.min(275,w*.14)/2+17.999)return '物件与首层穿廊重叠，请向两侧移动。'
  if(placed.some(r=>r.floor===p.floor&&Math.abs(x-r.x)<a+r.a-.001&&Math.abs(y-r.y)<h+r.h-.001))return '同层物件重叠，请换个位置。'
  placed.push({x,y,a,h,floor:p.floor})
 }
 return ''
}
function install(){
 $('refineDock').insertAdjacentHTML('afterend',`<div id="studioDock" hidden></div>`)
 $('viewport').insertAdjacentHTML('beforeend','<div id="studioDragHint" hidden></div>')
 $('refineEditor').firstElementChild.insertAdjacentHTML('afterend',`<section id="studioPanel" class="roadGroup" hidden>
 <div class="row"><h3 id="studioTitle">楼层</h3><div id="studioLevels"><button id="studioDown" title="下一层 · Page Down">−</button><select id="studioFloor" aria-label="当前楼层"></select><button id="studioUp" title="上一层 · Page Up">＋</button></div></div>
 <div id="studioFace">
 <div class="roadGrid"><label>临街招牌<select id="studioSign">${options(signs)}</select></label><label>入口位置 / %<input type="number" min="10" max="90" required id="studioDoor"></label></div>
 <div class="roadGrid"><label>当前开间<select id="studioBay"></select></label><label>窗型应用到<select id="studioScope"><option value="single">选中窗格</option><option value="floor">这一层</option><option value="all">全部上层</option></select></label></div>
 </div>
 <div id="studioRoom"><div class="roadGrid"><label>本层用途<select id="studioUse">${options(uses)}</select></label><label>复制室内至<select id="studioTarget"></select></label></div><button id="studioCopyFloor">复制用途和家具</button></div>
 <div id="studioItems">
 <div class="row"><select id="studioItem" aria-label="选择物件"></select><button id="studioDelete" title="删除选中物件 · Delete">删除</button></div>
 <div id="studioDetails"><div class="roadGrid"><label>横向 X / %<input id="studioX" type="number" min="0" max="100" required></label><label>纵深 Y / %<input id="studioY" type="number" min="0" max="100" required></label></div>
 <div class="row"><button id="studioRotate" title="顺时针旋转 90° · Q">旋转</button><button id="studioDuplicate" title="在空位复制 · Ctrl + D">复制物件</button></div></div></div>
 <p id="studioTip"></p></section>`)
 $('refinePart').parentElement.insertAdjacentHTML('beforebegin',`<label>快速选用<select id="studioKit">${options({'':'参数立面','metro_facade/grid_400':'地铁 · 玻璃格栅','aurelle/Brick':'Aurelle · 砖墙','aurelle/Ashlar':'Aurelle · 石墙','custom':'自定义构件键…'})}</select></label>`)
}
export function createStudio({scene,read,change,refresh,paint,toast,setView}){
 install()
 const dock=$('studioDock'),panel=$('studioPanel'),note=$('studioDragHint')
 let floor=1,bay=1,propId='',key='',last='',drag=null,preview=null,camera={x:500,y:320,z:1}
 const current=()=>read().row.studio||init()
 const inSheet=()=>read().view!=='map'
 const propFloor=()=>read().view==='roof'?0:floor
 const selected=()=>current().props.find(p=>p.id===propId&&p.floor===propFloor())
 const locked=()=>read().row.locked||read().b?.detail?.fallback
 const update=()=>{refresh();paint()}
 const setFloor=n=>{
  const {b}=read()
  if(!b)return
  floor=clamp(n,1,b.floors);propId='';$('studioScope').value='single';update()
 }
 function patch(fn,extra={}){
  if(read().blocked||locked())return
  const studio=structuredClone(current())
  fn(studio)
  change({...extra,studio})
 }
 function moveProp(data){
  if(selected())patch(s=>Object.assign(s.props.find(p=>p.id===propId),data))
 }
 function useLevel(use,n=floor,items){
  patch(s=>{
   s.levels=s.levels.filter(v=>v.floor!==n)
   if(n>1&&use!=='none')s.levels.push({floor:n,use})
   if(items)s.props=[...s.props.filter(p=>p.floor!==n),...items]
  },n===1?{interior:use}:{})
 }
 function applyWindow(kind){
  const {b}=read(),scope=$('studioScope').value
  if(b.floors===1)return toast('加至两层即可设置上层窗格。')
  if(floor===1)floor=2
  patch(s=>{
   for(let f=2;f<=b.floors;f++)for(let j=1;j<=b.detail.bays;j++){
    if((scope!=='all'&&f!==floor)||(scope==='single'&&j!==bay))continue
    s.windows=s.windows.filter(w=>w.floor!==f||w.bay!==j)
    if(kind!=='auto')s.windows.push({floor:f,bay:j,kind})
   }
  })
  $('studioScope').value='single'
 }
 function add(kind,turn=0,place=null){
  const {b,row}=read(),studio=structuredClone(current())
  const p={kind,turn,id:newId(),floor:propFloor(),x:50,y:50}
  studio.props.push(p)
  if(!place){
   // 先尝试中心，逐环向外找空位。复制时保留物件角度。
   outer:for(let r=0;r<=45;r+=5)for(let i=-r;i<=r;i+=5)for(let j=-r;j<=r;j+=5){
    if(Math.max(Math.abs(i),Math.abs(j))!==r)continue
    p.x=50+i;p.y=50+j
    if(!studioConflict(b,{...row,studio}))break outer
   }
  }else Object.assign(p,place)
  const msg=studioConflict(b,{...row,studio})
  if(msg)return toast(place||studio.props.length>24?msg:'未找到可用空位，请拖动放置或调整已有物件。')
  propId=p.id;change({studio})
 }
 const setOptions=(id,opt,val)=>{
  const node=$(id),html=options(opt)
  if(node.dataset.options!==html){node.innerHTML=html;node.dataset.options=html}
  if(val!=null)node.value=val
 }
 const range=(n,format)=>Object.fromEntries(Array.from({length:n},(_,i)=>[i+1,format(i+1)]))
 function sync(){
  const {view,b,row,blocked,compare}=read()
  const show=view!=='map'&&!!b?.detail
  dock.hidden=panel.hidden=!show
  $('refineDock').hidden=show||!read().active
  if(!show){last='';return}
  if(compare){dock.inert=panel.inert=true;return}
  if(key!==b.id){key=b.id;floor=bay=1;propId='';fit(false)}
  if(last!==view){if(last)fit(false);last=view;$('studioScope').value='single'}
  const s=current(),d=b.detail,roof=view==='roof',room=view==='interior',items=roof||room
  floor=clamp(floor,1,b.floors);bay=clamp(bay,1,d.bays)
  const face=view==='studio'||view==='facade',list=s.props.filter(p=>p.floor===propFloor())
  const inhibit=!!locked(),join=roof&&!!row.partner
  panel.inert=dock.inert=blocked
  $('studioTitle').textContent=roof?'屋面设备':room?'室内布置':face?'临街细节':'楼层剖切'
  $('studioLevels').hidden=roof
  setOptions('studioFloor',range(b.floors,n=>n+' 层'),floor)
  $('studioUp').disabled=floor>=b.floors
  $('studioDown').disabled=floor<=1
  $('studioFace').hidden=!face
  $('studioRoom').hidden=!room&&view!=='section'
  $('studioItems').hidden=!items
  $('studioSign').value=s.sign
  if(document.activeElement!==$('studioDoor'))$('studioDoor').value=row.doorPct??50
  setOptions('studioBay',range(d.bays,n=>'第 '+n+' 间'),bay)
  $('studioUse').value=floor===1?d.interior:s.levels.find(a=>a.floor===floor)?.use||'none'
  const other=range(b.floors,n=>n+' 层')
  delete other[floor]
  setOptions('studioTarget',other)
  $('studioCopyFloor').disabled=inhibit||b.floors===1
  for(const id of ['Sign','Door','Use'])$('studio'+id).disabled=inhibit
  for(const id of ['Bay','Scope'])$('studio'+id).disabled=b.floors<2
  const p=selected()
  setOptions('studioItem',{'':list.length?'已放置 '+list.length+' 件 · 选择物件':'尚未手工布置',...Object.fromEntries(list.map((v,i)=>[v.id,(i+1)+' · '+catalog[v.kind][3]]))},p?.id||'')
  $('studioDelete').disabled=!p||inhibit
  $('studioDetails').hidden=!p
  $('studioDetails').inert=inhibit
  if(p){
   for(const k of ['x','y']){
    const el=$('studio'+k.toUpperCase())
    if(document.activeElement!==el)el.value=p[k]
   }
   $('studioRotate').textContent='旋转 · '+90*p.turn+'°'
  }
  const win=s.windows.find(a=>a.floor===floor&&a.bay===bay)?.kind||'auto'
  const label=face?(floor===1?'上层窗型':floor+'F · '+bay+' 间'):roof?'屋面设备':room?floor+'F 家具':'楼层用途'
  const tools=face?Object.keys(windows):items?(roof?['ac','vent','tank']:['table','bed','sofa','shelf']):Object.keys(uses)
  const html=`<b>${label}</b>`+tools.map(k=>{
   const name=face?windows[k]:items?catalog[k][3]:uses[k]
   const on=face?floor>1&&win===k:items?p?.kind===k:$('studioUse').value===k
   const info=items?'点击放在空位或拖至图中 · '+catalog[k].slice(0,3).join(' × ')+' cm':face?'套用'+name+' · 可选择应用范围':'设置本层为'+name
   return `<button data-studio-tool="${k}" title="${info}" aria-pressed="${!!on}" ${inhibit||join||face&&b.floors<2?'disabled':''}>${drawings[k]?icon(k):''}${name}</button>`
  }).join('')+(view==='section'?'':`<span>${face?'点窗换型':'点选 / 拖入'}</span>`)
  if(dock.dataset.html!==html&&!drag){dock.innerHTML=html;dock.dataset.html=html}
  $('studioTip').textContent=d.fallback?'构件缺失，保留原有编辑。切换下方构件即可恢复。':row.locked?'已锁定，可切换楼层查看。':join?'共用屋顶。先解除合顶再放置设备。':
   face?(b.floors===1?'拖高楼栋至两层可添加窗格。':floor===1?'点上层窗格换型，直接选窗型从 2 层开始。':'点击窗格切换位置，底栏可替换窗型。'):
   items?(p?catalog[p.kind][3]+' · '+catalog[p.kind].slice(0,3).join(' × ')+' cm · X 向右，Y 向楼后。':'从下方拖入物件，或点击自动找空位。'):'逐层检查用途，也可将本层室内复制到另一层。'
  $('hint').textContent=items?'拖放 · Q 旋转 · Del 删除 · F 复位':face?'拖楼高或入口 · PgUp / PgDn 换层 · F 复位':'PgUp / PgDn 换层 · 滚轮缩放 · F 复位'
 }
 $('studioDown').onclick=()=>setFloor(floor-1)
 $('studioUp').onclick=()=>setFloor(floor+1)
 $('studioFloor').onchange=e=>setFloor(+e.target.value)
 $('studioBay').onchange=e=>{bay=+e.target.value;setFloor(Math.max(floor,2))}
 $('studioSign').onchange=e=>patch(s=>{s.sign=e.target.value})
 $('studioKit').onchange=e=>{
  if(e.target.value==='custom')return $('refinePart').focus()
  change({part:e.target.value||null})
 }
 $('studioUse').onchange=e=>useLevel(e.target.value)
 $('studioCopyFloor').onclick=()=>{
  const n=+$('studioTarget').value
  if(n===floor||!n)return
  const s=current(),a=s.props.filter(v=>v.floor===floor).map(p=>({...p,id:newId(),floor:n}))
  if((s.props.some(v=>v.floor===n)||s.levels.some(v=>v.floor===n)||n===1&&read().b.detail.interior!=='none')&&
   !confirm('用当前层的用途和家具替换第 '+n+' 层？可整笔撤销。'))return
  useLevel($('studioUse').value,n,a)
 }
 $('studioItem').onchange=e=>{propId=e.target.value;update()}
 $('studioRotate').onclick=()=>{if(selected())moveProp({turn:(selected().turn+1)%4})}
 $('studioDuplicate').onclick=()=>{const p=selected();if(p)add(p.kind,p.turn)}
 $('studioDelete').onclick=()=>{if(selected())patch(s=>{s.props=s.props.filter(p=>p.id!==propId)})}
 for(const name of ['Door','X','Y']){
  const el=$('studio'+name)
  let previous
  el.onfocus=()=>{previous=el.value}
  el.onkeydown=e=>{
   if(e.key==='Escape'){el.value=previous;e.stopPropagation();el.blur()}
   if(e.key==='Enter')el.blur()
  }
  el.onchange=()=>{
   if(!el.checkValidity()){el.value=previous;return toast('请填写允许范围内的整数。')}
   const n=el.valueAsNumber
   el.blur()
   if(name==='Door')change({doorPct:n})
   else moveProp({[name.toLowerCase()]:n})
  }
 }
 function tool(k){
  if(Object.hasOwn(windows,k))applyWindow(k)
  else if(Object.hasOwn(catalog,k))add(k)
  else useLevel(k)
 }
 dock.onclick=e=>{
  const hit=e.target.closest('button')
  if(hit&&!hit.disabled&&(!e.detail||!Object.hasOwn(catalog,hit.dataset.studioTool)))tool(hit.dataset.studioTool)
 }
 function fit(redraw=true){camera={x:500,y:320,z:1};if(redraw)paint()}
 function zoom(f,p=camera){
  const {x,y,z}=camera,next=clamp(z*f,1,5)
  camera={x:clamp(p.x+(x-p.x)*z/next,0,1000),y:clamp(p.y+(y-p.y)*z/next,0,640),z:next}
  if(next===1)fit(false)
  paint()
 }
 const point=(e,inverse)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
 const inverse=sel=>scene.querySelector(sel)?.getScreenCTM()?.inverse()
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation()}
 for(const [id,f] of [['minus',1/1.2],['plus',1.2]])$(id).addEventListener('click',e=>{
  if(inSheet()){stop(e);zoom(f)}
 },true)
 scene.addEventListener('wheel',e=>{
  if(!inSheet())return
  stop(e)
  const m=inverse('#studioPaper')
  if(!drag&&m)zoom(e.deltaY<0?1.15:1/1.15,point(e,m))
 },{capture:true,passive:false})
 function begin(e,kind,pick,asset){
  const {b,row,blocked}=read()
  if(!b||blocked||drag)return
  const matrix=inverse(['prop','add'].includes(kind)?'[data-studio-plane]':'#studioPaper')
  if(!matrix)return
  if(kind!=='pan'&&locked()&&kind!=='select')return toast('请先解锁楼栋或恢复缺失构件。')
  if(kind==='height'&&(row.p1||row.partner))return toast('需先解除 P1 体块或合顶，才能调整层数。')
  $('viewport').focus({preventScroll:true})
  if(kind==='prop')propId=pick.propId
  drag={kind,pick,asset,matrix,pointer:e.pointerId,screen:[e.clientX,e.clientY],p:point(e,matrix),
   camera:{...camera},b,prop:selected(),moved:false}
  scene.setPointerCapture(e.pointerId)
 }
 dock.addEventListener('pointerdown',e=>{
  const el=e.target.closest('button')
  if(e.button!==0||!el||el.disabled||!Object.hasOwn(catalog,el.dataset.studioTool))return
  stop(e);begin(e,'add',null,el.dataset.studioTool)
 })
 scene.addEventListener('pointerdown',e=>{
  if(!inSheet())return
  stop(e)
  if(e.button===2){cancel();return}
  if(e.button>1)return
  const pick=e.target.closest('[data-studio-drag],[data-studio-floor],[data-studio-sign]')?.dataset
  const kind=e.button===1||e.altKey||!pick?'pan':pick.studioDrag||'select'
  begin(e,kind,pick)
 },true)
 function move(e){
  const g=drag
  if(!g||g.pointer!==e.pointerId)return
  if(!g.moved&&Math.hypot(e.clientX-g.screen[0],e.clientY-g.screen[1])<3)return
  g.moved=true
  const {kind,b,pick,prop}=g,{row}=read(),pos=point(e,g.matrix),dx=pos.x-g.p.x,dy=pos.y-g.p.y
  if(kind==='pan'||kind==='select'){
   if(g.camera.z>1)camera={x:clamp(g.camera.x-dx,0,1000),y:clamp(g.camera.y-dy,0,640),z:g.camera.z}
   paint();return
  }
  preview=structuredClone(b)
  let title
  if(kind==='height'){
   const floors=clamp(b.floors-Math.round(dy/+pick.step),1,12)
   preview.floors=floors;preview.heightCm=floors*330
   g.patch={floors};title=floors+' 层 · '+(floors*3.3).toFixed(1)+' m'
  }else if(kind==='door'){
   const doorPct=clamp((row.doorPct??50)+Math.round(100*dx/(+pick.x1- +pick.x0)),10,90)
   const [a,c,,d]=b.footprintCm
   const shift=v=>[v[0]+(c[0]-a[0])*doorPct/100,v[1]+(c[1]-a[1])*doorPct/100,b.zCm]
   preview.doorCm=shift(a)
   if(b.detail.corridor)preview.detail.serviceDoorCm=shift(d)
   g.patch={doorPct};title='入口位置 · '+doorPct+'%'
  }else{
   const studio=structuredClone(current())
   const target=kind==='add'?{id:'p_00000000',floor:propFloor(),kind:g.asset,turn:0}:studio.props.find(p=>p.id===propId)
   if(!target)return
   if(kind==='add')studio.props.push(target)
   target.x=Math.round(kind!=='add'&&prop?prop.x+dx:pos.x);target.y=Math.round(kind!=='add'&&prop?prop.y+dy:pos.y)
   g.place={x:target.x,y:target.y}
   preview.detail.studio=studio
   g.patch={studio};title=catalog[target.kind][3]+'　X '+target.x+'%　Y '+target.y+'%'
  }
  g.error=studioConflict(b,{...row,...g.patch})
  note.textContent=g.error||title;note.hidden=false;note.classList.toggle('invalid',!!g.error)
  paint()
 }
 function end(){
  const g=drag
  drag=preview=null;note.hidden=true
  if(g&&scene.hasPointerCapture(g.pointer))scene.releasePointerCapture(g.pointer)
  return g
 }
 function cancel(){
  if(!drag)return
  camera=drag.camera;end();update()
 }
 function finish(e){
  if(!drag||drag.pointer!==e.pointerId)return
  stop(e);move(e)
  const g=end(),{kind,pick}=g
  if(g.error){toast(g.error);return update()}
  if(kind==='add'){add(g.asset,0,g.place);return update()}
  if(g.patch){
   if(!read().blocked&&read().b===g.b)change(g.patch)
   return update()
  }
  if(!g.moved&&kind==='select'){
   if(pick.studioSign!=null){
    if(!['facade','studio'].includes(read().view))setView('facade')
    $('studioSign').focus()
   }else{
    if(pick.studioBay)bay=+pick.studioBay
    setFloor(+pick.studioFloor)
   }
  }else{
   if(kind==='pan'&&!g.moved)propId=''
   update()
  }
 }
 scene.addEventListener('pointermove',e=>{if(inSheet()){stop(e);move(e)}},true)
 scene.addEventListener('pointerup',finish,true)
 scene.addEventListener('lostpointercapture',e=>{if(drag?.pointer===e.pointerId)cancel()})
 scene.addEventListener('pointercancel',cancel)
 window.addEventListener('blur',cancel)
 function keydown(e){
  if(!inSheet())return false
  if(drag){if(e.key==='Escape')cancel();return true}
  const k=e.key.toLowerCase()
  if((e.ctrlKey||e.metaKey)&&k!=='d')return false
  if(k==='pageup'||k==='pagedown'){
   if(read().view==='roof')setView('interior')
   setFloor(floor+(k==='pageup'?1:-1));return true
  }
  if(['+','=','-','0'].includes(k)){if(k==='0')fit();else zoom(k==='-'?1/1.2:1.2);return true}
  if(read().view!=='interior'&&read().view!=='roof')return false
  const p=selected()
  if(!p)return false
  if(k==='escape'){propId='';update();return true}
  if(read().blocked||locked())return false
  if(k==='delete')$('studioDelete').click()
  else if(k==='q')$('studioRotate').click()
  else if((e.ctrlKey||e.metaKey)&&k==='d')$('studioDuplicate').click()
  else if(['arrowleft','arrowright','arrowup','arrowdown'].includes(k)){
   const step=e.shiftKey?5:1
   moveProp({x:p.x+step*((k==='arrowright')-(k==='arrowleft')),y:p.y+step*((k==='arrowup')-(k==='arrowdown'))})
  }else return false
  return true
 }
 function sheet(args,box){
  const [x,y,w,h]=box,{x:cx,y:cy,z}=camera
  const contents=studioView({...args,building:preview||args.building,floor,bay,propId})
  $('zoom').textContent=Math.round(z*100)+'%'
  return `<svg id="studioPaper" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${cx-500/z} ${cy-320/z} ${1000/z} ${640/z}">${contents}</svg>`
 }
 return {sync,sheet,fit,key:keydown,close(){end();dock.hidden=panel.hidden=true;last=''},
  capture:()=>({floor,bay,propId,camera}),
  restore(id,data={}){
   key=id;floor=Number.isInteger(data?.floor)?clamp(data.floor,1,12):1;bay=Number.isInteger(data?.bay)?clamp(data.bay,1,6):1
   propId=/^p_[0-9a-f]{8}$/.test(data?.propId)?data.propId:''
   const c=data?.camera
   if(c&&[c.x,c.y,c.z].every(Number.isFinite))camera={x:clamp(c.x,0,1000),y:clamp(c.y,0,640),z:clamp(c.z,1,5)}
   else fit(false)
   last=''
  }}
}

