// 仅管理编辑器视图。读取试排快照，定位时交回对象类型和稳定 ID，不改变城市规则。
const $=id=>document.getElementById(id)
const layers={
 buildings:['楼栋','屋顶、外墙与入口'],parcels:['地块','地界与沿街分宗'],
 roads:['道路','铺装、步道与标线'],fixtures:['街具','路灯与信号灯'],
 greenery:['绿化','庭院与沿街树木'],ground:['地面','街坊、巷道与底图'],
 labels:['标注','街坊编号与层数'],shadows:['投影','楼栋的地面投影']
}
const types={building:'楼栋',parcel:'地块',road:'路段',block:'街坊',district:'片区'}
const layerFor={building:'buildings',parcel:'parcels',road:'roads',block:'ground',district:'roads'}
const keys={v:'选择',r:'道路',d:'片区',h:'街坊',j:'精修',m:'测线',c:'检查',f:'全图',b:'对照',1:'平面',2:'体量',3:'立面'}
const keyOrder=['v','r','d','h','j','m','c','f','b','1','2','3']
const assignable=k=>/^[a-z0-9]$/.test(k)&&!'tklpgux456'.includes(k)
const pad=i=>String(i+1).padStart(2,'0')
const norm=s=>String(s).normalize('NFKC').toLowerCase().replace(/[\s#＃]/g,'')
const fmt=n=>Number(n||0).toLocaleString('zh-CN',{maximumFractionDigits:0})
const area=v=>Number.isFinite(v)?fmt(v)+' ㎡':''
const icon=d=>`<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${d}"/></svg>`
const glyph={
 layers:'M2 7l10-5 10 5-10 5zm0 5 10 5 10-5M2 17l10 5 10-5',
 search:'M19 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2.5 6.5L22 22',
 keys:'M2 5h20v14H2zM6 9h.4M10 9h.4M14 9h.4M18 9h.4M6 12h.4M10 12h.4M14 12h.4M18 12h.4M8 15h8',
 close:'M6 6l12 12M18 6 6 18',
 eye:'M2 12Q12-2 22 12 12 26 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 off:'M3 3l18 18M2 12q2-3 5-5m4-2q6 0 11 7l-3 4M2 12q6 9 15 6',
 target:'M3 12h5m8 0h5M12 3v5m0 8v5M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0'
}
const menus={search:['sceneSearchToggle','搜索','搜索与定位','/'],layers:['sceneLayerToggle','图层','地图图层','L'],keys:['sceneKeysToggle','按键','快捷键','']}
const action=(type,i)=>types[type]+' '+pad(i)
const pointCenter=b=>{
 const ring=b.polygonCm||b.boundaryCm||[]
 return ring.reduce(([x,y],[u,v])=>[x+u/ring.length,y+v/ring.length],[0,0])
}

// 楼号沿用精修面板顺序，街坊按总图从北向南编号。绝不对原数组排序。
export function sceneIndex(data){
 const {rules={},geometry:g={}}=data||{},f=g?.frontage||{}
 const roads=rules.roads||[],blocks=(g?.blocks||[]).map(b=>({b,p:pointCenter(b)}))
  .sort((a,b)=>Math.round((b.p[1]-a.p[1])/100)||a.p[0]-b.p[0])
 const blockNames=new Map(blocks.map(({b},i)=>[b.id,action('block',i)]))
 const roadNames=new Map(roads.map((r,i)=>[r.id,r.name||action('road',i)]))
 const rows=[]
 function add(type,id,i,details,aliases=[]){
  if(!id)return
  const label=action(type,i),meta=details.filter(Boolean).join(' · ')
  const terms=[label,types[type]+(i+1),...aliases].map(norm)
  rows.push({id,type,label,meta,number:i+1,terms,token:norm(id),detail:norm(meta)})
 }
 const context=b=>[blockNames.get(b.blockId),roadNames.get(b.roadId)]
 for(const [i,b] of (f.buildings||[]).entries()){
  add('building',b.id,i,[b.floors+' 层',...context(b),b.detail?.p1?'P1':''],[i+1+'号楼',i+1+'栋','楼'+(i+1),'建筑'+(i+1)])
 }
 for(const [i,p] of (f.parcels||[]).entries())add('parcel',p.id,i,[area(p.areaM2),...context(p)],['宗地'+(i+1)])
 for(const [i,r] of roads.entries())add('road',r.id,i,[r.name||'未命名道路',r.c1?'曲线':'直线',r.locked?'锁定':''],['道路'+(i+1),r.name||''])
 for(const [i,{b}] of blocks.entries())add('block',b.id,i,[area(b.areaM2),b.roadIds?.length?b.roadIds.length+' 段道路':''])
 for(const [i,row] of (rules.districts||[]).entries()){
  const {options:o,grid}=row
  add('district',o.id,i,[grid?grid.cols+' 列 × '+grid.rows+' 行':'',row.roadIds.length+' 段道路'])
 }
 return rows
}
export function searchScene(rows,input='',filter=''){
 const q=norm(input),digits=/^\d+$/.test(q)
 const matches=[]
 for(const item of rows){
  if(filter&&item.type!==filter)continue
  let score=0
  if(q){
   if(item.token===q)score=7
   else if(item.terms.includes(q)||digits&&item.number===Number(q))score=6
   else if(item.terms.some(t=>t.startsWith(q)))score=5
   else if(item.token.startsWith(q))score=4
   else if(item.terms.some(t=>t.includes(q)))score=3
   else if(!digits&&item.token.includes(q))score=2
   else if(!digits&&item.detail.includes(q))score=1
   else continue
  }
  matches.push({item,score})
 }
 return matches.sort((a,b)=>b.score-a.score).map(x=>x.item)
}
function validState(data){
 const saved=data?.bindings,bindings={}
 if(saved&&typeof saved==='object'){
  for(const key of keyOrder){
   const v=saved[key]
   if(typeof v==='string'&&assignable(v)&&v!==key)bindings[key]=v
  }
 }
 const hidden=new Set(Array.isArray(data?.hidden)?data.hidden.filter(k=>Object.hasOwn(layers,k)):[])
 const valid=new Set(keyOrder.map(k=>bindings[k]||k)).size===keyOrder.length
 return {hidden,bindings:valid?bindings:{}}
}
function install(){
 const toolbar=Object.entries(menus).map(([k,[id,title,long,shortcut]])=>
  `<button id="${id}" data-scene-menu="${k}" title="${long}${shortcut?'　'+shortcut:''}" aria-label="${long}" aria-controls="scenePanel" aria-expanded="false">${icon(glyph[k])}<span>${title}</span></button>`).join('')
 const layerList=Object.entries(layers).map(([k,[title,hint]])=>
  `<button data-layer="${k}" type="button" title="${hint}" aria-pressed="true"><i></i><span>${title}</span>${icon(glyph.eye)}${icon(glyph.off)}</button>`).join('')
 const keyList=keyOrder.map(k=>`<button data-bind="${k}" type="button"><span>${keys[k]}</span><kbd></kbd></button>`).join('')
 const filters=Object.entries({'':'全部',...types}).map(([k,v])=>`<button data-find-filter="${k}">${v}</button>`).join('')
 $('compare').insertAdjacentHTML('beforebegin',`<div id="sceneTools" role="group" aria-label="视口工具">${toolbar}</div>`)
 // 窄屏工具条可横向滚动。面板独立浮在画布上，避免被工具条裁切。
 $('canvas').insertAdjacentHTML('beforeend',`<section id="scenePanel" hidden aria-labelledby="sceneHeading">
   <div class="scenePanelTitle"><h3 id="sceneHeading"></h3><button id="sceneClose" aria-label="关闭" title="关闭　Esc">${icon(glyph.close)}</button></div>
   <div id="sceneLayers" data-panel="layers" hidden>
    <div id="sceneLayerList">${layerList}</div>
    <div class="scenePanelFoot"><span id="sceneVisibleCount"></span><button class="text" id="sceneShowAll">全部显示</button></div>
   </div>
   <div id="sceneSearch" data-panel="search" hidden>
    <label class="sceneQuery">${icon(glyph.search)}<input type="search" id="sceneQuery" role="combobox" aria-label="搜索对象" autocomplete="off" placeholder="输入楼号、路名或稳定 ID" aria-controls="sceneMatches" aria-autocomplete="list" aria-expanded="true" maxlength="128"></label>
    <div id="sceneFilters">${filters}</div>
    <div id="sceneMatches" role="listbox" aria-label="搜索结果"></div>
    <div class="scenePanelFoot"><span id="sceneFound" role="status"></span><span>↑ ↓ 选择　Enter 定位</span></div>
   </div>
   <div id="sceneKeys" data-panel="keys" hidden>
    <div id="sceneBindList">${keyList}</div>
    <p id="sceneBindHint" role="status"></p>
    <div class="scenePanelFoot"><span>L 图层　/ 搜索</span><button class="text" id="sceneKeysReset">恢复默认</button></div>
   </div>
 </section>`)
}

export function createSceneTools({read,locate,toast,changed}){
 install()
 const scene=$('scene'),panel=$('scenePanel'),toolbar=$('sceneTools')
 const query=$('sceneQuery'),list=$('sceneMatches')
 let hidden=new Set(),bindings={},open='',capturing=''
 let index=[],source=null,filter='',hits=[],cursor=0,pending=false
 const name=key=>(bindings[key.toLowerCase()]||key).toUpperCase()
 const owner=key=>keyOrder.find(k=>(bindings[k]||k)===key)
 const remap=e=>{
  const k=e.key.toLowerCase()
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return k
  return owner(k)||(Object.hasOwn(bindings,k)?'':k)
 }
 const tips={}
 for(const el of document.querySelectorAll('#tools [data-tool],#views [data-view],#compare,#fit')){
  const value=el.title
  const command=el.id==='compare'?'b':value.slice(-1).toLowerCase()
  if(keyOrder.includes(command))tips[command]={el,value}
 }
 function paintLayers(){
  if(hidden.size)scene.dataset.hiddenLayers=[...hidden].join(' ')
  else delete scene.dataset.hiddenLayers
  const button=$('sceneLayerToggle')
  button.classList.toggle('custom',hidden.size>0)
  button.title=hidden.size?'地图图层　已隐藏 '+hidden.size+' 层（L）':'地图图层　L'
  for(const item of $('sceneLayerList').children)item.setAttribute('aria-pressed',!hidden.has(item.dataset.layer))
  $('sceneVisibleCount').textContent='已显示 '+(Object.keys(layers).length-hidden.size)+' / '+Object.keys(layers).length+' 层'
  $('sceneShowAll').disabled=!hidden.size
 }
 function paintKeys(hint='',error=false){
  for(const button of $('sceneBindList').children){
   const k=button.dataset.bind,waiting=k===capturing
   button.setAttribute('aria-pressed',waiting)
   button.classList.toggle('custom',Object.hasOwn(bindings,k))
   button.querySelector('kbd').textContent=waiting?'…':name(k)
   button.setAttribute('aria-label',keys[k]+'　'+(waiting?'请按新键':name(k)))
  }
  for(const [key,{el,value}] of Object.entries(tips))el.title=value.replace(key.toUpperCase(),name(key))
  const message=$('sceneBindHint')
  message.textContent=hint||(capturing?'为「'+keys[capturing]+'」按一个新键，Esc 取消。':'点击操作后按一个字母或数字。组合键保留原功能。')
  message.classList.toggle('error',error)
  $('sceneKeysReset').disabled=!Object.keys(bindings).length
 }
 function bind(k){
  if(!assignable(k)){
   paintKeys('这个键已保留。请按其他字母或数字，Esc 取消。',true)
   return
  }
  const taken=owner(k)
  if(taken&&taken!==capturing){
   paintKeys(k.toUpperCase()+' 已用于「'+keys[taken]+'」，请换一个键。',true)
   return
  }
  const target=capturing
  capturing=''
  if(k===target)delete bindings[target]
  else bindings[target]=k
  paintKeys('「'+keys[target]+'」已绑定 '+name(target)+'。')
  if(!taken)changed()
 }
 function render(){
  // 常规平移、缩放与鼠标移动不扫描 SVG。仅在搜索展开且方案替换后重新建索引。
  if(open!=='search')return
  const data=read().data
  if(source!==data){
   source=data
   index=sceneIndex(data)
   matches()
  }
 }
 function close(restoreFocus=false){
  if(!open)return
  const button=$(menus[open][0])
  open=capturing=''
  button.setAttribute('aria-expanded',false)
  panel.hidden=true
  if(restoreFocus)button.focus({preventScroll:true})
 }
 function toggle(which){
  if(open===which)return close(true)
  close()
  open=which
  panel.hidden=false
  const [id,,title]=menus[which]
  $(id).setAttribute('aria-expanded',true)
  $('sceneHeading').textContent=title
  for(const el of panel.querySelectorAll('[data-panel]'))el.hidden=el.dataset.panel!==which
  if(which==='search'){
   source=read().data
   index=sceneIndex(source)
   matches()
   query.focus({preventScroll:true});query.select()
  }else{
   if(which==='keys')paintKeys()
   panel.querySelector(which==='keys'?'[data-bind]':'[data-layer]').focus({preventScroll:true})
  }
 }
 function setCursor(i){
  if(!hits.length)return
  list.children[cursor]?.setAttribute('aria-selected',false)
  cursor=(i+hits.length)%hits.length
  if(cursor>=list.children.length)appendHits(cursor+1)
  const option=list.children[cursor]
  option.setAttribute('aria-selected',true)
  query.setAttribute('aria-activedescendant',option.id)
  option.scrollIntoView({block:'nearest'})
 }
 function appendHits(count){
  const fragment=document.createDocumentFragment()
  for(let i=list.children.length;i<Math.min(count,hits.length);i++){
   const item=hits[i],el=document.createElement('button')
   el.id='sceneHit'+i
   el.type='button'
   el.tabIndex=-1
   el.setAttribute('role','option')
   el.setAttribute('aria-selected',i===cursor)
   el.dataset.findId=item.id
   el.dataset.findType=item.type
   el.dataset.hit=i
   const concealed=hidden.has(layerFor[item.type])
   el.title=item.label+'　'+item.meta+'　'+item.id+(concealed?'　定位时显示图层':'')
   el.innerHTML='<b></b><span></span><small></small>'+icon(glyph.target)
   el.querySelector('b').textContent=item.label
   el.querySelector('span').textContent=concealed?'显示图层并定位':item.meta
   el.querySelector('small').textContent=item.id
   fragment.append(el)
  }
  list.append(fragment)
 }
 function matches(){
  hits=searchScene(index,query.value,filter)
  cursor=0
  for(const btn of $('sceneFilters').children)btn.setAttribute('aria-pressed',btn.dataset.findFilter===filter)
  list.replaceChildren()
  list.scrollTop=0
  $('sceneFound').textContent=hits.length+' 个对象'
  if(hits.length){
   appendHits(32)
   query.setAttribute('aria-activedescendant','sceneHit0')
  }else{
   query.removeAttribute('aria-activedescendant')
   list.textContent=index.length?'没有匹配的对象，请更换类型或关键词。':'当前视图暂无可定位的路网对象。'
  }
 }
 async function go(item){
  if(!item||pending)return
  pending=true
  try{
   const {type,id}=item
   if(await locate({type,id})===false)return
   if(hidden.delete(layerFor[type])){paintLayers();changed()}
   close()
   $('viewport').focus({preventScroll:true})
  }catch(e){toast(e.message||'当前对象无法定位。')}
  finally{pending=false}
 }
 function key(e){
  if(e.isComposing)return false
  if(capturing){
   if(e.key==='Tab'){capturing='';paintKeys();return false}
   if(e.key==='Escape'){capturing='';paintKeys();return true}
   if(e.key==='Shift'||e.key==='Control'||e.key==='Meta'||e.key==='Alt')return true
   if(!e.repeat)bind(e.ctrlKey||e.altKey||e.metaKey?'':e.key.toLowerCase())
   return true
  }
  if(e.key==='Escape'&&open){close(true);return true}
  if(e.ctrlKey||e.altKey||e.metaKey||e.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return false
  const k=e.key.toLowerCase()
  if(k!=='/'&&k!=='l'){
   if(open&&(owner(k)||k==='t'||k==='k'))close()
   return false
  }
  if(!e.repeat)toggle(k==='l'?'layers':'search')
  return true
 }
 toolbar.onclick=e=>{
  const action=e.target.closest('[data-scene-menu]')
  if(action)toggle(action.dataset.sceneMenu)
 }
 $('sceneClose').onclick=()=>close(true)
 $('sceneLayerList').onclick=e=>{
  const button=e.target.closest('[data-layer]')
  if(!button)return
  const id=button.dataset.layer
  if(!hidden.delete(id))hidden.add(id)
  paintLayers()
  changed()
 }
 $('sceneShowAll').onclick=()=>{hidden.clear();paintLayers();changed()}
 $('sceneBindList').onclick=e=>{
  const button=e.target.closest('[data-bind]')
  if(!button)return
  capturing=capturing===button.dataset.bind?'':button.dataset.bind
  paintKeys()
 }
 $('sceneKeysReset').onclick=()=>{bindings={};capturing='';paintKeys('已恢复默认快捷键。');changed()}
 $('sceneFilters').onclick=e=>{
  const btn=e.target.closest('[data-find-filter]')
  if(!btn)return
  filter=btn.dataset.findFilter
  matches()
  query.focus({preventScroll:true})
 }
 list.onclick=e=>{
  const btn=e.target.closest('[data-hit]')
  if(btn)go(hits[+btn.dataset.hit])
 }
 list.onscroll=()=>{
  if(list.scrollTop+list.clientHeight+80>=list.scrollHeight&&list.children.length<hits.length)
   appendHits(list.children.length+32)
 }
 query.oninput=matches
 query.onkeydown=e=>{
  e.stopPropagation()
  if(e.isComposing)return
  if(e.key==='Escape')close(true)
  else if(e.key==='Enter')go(hits[cursor])
  else if(e.key==='ArrowUp'||e.key==='ArrowDown')setCursor(cursor+(e.key==='ArrowDown'?1:-1))
  else return
  e.preventDefault()
 }
 const preventShortcut=e=>{if(!capturing&&[' ','Enter'].includes(e.key))e.stopPropagation()}
 toolbar.addEventListener('keydown',preventShortcut)
 panel.addEventListener('keydown',preventShortcut)
 function outside(e){
  if(open&&!toolbar.contains(e.target)&&!panel.contains(e.target))close()
 }
 document.addEventListener('pointerdown',outside,true)
 document.addEventListener('focusin',outside)
 function snapshot(){return {hidden:[...hidden],bindings:{...bindings}}}
 function restore(data){
  close()
  const saved=validState(data)
  hidden=saved.hidden
  bindings=saved.bindings
  filter='';query.value=''
  paintLayers()
  paintKeys()
 }
 restore()
 return {render,key,remap,name,snapshot,restore}
}
