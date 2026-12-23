"""只接管 NewMap 的 PIE 副本。状态保存在本轮 PIE Actor 上，不保留世界引用。"""
import re

import unreal as u


OWNED = "LiveLayoutEnvironment:"
SAVED = "LiveLayoutTemplateState:"
TEMPLATE = {
    "Floor_0": "StaticMeshActor",
    "StaticMeshActor_0": "StaticMeshActor",  # SM_SkySphere
    "DirectionalLight_0": "DirectionalLight",
    "SkyLight_0": "SkyLight",
    "SkyAtmosphere_0": "SkyAtmosphere",
    "ExponentialHeightFog_0": "ExponentialHeightFog",
    "VolumetricCloud_0": "VolumetricCloud",
    "PostProcessVolume_0": "PostProcessVolume",  # 旧相机预设可在 PIE 生成
}
ROLES = {"Moon": u.DirectionalLight, "Fog": u.ExponentialHeightFog, "Post": u.PostProcessVolume}


def linear(hex_color):
    def channel(index):
        x = int(hex_color[index:index + 2], 16) / 255
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4

    return u.LinearColor(channel(1), channel(3), channel(5), 1)


def require_new_map(world):
    if not world or not re.fullmatch(r"/Game/AI_layout/level/UEDPIE_\d+_NewMap\.NewMap", world.get_path_name()):
        raise RuntimeError("liveEnvironment 只允许在 NewMap PIE 回放")


def template(actor, hide):
    """记录、恢复模板自身的状态。地板还须停用碰撞，后期体积须单独停用。"""
    name = actor.get_name()
    if actor.get_class().get_name() != TEMPLATE.get(name):
        return
    if isinstance(actor, u.StaticMeshActor):
        mesh = actor.get_component_by_class(u.StaticMeshComponent).get_editor_property("static_mesh")
        expected = "SM_Template_Map_Floor" if name == "Floor_0" else "SM_SkySphere"
        if not mesh or mesh.get_name() != expected:
            return
        if name == "Floor_0" and mesh.get_path_name() != "/Engine/MapTemplates/SM_Template_Map_Floor.SM_Template_Map_Floor":
            return
    tags = list(actor.get_editor_property("tags"))
    saved = next((t for t in tags if str(t).startswith(SAVED)), None)
    volume = isinstance(actor, u.PostProcessVolume)
    if volume and saved is None:
        # 空白 NewMap 没有后期体积。只匹配旧 CameraExposureInit 生成的全局手动体积。
        settings = actor.get_editor_property("settings")
        if (actor.get_editor_property("priority") != 100 or not actor.get_editor_property("unbound")
                or settings.get_editor_property("auto_exposure_method") != u.AutoExposureMethod.AEM_MANUAL):
            return
    root = actor.get_editor_property("root_component")
    if hide:
        if saved is None:
            state = (actor.get_editor_property("hidden"), actor.get_actor_enable_collision(),
                     actor.get_editor_property("enabled") if volume else root.get_editor_property("visible"))
            actor.set_editor_property("tags", tags + [u.Name(SAVED + "".join(str(int(v)) for v in state))])
        actor.set_actor_hidden_in_game(True)
        if name == "Floor_0":
            actor.set_actor_enable_collision(False)
        if volume:
            actor.set_editor_property("enabled", False)
        else:
            root.set_visibility(False)
    elif saved is not None:
        hidden, collision, visible = [ch == "1" for ch in str(saved)[len(SAVED):]]
        actor.set_actor_hidden_in_game(hidden)
        if name == "Floor_0":
            actor.set_actor_enable_collision(collision)
        if volume:
            actor.set_editor_property("enabled", visible)
        else:
            root.set_visibility(visible)
        actor.set_editor_property("tags", [t for t in tags if t != saved])


def apply_terrain_floor(world, active):
    """只在本轮播放隔离 NewMap 的默认地板。保留自建平台、灯光、天气与编辑器场景。"""
    require_new_map(world)
    for actor in u.GameplayStatics.get_all_actors_of_class(world, u.StaticMeshActor):
        if actor.get_name() == "Floor_0":
            template(actor, active)
            return any(str(tag).startswith(SAVED) for tag in actor.get_editor_property("tags"))
    return False


def spawn(world, role):
    """沿用点光源的 PIE 创建方式。只允许固定类名，防止写入编辑器世界。"""
    cls = ROLES[role]
    before = set(u.GameplayStatics.get_all_actors_of_class(world, cls))
    u.SystemLibrary.execute_console_command(world, "summon " + cls.static_class().get_path_name(),
                                            u.GameplayStatics.get_player_controller(world, 0))
    actor, = [a for a in u.GameplayStatics.get_all_actors_of_class(world, cls) if a not in before]
    actor.set_editor_property("tags", [u.Name(OWNED + role)])
    return actor


def post_settings(env):
    """仅此 PIE 世界使用固定曝光。关闭物理相机换算，补偿是绝对 EV 值。"""
    settings = u.PostProcessSettings()
    cube = u.load_asset("/Engine/EngineResources/GrayTextureCube.GrayTextureCube")
    if not isinstance(cube, u.TextureCube):
        raise RuntimeError("无法加载引擎环境填充立方体贴图")
    settings.set_editor_property("ambient_cubemap", cube)
    overrides = dict(
        ambient_cubemap_intensity=env["ambientIntensity"],
        ambient_cubemap_tint=linear(env["ambient"]),
        auto_exposure_method=u.AutoExposureMethod.AEM_MANUAL,
        auto_exposure_apply_physical_camera_exposure=False,
        auto_exposure_bias=env["exposure"],
        auto_exposure_bias_curve=None,
        bloom_intensity=env["bloom"],
        reflection_method=u.ReflectionMethod.SCREEN_SPACE,
        screen_space_reflection_intensity=env["ssr"],
        screen_space_reflection_quality=env["ssrQuality"],
    )
    for key, value in overrides.items():
        settings.set_editor_property("override_" + key, True)
        settings.set_editor_property(key, value)
    return settings


def apply_environment(world, env):
    require_new_map(world)
    settings = post_settings(env) if env else None
    managed = {}
    for actor in u.GameplayStatics.get_all_actors_of_class(world, u.Actor):
        role = next((str(t)[len(OWNED):] for t in actor.get_editor_property("tags")
                     if str(t).startswith(OWNED)), None)
        if role in ROLES and isinstance(actor, ROLES[role]):
            if not env or role in managed:
                actor.destroy_actor()
            else:
                managed[role] = actor
        else:
            template(actor, env and env["hideTemplate"])
    if not env:
        return
    for role in ROLES:
        if role not in managed:
            managed[role] = spawn(world, role)
    moon = managed["Moon"]
    light = moon.get_component_by_class(u.DirectionalLightComponent)
    light.set_mobility(u.ComponentMobility.MOVABLE)
    pitch, yaw, roll = env["moonRotation"]
    moon.set_actor_rotation(u.Rotator(pitch=pitch, yaw=yaw, roll=roll), True)
    light.set_atmosphere_sun_light(False)
    # UE 灯光组件以 sRGB FColor 存储，需将输入的线性值转回 sRGB。
    light.set_light_color(linear(env["moon"]), True)
    light.set_intensity(env["moonIntensity"])
    fog = managed["Fog"].get_component_by_class(u.ExponentialHeightFogComponent)
    fog.set_mobility(u.ComponentMobility.MOVABLE)
    managed["Fog"].set_actor_location(u.Vector(0, 0, 0), False, True)
    fog.set_fog_density(env["fogDensity"])
    fog.set_fog_height_falloff(env["fogFalloff"])
    fog.set_fog_inscattering_color(linear(env["fog"]))
    fog.set_start_distance(env["fogStartCm"])
    post = managed["Post"]
    post.set_editor_properties(dict(enabled=True, unbound=True, priority=1000.0, blend_weight=1.0,
                                    settings=settings))
