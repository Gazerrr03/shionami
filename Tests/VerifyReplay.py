"""在隔离副本中核对预设的实体、碰撞和网格路径。播放后自动退出。"""
import json
import time
import traceback
import unreal as u
import unified_layout_editor as editor

runtime = editor.layout.live_layout
assert runtime.SCENE.is_file(), "先在测试副本中用 workspace_scene.py 装入预设"
deadline = time.monotonic() + 180
started = False


def finish(report):
    u.unregister_slate_post_tick_callback(handle)
    runtime.atomic(runtime.ROOT / "replay-verification.json", report)
    u.log("LAYOUT_REPLAY " + json.dumps(report, ensure_ascii=False))
    u.SystemLibrary.quit_editor()


def tick(_):
    global started
    try:
        if time.monotonic() > deadline:
            raise TimeoutError("超时，检查执行器、材质恢复和编辑器日志")
        menu = editor.menu
        if not menu or not menu.registered:
            return
        if not started:
            editor.prepare_editor()
            menu.level.editor_request_begin_play()
            started = True
            return
        world = menu.editor.get_game_world()
        if not world or not runtime.RECEIPT.is_file():
            return
        try:
            cmd = runtime.read_json(runtime.COMMAND, {})
            receipt = runtime.read_json(runtime.RECEIPT, {})
            if cmd.get("requestId") != receipt.get("requestId"):
                return
            material = runtime.read_json(runtime.ROOT / "asset-material-result.json", {})
            if cmd.get("screenshotCommand", "").startswith("py ") and material.get("requestId") != cmd["requestId"]:
                return
        except (OSError, ValueError):
            return
        cls = u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
        actor, = u.GameplayStatics.get_all_actors_of_class(world, cls)
        solids = actor.get_editor_property("SolidBuilt")
        assert len(solids) == len(cmd["parts"]), (len(solids), len(cmd["parts"]))
        missing, collision = [], []
        for item, part in zip(solids, cmd["parts"]):
            mesh = item.get_editor_property("static_mesh")
            if not mesh or mesh.get_path_name() != part.get("meshPath", "/Engine/BasicShapes/Cube.Cube"):
                missing.append(part["id"])
            if (item.get_collision_enabled() != u.CollisionEnabled.NO_COLLISION) != part["collidable"]:
                collision.append(part["id"])
        finish({"status": "FAIL" if missing or collision else "PASS", "engine": u.SystemLibrary.get_engine_version(),
                "components": len(runtime.read_scene()["components"]), "solids": len(solids),
                "meshMismatches": missing, "collisionFlagMismatches": collision, "material": material})
    except Exception:
        finish({"status": "FAIL", "error": traceback.format_exc()})


handle = u.register_slate_post_tick_callback(tick)
