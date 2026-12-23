"""Blender 5.3 离线导出 10_Kit_Masters，每件一个 FBX。-- --verify 只复核现有文件。"""
from pathlib import Path
import base64
import hashlib
import json
import math
import sys
import zlib

import bpy
import bmesh
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import check_facade_ue as qa
from check_facade_ue import require, sha

KIT = HERE.parents[1]/"library/kits/metro_facade"
LIB = KIT/"metro_facade.blend"
CAT = KIT/"catalog.json"
COLLECTION = "10_Kit_Masters"


def ue(v, scale=100.):
    return tuple(round(a*scale, 8) for a in (v[0], -v[1], v[2]))


def verify_ports(master, part):
    """库中的位置是展示排布，网格和端口均取母件自身局部坐标。"""
    identity = Matrix.Identity(3)
    require(not master.parent and not master.modifiers and master.matrix_basis.to_3x3() == identity,
            (part["id"], "不允许预旋转、镜像或缩放"))
    for port in part["ports"]:
        obj = bpy.data.objects[master.name+"."+port["id"]]
        require(obj.parent == master and obj.matrix_parent_inverse == Matrix.Identity(4), obj.name)
        m = obj.matrix_basis
        require(math.dist(ue(m.translation), port["xyz"]) < .001 and
                math.dist(ue(m.col[2],1), port["normal"]) < .0001 and
                math.dist(ue(m.col[1],1), port["up"]) < .0001, (part["id"], port, m))
    require(part["ports"][0]["xyz"] == [0,0,0], "入口必须位于本地原点")


def expected(row):
    """用厘米模块独立推导轮廓，校验实际网格没有错轴或沿 Y 镜像。"""
    key, _, shape, x,y,z,w,d,h, yaw, _, solid = row
    require(shape in ("box","wedge") and type(solid) is bool, key)
    co, si = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    xy = [(-w/2,-d/2), (w/2,-d/2), (-w/2,d/2)]
    if shape == "box":
        xy.append((w/2,d/2))
    return [(x+a*co-b*si,y+a*si+b*co,t) for a,b in xy for t in (z-h/2,z+h/2)]


def linked(name, vertices, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    require(not mesh.validate(), (name, "网格无效"))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    require(obj.name == name and obj.scale[:] == (1.,1.,1.), obj.name)
    return obj


def check_solid(obj):
    bm = bmesh.new()
    try:
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1.e-7)
        require(all(e.is_manifold and e.is_contiguous for e in bm.edges) and bm.calc_volume(signed=True)>0,
                (obj.name, "不是朝外封闭的凸包"))
    finally:
        bm.free()


def hulls(master, part, name):
    """每个已启用模块使用母件对应的原始顶点和面序，未启用的装饰件没有 UCX。"""
    mesh = master.data
    start = polygon = 0
    shapes, keys, objects = [], [], []
    for row in part["modules"]:
        reference = expected(row)
        count = len(reference)
        verts = [v.co[:] for v in mesh.vertices[start:start+count]]
        points = [ue(v) for v in verts]
        error = max(min(math.dist(p, q) for q in points) for p in reference)
        require(error < .001, (name,row[0],"母件与目录布点不符",error))
        n = count//2+2
        faces = [[j-start for j in f.vertices] for f in mesh.polygons[polygon:polygon+n]]
        require(all(0 <= i < count for face in faces for i in face), (name,row[0],"模块边界不符"))
        if row[11]:
            obj = linked(f"UCX_{name}_{len(shapes):03}", verts, faces)
            check_solid(obj)
            objects.append(obj)
            shapes.append(points)
            keys.append(row[0])
        start += count
        polygon += n
    require(len(mesh.vertices) == start and len(mesh.polygons) == polygon, (name, "目录漏件"))
    return objects, shapes, keys


def glass_contacts(master, key):
    """只处理库作者标明、逐顶点精确重合且绕序相反的同材质内部界面。"""
    mesh = master.data
    marker = mesh.attributes.get("LL_GlassContact")
    expected_pairs = {"round_r200":33, "chamfer_200":2}.get(key,0)
    require(not expected_pairs or marker is not None, (key,"缺少玻璃接触标记"))
    groups = {}
    if marker is not None:
        require(marker.domain=="FACE" and marker.data_type=="FLOAT", (key,"玻璃接触标记域或类型改变"))
        for f in mesh.polygons:
            flag = marker.data[f.index].value
            require(flag in (0.,1.), (key,f.index,"玻璃标记无效"))
            if not flag:
                continue
            material = mesh.materials[f.material_index].name.removeprefix("Source_")
            require(expected_pairs and material=="LL_Glazing" and len(f.vertices)==4,
                    (key,f.index,material,"标记不在指定转角的玻璃四边面上"))
            xyz = [mesh.vertices[v].co[:] for v in f.vertices]
            groups.setdefault(tuple(sorted(xyz)),[]).append((f,xyz))
    removed = set()
    pairs = []
    for group in groups.values():
        require(len(group)==2, (key,"标记面未成对精确重合"))
        (a,pa),(b,pb) = group
        cosine = a.normal.dot(b.normal)
        require(a.material_index == b.material_index and cosine < -.99999 and
                any(all(pa[i] == pb[(s-i)%4] for i in range(4)) for s in range(4)),
                (key,a.index,b.index,cosine,"重合面绕序、材质或法线不符"))
        pairs.append(dict(sourcePolygonIds=[a.index,b.index],vertexDeltaCm=0,normalDot=cosine))
        removed.update((a.index,b.index))
    require(len(pairs)==expected_pairs, (key,"接触面组数量改变",len(pairs),expected_pairs))
    return removed,pairs


def render_mesh(master, name, materials, removed):
    """拷贝已展开的原始角点数据，按材质排序三角形，避免 FBX 首个面将灯片排在玻璃之前。"""
    source = master.data
    old = [m.name.removeprefix("Source_") for m in source.materials]
    slots = [k for k in qa.PATHS if k in old]
    require(len(slots)==len(old) and {old[f.material_index] for f in source.polygons} == set(slots), old)
    require(len(source.uv_layers)==1 and source.color_attributes["Channel"].domain=="CORNER", name)
    require(all(not f.use_smooth for f in source.polygons), (name,"当前库仅使用硬边法线"))
    source.calc_loop_triangles()
    all_tris = sorted(source.loop_triangles, key=lambda t: slots.index(old[t.material_index]))
    triangles = [t for t in all_tris if t.polygon_index not in removed]
    obj = linked(name, [v.co[:] for v in source.vertices], [t.vertices[:] for t in triangles])
    mesh = obj.data
    for slot in slots:
        mesh.materials.append(materials[slot])
    new_uv = mesh.uv_layers.new(name="UVMap", do_init=False)
    new_color = mesh.color_attributes.new(name="Channel",type="FLOAT_COLOR",domain="CORNER")
    for f,t in zip(mesh.polygons, triangles):
        f.material_index = slots.index(old[t.material_index])
        for j,k in zip(f.loop_indices,t.loops):
            new_uv.data[j].uv = source.uv_layers[0].data[k].uv
            new_color.data[j].color = source.color_attributes["Channel"].data[k].color
            require(source.corner_normals[k].vector.dot(f.normal)>.9999, (name,k,"法线翻转"))
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0
    mesh.update()
    return obj, slots, triangles, [i for i,t in enumerate(all_tris) if t.polygon_index in removed]


def split_uv(master, obj, triangles):
    """仅为命中 UE 焊点容差的母件添加 UV1。按原始平面独立展开，保留 UV0 每一个角点。"""
    source, mesh = master.data, obj.data
    size = math.ceil(math.sqrt(len(source.polygons)))
    extra = mesh.uv_layers.new(name="UVMap1",do_init=False)
    for dst,src in zip(mesh.polygons,triangles):
        i = src.polygon_index
        face = source.polygons[i]
        verts = [source.vertices[k].co for k in face.vertices]
        tangent = (verts[1]-verts[0]).normalized()
        bitangent = face.normal.cross(tangent)
        coords = {k:(v.dot(tangent),v.dot(bitangent)) for k,v in zip(face.vertices,verts)}
        lo,hi = qa.bounds(list(coords.values()))
        extent = max(qa.minus(hi,lo))
        for loop,key in zip(dst.loop_indices,src.vertices):
            u,v = [(q-(a+b)/2)*.8/extent for q,a,b in zip(coords[key],lo,hi)]
            extra.data[loop].uv = ((i%size+.5+u)/size,(i//size+.5+v)/size)
    mesh.uv_layers.active_index=0
    mesh.uv_layers[0].active_render=True
    mesh.update()


def marso_uv(master, obj, triangles, path):
    """按母件面号、原位置和原角点映射独占 UV1。UV0 和用于 Trim 的顶点色不变。"""
    mesh, source = obj.data, master.data
    data = json.loads(path.read_text("utf-8-sig"))
    faces = {r["face"]: r for r in data}
    require(len(data)==len(faces)==len(source.polygons), (master.name, "Marso 面数错误"))
    coords = {}
    for f in source.polygons:
        r = faces[f.index]
        require(len(f.loop_indices)==len(r["xyz"])==len(r["marso"])==len(r["uv"]), (path,f.index))
        for i, (k,v) in enumerate(zip(f.loop_indices,f.vertices)):
            require(math.dist(source.vertices[v].co, r["xyz"][i]) < 1.e-6, (path,f.index,"源顶点变更"))
            if r["role"] < 2:
                require(math.dist(source.uv_layers[0].data[k].uv, r["uv"][i]) < 1.e-6, (path,f.index,"源 UV 变更"))
            uv = r["marso"][i]
            require(len(uv)==2 and all(0.<x<1. for x in uv), (path,f.index,"独占 UV 越界"))
            coords[k] = uv
    layer = mesh.uv_layers.new(name="UVMap1",do_init=False)
    result = []
    for dst,src in zip(mesh.polygons,triangles):
        for k,i in zip(dst.loop_indices,src.loops):
            layer.data[k].uv = coords[i]
        result.append([[coords[i][0], 1.-coords[i][1]] for i in src.loops])
    mesh.uv_layers.active_index = 0
    mesh.uv_layers[0].active_render = True
    mesh.update()
    return dict(sourceHash=sha(path), uvZlib64=base64.b64encode(zlib.compress(
        json.dumps(result,separators=(",",":")).encode("ascii"),9)).decode("ascii"))


def surface(obj, slots, channel=0):
    mesh = obj.data
    mesh.calc_loop_triangles()
    require([m.name for m in mesh.materials]==slots, (obj.name, [m.name for m in mesh.materials], slots))
    require(1<=len(mesh.uv_layers)<=2 and len(mesh.color_attributes)==1, obj.name)
    color = mesh.color_attributes[0]
    require(color.domain=="CORNER", obj.name)
    world = obj.matrix_world
    normal = world.to_3x3().inverted().transposed()
    require(world.to_3x3().determinant()>0 and world.translation.length < .00001, obj.name)
    result = []
    for t in mesh.loop_triangles:
        points = [ue(world @ mesh.vertices[i].co) for i in t.vertices]
        tex = [[round(u,9),round(1-v,9)] for u,v in (mesh.uv_layers[channel].data[i].uv[:] for i in t.loops)]
        normals = [ue((normal @ mesh.corner_normals[i].vector).normalized(),1) for i in t.loops]
        red = round(color.data[t.loops[0]].color[0])
        require(red in (0,1) and all(math.dist(color.data[i].color[:], (red,0,0,1))<.0001 for i in t.loops),
                (obj.name,"红通道不是逐面 0/1"))
        result.append((t.material_index, red, points, tex, normals))
    return result


def emit(part, master, materials, old, verify):
    name = "SM_CE_"+part["id"]
    verify_ports(master, part)
    removed,pairs = glass_contacts(master,part["id"])
    collision, shapes, keys = hulls(master,part,name)
    obj, slots, triangles, omitted = render_mesh(master,name,materials,removed)
    bpy.context.view_layer.update()
    faces = surface(obj, slots)
    require(len(faces)+len(omitted)==len(master.data.loop_triangles) and len(omitted)==len(removed)*2,
            (name,"玻璃三角面数不符"))
    risks = qa.weld_risks(faces)
    uv_source = HERE/"MarsoUV"/(part["id"]+".json")
    marso = None
    if uv_source.parent.is_dir() or old.get("marso"):
        marso = marso_uv(master,obj,triangles,uv_source)
    elif risks:
        split_uv(master,obj,triangles)
    channels = len(obj.data.uv_layers)
    limits = qa.bounds([ue(v.co) for v in master.data.vertices])
    lo, hi = limits
    packet = json.dumps(dict(faces=faces,hulls=shapes), separators=(",",":")).encode("ascii")
    if removed and old.get("triangles")==len(master.data.loop_triangles):
        # 从完整母件首版迁移时，比对留下的每个角点及所有碰撞体，不接受任何连带偏差。
        prior = qa.reference(old)
        prior["faces"] = [tri for i,tri in enumerate(prior["faces"]) if i not in omitted]
        require(json.loads(packet)==prior and old["slots"]==slots, (name,"余面、槽或碰撞发生变化"))
    digest = hashlib.sha256(packet).hexdigest()
    path = qa.SOURCE/(name+".fbx")
    match = old.get("geometryHash")==digest and path.is_file() and old.get("sha256")==sha(path) and old.get("uvChannels",1)==channels
    match = match and old.get("marso")==marso
    if verify:
        require(match and old["slots"]==slots and old["collisionKeys"]==keys, (name, "母件或 FBX 已改变"))
    elif not match:
        for target in [obj,*collision]:
            target.select_set(True)
        bpy.context.view_layer.objects.active = obj
        result = bpy.ops.export_scene.fbx(filepath=str(path), use_selection=True, object_types={"MESH"},
            apply_unit_scale=True, axis_forward="-Y", axis_up="Z", add_leaf_bones=False,
            mesh_smooth_type="FACE", use_triangles=True, colors_type="LINEAR",
            bake_anim=False, path_mode="STRIP", embed_textures=False)
        require(result=={"FINISHED"} and path.is_file(), path)
    for target in [obj,*collision]:
        bpy.data.objects.remove(target, do_unlink=True)
    row = dict(name=name, master=part["master"], assetPath=f"{qa.DEST}/Modules/{name}.{name}",
               pivotCm=[0,0,0], ports=part["ports"], boundsCm=limits,
               sourceSizeCm=[round(b-a,6) for a,b in zip(lo,hi)],
               sourceOriginCm=[round((a+b)*.5,6) for a,b in zip(lo,hi)],
               slots=slots, triangles=len(faces), convexCount=len(shapes), collisionKeys=keys,
               sourceFaces=len(master.data.polygons), sourceTriangles=len(master.data.loop_triangles),
               retainedFaces=len(master.data.polygons)-len(removed), removedContactFaces=len(removed),
               removedContactTriangles=len(omitted), glassContactPairs=pairs,
               uvChannels=channels, uv0WeldRisks=risks,
               sha256=sha(path), geometryHash=digest,
               referenceZlib64=base64.b64encode(zlib.compress(packet,9)).decode("ascii"))
    if marso:
        row["marso"] = marso
    if "door" in part:
        row["door"] = part["door"]
    return row


def reopen(row):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = qa.SOURCE/(row["name"]+".fbx")
    result = bpy.ops.import_scene.fbx(filepath=str(path), colors_type="LINEAR", use_image_search=False,
                                      use_anim=False, use_custom_normals=True)
    require(result=={"FINISHED"}, path)
    bpy.context.view_layer.update()
    objs = {o.name:o for o in bpy.context.scene.objects if o.type=="MESH"}
    render = objs.pop(row["name"])
    require(len(objs)==row["convexCount"], (row["name"],len(objs)))
    faces = surface(render,row["slots"])
    report = qa.compare_surface(row,faces)
    if row.get("marso"):
        report["marso"] = qa.compare_surface(row,surface(render,row["slots"],1),marso=True)
    mesh = render.data
    require(len(mesh.uv_layers)==row["uvChannels"], (row["name"],"UV 通道错位"))
    extra = None
    if row["uvChannels"]==2:
        extra = [[mesh.uv_layers[1].data[k].uv[:] for k in t.loops] for t in mesh.loop_triangles]
    report["weldRisks"] = qa.weld_risks(faces, extra)
    require(not report["weldRisks"], (row["name"], "UV 仍有被合并的风险"))
    collisions=[]
    ref = qa.reference(row)["hulls"]
    for i, points in enumerate(ref):
        obj = objs[f"UCX_{row['name']}_{i:03}"]
        check_solid(obj)
        vertices = [ue(obj.matrix_world @ v.co) for v in obj.data.vertices]
        require(all(min(math.dist(p, q) for q in vertices)<.001 for p in points), obj.name)
        obj.data.calc_loop_triangles()
        collisions.extend([[vertices[k] for k in t.vertices] for t in obj.data.loop_triangles])
    report.update(qa.compare_hulls(row, collisions))
    return report


def main():
    require(bpy.app.background and bpy.app.version>=(5,3,0) and HERE.drive.upper()=="E:", "仅在 E 盘后台执行")
    verify = "--verify" in sys.argv
    data = json.loads(CAT.read_text("utf-8-sig"))
    require(data["id"]=="metro_facade" and data["unit"]=="cm" and len(data["parts"])==14, CAT)
    original = sha(LIB)
    old = json.loads(qa.MANIFEST.read_text("utf-8")) if qa.MANIFEST.is_file() else {}
    if verify:
        require(old["catalogHash"]==sha(CAT) and old["slots"]==qa.PATHS, "目录或材质绑定已变化")
    else:
        qa.SOURCE.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(LIB),link=False) as (src,dst):
        require(COLLECTION in src.collections, COLLECTION)
        dst.collections = [COLLECTION]
    masters = {o.name:o for o in dst.collections[0].objects if o.type=="MESH"}
    require(set(masters)=={p["master"] for p in data["parts"]}, "库内母件与目录不一致")
    # 使用同名空槽，禁止将 Blender 预览材质和打包贴图一并带入 FBX。
    materials = {}
    for slot in qa.PATHS:
        bpy.data.materials[slot].name = "Source_"+slot
        materials[slot] = bpy.data.materials.new(slot)
    assets = {}
    for p in data["parts"]:
        key = p["id"]
        assets[key] = emit(p, masters[p["master"]], materials, old.get("assets",{}).get(key,{}), verify)
    for key,row in assets.items():
        row["roundtrip"] = reopen(row)
        print("FACADE_FBX",key,row["sourceSizeCm"],row["triangles"],row["convexCount"],flush=True)
    require(sha(LIB)==original, "生成期间源库已更新，请重新运行")
    totals = {k:sum(a[k] for a in assets.values()) for k in
              ("sourceFaces","sourceTriangles","removedContactFaces","removedContactTriangles",
               "retainedFaces","triangles","convexCount")}
    require(totals["triangles"]==2864 and totals["sourceTriangles"]==3004 and totals["convexCount"]==228,
            ("库规模异常",totals))
    manifest = dict(version=1, blender=bpy.app.version_string, source="library/kits/metro_facade/metro_facade.blend",
                    sourceHash=original, catalogHash=sha(CAT), slots=qa.PATHS, totals=totals,
                    glassContactPolicy=dict(attribute="LL_GlassContact",value=1,material="LL_Glazing",
                      reason="虚接触面在 Blender 中使用透明 BSDF。UE 去除成对内部界面，防止同处叠加两层双面透明。",
                      condition="只接受原始四边面顶点完全一致、绕序相反、材质槽相同且法线点积小于 -0.99999 的标记对。",
                      pairs=35,sourceIndex="母件局部 polygon.index，从 0 开始。UCX 使用未删面母件。"),
                    assets=assets)
    if not verify:
        qa.MANIFEST.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("FACADE_FBX_OK",len(assets),"网格",sum(a["triangles"] for a in assets.values()),"三角形",
          sum(a["convexCount"] for a in assets.values()),"凸包", "复核" if verify else "导出")


if __name__ == "__main__":
    main()
