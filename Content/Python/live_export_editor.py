"""在 UE 主线程处理本工程网页发来的短时 NewMap 播放请求。"""
import re
import time
import unreal as u

_next_poll = 0
_handled = None
_detail_id = None
_stopping_for = None
_importing = False


def _detail(menu,ll):
    """仅在本工程 NewMap 执行有效导出请求。路径、资产命名及导入器均由工程确定。"""
    global _detail_id,_stopping_for,_importing
    if _importing:
        return True
    path=ll.ROOT/"ue-export-detail.json"
    if not path.is_file() or not menu.registered or menu.pending:
        return False
    try:
        data=ll.read_json(path,{})
        key=data["id"]
        digest=data["digest"]
        if (set(data)!={"id","digest","draftId","revision","expires"}
            or not re.fullmatch("[0-9a-f]{32}",key) or not re.fullmatch("[0-9a-f]{64}",digest)
            or key==_detail_id or not 0<data["expires"]-time.time()<=12):
            return False
    except (KeyError,TypeError,OSError,ValueError):
        return False
    playing=menu.level.is_in_play_in_editor()
    world=menu.editor.get_game_world() if playing else menu.editor.get_editor_world()
    if not world or world.get_path_name().startswith("/Temp/"):
        return True
    result=dict(id=key,digest=digest,ok=False)
    try:
        import runpy
        import city_detail as detail
        if not menu.is_new_map(world) or ll.PROJECT!=detail.PROJECT:
            raise ValueError("请切回本工程的 NewMap，其他关卡未改动")
        draft=ll.read_json(ll.ROOT/"draft.json",{})
        if ((data["draftId"],data["revision"])!=(draft.get("draftId"),draft.get("revision"))
            or not any(c.get("kind")=="city_building" and (c.get("cityDetail") or {}).get("digest")==digest
                       for c in draft["objects"].values())):
            raise ValueError("精模与当前草案版本不符，请重新导出")
        ll.layout_state.verify(draft["base"])
        if playing:
            if _stopping_for!=key:
                # 只有本次导出需要新资产时退出当前 NewMap 播放。成功后原启动流程会恢复播放。
                menu.level.editor_request_end_play()
                _stopping_for=key
            return True
        if menu.editor.get_game_world():
            return True
        _importing=True
        model=detail.read(digest,full=True)
        current=ll.read_json(path,{})
        if current.get("id")!=key or current.get("digest")!=digest or time.time()>=current["expires"]:
            raise ValueError("精模请求已过期")
        runner=ll.PROJECT/"ArtSource/CityEditor/P1Detail/import_ue.py"
        recipe=ll.PROJECT/"ArtSource/P1Detail"/digest/"recipe.json"
        if not runner.is_file() or runner.resolve()!=runner:
            raise ValueError("缺少本工程精模导入器")
        runpy.run_path(str(runner))["run"](recipe,digest,False)
        report=detail.published(model)
        result.update(ok=True,assets=len(report["assets"]),added=report["assetsAdded"])
    except Exception as exc:
        result.update(error="P1 精模入库失败，未应用场景。"+str(exc)[:380])
        u.log_warning("LL59_DETAIL | "+result["error"])
    finally:
        _importing=False
    _detail_id=key
    try:
        ll.atomic(ll.ROOT/"ue-export-detail-result.json",result)
    except OSError as exc:
        u.log_warning("LL59_DETAIL | "+str(exc))
    return True



def poll(menu, prepare, ll):
    """先完成独立的精模资产导入，再处理 NewMap 播放。场景提交和回执由工作台事务完成。"""
    global _next_poll, _handled
    now = time.monotonic()
    if now < _next_poll:
        return
    _next_poll = now + .18
    if _detail(menu,ll):
        return
    path = ll.ROOT / "ue-export-play.json"
    if not path.is_file():
        return
    try:
        data = ll.read_json(path, {})
        key = data.get("id")
        if (not isinstance(key, str) or not re.fullmatch("[0-9a-f]{32}", key)
                or key == _handled or not 0 < data["expires"]-time.time() <= 12):
            return
    except (OSError, ValueError, KeyError, TypeError):
        return
    world = menu.editor.get_game_world() if menu.level.is_in_play_in_editor() else menu.editor.get_editor_world()
    if not world:
        return
    if not menu.is_new_map(world):
        # 启动时的临时世界不代表用户已打开其他关卡。
        if world.get_path_name().startswith("/Temp/"):
            return
        message = "当前工程打开了其他关卡，保留该关卡。请切回 NewMap 再导出。"
    elif not menu.registered or menu.pending:
        return
    else:
        try:
            if not menu.level.is_in_play_in_editor():
                prepare()
                menu.level.editor_request_begin_play()
                u.log("LL59_EXPORT | NewMap PIE requested")
            message = ""
        except Exception as error:
            message = str(error)
    _handled = key
    try:
        ll.atomic(ll.ROOT/"ue-export-play-result.json", {"id":key, "error":message})
    except OSError as error:
        u.log_warning("LL59_EXPORT | " + str(error))
