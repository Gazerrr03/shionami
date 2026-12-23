"""UE 侧四面立面模块协议。只把列数与有限换型交给 PCG，不接受路径或几何。"""
import hashlib
import math


FACES = ("front","right","rear","left")
KINDS = ("window","solid","balcony","shop","door","service")
MODULE_BASE = 16384


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def _digest(lines):
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()[:16]


def _slots(row, columns):
    width,depth,floors = row["size"]
    style = row["style"]
    for side,count in enumerate(columns):
        length = depth if side%2 else width
        across = width if side%2 else depth
        door_t = 1.-style["service"] if side==2 else style["entry"]
        door_bay = min(count,max(1,math.floor(door_t*count+.000001)+1))
        for floor in range(1,floors+1):
            for bay in range(1,count+1):
                key = f"{FACES[side]}/f{floor}/b{bay}"
                kind = "shop" if side==0 and floor==1 else "window"
                if side in (0,2) and floor==1 and bay==door_bay:
                    kind = "door" if side==0 else "service"
                yield key,kind,side,floor,((bay-.5)/count-.5)*length,10.-across/2,length/count


def prepare(data, row):
    style = row["style"]
    _require(isinstance(data,dict) and data.keys()=={"version","columns","overrides"} and
             type(data["version"]) is int and data["version"]==1 and not style["fallback"] and style["service"]>=0,
             "立面模块缺少门位、楼体或版本")
    columns = data["columns"]
    changes = data["overrides"]
    side = min(6,max(1,int(row["size"][1]/290+.5)))
    _require(isinstance(columns,list) and all(type(n) is int and 1<=n<=6 for n in columns)
             and columns==[style["bays"],side,style["bays"],side] and isinstance(changes,dict)
             and len(changes)<=288, "立面模块开间与本栋不符")
    overrides=[]
    for index,(key,default,_,floor,*_) in enumerate(_slots(row,columns)):
        if key not in changes:
            continue
        kind = changes[key]
        _require(default not in ("door","service") and kind in KINDS[:4] and not (kind=="balcony" and floor==1),
                 "入口不得换型，首层不得增加阳台")
        overrides.extend((index,KINDS.index(kind)))
    _require(len(overrides)==len(changes)*2, "立面换型槽号超出本栋范围")
    style.update(module_columns=columns,module_overrides=overrides)
    row["modules"] = data


def split(rows, keys, frames):
    """只传回墙头梁变换。一格的其余实件已在 C++ 批次中逐一核对位置、角色和顺序。"""
    _require(len(keys)==len(frames),"实际模块变换数量不符")
    actual = {}
    studio_keys,studio_frames = [],[]
    for packed,frame in zip(keys,frames):
        code,building=divmod(packed,256)
        if code<MODULE_BASE:
            studio_keys.append(packed)
            studio_frames.append(frame)
            continue
        index,encoded=divmod(code-MODULE_BASE,256)
        kind,parts=divmod(encoded,32)
        _require(0<=building<len(rows) and "modules" in rows[building] and kind<len(KINDS) and 1<=parts<=24,
                 "模块实际槽号、件数或换型无效")
        current = actual.setdefault(building,{})
        _require(index not in current,"同一格立面重复装配")
        current[index]=(KINDS[kind],parts,frame)
    return studio_keys,studio_frames,actual


def readback(row, actual):
    """由世界空间实件反推楼底局部中心、宽度、墙厚、层高与转向，逐槽检验后生成摘要。"""
    params = row["modules"]
    columns,changes = params["columns"],params["overrides"]
    _require(len(actual)==sum(columns)*row["size"][2], "四面立面存在漏格")
    cx,cy,cz=row["center"]
    lines=[]
    pieces=0
    samples=[]
    for index,(key,default,side,floor,along,inward,width) in enumerate(_slots(row,columns)):
        _require(index in actual,"立面实例顺序有误")
        kind,count,(location,size,yaw)=actual[index]
        theta=row["yaw"]+90*side
        u,v=math.cos(math.radians(theta)),math.sin(math.radians(theta))
        x,y,z=location
        # 20 厘米厚 × 64 厘米高的墙头梁与槽中心相差 133 厘米。
        center=[x,y,z-133.]
        expected=[cx+along*u-inward*v,cy+along*v+inward*u,cz+(floor-.5)*330.]
        _require(kind==changes.get(key,default) and math.dist(size,[width,20.,64.])<.2 and
                 math.dist(center,expected)<.3 and abs(math.remainder(yaw-theta,360))<.05,
                 f"{key} 模块类型、中心、宽度或朝向与楼体不符")
        lines.append(key+"="+kind)
        pieces+=count
        if row.get("focus") and (key in changes or kind in ("door","service")) and len(samples)<8:
            samples.append(dict(key=key,kind=kind,instances=count,centerCm=center,sizeCm=[size[0],size[1],330.],
                                yawDegrees=yaw))
    result=dict(moduleCount=len(lines),moduleInstances=pieces,moduleDigest=_digest(lines))
    if samples:
        result.update(moduleSamples=samples)
    return result


def summary(details):
    rows = sorted((r for r in details if "moduleDigest" in r),key=lambda r:r["id"])
    return dict(moduleCount=sum(r["moduleCount"] for r in rows),
                moduleInstances=sum(r["moduleInstances"] for r in rows),
                moduleDigest=_digest(r["id"]+"="+r["moduleDigest"] for r in rows) if rows else None)
