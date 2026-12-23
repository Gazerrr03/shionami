"""P1 高精回传缓存。接收文件本身，派生固定路径。装配回执按包摘要单独校验。"""
import base64
import binascii
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

if __name__=="__main__":
    sys.path.insert(0,str(Path(__file__).resolve().parent))
from mass_exchange import MAX_FILE, MAX_REQUEST, HERE, PROJECT

_SLOT=threading.BoundedSemaphore(1)


def geometry(key):
    """浏览器按摘要索取同一份三角面与实例引用，草案内不嵌入几何或文件路径。"""
    import city_detail
    d=city_detail.read(key)
    folder=PROJECT/"ArtSource/P1Detail"/key
    assets=[]
    budget=260000
    for a in sorted(d["assets"],key=lambda row:row["triangles"]):
        geo=None
        if budget>=a["triangles"]:
            budget-=a["triangles"]
            geo=json.loads((folder/a["geometry"]).read_bytes())
            geo={k:geo[k] for k in ("verticesCm","faces","materialIndices")}
        assets.append(dict(id=a["id"],sizeCm=a["sizeCm"],slots=[
            dict(role=s["role"],color=s["color"],opacity=s["opacity"]) for s in a["slots"]],geometry=geo))
    low=d["boundsCm"][0][2]
    if d["structure"]:
        low=min(b["baseCm"] for obj in d["structure"]["objects"] for b in obj["bands"])
    try:
        city_detail.published(d)
        imported=True
    except ValueError:
        imported=False
    return dict(version=1,digest=key,mode=d["mode"],assets=assets,instances=d["instances"],stats=d["stats"],
                boundsCm=d["boundsCm"],portals=d["portals"],bottomCm=low,structure=bool(d["structure"]),
                warnings=d["warnings"],proxies=sum(not a["geometry"] for a in assets),imported=imported)


def run_worker(request):
    if request["action"]!="read" or request["format"] not in ("obj","glb","3dm"):
        raise ValueError("高精回传支持 OBJ、GLB 与 3DM，STL 请走体块模式")
    if not _SLOT.acquire(timeout=1):
        raise ValueError("已有模型正在拆件，请等当前任务完成")
    try:
        raw=json.dumps(request,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode("utf8")
        if len(raw)>MAX_REQUEST:
            raise ValueError("模型数据过大")
        tmp=PROJECT/"Saved/Temp"
        tmp.mkdir(exist_ok=True,parents=True)
        env={k:v for k,v in os.environ.items() if not k.upper().startswith(("MARSO_","PYTHON","BLENDER_"))}
        env.update(TEMP=str(tmp),TMP=str(tmp),TMPDIR=str(tmp))
        proc=subprocess.run([sys.executable,"-I","-B","-X","utf8",str(HERE/"detail_exchange.py")],
                    cwd=PROJECT,input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,timeout=240,
                    creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        if proc.returncode or not proc.stdout:
            raise ValueError("高精模型本地处理未通过，原楼保持不变")
        result=json.loads(proc.stdout)
        if "error" in result:
            raise ValueError(result["error"])
        result["preview"]=geometry(result["detail"]["digest"])
        return result
    except subprocess.TimeoutExpired:
        raise ValueError("模型处理超过 4 分钟，请减少唯一构件和贴图后重试") from None
    finally:
        _SLOT.release()


def projection(recipe,folder):
    """用可见几何投影做用地占用检查。优先采用显式 MASS，缺失时保留凹角和通院。"""
    import numpy as np
    import shapely
    from shapely.affinity import rotate,translate
    from shapely.ops import unary_union
    from mass_sections import parts
    polygons={}
    for a in recipe["assets"]:
        g=json.loads((folder/a["geometry"]).read_bytes())
        vertices=np.asarray(g["verticesCm"])[:,:2]
        faces=vertices[np.asarray(g["faces"],dtype=int)]
        a1=faces[:,1]-faces[:,0]
        a2=faces[:,2]-faces[:,0]
        faces=faces[np.abs(a1[:,0]*a2[:,1]-a1[:,1]*a2[:,0])>1.e-7]
        # 对数十万三角面的唯一雕塑，分块做投影合并，控制解析进程的峰值内存。
        blocks=[shapely.union_all(shapely.polygons(faces[i:i+4096]),grid_size=.001)
                for i in range(0,len(faces),4096)]
        poly=unary_union(blocks) if blocks else shapely.MultiPoint(vertices).convex_hull
        polygons[a["id"]]=poly
    pieces=[]
    for row in recipe["instances"]:
        if not row["visible"]:
            continue
        shape=rotate(polygons[row["asset"]],row["yawDegrees"],origin=(0,0))
        x,y,_=row["positionCm"]
        pieces.append(translate(shape,x,y))
    merged=shapely.union_all(pieces,grid_size=.001)
    if merged.is_empty:
        raise ValueError("没有可见的精模轮廓")
    # 无顶面时墙线不围成面；封闭外壳只用于定位与边界校核，绝不替代导入网格。
    if not list(parts(merged)) or merged.area<merged.convex_hull.area*.18:
        merged=merged.convex_hull
    return merged


def process(request):
    from shapely import Polygon
    from mass_compile import compile_plan, outlines, parts
    from mass_plan import digest
    from detail_import import build
    import city_detail
    fmt=request["format"]
    try:
        raw=base64.b64decode(request["data"],validate=True)
    except (ValueError,binascii.Error):
        raise ValueError("模型传输未完成，请重新选择") from None
    if not 0<len(raw)<=MAX_FILE:
        raise ValueError("请输入非空模型，单个文件不超过 32 MiB")
    opts=dict(request["options"])
    heights={k:opts.pop(k) for k in ("groundCm","floorCm") if k in opts}
    opts.update(fbx=True)
    site=request["site"]
    boundary=Polygon(site["boundaryCm"])
    if not boundary.is_valid or boundary.area<10:
        raise ValueError("地块边界无效")
    root=PROJECT/"ArtSource/P1Detail"
    root.mkdir(parents=True,exist_ok=True)
    if root.resolve()!=root.absolute() or not root.resolve().is_relative_to(PROJECT):
        raise ValueError("精模库路径不在工程内")
    with tempfile.TemporaryDirectory(prefix="p1_",dir=PROJECT/"Saved/Temp") as temp:
        folder=Path(temp)/"parts"
        d=build(raw,fmt,opts,folder)
        (folder/("source."+fmt)).write_bytes(raw)
        footprint=projection(d,folder)
        warnings=list(d["warnings"])
        if not boundary.buffer(.1).covers(footprint):
            if site.get("inferred"):
                warnings.append("外挑构件超出原楼参考范围，请检查相邻建筑。")
            else:
                raise ValueError("精模存在越过用地边界的几何，请核对比例、原点、外挑和偏移")
        model=d.get("structure")
        if not model:
            if d["mode"]=="overlay":
                raise ValueError("叠加细节需要 MASS 结构层和 DETAIL 细部层")
            lo,hi=d["boundsCm"]
            rings=[outlines(p.simplify(.1)) for p in parts(footprint) if p.area>=100]
            if not rings:
                raise ValueError("精模缺少可辨认的水平投影，请提供 MASS 层")
            bodies=[dict(name="楼体投影",bands=[dict(baseCm=lo[2],topCm=hi[2],ringsCm=r)]) for r in rings]
            model=dict(objects=bodies,siteId=d["siteId"],stamp=d["stamp"],unit=d["unit"])
            warnings.append("按模型投影定位。楼层用作查看标高，保留原模型的门窗、楼板和通行空间。")
        # 源坐标已经旋转、等比缩放和落地；此处只推导分层，禁止重复变换。
        result=compile_plan(site,model,{**heights,"ground":opts.get("ground",True)})
        m=result["mass"]
        if d["mode"]=="complete":
            # 雨棚、立柱和金属收口都参与占地校验。它们不会生成墙体，也不能用于猜测入口。
            m["authored"]=d["digest"]
            m.pop("entryChord",None)
            if d["portals"]:
                gate=min(d["portals"],key=lambda p:p["positionCm"][2])
                m["portalCm"]=[round(gate["positionCm"][i]-m["offsetCm"][i],5) for i in range(2)]+[gate["yawDegrees"]]
            m["digest"]=digest(m)
        if site.get("inferred"):
            m.update(referenceBoundaryCm=site["boundaryCm"],referenceOriginCm=site["originCm"],
                     referenceYawDegrees=site["yawDegrees"])
            m["digest"]=digest(m)
        if d["mode"]=="complete" and not d["portals"]:
            warnings.append("未检测到 PORTAL 入口标记，请复核通行和碰撞。")
        result.update(detail=dict(version=1,digest=d["digest"],mode=d["mode"]),stats=d["stats"],
                      warnings=list(dict.fromkeys(warnings+result["warnings"])))
        dest=root/d["digest"]
        if not dest.exists():
            try:
                folder.rename(dest)
            except FileExistsError:
                pass
        city_detail.read(d["digest"],full=True)
        return result


if __name__=="__main__":
    sys.path[:0]=[str(HERE),str(PROJECT/"Saved/Tools/Massing/py313")]
    try:
        value=process(json.load(sys.stdin))
        out=json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(",",":"))
    except ImportError:
        out=json.dumps({"error":"缺少本地模型依赖，请运行 Scripts/Install-Massing.ps1"})
    except ValueError as exc:
        out=json.dumps({"error":str(exc)[:400]})
    except Exception:
        out=json.dumps({"error":"精模格式或几何异常，未替换原楼"})
    sys.stdout.buffer.write(out.encode("utf8"))
