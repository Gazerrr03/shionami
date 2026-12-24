"""Bundle six Blender close-ups for side-by-side viewing, without resizing them."""
from pathlib import Path
from base64 import b64encode
import sys
root, out=map(Path,sys.argv[1:])
html='''<!doctype html><html lang="zh-CN">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>雪山画室 · 肤色对照</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#312b47;background:#f6f5fa;font:16px/1.5 system-ui,"PingFang SC",sans-serif}
main{width:min(96%,1200px);margin:0 auto;padding:22px 0}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header{padding:0 4px 18px}
h1{font:600 26px "Songti SC",serif;letter-spacing:.08em;margin:0}
button{font:inherit;cursor:pointer;background:white;color:#56497a;border:0;border-radius:28px;padding:8px 20px}
button[aria-pressed=true]{background:#594a83;color:white}
section{display:grid;grid-template-columns:1fr 1fr;gap:12px}
section[hidden]{display:none}
figure{margin:0;overflow:hidden;background:white;border-radius:14px}
img{width:100%;display:block}
figcaption{font-weight:550;padding:13px 0;letter-spacing:.08em;text-align:center}
@media(max-width:650px){nav{width:100%}button{flex:1}h1{font-size:22px}figcaption{font-size:13px}section{gap:5px}}
</style>
<main><header><h1>雪山画室 · 肤色对照</h1><nav>'''
captions={88:'抬眼',61:'低头',100:'点头'}
for f,label in captions.items():
    html+=f'<button aria-pressed="{str(f==88).lower()}" data-pose="{f}">{label}</button>'
html+='</nav></header>'
for f in captions:
    html+='<section id="pose'+str(f)+'"'+('' if f==88 else ' hidden')+'>'
    for directory,name in [('original','09B　原版'),('rose','09B1　新版')]:
        src=b64encode((root/directory/f'key{f}.png').read_bytes()).decode()
        html+=f'<figure><figcaption>{name}</figcaption><img alt="{name}{captions[f]}" src="data:image/png;base64,{src}"></figure>'
    html+='</section>'
html+='''</main>
<script>
const poses=document.querySelectorAll('button')
for(const pose of poses)pose.onclick=()=>{
 for(const button of poses)button.setAttribute('aria-pressed',String(button===pose))
 for(const pair of document.querySelectorAll('section'))pair.hidden=pair.id!=='pose'+pose.dataset.pose
}
</script></html>'''
out.write_text(html)
