"""白盒工作台的一键交付。共用 NewMap 的草案、版本检查与蓝图回执。"""
import os
from pathlib import Path
import subprocess
import threading
import time
import uuid

import draft_workspace
import layout_state as state
import live_layout as ll
import placement_review


def _launch():
    """固定启动器与项目，绝不从浏览器参数拼接进程、路径或命令。"""
    shell = Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
    command = [str(shell), "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
               str(ll.PROJECT/"Scripts/Workbench.ps1"), "-Action", "ExportUE"]
    logs = ll.PROJECT/"Saved/Logs"
    logs.mkdir(parents=True, exist_ok=True)
    # 从 pwsh 或 Python 进程启动 Windows PowerShell 时，沿用 pwsh 7 的模块路径会漏掉内置命令。
    env = {k:v for k,v in os.environ.items() if k.upper() != "PSMODULEPATH"}
    with (logs/"ExportUE-launcher.log").open("ab") as output:
        return subprocess.Popen(command, cwd=ll.PROJECT, stdin=subprocess.DEVNULL, stdout=output,
                                stderr=subprocess.STDOUT, env=env, creationflags=subprocess.CREATE_NO_WINDOW)


def _ready():
    try:
        heart = state.heartbeat()
    except (OSError, ValueError, RuntimeError):
        return False
    if heart.get("yawDegrees") is None:
        return False
    command = ll.read_json(ll.COMMAND, {})
    try:
        receipt = ll.read_json(ll.RECEIPT, {})
    except (ValueError, OSError):
        return False
    return bool(command.get("requestId") and command["requestId"] == receipt.get("requestId"))


def _wake(key, update, verify, timeout=300):
    """播放请求有短期租约。中断、超时、过期时，旧请求不会触发后续导出。"""
    if _ready():
        return
    request = ll.ROOT/"ue-export-play.json"
    reply = ll.ROOT/"ue-export-play-result.json"
    update("launch", "正在启动或连接本工程 UE 5.9")
    started = time.monotonic()
    process = None
    renew = started
    ack = False
    try:
        while time.monotonic()-started < timeout:
            if _ready():
                return
            if time.monotonic() >= renew:
                verify()
                if not ack:
                    ll.atomic(request, dict(id=key, expires=time.time()+10))
                renew = time.monotonic()+2
            if process is None:
                process = _launch()
            if process.poll() not in (None, 0):
                raise RuntimeError("UE 启动失败，请查看 Saved/Logs/ExportUE-launcher.log")
            if not ack:
                result = ll.read_json(reply, {})
                if result.get("id")==key:
                    if result.get("error"):
                        raise RuntimeError(result["error"])
                    ack = True
                    update("play", "正在启动 NewMap，等待唯一蓝图执行器就绪")
                # PowerShell 启动 GUI 后可立即正常退出，不能据此判定 UE 已启动完成。
                # 冷启动时只有本次播放回执和蓝图心跳能可靠表明 NewMap 已准备好。
            time.sleep(.12)
        raise TimeoutError("等待 NewMap 播放超时，未提交本次草案。请查看 Saved/Logs/ExportUE.log")
    finally:
        if ll.read_json(request, {}).get("id")==key:
            request.unlink(missing_ok=True)



def _ensure_details(merged,update,verify,timeout=420):
    """仅一键导出调用。按本工程草案的包摘要入库，浏览器不能传入脚本或文件路径。"""
    digests=sorted({c["cityDetail"]["digest"] for c in merged["components"] if "cityDetail" in c})
    if not digests:
        return
    import city_detail as detail
    drafts=verify()
    require_id=drafts["draftId"],drafts["revision"]
    pending=[]
    for digest in digests:
        d=detail.read(digest,full=True)
        try:
            detail.published(d)
        except ValueError:
            pending.append(digest)
    if not pending:
        return
    request=ll.ROOT/"ue-export-detail.json"
    reply=ll.ROOT/"ue-export-detail-result.json"
    process=None
    for index,digest in enumerate(pending,1):
        key=uuid.uuid4().hex
        update("detail",f"正在连接本工程 UE 并导入 P1 精模 {index}/{len(pending)}")
        job=dict(id=key,digest=digest,draftId=require_id[0],revision=require_id[1])
        end=time.monotonic()+timeout
        renew=0.
        try:
            while time.monotonic()<end:
                if time.monotonic()>=renew:
                    verify()
                    ll.atomic(request,dict(job,expires=time.time()+10))
                    renew=time.monotonic()+2
                if process is None:
                    process=_launch()
                if process.poll() not in (None,0):
                    raise RuntimeError("UE 启动失败，请查看 Saved/Logs/ExportUE-launcher.log")
                result=ll.read_json(reply,{})
                if result.get("id")==key and result.get("digest")==digest:
                    if result.get("ok") is not True:
                        raise RuntimeError(result.get("error") or "P1 精模入库未通过")
                    verify()
                    detail.published(detail.read(digest,full=True))
                    break
                time.sleep(.15)
            else:
                raise TimeoutError("P1 精模入库超时，场景未提交。请确认已加载当前工程的编辑器插件")
        finally:
            if ll.read_json(request,{}).get("id")==key:
                request.unlink(missing_ok=True)


class UEExport:
    """一次只交付一个明确版本。启动 UE 期间继续允许编辑，变更后旧任务自动终止。"""
    def __init__(self, hub):
        self.hub = hub
        self.lock = threading.Lock()
        self.current = {"phase":"idle"}

    def status(self, query):
        with self.lock:
            if query.get("id") and query["id"] != self.current.get("id"):
                raise ValueError("导出任务已切换，请查看当前工作台")
            return self.current.copy()

    def _update(self, phase, message, **details):
        with self.lock:
            self.current.update(phase=phase, message=message, **details)

    def _draft(self):
        d = self.hub.workspace.load()
        if d["draftId"] != self.current["draftId"] or d["revision"] != self.current["revision"]:
            raise ValueError("草案已变化，请从最新版本重新导出")
        state.verify(d["base"])
        return d

    def start(self, request):
        if ll.ROOT.resolve() != (ll.PROJECT/"Saved/LiveLayout/NewMap").resolve():
            raise ValueError("一键导出只能使用本工程 NewMap")
        if set(request) != {"draftId","revision"} or type(request["revision"]) is not int:
            raise ValueError("导出须指定草案及版本号")
        d = self.hub.workspace.load()
        if request["draftId"] != d["draftId"] or request["revision"] != d["revision"]:
            raise ValueError("草案版本已变化，请重新读取")
        if not d["objects"]:
            raise ValueError("场景为空，已阻止覆盖。清空场景请使用手动预览流程。")
        if any(x.get("kind")=="line" for x in d["objects"].values()):
            raise ValueError("请先确定所有墙线尺寸")
        state.verify(d["base"])
        with self.lock:
            if self.current["phase"] not in ("idle","done","error"):
                raise ValueError("已有导出任务在运行")
            key = uuid.uuid4().hex
            self.current = dict(id=key, draftId=d["draftId"], revision=d["revision"],
                                phase="check", message="正在核对草案、手工位移与构件库")
            initial = self.current.copy()
        threading.Thread(target=self._run, args=(key,), daemon=True, name="NewMap export").start()
        return initial

    def _run(self, key):
        start = time.monotonic()
        try:
            with state.write_lock("ue-export"):
                self._deliver(key, start)
        except Exception as error:
            self._update("error", str(error)[:420] or type(error).__name__)

    def _deliver(self, key, start):
        workspace = self.hub.workspace
        target = ll.ROOT/"Exports/NewMap-components.json"
        with state.write_lock():
            draft = self._draft()
            if placement_review.planning_context(ll.ROOT)["issues"]:
                raise ValueError("检测到手工调整冲突，请复核 planning 后再导出")
            old, merged, diff = draft_workspace.candidate(draft)
            ll.compile_scene(merged)
            ll.atomic(target, merged)
        _ensure_details(merged,self._update,self._draft)
        if merged.get("terrain") or old.get("terrain"):
            import site_ue
            self._update("terrain","正在对齐 Landscape 高程并回读地表")
            site_ue.ensure(merged.get("terrain"),_launch,self._draft,old.get("terrain"))
        _wake(key, self._update, self._draft)
        with self.hub.changed, state.write_lock():
            # 开机和着色器编译可能耗时，确认期间网页、MCP、UE 和磁盘未改变输入。
            current = self._draft()
            if ll.read_json(target, None) != merged or draft_workspace.candidate(current)[1] != merged:
                raise ValueError("导出文件或场景有变化，已停止应用")
            state.heartbeat()
            self.hub.trial.clear()
            ref = dict(draftId=current["draftId"], revision=current["revision"])
            modified = bool(diff["put"] or diff["remove"] or old.get("street") != merged.get("street")
                            or old.get("terrain")!=merged.get("terrain"))
            self._update("preview", "正在逐件核对蓝图预览回执")
            preview = workspace.perform(dict(**ref, action="preview"))
            preview_id = preview["result"]["requestId"]
            self._update("apply", "预览已通过，正在装配并校验实体回执", previewId=preview_id)
            try:
                if modified:
                    result = workspace.perform(dict(**ref, action="apply", previewId=preview_id))["result"]
                else:
                    # 重放原布局时保留草案、场景修订、撤销栈和上次批次的恢复点。
                    d = self._draft()
                    state.check_ticket(d["ticket"])
                    result = ll.submit(merged, persist=False, honor_placement_edits=False, expected_base=d["base"], timeout=25)
                    d.update(ticket=None, preview=None)
                    ll.atomic(workspace.path,d)
            finally:
                self.hub.event(dict(snapshot=workspace.snapshot()))
            seconds = round(time.monotonic()-start,2)
            total = (result["parts"]-result.get("streetAnchors",0)+result.get("streetMeshCount",0)
                     -result.get("cityBuildings",0)+result.get("cityInstances",0))
            self._update("done", f"UE 已导入 {total} 件 · {seconds:g} 秒 · 蓝图回执已核对",
                         elapsedSeconds=seconds, parts=total, requestId=result["requestId"],
                         sceneChanged=modified, file=target.relative_to(ll.PROJECT).as_posix())
