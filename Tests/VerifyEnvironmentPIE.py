"""在含一个已保存夜景的隔离副本运行。核对 UE 实例、热调参和撤下，结束后退出编辑器。"""
from copy import deepcopy
import math
import time
import traceback

import unreal as u
import unified_layout_editor as editor
import layout_state
import live_layout as ll
import live_layout_environment as native


original = ll.read_scene()
expected = ll.compile_scene(original)
assert expected.get("liveEnvironment", {}).get("hideTemplate") and expected["localLights"], "先在独立副本提交含灯的夜景"
before = ll.SCENE.read_bytes()
report = dict(engine=u.SystemLibrary.get_engine_version(), cases=[])
deadline = time.monotonic() + 150


def inspect_state(payload, step):
    world = editor.menu.editor.get_game_world()
    native.require_new_map(world)
    env = payload.get("liveEnvironment")
    actors = u.GameplayStatics.get_all_actors_of_class(world, u.Actor)
    floor, = [a for a in actors if a.get_name() == "Floor_0"]
    assert floor.get_editor_property("hidden") == bool(env)
    assert floor.get_actor_enable_collision() != bool(env)
    reflection = (env or {}).get("planarReflection", {})
    managed = [a for a in actors if a.actor_has_tag("LiveLayoutPlanarReflection")]
    if reflection.get("enabled"):
        import live_layout_reflection
        prefixes = tuple(reflection["excludePrefixes"])
        shown = sum(not p["componentId"].startswith(prefixes) for p in payload["parts"])
        if shown:
            mirror = live_layout_reflection.session
            assert mirror and mirror["shown"] == shown
            walk = reflection.get("walkwayFilm", {})
            extra = mirror.get("walkSheets", [])
            assert len(extra) == (len(walk["rectsCm"]) if walk.get("enabled") else 0)
            assert len(managed) == 1 + len(reflection["rectsCm"]) + len(extra)
            assert [a for a in managed if isinstance(a, u.SceneCapture2D)] == [mirror["actor"]]
            rt = mirror["rt"]
            assert mirror["mat"].get_texture_parameter_value("ReflectionTex") == mirror["cap"].texture_target == rt
            if extra:
                assert mirror["cap"].capture_source == u.SceneCaptureSource.SCS_SCENE_COLOR_SCENE_DEPTH
                mat = mirror["walkMat"]
                assert mat.get_texture_parameter_value("ReflectionTex") == rt
                assert math.isclose(mat.get_scalar_parameter_value("WalkZ"), walk["planeZCm"], rel_tol=1e-5)
                assert math.isclose(mat.get_scalar_parameter_value("Strength"), walk["strength"], rel_tol=1e-5)
                for sheet in extra:
                    assert abs(sheet.get_actor_location().z - walk["planeZCm"] - walk["liftCm"]) < .001
            else:
                assert "walkMat" not in mirror
                assert mirror["cap"].capture_source == u.SceneCaptureSource.SCS_SCENE_COLOR_HDR_NO_ALPHA
            assert not mirror["cap"].capture_every_frame and not mirror["cap"].capture_on_movement
            for sheet in mirror["sheets"] + extra:
                mesh = sheet.get_component_by_class(u.StaticMeshComponent)
                assert not sheet.get_actor_enable_collision() and mesh.get_editor_property("hidden_in_scene_capture")
                assert mesh.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION
        else:
            assert not managed
    else:
        assert not managed
    owned = {}
    for actor in actors:
        for tag in actor.get_editor_property("tags"):
            tag = str(tag)
            if tag.startswith((native.OWNED, "LiveLayoutLight:")):
                assert tag not in owned
                owned[tag] = actor
            if not env:
                assert not tag.startswith(native.SAVED)
    names = {tag: a.get_name() for tag, a in owned.items()}
    report["cases"].append(dict(step=step, actors=names, reflectionActors=len(managed)))
    if not env:
        assert not owned
        return names
    assert len(owned) == len(payload["localLights"]) + 3
    for spec in payload["localLights"]:
        lamp = owned["LiveLayoutLight:" + spec["id"]].get_component_by_class(u.PointLightComponent)
        assert math.isclose(lamp.get_editor_property("intensity"), spec["intensity"], rel_tol=1e-5)
    post = owned[native.OWNED + "Post"]
    assert post.get_editor_property("enabled") and post.get_editor_property("unbound")
    settings = post.get_editor_property("settings")
    assert settings.get_editor_property("auto_exposure_method") == u.AutoExposureMethod.AEM_MANUAL
    assert not settings.get_editor_property("auto_exposure_apply_physical_camera_exposure")
    assert settings.get_editor_property("reflection_method") == u.ReflectionMethod.SCREEN_SPACE
    assert settings.get_editor_property("ambient_cubemap").get_name() == "GrayTextureCube"
    for prop, key in (("auto_exposure_bias", "exposure"), ("ambient_cubemap_intensity", "ambientIntensity"),
                      ("bloom_intensity", "bloom"), ("screen_space_reflection_intensity", "ssr"),
                      ("screen_space_reflection_quality", "ssrQuality")):
        assert settings.get_editor_property("override_" + prop)
        assert math.isclose(settings.get_editor_property(prop), env[key], rel_tol=1e-5), key
    moon = owned[native.OWNED + "Moon"].get_component_by_class(u.DirectionalLightComponent)
    fog = owned[native.OWNED + "Fog"].get_component_by_class(u.ExponentialHeightFogComponent)
    assert math.isclose(moon.get_editor_property("intensity"), env["moonIntensity"], rel_tol=1e-5)
    for prop, key in (("fog_density", "fogDensity"), ("fog_height_falloff", "fogFalloff"), ("start_distance", "fogStartCm")):
        assert math.isclose(fog.get_editor_property(prop), env[key], rel_tol=1e-5), key
    return names


def wait_for(fn, *args, **kwargs):
    job = editor.menu.executor.submit(fn, *args, **kwargs)
    while not job.done():
        yield
    return job.result()


def exercise():
    while not editor.menu or not editor.menu.registered:
        yield
    editor.prepare_editor()
    editor.menu.level.editor_request_begin_play()
    request = ll.read_json(ll.COMMAND, {})["requestId"]
    while (ll.read_json(ll.RECEIPT, {}).get("requestId") != request or
           ll.read_json(ll.ROOT / "asset-material-result.json", {}).get("requestId") != request or
           ll.read_json(ll.ROOT / "editor-status.json", {}).get("executors") != 1):
        yield
    initial = inspect_state(expected, "startup")
    tuned = deepcopy(original)
    env = next(c["liveEnvironment"] for c in tuned["components"] if "liveEnvironment" in c)
    env.update(exposure=-1.25, bloom=.72, ssr=65, ssrQuality=55, fogStartCm=780, moonIntensity=.78)
    env["localLights"][0]["intensity"] = 888
    current = expected
    changes = []
    reflection = env.get("planarReflection", {})
    walk = reflection.get("walkwayFilm", {})
    if reflection.get("enabled") and walk.get("enabled"):
        walk["strength"] = .35
        road = deepcopy(tuned)
        road_env = next(c["liveEnvironment"] for c in road["components"] if "liveEnvironment" in c)
        del road_env["planarReflection"]["walkwayFilm"]
        changes.append(("road-only", road))
    for label, data in (("tune", tuned), *changes, ("clear", {"components": []}), ("restore", original)):
        yield from wait_for(ll.submit, data, preview=True, timeout=25)
        inspect_state(current, "preview-" + label)
        result = yield from wait_for(ll.submit, data, persist=False, timeout=25)
        assert ll.read_json(ll.ROOT / "asset-material-result.json", {})["requestId"] == result["requestId"]
        current = ll.compile_scene(data)
        names = inspect_state(current, label)
        if label == "tune":
            assert names == initial
        assert ll.SCENE.read_bytes() == before
    report["screenshot"] = str((yield from wait_for(layout_state.observe, 20)))


def tick(_):
    try:
        if time.monotonic() > deadline:
            raise TimeoutError("等待 PIE 回执超时")
        next(steps)
        return
    except StopIteration:
        report.update(status="PASS")
    except Exception:
        report.update(status="FAIL", error=traceback.format_exc())
    u.unregister_slate_post_tick_callback(handle)
    ll.atomic(ll.ROOT / "environment-verification.json", report)
    u.SystemLibrary.quit_editor()


steps = exercise()
handle = u.register_slate_post_tick_callback(tick)
