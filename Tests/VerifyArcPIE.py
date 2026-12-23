"""仅在空白隔离副本中由 UE 启动。用真实蓝图验证圆弧各接缝和原网格。"""
import math
import os
import time
import traceback

import unreal as u
import unified_layout_editor as editor
import draft_workspace
import live_layout as ll
import unified_layout

assert os.environ.get("LL_ARC_TEST_PROJECT") == str(ll.PROJECT)
assert not any((ll.ROOT / f).exists() for f in ("scene.json", "draft.json", "placement-edits.json", "sketch.json"))
report = {"engine": u.SystemLibrary.get_engine_version()}
deadline = time.monotonic() + 180
phase = "start"


def submit():
    arc = dict(id="main/corner", kind="arc_wall", positionCm=[2670, 2310, 15], radiusCm=750,
               yawDegrees=180, sweepDegrees=90, sizeCm=[375 * math.pi, 30, 4865])
    shop = unified_layout.library_design("city/arcshop", [-2000, 0, 15], "curve")["components"][0]
    # 对应 city/arcshop 的局部底面中心和 710–750 cm 包边轮廓。
    sections = [[[375 + r * math.cos(math.radians(a)), 375 + r * math.sin(math.radians(a))]
                 for r in (750, 710)] for a in range(180, 271, 5)]
    shop["planFootprintsCm"] = [[a[0], b[0], b[1], a[1]] for a, b in zip(sections, sections[1:])]
    workspace = draft_workspace.Workspace()
    draft = workspace.load()["draftId"]
    workspace.perform(dict(action="patch", draftId=draft, opId="create", put=[arc, shop],
                           versions={arc["id"]: 0, shop["id"]: 0}))
    preview = workspace.perform(dict(action="preview", draftId=draft, revision=1))["result"]
    report["preview"] = {k: v for k, v in preview.items() if k != "ticket"}
    assert preview["parts"] == 19 * 12 and not ll.SCENE.exists()
    report["apply"] = workspace.perform(dict(action="apply", draftId=draft, revision=1,
                                             previewId=preview["requestId"]))["result"]
    assert report["apply"]["parts"] == 19
    assert ll.read_scene()["components"] == [arc, shop]
    return shop["assetPath"]


def verify(world, asset):
    cls = u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
    actor, = u.GameplayStatics.get_all_actors_of_class(world, cls)
    solids = actor.get_editor_property("SolidBuilt")
    assert len(solids) == 19
    report["mesh"] = solids[18].get_editor_property("static_mesh").get_path_name()
    assert report["mesh"] == asset
    assert all(s.get_collision_enabled() != u.CollisionEnabled.NO_COLLISION for s in solids)

    def trace(deg, start, end):
        a = math.radians(deg)
        def point(r):
            return u.Vector(2670 + r * math.cos(a), 2310 + r * math.sin(a), 150)
        return u.SystemLibrary.capsule_trace_single_by_profile(
            world, point(start), point(end), .5, 1, "Pawn", False, [], u.DrawDebugTrace.NONE, True) is not None

    report["missedDegrees"] = [i / 2 for i in range(360, 541, 5) if not trace(i / 2, 680, 780)]
    report["free"] = not trace(225, 10, 700) and not trace(275, 680, 780) and not trace(175, 680, 780)
    assert not report["missedDegrees"] and report["free"]


def tick(_):
    global phase, job
    try:
        if time.monotonic() > deadline:
            raise TimeoutError(phase)
        menu = editor.menu
        if not menu or not menu.registered or menu.pending:
            return
        if phase == "start":
            menu.level.editor_request_begin_play()
            phase = "ready"
        elif phase == "ready" and ll.read_json(ll.ROOT / "editor-status.json", {}).get("executors") == 1:
            job = menu.executor.submit(submit)
            phase = "await"
        elif phase == "await" and job.done():
            verify(menu.editor.get_game_world(), job.result())
            report["status"] = "PASS"
        else:
            return
    except Exception:
        report.update(status="FAIL", error=traceback.format_exc())
    if "status" in report:
        u.unregister_slate_post_tick_callback(handle)
        ll.atomic(ll.ROOT / "arc-verification.json", report)
        u.SystemLibrary.quit_editor()


handle = u.register_slate_post_tick_callback(tick)
