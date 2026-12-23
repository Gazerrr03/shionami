"""NewMap PIE 可选水平路面反射。多个无碰撞薄片共享一张实时 HDR 纹理。"""
import math
import time
import traceback

import unreal as u
from live_layout_environment import require_new_map


TAG = "LiveLayoutPlanarReflection"
MATERIAL = "/Game/AI_layout/LiveEnvironment/M_LivePlanarFilm"
ASPHALT = "/Game/AI_layout/RainCrossing/Textures/T_Rain_Asphalt_"
WALK_MATERIAL = "/Game/AI_layout/LiveEnvironment/M_LiveWalkwayFilm"
SIDEWALK = "/Game/AI_layout/RainCrossing/Textures/T_Rain_Sidewalk_"
session = None


def _spawn(world, cls):
    """只在当前 PIE 世界创建固定类型的临时对象。"""
    before = set(u.GameplayStatics.get_all_actors_of_class(world, cls))
    u.SystemLibrary.execute_console_command(world, "summon " + cls.static_class().get_path_name(),
                                            u.GameplayStatics.get_player_controller(world, 0))
    actor, = [a for a in u.GameplayStatics.get_all_actors_of_class(world, cls) if a not in before]
    actor.set_editor_property("tags", [u.Name(TAG)])
    actor.set_actor_enable_collision(False)
    return actor


def clear(world):
    """停止更新、解绑渲染目标。PIE 已结束时仅丢弃引用。"""
    global session
    old, session = session, None
    if old and old.get("handle") is not None:
        u.unregister_slate_post_tick_callback(old["handle"])
    if not world:
        return
    require_new_map(world)
    for cls in (u.SceneCapture2D, u.StaticMeshActor):
        for actor in u.GameplayStatics.get_all_actors_of_class(world, cls):
            if actor.actor_has_tag(TAG):
                if cls == u.SceneCapture2D:
                    actor.get_component_by_class(u.SceneCaptureComponent2D).texture_target = None
                actor.destroy_actor()
    if old and old["world"] == world and old.get("rt"):
        u.RenderingLibrary.release_render_target2d(old["rt"])


def _update(s):
    """限频且仅在镜头变化时捕捉。相机在两个采样时刻之间转动时由材质重投影。"""
    now = time.perf_counter()
    if now < s["next"]:
        return
    world, spec = s["world"], s["spec"]
    camera = u.GameplayStatics.get_player_camera_manager(world, 0)
    pc = u.GameplayStatics.get_player_controller(world, 0)
    if not camera or not pc:
        return
    width, height = pc.get_viewport_size()
    if not width or not height:
        return
    pos, rot = camera.get_camera_location(), camera.get_camera_rotation()
    projection = (camera.get_fov_angle(), width, height)
    pose = (round(pos.x, 2), round(pos.y, 2), round(pos.z, 2),
            round(rot.pitch, 3), round(rot.yaw, 3), round(rot.roll, 3), projection)
    if pose == s.get("pose"):
        return
    cap = s["cap"]
    if projection != s.get("projection"):
        # 相机标称 FOV 和实际水平视角可能不同。视口中央与右边缘两条射线给出实际半角。
        edge = pc.deproject_screen_position_to_world(width, height*.5)
        center = pc.deproject_screen_position_to_world(width*.5, height*.5)
        if not edge or not center:
            return
        d, f = edge[1], center[1]
        half = math.acos(min(1., max(-1., d.x*f.x + d.y*f.y + d.z*f.z)))
        if not 0 < half < math.pi/2:
            return
        # 兼顾窄视口，给转动预留 6% 余量。
        s["tanX"] = math.tan(half) * max(1., height*spec["width"]/(width*spec["height"])) * 1.06
        cap.fov_angle = 2*math.degrees(math.atan(s["tanX"]))
        s["projection"] = projection
    mirror = u.Rotator(pitch=-rot.pitch, yaw=rot.yaw, roll=-rot.roll)
    location = u.Vector(pos.x, pos.y, 2*spec["planeZCm"]-pos.z)
    s["actor"].set_actor_location_and_rotation(location, mirror, False, True)
    scale = .5/s["tanX"]
    for name, axis, factor in (("CaptureF", mirror.get_forward_vector(), 1.),
                               ("CaptureX", mirror.get_right_vector(), scale),
                               ("CaptureY", mirror.get_up_vector(), scale*spec["width"]/spec["height"])):
        color = u.LinearColor(axis.x*factor, axis.y*factor, axis.z*factor, 0.)
        s["mat"].set_vector_parameter_value(name, color)
        if "walkMat" in s:
            s["walkMat"].set_vector_parameter_value(name, color)
    if "walkMat" in s:
        origin = u.LinearColor(location.x, location.y, location.z, 1.)
        s["walkMat"].set_vector_parameter_value("MirrorPos", origin)
    cap.capture_scene()
    s.update(next=now + 1./spec["maxHz"], pose=pose, count=s["count"] + 1)


def _tick(_):
    if not session:
        return
    world = u.get_editor_subsystem(u.UnrealEditorSubsystem).get_game_world()
    if not world or world != session["world"]:
        clear(None)
        return
    try:
        _update(session)
    except Exception:
        u.log_error(traceback.format_exc())
        clear(world)


def _sheets(s, layer, plane, assets, walkway=False):
    """每层独立材质参数，所有薄片只读同一镜像相机的输出。"""
    material, normal, orm = assets
    mat_key, list_key = ("walkMat", "walkSheets") if walkway else ("mat", "sheets")
    prefix = "Walk" if walkway else "Asphalt"
    s[list_key] = []
    for x, y, dx, dy in layer["rectsCm"]:
        actor = _spawn(s["world"], u.StaticMeshActor)
        mesh = actor.get_component_by_class(u.StaticMeshComponent)
        mesh.set_mobility(u.ComponentMobility.MOVABLE)
        mesh.set_static_mesh(plane)
        mesh.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        mesh.set_cast_shadow(False)
        mesh.set_hidden_in_scene_capture(True)
        pos = u.Vector(x, y, layer["planeZCm"]+layer["liftCm"])
        actor.set_actor_location_and_rotation(pos, u.Rotator(), False, True)
        actor.set_actor_scale3d(u.Vector(dx/100., dy/100., 1.))
        if mat_key not in s:
            mat = s[mat_key] = mesh.create_dynamic_material_instance(0, material)
            mat.set_texture_parameter_value("ReflectionTex", s["rt"])
            mat.set_texture_parameter_value(prefix+"Normal", normal)
            mat.set_texture_parameter_value(prefix+"ORM", orm)
            mat.set_scalar_parameter_value("Strength", layer["strength"])
            mat.set_scalar_parameter_value("Ripple", layer["ripple"])
            if walkway:
                mat.set_scalar_parameter_value("WalkZ", layer["planeZCm"])
        else:
            mesh.set_material(0, s[mat_key])
        s[list_key].append(actor)


def apply(world, spec, parts, components):
    """仅正式回放时更新白名单。薄片、玩家、预览杆都不会进入反射。"""
    global session
    require_new_map(world)
    if session:
        clear(world)
    if not spec or not spec["enabled"]:
        return 0
    assets = ["/Engine/BasicShapes/Plane", MATERIAL, ASPHALT+"N", ASPHALT+"ORM"]
    walk = spec.get("walkwayFilm", {})
    if walk.get("enabled"):
        assets.extend([WALK_MATERIAL, SIDEWALK+"N", SIDEWALK+"ORM"])
    loaded = [u.load_asset(path) for path in assets]
    for path, asset in zip(assets, loaded):
        if not asset:
            raise RuntimeError("镜面反射缺少资产 " + path)
    s = session = dict(world=world, spec=spec, count=0, next=0, shown=0)
    try:
        owner = s["actor"] = _spawn(world, u.SceneCapture2D)
        cap = s["cap"] = owner.get_component_by_class(u.SceneCaptureComponent2D)
        cap.capture_every_frame = False
        cap.capture_on_movement = False
        cap.always_persist_rendering_state = True
        # 步道借用同一 RGBA16F 的 A 通道读取沿镜像视轴的深度，不再采集第二次。
        cap.capture_source = (u.SceneCaptureSource.SCS_SCENE_COLOR_SCENE_DEPTH if walk.get("enabled")
                              else u.SceneCaptureSource.SCS_SCENE_COLOR_HDR_NO_ALPHA)
        cap.primitive_render_mode = u.SceneCapturePrimitiveRenderMode.PRM_USE_SHOW_ONLY_LIST
        cap.max_view_distance_override = spec["maxDistanceCm"]
        cap.set_editor_property("lod_distance_factor", 1.7)
        cap.set_editor_property("profiling_event_name", "RainSinglePlane")
        disabled = ("DynamicShadows", "ScreenSpaceReflections", "AmbientOcclusion", "MotionBlur",
                    "AntiAliasing", "Bloom", "DepthOfField", "VolumetricFog", "ContactShadows")
        cap.show_flag_settings = [u.EngineShowFlagsSetting(show_flag_name=k, enabled=False) for k in disabled]
        prefixes = tuple(spec["excludePrefixes"])
        for part, component in zip(parts, components, strict=True):
            if not part["componentId"].startswith(prefixes):
                cap.show_only_component(component)
                s["shown"] += 1
        if not s["shown"]:
            clear(world)
            return 0
        rt = s["rt"] = u.RenderingLibrary.create_render_target2d(
            world, spec["width"], spec["height"], u.TextureRenderTargetFormat.RTF_RGBA16F)
        cap.texture_target = rt
        _sheets(s, spec, loaded[0], loaded[1:4])
        if walk.get("enabled"):
            _sheets(s, walk, loaded[0], loaded[4:], walkway=True)
        s["handle"] = u.register_slate_post_tick_callback(_tick)
        _update(s)
        return s["shown"]
    except Exception:
        clear(world)
        raise
