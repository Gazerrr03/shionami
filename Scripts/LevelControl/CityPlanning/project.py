"""河岸街坊的规划事务。只把已采纳的修订和回执保存在工程数据库。"""

from collections import OrderedDict
from contextlib import closing
from copy import deepcopy
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import threading
import time
import uuid
import zlib

from . import kernel


ROOT = Path(__file__).resolve().parents[3]
SAMPLE = ROOT / "Docs/城市形态/河岸街坊协议样例.json"
DEFAULT_DATA = ROOT / "Saved/CityPlanning"
MAP_NAME = "CityPhase1Test"
MAP_PACKAGE = "/Game/AI_layout/level/" + MAP_NAME
TARGETS = ("zone-east", "zone-west")
COMMON = {"protocol", "projectId", "scope", "baseRevision", "opId", "action"}
FIELDS = {
    "preview": {"targetIds", "through", "replaceIds", "protectIds", "ruleId", "ruleVersion", "seed", "overrides"},
    "roadpreview": {"rules", "linkBuildings", "releaseIds", "includeRoutes"},
    "cancel": {"previewId", "previewOpId"},
    "commit": {"previewId", "targetIds"},
    "lock": {"targetIds", "locked"},
    "undo": set(),
    "redo": set(),
}
LIMITS = {
    "minFrontageCm": (100, 4800), "depthCm": (1, 2800), "streetSetbackCm": (0, 2799),
    "floors": (1, 300), "groundHeightCm": (1, 1_000_000), "upperHeightCm": (1, 1_000_000),
}
TTL_SECONDS = 15 * 60


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False)


class Rejected(ValueError):
    def __init__(self, code, message, ids=(), remedy="请重新读取工程并核对选区、规则和版本。"):
        super().__init__(message)
        self.info = dict(code=code, message=message, error=message, objectIds=list(ids),
                         locationCm=None, remedy=remedy)


def validate_identity(project, data, required=True):
    for key in ("protocol", "projectId", "scope"):
        if (required or key in data) and data.get(key) != project[key]:
            raise Rejected("WRONG_SCOPE", "请求与当前城市工程或地图范围不一致。")


def validate_revision(project, data):
    if type(data.get("baseRevision")) is not int or data["baseRevision"] != project["revision"]:
        raise Rejected("STALE_BASE", "工程已经更新，旧预览不能写入。")


def area_for(project, ids, unlock=False):
    if isinstance(ids, list) and len(ids) == 1:
        for area in project["areas"]:
            if area["id"] != ids[0]:
                continue
            if area["id"] not in TARGETS or (area.get("locked") and not unlock):
                raise Rejected("LOCKED", "此区域受保护或已锁定。", ids)
            return area
    raise Rejected("OUTSIDE_SELECTION", "只允许选择东段或西段中的一段。")


def objects(result):
    """楼体的改变也可能只体现为楼层高度变化，不能只对比平面轮廓。"""
    items = {}
    if result:
        for row in result["generated"]:
            items[row["parcelId"]] = row["parcelCm"]
            if "buildingId" in row:
                items[row["buildingId"]] = (row["footprintCm"], row["doorCm"], result["rules"])
    return items


def difference(before, after):
    return dict(addedIds=sorted(after.keys() - before.keys()),
                changedIds=sorted(k for k in before.keys() & after.keys() if before[k] != after[k]),
                removedIds=sorted(before.keys() - after.keys()))


def validate_inputs(project, req):
    area = area_for(project, req.get("targetIds"))
    zone = area["id"]
    if req.get("through") not in ("parcel", "building"):
        raise Rejected("INVALID_INPUT", "当前可生成到宗地或楼体。")
    rule = project["rules"][0]
    if (req.get("ruleId") != rule["id"] or type(req.get("ruleVersion")) is not int
            or req["ruleVersion"] != rule["version"]):
        raise Rejected("STALE_RULE", "规则标识或版本不匹配。")
    if type(req.get("seed")) is not int or not 0 <= req["seed"] <= 2**31 - 1:
        raise Rejected("INVALID_INPUT", "种子须为非负的 32 位有符号整数。")
    old = objects(project["results"].get(zone))
    for field in ("replaceIds", "protectIds"):
        values = req.get(field, [])
        if (not isinstance(values, list) or not all(isinstance(v, str) for v in values)
                or len(set(values)) != len(values)):
            raise Rejected("INVALID_INPUT", "对象清单包含无效或重复的标识。")
    if set(req.get("replaceIds", [])) != old.keys():
        raise Rejected("OUTSIDE_SELECTION", "替换清单必须逐项匹配本区原有的宗地与楼栋。", [zone])
    protected = set(req.get("protectIds", []))
    if protected & (old.keys() | {zone}):
        raise Rejected("LOCKED", "保护对象与本次写入范围重叠。", [zone])
    known = {entry["id"] for entry in project["areas"] + project["edges"] + project["nodes"]}
    for item in project["results"].values():
        known.update(objects(item))
    if protected - known:
        raise Rejected("OUTSIDE_SELECTION", "保护清单含当前工程中不存在的对象。")
    parameters = req.get("overrides", {})
    if not isinstance(parameters, dict) or parameters.keys() - LIMITS.keys():
        raise Rejected("INVALID_INPUT", "只允许调整面宽、进深、退界、层数和层高。")
    for key, value in parameters.items():
        low, high = LIMITS[key]
        if (type(value) not in (int, float) or not low <= value <= high or not math.isfinite(value)
                or key == "floors" and type(value) is not int):
            raise Rejected("INVALID_INPUT", "参数超出允许范围 " + key, [zone])
    rules = {**rule, **parameters}
    width = area["polygonCm"][1][0] - area["polygonCm"][0][0]
    if rules["minFrontageCm"] > width or rules["depthCm"] + rules["streetSetbackCm"] > 2800:
        raise Rejected("OUTSIDE_SELECTION", "面宽或退界加进深超出目标用地。", [zone])
    return area, rules


def verify_geometry(zone, rows, through):
    """验证求解结果的归属和边界，越界、空结果、ID 重复都不能进入候选。"""
    points = zone["polygonCm"]
    (x0, y0), (x1, y1) = points[0], points[2]
    name = zone["id"].split("-")[1]
    bad = Rejected("OUTSIDE_SELECTION", "生成几何或标识超出选区。", [zone["id"]])
    if not 1 <= len(rows) <= 48:
        raise bad
    for index, row in enumerate(rows, 1):
        if row["parcelId"] != f"{name}-p{index}":
            raise bad
        rings = [row["parcelCm"]]
        if through == "building":
            if row["buildingId"] != f"{name}-b{index}":
                raise bad
            rings.append(row["footprintCm"])
        elif "buildingId" in row or "footprintCm" in row or "doorCm" in row:
            raise bad
        if any(len(ring) < 3 for ring in rings):
            raise bad
        if through == "building":
            rings.append([row["doorCm"]])
        if any(not (x0 <= p[0] <= x1 and y0 <= p[1] <= y1) for ring in rings for p in ring):
            raise bad


class Project:
    """SQLite 单事务追加修订。历史仅保存修订号，撤销与重做也生成新修订。"""

    def __init__(self, root=DEFAULT_DATA, *, key="river", name=None):
        if key != "river" and not re.fullmatch(r"city_[a-f0-9]{12}", key):
            raise Rejected("PROJECT_NOT_FOUND", "找不到城市工程。")
        root = Path(root)
        root.mkdir(parents=True, exist_ok=True)
        self.path = root / (key + ".sqlite3")
        self.lock = threading.Condition()
        self.pending = {}
        self.latest = {}
        self.tickets = {}
        self.replies = OrderedDict()
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS revisions (
                revision INTEGER PRIMARY KEY, op TEXT UNIQUE, signature TEXT,
                snapshot TEXT NOT NULL, undo TEXT NOT NULL, redo TEXT NOT NULL)""")
            if not db.execute("SELECT 1 FROM revisions LIMIT 1").fetchone():
                if key == "river":
                    project = json.loads(SAMPLE.read_text(encoding="utf-8-sig"))["project"]
                elif name is not None:
                    from .roads import initial_rules
                    project = dict(protocol="city/1", projectId=key, name=name, kind="blank", revision=1,
                                   unit="cm", nodes=[], edges=[], areas=[], rules=[])
                    project["street"] = initial_rules(project)
                else:
                    raise Rejected("PROJECT_NOT_FOUND", "城市工程缺少修订记录。")
                project.update(results={}, versions={}, deleted={}, scope=MAP_NAME, mapName=MAP_NAME, mapPackage=MAP_PACKAGE)
                for area in project["areas"]:
                    area.setdefault("locked", False)
                initial = dict(project=project, canUndo=False, canRedo=False, ueSubmissions=0)
                db.execute("INSERT INTO revisions VALUES (?,NULL,NULL,?,'[]','[]')",
                           (project["revision"], encode(initial)))

    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA temp_store=MEMORY")
        return db

    def snapshot(self):
        with closing(self.connect()) as db:
            return json.loads(db.execute("SELECT snapshot FROM revisions ORDER BY revision DESC LIMIT 1").fetchone()[0])

    def dispatch(self, route, req):
        if not isinstance(req, dict):
            raise Rejected("INVALID_INPUT", "请求须为 JSON 对象。")
        if route not in FIELDS:
            current = self.snapshot()
            validate_identity(current["project"], req, required=False)
            if route == "snapshot":
                return current
            if route == "blockexample":
                from .frontage import example
                return dict(rules=example())
            if route == "roadread":
                from . import road_editor
                if "baseRevision" in req:
                    validate_revision(current["project"], req)
                return road_editor.review(current["project"])
            if route == "capabilities":
                return dict(protocol="city/1", kernel=kernel.status(), ueConnected=False,
                            through=["parcel", "building"], targets=list(TARGETS) if current["project"]["areas"] else [], limits=LIMITS,
                            ruleVersions={r["id"]: r["version"] for r in current["project"]["rules"]})
            if route == "polyline":
                points = req.get("pointsCm")
                if not isinstance(points, list) or not 2 <= len(points) <= 512:
                    raise Rejected("INVALID_INPUT", "测线需要 2 到 512 个坐标。")
                try:
                    return kernel.split_polyline(points, req.get("atCm"))
                except ValueError as exc:
                    raise Rejected("INVALID_GEOMETRY", str(exc)) from exc
            raise Rejected("UNKNOWN_ROUTE", "不支持该操作。")
        op = req.get("opId")
        if not isinstance(op, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", op):
            raise Rejected("INVALID_INPUT", "需要有效且唯一的操作号。")
        action = "generate" if route == "preview" else route
        if req.get("action", action) != action or req.keys() - COMMON - FIELDS[route]:
            raise Rejected("INVALID_INPUT", "操作与字段不匹配。")
        signature = hashlib.sha256(encode([route, req]).encode("utf-8")).hexdigest()
        with self.lock:
            while op in self.pending:
                self.lock.wait()
            with closing(self.connect()) as db, db:
                if route not in ("preview", "roadpreview", "cancel"):
                    db.execute("BEGIN IMMEDIATE")
                state = db.execute("SELECT * FROM revisions ORDER BY revision DESC LIMIT 1").fetchone()
                project = json.loads(state["snapshot"])["project"]
                validate_identity(project, req)
                prior = db.execute("SELECT signature,snapshot FROM revisions WHERE op=?", (op,)).fetchone()
                if prior or op in self.replies:
                    digest, response = prior or self.replies[op]
                    if digest != signature:
                        raise Rejected("OP_CONFLICT", "同一操作号不能用于不同请求。")
                    return json.loads(zlib.decompress(response) if isinstance(response, bytes) else response)
                validate_revision(project, req)
                if route == "cancel":
                    return self.cancel(req, signature)
                if route not in ("preview", "roadpreview"):
                    result = self.persist(db, state, project, route, req, signature)
                    db.commit()
                    self.tickets.clear()
                    self.latest.clear()
                    return result
                if route == "roadpreview":
                    zone = "street"
                else:
                    area, rules = validate_inputs(project, req)
                    zone = area["id"]
                self.pending[op] = zone
                self.latest[zone] = op
                self.tickets.pop(zone, None)

        # 求解时释放写锁。迟到的求解只能丢弃，不能恢复已取消、已替换或旧版本的候选。
        try:
            if zone == "street":
                from . import road_editor
                candidate = road_editor.review(project, req)
                result = dict(candidate, writeAreaIds=[zone, *candidate["linkedResults"]])
            else:
                try:
                    data = kernel.solve(deepcopy(area), deepcopy(rules), req["through"])
                    verify_geometry(area, data["generated"], req["through"])
                except Rejected:
                    raise
                except ValueError as exc:
                    raise Rejected("INVALID_GEOMETRY", str(exc), [zone]) from exc
                candidate = dict(areaId=zone, through=req["through"], seed=req["seed"], rules=rules,
                                 metrics=data["metrics"], generated=data["generated"], issues=data["issues"])
                for issue in candidate["issues"]:
                    issue.setdefault("objectIds", [zone])
                    issue.setdefault("locationCm", area["polygonCm"][0])
                    issue.setdefault("remedy", "请减小进深或减少楼层后重新预览。")
                if "street" in project:
                    from . import road_editor
                    candidate["issues"].extend(road_editor.building_issues(project, zone, candidate))
                diff = difference(objects(project["results"].get(zone)), objects(candidate))
                result = dict(**candidate, **diff, writeAreaIds=[zone])
            result.update(opId=op, previewId=uuid.uuid4().hex, baseRevision=project["revision"],
                          protectedUnchanged=True, commitAllowed=not candidate["issues"])
            with self.lock:
                validate_revision(self.snapshot()["project"], req)
                if self.latest.get(zone) != op:
                    raise Rejected("SUPERSEDED", "该预览已取消或被较新的请求替代。")
                self.tickets[zone] = (result["previewId"], time.monotonic() + TTL_SECONDS, deepcopy(req), candidate)
                return self.remember(op, signature, result)
        finally:
            with self.lock:
                self.pending.pop(op, None)
                self.lock.notify_all()

    def remember(self, op, signature, result):
        wire = encode(result)
        # 完整路网试算可包含数千个派生件，只为重试保留压缩回执。
        self.replies[op] = signature, zlib.compress(wire.encode(), 1) if len(wire) > 32768 else wire
        if len(self.replies) > 256:
            self.replies.popitem(last=False)
        return json.loads(wire)

    def ticket(self, req):
        for zone, (key, expiry, original, candidate) in self.tickets.items():
            if req.get("previewId") == key:
                if expiry <= time.monotonic():
                    raise Rejected("EXPIRED_PREVIEW", "预览已过期，请重新生成。")
                return zone, original, candidate
        raise Rejected("INVALID_PREVIEW", "预览不存在、已取消或已被替换。")

    def cancel(self, req, signature):
        if "previewOpId" in req and "previewId" not in req:
            task = req["previewOpId"]
            zone = self.pending.get(task) if isinstance(task, str) else None
            if not zone or self.latest.get(zone) != task:
                raise Rejected("INVALID_PREVIEW", "没有匹配的进行中预览。")
        else:
            zone, _, _ = self.ticket(req)
        self.latest.pop(zone, None)
        self.tickets.pop(zone, None)
        return self.remember(req["opId"], signature, dict(cancelled=True, previewId=req.get("previewId")))

    def persist(self, db, state, project, route, req, signature):
        undo, redo = json.loads(state["undo"]), json.loads(state["redo"])
        revision = project["revision"]
        if route in ("undo", "redo"):
            source, dest = (undo, redo) if route == "undo" else (redo, undo)
            if not source:
                raise Rejected("NO_HISTORY", "当前没有可用的历史记录。")
            historical = db.execute("SELECT snapshot FROM revisions WHERE revision=?", (source.pop(),)).fetchone()
            after = json.loads(historical[0])["project"]
            dest.append(revision)
        else:
            after = deepcopy(project)
            if route == "lock":
                area = area_for(after, req.get("targetIds"), unlock=True)
                if type(req.get("locked")) is not bool or area["locked"] == req["locked"]:
                    raise Rejected("INVALID_INPUT", "请指定新的锁定状态。")
                area["locked"] = req["locked"]
            else:
                zone, original, candidate = self.ticket(req)
                validate_revision(project, original)
                if req.get("targetIds", [zone]) != [zone]:
                    raise Rejected("OUTSIDE_SELECTION", "采纳范围与预览不一致。")
                if candidate["issues"]:
                    issue = candidate["issues"][0]
                    raise Rejected(issue["code"], issue["message"], issue.get("objectIds", [zone]))
                if zone == "street":
                    from . import road_editor
                    road_editor.validate(project, candidate["rules"])
                    for linked in candidate["linkedResults"]:
                        area_for(project, [linked])
                    after["street"] = candidate["rules"]
                    after["results"].update(candidate["linkedResults"])
                    if "frontage" in candidate["geometry"]:
                        from .frontage import inventory
                        after["frontageIndex"] = inventory(candidate["geometry"]["frontage"])
                    else:
                        after.pop("frontageIndex", None)
                else:
                    area, rules = validate_inputs(project, original)
                    if area["id"] != zone or candidate["rules"] != rules:
                        raise Rejected("OUTSIDE_SELECTION", "采纳范围或规则与预览不一致。")
                    after["results"][zone] = candidate
            undo.append(revision)
            redo.clear()

        def indexed(p):
            rows = {item["id"]: item for item in p["areas"]}
            for result in p["results"].values():
                rows.update(objects(result))
            if "street" in project or "street" in after:
                from . import road_editor
                rows.update(road_editor.indexed(road_editor.current(p)))
                rows.update(p.get("frontageIndex", {}))
            return rows

        diff = difference(indexed(project), indexed(after))
        after["revision"] = revision + 1
        after["versions"] = dict(project["versions"])
        after["deleted"] = dict(project["deleted"])
        for key in diff["addedIds"] + diff["changedIds"]:
            after["versions"][key] = revision + 1
            after["deleted"].pop(key, None)
        for key in diff["removedIds"]:
            after["versions"].pop(key, None)
            after["deleted"][key] = revision + 1
        result = dict(project=after, opId=req["opId"], canUndo=bool(undo), canRedo=bool(redo),
                      ueSubmissions=0, undoStepsAdded=int(route in ("commit", "lock")), **diff)
        db.execute("INSERT INTO revisions VALUES (?,?,?,?,?,?)",
                   (revision + 1, req["opId"], signature, encode(result), encode(undo), encode(redo)))
        return result
