"""单文件 OBJ / GLB 读入。绝不解析外部路径。"""
import io
import json
import math
import struct

import numpy as np
from detail_model import classify, fallback, slot, title
from mass_mesh import _ears, _text, _matrix, _index, _integer, _reference


def obj(data,out):
    xyz, tex, nor = [], [], []
    points, slots, indices = [], [], []
    name=group=material=""
    def flush():
        if not points:
            return
        f=np.array(points,dtype=int)
        def attrib(values,column,default):
            if not values:
                return None
            ids=f[:,:,column]
            # OBJ 采用文件全局索引。每个构件只取引用区间，避免反复复制数十万历史顶点。
            good=ids>=0
            if not np.any(good):
                return None
            lo,hi=ids[good].min(),ids.max()
            if hi-lo<2*ids.size:
                found=np.asarray(values[lo:hi+1])[np.where(good,ids-lo,0)]
            else:
                keys,rev=np.unique(np.where(good,ids,lo),return_inverse=True)
                found=np.asarray([values[i] for i in keys])[rev.reshape(ids.shape)]
            return np.where(good[:,:,None],found,default)
        out.add(name or group,group,attrib(xyz,0,0),[slot(n) if n else fallback(group or name) for n in slots],indices,
                attrib(nor,2,0),attrib(tex,1,np.nan))
        points.clear()
        slots.clear()
        indices.clear()

    for no,line in enumerate(io.StringIO(_text(data,"OBJ").replace("\\\r\n"," ").replace("\\\n"," ")),1):
        if len(line)>262144:
            raise ValueError(f"OBJ 第 {no} 行过长")
        if line.strip().startswith("# LL59_SITE "):
            out.metadata(json.loads(line.strip()[12:]))
        tokens=line.partition("#")[0].split()
        if not tokens:
            continue
        tag=tokens[0].lower()
        if tag in ("o","g"):
            flush()
            if tag=="o":
                name,group=title(" ".join(tokens[1:])),""
            else:
                group=title(" ".join(tokens[1:]))
        elif tag=="usemtl":
            material=title(" ".join(tokens[1:]))
        elif tag in ("v","vn","vt"):
            arr,k={"v":(xyz,3),"vt":(tex,2),"vn":(nor,3)}[tag]
            if len(tokens)<k+1 or len(arr)>=1000000:
                raise ValueError(f"OBJ 第 {no} 行坐标不全或点数超限")
            values=list(map(float,tokens[1:k+1]))
            if not all(math.isfinite(q) for q in values):
                raise ValueError("OBJ 坐标不是有限数值")
            if tag=="vt":
                values[1]=1-values[1]
            arr.append(values)
        elif tag=="f":
            if _reference(name) or _reference(group):
                continue
            if not 4<=len(tokens)<=4097:
                raise ValueError("OBJ 单面须为 3 至 4096 点")
            line_indices=[]
            for token in tokens[1:]:
                row=token.split("/")
                if not row[0] or len(row)>3:
                    raise ValueError("OBJ 索引格式错误")
                corner=[-1]*3
                for i,value in enumerate(row):
                    if value:
                        v=int(value)
                        count=len((xyz,tex,nor)[i])
                        ix=v-1 if v>0 else count+v
                        if not 0<=ix<count:
                            raise ValueError(f"OBJ 第 {no} 行索引越界")
                        corner[i]=ix
                line_indices.append(corner)
            if len(line_indices)==3:
                tris=[[0,1,2]]
            else:
                p=np.array([xyz[t[0]] for t in line_indices])
                n=np.cross(p-p[0],np.roll(p,-1,axis=0)-p[0]).sum(axis=0)
                tris=_ears(np.delete(p,np.argmax(abs(n)),axis=1))
            if len(points)+len(tris)>300000:
                raise ValueError("OBJ 单对象面数超过 30 万")
            mat=material
            if mat not in slots:
                slots.append(mat)
                if len(slots)>64:
                    raise ValueError("OBJ 单件材质槽超过 64")
            for tri in tris:
                points.append([line_indices[j] for j in tri])
                indices.append(slots.index(mat))
        elif tag in ("mtllib","maplib","call","csh","shadow_obj","trace_obj"):
            out.warn("OBJ 只保留 usemtl 材质名，不读取外部材质库、贴图或脚本。保留 PBR 请使用内嵌 GLB")
    flush()


def glb(data,out):
    """展开 glTF 2.0 静态节点与共享网格。只接受内嵌数据，无文件系统解析器。"""
    import detail_images
    if len(data)<28 or struct.unpack_from("<4sII",data)!=(b"glTF",2,len(data)):
        raise ValueError("需要完整 GLB 2.0")
    pos=12
    chunks={}
    while pos<len(data):
        if pos+8>len(data):
            raise ValueError("GLB 数据不完整")
        length,tag=struct.unpack_from("<I4s",data,pos)
        pos+=8
        if pos+length>len(data) or tag in chunks or len(chunks)>=16 or length%4:
            raise ValueError("GLB 数据块无效")
        chunks[tag]=memoryview(data)[pos:pos+length]
        pos+=length
    raw=chunks.get(b"JSON")
    buf=chunks.get(b"BIN\0")
    if not raw or not buf or len(raw)>4*1024*1024:
        raise ValueError("GLB 缺 JSON 或内嵌 BIN，或说明数据超过 4 MiB")
    doc=json.loads(bytes(raw))
    if not isinstance(doc,dict) or doc.get("asset",{}).get("version")!="2.0":
        raise ValueError("GLB 文件版本错误")
    for key in ("buffers","bufferViews","accessors","materials","meshes","nodes","images","textures","scenes"):
        if not isinstance(doc.get(key,[]),list) or len(doc.get(key,[]))>16384:
            raise ValueError("GLB 表过大或格式异常")
    buffers=doc.get("buffers",[])
    if len(buffers)!=1 or any("uri" in item for item in buffers+doc.get("images",[])):
        raise ValueError("请把贴图和网格全部内嵌到单个 GLB 文件，禁止外部链接")
    nbytes=_integer(buffers[0].get("byteLength"),len(buf),"缓冲区")
    nodes,meshes=doc.get("nodes",[]),doc.get("meshes",[])
    scenes=doc.get("scenes",[])
    scene=_index(scenes,doc.get("scene",0),"场景") if scenes else {}
    for part in (doc,doc["asset"],scene):
        if isinstance(part.get("extras"),dict) and "LL59_SITE" in part["extras"]:
            out.metadata(part["extras"]["LL59_SITE"])

    def view(index):
        v=_index(doc.get("bufferViews",[]),index,"数据视图")
        if v.get("buffer")!=0 or "extensions" in v:
            raise ValueError("请关闭网格压缩")
        start=_integer(v.get("byteOffset",0),nbytes,"缓冲区起点")
        length=_integer(v.get("byteLength"),nbytes-start,"视图长度")
        return buf[start:start+length],v.get("byteStride")

    def accessor(ix,typ):
        a=_index(doc.get("accessors",[]),ix,"访问器")
        block,stride=view(a.get("bufferView"))
        typenum=a.get("componentType")
        formats={"indices":{5121:"u1",5123:"<u2",5125:"<u4"},"position":{5126:"<f4"},
                 "uv":{5121:"u1",5123:"<u2",5126:"<f4"},"normal":{5120:"i1",5122:"<i2",5126:"<f4"}}
        dim={"indices":1,"position":3,"normal":3,"uv":2}[typ]
        if ("sparse" in a or typenum not in formats[typ] or
            a.get("type")!=("SCALAR" if dim==1 else f"VEC{dim}")):
            raise ValueError("GLB 不支持稀疏、压缩或非标准坐标")
        dt=np.dtype(formats[typ][typenum])
        packed=dim*dt.itemsize
        stride=_integer(packed if stride is None else stride,252,"步长")
        start=_integer(a.get("byteOffset",0),len(block),"偏移")
        count=_integer(a.get("count"),900000,"元素数量")
        if not count or stride<packed or start+(count-1)*stride+packed>len(block):
            raise ValueError("GLB 访问器越界")
        arr=np.ndarray((count,dim),dtype=dt,buffer=block,offset=start,strides=(stride,dt.itemsize))
        if typ=="indices":
            return arr.ravel()
        if not np.isfinite(arr).all():
            raise ValueError("GLB 几何存在非有限数值")
        if typenum!=5126:
            if not a.get("normalized"):
                raise ValueError("GLB 整数 UV、法线必须归一化")
            return np.maximum(-1,arr.astype(float)/np.iinfo(dt).max)
        return arr.astype(float)

    def image(ref,channel,metallic=1.,ao=1.):
        texture=_index(doc.get("textures",[]),ref.get("index"),"纹理")
        picture=_index(doc.get("images",[]),texture.get("source"),"图片")
        source,_=view(picture.get("bufferView"))
        return detail_images.add(out,source,channel,metallic,ao)

    def material(key):
        if key is None:
            return slot("Default")
        mat=_index(doc.get("materials",[]),key,"材质")
        p=mat.get("pbrMetallicRoughness",{})
        rgba=p.get("baseColorFactor",[1.,1.,1.,1.])
        if len(rgba)!=4 or not all(0<=v<=1 for v in rgba):
            raise ValueError("GLB 基色不在 [0,1]")
        def srgb(t):
            return round(255*(12.92*t if t<=.0031308 else 1.055*t**(1/2.4)-.055))
        color="#"+"".join(f"{srgb(v):02X}" for v in rgba[:3])
        pics={}
        base=p.get("baseColorTexture")
        norm=mat.get("normalTexture")
        mr=p.get("metallicRoughnessTexture")
        ao=mat.get("occlusionTexture")
        if base:
            pics["baseColor"]=image(base,"baseColor")
        if norm:
            pics["normal"]=image(norm,"normal")
        if mr:
            shared=ao and ao["index"]==mr["index"] and ao.get("texCoord",0)==mr.get("texCoord",0) and (
                ao.get("extensions",{})==mr.get("extensions",{}))
            pics["orm"]=image(mr,"orm" if shared else "mr",p.get("metallicFactor",1.),
                              ao.get("strength",1.) if shared else 1.)
        if ao and (not mr or not shared):
            out.warn("AO 与粗糙/金属贴图分离，建议将 AO 打包到 ORM 红通道后重新导出")
        if mat.get("alphaMode")=="MASK":
            out.warn("裁剪材质已保留基色 Alpha，请在 UE 复核遮罩")
        if mat.get("emissiveTexture"):
            out.warn("灯片使用既有灯光材质，独立发光贴图需在 UE 复核")
        transforms=[]
        for info in (base,norm,mr):
            if info:
                tr=info.get("extensions",{}).get("KHR_texture_transform",{})
                transforms.append((tr.get("texCoord",info.get("texCoord",0)),tr))
        if any(t!=transforms[0] for t in transforms):
            raise ValueError("同一槽使用多套贴图 UV 变换，请先烘焙为统一 UV0")
        transform=transforms[0] if transforms else (0,{})
        value=slot(mat.get("name") or f"Material_{key}",color,p.get("roughnessFactor",1),
                   p.get("metallicFactor",1),rgba[3] if mat.get("alphaMode")=="BLEND" else 1,pics,
                   any(mat.get("emissiveFactor",[])))
        if norm and norm.get("scale",1)!=1:
            strength=norm["scale"]
            if type(strength) not in (float,int) or not 0<=strength<=100:
                raise ValueError("GLB 法线强度超出范围")
            value["normalStrength"]=strength
        return value,transform

    materials={None:(slot("Default"),(0,{}))}
    def emit(mesh,name,layer,m):
        rows=[]
        slots={}
        total=0
        prims=mesh.get("primitives",[])
        if not 1<=len(prims)<=4096:
            raise ValueError("GLB 图元数量异常")
        rot=m[:3,:3]
        if abs(np.linalg.det(rot))<1e-12:
            raise ValueError("GLB 节点退化，请检查零缩放")
        for p in prims:
            mode=p.get("mode",4)
            if mode in (0,1,2,3):
                out.warn("未导入点和线图元")
                continue
            if mode not in (4,5,6) or "targets" in p or "KHR_draco_mesh_compression" in p.get("extensions",{}):
                raise ValueError("请先烘焙形态键或压缩网格")
            attrib=p.get("attributes",{})
            pts=accessor(attrib.get("POSITION"),"position")
            ix=accessor(p["indices"],"indices") if "indices" in p else np.arange(len(pts))
            if len(ix)<3 or ix.max()>=len(pts) or mode==4 and len(ix)%3:
                raise ValueError("GLB 顶点索引错误")
            if mode==4:
                f=ix.reshape(-1,3)
            elif mode==5:
                f=np.column_stack([ix[:-2],ix[1:-1],ix[2:]])
                f[1::2]=f[1::2,::-1]
            else:
                f=np.column_stack([np.full(len(ix)-2,ix[0]),ix[1:-1],ix[2:]])
            total+=len(f)
            if total>300000 or out.count+total>1200000:
                raise ValueError("GLB 实例展开后面数超限")
            if np.linalg.det(rot)<0:
                f=f[:,::-1]
            key=p.get("material")
            if key not in materials:
                materials[key]=material(key)
            s,(channel,tr)=materials[key]
            slotid=slots.setdefault(key,len(slots))
            normals=np.zeros((len(f),3,3))
            uv=np.full((len(f),3,2),np.nan)
            if "NORMAL" in attrib:
                n=accessor(attrib["NORMAL"],"normal")
                if len(n)!=len(pts):
                    raise ValueError("GLB 法线数与顶点数不匹配")
                normals=(n@np.linalg.inv(rot))[f]
            if f"TEXCOORD_{channel}" in attrib:
                tex=accessor(attrib[f"TEXCOORD_{channel}"],"uv")
                if len(tex)!=len(pts):
                    raise ValueError("GLB 纹理坐标数与顶点数不匹配")
                a=tr.get("rotation",0)
                c,h=math.cos(a),math.sin(a)
                tex=(tex*tr.get("scale",[1,1]))@np.array([[c,h],[-h,c]])+tr.get("offset",[0,0])
                uv=tex[f]
            elif s["textures"]:
                out.warn("已绑定贴图但原 UV 缺失，请检查平铺效果")
            if "COLOR_0" in attrib:
                out.warn("顶点色未映射至母材质，请将颜色烘焙为基色贴图")
            rows.append(((pts@rot.T+m[:3,3])[f],np.full(len(f),slotid),normals,uv))
        if rows:
            v,idx,n,t=[np.concatenate(group) for group in zip(*rows)]
            out.add(name,layer,v,[materials[k][0] for k in slots],idx,n,t)

    seen=set()
    def walk(key,m,parent,depth):
        node=_index(nodes,key,"节点")
        if key in seen or depth>64 or len(seen)>=8192:
            raise ValueError("GLB 节点循环或过深")
        seen.add(key)
        name=title(node.get("name"))
        if _reference(name):
            return
        if "skin" in node or "EXT_mesh_gpu_instancing" in node.get("extensions",{}):
            raise ValueError("请导出静态节点并保留普通节点实例")
        matrix=m@_matrix(node)
        if not np.isfinite(matrix).all() or abs(matrix).max()>1.e12:
            raise ValueError("节点变换超出范围")
        layer=title((parent+"/" if parent else "")+name)
        if "mesh" in node:
            mesh=_index(meshes,node["mesh"],"网格")
            label=title(mesh.get("name"))
            if not _reference(label):
                emit(mesh,name or label,layer,matrix)
        for child in node.get("children",[]):
            walk(child,matrix,layer,depth+1)
    children={child for node in nodes for child in node.get("children",[])}
    roots=scene.get("nodes",[]) if scenes else [k for k in range(len(nodes)) if k not in children]
    for key in roots:
        walk(key,np.eye(4),"",0)

