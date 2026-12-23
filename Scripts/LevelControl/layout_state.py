"""NewMap 的跨进程事务、修订号和对比工具。"""
from contextlib import contextmanager
import hashlib
import json
import msvcrt
import threading
import time
import uuid

import live_layout as ll

_local = threading.local()


class LayoutBusy(RuntimeError):
    """编辑事务尚未结束，启动阶段可稍后重试。"""


@contextmanager
def write_lock(name="layout-edit", root=None):
    root = root or ll.ROOT
    key = (root, name)
    held = getattr(_local, "held", set())
    if key in held:
        yield
        return
    root.mkdir(parents=True, exist_ok=True)
    with (root/(name+".lock")).open("a+b") as file:
        file.seek(0)
        try:
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            raise LayoutBusy("已有操作在提交，请稍后重试") from error
        _local.held = held | {key}
        try:
            yield
        finally:
            _local.held = held
            file.seek(0)
            msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK, 1)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                                     separators=(",", ":")).encode()).hexdigest()


def revisions(root=None):
    root = root or ll.ROOT
    paths = {"scene": "scene.json", "moves": "placement-edits.json", "catalog": "packages.json"}
    return {key: hashlib.sha256((root/path).read_bytes()).hexdigest() if (root/path).exists() else "-"
            for key, path in paths.items()}


def verify(expected):
    if expected is not None and expected != revisions():
        raise RuntimeError("场景、手工位移或构件库已经变化，请重新载入并预览")


def delta(before, after):
    return {"put": [v for k, v in after.items() if before.get(k) != v],
            "remove": sorted(before.keys()-after.keys())}


def preview_ticket():
    return ll.read_json(ll.ROOT/"preview-ticket.json", {})


def check_ticket(ticket):
    if not ticket or ticket != preview_ticket():
        raise RuntimeError("预览已取消或被替换")
    verify(ticket["base"])
    for path in (ll.COMMAND, ll.RECEIPT):
        if ll.read_json(path, {}).get("requestId") != ticket["requestId"]:
            raise RuntimeError("视口已更新，请重新预览")


def heartbeat():
    record = ll.read_json(ll.ROOT/"editor-status.json", {})
    if (record.get("map") != "NewMap" or record.get("executors") != 1
            or abs(time.time()-record.get("at", 0)) > 3):
        raise RuntimeError("请在本工程 NewMap 播放，检查唯一执行器")
    return record


def observe(timeout=8):
    """向编辑器的独立截图通道发请求，不触碰施工命令和预览。"""
    heartbeat()
    request = uuid.uuid4().hex
    folder = ll.ROOT/"Observations"
    ll.atomic(folder/(request+".json"), {"requestId": request})
    path = folder/(request+".png")
    deadline = time.monotonic()+timeout
    while time.monotonic() < deadline:
        if path.exists() and path.read_bytes().endswith(b"IEND\xaeB`\x82"):
            return path
        time.sleep(.04)
    (folder/(request+".json")).unlink(missing_ok=True)
    raise TimeoutError("当前视口截图超时")
