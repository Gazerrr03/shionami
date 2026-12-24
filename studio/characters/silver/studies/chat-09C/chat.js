const $=s=>document.querySelector(s)
const videoList=[...document.querySelectorAll('video')]
const log=$('#log'), say=$('#say'), send=$('#send'), stage=$('#stage')
const tabs=[...document.querySelectorAll('[data-mode]')]
const artButtons=[...document.querySelectorAll('[data-art]')]
const hello={
 guardian:'来了？坐吧。今天想和我聊些什么？',
 partner:'你来了。我刚才还在想，这幅画要是能和你一起看就好了。',
 admiral:'这里很安静。有什么想说的，慢慢来。'
}
let mode='guardian',art='original',request=null,motion=0,visible='work',roles=[],turns=[],notes=[]
let storeOK=true
const key=name=>'silver:09C:'+mode+':'+name
function read(store,name){
  try{
    const value=JSON.parse(window[store].getItem(key(name)))
    return Array.isArray(value)?value:[]
  }catch{return []}
}
function write(store,name,data){
  try{window[store].setItem(key(name),JSON.stringify(data));return true}
  catch{storeOK=false;$('#connection').textContent='当前浏览器无法保存记录';return false}
}
function line(text,style=''){
  const p=document.createElement('p')
  p.className=style
  p.textContent=text
  log.append(p)
  log.scrollTop=log.scrollHeight
  return p
}
function render(){
  log.replaceChildren()
  if(!turns.length)line(hello[mode])
  for(const t of turns){line(t.user,'me');line(t.text)}
  $('#quick').hidden=!!turns.length||!!request
  $('#qty').textContent=notes.length
}
function show(id,caption,then){
  const seq=++motion
  for(const v of videoList){v.onended=null;v.pause()}
  visible=id
  const el=$('#'+id)
  for(const node of stage.querySelectorAll('video,img'))node.classList.toggle('shown',node===el)
  $('#hint').textContent=caption
  $('#gaze').hidden=id!=='work'
  $('#person').textContent=id==='work'?'停笔':el.tagName==='IMG'?'看他':'继续画'
  for(const button of artButtons)button.setAttribute('aria-pressed',String(button.dataset.art===id))
  if(el.tagName!=='VIDEO')return
  el.currentTime=id==='work'?29/16:0
  el.onended=()=>{if(seq===motion)then?.()}
  el.play().catch(()=>{if(seq===motion)$('#hint').textContent='点一下画面恢复播放'})
}
function work(){show('work','正在写生')}
function listen(){
  show('lift','停笔抬眼',()=>{$('#hint').textContent=request?'听你说话':'等你开口'})
}
$('#gaze').onclick=()=>{listen();say.focus()}
$('#person').onclick=()=>{
  if(visible==='work'||['original','light','sea'].includes(visible))listen()
  else show('return','低头落笔',work)
}
stage.addEventListener('click',event=>{
  const target=event.target
  if(target.tagName==='VIDEO'&&target.paused&&!target.ended)target.play().catch(()=>{})
})
for(const button of artButtons)button.onclick=()=>{
  art=button.dataset.art
  show(art,'画架上的海 · '+button.textContent)
}
function loading(busy){
  send.textContent=busy?'停止':'发送 ↑'
  say.readOnly=busy
  $('#quick').hidden=busy||!!turns.length
  $('#mem').disabled=busy
}
function stop(restore){
  if(!request)return
  const {abort,user}=request
  request=null
  abort.abort()
  loading(false);render()
  if(restore){say.value=user;say.focus();$('#hint').textContent='已停止'}
}
function switchTo(id){
  stop(false);mode=id;art='original';say.value=''
  for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
  $('#role').textContent=tabs.find(b=>b.dataset.mode===mode).textContent
  turns=read('sessionStorage','turns').slice(-32)
  notes=read('localStorage','notes').slice(0,3)
  render();work()
}
for(const b of tabs)b.onclick=()=>{if(b.dataset.mode!==mode)switchTo(b.dataset.mode)}
$('#clear').onclick=()=>{
  if(!confirm('只清空当前关系的对话？手写便签会保留。'))return
  stop(false);turns=[];write('sessionStorage','turns',turns);say.value='';art='original';render();work()
}
function refreshNotes(){
  $('#qty').textContent=notes.length
  $('#notesTitle').textContent=$('#role').textContent+' · 便签'
  const list=$('#notes ul');list.replaceChildren()
  notes.forEach((text,index)=>{
    const li=document.createElement('li')
    li.textContent=text
    const del=document.createElement('button')
    del.textContent='删除'
    del.onclick=()=>{notes.splice(index,1);write('localStorage','notes',notes);refreshNotes()}
    li.append(del);list.append(li)
  })
  $('#add').hidden=notes.length===3
}
$('#mem').onclick=()=>{refreshNotes();$('#notes').showModal()}
$('#add').onsubmit=e=>{
  e.preventDefault()
  const input=$('#add input')
  if(notes.length<3&&input.value.trim()){
    notes.push(input.value.trim())
    input.value='';write('localStorage','notes',notes);refreshNotes()
  }
}
$('#close').onclick=()=>{$('#add input').value='';$('#notes').close()}
$('#notes').onclose=()=>{$('#add input').value=''}
for(const button of $('#quick').children)button.onclick=()=>{say.value=button.textContent;say.focus()}
say.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){
    e.preventDefault()
    if(!request)$('#ask').requestSubmit()
  }
}
$('#ask').onsubmit=async e=>{
  e.preventDefault()
  if(request){stop(true);return}
  const user=say.value.trim()
  if(!user)return
  const abort=new AbortController(),ticket=request={abort,user}
  say.value='';loading(true)
  render()
  line(user,'me')
  const answer=line('正在听你说话…','status')
  listen()
  try{
    const r=await fetch('/ask',{method:'POST',signal:abort.signal,
      headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},
      body:JSON.stringify({mode,art,user,notes,recent:turns.slice(-6)})})
    if(!r.ok)throw Error()
    let buffer='',final
    const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
    while(true){
      const {done,value}=await reader.read()
      if(request!==ticket)return
      if(done)break
      buffer+=value
      const parts=buffer.split('\n')
      buffer=parts.pop()
      for(const raw of parts){
        if(!raw)continue
        const part=JSON.parse(raw)
        if(part.error)throw Error()
        if(part.text)final=part
        const pinned=log.scrollHeight-log.scrollTop-log.clientHeight<55
        answer.textContent=part.text||part.partial
        answer.className=''
        if(pinned)log.scrollTop=log.scrollHeight
      }
    }
    if(!final)throw Error()
    turns.push({user,text:final.text})
    turns=turns.slice(-32)
    write('sessionStorage','turns',turns)
    if(visible==='lift'){
      if(['bright','smile','soft'].includes(final.mood))show('agree','轻轻点头',()=>{$('#hint').textContent='等你开口'})
      else $('#hint').textContent='等你开口'
    }
  }catch{
    if(request!==ticket)return
    answer.className='status';answer.textContent='这次没收到完整回复。原话已放回输入框，可以重试。'
    say.value=user;log.scrollTop=log.scrollHeight
    $('#hint').textContent='暂未收到回复'
    status()
  }finally{
    if(request===ticket){request=null;loading(false);if(innerWidth>820)say.focus()}
  }
}
async function status(){
  try{
    const data=await (await fetch('/status')).json()
    roles=data.roles
    for(const b of tabs)b.title=roles.find(r=>r.id===b.dataset.mode).note
    $('#connection').classList.toggle('ready',data.ready)
    if(storeOK)$('#connection').textContent=data.name+(data.ready?' · 仅本机':' · 启动中')
    if(!data.ready)setTimeout(status,3500)
  }catch{
    $('#connection').textContent='本机服务已断开';$('#connection').classList.remove('ready')
    setTimeout(status,5000)
  }
}
switchTo(mode);status()
