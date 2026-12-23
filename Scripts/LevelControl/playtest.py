"""UE 跑测的本机关卡信箱。工作台只发出开始/标记/结束请求，轨迹只由 PIE 实际角色提供。"""
import math
import threading
import time
import uuid

import level_follow
import live_layout as ll

_LOCK = threading.Lock()
ACTIVE = {"starting", "waiting", "recording"}
MAX_SECONDS = 1800


def _paths(root):
    return root / "Playtest" / "request.json", root / "Playtest" / "latest.json"


def status(root):
    request, report = _paths(root)
    req = ll.read_json(request, {})
    if not req or req.get("scope")!=level_follow.current()["scope"]:
        return {"phase": "idle"}
    data = ll.read_json(report, {})
    if data.get("id") != req["id"]:
        data = dict(req, phase="starting", points=[], events=[])
    if data["phase"] in ACTIVE:
        if req.get("stop") and time.time() - req["stop"] > 3:
            data.update(phase="stopped", hint="工作台已结束记录")
        elif time.time() - data.get("at", req["created"]) > 30:
            data.update(phase="offline", hint="未收到 UE 回传，请确认本工程已打开该关卡并使用更新后的编辑器。")
    return data


def dispatch(workspace, body, scope):
    with _LOCK:
        info = level_follow.current()
        root = level_follow.root(info["key"])
        if not scope or scope != info["scope"] or workspace.root != root:
            raise ValueError("跑测关卡已切换，请刷新后重试。")
        request, _ = _paths(root)
        action = body.get("action", "status")
        data = status(root)
        if action == "status":
            return data
        if action == "start":
            if data["phase"] in ACTIVE and data.get("scope") == scope:
                raise ValueError("当前已有跑测，先结束本次记录。")
            draft = workspace.load()
            if (body.get("draftId"), body.get("revision")) != (draft["draftId"], draft["revision"]):
                raise ValueError("草案已改变，请刷新后再跑测。")
            if draft.get("preview"):
                raise ValueError("请先处理现有 UE 预览。")
            req = dict(id=uuid.uuid4().hex, package=info["package"], scope=scope, created=time.time(),
                       draftId=draft["draftId"], revision=draft["revision"], mark=0,
                       live=bool(body.get("live") and info["canSync"]))
        elif action == "edit":
            import play_edit
            req=ll.read_json(request,{})
            if data["phase"]!="recording" or body.get("id")!=req.get("id") or not req.get("live") or req["scope"]!=scope or req.get("stop"):
                raise ValueError("请先在本关卡开始现场协作并进入步行角色。")
            draft=workspace.load()
            if draft["revision"]!=body.get("revision") or data["draftId"]!=body.get("draftId") or draft["draftId"]!=data["draftId"]:
                raise ValueError("跑测或草案版本已变化，请先核对。")
            return play_edit.enqueue(req,body["text"],body.get("target"),body["opId"],body["revision"],"agent")
        else:
            req = ll.read_json(request, {})
            if not req or req.get("scope")!=scope or body.get("id") != req["id"]:
                raise ValueError("跑测记录已更新。")
            if action in ("stop", "mark") and data["phase"] in ACTIVE:
                if action == "stop":
                    req["stop"] = time.time()
                elif data["phase"] == "recording":
                    req["mark"] += 1
                else:
                    raise ValueError("请先进入可步行的角色。")
            else:
                raise ValueError("当前跑测状态不支持该操作。")
        ll.atomic(request, req)
        return status(root)


class Run:
    """只统计实际移动。分段处理重生、传送和接管变化，玩家驻足不会自动报错。"""
    def __init__(self, req, root):
        self.req = req
        self.path = _paths(root)[1]
        self.data = dict(id=req["id"], scope=req["scope"], package=req["package"], created=req["created"],
                         draftId=req["draftId"], revision=req["revision"], phase="waiting",live=req.get("live",False),
                         points=[], events=[], distanceCm=0, seconds=0, segments=0)
        self.last = self.stuck = self.air = None
        self.mark = req["mark"]
        self.last_save = 0
        self.report("waiting", "等待 UE 进入播放")

    def report(self, phase, hint="", force=False):
        now = time.time()
        if not force and self.data["phase"] == phase and self.data.get("hint") == hint and now-self.last_save < 1:
            return
        self.last_save = now
        self.data.update(phase=phase, hint=hint, at=now)
        ll.atomic(self.path, self.data)

    def event(self, kind, pos):
        events = self.data["events"]
        if len(events) < 128:
            events.append(dict(kind=kind, at=self.data["seconds"], positionCm=pos))

    def sample(self, t, pos, moving, falling, actor, mark=False):
        if not all(math.isfinite(v) for v in (t, *pos)):
            return
        pos = [round(v, 1) for v in pos]
        d = self.data
        prior = self.last
        dt = t-prior[0] if prior else 0
        dist = math.dist(pos, prior[1]) if prior else 0
        if not prior or actor != prior[2] or dt < 0 or dt > 2 or dist > max(400, 2200*dt):
            d["segments"] += 1
            self.stuck = self.air = None
            dt = dist = 0
        self.last = (t, pos, actor)
        d["seconds"] = round(d["seconds"]+dt, 2)
        d["distanceCm"] = round(d["distanceCm"]+dist, 1)
        d["positionCm"] = pos
        trail = d["points"]
        if not trail or trail[-1][3] != d["segments"] or math.dist(pos, trail[-1][:3]) >= 15:
            if len(trail) >= 2048:
                trail[:] = trail[::2]
                d["simplified"] = True
            trail.append([*pos, d["segments"], d["seconds"]])
        if mark:
            self.event("player", pos)
        if moving and not falling and dt > 0 and dist/dt < 8:
            if self.stuck is None:
                self.stuck = t
            if t-self.stuck >= 1.2:
                self.event("blocked", pos)
                self.stuck = math.inf
        else:
            self.stuck = None
        if falling:
            self.air = max(pos[2], self.air if self.air is not None else pos[2])
        elif self.air is not None:
            if self.air-pos[2] >= 180:
                self.event("drop", pos)
            self.air = None
        self.report("recording", "实际角色跑测中")

    def finish(self, hint):
        self.report("finished" if self.data["points"] else "empty", hint, True)
