"""P1 精模装配协议。网页以只读包试算，UE 回放再核对原文件、逐件 FBX 和成功的导入回执。"""
import hashlib
import json
import re
import stat
from functools import lru_cache
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
DEST = "/Game/AI_layout/P1Detail/"
PARENT = "/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster"
SHA = re.compile(r"[a-f0-9]{64}")
MIB = 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError("P1 精模 · " + message)


def _digest(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                                     allow_nan=False).encode("utf8")).hexdigest()


def _identity(obj):
    require(isinstance(obj,dict) and set(obj)=={"version","digest","mode"} and
            type(obj["version"]) is int and obj["version"]==1 and obj["mode"] in ("complete","overlay")
            and isinstance(obj["digest"],str) and SHA.fullmatch(obj["digest"]), "仅支持版本 1、包摘要和装配方式")
    return obj["digest"]


def signature(c,p):
    if "cityDetail" not in c:
        return ""
    require(p.get("priority")=="P1", "仅限 P1 重点建筑")
    return "|detail="+_identity(c["cityDetail"])


def _file(path,limit):
    """所有文件名均由已验证的十六进制短名派生，不接受用户路径或链接。"""
    try:
        relative=path.relative_to(PROJECT)
        p=PROJECT
        for name in relative.parts:
            p/=name
            st=p.lstat()
            require(not stat.S_ISLNK(st.st_mode) and not getattr(st,"st_file_attributes",0)&0x400,
                    "资产目录不得含链接或重解析点")
        require(stat.S_ISREG(st.st_mode) and st.st_nlink==1 and 0<st.st_size<=limit*MIB,
                "文件过大或不是独立文件 "+path.name)
        return st
    except OSError as exc:
        raise ValueError("P1 精模 · 缺少 "+path.name+"，请重新导入并核对工程") from exc


@lru_cache(maxsize=4096)
def _sha(path,stamp):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()


def _check(path,expected,limit,full):
    st=_file(path,limit)
    require(isinstance(expected,str) and SHA.fullmatch(expected),path.name+" 摘要缺失")
    # 网页连续调色、拖动楼体时沿用相同文件的哈希。UE 发布、试装时强制重读。
    stamp=(st.st_size,st.st_mtime_ns,st.st_ctime_ns,st.st_ino)
    require((_sha.__wrapped__ if full else _sha)(path,stamp)==expected,path.name+" 文件摘要改变")


def _vector(v,lim=1e6):
    return isinstance(v,list) and len(v)==3 and all(type(x) in (int,float) and -lim<=x<=lim for x in v)


def read(digest, *, full=False):
    """以包摘要定位工程资产；不读取任意路径。检查失败不得降级到原白盒。"""
    require(isinstance(digest,str) and SHA.fullmatch(digest),"包摘要无效")
    folder=PROJECT/"ArtSource/P1Detail"/digest
    path=folder/"recipe.json"
    _file(path,20)
    try:
        d=json.loads(path.read_bytes())
        require(d["version"]==1 and d["digest"]==digest and d["mode"] in ("overlay","complete")
                and d["format"] in ("obj","glb","3dm"),"清单版本或格式无效")
        require(1<=len(d["assets"])<=512 and 1<=len(d["instances"])<=4096,"构件数量超限")
        value={k:v for k,v in d.items() if k!="digest"}
        value["assets"]=[{k:v for k,v in a.items() if k!="fbxSha256"} for a in d["assets"]]
        require(_digest(value)==digest,"缓存清单与试算结果不同")
        _check(folder/("source."+d["format"]),d["sourceSha256"],32,full)
        require(d["mode"]!="overlay" or d.get("structure"),"外皮叠加需要 MASS 结构层")
        require(len(d["boundsCm"])==2 and all(_vector(v) for v in d["boundsCm"]),"包围范围错误")
        ids=set()
        textures=set()
        for a in d["assets"]:
            name=a["id"]
            require(isinstance(name,str) and re.fullmatch("SM_P1D_[0-9a-f]{16}",name) and name not in ids,
                    "母件键无效或重复")
            ids.add(name)
            require(a["fbx"]=="assets/"+name+".fbx" and a["geometry"]=="geometry/"+name+".json",
                    "缺少 FBX 或几何缓存 "+name)
            _check(folder/a["fbx"],a.get("fbxSha256"),256,full)
            _check(folder/a["geometry"],a["geometrySha256"],512,full)
            require(1<=len(a["slots"])<=64 and type(a["convexCount"]) is int and 0<=a["convexCount"]<=48
                    and a["collision"]==("convex" if a["convexCount"] else "none"),"碰撞或材质槽无效 "+name)
            for j,s in enumerate(a["slots"]):
                role=s["role"]
                special={"glass":"M_CE_Glass","light":"M_CE_Light"}.get(role)
                parent="/Game/AI_layout/CityEditor/"+special+"."+special if special else PARENT
                require(role in ("wall","metal","trim","glass","light") and s["name"]==f"P1D_{j:02d}_{role}"
                        and s["parent"]==parent,"材质父链错误 "+name)
                for key in s["textures"].values():
                    require(re.fullmatch(r"textures/T_P1D_[0-9a-f]{16}_(baseColor|normal|orm|mr)\.png",key),"贴图文件名错误")
                    textures.add(key)
        for key in textures:
            if "textureSha256" in d:
                _check(folder/key,d["textureSha256"][key],72,full)
            else:
                _file(folder/key,72)
        require(set(i["asset"] for i in d["instances"])==ids and any(i["visible"] for i in d["instances"]),
                "母件与实例不匹配")
        return d
    except (KeyError,TypeError,IndexError,AttributeError,RecursionError,OSError,json.JSONDecodeError) as exc:
        raise ValueError("P1 精模 · 资产清单不完整，请重做导入") from exc


def receipt(d):
    """核对导入者、源摘要、槽名、碰撞、UV 与本工程资产路径。返回的路径已限定在精模包内。"""
    path=PROJECT/"Saved/CityV4/P1Detail"/(d["digest"]+".json")
    _file(path,24)
    try:
        r=json.loads(path.read_bytes())
        require(r.get("ok") is True and r["version"]==1 and r["digest"]==d["digest"] and r["engine"].startswith("5.9.")
                and r["sourceSha256"]==d["sourceSha256"] and r["instances"]==len(d["instances"])
                and set(r["assets"])=={a["id"] for a in d["assets"]},"尚未完成本工程的 UE 5.9 资产导入")
        for a in d["assets"]:
            uid=a["id"]
            b=r["assets"][uid]
            require(b["sourceHash"]==a["fbxSha256"] and b["assetPath"]==DEST+"Meshes/"+uid+"."+uid and
                    b["convexCount"]==a["convexCount"] and b["collision"]==bool(a["convexCount"]) and
                    b["fullUV"] is True and 0<=b["errorCm"]<.1 and b.get("triangles",a["triangles"])==a["triangles"],
                    "尺寸、UV、碰撞或 FBX 回执不匹配 "+uid)
            expected={}
            for s in a["slots"]:
                key=_digest(s)
                name="MI_P1D_"+key[:16]
                mat=r["materials"][key]
                require(mat["parent"]==s["parent"] and mat["path"]==DEST+"Materials/"+name+"."+name,
                        "材质回执不匹配 "+uid)
                expected[s["name"]]=mat["path"]
            require(len(b["slots"])==len(b["materials"])==len(expected)
                    and dict(zip(b["slots"],b["materials"]))==expected,"槽名或材质实例不符 "+uid)
        return r
    except (KeyError,TypeError,IndexError,AttributeError,RecursionError,OSError,json.JSONDecodeError) as exc:
        raise ValueError("P1 精模 · UE 回执缺失或损坏，请重新导入") from exc


def _rows(d,offset):
    require(_vector(offset),"锚点错误")
    assets={a["id"]:a for a in d["assets"]}
    result=[]
    for n,i in enumerate(d["instances"]):
        a=assets[i["asset"]]
        collision=bool(a["convexCount"])
        pos=i.get("positionCm")
        yaw=i.get("yawDegrees")
        require(type(i["visible"]) is bool and (i["visible"] or collision) and _vector(pos)
                and type(yaw) in (float,int) and -720<=yaw<=720,"实例位置或碰撞无效")
        local=[round(x-y,6) for x,y in zip(pos,offset)]
        require(_vector(local,100000),"局部坐标超出范围")
        role="detail" if i["visible"] else "detail_proxy"
        result.append([f"detail/{n}",role,"detail:"+a["id"][7:],*local,100,100,100,yaw,0,collision])
    return result


def assemble(c,spec):
    """原模块不会保存用户指定的网格路径。此处只合入由本地清单展开的、未缩放的原材质实例。"""
    obj=c["cityDetail"]
    d=read(_identity(obj))
    require(d["mode"]==obj["mode"],"装配模式与已导入资产不符")
    mass=c.get("cityMassing")
    require(d["mode"]!="overlay" or mass,"叠加外皮需同时保留对应的 MASS 体块")
    if d.get("siteId") is not None:
        require(d["siteId"]==(c.get("cityLotId") or "building/"+c["id"])
                and (not mass or d.get("stamp")==mass["stamp"]),"精模来源地块或坐标标记不符")
    lo,hi=d["boundsCm"]
    x,y=mass["offsetCm"] if mass else [(a+b)/2 for a,b in zip(lo[:2],hi[:2])]
    z=lo[2]
    if d.get("structure"):
        try:
            z=min(t["baseCm"] for body in d["structure"]["objects"] for t in body["bands"])
        except (KeyError,TypeError,ValueError) as exc:
            raise ValueError("P1 精模 · 缺少有效的结构标高") from exc
    offset=[x,y,z]
    extra=_rows(d,offset)
    if d["mode"]=="complete":
        # 完整楼体只使用真实几何，定位标记不入场，不叠加外墙、板或视差片。
        require(not (c.get("cityAccess") or {}).get("cores"),"完整模型请保留作者的楼梯、电梯空间，勿重复生成井道")
        rows=[]
        spec.update(roles=[],rooms=0)
    else:
        rows=json.loads(spec["modules"])
    rows.extend(extra)
    text=json.dumps(rows,separators=(",",":"),allow_nan=False)
    require(len(text)<=3000000 and len(rows)<=24000,"装配体过大，请拆分")
    spec.update(count=len(rows),modules=text,cityDetail=dict(obj,offsetCm=offset,count=len(extra)))
    return spec


def verify(spec):
    """UE 试装与正式装配共用。重新解析固定清单，拒绝以报文偷换子件、碰撞与材质。"""
    expected=spec["cityDetail"]
    require(isinstance(expected,dict) and set(expected)=={"version","digest","mode","offsetCm","count"},"装配参数无效")
    d=read(_identity({k:expected[k] for k in ("version","digest","mode")}),full=True)
    extra=_rows(d,expected["offsetCm"])
    rows=json.loads(spec["modules"])
    start=len(rows)-len(extra)
    require(d["mode"]==expected["mode"] and len(extra)==expected["count"] and len(rows)==spec["count"] and
            (start==0 if d["mode"]=="complete" else start>0) and rows[start:]==extra and
            all(not row[2].startswith("detail:") for row in rows[:start]),"装配表与精模清单不符")
    try:
        return published(d)
    except ValueError as exc:
        raise ValueError("请先点击“导出 UE”完成精模入库。"+str(exc)) from exc


def published(d):
    """成功回执必须有相应网格、实例和自带纹理包。避免把其他工作区的回执当成本机已入库。"""
    r=receipt(d)
    for group,pattern,paths in (
        ("Meshes",r"SM_P1D_[a-f0-9]{16}",[a["assetPath"] for a in r["assets"].values()]),
        ("Materials",r"MI_P1D_[a-f0-9]{16}",[a["path"] for a in r["materials"].values()]),
        ("Textures",r"T_P1D_[a-f0-9]{16}_(?:baseColor|normal|mr|orm)",list(r["textures"].values()))
    ):
        for path in paths:
            name=path.rsplit("/",1)[-1].split(".",1)[0]
            require(re.fullmatch(pattern,name) and path==DEST+group+"/"+name+"."+name,"回执资产路径不符")
            _file(PROJECT/"Content/AI_layout/P1Detail"/group/(name+".uasset"),512)
    return r
