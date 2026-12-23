"""从正式清单生成可离线查找零件与整栋配方的随库图录。"""
from pathlib import Path
import json
from collections import Counter

here=Path(__file__).resolve().parent
kit=here.parents[1]/'library/kits/hudson'
cat=json.loads((kit/'catalog.json').read_bytes())
index=json.loads((here.parents[1]/'design/CityAssets/review.json').read_bytes())
assert all(v['recipe'] in index['accepted'] for v in cat['parts'].values())
examples=[dict(key=x['key'],title=x['title'],counts=Counter(i['key'] for i in x['items'])) for x in cat['examples']]
entries=[dict(key=k,title=v['title'],group=v['group'],size=[round(i,1) for i in v['sourceSizeCm']],
              ports=[i['type'] for i in v['ports']],tri=v['triangles'],path=v['assetPath'],mesh=v['master'])
         for k,v in cat['parts'].items()]
data=json.dumps([examples,entries],ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
html=r"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>纽约街景 · 构件目录</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;color:#242c27;background:#f4f2ec;font:15px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;max-width:1750px;padding:24px 4vw 58px}
header,nav,section,footer{display:flex;align-items:center;flex-wrap:wrap;gap:14px}header{border-bottom:1px solid #495349;padding-bottom:16px}header b{font:600 21px Georgia;letter-spacing:.15em;margin-right:auto}
a{color:#365247;text-underline-offset:4px}h1{font:500 clamp(30px,3.5vw,54px)/1.2 Georgia,"SimSun",serif;letter-spacing:.02em;margin:28px 0 22px}
#builds{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}button,input,select{font:inherit;color:inherit;background:transparent;border:1px solid #999e92;padding:7px 13px}button,select{cursor:pointer}
#builds button{display:flex;align-items:center;gap:15px;padding:0;text-align:left;border-color:#b4b8af}#builds img{width:32%;aspect-ratio:1;object-fit:cover}
strong{font-size:clamp(17px,1.45vw,23px);font-weight:500;display:block}small{font-size:13px;opacity:.87}button[aria-pressed=true],button:hover{background:#233f34;color:white}
nav{padding:22px 0 16px;gap:9px}input{min-width:180px;flex:1;max-width:420px}nav span{margin-left:auto;color:#69543b}section{padding:4px 0 18px}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(215px,100%),1fr));gap:32px 18px;padding-top:16px;border-top:1px solid #abb1a9}
article{min-width:0;display:flex;flex-direction:column;gap:5px;align-items:stretch}article img{width:100%;aspect-ratio:1;display:block}h3{font-weight:550;font-size:16px;line-height:1.35;margin:4px 0}
article p{margin:1px 0;font-size:13px;color:#646961}code{font:13px Consolas,monospace;color:#7b5330;overflow-wrap:anywhere;user-select:all}article code{margin-top:auto}
footer{font-size:13px}footer button{font-size:13px;border:0;padding:2px 4px;text-decoration:underline;text-underline-offset:4px}footer small{margin-left:auto}
[hidden]{display:none!important}@media(max-width:880px){#builds{grid-template-columns:1fr 1fr}small{font-size:12px}}@media(max-width:570px){#builds{grid-template-columns:1fr 1fr;gap:8px}#builds button{gap:6px}#builds img{width:28%}strong{font-size:14px}#builds small{font-size:11px}#grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 10px}header{font-size:13px}h3{font-size:14px}footer{gap:4px}}
</style>
<header><b>HUDSON</b><a href="../../../ArtSource/Hudson/Review/index.html">四栋总装</a><a href="hudson.blend">Blender 母件库</a><a href="../../../Scripts/LevelControl/Web/City/assets.html">城市资产库</a></header>
<h1>纽约街景 · 构件目录</h1>
<div id="builds"></div><nav><button id="reset">全部构件</button><select id="type" aria-label="构件类别"><option value="">全部类别</option></select><input id="search" type="search" aria-label="搜索" placeholder="搜索构件、配方键或接口"><span id="result" aria-live="polite"></span></nav>
<section id="house" hidden></section><main id="grid"></main>
<script>
const [builds,rows]=__DATA__,get=id=>document.getElementById(id),sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const recipe=k=>'../../../Content/LevelControl/BuildLibrary/hudson/'+k+'.json';
get('builds').innerHTML=builds.map(b=>'<button data-name="'+b.key+'"><img src="thumbs/'+b.key+'.png" alt=""><span><strong>'+b.title+'</strong><small>'+Object.keys(b.counts).length+' 种　'+sum(b.counts)+' 处</small></span></button>').join('');
for(const g of new Set(rows.map(r=>r.group)))get('type').add(new Option(g,g))
function render(){
 const b=builds.find(v=>'#'+v.key===location.hash),q=get('search').value.trim().toLowerCase(),g=get('type').value;
 document.querySelectorAll('[data-name]').forEach(el=>el.setAttribute('aria-pressed',!!b&&el.dataset.name===b.key))
 get('reset').setAttribute('aria-pressed',!b&&!g&&!q)
 const list=rows.filter(r=>(!b||b.counts[r.key])&&(!g||r.group===g)&&[r.title,r.mesh,r.group,'hudson/'+r.key,...r.ports].join(' ').toLowerCase().includes(q))
 get('result').textContent=list.length+' 种构件　·　'+list.reduce((n,r)=>n+(b?b.counts[r.key]:builds.reduce((a,t)=>a+(t.counts[r.key]||0),0)),0)+' 处装配'
 get('house').hidden=!b
 if(b)get('house').innerHTML='<b>'+b.title+'</b><code>hudson/'+b.key+'</code><a href="'+recipe(b.key)+'">整楼配方</a><a href="../../../ArtSource/Hudson/Tripo/views/'+({bookshop:'Facade',cafe:'Cafe',limestone:'Limestone',library:'Library'})[b.key]+'.png">查看立面</a>'
 get('grid').innerHTML=list.map(r=>{
  const thumb='thumbs/'+r.key+'.png',n=b?b.counts[r.key]:builds.reduce((a,t)=>a+(t.counts[r.key]||0),0)
  return '<article><a href="'+thumb+'"><img src="'+thumb+'" alt="'+esc(r.title)+'"></a><small>'+r.group+'　·　'+n+' 处</small><h3>'+esc(r.title)+'</h3><p>'+r.size.join(' × ')+' cm</p><code title="'+r.path+'">hudson/'+r.key+'</code><footer><a href="../../../ArtSource/Hudson/Publish/FBX/'+r.mesh+'.fbx">FBX</a><a href="'+recipe(r.key)+'">配方</a><button data-key="'+r.key+'">复制键</button><small title="'+r.ports.join(' / ')+'">'+r.ports.length+' 接口</small></footer></article>'
 }).join('')||'<p>没有匹配的构件。</p>'
}
function pick(s){get('search').value='';get('type').value='';location.hash=s;render()}
get('reset').onclick=()=>pick('')
get('builds').onclick=e=>{let el=e.target.closest('button');if(el)pick(el.dataset.name)}
get('grid').onclick=async e=>{
 const el=e.target.closest('[data-key]');if(!el)return
 try{await navigator.clipboard.writeText('hudson/'+el.dataset.key);el.textContent='已复制'}catch{const r=document.createRange();r.selectNodeContents(el.closest('article').querySelector('code'));getSelection().removeAllRanges();getSelection().addRange(r);el.textContent='按 Ctrl+C'}
 setTimeout(()=>el.textContent='复制键',1600)
}
onhashchange=render;get('search').oninput=get('type').onchange=render;render()
</script></html>"""
(kit/'index.html').write_text(html.replace('__DATA__',data),encoding='utf8')
