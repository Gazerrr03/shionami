"""独立地图的河岸体量预览。通过 phase1_ue.ps1 运行或交互演示，不调用发布。"""
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time
import traceback
import uuid

import unreal as ue
import unified_layout_editor as editor
import level_follow


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


project = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir())).resolve()
mode = os.environ.get("CITY_PHASE1_MODE")
cmd = ue.SystemLibrary.get_command_line().lower().split()
require(project.drive == "E:" and project.parent.parts[-3:-1] == ("Saved", "Temp")
        and project.parent.name in ("CityPhase1UE","CityPhase7UE","CityPhase7ArtUE")
        and project.name == "LL59_ExportQA_River"
        and os.environ.get("CITY_PHASE1_UE") == str(project)
        and (mode == "demo" or (mode == "test" and "-unattended" in cmd and "-renderoffscreen" in cmd)),
        "仅允许本次隔离工程")
ll = editor.layout.live_layout
require(ll.PROJECT == project and ll.ROOT.resolve().is_relative_to(project), "工作区越界")
sys.path.insert(0, str(project / "Tests/CityEditor"))
from phase1_ue_bridge import (Display, MAP_NAME, PACKAGE as target, kernel, validate, tree_candidates,
                              empty_frontage, verify_district, district_view, detail_readback)

umap = project / "Content/AI_layout/level/CityPhase1Test.umap"
folder = project / "Saved/Temp"
report = folder / f"phase1-{mode}.json"
shot = folder / ("CityPhase1-" + str(time.time_ns()) + ".png")
actors = ue.get_editor_subsystem(ue.EditorActorSubsystem)
level = ue.get_editor_subsystem(ue.LevelEditorSubsystem)
viewport = ue.get_editor_subsystem(ue.UnrealEditorSubsystem)
started = time.monotonic()
step = "open"
result = {"map": target, "project": str(project), "mode": mode, "engine": ue.SystemLibrary.get_engine_version()}
tag = "CityPhase1Temporary"
sample = json.loads((project / "Docs/城市形态/河岸街坊协议样例.json").read_text(encoding="utf-8-sig"))
temporary = []
road_actors = []
road_bounds = None
building_bounds = None
base_actor = None
art = None


def active_map():
    world = viewport.get_editor_world()
    return world.get_path_name().split(".")[0] if world else None


def current_actors():
    # EditorActorSubsystem.get_all_level_actors 会主动过滤 RF_Transient。
    return ue.GameplayStatics.get_all_actors_of_class(viewport.get_editor_world(), ue.Actor)


def fixture():
    """独立样例不读取用户工程。坐标为底面中心。"""
    expected = sample["expected"]
    height = expected["metrics"]["heightCm"]
    for i, row in enumerate(expected["generated"]):
        x = 6000 + 800 * i
        require(row["buildingId"] == f"east-b{i+1}" and height == 1410, "标识或高度变化")
        require(row["footprintCm"] == [[x, 200], [x+800, 200], [x+800, 1600], [x, 1600]], "轮廓变化")
    require(len(expected["generated"]) == 6, "样例必须包含六栋楼")
    return {"zone-east": dict(areaId="zone-east", through="building", generated=expected["generated"],
                              metrics=expected["metrics"], rules=sample["project"]["rules"][0])}


def box_actor(name, center, size, tint=None, group=None):
    """地面留在测试图，其他示意面与体量均用 transient 组件，禁用碰撞。"""
    require(active_map() == target, "不能在其他世界放置测试件")
    transient = tint is not None
    cube = ue.load_asset("/Engine/BasicShapes/Cube")
    actor = actors.spawn_actor_from_object(cube, ue.Vector(*center), ue.Rotator(), transient)
    if transient and group is not None:
        group.append(actor)
    actor.set_actor_label(name)
    mesh = actor.get_component_by_class(ue.StaticMeshComponent)
    actor.set_actor_scale3d(ue.Vector(*(d/100 for d in size)))
    if transient:
        actor.set_editor_property("tags", [tag, name])
        actor.set_actor_enable_collision(False)
        mesh.set_collision_enabled(ue.CollisionEnabled.NO_COLLISION)
        material = mesh.create_dynamic_material_instance(0, ue.load_asset("/Engine/BasicShapes/BasicShapeMaterial"))
        material.set_vector_parameter_value("Color", ue.LinearColor(*tint, 1))
    return actor


def create_test_map():
    """仅首次创建新世界，保存地面、平行光和天光，不复制其他地图或执行器。"""
    require(mode == "test" and active_map() == "/Engine/Maps/Entry" and not umap.exists(), "需要从 Entry 首次建图")
    require(level.new_level(target), "空场新建失败")
    require(active_map() == target, "新图包名不匹配")
    box_actor("River ground", [5400, 600, -65], [30000, 26000, 100])
    sun = actors.spawn_actor_from_class(ue.DirectionalLight, ue.Vector(5000, -2500, 6000))
    light = sun.get_component_by_class(ue.DirectionalLightComponent)
    light.set_mobility(ue.ComponentMobility.MOVABLE)
    sun.set_actor_rotation(ue.Rotator(pitch=-45, yaw=56, roll=0), True)
    light.set_intensity(6.0)
    light.set_atmosphere_sun_light(True)
    actors.spawn_actor_from_class(ue.SkyAtmosphere, ue.Vector(0, 0, 0))
    sky = actors.spawn_actor_from_class(ue.SkyLight, ue.Vector(5000, -2000, 5000))
    sky.get_component_by_class(ue.SkyLightComponent).set_mobility(ue.ComponentMobility.MOVABLE)
    actors.spawn_actor_from_class(ue.PlayerStart, ue.Vector(5600, -1000, 120))
    frame_view()
    require(level.save_current_level() and umap.exists(), "不能保存新测试地图")
    require(level.load_level(target), "测试地图重开失败")


def frame_view(focus=None, *, move_camera=True):
    camera = ue.Vector(3900, -3850, 5500)
    aim = ue.Vector(7100, 580, 330)
    base_center, span = (5400,600),150000
    if road_bounds:
        low, high = road_bounds
        if building_bounds:
            low, high = list(map(min,low,building_bounds[0])), list(map(max,high,building_bounds[1]))
        x0, y0, x1, y1 = min(0, low[0]), min(-800, low[1]), max(10800, high[0]), max(2800, high[1])
        cx, cy = (x0+x1)/2, (y0+y1)/2
        radius = max((x1-x0)*.62, (y1-y0)*.97, high[2]-low[2])
        aim = ue.Vector(cx, cy, 200)
        camera = ue.Vector(cx-.10*radius, cy-.54*radius, 1.05*radius)
        if building_bounds:
            aim = ue.Vector(cx, cy-(y1-y0)*.052, max(0,high[2]*.3))
            camera = ue.Vector(cx-.14*radius, cy-.80*radius, .93*radius+high[2]*.5)
        if x1-x0 > 24000 or y1-y0 > 23000:
            # 远处独立片区无需将固定起点纳入视野，避免万米空地挤压街坊细节。
            near = low[0] < 16000 and high[0] > -5000 and low[1] < 7000 and high[1] > -9000
            small = [x0,y0,min(0,low[2])] if near else low
            large = [x1,y1,max(1410,high[2])] if near else high
            eye, center = district_view(small,large)
            camera, aim = ue.Vector(*eye), ue.Vector(*center)
            base_center = center[:2]
            span = max(span, 5*max(large[i]-small[i] for i in (0,1)))
    if base_actor and ue.SystemLibrary.is_valid(base_actor):
        base_actor.set_actor_location(ue.Vector(*base_center,-15),False,False)
        base_actor.set_actor_scale3d(ue.Vector(span/100,span/100,.04))
    if not move_camera:
        return
    if focus:
        camera,aim=(ue.Vector(*point) for point in focus["focus"])
    rotation = ue.MathLibrary.find_look_at_rotation(camera, aim)
    viewport.set_level_viewport_camera_info(camera, rotation)
    actors.set_selected_level_actors([])
    if mode == "test":
        result["camera"] = dict(eyeCm=list(camera.to_tuple()), aimCm=list(aim.to_tuple()),
                                pitch=rotation.pitch,yaw=rotation.yaw)


def reference():
    """预览沿街体量与平面参照。只核验六栋样例楼，河带为取景示意。"""
    global base_actor
    require(active_map() == target and not level.is_in_play_in_editor(), "当前世界不是测试地图")
    original = current_actors()
    previous = sum(tag in list(map(str,a.get_editor_property("tags"))) or
                   a.get_actor_label().startswith(("PCG ","Road batch ","east-b","west-b","Entry east-",
                                                   "Entry west-","Height ","Mark ","Walk ")) or
                   a.get_actor_label() in ("Street","Bank","Base","East","West","Public way 6m","Protected shop site")
                   for a in original)
    instances = sum(c.get_instance_count() for a in original
                    for c in a.get_components_by_class(ue.InstancedStaticMeshComponent))
    result.update(initialPreviewActors=previous,initialInstances=instances,
                  initialStaticMeshActors=sum(a.get_class().get_name()=="StaticMeshActor" for a in original))
    require(not previous and not instances, "当前已有预览，停止重复放置")
    base_actor = box_actor("Base", [5400, 600, -15], [150000, 150000, 4], (.51, .55, .53))
    base_actor.get_component_by_class(ue.StaticMeshComponent).set_mobility(ue.ComponentMobility.MOVABLE)
    box_actor("Street", [5400, -800, -10], [15000, 800, 10], (.08, .11, .14), road_actors)
    for index, y in enumerate((-1400, -200)):
        box_actor(f"Walk {index}", [5400, y, -7.5], [15000, 400, 15], (.65, .62, .56), road_actors)
    for i in range(25):
        box_actor(f"Mark {i}", [-1800+600*i, -800, -4], [270, 12, 2], (.95, .86, .53), road_actors)
    box_actor("Bank", [5400, 6400, -17], [30000, 6800, 10], (.075, .35, .43))
    box_actor("Public way 6m", [5700, 1400, -15], [600, 2800, 10], (.91, .6, .23))
    box_actor("West", [3600, 1400, -15], [3600, 2800, 10], (.41, .52, .37))
    box_actor("East", [8400, 1400, -15], [4800, 2800, 10], (.53, .68, .47))
    box_actor("Protected shop site", [900, 1400, -15], [1800, 2800, 10], (.67, .37, .23))


def draw_roads(parts, staged):
    """道路复用单位立方和固定三角柱，分颜色合批；只用实际注册实例的数量和包围盒回执。"""
    colors = dict(road=(.075,.095,.12), walk=(.68,.61,.51), curb=(.46,.45,.42), bike=(.65,.18,.11),
                  marking=(.98,.99,.95), center=(.99,.72,.12), fixture=(.06,.12,.15), red=(1,.02,.01))
    groups = {}
    for item in parts:
        groups.setdefault(item[1:3], []).append(item)
    low, high = [math.inf]*3, [-math.inf]*3
    total = wedges = 0
    for (role, wedge), items in groups.items():
        host = box_actor("Road batch " + role + (" triangle" if wedge else " box"),
                         [0,0,0], [100,100,100], colors[role], staged)
        if art:
            host.get_component_by_class(ue.StaticMeshComponent).set_material(0,art.street[role])
        transforms = []
        for _, _, _, (x,y,z), (w,d,h), yaw in items:
            p = ue.Vector(x, y, z+h/2)
            transforms.append(ue.Transform(p, ue.Rotator(yaw=yaw), ue.Vector(w/100,d/100,h/100)))
        count, lower, upper = ue.CityRoadPreviewLibrary.add_batch(host, transforms, wedge)
        require(count == len(items), f"{role} 批次不可见或数量错误")
        for i, (left, right) in enumerate(zip(lower.to_tuple(), upper.to_tuple())):
            require(-1300000 < left < right < 1300000, f"{role} 范围异常 {i} {left} {right}")
            low[i], high[i] = min(low[i], left), max(high[i], right)
        total += count
        if wedge:
            wedges += count
    return dict(roadCount=total, roadBatches=len(groups), roadTriangles=wedges,
                roadBoundsCm=[low, high] if total else None)


def draw_trees(points, staged, courtyard=False):
    """使用已回读的 PCG 输出点，仅以基础体块标示树干和树冠。"""
    if not points:
        return
    for name, shape, color, z, scale in (
            ("Trunks", "Cylinder", (.23,.11,.05), 140, (.27,.27,2.8)),
            ("Crowns", "Sphere", (.08,.34,.125), 382, (3.05,3.05,3.8))):
        if courtyard and name == "Crowns":
            color = (.19,.43,.105)
            scale = (4.4,4.4,4.15)
        host = box_actor(("PCG Courtyard " if courtyard else "PCG ") + name, [0,0,0], [100,100,100], color, staged)
        mesh = host.get_component_by_class(ue.StaticMeshComponent)
        unit = ue.load_asset("/Engine/BasicShapes/" + shape)
        require(unit and mesh.set_static_mesh(unit), "行道树基础图元不可用")
        transforms = [ue.Transform(ue.Vector(p.x,p.y,p.z+z), ue.Rotator(), ue.Vector(*scale)) for p in points]
        count, low, high = ue.CityRoadPreviewLibrary.add_batch(host, transforms, False)
        require(count == len(points) and high.z > low.z, "行道树实例回读失败")


def draw_ground(tiles, frames, staged):
    palette = {1:(.37,.60,.29), 2:(.74,.68,.57), 3:(.64,.59,.51),
               4:(.96,.92,.77), 5:(.87,.77,.58), 6:(.24,.26,.22)}
    groups = {}
    for tile, frame in zip(tiles, frames):
        groups.setdefault(tile[1:3], []).append(frame)
    for (tone, wedge), batch in groups.items():
        for offset in range(0,len(batch),8000):
            chunk = batch[offset:offset+8000]
            actor = box_actor("PCG Ground "+str(tone), [0,0,0], [100,100,100], palette[tone], staged)
            actual, _, _ = ue.CityRoadPreviewLibrary.add_batch(actor, chunk, wedge)
            require(actual == len(chunk), "地面批次回读错误")


def start_district(data, expires):
    """仅用不可见临时宿主调度 PCG 图。无论成功还是失败均释放，不影响当前预览。"""
    require(active_map() == target and not level.is_in_play_in_editor(), "当前不能调度片区图")
    x0,y0,x1,y1 = data["boundsCm"]
    selected = actors.get_selected_level_actors()
    host = box_actor("PCG District", [0,0,0], [100,100,100], (.1,.3,.1))
    try:
        host.get_component_by_class(ue.StaticMeshComponent).set_visibility(False)
        actors.set_selected_level_actors(selected)
        task = ue.CityDistrictPcg.begin_district(host,ue.Vector(x0,y0,0),ue.Vector(x1,y1,0),data["cols"],data["rows"])
        require(task >= 0, "片区图未成功调度")
    except Exception as exc:
        actors.destroy_actor(host)
        raise RuntimeError(str(exc)) from exc

    def finish():
        waiting = False
        try:
            require(active_map() == target and time.time() < expires, "片区任务过期或地图已切换")
            count, endpoints = ue.CityDistrictPcg.read_district(host)
            waiting = count == -2
            if waiting:
                return None
            require(count > 0 and 2*count == len(endpoints), "片区图没有返回道路中心线")
            return verify_district(data,task,[v.to_tuple() for v in endpoints])
        except Exception as exc:
            raise RuntimeError(str(exc)) from exc
        finally:
            if not waiting and ue.SystemLibrary.is_valid(host):
                actors.destroy_actor(host)
    return finish


def start_details(boxes, parts, options, expires, frontage=(), tiles=(), courtyard=()):
    """行道树与沿街建筑独立调度，全部 PCG 图及实例回读成功后再替换旧场景。"""
    spacing, seed = options or (None, None)
    candidates = tree_candidates(parts, boxes, frontage) if options else []
    stats = dict(pcgCount=0, pcgCandidates=len(candidates), pcgSeed=seed, pcgSpacingCm=spacing,
                 pcgNode=None, pcgTaskId=None, pcgDigest=None, frontageGroundCount=0, courtyardTreeCount=0,
                 **empty_frontage())
    pending = []

    def placeholder(label):
        host = box_actor(label, [0,0,0], [100,100,100], (.1,.3,.1), pending)
        host.get_component_by_class(ue.StaticMeshComponent).set_visibility(False)
        return host

    def discard():
        valid = [a for a in pending if ue.SystemLibrary.is_valid(a)]
        if valid:
            actors.destroy_actors(valid)

    tree = buildings = ground = yard = None
    try:
        if candidates:
            tree = placeholder("PCG Street Trees")
            task = ue.CityTreePcgLibrary.begin_trees(tree, [ue.Vector(*v) for v in candidates], spacing, seed)
            require(task >= 0, "引擎未启动行道树 PCG 图")
            stats.update(pcgTaskId=task, pcgNode="CreatePoints → SelfPruning")
        if courtyard:
            yard = placeholder("PCG Courtyard")
            task = ue.CityTreePcgLibrary.begin_trees(yard,[ue.Vector(*v) for v in courtyard],1250,seed ^ 179)
            require(task >= 0, "院内树 PCG 图未启动")
            stats.update(courtyardTaskId=task,courtyardCandidates=len(courtyard))
        if frontage:
            buildings = placeholder("PCG Frontage Buildings")
            frames = [ue.Transform(ue.Vector(*row["center"]), ue.Rotator(yaw=row["yaw"]), ue.Vector(*row["size"]))
                      for row in frontage]
            styles = []
            if any("style" in row for row in frontage):
                for row in frontage:
                    style = ue.CityFrontageStyle()
                    for name,value in row.get("style",{}).items():
                        setattr(style,name,value)
                    styles.append(style)
            if art:
                task,expected = art.begin(buildings,frames,frontage,styles)
            else:
                task = ue.CityFrontagePcg.begin_frontage(buildings, frames, [row["seed"] for row in frontage], styles, False)
            require(task >= 0, "引擎未启动临街建筑 PCG 图")
            stats.update(frontageTaskId=task, frontageNode="CreatePoints → CityFrontage")
        if tiles:
            ground = placeholder("PCG Ground")
            frames = [ue.Transform(ue.Vector(*p),ue.Rotator(yaw=yaw),ue.Vector(w/100,d/100,1))
                      for _,_,_,p,w,d,yaw in tiles]
            task = ue.CityFrontagePcg.begin_frontage(ground,frames,[r[1] for r in tiles],[],True)
            require(task >= 0, "地面 PCG 图未启动")
    except Exception as exc:
        discard()
        raise RuntimeError(str(exc)) from exc

    points = None

    def finish():
        nonlocal points
        try:
            require(active_map() == target and time.time() < expires, "PCG 任务已过期或地图已变更")
            if tree and points is None:
                count, found = ue.CityTreePcgLibrary.read_trees(tree)
                if count == -2:
                    return None
                require(0 < count == len(found) <= min(8000,len(candidates)), "PCG 输出点数或类型异常")
                allowed = {tuple(round(n, 3) for n in p) for p in candidates}
                locations = [tuple(round(n, 3) for n in p.to_tuple()) for p in found]
                require(len(set(locations)) == count and set(locations) <= allowed, "PCG 输出点不属于人行道")
                digest = hashlib.sha256(json.dumps(locations).encode()).hexdigest()[:16]
                stats.update(pcgCount=count, pcgDigest=digest)
                points = found
            if yard:
                count, yard_points = ue.CityTreePcgLibrary.read_trees(yard)
                if count == -2:
                    return None
                allowed = {tuple(round(n, 3) for n in p) for p in courtyard}
                positions = {tuple(round(n, 3) for n in p.to_tuple()) for p in yard_points}
                require(0 < count == len(positions) <= len(courtyard) and positions <= allowed, "院内树回读不符")
                stats.update(courtyardTreeCount=count)
            if ground:
                count, surfaces = ue.CityFrontagePcg.read_ground(ground)
                if count == -2:
                    return None
                require(count == len(tiles), "PCG 地面分片回读异常")
            if buildings:
                count,pieces,batches,digest,low,high,roles,entries,services,keys,frames,author_bounds = ue.CityFrontagePcg.read_frontage(buildings)
                if count == -2:
                    return None
                require(count == len(frontage) and 0 < batches <= pieces and pieces >= count, "建筑实例回读数量异常")
                bounds = [list(low.to_tuple()), list(high.to_tuple())]
                for row in frontage:
                    if "author" in row:
                        # 退台、缺角和挑出件只按本栋真实模型的逐件边界核对。
                        continue
                    x,y,z = row["center"]
                    w,d,n = row["size"]
                    tx,ty = map(abs,row["tangent"])
                    hx,hy = (tx*w+ty*d)/2,(ty*w+tx*d)/2
                    require(low.x <= x-hx+1 and low.y <= y-hy+1 and low.z <= z+1
                            and high.x >= x+hx-1 and high.y >= y+hy-1 and high.z >= z+n*330-1,
                            "PCG 构件没有覆盖规划范围")
                stats.update(frontageCount=count, frontageInstances=pieces, frontageBatches=batches,
                             frontageBoundsCm=bounds, frontageDigest=digest)
                measured=[(f.translation.to_tuple(),[v*100 for v in f.scale3d.to_tuple()],f.rotation.rotator().yaw)
                          for f in frames]
                stats.update(detail_readback(frontage,list(roles),[v.to_tuple() for v in entries],
                                             [v.to_tuple() for v in services],keys,measured,
                                             [list(v.to_tuple()) for v in author_bounds]))
                if art:
                    stats.update(art.inspect(buildings,expected))
            if ground:
                draw_ground(tiles, surfaces, pending)
                stats["frontageGroundCount"] = len({part[0] for part in tiles})
            if yard:
                draw_trees(yard_points,pending,courtyard=True)
            return preview(boxes,parts,pending,points,stats,next((b for b in frontage if b.get("focus")),None))
        except Exception as exc:
            discard()
            raise RuntimeError(str(exc)) from exc
    return finish


def preview(boxes, roads=None, detail_hosts=(), tree_points=None, detail_stats=None,focus=None):
    """收到完整的、已通过校验的方案后，再更换本次会话创建的临时对象。"""
    require(active_map() == target and not level.is_in_play_in_editor(), "当前世界不是测试地图")
    global road_bounds, building_bounds
    staged, staged_roads = [], []
    try:
        measured = draw(boxes, staged)
        if roads is not None:
            stats = draw_roads(roads, staged_roads)
            staged_roads.extend(detail_hosts)
            if tree_points:
                draw_trees(tree_points, staged_roads)
            stats.update(detail_stats or dict(pcgCount=0, pcgCandidates=0, pcgNode=None,
                                              pcgSeed=None, pcgSpacingCm=None, pcgTaskId=None, pcgDigest=None,
                                              frontageGroundCount=0, courtyardTreeCount=0, **empty_frontage()))
        retired = temporary + (road_actors if roads is not None else [])
        previous = [a for a in retired if ue.SystemLibrary.is_valid(a)]
        if previous:
            require(actors.destroy_actors(previous), "旧预览清理失败")
    except Exception as exc:
        if staged or staged_roads:
            actors.destroy_actors(staged + staged_roads)
        raise RuntimeError(str(exc)) from exc
    temporary[:] = staged
    actors.set_selected_level_actors([])
    if roads is not None:
        road_actors[:] = staged_roads
        road_bounds = stats["roadBoundsCm"]
        # 分地撤楼后仍以完整街坊取景，避免切换到更窄的道路视野裁掉边角。
        building_bounds = stats["frontageBoundsCm"] or (road_bounds if stats["frontageGroundCount"] else None)
        # 自动同步只扩展承接地面，保留用户当前相机。对焦由显式 focusBuildingId 触发。
        frame_view(focus,move_camera=bool(focus))
        if focus:
            stats["focusBuildingId"]=focus["id"]
            stats["focusView"]=focus["focusView"]
            if "focusFloor" in focus:
                stats["focusFloor"]=focus["focusFloor"]
        return measured, stats
    return measured


def draw(boxes, staged):
    measured = []
    for i, box in enumerate(boxes):
        x, y, z = box["positionCm"]
        size = box["sizeCm"]
        actor = box_actor(box["id"], [x, y, z + size[2]/2], size,
                          ((.82, .76, .62), (.54, .68, .73))[i % 2], staged)
        center, extent = actor.get_actor_bounds(False)
        actual = [center.x, center.y, center.z - extent.z]
        dimensions = [2*extent.x, 2*extent.y, 2*extent.z]
        error = max(abs(l-r) for l, r in zip(actual+dimensions, box["positionCm"]+size))
        require(error < .01 and actor.get_actor_label() == box["id"], "标识或几何回读不符")
        require(not actor.get_actor_enable_collision(), "临时体量有碰撞")
        measured.append(dict(id=box["id"], positionCm=actual, sizeCm=dimensions, errorCm=error))
        # 入口色标和楼层线只解释协议尺寸，不代表实际门窗或楼板。
        if len(boxes) > 20:
            continue
        dx, dy, dz = box["door"]
        door_h = min(270, box["first"]*.85)
        box_actor("Entry " + box["id"], [dx, dy-3, dz+door_h/2],
                  [min(155, size[0]*.6), 5, door_h], (.08, .20, .24), staged)
        if box["levels"] <= 8 and box["upper"] > 10:
            for floor in range(box["levels"]-1):
                h = box["first"] + floor*box["upper"]
                box_actor(f"Height {floor} {box['id']}", [dx, dy-2, h],
                          [size[0]-22, 3, 9], (.27, .32, .33), staged)
    return measured


def verify_target():
    current = level_follow.current()
    require(current["package"] == target and not current["canSync"], "绑定错图或误开旧同步")
    require(not editor.menu.is_new_map(viewport.get_editor_world()), "错图保护失效")
    require(not any(a.get_class().get_name() == "BP_NewMapLayoutExecutor_C" for a in current_actors()),
            "独立测试地图混入旧执行器")
    try:
        editor.menu.queue("preview", {"components": validate(fixture(), sample)})
    except RuntimeError as exc:
        require("NewMap" in str(exc), "未触发原有错图保护")
        result.update(legacyRejected=str(exc), executors=0, blueprintReceipt=False, binding=current)
    else:
        raise RuntimeError("旧预览通道未拒绝新地图")
    require(not ll.COMMAND.exists() and not ll.RECEIPT.exists() and not ll.SCENE.exists(), "旧通道出现意外写入")


def read_xy(x, y):
    point = ue.Vector(x, y, 0)
    return point.x, point.y


def verify_bridge():
    """另用私有目录实测发件、回读、拒绝、替换和清空，不对正在使用的网页发布心跳。"""
    directory = folder / ("BridgeTest-" + uuid.uuid4().hex)
    global pcg_test
    channel = Display(directory, sample, preview, ll.atomic, read_xy, preview, start_details, start_details, start_district, bool(art))
    path = directory / "preview.json"
    response = directory / "receipt.json"
    template = dict(session=channel.session, mapName=MAP_NAME, revision=12, results=fixture())
    ll.atomic(path, dict(template, session=uuid.uuid4().hex, requestId=uuid.uuid4().hex))
    channel.poll(force=True)
    require(not response.exists(), "接受了旧会话")
    history = []

    def send(name, count, ok=True, omit=False, **fields):
        data = {**template, "requestId": uuid.uuid4().hex, **fields}
        if omit:
            data.pop("results")
        ll.atomic(path, data)
        channel.poll(force=True)
        reply = ll.read_json(response, {})
        require(reply.get("requestId") == data["requestId"] and reply["session"] == channel.session
                and reply["ok"] == ok and reply["buildingCount"] == count, f"{name} 回执失败 {reply.get('message')}")
        found = [a.get_actor_label() for a in current_actors()
                 if a.get_actor_label().startswith(("east-b", "west-b"))]
        require(len(set(found)) == len(found) == count, f"{name} 场景数量与编号不符 {found}")
        history.append(dict(case=name, count=count, roads=reply["roadCount"], ok=ok, message=reply["message"]))
        return reply

    send("east", 6)
    measured = channel.measured
    original = [a.get_path_name() for a in temporary]
    ll.atomic(path, ll.read_json(path, {}))
    channel.poll(force=True)
    require(original == [a.get_path_name() for a in temporary], "相同请求重复装配")
    line = dict(pointsCm=[[0, -800], [2000, -800], [2600, 0]], atCm=2250, pointCm=[2150, -600])
    reply = send("survey", 6, omit=True, survey=line)
    require(reply["survey"]["pointCm"] == line["pointCm"] and reply["survey"]["errorCm"] == 0, "测线回读错误")
    result.update(survey=reply["survey"], surveyMs=reply["surveyMs"])
    send("badSurvey", 6, False, results={}, survey=dict(line, pointCm=[2150.02, -600]))
    send("noPayload", 6, False, omit=True)
    send("wrongMap", 6, False, mapName="Other")
    send("stale", 6, False, revision=11)
    send("expired", 6, False, expires=time.time()-1)
    invalid = json.loads(json.dumps(fixture()))
    invalid["zone-east"]["generated"][0]["footprintCm"][0][0] = 5500
    send("encroachPassage", 6, False, results=invalid)
    require(original == [a.get_path_name() for a in temporary], "失败请求污染旧预览")
    west = next(a for a in sample["project"]["areas"] if a["id"] == "zone-west")
    rules = dict(sample["project"]["rules"][0], floors=3)
    west_result = dict(areaId="zone-west", through="building", rules=rules, **kernel._solve_py(west, rules, "building"))
    send("eastWest", 10, revision=13, results={**fixture(), "zone-west": west_result})
    require(channel.measured[6]["sizeCm"][2] == 1080, "西段三层高度不正确")
    parcel = dict(areaId="zone-west", through="parcel", rules=rules, **kernel._solve_py(west, rules, "parcel"))
    send("parcelOnly", 0, revision=14, results={"zone-west": parcel})
    send("west", 4, revision=15, results={"zone-west": west_result})
    send("clear", 0, revision=16, results={})
    send("restoreEast", 6, revision=17)
    import street_network
    rules = dict(version=1, network=True, trafficSide="right", markingStyle={"arrow":{"enabled":True}},
                 roads=[dict(id="main", a=[0,-800,0], b=[10800,-800,0], walkCm=400),
                        dict(id="side", a=[3100,-800,0], b=[3100,-5500,0], bikeCm=120),
                        dict(id="curve", a=[8000,-800,0], b=[10000,-5500,0], c1=[8000,-2800,0], c2=[9300,-3700,0])])
    parts = street_network.solve(rules, [])["components"]
    initial = list(road_actors)
    actual = send("roads", 6, revision=18, roadComponents=parts)
    require(actual["roadCount"] == len(parts) and 0 < actual["roadBatches"] < len(parts)
            and actual["roadTriangles"] > 0 and not any(ue.SystemLibrary.is_valid(a) for a in initial),
            "道路未合批、回读失败或初始参考道路未清理")
    prior = [a.get_path_name() for a in road_actors]
    send("badRoad", 6, False, revision=19, results={}, roadComponents=[dict(parts[0], sizeCm=[0,80,10])])
    send("buildingClear", 0, revision=19, results={})
    require(prior == [a.get_path_name() for a in road_actors], "错误请求或单独建筑消息改动了道路")
    cleared = send("roadClear", 6, revision=20, roadComponents=[])
    require(not cleared["roadCount"] and not road_actors, "道路未清空")
    send("restoreRoads", 6, revision=21, roadComponents=parts)
    result.update(roadReadback=channel.road_stats)
    pcg_test = verify_trees(channel, parts)
    require(channel.measured == measured, "东段重新显示后几何发生变化")
    result.update(bridgeChecks=history, oldSessionIgnored=True, repeatedRequestUnchanged=True)
    return measured


def verify_trees(channel, parts):
    """跨帧复核原生 PCG 疏密调整、种子重现、关闭、拒绝和重建。"""
    checks = []
    for i, (spacing, seed) in enumerate([(1000,19), (2000,19), (1000,27), (0,19), (1000,19)]):
        packet = dict(requestId=uuid.uuid4().hex, session=channel.session, mapName=MAP_NAME, revision=22+i,
                      results=fixture(), roadComponents=parts)
        if spacing:
            packet["pcg"] = dict(enabled=True, spacingCm=spacing, seed=seed)
        ll.atomic(channel.directory / "preview.json", packet)
        channel.poll(force=True)
        while channel.job:
            yield
            channel.poll(force=True)
        reply = ll.read_json(channel.directory / "receipt.json", {})
        require(reply.get("requestId") == packet["requestId"] and reply["ok"], f"PCG 失败 {reply.get('message')}")
        require(reply["roadCount"] == len(parts) and reply["buildingCount"] == 6, "PCG 影响路网或楼体")
        if spacing:
            require(0 < reply["pcgCount"] < reply["pcgCandidates"] and reply["pcgTaskId"] >= 0,
                    "PCG 未筛选点位")
        else:
            require(not reply["pcgCount"] and not any(a.get_actor_label().startswith("PCG ") for a in road_actors),
                    "关闭 PCG 后临时树未清除")
        checks.append({k:v for k,v in reply.items() if k.startswith("pcg")})
        result["pcgChecks"] = checks
    require(checks[0]["pcgCount"] > checks[1]["pcgCount"], "增加树距未使样例点位减少")
    require(checks[0]["pcgDigest"] != checks[2]["pcgDigest"] and checks[0]["pcgDigest"] == checks[-1]["pcgDigest"],
            "PCG 种子重建不一致")
    yield from verify_frontage(channel)
    yield from verify_details(channel)
    if project.parent.name in ("CityPhase7UE","CityPhase7ArtUE"):
        yield from verify_studio(channel)
    if art:
        yield from verify_modules(channel)
    yield from verify_district_graph(channel)
    frame_view()
    channel.signal(False)


def verify_frontage(channel):
    """真实四街坊试排，校验异步图、关树、单栋改层、拒绝错误、清空和确定性重建。"""
    source = ll.read_json(folder / "phase3-packet.json", {})
    rows = source["frontageBuildings"]
    require(rows and len(set(r["blockId"] for r in rows)) == 4, "测试街坊数量异常")
    changed = [dict(rows[0], floors=12, heightCm=3960), *rows[1:]]
    invalid = [dict(rows[0], floors=0), *rows[1:]]
    checks = []
    for i, (name, payload, trees) in enumerate([("both", rows, True), ("noTrees", rows, False),
                                               ("edited", changed, False), ("invalid", invalid, False),
                                               ("clear", [], True), ("restore", rows, True)]):
        packet = dict(source, requestId=uuid.uuid4().hex, session=channel.session, mapName=MAP_NAME, revision=30+i,
                      expires=time.time()+10, results=fixture(), frontageBuildings=payload, pcg=dict(source["pcg"],enabled=trees))
        started_at = time.monotonic()
        previous = [a.get_path_name() for a in road_actors]
        ll.atomic(channel.directory / "preview.json", packet)
        channel.poll(force=True)
        while channel.job:
            yield
            channel.poll(force=True)
        reply = ll.read_json(channel.directory / "receipt.json", {})
        require(reply.get("requestId") == packet["requestId"] and reply["ok"] == (name != "invalid"),
                f"建筑 PCG {name} 失败 {reply.get('message')}")
        require(reply["roadCount"] == len(source["roadComponents"]) and reply["buildingCount"] == 6, "旧内容数量有误")
        require(reply["frontageCount"] == len(payload) and bool(reply["pcgCount"]) == trees, "建筑或行道树回读错误")
        require(reply["frontageGroundCount"] == len(packet["frontageGround"]) > 0, "地面回读错误")
        require(bool(reply["courtyardTreeCount"]) == trees, "院内树开关未生效")
        if name == "invalid":
            require(previous == [a.get_path_name() for a in road_actors], "无效投送影响已显示方案")
        if payload:
            require(reply["frontageTaskId"] >= 0 and reply["frontageInstances"] > len(payload)
                    and reply["frontageBatches"] > 0, "未生成实际建筑实例")
        else:
            require(all(reply[k] == v for k,v in empty_frontage().items()), "清空后仍有建筑残留")
        check = {k:v for k,v in reply.items() if k.startswith(("pcg","frontage","courtyard")) or k in ("buildingCount","roadCount")}
        checks.append(dict(check, case=name, seconds=round(time.monotonic()-started_at, 4)))
        result["frontageChecks"] = checks
        if name in ("clear","restore"):
            frame_view()
            path = folder / (("CityParcels-" if name=="clear" else "CityFrontage-") + str(time.time_ns()) + ".png")
            resume = time.monotonic()+1.2
            while time.monotonic() < resume:
                yield
            task = ue.AutomationLibrary.take_high_res_screenshot(1440,810,str(path))
            while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):
                yield
            result["parcelScreenshot" if name=="clear" else "frontageScreenshot"] = str(path)
    hashes = [k["frontageDigest"] for k in checks]
    require(hashes[0] == hashes[1] == hashes[5] and hashes[2] == hashes[3] != hashes[0], "建筑重建不一致")
    require(checks[2]["frontageBoundsCm"][1][2] >= 3959, "单栋增高结果不符")


def verify_details(channel):
    """将真实街坊的精修参数投入图。验证关廊、还原、几何拒绝和两次实景取景。"""
    source = ll.read_json(folder / "phase5-packet.json", {})
    rows = source["frontageBuildings"]
    opened = next(i for i,r in enumerate(rows) if r["detail"]["corridor"])
    closed = list(rows)
    closed[opened] = dict(rows[opened],detail=dict(rows[opened]["detail"],corridor=False))
    wrong = list(rows)
    wrong[opened] = dict(rows[opened],detail=dict(rows[opened]["detail"],serviceDoorCm=[0,0,0]))
    checks = []
    for case,buildings in (("open",rows),("close",closed),("bad",wrong),("restore",rows)):
        request = dict(source,requestId=uuid.uuid4().hex,session=channel.session,mapName=MAP_NAME,
                       revision=35,expires=time.time()+10,results=fixture(),frontageBuildings=buildings)
        t0 = time.monotonic()
        ll.atomic(channel.directory / "preview.json",request)
        channel.poll(force=True)
        while channel.job:
            yield
            channel.poll(force=True)
        answer = ll.read_json(channel.directory / "receipt.json", {})
        require(answer.get("requestId")==request["requestId"] and answer.get("ok")== (case!="bad"),
                f"精修装配 {case} 失败 {answer.get('message')}")
        details = answer["detailReadback"]
        require(len(details)==answer["detailCount"]==len(rows)==answer["frontageCount"] and
                answer["joinedRoofCount"]==2 and answer["p1Count"]==answer["fallbackCount"]==1 and
                answer["serviceDoorCount"]==len(rows)-1 and sum(d["instances"] for d in details)==answer["frontageInstances"],
                "精修楼栋、实例、合顶、门或白模数错误")
        require([d["id"] for d in details if d["corridor"]]==
                ([rows[opened]["id"]] if case in ("open","restore") else []), "穿廊开关未生效")
        fields = ("detailCount","serviceDoorCount","fallbackCount","joinedRoofCount","p1Count",
                  "frontageDigest","frontageTaskId","frontageInstances","frontageNode")
        checks.append(dict({k:answer[k] for k in fields},case=case,seconds=round(time.monotonic()-t0,4)))
        result["detailChecks"] = checks
    digests = [v["frontageDigest"] for v in checks]
    require(digests[0]==digests[3]!=digests[1]==digests[2],"穿廊开关、拒绝或重建不一致")
    require(checks[1]["frontageTaskId"]==checks[2]["frontageTaskId"],"拒绝请求启动了新图")
    result["detailReadback"] = details
    for title,eye,focus in (("Detail",(-460,-21150,2480),(410,-16100,625)),
                            ("Corridor",(765,-18360,305),(952,-15800,379))):
        camera = ue.Vector(*eye)
        viewport.set_level_viewport_camera_info(camera,ue.MathLibrary.find_look_at_rotation(camera,ue.Vector(*focus)))
        path = folder / ("City"+title+"-"+str(time.time_ns())+".png")
        resume = time.monotonic()+1.2
        while time.monotonic()<resume:
            yield
        task = ue.AutomationLibrary.take_high_res_screenshot(1440,810,str(path))
        while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):
            yield
        result[title.lower()+"Screenshot"] = str(path)


def verify_studio(channel):
    """实测单栋工作室。拒绝入侵通道的单品和无效焦点，核对转向、回退及不同楼栋的朝向。"""
    from copy import deepcopy
    from CityPlanning.refinement import verify_detail
    source = ll.read_json(folder / "phase7-packet.json",{})
    rows = source["frontageBuildings"]
    chosen = next(r for r in rows if r["detail"].get("studio",{}).get("sign")=="awning")
    checks = []
    for case in ("initial","turn","blocked","staleFocus","restore"):
        request = dict(deepcopy(source),requestId=uuid.uuid4().hex,session=channel.session,mapName=MAP_NAME,
                       revision=35,expires=time.time()+10,results=fixture(),focusBuildingId=chosen["id"])
        selected=next(r for r in request["frontageBuildings"] if r["id"]==chosen["id"])
        prop=next(p for p in selected["detail"]["studio"]["props"] if p["kind"]=="table")
        if case=="turn":
            prop.update(turn=1,x=72)
        elif case=="blocked":
            prop.update(x=35)
        elif case=="staleFocus":
            request.update(focusBuildingId="invalid")
        previous = [a.get_path_name() for a in road_actors]
        t0 = time.monotonic()
        ll.atomic(channel.directory / "preview.json",request)
        channel.poll(force=True)
        while channel.job:
            yield
            channel.poll(force=True)
        answer = ll.read_json(channel.directory / "receipt.json",{})
        accepted=case not in ("blocked","staleFocus")
        require(answer.get("requestId")==request["requestId"] and answer.get("ok")==accepted,
                f"工作室 {case} 装配异常 {answer.get('message')}")
        if accepted:
            verify_detail(answer,request["frontageBuildings"])
        else:
            require(previous==[a.get_path_name() for a in road_actors],"拒绝请求改变了场景")
        found=[d for d in answer["detailReadback"] if "studio" in d]
        total=sum(len(d["studioMeasured"]) for d in found)
        require(len(found)==answer["studioCount"]==4 and total==10 and answer["focusBuildingId"]==chosen["id"],
                "工作室单品、楼栋数或焦点不符")
        fields=("frontageCount","frontageInstances","frontageDigest","studioCount","frontageTaskId",
                "frontageNode","focusBuildingId","pcgCount","roadCount")
        checks.append(dict({k:answer[k] for k in fields},case=case,accepted=accepted,props=total,
                           seconds=round(time.monotonic()-t0,4)))
        result["studioChecks"]=checks
    hashes=[r["frontageDigest"] for r in checks]
    require(hashes[0]==hashes[4]!=hashes[1]==hashes[2]==hashes[3],"单品变更、拒绝或重建指纹有误")
    result.update(studioReadback=found,studioCamera=result["camera"])
    require(answer.get("focusView")=="facade","默认临街视角未生效")
    for title,eye,focus in (("Studio",None,None),("Shopfront",(930,-19350,450),(1100,-16400,684)),
                            ("Interior",None,None),("Roof",None,None)):
        if eye:
            camera=ue.Vector(*eye)
            viewport.set_level_viewport_camera_info(camera,ue.MathLibrary.find_look_at_rotation(camera,ue.Vector(*focus)))
        if title in ("Interior","Roof"):
            view=title.lower()
            request=dict(source,requestId=uuid.uuid4().hex,session=channel.session,mapName=MAP_NAME,revision=35,
                         expires=time.time()+10,results=fixture(),focusBuildingId=chosen["id"],focusView=view)
            if view=="interior":
                request["focusFloor"]=2
            ll.atomic(channel.directory / "preview.json",request)
            channel.poll(force=True)
            while channel.job:
                yield
                channel.poll(force=True)
            response=ll.read_json(channel.directory / "receipt.json",{})
            require(response.get("requestId")==request["requestId"] and response.get("ok") and
                    response.get("focusView")==view and response.get("focusFloor")==request.get("focusFloor")
                    and response.get("frontageDigest")==hashes[0],"近景视角切换失败或修改了几何")
            result[view+"Camera"]=result["camera"]
        path=folder/("City"+title+"-"+str(time.time_ns())+".png")
        resume=time.monotonic()+1.2
        while time.monotonic()<resume:
            yield
        task=ue.AutomationLibrary.take_high_res_screenshot(1440,810,str(path))
        while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):
            yield
        result[title.lower()+"Screenshot"]=str(path)


def verify_modules(channel):
    """核对真实四面构件、每格材质、门位保护、自动同步时的镜头与失败保留。"""
    from copy import deepcopy
    from CityPlanning.refinement import verify_detail
    source = ll.read_json(folder / "phase7-modules.json",{})
    checks = []

    def read_camera():
        eye,rot=viewport.get_level_viewport_camera_info()[-2:]
        return list(eye.to_tuple())+[rot.pitch,rot.yaw,rot.roll]

    def capture(name):
        while ue.CityFrontagePcg.pending_preview_assets()>0:
            yield
        path=folder/("City"+name+"-"+str(time.time_ns())+".png")
        resume=time.monotonic()+1.8
        while time.monotonic()<resume:
            yield
        task=ue.AutomationLibrary.take_high_res_screenshot(1440,810,str(path))
        while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):
            yield
        result[name[0].lower()+name[1:]+"Screenshot"]=str(path)

    for case in ("focus","change","invalid","restore"):
        request = dict(deepcopy(source),requestId=uuid.uuid4().hex,session=channel.session,mapName=MAP_NAME,
                       revision=35,expires=time.time()+25,results=fixture())
        chosen=next(r for r in request["frontageBuildings"] if r["detail"].get("modules",{}).get("overrides"))
        changes=chosen["detail"]["modules"]["overrides"]
        if case=="focus":
            request["focusBuildingId"]=chosen["id"]
        elif case=="change":
            changes["front/f2/b1"]="solid"
        elif case=="invalid":
            changes["front/f1/b3"]="solid"
        previous = [a.get_path_name() for a in road_actors]
        camera = read_camera()
        t0 = time.monotonic()
        ll.atomic(channel.directory / "preview.json",request)
        channel.poll(force=True)
        while channel.job:
            yield
            channel.poll(force=True)
        answer = ll.read_json(channel.directory / "receipt.json",{})
        require(answer.get("requestId")==request["requestId"] and answer.get("ok")== (case!="invalid"),
                f"模块构建 {case} 装配异常 {answer.get('message')}")
        drift = math.dist(read_camera(),camera)
        require((drift<.1) == (case!="focus"),"自动同步改变镜头，或显式对焦无效")
        if case=="invalid":
            require(previous==[a.get_path_name() for a in road_actors],"错误构件替换了旧预览")
        else:
            verify_detail(answer,request["frontageBuildings"])
        rows = [r for r in answer["detailReadback"] if "moduleDigest" in r]
        require(len(rows)+1==answer["detailCount"] and answer["fallbackCount"]==1 and
                answer["moduleInstances"]>answer["moduleCount"]>1000,"四面模块或保留楼数量异常")
        require({"MI_CE_Surface","MI_CE_Profile","M_CE_Glass"}<=set(answer["artMaterials"])
                and {"T_FP_Brick_BC","T_FP_Stone_N","T_FP_Metal_ORM","T_FP_Concrete_BC"}<=set(answer["artTextures"])
                and answer["artInstances"]+answer["fallbackCount"]==answer["frontageInstances"],
                "原城市材质绑定不全")
        fields = ("frontageDigest","frontageInstances","frontageTaskId","frontageBatches","artMaterials",
                  "artMeshes","artInstances","artTextures","moduleCount","moduleInstances","moduleDigest","roadCount","pcgCount")
        checks.append(dict({k:answer[k] for k in fields},case=case,modularBuildings=len(rows),
                           cameraDelta=drift,seconds=round(time.monotonic()-t0,4)))
        result["moduleChecks"]=checks
        if case=="focus":
            result["moduleReadback"]=next(r for r in rows if r["id"]==chosen["id"])
            yield from capture("ModuleFacade")
            eye=ue.Vector(8570,-20080,1060)
            viewport.set_level_viewport_camera_info(eye,ue.MathLibrary.find_look_at_rotation(eye,ue.Vector(10300,-16600,690)))
            yield
        if case=="restore":
            yield from capture("ModuleStreet")
    for key in ("frontageDigest","moduleDigest","moduleInstances"):
        a,b,c,d=[r[key] for r in checks]
        require(a==d!=b==c,"立面换型、门位拒绝或还原未落到实际模型")


def verify_district_graph(channel):
    """真实图验证负坐标、半厘米进位以及前序街坊在试算过程中的保留。"""
    checks = []
    before = [(a.get_path_name(),a.get_actor_label()) for a in temporary+road_actors]
    for index, (box, cols, rows) in enumerate([
            ([-9200,-21200,20000,-3600],3,2), ([-5525,-12006,4100,-2403],2,3),
            ([-48000,-46000,48003,46007],10,10), ([-9200,-21200,20000,-3600],3,2)]):
        packet = dict(requestId=uuid.uuid4().hex, session=channel.session, mapName=MAP_NAME, revision=36+index,
                      expires=time.time()+10,district=dict(boundsCm=box, cols=cols, rows=rows))
        t0 = time.monotonic()
        ll.atomic(channel.directory / "preview.json", packet)
        channel.poll(force=True)
        while channel.grid_job:
            yield
            channel.poll(force=True)
        reply = ll.read_json(channel.directory / "receipt.json", {})
        require(reply.get("requestId") == packet["requestId"] and reply.get("ok"), f"片区 PCG 失败 {reply.get('message')}")
        lines = reply["districtLines"]
        require(len(lines) == cols+rows+2 and reply["districtTaskId"]>=0, "片区路数错误")
        if index == 0:
            require([a[1] for a,b in lines[:3]] == [-21200,-12400,-3600]
                    and [a[0] for a,b in lines[3:]] == [-9200,533,10267,20000], "片区模板坐标不符")
        if index == 1:
            require(lines[5][0][0] == -712, "负坐标半厘米进位失败")
        require(before == [(a.get_path_name(),a.get_actor_label()) for a in temporary+road_actors],
                "生成中心线修改了已有场景")
        checks.append(dict(params=packet["district"], lines=lines, task=reply["districtTaskId"],
                           node=reply["districtNode"], seconds=round(time.monotonic()-t0,4)))
        result["districtChecks"] = checks
    require(checks[0]["lines"] == checks[-1]["lines"], "重新生成片区线位不一致")
    from phase1_ue_fixture import packet as materialize
    payload = materialize(checks[0]["lines"])
    request = dict(payload,requestId=uuid.uuid4().hex,session=channel.session,mapName=MAP_NAME,
                   revision=40,expires=time.time()+10,results=fixture())
    t0 = time.monotonic()
    ll.atomic(channel.directory / "preview.json", request)
    channel.poll(force=True)
    while channel.job:
        yield
        channel.poll(force=True)
    actual = ll.read_json(channel.directory / "receipt.json", {})
    require(actual.get("requestId") == request["requestId"] and actual.get("ok"), f"片区回投失败 {actual.get('message')}")
    require(actual["roadCount"] == len(payload["roadComponents"]) and
            actual["frontageGroundCount"] == len(payload["frontageGround"]) and
            actual["frontageCount"] == len(payload["frontageBuildings"]) > 0 and
            actual["courtyardTreeCount"] > 0 and actual["pcgCount"] > 0, "片区实例计数异常")
    result["districtReadback"] = dict(channel.road_stats,seconds=round(time.monotonic()-t0,4),
                                      blocks=sum(t["kind"]=="block" for t in payload["frontageGround"]))
    require(result["districtReadback"]["blocks"] == 6, "实测街坊数量错误")


def listen():
    """只在当前编辑器世界存活期间接受河岸项目显式发来的临时显示请求。"""
    channel = Display(folder / "CityPreview", sample, preview, ll.atomic, read_xy, preview, start_details, start_details, start_district, bool(art))
    channel.previous = validate(fixture(), sample)
    channel.measured = preview(channel.previous)
    binding = level_follow.current()["scope"]

    def poll(_):
        try:
            if active_map() != target or level_follow.current()["scope"] != binding:
                ue.unregister_slate_post_tick_callback(callback)
                channel.signal(False)
                return
            if level.is_in_play_in_editor():
                if time.monotonic() >= channel.next_beat:
                    channel.signal(False)
                return
            channel.poll()
        except OSError:
            # Windows 对原子替换的短暂占用会在下一帧重试。
            return

    callback = ue.register_slate_post_tick_callback(poll)
    ue.register_python_shutdown_callback(lambda: channel.signal(False))
    channel.signal(True)
    return channel.measured


def on_tick(_):
    global step, requested, map_digest, screenshot, art
    try:
        require(time.monotonic() - started < (240 if project.parent.name=="CityPhase7ArtUE" else 90), f"超时 {step}")
        if not editor.menu or not editor.menu.registered:
            return
        if step == "open":
            require(not level.is_in_play_in_editor(), "当前正在播放")
            result["initialMap"] = active_map()
            if not umap.exists():
                create_test_map()
                result["created"] = True
            require(active_map() == target, "必须显式打开新测试地图")
            map_digest = hashlib.sha256(umap.read_bytes()).hexdigest()
            step = "wait"
            return
        require(active_map() == target, "已切换到其他地图")
        if step == "wait":
            if level_follow.current()["package"] != target:
                return
            verify_target()
            t0 = time.monotonic()
            if project.parent.name=="CityPhase7ArtUE":
                from phase1_ue_art import Art
                art=Art(viewport.get_editor_world())
            reference()
            measured = verify_bridge() if mode == "test" else listen()
            frame_view()
            result.update(measured=measured, setupAndChecksSeconds=round(time.monotonic()-t0, 4))
            requested = time.monotonic()
            step = "pcg" if mode == "test" else "view"
            return
        if step == "pcg":
            try:
                next(pcg_test)
            except StopIteration:
                requested = time.monotonic()
                step = "view"
            return
        if step == "view" and mode == "test":
            if time.monotonic()-requested < 3:
                return
            screenshot = ue.AutomationLibrary.take_high_res_screenshot(1440, 810, str(shot))
            step = "image"
            return
        if step == "image":
            if not shot.exists() or not shot.read_bytes().endswith(b"IEND\xaeB`\x82"):
                return
            result["screenshot"] = str(shot)
        require(map_digest == hashlib.sha256(umap.read_bytes()).hexdigest(), "预览修改了地图文件")
        result.update(status="PASS", mapPath=str(umap), previewSaved=False, mapSha256=map_digest,
                      elapsedSeconds=round(time.monotonic()-started, 3))
    except Exception:
        result.update(status="FAIL", error=traceback.format_exc())
    ue.unregister_slate_post_tick_callback(handle)
    ll.atomic(report, result)
    ue.log("CITY_PHASE1_UE " + result["status"])
    if mode == "test":
        ue.SystemLibrary.quit_editor()


handle = ue.register_slate_post_tick_callback(on_tick)
