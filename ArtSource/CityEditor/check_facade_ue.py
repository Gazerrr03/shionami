"""核验 Metro Facade 的实际网格。基础比对同时用于 Blender FBX 回读和 UE 5.9 的 RenderData。"""
from collections import Counter, defaultdict
import base64
import hashlib
from itertools import product
import json
import math
import os
from pathlib import Path
import traceback
import zlib


HERE = Path(__file__).resolve().parent
SOURCE = HERE/"FBX/MetroFacade"
MANIFEST = HERE/"FacadeMeshes.json"
DEST = "/Game/AI_layout/CityEditor"
PATHS = {"LL_Facade_AB": DEST+"/MI_CE_Facade", "LL_Glazing": DEST+"/M_CE_Glass", "LL_Lumina": DEST+"/M_CE_Light"}
PARENT = "/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster"
EPS = .005  # 厘米，半个端口容差


def require(ok, detail):
    if not ok:
        raise ValueError(str(detail))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def reference(row):
    return json.loads(zlib.decompress(base64.b64decode(row["referenceZlib64"])))


def bounds(points):
    return [[round(f(coord), 6) for coord in zip(*points)] for f in (min, max)]


def minus(a, b):
    return tuple(x-y for x, y in zip(a, b))


def unit(a):
    length = math.hypot(*a)
    require(length > 1.e-10, "退化向量")
    return tuple(t/length for t in a)


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def normal_and_ratio(points, tex, trim):
    """UE 的正面绕序与数学叉积相反。Trim 为 1:4 图集，按实际像素比例复核拉伸。"""
    a = minus(points[1], points[0])
    b = minus(points[2], points[0])
    n = (a[2]*b[1]-a[1]*b[2], a[0]*b[2]-a[2]*b[0], a[1]*b[0]-a[0]*b[1])
    normal = unit(n)
    du, dv = (minus(t, tex[0]) for t in tex[1:])
    scale = 4 if trim else 1
    length, area = math.hypot(*a), math.hypot(*n)
    x = (du[0]/length, scale*du[1]/length)
    y = ((dv[0]*length-dot(a,b)*x[0])/area, (dv[1]*scale*length-dot(a,b)*x[1])/area)
    det = abs(x[0]*y[1]-x[1]*y[0])
    require(det > 1.e-13, "UV0 退化")
    trace = dot(x,x)+dot(y,y)
    return normal, (trace + math.sqrt(max(0.,trace*trace-4*det*det)))/(2*det)


def _cell(points):
    return tuple(math.floor(sum(coord)/3) for coord in zip(*points))


def weld_risks(faces, secondary=None):
    """UE5.9 MeshBuild.h::UVsEqual 以 1/1024 比较每个 UV 通道，无法区分部分窄片的接缝。"""
    groups = defaultdict(list)
    count = 0
    for i, (slot, red, xyz, tex, normals) in enumerate(faces):
        for j, (p, uv, n) in enumerate(zip(xyz,tex,normals)):
            key = (slot,red,*(round(v,4) for v in (*p,*n)))
            other = secondary[i][j] if secondary is not None else [0,0]
            for t, s in groups[key]:
                if 1.e-5 < max(map(abs,minus(uv,t))) <= 1/1024 and max(map(abs,minus(other,s)))<=1/1024:
                    count += 1
            groups[key].append((uv,other))
    return count


def compare_surface(row, actual, marso=False):
    """以三角形重心查找候选，只接受循环移位。按角点比对位置、原始 UV、法线、槽和红通道。"""
    name = row["name"]
    ref = reference(row)["faces"]
    if marso:
        extra = json.loads(zlib.decompress(base64.b64decode(row["marso"]["uvZlib64"])))
        require(len(extra)==len(ref), (name,"Marso 三角数不符"))
        for tri,coords in zip(ref,extra):
            tri[3] = coords
    require(len(actual) == len(ref) == row["triangles"], (name, "三角数", len(actual), len(ref)))
    cells = defaultdict(set)
    for i, face in enumerate(ref):
        cells[_cell(face[2])].add(i)
    max_pos = max_uv = 0.
    min_normal = peak = 1.
    layers, assigned = Counter(), Counter()
    for i, (slot, red, xyz, uv, normals) in enumerate(actual):
        try:
            normal, ratio = normal_and_ratio(xyz, uv, red and not marso)
        except ValueError as err:
            raise ValueError((name, i, str(err), slot, red, xyz, uv)) from err
        require(0 <= slot < len(row["slots"]) and red in (0,1), (name, i, "材质槽或 Channel.R 无效"))
        if row["slots"][slot] == "LL_Facade_AB":
            peak = max(peak, ratio)
            require(ratio < 1.01, (name, i, "UV 拉伸", ratio))
            layers["trim" if red else "tile"] += 1
        else:
            layers["film"] += 1
        assigned[row["slots"][slot]] += 1
        matched = False
        x, y, z = _cell(xyz)
        for cell in product((x,x-1,x+1), (y,y-1,y+1), (z,z-1,z+1)):
            for j in cells.get(cell, ()):
                original_slot, original_red, positions, coords, directions = ref[j]
                if original_slot != slot or original_red != red:
                    continue
                for shift in range(3):
                    order = (shift, (shift+1)%3, (shift+2)%3)
                    pe = max(math.dist(xyz[k], positions[v]) for k, v in enumerate(order))
                    if pe > EPS:
                        continue
                    te = max(math.dist(uv[k], coords[v]) for k, v in enumerate(order))
                    if te > 1.e-5:
                        continue
                    cosine = min(min(dot(unit(normals[k]), unit(directions[v])), dot(unit(normals[k]),normal))
                                 for k, v in enumerate(order))
                    if cosine < .9997:
                        continue
                    max_pos, max_uv = max(max_pos, pe), max(max_uv, te)
                    min_normal = min(min_normal, cosine)
                    cells[cell].remove(j)
                    matched = True
                    break
                if matched:
                    break
            if matched:
                break
        require(matched, (name, "三角面与母件不符", i, slot, red, xyz[:1], uv[:1], normals[:1]))
    return dict(triangles=len(actual), maxErrorCm=max_pos, maxUVError=max_uv, maxUVRatio=peak,
                minNormalDot=min_normal, trianglesBySlot=dict(assigned), channel=dict(layers))


def compare_hulls(row, faces):
    """核验所有碰撞三角面确属某一指定凸包，避免把洞口两边焊为一体。允许凸包重新剖分。"""
    hulls = reference(row)["hulls"]
    require(len(hulls) == row["convexCount"], row["name"])
    seen = [set() for _ in hulls]
    door = row.get("door")
    for face in faces:
        found = False
        for points, hits in zip(hulls, seen):
            ids = []
            for p in face:
                j = next((i for i, v in enumerate(points) if math.dist(p, v) <= .01), None)
                if j is None:
                    break
                ids.append(j)
            if len(set(ids)) == 3:
                hits.update(ids)
                found = True
        require(found, (row["name"], "未知凸包或跨模块碰撞面", face))
        if door:
            lower, upper = bounds(face)
            mid = door["offsetCm"]
            require(lower[2] >= door["heightCm"]-.01 or upper[0] <= mid-door["widthCm"]/2+.01
                    or lower[0] >= mid+door["widthCm"]/2-.01, (row["name"], "碰撞封闭门洞", face))
    for i, (hits, points) in enumerate(zip(seen, hulls)):
        require(len(hits) == len(points), (row["name"], "碰撞体顶点不全", i, len(hits), len(points)))
    return dict(convexCount=len(hulls), collisionTriangles=len(faces), doorClear=bool(door) if door else None)


# 下列函数只在指定的 UE 隔离副本执行。普通 Python 和 Blender 不需要导入 unreal。
def reflected(obj, field):
    """UE Python 对 UVs、ID、LOD 等缩写可能使用不同的下划线分隔。"""
    key = field.lower().replace("_", "")
    name = next((k for k in dir(obj) if k.lower().replace("_", "") == key), None)
    require(name, ("未找到 UE 接口", field, type(obj).__name__))
    return name


def geometry_api(u):
    def lib(label, native):
        found = getattr(u, "GeometryScript_"+label, None) or getattr(u, "GeometryScriptLibrary_"+native, None)
        require(found, "请在隔离工程启用 GeometryScripting 插件，读取 "+label)
        return found

    def method(api, field):
        return getattr(api, reflected(api, field))

    query = lib("MeshQueries", "MeshQueryFunctions")
    return dict(
        render=method(lib("AssetUtils", "StaticMeshFunctions"), "CopyMeshFromStaticMesh"),
        collision=method(lib("SceneUtils", "SceneUtilityFunctions"), "CopyCollisionMeshesFromObject"),
        slot=method(lib("Materials", "MeshMaterialFunctions"), "GetTriangleMaterialID"),
        point=method(query, "GetTrianglePositions"),
        normal=method(query, "GetTriangleNormals"),
        color=method(query, "GetTriangleVertexColors"),
        uv=method(query, "GetTriangleUVs"),
    )


def _triple(kind, output, label):
    # GetTrianglePositions 的有效位在第一列，其余几个接口置于最后一列。
    require(output is not None and not any(v is False for v in output), ("无效渲染数据", label))
    items = [v for v in output if isinstance(v,kind)]
    require(len(items)==3, (label,output))
    return items


def _points(u, api, src, i):
    return [(v.x,v.y,v.z) for v in _triple(u.Vector,api["point"](src,i),"XYZ")]


def render_faces(u, api, mesh, row, slots, channel=0):
    lod = u.GeometryScriptMeshReadLOD()
    lod.set_editor_property(reflected(lod, "LODType"), u.GeometryScriptLODType.RENDER_DATA)
    lod.set_editor_property(reflected(lod, "LODIndex"), 0)
    src = u.DynamicMesh()
    api["render"](mesh,src,u.GeometryScriptCopyMeshFromAssetOptions(),lod)
    n = src.get_triangle_count()
    require(n == row["triangles"], (row["name"],"实际 RenderData 三角数",n,row["triangles"]))
    faces = []
    for i in range(n):
        out = api["slot"](src,i)
        section = out[0] if isinstance(out,tuple) else out
        require(isinstance(section,int) and 0 <= section < len(slots) and
                (not isinstance(out,tuple) or out[-1] is not False), ("无效材质分段",i,out))
        normals = [(v.x,v.y,v.z) for v in _triple(u.Vector,api["normal"](src,i),"法线")]
        tex = [(v.x,v.y) for v in _triple(u.Vector2D,api["uv"](src,channel,i),"UV"+str(channel))]
        colors = _triple(u.LinearColor,api["color"](src,i),"顶点色")
        red = round(colors[0].r)
        require(all(math.dist([c.r,c.g,c.b,c.a], [red,0,0,1]) < 1.e-4 for c in colors),
                (row["name"], "未保留 Channel",i,colors))
        faces.append((slots[section], red, _points(u,api,src,i), tex, normals))
    return faces


def actual_collision(u, api, sub, mesh, row):
    count = sub.get_convex_collision_count(mesh)
    # UE 5.9 的 get_simple_collision_count 只统计额外的盒、球和胶囊。
    simple = sub.get_simple_collision_count(mesh)
    custom = mesh.get_editor_property("customized_collision")
    require(count==row["convexCount"] and simple==0 and custom,
            (row["name"],"自定义 UCX",count,row["convexCount"],simple,custom))
    body = mesh.get_editor_property("body_setup")
    flag = str(body.get_editor_property("collision_trace_flag"))
    require("COMPLEX_AS_SIMPLE" not in flag.upper(), (row["name"],flag))
    src = u.DynamicMesh()
    api["collision"](mesh,src,False,False,16)
    faces = [_points(u,api,src,i) for i in range(src.get_triangle_count())]
    return dict(**compare_hulls(row,faces), collisionTrace=flag, customCollision=custom)


def verify_mesh(u, api, sub, mesh, row):
    name = row["name"]
    require(isinstance(mesh,u.StaticMesh) and mesh.get_path_name()==row["assetPath"], row["assetPath"])
    slots = mesh.get_editor_property("static_materials")
    for field in ("imported_material_slot_name", "material_slot_name"):
        names = [str(s.get_editor_property(field)) for s in slots]
        require(names==row["slots"], (name,field,names,row["slots"]))
    assigned = []
    for i,slot in enumerate(row["slots"]):
        mat = mesh.get_material(i)
        require(mat and mat.get_path_name().split(".")[0]==PATHS[slot], (name,slot,mat))
        if slot=="LL_Facade_AB":
            require(mat.get_editor_property("parent").get_path_name()==PARENT,(name,"父材质错误"))
        assigned.append(mat.get_path_name())
    section_slots = [sub.get_lod_material_slot(mesh,0,i) for i in range(mesh.get_num_sections(0))]
    require(sorted(section_slots)==list(range(len(slots))), (name,section_slots))
    build = sub.get_lod_build_settings(mesh,0)
    require(build.get_editor_property(reflected(build,"UseFullPrecisionUVs")), (name,"UV 精度"))
    require(sub.has_vertex_colors(mesh), (name,"缺失顶点色"))
    channels = getattr(sub,reflected(sub,"GetNumUVChannels"))(mesh,0)
    require(channels == row["uvChannels"], (name,"UV 通道数不符",channels,row["uvChannels"]))
    box = mesh.get_bounding_box()
    limits = [list(v.to_tuple()) for v in (box.min,box.max)]
    require(all(math.dist(a,b)<EPS for a,b in zip(limits,row["boundsCm"])),(name,"尺寸/入口点",limits))
    report = dict(assetPath=mesh.get_path_name(), slots=row["slots"], materials=assigned,
                  boundsCm=limits, sourceSizeCm=list((box.max-box.min).to_tuple()),
                  sourceOriginCm=list(((box.min+box.max)*.5).to_tuple()), pivotCm=[0,0,0],
                  vertexCount=sub.get_number_verts(mesh,0), sectionSlots=section_slots,
                  sourceTriangles=row["sourceTriangles"], removedContactFaces=row["removedContactFaces"],
                  removedContactTriangles=row["removedContactTriangles"],
                  renderDataChecked=True, fullUV=True, uvChannels=channels, sourceHash=row["sha256"])
    report.update(compare_surface(row,render_faces(u,api,mesh,row,section_slots)))
    if row.get("marso"):
        report["marso"] = compare_surface(row,render_faces(u,api,mesh,row,section_slots,1),marso=True)
    report.update(actual_collision(u,api,sub,mesh,row))
    return report


def manifest():
    data = json.loads(MANIFEST.read_text(encoding="utf-8-sig"))
    require(data["version"]==1 and data["slots"]==PATHS and len(data["assets"])==14, "UE 母件清单无效")
    for key,row in data["assets"].items():
        name = "SM_CE_"+key
        require(key.replace("_","").isalnum() and row["name"]==name and
                row["assetPath"]==f"{DEST}/Modules/{name}.{name}", name)
        require(sha(SOURCE/(name+".fbx"))==row["sha256"], (name,"FBX 摘要不符"))
        if row.get("marso"):
            require(sha(HERE/"MarsoUV"/(key+".json"))==row["marso"]["sourceHash"], (name,"独占 UV 源变更"))
        pair_count = {"round_r200":33,"chamfer_200":2}.get(key,0)
        require(len(row["glassContactPairs"])==pair_count and row["removedContactFaces"]==pair_count*2
                and row["removedContactTriangles"]==pair_count*4
                and row["triangles"]==row["sourceTriangles"]-pair_count*4,(name,"玻璃内面计数无效"))
        require(all(pair["vertexDeltaCm"]==0 and pair["normalDot"]<-.99999 for pair in row["glassContactPairs"]),
                (name,"玻璃面配对无效"))
        raw = zlib.decompress(base64.b64decode(row["referenceZlib64"]))
        require(hashlib.sha256(raw).hexdigest()==row["geometryHash"], (name,"参考数据改变"))
    return data["assets"]


def run(importer=None):
    import unreal as u
    project = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
    target = os.environ.get("LL_CITY_QA")
    require(target and Path(target).is_absolute() and Path(target).resolve()==project and
            project.drive.upper()=="E:" and project.name.startswith("LL59_CityEditor_") and
            (project/"LiveLayout59.uproject").is_file(), ("必须指定隔离工程 LL_CITY_QA",project))
    label = "Import" if importer else "Check"
    output = project/"Saved/CityEditor/Facade"/(label+".json")
    output.parent.mkdir(parents=True,exist_ok=True)
    report = dict(ok=False,engine=u.SystemLibrary.get_engine_version(),project=str(project),assets={})
    try:
        require(report["engine"].startswith("5.9."),report["engine"])
        assets = manifest()
        api = geometry_api(u)
        u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
        sub = u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
        require(sub,"请使用 -ExecutePythonScript 运行完整编辑器")
        report["manifestHash"] = sha(MANIFEST)
        report["sourceTriangles"] = sum(a["sourceTriangles"] for a in assets.values())
        report["removedContactTriangles"] = sum(a["removedContactTriangles"] for a in assets.values())
        if importer:
            importer(u,sub,assets)
        verified = []
        for key,row in assets.items():
            mesh = u.load_asset(row["assetPath"])
            report["assets"][key] = verify_mesh(u,api,sub,mesh,row)
            verified.append(mesh)
        if importer:
            saved = u.EditorLoadingAndSavingUtils.save_packages([m.get_outer() for m in verified],False)
            require(saved,"保存导入网格失败")
        report.update(ok=True,meshes=len(verified),triangles=sum(r["triangles"] for r in report["assets"].values()),
                      convexCount=sum(r["convexCount"] for r in report["assets"].values()))
    except Exception:
        report["error"] = traceback.format_exc()
        raise
    finally:
        output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
        u.log("METRO_FACADE_"+label.upper()+" "+str(report["ok"])+" "+str(output))


if __name__=="__main__":
    run()
