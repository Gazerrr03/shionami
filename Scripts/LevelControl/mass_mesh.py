"""只在隔离模型进程读取内存中的几何。忽略材质、贴图和外部资源，输出地块局部厘米截面。"""
from __future__ import annotations

from collections import defaultdict
import io
import json
import math
import re
import struct

import mapbox_earcut
import numpy as np
from shapely import Polygon

from mass_sections import MAX_TRIANGLES, slice_triangles


MAX_BYTES=32*1024*1024
MAX_VERTICES=500_000
MAX_TOTAL_TRIANGLES=300_000
MAX_TOTAL_VERTICES=1_000_000
MAX_OBJECTS=256
MAX_NGON=4096
_UNIT={"m":100.,"cm":1.,"mm":.1}


def _name(s):
    if not isinstance(s,str):
        raise ValueError("模型对象名必须为字符串")
    return " ".join(s.split())[:160]


def _reference(s):
    return any(part.upper().startswith("LL59_") for part in re.split(r"[|:/\\\s]",s))


def _points(raw,closed):
    if not isinstance(raw,(tuple,list)) or not 2<=len(raw)<=MAX_NGON:
        raise ValueError("参考轮廓需提供 2 至 4096 个点")
    a=np.asarray(raw,dtype=np.float64)
    if a.shape!=(len(raw),2) or not np.isfinite(a).all() or np.max(np.abs(a))>1.e7:
        raise ValueError("参考轮廓坐标无效")
    if closed:
        if np.array_equal(a[0],a[-1]):
            a=a[:-1]
        if len(a)<3 or not Polygon(a).is_valid or Polygon(a).area<.01:
            raise ValueError("地块参考线需闭合且不能自交")
    return a


def _ears(xy):
    """对平面多边形真实三角化，保留凹角，沿用原绕序。"""
    xy=np.ascontiguousarray(xy,dtype=np.float64)
    count=len(xy)
    poly=Polygon(xy)
    if not poly.is_valid or poly.area<=1.e-15:
        raise ValueError("多边面自交或面积为零，请先清理模型")
    triangles=mapbox_earcut.triangulate_float64(xy,np.array([count],dtype=np.uint32)).reshape(-1,3)
    if not len(triangles):
        raise ValueError("多边面无法三角化，请先在建模工具中三角化")
    return triangles if poly.exterior.is_ccw else triangles[:,::-1]


def export_site(site:dict)->bytes:
    """OBJ 采用米制、Z 向上，世界原点及旋转仅作记录。所有参考件均使用 LL59_ 前缀。"""
    meta={k:site[k] for k in ("id","stamp","label","originCm","yawDegrees","setbackCm")}
    lines=["# LL59_SITE "+json.dumps(meta,ensure_ascii=True,allow_nan=False,separators=(",",":")),
           "# LiveLayout59 | meters | Z up | Z=0 platform | reserved reference names: LL59_*"]
    n=0

    def group(name):
        lines.extend(("o "+name,"g "+name))

    def verts(points,z=0.):
        nonlocal n
        if not math.isfinite(z) or abs(z)>1.e7:
            raise ValueError("参考标高无效")
        first=n+1
        n+=len(points)
        if n>MAX_VERTICES:
            raise ValueError("场地参考顶点过多，请简化参考建筑")
        lines.extend(f"v {x/100:.8f} {y/100:.8f} {z/100:.8f}" for x,y in points)
        return first

    def line(name,points,closed):
        group(name)
        start=verts(points)
        ids=list(range(start,start+len(points)))
        if closed:
            ids.append(start)
        lines.append("l "+" ".join(map(str,ids)))

    def cap(points,start,reverse=False):
        for tri in _ears(points):
            indices=[start+int(index) for index in tri]
            if reverse:
                indices.reverse()
            lines.append("f "+" ".join(map(str,indices)))

    p=_points(site["boundaryCm"],True)
    if not Polygon(p).exterior.is_ccw:
        p=p[::-1]
    group("LL59_PLATFORM")
    cap(p,verts(p))
    line("LL59_BOUNDARY",p,True)
    if site.get("frontageCm"):
        line("LL59_FRONTAGE",_points(site["frontageCm"],False),False)
    for i,ring in enumerate(site.get("setbacksCm") or [],1):
        line(f"LL59_SETBACK_{i:03}",_points(ring,True),True)
    references=site.get("reference") or []
    if len(references)>MAX_OBJECTS:
        raise ValueError("参考体块超过 256 个")
    for i,ref in enumerate(references,1):
        ring=_points(ref["ringCm"],True)
        if not Polygon(ring).exterior.is_ccw:
            ring=ring[::-1]
        base=float(ref["baseCm"])
        top=float(ref["topCm"])
        if top<=base:
            raise ValueError("参考建筑顶部必须高于底面")
        lines.append("# reference "+json.dumps(_name(ref.get("name") or str(i)),ensure_ascii=True))
        group(f"LL59_BUILDING_{i:03}")
        a,b=verts(ring,base),verts(ring,top)
        cap(ring,a,True)
        cap(ring,b)
        for j in range(len(ring)):
            k=(j+1)%len(ring)
            lines.append(f"f {a+j} {a+k} {b+k} {b+j}")
    lines.extend(("o MASS","g MASS",""))
    data="\n".join(lines).encode("ascii")
    if len(data)>MAX_BYTES:
        raise ValueError("场地参考文件过大，请减少参考建筑")
    return data


class _Result:
    def __init__(self,unit,axis):
        self.unit=unit
        self.axis=axis
        self.site_id=None
        self.stamp=None
        self.objects=[]
        self.warnings=[]
        self.vertices=0
        self.triangles=0

    def metadata(self,value):
        if not isinstance(value,dict):
            raise ValueError("地块标识格式错误")
        key=value.get("id") or value.get("siteId")
        stamp=value.get("stamp")
        if not all(isinstance(v,str) and 0<len(v)<=256 and v.isprintable() for v in (key,stamp)):
            raise ValueError("地块编号或校验摘要无效")
        if self.site_id and (key,stamp)!=(self.site_id,self.stamp):
            raise ValueError("文件中含有多个不同的地块标识")
        self.site_id,self.stamp=key,stamp

    def warn(self,text):
        if text not in self.warnings:
            self.warnings.append(text)

    def add(self,name,vertices,faces):
        if _reference(name):
            return
        self.vertices+=len(vertices)
        self.triangles+=len(faces)
        if self.vertices>MAX_TOTAL_VERTICES or self.triangles>MAX_TOTAL_TRIANGLES:
            raise ValueError("模型总量超过 100 万个顶点或 30 万个三角面，请先简化")
        if len(self.objects)>=MAX_OBJECTS:
            raise ValueError("独立体块超过 256 个，请分批导入")
        v=np.asarray(vertices,dtype=np.float64)*_UNIT[self.unit]
        if self.axis=="y":
            v=v[:,[0,2,1]]
            v[:,1]*=-1.
        title=name or f"Mass_{len(self.objects)+1:03}"
        try:
            bands=slice_triangles(v,faces)
        except ValueError as exc:
            raise ValueError(f"体块 {title} 无法解析，{exc}") from exc
        self.objects.append(dict(name=title,bands=bands))

    def finish(self):
        if not self.objects:
            raise ValueError("未找到可用的封闭体块。LL59_ 开头的地界和参考建筑会被忽略")
        return dict(siteId=self.site_id,stamp=self.stamp,unit=self.unit,objects=self.objects,warnings=self.warnings)


def _text(data,kind):
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return data.decode("gb18030")
        except UnicodeDecodeError as exc:
            raise ValueError(kind+" 请使用 UTF-8 或中文文本编码") from exc


def _obj(data,result):
    vertices=[]
    batches=defaultdict(list)
    obj=group=""
    version=0
    count=0
    source=_text(data,"OBJ").replace("\\\r\n"," ").replace("\\\n"," ")
    for line_no,line in enumerate(io.StringIO(source),1):
        if len(line)>262144:
            raise ValueError(f"OBJ 第 {line_no} 行过长")
        text=line.strip()
        if text.startswith("# LL59_SITE "):
            try:
                result.metadata(json.loads(text[12:]))
            except json.JSONDecodeError as exc:
                raise ValueError("OBJ 中的地块标识不是有效 JSON") from exc
        tokens=text.partition("#")[0].split()
        if not tokens:
            continue
        tag=tokens[0].lower()
        if tag=="v":
            if len(vertices)>=MAX_TOTAL_VERTICES or len(tokens)<4:
                raise ValueError(f"OBJ 第 {line_no} 行顶点格式不符或超过 100 万个顶点")
            try:
                point=tuple(float(x) for x in tokens[1:4])
            except ValueError as exc:
                raise ValueError(f"OBJ 第 {line_no} 行顶点不是有效数字") from exc
            if not all(math.isfinite(x) and abs(x)<=1.e9 for x in point):
                raise ValueError(f"OBJ 第 {line_no} 行含非有限或越界坐标")
            vertices.append(point)
        elif tag=="o":
            obj=_name(" ".join(tokens[1:]))
            group=""
            version+=1
        elif tag=="g":
            group=_name(" ".join(tokens[1:]))
            if not obj:
                version+=1
        elif tag=="f":
            if _reference(obj) or _reference(group):
                continue
            if not 4<=len(tokens)<=MAX_NGON+1:
                raise ValueError(f"OBJ 第 {line_no} 行面需有 3 至 4096 个顶点")
            indices=[]
            for token in tokens[1:]:
                try:
                    index=int(token.split("/",1)[0])
                except ValueError as exc:
                    raise ValueError(f"OBJ 第 {line_no} 行顶点索引无效") from exc
                index=index-1 if index>0 else len(vertices)+index
                if not 0<=index<len(vertices):
                    raise ValueError(f"OBJ 第 {line_no} 行的索引指向不存在的顶点")
                if not indices or indices[-1]!=index:
                    indices.append(index)
            if len(indices)>1 and indices[0]==indices[-1]:
                indices.pop()
            if len(indices)<3:
                raise ValueError(f"OBJ 第 {line_no} 行面退化")
            count+=len(indices)-2
            if count>MAX_TOTAL_TRIANGLES or len(batches)>MAX_OBJECTS:
                raise ValueError("OBJ 超过 30 万个三角面或 256 个体块")
            faces=batches[version,obj or group]
            if len(indices)==3:
                faces.append(indices)
            else:
                xyz=np.array([vertices[j] for j in indices])
                normal=np.cross(xyz-xyz[0],np.roll(xyz,-1,axis=0)-xyz[0]).sum(axis=0)
                if np.linalg.norm(normal)<=1.e-16:
                    raise ValueError(f"OBJ 第 {line_no} 行多边面退化或自交")
                uv=np.delete(xyz,np.argmax(np.abs(normal)),axis=1)
                faces.extend(np.asarray(indices)[_ears(uv)].tolist())
        elif tag in ("mtllib","maplib","call","csh","shadow_obj","trace_obj"):
            result.warn("已忽略 OBJ 材质库、外链或脚本指令，仅使用文件内的几何")
    xyz=np.asarray(vertices,dtype=np.float64)
    for (_,name),faces in batches.items():
        # 只传本对象引用的顶点，不复制全场顶点，保留独立对象与材料分组内的闭合关系。
        used,remap=np.unique(np.asarray(faces,dtype=np.int32),return_inverse=True)
        result.add(name,xyz[used],remap.reshape(-1,3))


def _index(values,index,label):
    if type(index) is not int or not 0<=index<len(values) or not isinstance(values[index],dict):
        raise ValueError("GLB "+label+"索引越界")
    return values[index]


def _integer(value,limit,label):
    if type(value) is not int or not 0<=value<=limit:
        raise ValueError("GLB "+label+"无效或超过模型预算")
    return value


def _matrix(node):
    def array(key,default):
        value=node.get(key,default)
        if not isinstance(value,list) or len(value)!=len(default) or not all(type(x) in (int,float) for x in value):
            raise ValueError("GLB 节点矩阵或坐标格式错误")
        v=np.asarray(value,dtype=np.float64)
        if not np.isfinite(v).all():
            raise ValueError("GLB 节点变换包含非有限值")
        return v
    if "matrix" in node:
        m=array("matrix",[0.]*16).reshape(4,4).T
        if not np.allclose(m[3],[0.,0.,0.,1.]):
            raise ValueError("GLB 节点不是仿射变换")
        return m
    m=np.eye(4)
    m[:3,3]=array("translation",[0.,0.,0.])
    q=array("rotation",[0.,0.,0.,1.])
    length=np.linalg.norm(q)
    if abs(length-1.)>.005:
        raise ValueError("GLB 四元数旋转无效")
    x,y,z,w=q/length
    m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)],
                       [2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x)],
                       [2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]])*array("scale",[1.,1.,1.])
    return m


def _glb(data,result):
    """只读取 GLB 2.0 内嵌顶点/索引流。忽略图片与材质，绝不委托资源解析器。"""
    if len(data)<28 or struct.unpack_from("<4sII",data)!=(b"glTF",2,len(data)):
        raise ValueError("GLB 头无效，请导出完整的二进制 glTF 2.0")
    chunks={}
    pos=12
    while pos<len(data):
        if pos+8>len(data):
            raise ValueError("GLB 数据块不完整")
        size,tag=struct.unpack_from("<I4s",data,pos)
        pos+=8
        if size%4 or pos+size>len(data) or tag in chunks or len(chunks)>=16:
            raise ValueError("GLB 数据块长度或数量错误")
        chunks[tag]=memoryview(data)[pos:pos+size]
        pos+=size
    raw=chunks.get(b"JSON")
    buf=chunks.get(b"BIN\0")
    if raw is None or buf is None or len(raw)>4*1024*1024:
        raise ValueError("GLB 必须含有内嵌 BIN 和不超过 4 MB 的 JSON")
    try:
        doc=json.loads(bytes(raw))
    except (UnicodeError,json.JSONDecodeError,RecursionError) as exc:
        raise ValueError("GLB 说明数据损坏") from exc
    if not isinstance(doc,dict) or not isinstance(doc.get("asset"),dict) or doc["asset"].get("version")!="2.0":
        raise ValueError("GLB 文件版本无效")
    for key in ("buffers","bufferViews","accessors","meshes","nodes","scenes"):
        if not isinstance(doc.get(key,[]),list) or len(doc.get(key,[]))>16384:
            raise ValueError("GLB 场景或索引表过大")
    buffers=doc.get("buffers",[])
    if len(buffers)!=1 or not isinstance(buffers[0],dict) or "uri" in buffers[0]:
        raise ValueError("GLB 只支持单一内嵌缓冲区，请移除所有外部链接")
    nbytes=_integer(buffers[0].get("byteLength"),len(buf),"缓冲区长度")
    if doc.get("images") or doc.get("materials"):
        result.warn("GLB 只读取体块几何，图片、材质和外部纹理未加载")
    views=doc.get("bufferViews",[])
    accessors=doc.get("accessors",[])
    nodes=doc.get("nodes",[])
    meshes=doc.get("meshes",[])
    scenes=doc.get("scenes",[])
    if len(nodes)>4096 or len(meshes)>4096:
        raise ValueError("GLB 节点或网格数量过多")
    scene=_index(scenes,doc.get("scene",0),"场景") if scenes else {}
    if len(scenes)>1:
        result.warn("GLB 包含多个场景，只读取当前默认场景")
    for item in (doc,doc["asset"],scene):
        extras=item.get("extras",{})
        if isinstance(extras,dict) and "LL59_SITE" in extras:
            result.metadata(extras["LL59_SITE"])

    def accessor(index,position):
        a=_index(accessors,index,"访问器")
        view=_index(views,a.get("bufferView"),"缓冲视图")
        if "sparse" in a or "extensions" in view or view.get("buffer")!=0:
            raise ValueError("GLB 不支持压缩或稀疏网格，请使用标准三角网格")
        formats={5126:"<f4"} if position else {5121:"u1",5123:"<u2",5125:"<u4"}
        if a.get("type")!=("VEC3" if position else "SCALAR") or a.get("componentType") not in formats:
            raise ValueError("GLB 需要浮点 XYZ 顶点与无符号整数索引")
        dtype=np.dtype(formats[a["componentType"]])
        dim=3 if position else 1
        packed=dim*dtype.itemsize
        count=_integer(a.get("count"),MAX_VERTICES,"访问器数量")
        stride=_integer(view.get("byteStride",packed),252,"顶点步长")
        start=_integer(view.get("byteOffset",0),nbytes,"缓冲区起点")
        length=_integer(view.get("byteLength"),nbytes-start,"缓冲视图长度")
        offset=_integer(a.get("byteOffset",0),length,"访问器偏移")
        if not count or stride<packed or (count-1)*stride+offset+packed>length:
            raise ValueError("GLB 访问器超出内嵌数据范围")
        return np.ndarray((count,dim),dtype=dtype,buffer=buf,offset=start+offset,
                          strides=(stride,dtype.itemsize))

    def model(mesh,name,m):
        arrays=[]
        faces=[]
        nv=nf=0
        prims=mesh.get("primitives")
        if not isinstance(prims,list) or not 1<=len(prims)<=4096:
            raise ValueError("GLB 网格图元数量无效")
        for primitive in prims:
            mode=primitive.get("mode",4)
            if mode in (0,1,2,3):
                continue
            if mode not in (4,5,6) or "targets" in primitive or "KHR_draco_mesh_compression" in primitive.get("extensions",{}):
                raise ValueError("GLB 请应用变形并导出未压缩三角网格")
            pts=accessor(primitive["attributes"]["POSITION"],True)
            if nv+len(pts)>MAX_VERTICES or nv+len(pts)+result.vertices>MAX_TOTAL_VERTICES:
                raise ValueError("GLB 每个对象最多 50 万顶点，实例展开后最多 100 万顶点")
            ix=accessor(primitive["indices"],False).ravel() if "indices" in primitive else np.arange(len(pts))
            if len(ix)<3 or int(ix.max())>=len(pts) or mode==4 and len(ix)%3:
                raise ValueError("GLB 顶点索引无效或缺少三角面")
            if mode==4:
                triangles=ix.reshape(-1,3)
            elif mode==5:
                triangles=np.column_stack([ix[:-2],ix[1:-1],ix[2:]])
                triangles[1::2]=triangles[1::2,::-1]
            else:
                triangles=np.column_stack([np.full(len(ix)-2,ix[0]),ix[1:-1],ix[2:]])
            nf+=len(triangles)
            if nf>MAX_TRIANGLES or nf+result.triangles>MAX_TOTAL_TRIANGLES:
                raise ValueError("GLB 每个对象最多 15 万三角面，实例展开后最多 30 万三角面")
            faces.append(triangles.astype(np.int64)+nv)
            arrays.append(pts@m[:3,:3].T+m[:3,3])
            nv+=len(pts)
        if arrays:
            result.add(name,np.concatenate(arrays),np.concatenate(faces))

    seen=set()
    def walk(index,parent,depth):
        node=_index(nodes,index,"节点")
        if depth>64 or index in seen:
            raise ValueError("GLB 含循环引用、重复父节点或层级过深")
        seen.add(index)
        name=_name(node.get("name",""))
        if _reference(name):
            return
        if "skin" in node or "EXT_mesh_gpu_instancing" in node.get("extensions",{}):
            raise ValueError("GLB 请将骨骼和 GPU 实例转为独立静态网格")
        m=parent@_matrix(node)
        if not np.isfinite(m).all() or np.max(np.abs(m))>1.e12:
            raise ValueError("GLB 节点变换超出范围")
        if "mesh" in node:
            mesh=_index(meshes,node["mesh"],"网格")
            label=_name(mesh.get("name",""))
            if not _reference(label):
                model(mesh,name or label,m)
        for child in node.get("children",[]):
            walk(child,m,depth+1)

    if scenes:
        roots=scene.get("nodes",[])
    else:
        children={k for node in nodes for k in node.get("children",[])}
        roots=[i for i in range(len(nodes)) if i not in children]
    for root in roots:
        walk(root,np.eye(4),0)


def _stl(data,result):
    def add(name,values):
        if not len(values) or _reference(name):
            return
        v=np.ascontiguousarray(values,dtype=float).reshape(-1,3)
        result.add(name,v,np.arange(len(v)).reshape(-1,3))

    if len(data)>=84:
        count=struct.unpack_from("<I",data,80)[0]
        # 二进制 STL 的 80 字节标题也可能以 solid 开头，先用总长度核验。
        if 84+50*count==len(data):
            if count>MAX_TRIANGLES:
                raise ValueError("STL 超过 15 万三角面，请先简化模型")
            header=data[:80].split(b"\x00",1)[0].decode("ascii","ignore").strip()
            name=_name(header[6:] if header.lower().startswith("solid ") else header)
            add(name if name.isprintable() else "",np.ndarray((count,3,3),dtype="<f4",buffer=data,
                                                             offset=96,strides=(50,12,4)) if count else [])
            return
    if b"\0" in data:
        raise ValueError("二进制 STL 文件已损坏或面数与文件长度不符")
    name=None
    coords=[]
    state="solid"
    for i,line in enumerate(io.StringIO(_text(data,"STL")),1):
        if len(line)>16384:
            raise ValueError(f"STL 第 {i} 行过长")
        t=line.strip().split()
        if not t:
            continue
        key=t[0].lower()
        if key=="solid" and state=="solid":
            name=_name(" ".join(t[1:]))
            state="facet"
        elif key=="facet" and state=="facet":
            state="outer"
        elif key=="outer" and state=="outer":
            state="vertex"
        elif key=="vertex" and len(t)==4 and state=="vertex":
            if len(coords)>=MAX_TRIANGLES*3:
                raise ValueError("STL 超过 15 万三角面")
            try:
                coords.append(tuple(float(n) for n in t[1:]))
            except ValueError as exc:
                raise ValueError(f"STL 第 {i} 行顶点不是数字") from exc
            if len(coords)%3==0:
                state="endloop"
        elif key=="endloop" and state=="endloop":
            state="endfacet"
        elif key=="endfacet" and state=="endfacet":
            state="facet"
        elif key=="endsolid" and state=="facet":
            add(name,coords)
            name=None
            coords=[]
            state="solid"
        else:
            raise ValueError(f"STL 第 {i} 行格式错误，请导出 ASCII 或标准二进制 STL")
    if state!="solid":
        raise ValueError("STL 缺少完整的结束标记")


def read_masses(data:bytes,kind:str,unit="auto",axis="auto")->dict:
    """单位和朝上轴只转换一次，返回真实厘米截面，不推测原点或缩放。"""
    if not isinstance(data,(bytes,bytearray)) or not 0<len(data)<=MAX_BYTES:
        raise ValueError("模型文件为空或超过 32 MB")
    fmt=str(kind).lower().lstrip(".")
    parsers={"obj":_obj,"glb":_glb,"stl":_stl}
    if fmt not in parsers:
        raise ValueError("请选择 OBJ、GLB 或 STL 文件")
    if unit=="auto":
        unit="mm" if fmt=="stl" else "m"
    if axis=="auto":
        axis="y" if fmt=="glb" else "z"
    if unit not in ("m","cm","mm") or axis not in ("y","z"):
        raise ValueError("模型单位需为 auto、m、cm 或 mm，朝上轴需为 auto、y 或 z")
    result=_Result(unit,axis)
    try:
        with np.errstate(over="raise",invalid="raise",divide="raise"):
            parsers[fmt](data,result)
        return result.finish()
    except ValueError as error:
        if any("\u4e00"<=c<="\u9fff" for c in str(error)):
            raise
        raise ValueError(fmt.upper()+" 数值或网格格式错误，请先清理模型") from error
    except (TypeError,KeyError,IndexError,AttributeError,ArithmeticError,RecursionError,struct.error) as error:
        raise ValueError(fmt.upper()+" 文件结构或坐标有误，请导出简化后的封闭体块") from error
