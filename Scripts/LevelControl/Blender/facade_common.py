"""现代立面套件在 Blender 中的空间、接口和几何复核。数据源为网页实际使用的构件库。"""
from pathlib import Path
import hashlib
import json
import math
import sys
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
KIT = "metro_facade"
LIB = ROOT / "library/kits" / KIT
ENV = ROOT / "environments/modern_crossing"
CHECK = ROOT / "Saved/CityEditor/Sensei"
SOURCE = ROOT / "Scripts/LevelControl/Web/city_kit.js"
SENSEI = ROOT / "sensei/scripts/blender"
FAMILIES = {"wall": "墙板", "window": "窗墙", "entry": "店铺和门厅", "trim": "壁柱", "corner": "转角", "end": "收边"}


def asset_catalogs():
    rows = (ROOT/"library/blender_assets.cats.txt").read_text(encoding="utf-8-sig").splitlines()
    return {row.rsplit(":", 1)[-1]: row.split(":")[0] for row in rows if row.count(":") == 2 and not row.startswith("#")}


sys.path.insert(0, str(SENSEI))
import kit_check
import audit_normals
import coplanar_check
import facade_pbr

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fresh():
    if not bpy.app.background or "--factory-startup" not in sys.argv or bpy.app.online_access or bpy.data.filepath:
        raise RuntimeError("此检查仅在出厂设置、离线、无界面的新进程运行")
    if bpy.app.version[:2] != (5, 3):
        raise RuntimeError("本工作流需要 Blender 5.3")
    CHECK.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.preferences.filepaths.save_version = 0


def local(xyz, scale=.01):
    x,y,z = xyz
    return Vector((scale*x,-scale*y,scale*z))


def pose(place):
    return Matrix.Translation(local(place["xyz"])) @ Matrix.Rotation(-math.radians(place["yaw"]),4,'Z')


def connector(port):
    z = local(port["normal"], 1).normalized()
    y = local(port["up"], 1).normalized()
    x = y.cross(z).normalized()
    mat = Matrix((x,y,z)).transposed().to_4x4()
    mat.translation = local(port["xyz"])
    return mat


def check_pair(a,b):
    distance = (a.translation-b.translation).length*1000.
    def angle(x,y):
        return math.degrees(math.atan2(x.cross(y).length,x.dot(y)))
    normal = angle(a.col[2].xyz,-b.col[2].xyz)
    up = angle(a.col[1].xyz,b.col[1].xyz)
    assert distance <= .1 and normal <= .1 and up <= .1, (distance,normal,up)
    return distance,normal,up


def audit_uv(mesh):
    """按实际像素纵横比复核每个三角形的 UV 导数奇异值和纹素密度。"""
    uv = mesh.uv_layers.active.data
    color = mesh.color_attributes["Channel"].data
    mesh.calc_loop_triangles()
    maximum, low, high = 1.,1e9,0.
    types = {"tile":0,"trim":0,"film":0}
    for tri in mesh.loop_triangles:
        a,b,c = [mesh.vertices[i].co for i in tri.vertices]
        role = mesh.materials[tri.material_index].name
        tag = ("trim" if color[tri.loops[0]].color[0]>.5 else "tile") if role=="LL_Facade_AB" else "film"
        types[tag]+=1
        def pixel(i):
            u,v = uv[i].uv
            return Vector((u*1024, v*(4096 if tag=="trim" else 1024)))
        p,q,r = map(pixel,tri.loops)
        x = (b-a).normalized()
        y = x.cross(c-a).normalized().cross(x)
        du = (q-p)/(b-a).length
        dv = ((r-p)-du*(c-a).dot(x))/(c-a).dot(y)
        trace = du.length_squared+dv.length_squared
        det = abs(du.x*dv.y-du.y*dv.x)
        assert det>1e-8,(mesh.name,tri.index)
        # 直接用分量计算，避免单精度平方和放大误差。
        aa=sum(v*v for v in du)
        bb=sum(v*v for v in dv)
        ab=sum(a*b for a,b in zip(du,dv))
        ratio=(aa+bb+math.hypot(aa-bb,2*ab))/(2*det)
        assert ratio<1.003, (mesh.name,tag,tri.index,ratio,du,dv)
        maximum=max(maximum,ratio)
        if tag=="tile":
            assert abs(math.sqrt(det)-256)<.1,(mesh.name,tri.index,det)
        if tag!="film":
            low=min(low,math.sqrt(det))
            high=max(high,math.sqrt(det))
    return dict(tris=len(mesh.loop_triangles),types=types,ratio=round(maximum,7),
                pxPerMeter=[round(low,3),round(high,3)])


def verify(data,review=False):
    bpy.context.view_layer.update()
    report = kit_check.gate()
    assert not report["warnings"] and report["checked"]==len(data["parts"])
    masters = [bpy.data.objects[p["master"]] for p in data["parts"]]
    assert len({o.data.as_pointer() for o in masters})==len(masters)
    by_id = {p["id"]:p for p in data["parts"]}
    checks = {}
    for p,o in zip(data["parts"],masters):
        assert o.type=="MESH" and len(o.children)==len(p["ports"])
        for port in p["ports"]:
            e=bpy.data.objects[o.name+"."+port["id"]]
            assert e.parent==o and e.get("ll_type")==port["type"]
            target=connector(port)
            assert max(abs(a-b) for row,expected in zip(e.matrix_local,target) for a,b in zip(row,expected))<2e-5
        checks[p["id"]]=audit_uv(o.data)
    normale=audit_normals.gate(masters)
    aligned=coplanar_check.gate(masters)
    pairs=[]
    def sockets(p):
        return {e["ll_port"]:e.matrix_local.copy() for e in bpy.data.objects[p["master"]].children}
    for p in data["parts"]:
        if "out" not in sockets(p):
            continue
        a=sockets(p)["out"]
        q=p["ports"][-1]
        align=pose({"xyz":q["xyz"],"yaw":math.degrees(math.atan2(q["normal"][1],q["normal"][0]))})
        for next_part in data["parts"]:
            pairs.append(check_pair(a,align@sockets(next_part)["in"]))
    result=dict(ok=True,blender=bpy.app.version_string,sensei=read(ROOT/"sensei/.install-manifest.json")["version"],
                source=sha(SOURCE),masters=report["checked"],connectors=sum(len(o.children) for o in masters),
                triangles=sum(c["tris"] for c in checks.values()),compatiblePairs=len(pairs),
                maxOffsetMm=max(a for a,_,_ in pairs), maxAngleDeg=max(max(b,c) for _,b,c in pairs),
                maxUVRatio=max(c["ratio"] for c in checks.values()),surfaces=checks,
                normals=normale["checked"],coplanar=len(aligned["overlaps"]),examples=[])
    linked=[]
    if review:
        for ex in data["examples"]:
            joints=[]
            copies=[]
            for i,place in enumerate(ex["placements"]):
                name="LL_"+ex["id"]+"_"+str(i+1).zfill(2)
                clone=bpy.data.objects[name]
                part=by_id[place["id"]]
                copies.append(clone)
                linked.append(clone)
                assert clone.data==bpy.data.objects[part["master"]].data
                assert (clone.scale-Vector((1.,1.,1.))).length<1e-5
                joints.append({e["ll_port"]:e.matrix_world.copy() for e in clone.children})
                assert set(joints[-1])=={p["id"] for p in part["ports"]}
            connections=list(zip(joints,joints[1:]))
            if ex["closed"]:
                connections.append((joints[-1],joints[0]))
            distances=[check_pair(a["out"],b["in"])[0] for a,b in connections]
            rep=coplanar_check.gate(copies)
            result["examples"].append(dict(id=ex["id"],linked=len(joints),seams=len(distances),
                maxOffsetMm=max(distances),closed=ex["closed"],overlaps=len(rep["overlaps"])))
    result["pbr"]=facade_pbr.verify(data,masters,linked)
    assert result["pbr"]["counts"]["tangentTriangles"]==result["triangles"]
    return result
