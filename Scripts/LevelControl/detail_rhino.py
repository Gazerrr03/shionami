"""Rhino 3DM 精细读取。首选作者网格，缺显示网格时精确处理平面裁剪环和竖向弧柱。"""
import base64
import numpy as np
import mapbox_earcut
import rhino3dm as rh

from detail_model import classify,fallback,slot,title
import detail_images
import mass_rhino as mr


def _mesh(m):
    if len(m.Faces)>300000 or not 3<=len(m.Vertices)<=650000:
        raise ValueError("Rhino 部件网格顶点数量异常")
    pos=m.Vertices
    v=np.array([[p.X,p.Y,p.Z] for p in (pos.Point3dAt(i) for i in range(len(pos)))])
    faces=[]
    for f in m.Faces:
        faces.append((f.A,f.B,f.C))
        if f.IsQuad:
            faces.append((f.A,f.C,f.D))
    f=np.asarray(faces,dtype=np.int32)
    if not len(f) or f.min()<0 or f.max()>=len(v):
        raise ValueError("网格缺少有效的三角面")
    n=np.array([[q.X,q.Y,q.Z] for q in m.Normals])[f] if len(m.Normals)==len(v) else None
    uv=np.array([[q.X,1-q.Y] for q in m.TextureCoordinates])[f] if len(m.TextureCoordinates)==len(v) else None
    return v[f],n,uv


def _tri(rings,normal):
    points=np.concatenate(rings)
    plane=np.ascontiguousarray(np.delete(points,np.argmax(abs(normal)),axis=1),dtype=np.float64)
    ends=np.cumsum([len(r) for r in rings],dtype=np.uint32)
    f=mapbox_earcut.triangulate_float64(plane,ends).reshape(-1,3)
    if not len(f):
        raise ValueError("Rhino 裁剪面三角化失败")
    tri=points[f]
    flip=(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])@normal)<0
    tri[flip]=tri[flip,::-1]
    return tri


def _plane(face, scale, warnings):
    outer=None
    holes=[]
    for loop in face.Loops:
        if loop.LoopType==rh.BrepLoopType.Outer:
            target=True
        elif loop.LoopType==rh.BrepLoopType.Inner:
            target=False
        else:
            continue
        pts=np.array(mr._curve_points(loop.To3dCurve(),scale,warnings))
        if len(pts)<4 or np.linalg.norm(pts[0]-pts[-1])>.01:
            raise ValueError("Rhino 平面裁剪环未闭合")
        if target:
            outer=pts[:-1]
        else:
            holes.append(pts[:-1])
    if outer is None:
        raise ValueError("裁剪面没有外环")
    u,v=face.Domain(0),face.Domain(1)
    n=face.NormalAt((u.T0+u.T1)/2,(v.T0+v.T1)/2)
    normal=np.array([n.X,n.Y,n.Z])*(-1 if face.OrientationIsReversed else 1)
    return _tri([outer,*holes],normal)/scale


def _bands(bands,scale):
    tri=[]
    for band in bands:
        def rings(z):
            return [np.array([[x,y,z] for x,y in r]) for r in band["ringsCm"]]
        lo,hi=rings(band["baseCm"]),rings(band["topCm"])
        tri.extend([_tri(lo,np.array([0,0,-1.])),_tri(hi,np.array([0,0,1.]))])
        for low,high in zip(lo,hi):
            quads=[]
            for i in range(len(low)):
                quads.extend([[low[i-1],low[i],high[i]],[high[i],high[i-1],low[i-1]]])
            tri.append(np.array(quads))
    return np.concatenate(tri)/scale


def _geometry(g,scale,warnings):
    if isinstance(g,rh.Mesh):
        return _mesh(g)
    if isinstance(g,rh.Extrusion):
        source=g.GetMesh(rh.MeshType.Render)
        if source and len(source.Faces):
            return _mesh(source)
        g=g.ToBrep(True)
    if not isinstance(g,rh.Brep) or len(g.Faces)>4096 or len(g.Trims)>32000:
        raise ValueError("请在 Rhino 内生成渲染网格后以较少裁剪面保存 3DM")
    meshes=[f.GetMesh(rh.MeshType.Render) for f in g.Faces]
    if all(m and len(m.Faces) for m in meshes):
        parts=[_mesh(m) for m in meshes]
        return tuple(np.concatenate(v) if all(t is not None for t in v) else None for v in zip(*parts))
    if all(f.IsPlanar() for f in g.Faces):
        return np.concatenate([_plane(f,scale,warnings) for f in g.Faces]),None,None
    try:
        bands=mr._native(g,None,scale,warnings)
    except ValueError as exc:
        raise ValueError("此自由曲面没有可用渲染网格。请在 Rhino 显示为着色模式并保存渲染网格，或转为 Mesh") from exc
    if len(bands)!=1:
        raise ValueError("复杂曲面退台请在 Rhino 保存渲染网格后再导出，避免层间重叠")
    return _bands(bands,scale),None,None


def _material(doc,m,ctx):
    color="#%02X%02X%02X"%tuple(m.DiffuseColor[:3])
    roughness=metallic=None
    opacity=1-m.Transparency
    if m.IsPhysicallyBased:
        p=m.PhysicallyBased
        c=p.BaseColor
        color="#"+"".join(f"{round(max(0,min(1,v))*255):02X}" for v in [c.R,c.G,c.B])
        roughness,metallic,opacity=p.Roughness,p.Metallic,p.Opacity
    textures={}
    tex=m.GetBitmapTexture()
    if tex and tex.Enabled and tex.FileName:
        data=doc.GetEmbeddedFileAsBase64(tex.FileName,True)
        if data and len(data)<=23000000:
            textures["baseColor"]=detail_images.add(ctx,base64.b64decode(data,validate=True),"baseColor")
        else:
            ctx.warn("Rhino 未包含底色贴图，保留材质常数。不会访问外部路径")
    if m.GetBumpTexture():
        ctx.warn("Rhino 凹凸通道无法确认法线制式，保留原始几何法线。完整 PBR 贴图请使用 GLB")
    return slot(m.Name,color,roughness,metallic,opacity,textures)


def read(data,out):
    if not data.startswith(b"3D Geometry File Format ") or not data[24:32].strip().isdigit():
        raise ValueError("文件不是 3DM")
    doc=rh.File3dm.FromByteArray(data)
    if not doc or len(doc.Objects)>8192:
        raise ValueError("3DM 文件异常或原始对象数超过 8192")
    out.unit=doc.Settings.ModelUnitSystem.name
    out.ratio=mr._UNITS.get(out.unit)
    if not out.ratio:
        raise ValueError("3DM 需指定实际单位")
    out.up="z"
    out.metadata(dict(id=doc.Strings.GetValue(mr._SITE) or None,stamp=doc.Strings.GetValue(mr._STAMP) or None))
    objs={o.Attributes.ObjectId:o for o in doc.Objects}
    defs={d.Id:d for d in doc.InstanceDefinitions}
    layers={l.Index:l for l in doc.Layers}
    mats={m.Index:m for m in doc.Materials}
    warnings=set()
    parsed={}
    swatches={}
    count=0

    def visit(o,matrix,stack=(),parent=None,group=""):
        nonlocal count
        count+=1
        if count>16384 or len(stack)>8:
            raise ValueError("块定义过于复杂，请减少层级")
        a=o.Attributes
        layer=layers.get(a.LayerIndex)
        label=title(layer.FullPath if layer else "")
        g=o.Geometry
        if a.GetUserString(mr._REF)=="1" and (isinstance(g,(rh.Curve,rh.TextDot)) or
                                              isinstance(g,rh.Mesh) and not g.IsClosed):
            return
        if not a.Visible or (layer and not layer.IsVisible and not a.IsInstanceDefinitionObject):
            return
        if label.startswith("LL59_"):
            if a.GetUserString(mr._REF)=="1":
                return
            out.warn("参考层上另有新增物件，请移入 DETAIL_ 层后再导入")
            return
        name=title(a.Name or label or "Part")
        mat=a.MaterialIndex
        if a.MaterialSource==rh.ObjectMaterialSource.MaterialFromLayer:
            mat=layer.RenderMaterialIndex if layer else -1
        if a.MaterialSource==rh.ObjectMaterialSource.MaterialFromParent:
            mat=parent
        if isinstance(g,rh.InstanceReferenceGeometry):
            key=g.ParentIdefId
            d=defs.get(key)
            if d is None or key in stack or d.UpdateType not in (
                rh.InstanceDefinitionUpdateType.Static,rh.InstanceDefinitionUpdateType.Embedded
            ):
                raise ValueError("请内嵌外链块并解除循环引用")
            xf=g.Xform
            if not xf.IsAffine or not abs(xf.Determinant)>1.e-12:
                raise ValueError("块实例的变换退化")
            mx=np.array([[getattr(xf,f"M{i}{j}") for j in range(4)] for i in range(4)])
            for k in d.GetObjectIds():
                if k not in objs:
                    raise ValueError("缺少块定义")
                visit(objs[k],matrix@mx,stack+(key,),mat,group+(a.Name or d.Name)+"/")
            return
        if isinstance(g,(rh.Curve,rh.Point,rh.AnnotationBase,rh.TextDot)):
            out.warn("3DM 辅助线、标记或点未作为网格导入")
            return
        if a.ObjectId not in parsed:
            try:
                parsed[a.ObjectId]=_geometry(g,out.ratio,warnings)
            except ValueError as exc:
                raise ValueError(name+" · "+str(exc)) from exc
        xyz,normals,uv=parsed[a.ObjectId]
        rot=matrix[:3,:3]
        xyz=xyz@rot.T+matrix[:3,3]
        if normals is not None:
            normals=normals@np.linalg.inv(rot)
        if np.linalg.det(rot)<0:
            xyz=xyz[:,::-1]
            if normals is not None:
                normals=normals[:,::-1]
            if uv is not None:
                uv=uv[:,::-1]
        if mat in mats:
            if mat not in swatches:
                swatches[mat]=_material(doc,mats[mat],out)
            s=swatches[mat]
        else:
            s=fallback(label or name)
        out.add(group+name,label,xyz,[s],normals=normals,uv=uv)
    for obj in objs.values():
        if not obj.Attributes.IsInstanceDefinitionObject:
            visit(obj,np.eye(4))
    for warning in sorted(warnings):
        out.warn(warning)
