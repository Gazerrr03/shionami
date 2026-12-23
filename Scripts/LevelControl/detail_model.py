"""精细组件几何。单位厘米、地块局部坐标、Z 朝上，UV0 原点为左上角。"""
import hashlib
import json
import math
import re

import numpy as np
import rhino3dm as rh
import shapely as sh

from mass_sections import slice_triangles

PARENT = "/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster"
BASE = "/Game/AI_layout/CityEditor/"


def packet(data):
    return json.dumps(data, ensure_ascii=False, separators=(",",":"), sort_keys=True, allow_nan=False).encode("utf8")


def digest(data):
    return hashlib.sha256(packet(data)).hexdigest()


def title(value):
    return " ".join(str(value or "").split())[:128]


def fallback(label):
    """缺少作者槽时仍按玻璃、窗框等语义着色。物件编号保留在实例，避免复制材质与网格。"""
    role=slot(label or "Default")["role"]
    return slot("Default_"+role)


def slot(name, color=None, roughness=None, metallic=None, opacity=None, textures=None, emissive=False):
    """保留源槽名与表面常数。UE 槽名另用稳定的 ASCII 编号，规避导入器改名。"""
    name = title(name) or "Default"
    if emissive or re.search(r"light|emiss|lumina|灯|发光", name, re.I):
        role = "light"
    elif re.search(r"glass|glaz|玻璃", name, re.I) or opacity is not None and opacity < .999:
        role = "glass"
    elif re.search(r"trim|饰条|线脚", name, re.I):
        role = "trim"
    elif re.search(r"metal|steel|alum|brass|铜|铝|钢|金属|frame",name,re.I) or metallic and metallic > .45:
        role = "metal"
    else:
        role = "wall"
    defaults = {"glass":("#75A7C4",.12,0,.34),"wall":("#B6AC9D",.61,0,1),"trim":("#AA8662",.31,.72,1),
                "light":("#FFE5B1",.45,0,1),"metal":("#526071",.33,.79,1)}[role]
    parent = BASE+"M_CE_Glass.M_CE_Glass" if role=="glass" else BASE+"M_CE_Light.M_CE_Light" if role=="light" else PARENT
    def scalar(n,key):
        if n is None:
            return defaults[key]
        if not math.isfinite(n) or not 0<=n<=1:
            raise ValueError("材质参数应在 0 到 1 范围内")
        return round(float(n),6)
    return dict(role=role,sourceName=name,color=color or defaults[0],parent=parent,textures=textures or {},
                roughness=scalar(roughness,1), metallic=scalar(metallic,2), opacity=scalar(opacity,3))


def classify(name, layer=""):
    for item in (name,layer):
        for s in reversed(re.split(r"::|/|\|", item.upper())):
            if s.startswith("LL59_"):
                return "ignore"
            if s.startswith(("DOOR_OPEN","PORTAL_")):
                return "portal"
            if s.startswith(("UCX_","COLLISION_")):
                return "collision"
            if s in ("MASS","STRUCTURE") or s.startswith(("MASS_","STRUCTURE_")):
                return "structure"
            if s.startswith("DETAIL_"):
                return "detail"
    return "auto"


def tri_normals(xyz):
    cross = np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0])
    lengths = np.linalg.norm(cross,axis=1)
    return cross/np.maximum(lengths[:,None],1e-12),lengths


def axis(yaw):
    a = math.radians(yaw)
    c,s = math.cos(a), math.sin(a)
    return np.array([[c,-s,0],[s,c,0],[0,0,1.]])


def rounded(v,n=5):
    x = np.round(v,n)
    x[x==0]=0  # -0 与 0 对网格摘要必须相同
    return x.tolist()


def localize(xyz):
    """选择第一条水平边作为局部基准，重复的旋转、平移不进入资产哈希。"""
    edges = (np.roll(xyz,-1,axis=1)-xyz).reshape(-1,3)
    candidates = np.flatnonzero((abs(edges[:,2])<.001)&(np.linalg.norm(edges[:,:2],axis=1)>.01))
    if len(candidates):
        e = edges[candidates[0]]
        yaw = math.degrees(math.atan2(e[1],e[0]))
    else:
        yaw = 0.
    rot = axis(yaw)
    v = xyz @ rot
    lo = v.min(axis=(0,1))
    hi = v.max(axis=(0,1))
    pivot = (lo+hi)*.5
    pivot[2] = lo[2]
    return v-pivot, rot@pivot, yaw, hi-lo


def repair_uv(points,normals,uv,mode):
    """检测三角形 UV 雅可比的主方向伸缩比，不把正常大面积重复平铺误判为拉伸。"""
    bad = ~np.isfinite(uv).all(axis=(1,2))
    uv[bad]=0
    d = points[:,1:] - points[:,:1]
    t = uv[:,1:] - uv[:,:1]
    g = np.linalg.norm(d[:,0],axis=1)
    h = np.einsum("ij,ij->i", d[:,0], d[:,1])/g
    l = np.linalg.norm(np.cross(d[:,0],d[:,1]),axis=1)/g
    a = t[:,0]/g[:,None]
    b = (t[:,1]-a*h[:,None])/l[:,None]
    det = np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])
    norm = (a*a+b*b).sum(axis=1)
    bad |= (det < 1e-14) | (norm>1e9)
    stretched = (~bad) & (norm > (4+1/4)*det)
    selected = np.ones(len(points),dtype=bool) if mode=="retile" else bad.copy()
    if mode=="keep":
        selected[:] = False
    if selected.any():
        n = normals[selected]
        # 沿竖向或最近的世界轴构造正交基。UV 在相邻共面三角形共用同一物理锚点。
        v = np.tile([0.,0.,1.],(len(n),1))
        v[np.abs(n[:,2])>.95] = [0.,1.,0.]
        u = np.cross(v,n)
        u /= np.linalg.norm(u,axis=1)[:,None]
        v = np.cross(n,u)
        uv[selected] = np.stack([(points[selected]*u[:,None,:]).sum(axis=2),
                                -(points[selected]*v[:,None,:]).sum(axis=2)],axis=2)/400.
    return dict(degenerate=int(bad.sum()),stretched=int(stretched.sum()),repaired=int(selected.sum()))


def geometry(xyz, normals, uv, indices, mode):
    facet, area = tri_normals(xyz)
    if np.any(area<1e-8):
        raise ValueError("模型含零面积三角形，请清理后重试")
    uv = np.full((len(xyz),3,2), np.nan) if uv is None else uv.copy()
    if np.isinf(uv).any() or np.any(np.abs(uv)>1e5):
        raise ValueError("UV 坐标超出允许范围")
    audit = repair_uv(xyz,facet,uv,mode)
    if normals is None:
        n = np.repeat(facet[:,None,:],3,axis=1)
    else:
        length = np.linalg.norm(normals,axis=2,keepdims=True)
        n = np.where(length>.01,normals/np.maximum(length,.01),facet[:,None,:])
    packed = np.concatenate([xyz,n,uv],axis=2).reshape(-1,8)
    if not np.isfinite(packed).all():
        raise ValueError("网格法线或 UV 中包含无效数值")
    # 切缝仅拆有差异的法线、UV，同一材质中共享顶点。
    packed[:,:3] = np.round(packed[:,:3],4)
    packed[:,3:] = np.round(packed[:,3:],7)
    unique, ids = np.unique(packed,axis=0,return_inverse=True)
    keys = ids.reshape(-1,3)
    if (tri_normals(unique[keys,:3])[1] < 1e-9).any():
        raise ValueError("模型细节过小，转换厘米后顶点重合")
    return dict(verticesCm=rounded(unique[:,:3],4), normals=rounded(unique[:,3:6],7), uv=rounded(unique[:,6:],7),
                faces=keys.tolist(),materialIndices=indices.tolist()),audit


def _convex(p):
    """仅生成外凸的 UCX。拒绝把整栋含门窗、内庭的楼包成单个碰撞盒。"""
    pts = np.unique(np.round(p.reshape(-1,3),4),axis=0)
    if len(pts)<4 or len(pts)>10000 or np.linalg.matrix_rank(pts-pts[0],tol=.001)<3:
        return None
    ge = rh.Mesh.CreateQuickHull3D([rh.Point3d(*row) for row in pts])
    if ge is None or not ge.IsValid or not ge.IsClosed or len(ge.Vertices)>128:
        return None
    vertices = np.array([[v.X,v.Y,v.Z] for v in ge.Vertices])
    faces = []
    for f in ge.Faces:
        faces.append([f.A,f.B,f.C])
        if f.IsQuad:
            faces.append([f.A,f.C,f.D])
    tri = vertices[np.array(faces)]
    n,areas = tri_normals(tri)
    orient = np.sum(n*(tri[:,0]-vertices.mean(axis=0)),axis=1)
    ff = np.array(faces)
    ff[orient<0] = ff[orient<0,::-1]
    return dict(verticesCm=rounded(vertices,4),faces=ff.tolist()),float((areas*abs(orient)).sum()/6.)


def _volume(xyz):
    return float(abs((np.cross(xyz[:,1], xyz[:,2])*xyz[:,0]).sum()/6.))


def collision(xyz, force=False):
    """首选单体凸包。门廊等凹体采用分层分凸，无法确认的留给显式碰撞。"""
    hull = _convex(xyz)
    if hull and (force or math.isclose(_volume(xyz),hull[1],rel_tol=.0001,abs_tol=.001)):
        return [hull[0]]
    if len(xyz)>24000:
        return []
    try:
        import mass_compile
        bodies = []
        for band in slice_triangles(xyz.reshape(-1,3),np.arange(xyz.size//3).reshape(-1,3)):
            rings=band["ringsCm"]
            for ring in mass_compile.fills(sh.Polygon(rings[0],rings[1:])):
                if len(bodies)>=48:
                    return []
                pts=np.array([[x,y,z] for x,y in ring for z in [band["baseCm"],band["topCm"]]])
                sub=_convex(pts)
                if not sub:
                    return []
                bodies.append(sub[0])
        return bodies
    except ValueError:
        return []
