"""Build an offline A/B player for the actual silent 09C clips."""
import base64
from pathlib import Path
import sys

before, after, dest = map(Path, sys.argv[1:4])
skin = '--skin' in sys.argv[4:]
clips = {'work': ('写生', 16), 'lift': ('抬眼', 18), 'agree': ('点头', 18), 'return': ('落笔', 16)}
page = '''<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>雪山画室 · 眉眼与唇线</title>
<style>
*{box-sizing:border-box}
body{background:#f4f5fa;color:#2c2844;font:15px/1.6 system-ui,"PingFang SC",sans-serif;margin:0}
main{max-width:1080px;padding:3vw;margin:auto}
header,nav,footer,figcaption{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
header,figcaption{justify-content:space-between}
h1{font:600 27px "Songti SC",serif;letter-spacing:2px}
button{border:0;border-radius:24px;color:#524871;background:white;cursor:pointer;padding:9px 16px;font:inherit}
button[aria-pressed=true],#play{background:#514575;color:white}
section{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0 18px}
figure{margin:0;background:white;border-radius:16px;overflow:hidden}
figcaption{padding:12px 16px}small,output{color:#746d89;font-variant-numeric:tabular-nums}
.frame{position:relative;aspect-ratio:1;overflow:hidden;background:#e8e8f4}
video{position:absolute;width:428%;left:-232%;top:-31%;display:block}
footer{flex-wrap:nowrap}input{min-width:0;flex:1;accent-color:#514575}
@media(max-width:640px){button{font-size:13px;padding:7px 12px}section{gap:5px}figcaption{padding:8px}small{display:none}}
</style>
<main><header><h1>雪山画室 · 眉眼与唇线</h1><nav>'''
if skin:
    page=page.replace('眉眼与唇线','肤色对照')
for name,(label,fps) in clips.items():
    page += f'<button data-clip="{name}" data-fps="{fps}">{label}</button>'
page += '</nav></header><section>'
for directory,label in [(before,'09C2 · 原肤色' if skin else '调整前'),(after,'09C3 · 暖肤色' if skin else '调整后')]:
    page += f'<figure><figcaption>{label}<small></small></figcaption><div class="frame">'
    for name in clips:
        data=base64.b64encode((directory/(name+'.mp4')).read_bytes()).decode()
        page += f'<video class="{name}" muted playsinline preload="auto" style="visibility:hidden" src="data:video/mp4;base64,{data}"></video>'
    page += '</div></figure>'
page += '''</section><footer><button id="play">播放</button>
<input aria-label="逐帧" type="range" value="0" min="0" max="1" step="1"><output></output></footer>
</main><script>
const tabs=[...document.querySelectorAll('nav button')], range=document.querySelector('input')
const play=document.querySelector('#play'), counter=document.querySelector('output')
let pair=[],fps,clock
function stop(){clearInterval(clock);clock=null;play.textContent='播放'}
function seek(i){
  range.value=i
  for(const el of pair)el.currentTime=(i+.25)/fps
  counter.textContent=(i+1)+' / '+(+range.max+1)
}
function choose(b){
  stop()
  for(const t of tabs)t.setAttribute('aria-pressed',t===b)
  pair=[...document.querySelectorAll('video.'+b.dataset.clip)]
  for(const el of pair)el.closest('figure').querySelector('small').textContent=el.videoWidth+' × '+el.videoHeight
  for(const el of document.querySelectorAll('video'))el.style.visibility=pair.includes(el)?'visible':'hidden'
  fps=+b.dataset.fps
  range.max=Math.round(pair[0].duration*fps)-1
  seek(b.dataset.clip==='lift'?+range.max:0)
}
range.oninput=()=>{stop();seek(+range.value)}
play.onclick=()=>{
  if(clock)return stop()
  play.textContent='暂停'
  clock=setInterval(()=>seek((+range.value+1)%(+range.max+1)),1000/fps)
}
Promise.all([...document.querySelectorAll('video')].map(v=>v.readyState?null:new Promise(r=>v.onloadedmetadata=r))).then(()=>{
 for(const b of tabs)b.onclick=()=>choose(b)
 choose(tabs[0])
})
</script></html>'''
dest.write_text(page, encoding='utf-8')
