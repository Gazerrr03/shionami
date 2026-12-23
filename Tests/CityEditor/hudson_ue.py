"""Hudson 四栋街景。仅在独立 CityPhase1Test 中用原生 PCG 临时实例化入库网格。"""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import time
import traceback
import uuid

import unreal as ue


def require(ok, why):
    if not ok:
        raise RuntimeError(str(why))


root = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir())).resolve()
mode = os.environ.get("HUDSON_MODE")
require(root.drive == "E:" and root.parts[-4:] == ("Saved", "Temp", "CityHudsonUE", "LL59_ExportQA_River")
        and str(root) == os.environ.get("HUDSON_QA") and (mode == "demo" or
        (mode == "test" and "-renderoffscreen" in ue.SystemLibrary.get_command_line().lower())), "Hudson 只使用隔离副本")
io = root / "Saved/Temp/Hudson"
package = "/Game/AI_layout/level/CityPhase1Test"
umap = root / "Content/AI_layout/level/CityPhase1Test.umap"
actors = ue.get_editor_subsystem(ue.EditorActorSubsystem)
viewport = ue.get_editor_subsystem(ue.UnrealEditorSubsystem)
level = ue.get_editor_subsystem(ue.LevelEditorSubsystem)
session = uuid.uuid4().hex
start = time.monotonic()
map_hash = hashlib.sha256(umap.read_bytes()).hexdigest()
expected = {"bookshop": (57, 209), "cafe": (40, 199), "limestone": (52, 274), "library": (25, 141)}
report = dict(status="ASSEMBLING", kit="hudson", map=package, engine=ue.SystemLibrary.get_engine_version(),
              graph="CreatePoints → CityHudson", buildings=[], screenshots={})
cache = {}
hosts = []
frames_by_id = {}
materials = set()
visited = set()


def save(name, obj):
    temp = io / (name + ".tmp")
    temp.write_text(json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    temp.replace(io / (name + ".json"))


def world_ok():
    world = viewport.get_editor_world()
    return world and world.get_path_name().split(".")[0] == package and not level.is_in_play_in_editor()


def block(name, center, size, tint=None):
    """原图的地面上临时叠加街道。建筑与路缘由母件负责。"""
    a = actors.spawn_actor_from_object(ue.load_asset("/Engine/BasicShapes/Cube"), ue.Vector(*center), ue.Rotator(), True)
    a.set_actor_label(name)
    a.set_actor_scale3d(ue.Vector(*(x/100 for x in size)))
    a.set_actor_enable_collision(False)
    mesh = a.get_component_by_class(ue.StaticMeshComponent)
    mesh.set_mobility(ue.ComponentMobility.MOVABLE)
    mesh.set_collision_enabled(ue.CollisionEnabled.NO_COLLISION)
    mesh.set_cast_shadow(False)
    if tint:
        mat = mesh.create_dynamic_material_instance(0, ue.load_asset("/Engine/BasicShapes/BasicShapeMaterial"))
        mat.set_vector_parameter_value("Color", ue.LinearColor(*tint, 1))
    else:
        mat = ue.load_asset("/Game/AI_layout/RainCrossing/Materials/MI_Rain_Asphalt")
        require(mat, "街道路面材质缺失")
        asphalt = mesh.create_dynamic_material_instance(0, mat)
        asphalt.set_vector_parameter_value("Albedo Tint A", ue.LinearColor(.6,.63,.68,1))
        asphalt.set_scalar_parameter_value("Specular Strength A", .28)
        asphalt.set_scalar_parameter_value("Roughness Strength A", 1.42)
    return a


def streetscape(plan):
    world = viewport.get_editor_world()
    if mode == "test":
        for command in ("r.ScreenPercentage 100", "r.AntiAliasingMethod 2", "r.Tonemapper.Sharpen 0.5"):
            ue.SystemLibrary.execute_console_command(world, command)
    sun, = ue.GameplayStatics.get_all_actors_of_class(world, ue.DirectionalLight)
    # 立面朝 +Y。仅调整当前隔离世界的光线，不写入关卡包。
    sun.set_actor_rotation(ue.Rotator(pitch=-35, yaw=-57), True)
    sun.get_component_by_class(ue.DirectionalLightComponent).set_intensity(4.8)
    curb = plan["curbYCm"]
    # 分段铺路以维持沥青纹理的实际纵横比。标线分到短段，避免远景精度丢失。
    for i in range(-8,9):
        block("Hudson · 街道", [i*1250, curb+625, -21], [1250, 1250, 20])
    block("Hudson · 铺地", [0, 0, -27], [140000, 140000, 26], (.09, .1, .115))
    for side in (-1, 1):
        for x, width in ((-6620,7770),(3870,12590)):
            block("Hudson · 双黄线", [x, curb+625+side*11, -12], [width, 12, 4], (.95, .56, .045))
            block("Hudson · 路侧白线", [x, curb+625+side*408, -12], [width, 11, 4], (.66, .66, .61))
    for i in range(11):
        block("Hudson · 过街线", [-2580, curb+90+107*i, -12], [305, 47, 4], (.67, .66, .61))
    block("Hudson · 对街路面", [0, curb+1650, -9], [28000, 800, 18], (.26, .245, .215))


def mesh_for(c):
    path = c["assetPath"]
    require(re.fullmatch(r"/Game/AI_layout/Hudson/Meshes/SM_HD_[a-zA-Z0-9_]+", path), "未知网格路径")
    if path not in cache:
        mesh = ue.load_asset(path)
        require(isinstance(mesh, ue.StaticMesh), "找不到母件 "+path)
        slots = [mesh.get_material(i) for i, _ in enumerate(mesh.get_editor_property("static_materials"))]
        require(all(slots) and [mat.get_name() for mat in slots] == c["slots"], "材质槽不符 "+path)
        materials.update(mat.get_name() for mat in slots)
        cache[path] = mesh
    return cache[path]


def place(b):
    parts = b["components"]
    paths = sorted({r["assetPath"] for r in parts})
    require((len(paths), len(parts)) == expected[b["id"]], "实例数不符")
    index = {p:i for i,p in enumerate(paths)}
    for c in parts:
        require(c["id"] not in visited, "实例编号重复")
        visited.add(c["id"])
        mesh_for(c)
    host = actors.spawn_actor_from_object(ue.load_asset("/Engine/BasicShapes/Cube"), ue.Vector(0,0,0), ue.Rotator(), True)
    host.set_actor_label("Hudson · "+b["title"])
    host.set_editor_property("tags", ["CityHudsonPreview", b["id"]])
    host.set_actor_enable_collision(False)
    hosts.append(host)
    transforms = [ue.Transform(ue.Vector(*c["pivotCm"]), ue.Rotator(yaw=c["yawDegrees"]), ue.Vector(1,1,1)) for c in parts]
    slots = [index[c["assetPath"]] for c in parts]
    task = ue.CityHudsonPcg.begin_hudson(host, transforms, slots, [cache[p] for p in paths])
    require(task >= 0, "PCG 启动失败 "+b["id"])
    yield
    while True:
        count, actual, read = ue.CityHudsonPcg.read_hudson(host)
        if count != -2:
            break
        yield
    require(count == len(parts) and list(read) == slots, "PCG 实际网格或序号不符 "+b["id"]+" "+str(count))
    measured = []
    ids = {}
    for c,t in zip(parts,actual):
        location = list(t.translation.to_tuple())
        yaw = t.rotation.rotator().yaw
        scale = list(t.scale3d.to_tuple())
        error = math.dist(c["pivotCm"], location)
        angle_error = abs(math.remainder(yaw-c["yawDegrees"],360))
        require(error < .01 and angle_error < .01 and math.dist(scale,[1,1,1]) < .0001, c["id"]+" 与配方不符")
        ids[c["id"]] = dict(mesh=c["key"], pivotCm=location, yawDegrees=yaw, scale=scale)
        measured.append((error, angle_error))
    batches = host.get_components_by_class(ue.InstancedStaticMeshComponent)
    require(len(batches)==len(paths) and sum(a.get_instance_count() for a in batches)==len(parts), "未按母件实例化")
    frames_by_id.update(ids)
    report["buildings"].append(dict(id=b["id"], title=b["title"], taskId=task, instances=count, batches=len(batches),
                                     boundsCm=b["boundsCm"], maxPositionErrorCm=max(v[0] for v in measured),
                                     maxYawErrorDegrees=max(v[1] for v in measured)))
    ue.log("Hudson PCG "+str(report["buildings"][-1]))


def camera(choice):
    if choice == "all":
        eye, aim = [-970, 4800, 1700], [-240, -110, 745]
    elif choice == "street":
        eye, aim = [-4698,1060,154], [-1690,-1010,706]
    else:
        b = next(b for b in report["buildings"] if b["id"] == choice)
        low, high = b["boundsCm"]
        x, h = (low[0]+high[0])/2, high[2]
        distance = max(h*1.18, (high[0]-low[0])*.82)
        shift = -.26 if choice in ("library","limestone") else .26
        eye, aim = [x+distance*shift, distance+170, h*.31], [x, -120, h*.45]
    a, z = ue.Vector(*eye), ue.Vector(*aim)
    viewport.set_level_viewport_camera_info(a, ue.MathLibrary.find_look_at_rotation(a, z))
    actual, rot = viewport.get_level_viewport_camera_info()[-2:]
    require(math.dist(eye,actual.to_tuple())<.5, "视口位置不同步")
    return dict(eyeCm=eye, aimCm=aim, yawDegrees=rot.yaw, pitchDegrees=rot.pitch)

def assemble():
    while not world_ok():
        yield
    plan = json.loads((io/"assembly.json").read_text(encoding="utf-8"))
    require(plan["kit"]=="hudson" and set(b["id"] for b in plan["buildings"]) == expected.keys(), "试排不完整")
    require(map_hash == "6e3443254907781b782f7d9161c86c68f414b2587fed127ecf939f19d5006665", "测试底图已变化")
    require(not any(a.actor_has_tag("CityHudsonPreview") for a in
                    ue.GameplayStatics.get_all_actors_of_class(viewport.get_editor_world(),ue.Actor)), "本次预览已存在")
    streetscape(plan)
    for b in plan["buildings"]:
        yield from place(b)
    require(len(cache)==143 and len(visited)==823 and len(materials)==14, "整街回读缺件")
    actors.set_selected_level_actors([])
    report.update(instances=len(visited), meshCount=len(cache), materialNames=sorted(materials),
                  excludedCount=plan["excludedCount"], scale=[1,1,1], boundsCm=plan["boundsCm"], camera=camera("all"))
    save("instances", frames_by_id)
    while ue.CityFrontagePcg.pending_preview_assets() > 0:
        yield
    if mode=="test":
        for choice in ("all", "street", *expected):
            camera(choice)
            due = time.monotonic()+2.0
            while time.monotonic()<due:
                yield
            path = io / (choice+"-"+str(time.time_ns())+".png")
            shot = ue.AutomationLibrary.take_high_res_screenshot(3200,1800,str(path))
            while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):
                yield
            report["screenshots"][choice]=path.name
    require(map_hash==hashlib.sha256(umap.read_bytes()).hexdigest(), "地图文件发生变化")
    report.update(status="PASS", elapsedSeconds=round(time.monotonic()-start,2), mapSha256=map_hash, saved=False)
    save(mode,report)
    ue.log("HUDSON PREVIEW PASS")
    if mode=="demo":
        yield from listen()


def listen():
    """不轮询镜头，只在收到本地有效的主动聚焦请求时重设一次。"""
    last = None
    check_at = beat = 0
    while True:
        yield
        now = time.time()
        if now < check_at:
            continue
        check_at = now+.15
        if not world_ok():
            continue
        if now>=beat:
            save("ready",dict(ready=True, mapName="CityPhase1Test", mapPackage=package, kit="hudson",
                              pid=os.getpid(), session=session, at=now, instances=len(visited)))
            beat=now+1
        try:
            req = json.loads((io/"preview.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (not isinstance(req,dict) or req.get("session")!=session or req.get("mapPackage")!=package
                or req.get("mapName")!="CityPhase1Test" or req.get("requestId")==last
                or not re.fullmatch("[a-f0-9]{32}",str(req.get("requestId",""))) or req.get("focus") not in ("all", "street", *expected)
                or type(req.get("expires")) not in (int,float) or not now<=req["expires"]<=now+12):
            continue
        last=req["requestId"]
        try:
            view = camera(req["focus"])
            save("receipt",dict(req,ok=True,view=view))
        except RuntimeError:
            save("receipt",dict(req,ok=False))


def tick(_):
    try:
        require(report["status"]=="PASS" or time.monotonic()-start<480, "等待组装或截图超时")
        next(work)
        return
    except StopIteration:
        pass
    except Exception:
        report.update(status="FAIL", error=traceback.format_exc())
        ue.log_error(report["error"])
        save(mode,report)
    ue.unregister_slate_post_tick_callback(handle)
    if mode=="test":
        ue.SystemLibrary.quit_editor()


work = assemble()
handle = ue.register_slate_post_tick_callback(tick)
