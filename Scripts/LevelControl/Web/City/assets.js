'use strict'
const $ = id => document.getElementById(id)
const file = location.protocol === 'file:'
const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[s])
const fmt = n => n.toLocaleString('en-US')
const num = n => +Number(n).toFixed(3)
const xyz = v => v.map(num).join(' × ')
const size = 24
let db, rows, byKey, packs, partsBySource, shown = [], tab='catalog', source='', quick='official', tier='', page=0, layout='cards'
let selected='', selectedPack='retail', rule=0, timer, pending, waiting=false
const token = file ? '' : location.hash.slice(1) || sessionStorage.getItem('city-key')
if (!file) {
  window.opener = null
  $('hudsonScene').hidden = false
  $('hudsonScene').onclick = () => window.open('/hudson.html','_blank')
  if (location.hash) {
    sessionStorage.setItem('city-key',token)
    history.replaceState(null,'',location.pathname)
  }
}

async function request(route, data={}) {
  const res=await fetch('/city/v1/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Layout-Token':token},body:JSON.stringify(data)})
  if(!res.ok){
    const body=await res.json().catch(()=>({}))
    throw new Error(body.message || '城市服务需要重新启动，请先保存编辑内容。')
  }
  return route==='assetimage' ? res.blob() : res.json()
}
function notice(text) {
  clearTimeout(timer)
  $('toast').hidden=false
  $('toast').textContent=text
  timer=setTimeout(()=>$('toast').hidden=true,3700)
}
function options(items, label) {
  return '<option value="">'+esc(label)+'</option>'+items.map(([v,n])=>`<option value="${esc(v)}">${esc(n)}</option>`).join('')
}
function resetFilters(){
  source=quick=tier=''
  for(const id of ['query','type','pack','stage'])$(id).value=''
}
function record(r) { return db.records[r.key] || {} }
function assigned(r) { return record(r).pack ?? r.pack ?? '' }
const passed=r=>db.approved.includes(r.key)
const verdict=r=>{
  if(passed(r))return '已入库'
  if(r.pbr.state==='已排除'||r.pbr.state==='仅引用')return r.pbr.state
  const prev=record(r)
  if(prev.fingerprint===r.fingerprint&&prev.stage==='未通过')return '未通过'
  return r.pbr.state==='已入库'?'待复核':r.pbr.state
}
const screens=['待复核','未通过','已排除','仅引用']
function stage(r){
  const state=record(r)
  if(passed(r))return '已验收'
  if(r.missing || (state.fingerprint && state.fingerprint!==r.fingerprint) || state.stage==='已验收')return '待复验'
  return state.stage || (r.pbr?.state==='未通过'?'待改造':r.pbr?.state==='待复核'?'待验收':'待评估')
}
const packRow=p=>({key:'pack/'+p.id, title:p.name, fingerprint:db.tasks[p.id]})
const sourceName=r=>db.sources[r.source] || r.source
const eligible=r=>['母件','单件'].includes(r.type) && r.meshes.length>0
const tag=label=>`<span class="tag ${({'P0':'p0','已验收':'ok','阻塞':'alert','待复验':'alert','已入库':'ok','未通过':'alert','已排除':'alert','待复核':'p0'})[label]||''}">${esc(label)}</span>`
const cap=(left,right='')=>`<div class="cap">${esc(left)}${right}</div>`
const btn=(data,key,label,cls='link')=>`<button class="${cls}" data-${data}="${esc(key)}">${esc(label)}</button>`
const desc=items=>'<dl>'+items.filter(([,v])=>v!==undefined && v!==null && v!=='').map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')+'</dl>'
const info=(title,html)=>`<details><summary>${esc(title)}</summary>${html}</details>`
const code=s=>`<span class="mono">${esc(s)}</span>`
const icons = new Map()
const loading=new Map()
let generation=0
async function loadPhoto(img){
  const key=img.dataset.photo
  if(!byKey.has(key))return
  if(file){
    img.src=new URL('../../../../'+byKey.get(key).image,location.href)
    return
  }
  try{
    if(!icons.has(key)){
      if(!loading.has(key)){
        const current=generation
        loading.set(key,request('assetimage',{key}).then(blob=>{
          if(current===generation)icons.set(key,URL.createObjectURL(blob))
        }).finally(()=>{if(current===generation)loading.delete(key)}))
      }
      await loading.get(key)
    }
    if(img.isConnected && icons.has(key))img.src=icons.get(key)
  }catch{
    if(img.isConnected)img.alt='预览不可用'
  }
}
const observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);loadPhoto(e.target)}
},{rootMargin:'120px'})
function preparePhotos(){
  observer.disconnect()
  for(const img of document.querySelectorAll('[data-photo]:not([src])'))observer.observe(img)
}
// 无照片时只画尺寸包围盒，不把它标为模型预览。
function diagram(r){
  if(!r.size || !r.size.every(x=>x>0))return `<b>${esc(r.type)}</b><small>${r.count} 个构件</small>`
  const [x,y,z]=r.size, scale=Math.min(130/(x+y),88/(z+.32*(x+y)))
  const pt=(a,b,c)=>[80+(a*x-b*y-.5*(x-y))*scale,50+(.32*(a*x+b*y-.5*(x+y))-(c-.5)*z)*scale]
  const face=(fill,...coords)=>`<polygon fill="${fill}" stroke="#667981" stroke-width=".8" points="${coords.map(c=>pt(...c).join(',')).join(' ')}"/>`
  return '<svg viewBox="0 0 160 102" aria-hidden="true">'+
    face('#a0b1bc',[1,0,0],[1,1,0],[1,1,1],[1,0,1])+face('#c1cdd5',[0,1,0],[1,1,0],[1,1,1],[0,1,1])+
    face('#edf2f5',[0,0,1],[1,0,1],[1,1,1],[0,1,1])+'</svg><small>尺寸示意 · cm</small>'
}
function photo(r, enlarge=false){
  if(!r.image)return `<span class="photo no-image">${diagram(r)}</span>`
  const img=`<img data-photo="${esc(r.key)}" alt="${esc(r.title)}">`
  return enlarge?`<button class="photo" data-zoom="${esc(r.key)}" title="查看原图">${img}</button>`:`<span class="photo">${img}</span>`
}
const highlighted=['hudson/bookshop','hudson/limestone','hudson/library','hudson/cafe',
 'hudson/hud_segment_fit','hudson/orn_capital','hudson/shop_portal','hudson/escape_rise',
 'hudson/spring_temple_fit','hudson/hd_lib_reading','hudson/orn_lion','hudson/hd_attic',
 'hudson/cafe_brasserie','hudson/hd_lib_wreath','hudson/orn_corbel','hudson/orn_eagle',
 'garden/p03_capital_l','garden/p03_capital_r','metro_facade/shop_400','aurelle/gallery','wuchang/portico','street_props_v4/AvenueLamp',
 'metro_facade/door_200','city/hood','aurelle/juliet','metro_facade/round_r200',
 'aurelle/terrace','city/ac','street_props_v4/SlatBench','wuchang/portal_rosso_open','aurelle/clock',
 'metro_facade/curtain_400','city/tree']
function setup(snapshot){
  generation++
  for(const url of icons.values())URL.revokeObjectURL(url)
  icons.clear();loading.clear()
  db={revision:0, records:{}, approved:snapshot.rows.filter(r=>r.pbr.state==='已入库').map(r=>r.key), ...snapshot}
  packs=new Map(db.plan.packs.map(p=>[p.id,p]))
  byKey=new Map(db.rows.map(r=>[r.key,r]))
  const order=r=>highlighted.includes(r.key)?highlighted.indexOf(r.key):r.pack?100:r.image?200:r.source==='rain_city'?400:300
  rows=[...db.rows].sort((a,b)=>order(a)-order(b))
  partsBySource=new Set(rows.filter(eligible).map(r=>r.source))
  for(const r of rows){
    r.search=[r.title,r.key,r.master,sourceName(r),r.group,r.tag,r.host,r.material,r.original,
      ...r.meshes,...(r.linked||[]),...(r.slots||[]),...(r.connectors||[]),...(r.ports||[]).map(p=>p.type),
      ...Object.keys(r.sockets||{}),...(r.sequence||[])].join(' ').toLowerCase()
  }
  const fill=(id,entries,label)=>{
    const old=$(id).value
    $(id).innerHTML=options(entries,label)
    if(entries.some(([k])=>k===old))$(id).value=old
  }
  fill('type',['母件','单件','装配','示例','原件','楼栋','广告','标线','分组','整场'].map(k=>[k,k]),'全部类型')
  fill('pack',db.plan.packs.map(p=>[p.id,p.name]),'全部开发包')
  fill('stage',[...db.stages,'待复验'].map(s=>[s,s]),'开发状态')
  $('copyList').disabled=false
  updateConnection()
  render()
}
function updateConnection(){
  $('connection').classList.toggle('online',!file)
  $('connection').textContent=file?'离线图录 · 只读':'进度已连接 · R'+db.revision
}
async function reload(){
  $('refresh').disabled=true
  $('connection').textContent='正在读库…'
  try{
    if(file){
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script')
        script.src='../../../../Docs/城市资产/inventory.js'
        script.onload=resolve
        script.onerror=()=>reject(new Error('未找到离线清单。请使用项目根目录 Start-CityAssets.cmd。'))
        document.head.append(script)
      })
      setup(window.cityInventory)
    }else setup(await request('assets'))
  }catch(e){
    $('connection').textContent='未能更新'
    if(!db)$('facts').textContent='请通过 Start-CityAssets.cmd 打开，或重启城市工作台后从资产库进入。'
    notice(e.message)
  }finally{$('refresh').disabled=false}
}
function sideLink(key,v,name,count,active){
  return `<button data-${key}="${esc(v)}" class="sidelink ${active?'active':''}" aria-pressed="${active}">${esc(name)}<span>${esc(count)}</span></button>`
}
const guide=file?'离线快照仅供查阅。打开 Start-CityAssets.cmd 可重新核对版本和登记进度。':'仅写实材质和模型细节均通过的构件进入正式库。模型或材质变更后重新审核。'
const visibleSource=(r,k)=>r.source===k&&verdict(r)!=='已排除'&&
  (!partsBySource.has(k)||eligible(r)||(k==='hudson'&&r.type==='装配'))
function sidebar(){
  const count=fn=>fmt(rows.filter(fn).length)
  if(tab==='catalog'){
    const actual=new Set(rows.map(r=>r.source))
    const preferred=['hudson','metro_facade','aurelle','city','street_props_v4','garden','wuchang','rain_city']
    const ordered=[...new Set([...preferred,...actual])].filter(k=>actual.has(k))
    $('side').innerHTML='<h3>写实 PBR 审核</h3>'+sideLink('quick','official','正式库',fmt(db.approved.length),quick==='official')+
      sideLink('source','','审核暂存区',count(r=>!passed(r)&&verdict(r)!=='已排除'&&verdict(r)!=='仅引用'),source==='' && !quick)+
      screens.map(k=>sideLink('quick',k,k,count(r=>verdict(r)===k),quick===k)).join('')+
      '<hr><h3>来源目录</h3>'+
      ordered.map(k=>sideLink('source',k,db.sources[k]||k,count(r=>visibleSource(r,k)),source===k)).join('')+
      '<hr><h3>开发跟踪</h3>'+[['pool','已归包',r=>assigned(r)],['review','阻塞和待复验',r=>['阻塞','待复验'].includes(stage(r))],
        ['edited','已登记',r=>db.records[r.key]]].map(([k,n,fn])=>sideLink('quick',k,n,count(fn),quick===k)).join('')
  }else if(tab==='plan'){
    const link=(v,n)=>sideLink('tier',v,n,db.plan.packs.filter(p=>!v||p.priority===v).reduce((a,p)=>a+p.target,0)+' 件',tier===v)
    $('side').innerHTML='<h3>规划估算</h3>'+link('','全部开发包')+link('P0','P0 · 首批')+link('P1','P1 · 扩展')+link('P2','P2 · 专项')+
      '<hr><p class="aside-note">数量是规划参考。优先复验现有件，再决定补件数量。装配、原景摆放与广告记录不计入单件验收数。</p>'
  }else{
    $('side').innerHTML='<h3>生成器</h3>'+db.plan.generators.map(([name,layer],i)=>sideLink('rule',i,name,layer,i===rule)).join('')
  }
  $('side').insertAdjacentHTML('beforeend','<hr><p class="aside-note">'+guide+'</p>')
}
function render(){
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===tab))
  $('filters').hidden=tab!=='catalog'
  $('copyList').hidden=tab==='rules'
  $('pages').hidden=tab!=='catalog'
  $('results').className=''
  sidebar()
  if(tab==='catalog')renderCatalog()
  else if(tab==='plan')renderPlan()
  else renderRules()
  preparePhotos()
}
function filterRows(){
  const q=$('query').value.toLowerCase().trim().split(/\s+/)
  const type=$('type').value,pack=$('pack').value,s=$('stage').value
  return rows.filter(r=>{
    if(verdict(r)==='已排除'&&quick!=='已排除')return false
    if(!source && !quick && (passed(r)||verdict(r)==='仅引用'))return false
    if(source && !visibleSource(r,source) || type && type!==r.type || pack && assigned(r)!==pack || s && stage(r)!==s)return false
    if(quick==='pool' && !assigned(r) || quick==='review' && !['阻塞','待复验'].includes(stage(r)) ||
       quick==='official' && !passed(r) || quick==='edited' && !db.records[r.key] ||
       screens.includes(quick) && verdict(r)!==quick)return false
    return q.every(k=>r.search.includes(k) || (record(r).owner||'').toLowerCase().includes(k))
  })
}
function item(r){
  const cls=r.key===selected?' chosen':''
  const title=r.title.replace(/^(星仪|城市) · /,'').split(' · SM_')[0]
  const name=`<strong>${esc(title)}</strong><small class="mono truncate">${esc(r.key)}</small>`
  const label=verdict(r)
  const inner=layout==='cards'?`<span class="cardText">${name}<span class="meta">${esc(sourceName(r))}${tag(label)}</span></span>`:
    `<span>${name}</span><span class="sourcecell">${esc(sourceName(r))}</span><span class="itemType">${esc(r.type)}</span>${tag(label)}`
  return `<button class="${layout==='cards'?'card':'item'}${cls}" data-item="${esc(r.key)}" title="${esc(r.title)}" aria-pressed="${r.key===selected}">${photo(r)}${inner}</button>`
}
function renderCatalog(){
  shown=filterRows()
  const pages=Math.ceil(shown.length/size)
  page=Math.min(Math.max(0,pages-1),Math.max(0,page))
  const subset=shown.slice(page*size,(page+1)*size)
  if(!subset.some(r=>r.key===selected))selected=subset[0]?.key||''
  const title=source?db.sources[source]||source:({pool:'已归包',review:'阻塞和待复验',official:'正式库',edited:'已登记'})[quick]||quick||'审核暂存区'
  $('heading').innerHTML=esc(title)+'<span>'+fmt(shown.length)+'</span>'
  const meshes=new Set(shown.flatMap(r=>r.meshes.concat(r.linked||[])))
  $('facts').textContent=`${fmt(meshes.size)} 个唯一网格包　·　${shown.filter(r=>r.image).length} 张预览图　·　${db.stats.missing.filter(m=>meshes.has(m)).length} 个缺失网格包`
  $('bar').innerHTML=`<span>当前显示 <b>${subset.length?page*size+1:0}–${page*size+subset.length}</b> / ${fmt(shown.length)}</span><span class="seg"><button data-layout="cards" aria-pressed="${layout==='cards'}">图册</button><button data-layout="list" aria-pressed="${layout==='list'}">列表</button></span>`
  $('results').className=subset.length && layout==='cards'?(quick==='official'&&shown.length<=2?'cards featured':'cards'):''
  const empty=quick==='official'&&!db.approved.length?'尚无通过写实审核的构件。':'没有匹配项。可切换来源或重置筛选。'
  $('results').innerHTML=subset.map(item).join('')||'<div class="empty">'+empty+'</div>'
  $('pages').innerHTML=pages>1?`<span>每页 ${size} 条</span><span class="pager"><button data-page="-1" ${!page?'disabled':''}>上一页</button><span class="mono">${page+1} / ${pages}</span><button data-page="1" ${page+1>=pages?'disabled':''}>下一页</button></span>`:''
  inspect(byKey.get(selected))
}
function edits(r){
  const s=record(r)
  return (stage(r)==='待复验'?'<p class="alert">版本已变化，以下为历史记录。</p>':'')+
    (s.stage?`<div class="block"><b>${esc(s.owner||'待指派')} · ${esc(s.stage)}</b><p>${esc(s.note)}</p>${code(s.updated)}</div>`:'')
}
function usage(r){
  if(file||!passed(r))return null
  if(r.route==='layout_library')return {key:r.key,instance:'sample01',originCm:[0,0,0]}
  if(r.route==='layout_kit_assemble')return {id:'verify/city_asset',...(r.sequence?{example:r.key.split('/').pop()}:{sequence:[r.key.split('/')[1]]}),positionCm:[0,0,0],write:false}
  return null
}
function inspect(r){
  const panel=$('inspector')
  panel.scrollTop=0
  if(!r){panel.innerHTML='';return}
  const p=packs.get(assigned(r))
  const ports=(arr,coord)=>Object.entries(arr).map(([k,v])=>
    '<div class="block"><b>'+esc(v.id||k)+'</b> '+esc(v.type)+
    code('位置 ['+(v[coord]||[]).map(num).join(', ')+']')+code('法向 ['+(v.normal||[]).map(num).join(', ')+']')+
    (v.up?code('上向 ['+v.up.map(num).join(', ')+']'):'')+'</div>').join('')
  const args=usage(r)
  const audit='<div class="verdict" data-status="'+esc(verdict(r))+'"><b>写实审核</b>'+tag(verdict(r))+'</div>'
  const excluded=verdict(r)==='已排除'
  const action=excluded||verdict(r)==='仅引用'?'':file?btn('goto','plan','查看计划','primary'):btn('edit',r.key,'登记进度','primary')
  const notes=({metro_facade:'沿墙轴按 wall_360 拼接，层高 360 cm，墙厚 20 cm。禁止镜像和缩放。',
    hudson:'纽约街景可按整楼配方预览，也可按母件接口拼装。装配单独列为引用。',
    rain_city:'原景按稳定 ID 保存。重复摆放会共用网格，标线与广告另有宿主。',
    street_props_v4:'通过街道设施入口放置或替换。安装面和支架按本库契约复验。',
    city:'按商业街原配方试排。旧墙系的层高与墙厚需逐件核对。',
    wuchang:'武昌墙系使用独立端口，门楼开关状态互斥。'})[r.source]
  panel.innerHTML=cap('资产详情',excluded||!eligible(r)?'':tag(stage(r)))+photo(r,true)+
    `<h2>${esc(r.title)}</h2>${code(r.key)}<div class="meta">${tag(r.type)}${esc(sourceName(r))}${p?tag(p.priority)+btn('taskgo',p.id,p.name):''}</div>
    <div class="buttons">${btn('copykey',r.key,'复制键','')}${action}</div>`+
    audit+edits(r)+desc([['调用入口',r.route],['原始键',r.original],['母件',r.master],['目录版',r.kitVersion],
      ['配方包版',r.version],['尺寸 cm',r.size?xyz(r.size):''],['构件数',r.count],['网格路径',r.meshes.length+' 个'],
      ['源三角面',r.triangles?fmt(r.triangles):''],['碰撞',r.collision==null?'':r.collision?'启用':'关闭'],
      ['组别',r.group],['宿主',r.host],['材质',r.material||r.slots?.join(' · ')],['序列',r.sequence?.join(' → ')]])+
    (notes&&!excluded?'<p>'+esc(notes)+'</p>':'')+
    (args?btn('args',r.key,'复制试算参数')+'<p>原点只用于试算，不写入草案。</p>':'')+
    (r.ports?.length?info('母件端口 · '+r.ports.length,ports(r.ports,'xyz')):'')+
    (r.connectors?.length?info('安装接口 · '+r.connectors.length,r.connectors.map(code).join('')):'')+
    (r.sockets && Object.keys(r.sockets).length?info('配方接口 · 底心坐标',ports(r.sockets,'positionCm')):'')+
    info('UE 网格与来源',r.meshes.map(code).join('')+(r.linked?.length?'<h3>关联件</h3>'+r.linked.map(code).join(''):'')+
      '<h3>来源</h3>'+[r.origin,r.blend,r.contract,r.image].filter(Boolean).map(code).join('')+btn('paths',r.key,'复制网格路径'))
}
function summary(p){
  const pool=rows.filter(r=>assigned(r)===p.id && eligible(r) && verdict(r)!=='已排除')
  return {pool,accepted:pool.filter(passed).length}
}
function renderPlan(){
  shown=db.plan.packs.filter(p=>!tier||tier===p.priority)
  if(!shown.some(p=>p.id===selectedPack))selectedPack=shown[0]?.id
  const sum=f=>shown.reduce((a,p)=>a+f(p),0)
  $('heading').innerHTML='开发计划<span>'+shown.length+' 包</span>'
  $('facts').textContent=`规划 ${sum(p=>p.target)} 件　·　已归包 ${sum(p=>summary(p).pool.length)} 件`+`　·　已入库 ${sum(p=>summary(p).accepted)} 件`
  $('bar').innerHTML='<span>归包数包括待复核和返修件。只有已入库构件可正式复用。</span>'
  $('results').innerHTML='<div class="topline"><b>首轮</b>'+esc(db.plan.focus)+'</div>'+shown.map(p=>{
    const {pool,accepted}=summary(p),pr=packRow(p)
    return `<button class="task ${p.id===selectedPack?'chosen':''}" data-task="${esc(p.id)}">${tag(p.priority)}
      <span><strong>${esc(p.name)}</strong><small>${esc(p.pilot)}</small></span>
      <span class="num">${p.target}<small>估算</small></span><span class="num">${pool.length}<small>归包</small></span>
      <span class="num">${accepted}<small>入库</small></span>${tag(stage(pr))}</button>`
  }).join('')
  inspectPack(packs.get(selectedPack))
}
function inspectPack(p){
  if(!p)return
  const {pool,accepted}=summary(p), r=packRow(p)
  const example=(p.examples||[]).map(k=>byKey.get(k)).filter(Boolean)
  const cover=pool.find(x=>x.image&&passed(x))||pool.find(x=>x.image)||example.find(x=>x.image)
  const links=items=>'<div class="link-group">'+items.map(x=>btn('jump',x.key,x.title.split(' · SM_')[0])).join('')+'</div>'
  $('inspector').scrollTop=0
  $('inspector').innerHTML=cap('首件任务',tag(p.priority))+(cover?photo(cover,true):'')+
    '<h2>'+esc(p.name)+'</h2>'+desc([['首件',p.pilot],['建议分工',p.role],['生成层',p.layer],['做法',p.mode],['正式入库',accepted+' 件'],['未通过',pool.filter(x=>verdict(x)==='未通过').length+' 件']])+
    '<div class="buttons">'+btn('brief',p.id,'复制派工单','')+(file?'':btn('edit',r.key,'登记进度','primary'))+'</div>'+
    edits(r)+'<h3>下一步</h3><p>'+esc(p.next)+'</p><h3>验收条件</h3><p>'+esc(p.gate)+'</p>'+
    (pool.length?'<h3>归包单件</h3>'+btn('pool',p.id,'查看全部 '+pool.length+' 件')+links(pool.slice(0,4)):'<div class="block">尚无归包单件，先核对来源与首件。</div>')+
    (example.length?'<h3>装配与参考</h3>'+links(example):'')
}
function renderRules(){
  $('heading').innerHTML='生成规则<span>7 项</span>'
  $('facts').textContent='按生成职责分工。以下是开发与验收目标，实际接入进度单独登记。'
  $('bar').innerHTML='<b>建筑与立面先行</b>'
  $('results').innerHTML=db.plan.generators.map(([n,l,what,test],i)=>`<button class="rule ${i===rule?'chosen':''}" data-rule="${i}"><span><strong>${esc(n)}</strong><small>${esc(l)}</small></span><span>${esc(what)}<span class="next">${esc(test)}</span></span></button>`).join('')
  const related=[['entry','residential','landmark'],['retail','office','balcony','entry','roof'],['road','bridge'],['residential','retail'],['road','life','vehicle'],['green'],['retail','residential','office']][rule]
  $('inspector').innerHTML=cap('关联开发包')+'<h2>'+esc(db.plan.generators[rule][0])+'生成器</h2><div class="link-group">'+related.filter(k=>packs.has(k)).map(k=>btn('taskgo',k,packs.get(k).name)).join('')+
    '</div><hr><h3>建筑分层</h3>'+desc([['L1','体量、退台与裙房'],['L2','楼板、墙体与屋顶'],['L3','开间、门窗与立面'],['L4','机电、招牌与环境细节'],['L5','材质、老化和夜窗']])+
    '<h3>制作分工</h3><p>道路、体量与简单墙板交给程序。门窗、设备与街具复用母件，按宿主组合。特殊公共建筑和地标按镜头定制。</p><h3>试验视距</h3><p>0–30 m 看近景，30–100 m 看完整立面，100–300 m 查简化，300–1000 m 查代理，更远看天际线。最终距离按目标机测量。</p>'
}
function brief(p){
  const {pool}=summary(p)
  return [p.priority+' · '+p.name+' / '+p.id,'建议分工　'+p.role,'首件　'+p.pilot,'做法　'+p.mode,p.next,
    '可复用　'+(pool.filter(passed).map(r=>r.key).join('、')||'无'),
    '参考　'+(p.examples||[]).join('、'),p.gate,'复用前核对写实 PBR 审核结果和版本。',
    '以 design/构件库制作与验收规范.md 为准。先验一处拼接、挂接或收口，登记等级、计划方法、实际工具与待决项。分别核对离线、工作台与 UE 效果。保留共享索引与主场景，不调用付费服务。'].join('\n')
}
function openEditor(key){
  const task=key.startsWith('pack/') && !byKey.has(key)
  const p=task?packs.get(key.slice(5)):null
  const r=task?packRow(p):byKey.get(key)
  const s=record(r), form=$('recordForm').elements
  pending={key,revision:db.revision,fingerprint:r.fingerprint}
  $('recordTitle').textContent=r.title
  $('recordKey').textContent=key
  form.pack.innerHTML=options(db.plan.packs.map(p=>[p.id,p.name]),'暂不归包')
  form.pack.value=task?p.id:assigned(r)
  form.pack.disabled=task
  const choices=db.stages.filter(v=>v!=='已验收'||r.pbr?.ready).filter(v=>v!=='未通过'||!task)
  form.stage.innerHTML=choices.map(v=>'<option>'+esc(v)+'</option>').join('')
  form.stage.value=stage(r)==='待复验'?'待验收':stage(r)
  for(const k of ['owner','note'])form[k].value=s[k]||''
  $('checks').innerHTML=Object.entries(db.checks).map(([k,desc])=>`<label><input type="checkbox" name="checks" value="${esc(k)}">${esc(desc)}</label>`).join('')
  form.stage.onchange=()=>{
    const review=form.stage.value==='已验收'
    $('review').hidden=!review
    $('formInfo').textContent=review?'须逐项确认写实质量后才能入库。':'开发记录独立保存，不会改动关卡。'
    for(const box of $('checks').querySelectorAll('input')){
      box.required=review
      box.checked=review&&passed(r)
    }
  }
  form.stage.onchange()
  $('editor').showModal()
}
$('recordForm').onsubmit=async e=>{
  e.preventDefault()
  if(waiting||file)return
  const payload={...pending}
  for(const k of ['pack','stage','owner','note'])payload[k]=e.target.elements[k].value
  payload.checks=[...$('checks').querySelectorAll('input:checked')].map(box=>box.value)
  waiting=true
  $('save').disabled=true
  $('formInfo').textContent='正在复核来源与记录版本…'
  try{
    const result=await request('assetrecord',payload)
    Object.assign(db,result)
    $('editor').close()
    updateConnection();render();notice('已保存开发进度')
  }catch(err){$('formInfo').textContent=err.message}
  finally{waiting=false;$('save').disabled=false}
}
$('editor').oncancel=e=>{if(waiting)e.preventDefault()}
async function copy(text){
  try{await navigator.clipboard.writeText(text);notice('已复制到剪贴板')}
  catch{
    const a=document.createElement('textarea')
    document.body.append(a);a.value=text;a.select()
    const ok=document.execCommand('copy');a.remove()
    notice(ok?'已复制到剪贴板':'当前浏览器未允许复制')
  }
}
function copyList(){
  const data=tab==='catalog'?[['管理键','名称','类型','来源','开发包','写实审核','状态','负责人','备注','网格包'],...shown.map(r=>[r.key,r.title,r.type,sourceName(r),packs.get(assigned(r))?.name,verdict(r),stage(r),record(r).owner,record(r).note,r.meshes.join(' | ')])]:
    [['开发包','优先级','估算','归包','验收','首件','负责人','状态','下一步'],...shown.map(p=>[p.name,p.priority,p.target,summary(p).pool.length,summary(p).accepted,p.pilot,record(packRow(p)).owner,stage(packRow(p)),p.next])]
  const cell=v=>String(v??'').replace(/[\t\r\n]/g,' ').replace(/^(\s*[=+@-])/,"'$1")
  copy(data.map(row=>row.map(cell).join('\t')).join('\n'))
}

function toTop(){
  $('work').scrollTop=0
  if(matchMedia('(max-width:760px)').matches)window.scrollTo(0,0)
}
function focusDetail(){
  if(matchMedia('(max-width:760px)').matches)$('inspector').scrollIntoView({block:'start'})
}
function go(view){
  tab=view;page=0;resetFilters();if(view==='catalog')quick='official';render();toTop()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b||!db||waiting)return
  const a=b.dataset
  if('close' in a){$(a.close).close();return}
  if(a.view||a.goto){go(a.view||a.goto);return}
  if(a.edit){openEditor(a.edit);return}
  if(a.zoom){
    const r=byKey.get(a.zoom)
    $('zoomName').textContent=r.title
    const img=$('zoomImg')
    img.removeAttribute('src')
    img.dataset.photo=r.key
    $('zoom').showModal()
    loadPhoto(img);return
  }
  if(a.copykey){copy(byKey.get(a.copykey).original||a.copykey);return}
  if(a.paths){copy(byKey.get(a.paths).meshes.join('\n'));return}
  if(a.args){copyUsage(a.args);return}
  if(a.brief){copy(brief(packs.get(a.brief)));return}
  if(a.item){
    selected=a.item
    for(const c of $('results').querySelectorAll('[data-item]')){
      c.classList.toggle('chosen',c===b);c.setAttribute('aria-pressed',c===b)
    }
    inspect(byKey.get(selected));preparePhotos();focusDetail();return
  }
  if(a.task){selectedPack=a.task;render();focusDetail();return}
  if(a.taskgo){selectedPack=a.taskgo;go('plan');focusDetail();return}
  if(a.rule){rule=Number(a.rule);render();focusDetail();return}
  if(a.jump||a.pool){
    tab='catalog';page=0;resetFilters()
    if(a.jump){
      selected=a.jump
      if(verdict(byKey.get(selected))==='仅引用')quick='仅引用'
      else source=byKey.get(selected).source
      page=Math.floor(filterRows().indexOf(byKey.get(selected))/size)
    }
    if(a.pool){quick='pool';$('pack').value=a.pool}
    render();toTop()
    if(a.jump){
      $('results').querySelector('.chosen')?.scrollIntoView({block:'nearest'})
      focusDetail()
    }
    return
  }
  if('source' in a || a.quick || 'tier' in a || b.id==='reset'){
    resetFilters();page=0
    source=a.source||'';quick=a.quick||(b.id==='reset'?'official':'');tier=a.tier||''
  }else if(a.layout)layout=a.layout
  else if(a.page)page+=Number(a.page)
  else return
  render();toTop()
})
for(const id of ['type','pack','stage','query'])$(id).addEventListener(id==='query'?'input':'change',()=>{
  if(!db)return
  page=0;render();$('work').scrollTop=0
})
$('copyList').onclick=copyList
$('refresh').onclick=reload
async function copyUsage(key){
  if(file||!passed(byKey.get(key)))return
  try{
    const live=await request('approved')
    const match=live.rows.find(r=>r.key===key)
    if(!match||match.fingerprint!==byKey.get(key)?.fingerprint){
      notice('版本或审核状态有变化，请重新读取。')
      return
    }
    const args=usage(match)
    if(args)await copy(JSON.stringify(args,null,2))
  }catch(e){notice(e.message)}
}
reload()
