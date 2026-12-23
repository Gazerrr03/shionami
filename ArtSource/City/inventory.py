"""从实际 Blender、UE 清单和配方生成本地选件图鉴与逐件登记。"""
import json
from kit import ROOT, PARTS, CORNERS, kit
from signs import SPLIT

GROUPS = {
    "弧形商厦": "arcshop arcupper arcbelt arccap flatshop flatupper flatbelt flatcap",
    "建筑立面": "ribbon gold retail shutter round core portal window sill band coping corner fin screen stair",
    "灯箱与雨棚": "poster blade marker marquee sign hood",
    "街道与铺装": "road cross lane tactile walk kerb light rail seat post pot",
    "背街与远景": "ac lantern pole wire far tree bush",
}
CHECKS = {
    "弧形商厦": ("沿半径或切线扫掠共用型材","两端接缝与层高","远景玻璃排序及材质成本"),
    "建筑立面": ("按开间放样并拆分洞口","轮廓、洞口与装配","近距倒角与磨损"),
    "灯箱与雨棚": ("独立薄件及遮罩图集","朝向与图集区域","夜间亮度与远距边缘"),
    "街道与铺装": ("截面、分缝与铺排","道路占地和碰撞设置","实际路网适配及磨损"),
    "背街与远景": ("局部放样及重复件","尺度和挂点","正式近景替换与性能"),
}
RECIPES="../../Content/LevelControl/BuildLibrary/city/"
START="""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>商业街区 · 模块图鉴</title>
<style>
*{box-sizing:border-box}body{max-width:1500px;padding:0 4vw 80px;margin:auto;background:#101924;color:#edf5f9;font:15px/1.65 "Microsoft YaHei",sans-serif}
header{margin:28px auto;display:grid;grid-template-columns:3fr 2fr;overflow:hidden;border-radius:15px;background:#192b3b}
header img{width:100%;height:100%;object-fit:cover}header div{padding:36px}small,b,a,code{color:#6ee4d8;text-decoration:none}
h1{font-size:clamp(26px,3vw,44px);margin:6px 0}p{color:#c1d0df}a:hover{color:#ffc578;text-decoration:underline}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 0;background:#101924;position:sticky;top:0;z-index:1}
button,input{font:inherit;color:#e8f1fe;background:#243748;border:1px solid #455665;padding:6px 12px;border-radius:7px}
button{cursor:pointer}button[aria-pressed=true]{background:#62dfce;color:#101924}input{flex:1;min-width:120px}
main,.proof{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:14px}
article{border-radius:10px;background:#1b2c3d;overflow:hidden;max-width:430px}article a img{width:100%;display:block;padding:10px;background:linear-gradient(130deg,#e9f2f6,#a5bed2)}
section{padding:14px 18px}h3{margin:0 0 4px;font-size:17px}section p{margin:8px 0;font-size:14px}section a{margin-right:14px}
.proof a{display:block;background:#1b2c3d;text-align:center;padding-bottom:6px;border-radius:7px;overflow:hidden}.proof img{display:block;width:100%;aspect-ratio:1.8;object-fit:cover;margin-bottom:8px}
aside{display:flex;flex-wrap:wrap;gap:8px 22px}footer{padding-top:28px}h2{margin-top:34px}
@media(max-width:750px){header{display:block}header div{padding:20px}header img{max-height:280px}nav{position:static}}
</style>
<header><div><small>CITY KIT　 /　 UE 5.9　 +　 BLENDER 4.2</small>
<h1>商业街区 · 模块图鉴</h1>
<p>47 件网格，13 套组合。单件尺寸按 X × Y × Z 以厘米标注，缩略图各自取景。单击图片查看原图，按配方键在构件库中选用。</p>
<a href="City.blend">街区源文件</a>　<a href="Corner.blend">圆弧源文件</a>　<a href="TrimHigh.blend">Trim 高模</a></div>
<img src="alley.png" alt="背街商铺样片"></header>
<div class="proof">"""
END="""</main><footer>
<h2>材质与烘焙</h2>
<aside><a href="../../Docs/Validation/CityTrimPlan.png">分区规划</a><a href="../../Docs/Validation/CityBake.png">高模与烘焙对照</a>
<a href="T_City_Concrete.png">四方平铺底图</a><a href="T_City_Trim_Color.png">Trim 色图</a>
<a href="Trim_Normal_DX.png">DirectX 法线</a><a href="Trim_AO.png">AO</a><a href="T_City_Signs.png">招牌与雨棚 RGBA</a></aside>
<p>顶部背街和单件缩略图来自 Blender。四张场景图来自测试副本的 UE PIE，场景中的小球是原关卡的玩家。弧形商厦按首层 420、上层 400 叠放，组合原点在圆心。</p></footer>
<script>
const items=[...document.querySelectorAll('article')],buttons=[...document.querySelectorAll('button')],q=document.querySelector('input');
let group='全部';
function filter(){
 let n=0;
 for(let el of items){
  el.hidden=!(group==='全部'||el.dataset.g===group)||!(el.textContent+' '+el.dataset.name).toLowerCase().includes(q.value.trim().toLowerCase());
  if(!el.hidden)n++;
 }
 document.querySelector('output').textContent=n+' 件';
 for(let b of buttons)b.setAttribute('aria-pressed',b.textContent===group);
}
for(let b of buttons)b.onclick=()=>{group=b.textContent;filter()};
q.oninput=filter;filter();
</script></html>"""

def main():
    rows=json.loads((ROOT/"source.json").read_text(encoding="utf8"))
    ue=json.loads((ROOT/"ue.json").read_text(encoding="utf8"))
    recipes=kit()
    out=[START]
    for k,t in [("rotunda","圆弧幕墙"),("alley","背街"),("junction","商业路口"),("arcade","两层街廊")]:
        out.append(f'<a href="Validation/{k}.png"><img src="Validation/{k}.png" alt="{t}">{t}　·　UE</a>')
    out.append('</div><h2>拼装配方</h2><aside>')
    for k,(label,parts) in recipes.items():
        if k not in PARTS:
            out.append(f'<a href="{RECIPES}{k}.json">{label}　{len(parts)} 件</a>')
    out.append('</aside><nav><input type="search" placeholder="按名称、配方键或条带查找" aria-label="查找构件">')
    out.extend(f'<button type="button">{g}</button>' for g in ["全部",*GROUPS])
    out.append('<output aria-live="polite"></output></nav><main>')
    reg=["# 商业街区 · 逐件资产登记","",
         "按用户指定的 Blender 流程执行。以下均为第四级参数化试件的暂定登记，实际建模用 Blender 4.2.9 的 Python API，不涉及 Tripo、Astra 或其他外部生成模型。人工逐顶点修模为无。按试拼结果调整放样脚本、导出朝向、UV、转角截面和入口净空。近景主资产交美术复核等级。","",
         "每行均已检查尺寸和导入，组合回放覆盖范围详见 [验收记录](README.md)。建模源文件分为 [弧形商厦](Corner.blend) 和 [其余模块](City.blend)。网格名对应 /Game/AI_layout/City/ 下同名资产。","",
         "|对象与配方键|等级与选级理由|计划方法|Blender 实际网格及三角面|检查要点|待决项|",
         "|---|---|---|---|---|---|"]
    seen=set()
    for group,keys in GROUPS.items():
        method,review,pending=CHECKS[group]
        for k in keys.split():
            assert k not in seen and (ROOT/"Views"/(k+".png")).is_file()
            seen.add(k)
            title,size,*_=PARTS[k]
            r=rows[k]
            path=r["mesh"]
            dim=" × ".join(map(str,size))
            collision={"box":"盒碰撞","complex":"网格碰撞","off":"无碰撞"}[ue[k]["collision"]]
            bands=" · ".join(f"T{t:02}" for t in r["trimBands"])
            surface="RGBA 遮罩" if k in SPLIT else (bands or "共享表面")
            if len(ue[k]["slots"])==2:
                surface+=" · 玻璃"
            out.append(f'''<article data-g="{group}" data-name="{path}"><a href="Views/{k}.png"><img src="Views/{k}.png" alt="{title}" width="400" style="height:auto"></a>
<section><h3>{title}</h3><code>city/{k}</code><p>{dim} cm<br>{r["triangles"]:,} 三角面　·　{collision}<br>{surface}</p>
<a href="FBX/{path}.fbx">FBX</a><a href="{RECIPES}{k}.json">配方</a></section></article>''')
            reason="重复截面" if k in CORNERS else "简化占位" if k in ("tree","bush","far") else "简单模块"
            reg.append(f'|{title} `city/{k}`|第四级 · {reason}|{method}|[{path}](FBX/{path}.fbx) · {r["triangles"]:,}|{review}，{collision}|{pending}|')
    assert seen==set(ue)==set(rows)==set(PARTS)
    reg.extend(["|Trim 高模与投影面|第四级 · 重复截面工装，暂定|网格位移放样，投射至 4 m 平面|[TrimHigh.blend](TrimHigh.blend) · 2,367,488 个高模三角面|法线、AO、分带与左右边界已测|远距 mip 串色复核|",
                "","13 套装配在 [构件库](../../Content/LevelControl/BuildLibrary/city/) 复用上述单件。招牌和雨棚合用一张独立遮罩图，玻璃仅用于 R750 组中的四件幕墙。"])
    (ROOT/"资产登记.md").write_text("\n".join(reg)+"\n",encoding="utf8")
    (ROOT/"index.html").write_text("\n".join(out+[END])+"\n",encoding="utf8")

if __name__=="__main__":
    main()
