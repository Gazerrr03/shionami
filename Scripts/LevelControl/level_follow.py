"""编辑器只发布持久世界的包名。网页不能指定目录、包名或切换目标。"""
import hashlib
from functools import lru_cache
import re
import time
import uuid

import live_layout as ll

DEFAULT = "/Game/AI_layout/level/NewMap"


def location():
    # 隔离测试将 ROOT 指向一个临时目录，也把地图索引限制在该目录。
    base = ll.ROOT.parent if ll.ROOT.name == 'NewMap' else ll.ROOT
    return base / "active-level.json"


def identity(package, epoch=""):
    if not isinstance(package, str) or not re.fullmatch(r"/(?:Game|Temp|Engine)(?:/[\w-]+)+", package):
        raise ValueError("关卡包路径无效")
    if any(re.match(r"UEDPIE_\d+_", part) for part in package.split("/")):
        raise ValueError("不能使用播放副本作为场景")
    if package == DEFAULT:
        return "NewMap"
    # Untitled_1 在另一次编辑器会话可能是完全不同的世界。
    suffix = "|" + epoch if package.startswith("/Temp/") else ""
    return hashlib.sha256((package.casefold()+suffix).encode("utf8")).hexdigest()[:32]


def root(key):
    if key == "NewMap":
        return ll.ROOT
    if not re.fullmatch(r"[a-f0-9]{32}", key):
        raise ValueError("关卡标识无效")
    return location().parent / "Levels" / key


def publish(package):
    epoch = uuid.uuid4().hex
    key = identity(package, epoch)
    record = dict(package=package, key=key, epoch=epoch, at=time.time())
    ll.atomic(location(), record)
    return record


def current():
    info = ll.read_json(location(), None)
    if not info:
        info = previous_editor() or {"package": DEFAULT, "epoch": "initial"}
    package = info["package"]
    epoch = info["epoch"]
    key = identity(package, epoch)
    if not re.fullmatch(r"[a-f0-9]{32}|initial", epoch):
        raise ValueError("切换标记无效")
    return dict(key=key, package=package, name=package.rsplit("/", 1)[1],
                scope=key+"."+epoch, canSync=key=="NewMap")


# 仅供更新时已经打开且未安装切图回调的旧版编辑器。第一次收到编辑器发布后永久停用。
_previous_log = None


def resume_editor(filename):
    global _previous_log
    if filename in ("Open.log", "ExportUE.log") and ll.ROOT == ll.PROJECT/"Saved/LiveLayout/NewMap":
        _previous_log = ll.PROJECT/"Saved/Logs"/filename


def previous_editor():
    if _previous_log and _previous_log.is_file():
        stat = _previous_log.stat()
        return _last_world(_previous_log, stat.st_mtime_ns, stat.st_size, stat.st_ctime_ns)


@lru_cache(maxsize=1)
def _last_world(log, stamp, size, created):
    # 只读取本工程上一次启动的输出，严格区分编辑器世界、模板和 PIE 副本。
    with log.open("rb") as fp:
        offset = max(0, size - 8*1024*1024)
        fp.seek(offset)
        lines = fp.read().decode("utf8", "replace").splitlines()
    package = pending = None
    event = 0
    for i, line in enumerate(lines):
        if "Cmd: MAP LOAD FILE=" in line:
            match = re.search(r'Cmd: MAP LOAD FILE="([^"]+)\.umap" TEMPLATE=(\d)', line)
            if match:
                filename, template = match.groups()
                part = filename.replace(chr(92), "/").split("/Content/")[-1]
                pending = "/Temp/" if template == "1" else "/Game/" + part
                event = i
        elif pending and "registered with world '" in line:
            name = line.split("registered with world '")[-1].split("'")[0]
            if pending == "/Temp/" and name.startswith("Untitled"):
                package = pending + name
            elif pending.endswith("/"+name):
                package = pending
            pending = None
        elif "PIE: Created PIE world by copying editor world from " in line:
            name = line.split("editor world from ")[-1].split(".")[0]
            if package != name:
                package = name
                event = i
    if not package:
        return None
    try:
        identity(package)
    except ValueError:
        return None
    epoch = hashlib.sha256(f"{created}|{event}|{package}".encode()).hexdigest()[:32]
    return {"package": package, "epoch": epoch}


class Router:
    """各关卡独享工作区、事件、版本和预览缓存。仍在执行的旧请求持有原工作区。"""
    def __init__(self, home):
        import threading
        self.home = home
        self.lock = threading.Lock()
        self.other = self.key = None

    def resolve(self, scope):
        info = current()
        if scope and scope != info["scope"]:
            raise ValueError("UE 已切换关卡，旧页面不能写入新场景。")
        if info["canSync"]:
            return self.home
        if not scope:
            raise ValueError("当前关卡有独立草案，请刷新工作台。")
        with self.lock:
            if self.key != info["key"]:
                path = root(info["key"])
                # 独立目录便于离线备份时识别同名地图。
                self.other = type(self.home)(path)
                ll.atomic(path/"level.json", {"package": info["package"]})
                self.key = info["key"]
            return self.other