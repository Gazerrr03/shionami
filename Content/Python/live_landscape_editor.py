"""只在当前工程 NewMap 处理短时地形命令。源文件仅在成功读取到地形时替换。"""
import math
import re
import time

import unreal as u

_due = 0.
_pending = None
_consumed = {}
_seen = None
_SIZES = (64, 127, 253, 505)


def _finite(v):
    return type(v) in (int, float) and math.isfinite(v)


def _validate(t):
    if not isinstance(t, dict) or type(t.get("version")) is not int or t["version"] != 1 or t.get("source") not in ("ue", "design"):
        raise ValueError("地形版本或来源无效。")
    key = t.get("id")
    if not isinstance(key, str) or not 1 <= len(key) <= 160 or not key.isprintable():
        raise ValueError("地形标识无效。")
    if any(type(t.get(k)) is not int or t[k] not in _SIZES for k in ("cols", "rows")):
        raise ValueError("每个方向支持 64、127、253 或 505 个顶点。")
    xy, step, h = t.get("originCm"), t.get("stepCm"), t.get("heightsCm")
    if not isinstance(xy, list) or len(xy) != 2 or not all(_finite(n) and abs(n) <= 1.e8 for n in xy):
        raise ValueError("地形起点坐标无效。")
    if not _finite(step) or not 1 <= step <= 100000:
        raise ValueError("地形步长必须在 1 至 100000 厘米之间。")
    if not isinstance(h, list) or len(h) != t["cols"] * t["rows"] or not all(_finite(n) and abs(n) <= 1.e7 for n in h):
        raise ValueError("地形高度数量、格式或范围无效。")
    return t


def restore_design(world, terrain):
    """只在首次进入 NewMap 时重建已提交的临时场地。已存在的地形和后续导出不受干扰。"""
    if not isinstance(terrain,dict) or terrain.get('source')!='design':
        return
    try:
        lib=u.LiveLandscapeLibrary
        previous=lib.read_terrain(world,False)
        if previous.present or previous.pending or previous.error:
            u.log_warning('LL59_LANDSCAPE | 地图已有地形，保留原状。请在工作台核对高度。')
            return
        import site_terrain
        t=_validate(site_terrain.baked(terrain))
        grid=lib.set_temporary_terrain(world,False,t['id'],u.Vector(*t['originCm'],0.),
                                       t['stepCm'],t['cols'],t['rows'],t['heightsCm'])
        if grid.error:
            raise ValueError(grid.error)
        u.log(f"LL59_LANDSCAPE | 恢复已保存的工作台地形 {t['cols']} x {t['rows']}")
    except Exception as exc:
        # 有问题的旧地形不能阻止用户重新打开工作台、检查和修复。
        u.log_warning("LL59_LANDSCAPE | 无法恢复地形 "+str(exc))


def _command(ll):
    global _seen
    path = ll.ROOT/"landscape-command.json"
    try:
        stat = path.stat()
    except FileNotFoundError:
        _seen = None
        return
    marker = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
    if marker == _seen or stat.st_size > 12 * 1024 * 1024 or path.is_symlink():
        return
    data = ll.read_json(path, {})
    _seen = marker
    if not isinstance(data, dict):
        return
    key, expires = data.get("id"), data.get("expires")
    if not isinstance(key, str) or not re.fullmatch("[0-9a-fA-F]{32}", key) or not _finite(expires):
        return
    now = time.time()
    if key in _consumed or not 0 < expires - now <= 120.:
        return
    last = ll.read_json(ll.ROOT/"landscape-result.json", {})
    if isinstance(last, dict) and last.get("id") == key:
        _consumed[key] = expires
        return
    return data


def _step(menu, ll, world, pending):
    req, result = pending
    action = req["action"]
    changing = action in ("apply", "clear")
    lib = u.LiveLandscapeLibrary
    if time.time() >= req["expires"]:
        raise ValueError("地形请求已过期，请等待编辑完成后重新同步。")
    if not menu.is_new_map(world):
        raise ValueError("请切回本工程的 NewMap。")
    if action not in ("read", "apply", "clear"):
        raise ValueError("未知地形操作。")
    grid = lib.read_terrain(world, action == "read")
    result.update(present=grid.present, managed=grid.managed)
    if changing and menu.level.is_in_play_in_editor():
        raise ValueError("请先结束播放，再修改地形。")
    if grid.pending:
        return False
    if grid.error and action != "clear":
        raise ValueError(grid.error)
    if changing and not req.get("_issued"):
        if action == "clear":
            args = ("", u.Vector(0., 0., 0.), 0., 0, 0, [])
        else:
            t = _validate(req.get("terrain"))
            args = (t["id"], u.Vector(*t["originCm"], 0.), t["stepCm"], t["cols"], t["rows"], t["heightsCm"])
        if time.time() >= req["expires"]:
            raise ValueError("地形请求已过期。")
        grid = lib.set_temporary_terrain(world, action == "clear", *args)
        req["_issued"] = True
        result.update(present=grid.present, managed=grid.managed)
        if grid.error:
            raise ValueError(grid.error)
        if grid.pending:
            return False
    if action == "read" and grid.present:
        heights = list(grid.heights)
        if len(heights) != grid.columns * grid.rows or not all(_finite(h) for h in heights):
            raise ValueError("地形高度尚未完整加载，请稍后重试。")
        terrain = dict(version=1, source="ue", id=grid.terrain_id, originCm=[grid.origin.x, grid.origin.y],
                       stepCm=grid.spacing, cols=grid.columns, rows=grid.rows, heightsCm=heights)
        ll.atomic(ll.ROOT/"landscape-source.json", terrain)
        result.update(terrainId=grid.terrain_id, cols=grid.columns, rows=grid.rows, stepCm=grid.spacing)
    if action == "apply" and not (grid.present and grid.managed and grid.terrain_id == req["terrain"]["id"]):
        raise ValueError("生成的工作台地形已失效，请重新同步。")
    result["ok"] = True
    return True


def poll(menu, ll):
    """在编辑器主线程轮询；后台无命令时不遍历世界，不唤起播放。"""
    global _due, _pending
    if time.monotonic() < _due:
        return
    _due = time.monotonic() + .15
    try:
        if not menu.registered or menu.pending:
            return
        world = menu.editor.get_game_world() if menu.level.is_in_play_in_editor() else menu.editor.get_editor_world()
        if not world or world.get_path_name().startswith("/Temp/"):
            return
        if _pending is None:
            for k, until in list(_consumed.items()):
                if until < time.time():
                    del _consumed[k]
            req = _command(ll)
            if not req:
                return
            key = req["id"]
            _consumed[key] = req["expires"]
            req.pop("_issued", None)
            _pending = req, dict(id=key, ok=False, error="", present=False, managed=False)
        if not _step(menu, ll, world, _pending):
            return
    except Exception as exc:
        if _pending is None:
            return
        _pending[1]["error"] = str(exc)
    try:
        ll.atomic(ll.ROOT/"landscape-result.json", _pending[1])
    except OSError as exc:
        u.log_warning("LL59_LANDSCAPE | " + str(exc))
    finally:
        _pending = None

