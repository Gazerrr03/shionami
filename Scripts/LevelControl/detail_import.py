"""P1 精细模型本地装配器。只生成中间包，不修改草稿、UE 或源文件。"""
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile

import numpy as np

from detail_model import axis, classify, collision, digest, geometry, localize, packet, rounded, slot, title
from mass_sections import slice_triangles

HERE = Path(__file__).resolve().parent
MAX_FILE = 32*1024*1024
PIPELINE = 1


class Input:
    """导入器统一上报按角点展开的三角面。保留法线、UV 缝以及源材质序。"""
    def __init__(self, fmt, options):
        self.fmt = fmt
        self.unit = options.get("unit","auto")
        self.up = options.get("axis","auto")
        if self.unit=="auto":
            self.unit="m"
        if self.up=="auto":
            self.up="y" if fmt=="glb" else "z"
        if self.up not in ("z","y") or self.unit not in ("m","cm","mm"):
            raise ValueError("请选择 m、cm 或 mm，以及 y 或 z 朝上")
        self.ratio={"m":100., "cm":1., "mm":.1}[self.unit]
        self.siteId = self.stamp = None
        self.rows, self.warnings, self.images = [], [], {}
        self.geometry_cache={}
        self.count = 0

    def metadata(self, meta):
        if not isinstance(meta,dict):
            raise ValueError("文件地块标记错误")
        sid, stamp = meta.get("id",meta.get("siteId")),meta.get("stamp")
        if sid is None and stamp is None:
            return
        if not all(isinstance(s,str) and s.isprintable() and 1<=len(s)<=256 for s in (sid,stamp)):
            raise ValueError("文件的地块标识不完整")
        if self.siteId and (self.siteId,self.stamp)!=(sid,stamp):
            raise ValueError("文件对应多个不同的地块，请拆分")
        self.siteId, self.stamp = sid,stamp

    def warn(self,message):
        if len(self.warnings)<64 and message not in self.warnings:
            self.warnings.append(message)

    def add(self,name,layer,xyz,slots=None,indices=None,normals=None,uv=None,kind=None):
        name,layer=title(name),title(layer)
        kind=kind or classify(name,layer)
        if kind=="ignore":
            return
        xyz=np.asarray(xyz,dtype=float)
        self.count += len(xyz)
        if self.count>1200000 or len(xyz)>300000 or len(self.rows)>=4096:
            raise ValueError("精细模型展开后最多 4096 件、120 万三角面，单件上限 30 万面")
        if len(xyz)<1 or xyz.shape[1:]!=(3,3) or not np.isfinite(xyz).all() or abs(xyz).max()*self.ratio>1e7:
            raise ValueError(name+" 顶点为空、非有限数或超出范围")
        if self.up=="y":
            change=axis(0)
            change[1:,1:]=[[0,1],[-1,0]]
            xyz=xyz@change
            if normals is not None:
                normals=normals@change
        if not slots:
            slots=[slot(layer or name)]
        indices=np.zeros(len(xyz),dtype=np.int32) if indices is None else np.asarray(indices,dtype=np.int32)
        if len(slots)>64 or len(indices)!=len(xyz) or indices.min()<0 or indices.max()>=len(slots):
            raise ValueError(name+" 材质槽数量或索引错误")
        self.rows.append(dict(name=name or f"Part_{len(self.rows)+1:04d}", layer=layer, kind=kind,
                              xyz=xyz*self.ratio,slots=slots,indices=indices,normals=normals,uv=uv))


def _options(options):
    if not isinstance(options,dict):
        raise ValueError("精细导入设置必须为对象")
    cfg=dict(mode="auto",uvMode="repair",ground=True,xCm=0,yCm=0,yawDegrees=0,scale=1,
             unit="auto",axis="auto",fbx=True)
    if options.keys()-cfg.keys():
        raise ValueError("未知精细导入选项 "+str(sorted(options.keys()-cfg.keys())))
    cfg.update(options)
    if cfg["mode"] not in ("auto","overlay","complete") or cfg["uvMode"] not in ("repair","retile","keep"):
        raise ValueError("装配模式或 UV 策略无效")
    if not all(type(cfg[k]) is bool for k in ("ground","fbx")):
        raise ValueError("落地和 FBX 开关须为布尔值")
    for key,lo,hi in (("xCm",-1e5,1e5),("yCm",-1e5,1e5),("scale",.0001,1e4),("yawDegrees",-360,360)):
        if type(cfg[key]) not in (int,float) or not lo<=cfg[key]<=hi:
            raise ValueError(key+" 超出范围")
    return cfg


def _asset(row, root, cfg, assets, report):
    xyz,pivot,yaw,size=localize(row["xyz"])
    normals=row["normals"]
    if normals is not None:
        normals=normals@axis(yaw)
    slots=[dict(s,name=f'P1D_{i:02d}_{s["role"]}') for i,s in enumerate(row["slots"])]
    collidable=row["kind"]=="collision" or (not row["noCollision"] and float(min(size))>.1 and
        not any(k in (row["name"]+" "+row["layer"]).upper() for k in ("DECOR","NOCOLLISION","NO_COLLISION"))
        and not all(s["role"]=="light" for s in slots))
    # 首次展开后保存精确的局部属性指纹。后续完全相同的引用无需重复展 UV、合并切缝或计算碰撞。
    record=dict(name=row["name"],layer=row["layer"],positionCm=rounded(pivot),
                yawDegrees=round(yaw,6),visible=row["kind"]!="collision")
    cache=hashlib.sha256(packet([slots,collidable,record["visible"]]))
    for arr in (xyz,normals,row["uv"],row["indices"]):
        if arr is None:
            cache.update(b"-")
        else:
            cache.update(str((arr.shape,arr.dtype)).encode())
            cache.update(np.ascontiguousarray(arr))
    token=cache.digest()
    if token in report.geometry_cache:
        return dict(record,asset=report.geometry_cache[token])
    geo,audit=geometry(xyz,normals,row["uv"],row["indices"],cfg["uvMode"])
    key=digest([PIPELINE,geo,slots,collidable,not record["visible"]])
    uid="SM_P1D_"+key[:16]
    report.geometry_cache[token]=uid
    if uid not in assets:
        if len(assets)>=512:
            raise ValueError("独立静态网格数量超过 512，请合并细碎装饰或复用组件")
        hulls=collision(xyz) if collidable else []
        if not hulls and row["kind"]=="collision":
            raise ValueError("无法生成 "+row["name"]+" 简单碰撞，请拆成多个凸体")
        if collidable and not hulls:
            report.warn(row["name"]+" 缺少可靠的闭合碰撞，请添加分凸 COLLISION_ 构件")
        geo["hulls"]=hulls
        blob=packet(geo)
        path="geometry/"+uid+".json"
        (root/path).write_bytes(blob)
        assets[uid]=dict(id=uid,fbx="assets/"+uid+".fbx" if cfg["fbx"] else None,
                         geometry=path,geometrySha256=hashlib.sha256(blob).hexdigest(),
                         slots=slots,sizeCm=rounded(size),triangles=len(xyz),uvAudit=audit,
                         collision="convex" if hulls else "none",convexCount=len(hulls))
    return dict(record,asset=uid)


def _assemble(doc, root, cfg, source):
    if not doc.rows:
        raise ValueError("文件没有可导入的几何")
    kinds={r["kind"] for r in doc.rows}
    layered="detail" in kinds
    # Rhino 导出的默认可编辑层名为 MASS。无其他明确细节层时普通对象均按精模处理。
    mode=cfg["mode"]
    if mode=="auto":
        mode="overlay" if layered and "structure" in kinds else "complete"
    if mode=="overlay" and "structure" not in kinds:
        raise ValueError("外皮叠加需要 MASS 结构层，请补充基准体块或选择完整模型")
    for r in doc.rows:
        if r["kind"]=="structure" and not layered and mode=="complete" and "auto" not in kinds:
            r["kind"]="detail"
        if r["kind"]=="auto":
            r["kind"]="detail"
    if not any(r["kind"]=="detail" for r in doc.rows):
        raise ValueError("未找到外观模型，请把作者部件放在 DETAIL_* 图层")
    base=[r for r in doc.rows if r["kind"]=="structure"] or [r for r in doc.rows if r["kind"]=="detail"]
    z0=min(r["xyz"][:,:,2].min() for r in base) if cfg["ground"] else 0.
    tx=axis(cfg["yawDegrees"])
    shift=np.array([cfg["xCm"],cfg["yCm"],-z0*cfg["scale"]])
    explicit="collision" in kinds
    assets, instances, portals, structure = {}, [], [], []
    lows,highs=[],[]
    for row in doc.rows:
        xyz=row["xyz"]=row["xyz"]@tx.T*cfg["scale"]+shift
        if np.abs(xyz).max()>1e6:
            raise ValueError("几何坐标超出地块范围，请核对单位或回到地块局部原点")
        if np.ptp(xyz,axis=(0,1)).max()>100000:
            raise ValueError("单件尺寸超过 1 km，请检查导入单位和模型比例")
        if row["normals"] is not None:
            row["normals"]=row["normals"]@tx.T
        if row["kind"]=="structure":
            bands=slice_triangles(xyz.reshape(-1,3),np.arange(len(xyz)*3).reshape(-1,3))
            structure.append(dict(name=row["name"],bands=bands))
        elif row["kind"]=="portal":
            _,p,yaw,size=localize(xyz)
            if size[0]<size[1]:
                size=size[[1,0,2]]
                yaw+=90
            portals.append(dict(name=row["name"],positionCm=rounded(p),yawDegrees=round(yaw,6),sizeCm=rounded(size)))
        else:
            row["noCollision"]=explicit
            instances.append(_asset(row,root,cfg,assets,doc))
            if row["kind"]=="detail":
                lows.append(xyz.min(axis=(0,1)))
                highs.append(xyz.max(axis=(0,1)))
    bounds=rounded(np.array([np.min(lows,axis=0),np.max(highs,axis=0)]))
    dimensions=np.subtract(*bounds[::-1])
    if dimensions.max()>100000:
        raise ValueError("单栋精模范围超过 1 km，可能夹带远离场地的对象或单位错误")
    if max(dimensions[:2])>15000 or dimensions[2]>24410:
        doc.warn("精模超出单栋常规模数，注意退界、楼层和单位。请按楼栋拆分，不会自动缩放")
    stats=dict(assets=len(assets),instances=len(instances),reused=len(instances)-len(assets),
               uniqueTriangles=sum(a["triangles"] for a in assets.values()),
               triangles=sum(assets[i["asset"]]["triangles"] for i in instances),
               hulls=sum(a["convexCount"] for a in assets.values()),
               textures=len(doc.images),**{k:sum(a["uvAudit"][k] for a in assets.values())
                                            for k in ("degenerate","repaired","stretched")})
    if stats["stretched"]:
        doc.warn("检测到伸缩比超过 4:1 的 UV，请区分 Trim 与意外拉伸。可用 retile 按 4 m 重铺")
    if stats["degenerate"] and not stats["repaired"]:
        doc.warn("保留了缺失或退化的 UV，建议选择 repair")
    recipe=dict(version=PIPELINE,sourceSha256=hashlib.sha256(source).hexdigest(),mode=mode,unit=doc.unit,format=doc.fmt,
                siteId=doc.siteId,stamp=doc.stamp,boundsCm=bounds,assets=list(assets.values()),instances=instances,
                warnings=doc.warnings,stats=stats,portals=portals,structure=(
                    dict(siteId=doc.siteId,stamp=doc.stamp,unit=doc.unit,objects=structure,warnings=[]) if structure else None))
    recipe["digest"]=digest(recipe)
    return recipe


def _blender(root, recipe, images):
    from blender_workflow import executable
    binary=executable()
    if not binary.is_file():
        raise ValueError("需要本机 Blender 5.3 生成 FBX 或转换内嵌贴图")
    with tempfile.TemporaryDirectory(prefix="batch_", dir=root) as temp:
        folder=Path(temp)
        packed={}
        for key,(suffix,data,channel) in images.items():
            stem=hashlib.sha256(data).hexdigest()+suffix
            (folder/stem).write_bytes(data)
            packed[key]=[stem,channel]
        (folder/"batch.json").write_bytes(packet(dict(assets=recipe["assets"],images=packed)))
        env={k:v for k,v in os.environ.items() if not k.upper().startswith(("MARSO_","PYTHON","BLENDER_"))}
        env.update(TEMP=temp,TMP=temp,TMPDIR=temp,PYTHONDONTWRITEBYTECODE="1",BLENDER_USER_RESOURCES=temp)
        cmd=[str(binary),"-b","--factory-startup","--offline-mode","--disable-autoexec","--python-exit-code","1",
             "--python",str(HERE/"Detail/export.py"),"--",temp]
        try:
            result=subprocess.run(cmd,cwd=temp,stdin=subprocess.DEVNULL,capture_output=True,
                                  env=env,timeout=180,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        except subprocess.TimeoutExpired as exc:
            raise ValueError("Blender 转换超时，请减少唯一组件和贴图数量") from exc
        if result.returncode:
            reason=(result.stderr+result.stdout).decode("utf-8",errors="replace")[-640:]
            raise ValueError("Blender 转换未通过 "+reason)
        for a in recipe["assets"]:
            if a["fbx"]:
                a["fbxSha256"]=hashlib.sha256((root/a["fbx"]).read_bytes()).hexdigest()
        for key in packed:
            if not (root/key).is_file():
                raise ValueError("贴图转换失败")


def build(data: bytes, fmt: str, options: dict, output: Path) -> dict:
    """从内存中的单个模型生成资产包。调用者指定新的专用目录，客户端不可指定路径。"""
    cfg=_options(options)
    if not isinstance(data,bytes) or not 0<len(data)<=MAX_FILE:
        raise ValueError("精细模型文件不能为空或超过 32 MiB")
    if fmt not in ("obj","glb","3dm"):
        raise ValueError("请传入 3dm、glb 或 obj")
    output=Path(output)
    if output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise ValueError("输出目录须为新的空目录")
    doc=Input(fmt,cfg)
    if fmt=="3dm":
        from detail_rhino import read
    elif fmt=="obj":
        from detail_mesh import obj as read
    else:
        from detail_mesh import glb as read
    read(data,doc)
    for folder in ("assets","geometry","textures"):
        (output/folder).mkdir(parents=True,exist_ok=True)
    recipe=_assemble(doc,output,cfg,data)
    if cfg["fbx"] or doc.images:
        _blender(output,recipe,doc.images)
    if doc.images:
        recipe["textureSha256"]={k:hashlib.sha256((output/k).read_bytes()).hexdigest() for k in doc.images}
        verified={k:v for k,v in recipe.items() if k!="digest"}
        verified["assets"]=[{k:v for k,v in a.items() if k!="fbxSha256"} for a in recipe["assets"]]
        recipe["digest"]=digest(verified)
    (output/"recipe.json").write_bytes(packet(recipe))
    return recipe
