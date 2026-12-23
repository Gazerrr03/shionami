"""在空白副本中由 UE 执行。检查菜单、蓝图回执、实体生成与重开播放。"""

import json
import time
import traceback

import unreal as u
import unified_layout_editor as editor


layout = editor.layout
runtime = layout.live_layout
design = json.loads((layout.PROJECT / "Examples/components.json").read_text(encoding="utf-8"))
lgg = json.loads((layout.PROJECT / "Examples/lgg-rooms.json").read_text(encoding="utf-8"))
steps = iter(("preview_lgg", "cancel", "preview", "apply", "restart", "restore"))
step = None
checks = []
deadline = time.monotonic() + 120


def finish(status, error=None):
    u.unregister_slate_post_tick_callback(handle)
    runtime.atomic(runtime.ROOT / "standalone-verification.json", {
        "status": status, "checks": checks, "error": error,
    })
    u.log("LEVEL_LAYOUT_VERIFICATION " + status)
    u.SystemLibrary.quit_editor()


def tick(_delta):
    global step
    try:
        if time.monotonic() > deadline:
            raise TimeoutError(f"验收超时，当前阶段 {step}")
        menu = editor.menu
        if menu is None or not menu.registered or menu.pending is not None:
            return
        if step in ("preview_lgg", "preview", "cancel", "apply", "restore"):
            command = json.loads(runtime.COMMAND.read_text(encoding="utf-8-sig"))
            receipt = json.loads(runtime.RECEIPT.read_text(encoding="utf-8-sig"))
            assert receipt["requestId"] == command["requestId"], step
            world = menu.editor.get_game_world()
            actor, = u.GameplayStatics.get_all_actors_of_class(
                world, u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C"))
            solids = actor.get_editor_property("SolidBuilt")
            frames = actor.get_editor_property("FrameBuilt")
            if step in ("preview_lgg", "preview"):
                assert menu.preview == (lgg if step == "preview_lgg" else design) and frames and not solids
                assert not runtime.SCENE.exists()
                assert all(item.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION for item in frames)
            elif step == "cancel":
                assert not frames and not solids and not runtime.SCENE.exists()
            else:
                assert solids and not frames, step
                assert all(item.get_collision_enabled() != u.CollisionEnabled.NO_COLLISION for item in solids)
                assert layout.read_scene()["components"] == design["components"]
            checks.append({"step": step, "solids": len(solids), "frames": len(frames)})
        if step == "restart" and menu.level.is_in_play_in_editor():
            return
        step = next(steps, None)
        if step is None:
            assert u.STLayoutProjectLibrary.verify_sketch_in_play(), "平面图测试失败，见编辑器日志"
            checks.append({"step": "sketch", "status": "PASS"})
            finish("PASS")
        elif step == "restart":
            menu.level.editor_request_end_play()
        elif step == "preview_lgg":
            menu.queue("preview", lgg)
        else:
            menu.queue(step, design if step in ("preview", "apply") else None)
    except Exception:
        finish("FAIL", traceback.format_exc())


assert not runtime.SCENE.exists(), "验收仅可在空白解压目录运行"
handle = u.register_slate_post_tick_callback(tick)
