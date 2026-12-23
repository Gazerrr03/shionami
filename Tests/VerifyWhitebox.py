"""仅在空白副本由 Workbench 启动。实际 PIE 执行器、材质及截图回归。"""
import base64
import time
import traceback
import uuid

import unreal as u
import unified_layout_editor as editor
import draft_workspace
import kit_registry
import layout_state
import live_layout as ll
import street_rules

assert not any((ll.ROOT/f).exists() for f in ("scene.json", "draft.json", "packages.json", "placement-edits.json"))
report = {"checks": [], "engine": u.SystemLibrary.get_engine_version()}
deadline = time.monotonic()+180
phase = "start"
job = None


def finish(status, error=None):
    u.unregister_slate_post_tick_callback(handle)
    ll.atomic(ll.ROOT/"whitebox-verification.json", dict(report, status=status, error=error))
    u.SystemLibrary.quit_editor()


def exercise():
    for package in ("modern-core", "modern-frontage"):
        archive = base64.b64encode((ll.PROJECT/"Examples"/(package+".zip")).read_bytes()).decode()
        kit_registry.manage("install", archive=archive)
    w = draft_workspace.Workspace()

    def send(action, **args):
        d = w.load()
        request = dict(action=action, opId=uuid.uuid4().hex, revision=d["revision"], draftId=d["draftId"], **args)
        if action == "patch":
            keys = [c["id"] for c in args["put"]]+args.get("remove", [])
            request["versions"] = {key: d["versions"].get(key, 0) for key in keys}
        if action == "apply":
            request["previewId"] = d["preview"]["id"]
        return w.perform(request).get("result", {})

    def stage(action, label):
        result = send(action)
        report["checks"].append(dict(step=label, **{k: v for k, v in result.items() if k != "ticket"}))
        return result

    walls = [dict(id=f"test/{i}", kind="wall", positionCm=[(i%10)*1500, 2500+(i//10)*500, 0],
                  sizeCm=[1200, 30, 400], moduleCm=100) for i in range(80)]
    send("patch", put=walls)
    stage("preview", "80 walls")
    stage("apply", "80 solids")
    walls[5]["positionCm"][0] += 100
    send("patch", put=[walls[5]])
    assert stage("preview", "one changed wall")["parts"] == 144
    stage("cancel", "cancel")
    shop = ll.read_json(ll.PROJECT/"Examples/corner-shop.json", {})["components"]
    shop[0]["refinement"] = dict(package="modern-core", version="1.0.0")
    rules = dict(version=1, roads=[dict(id="main", a=[-3000, -765, 0], b=[3000, -765, 0])])
    street = street_rules.generate(rules, shop)
    send("patch", put=shop+street["components"], remove=[c["id"] for c in walls], street=rules)
    stage("preview", "shop and street")
    before = [p.read_bytes() for p in (ll.COMMAND, ll.RECEIPT)]
    try:
        path = layout_state.observe()
        report["observationBytes"] = path.stat().st_size
    except TimeoutError as error:
        report["observationError"] = str(error)
    assert before == [p.read_bytes() for p in (ll.COMMAND, ll.RECEIPT)]
    result = stage("apply", "shop and street")
    assert result["assetMaterials"] > 0
    assert ll.read_scene()["components"] == shop+street["components"]
    assert not kit_registry.manage("disable", "modern-core")[-1]["active"]
    kit_registry.manage("enable", "modern-core")
    return result["parts"]


def check_clearance(world):
    """用 Pawn 碰撞配置沿门洞、楼梯坡线与上平台扫掠，不改变玩家位置。"""
    pawn = u.GameplayStatics.get_player_pawn(world, 0)
    excluded = [pawn] if pawn else []

    def blocked(a, b):
        hit = u.SystemLibrary.capsule_trace_single_by_profile(
            world, u.Vector(*a), u.Vector(*b), 34, 88, "Pawn", False, excluded, u.DrawDebugTrace.NONE, True)
        return hit is not None

    samples = dict(doorFree=not blocked((100, -120, 100), (100, 140, 100)),
                   wallBlocks=blocked((-120, -120, 100), (-120, 140, 100)),
                   stairFree=not blocked((365, 260, 120), (365, 980, 520)),
                   landingFree=not blocked((365, 985, 510), (365, 1110, 510)))
    report["capsule"] = samples
    assert all(samples.values()), samples


def tick(_):
    global phase, job, count
    try:
        if time.monotonic() > deadline:
            raise TimeoutError(phase)
        menu = editor.menu
        if not menu or not menu.registered or menu.pending:
            return
        if phase == "start":
            if hasattr(u, "PCGGraph"):
                report["pcgGraphClass"] = str(u.PCGGraph.static_class().get_name())
            path = "/PCGPrimitives/Examples/City/City_Circular_1km_2_arteries_NoAssetLibrary"
            report["pcgExampleLoaded"] = bool(u.load_asset(path)) if u.EditorAssetLibrary.does_asset_exist(path) else False
            menu.level.editor_request_begin_play()
            phase = "ready"
        elif phase == "ready" and ll.read_json(ll.ROOT/"editor-status.json", {}).get("executors") == 1:
            job = menu.executor.submit(exercise)
            phase = "waiting"
        elif phase == "waiting" and job.done():
            count = job.result()
            menu.level.editor_request_end_play()
            phase = "restart"
        elif phase == "restart" and not menu.level.is_in_play_in_editor():
            menu.queue("restore")
            phase = "restored"
        elif phase == "restored":
            world = menu.editor.get_game_world()
            actor, = u.GameplayStatics.get_all_actors_of_class(world, u.load_class(None,
                "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C"))
            solids = actor.get_editor_property("SolidBuilt")
            cmd = ll.read_json(ll.COMMAND, {})
            assert len(solids) == count == len(cmd["parts"])
            assert all(mesh.get_editor_property("static_mesh").get_path_name() == p["meshPath"] and
                       (mesh.get_collision_enabled() != u.CollisionEnabled.NO_COLLISION) == p["collidable"]
                       for mesh, p in zip(solids, cmd["parts"]))
            report["restored"] = count
            check_clearance(world)
            index = ll.read_json(ll.ROOT/"part-index.json", {})
            assert index["requestId"] == cmd["requestId"] and len(index["byId"]) == count
            assert report.get("observationBytes", 0) > 0
            finish("PASS")
    except Exception:
        finish("FAIL", traceback.format_exc())


handle = u.register_slate_post_tick_callback(tick)
