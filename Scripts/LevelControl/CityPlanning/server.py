"""仅绑定本机的城市工程 HTTP 与 SSE 服务，不启动 UE 或原工作台。"""

import argparse
from collections import OrderedDict
import hashlib
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import secrets
import socket
import threading
import time
from urllib.parse import parse_qs, urlsplit
import uuid
import webbrowser

from .project import (DEFAULT_DATA, MAP_NAME, MAP_PACKAGE, ROOT, Project, Rejected, encode,
                      validate_identity, validate_inputs, validate_revision)
from .roads import describe
from .frontage import ground
from .workspace import MAX_WORK, Projects


from .asset_library import AssetLibrary


WEB = Path(__file__).resolve().parents[1] / "Web/City"
PREFIX = "/city/v1/"
MIME = {"html": "text/html", "js": "text/javascript", "css": "text/css"}
MAX_BODY = 128 * 1024
QA_PATH = ROOT / "Saved/Temp/CityPhase1UE/LL59_ExportQA_River/Saved/Temp/CityPreview"
ART_PATH = ROOT / "Saved/Temp/CityPhase7ArtUE/LL59_ExportQA_River/Saved/Temp/CityPreview"
HUDSON_PATH = ROOT / "Saved/Temp/CityHudsonUE/LL59_ExportQA_River/Saved/Temp/Hudson"
HUDSON_DISTRICT_PATH = ROOT / "Saved/Temp/CityHudsonStreetUE/LL59_ExportQA_River/Saved/Temp/Hudson"
STUDIO_PATH = ROOT / "Saved/Temp/CityPhase7UE/LL59_ExportQA_River/Saved/Temp/CityPreview"
QA_TIMEOUT = 10


class QADisplay:
    """只向指定 QA 测试图发送临时体量。客户端不能指定路径、会话、几何或 UE 操作。"""

    def __init__(self, root, *, studio=False, art=False):
        self.path = ART_PATH if art else STUDIO_PATH if studio else QA_PATH
        self.enabled = Path(root).resolve() == DEFAULT_DATA.resolve()
        self.lock = threading.Lock()
        self.replies = OrderedDict()
        self.last_session = None
        self.last_wire = 0

    def wire_revision(self, session, revision):
        """测试图为多个工程共用，按会话维护回执序号。工程基线仍由各自的 SQLite 校验。"""
        if session != self.last_session:
            self.last_session, self.last_wire = session, 0
            for name in ("ready.json", "receipt.json"):
                prior = self.read(name)
                number = prior.get("latestRevision", prior.get("revision"))
                if (prior.get("session") == session and prior.get("mapName") == MAP_NAME
                        and type(number) is int and 0 <= number < 2**53):
                    self.last_wire = max(self.last_wire, number)
        self.last_wire = max(revision, self.last_wire)
        return self.last_wire

    def read(self, name):
        if not self.enabled:
            return {}
        path = self.path / name
        try:
            limit = 4 * 1024 * 1024 if name == "receipt.json" else 512 * 1024
            if path.resolve() != path or not 0 < path.stat().st_size <= limit:
                return {}
            result = json.loads(path.read_text(encoding="utf-8-sig"))
            return result if isinstance(result, dict) else {}
        except (OSError, ValueError, RecursionError):
            return {}

    def ready(self):
        signal = self.read("ready.json")
        session = signal.get("session")
        if (signal.get("ready") is True and signal.get("mapName") == MAP_NAME
                and signal.get("mapPackage") == MAP_PACKAGE
                and isinstance(session, str) and re.fullmatch(r"[a-f0-9]{32}", session)
                and type(signal.get("pid")) is int and signal["pid"] > 0
                and type(signal.get("at")) in (float, int) and time.time()-5 <= signal["at"] <= time.time()+1):
            return session
        return None

    @staticmethod
    def expected(results):
        boxes = {}
        for result in results.values():
            if result["through"] == "parcel":
                continue
            height = result["metrics"]["heightCm"]
            if height > 100000:
                raise Rejected("BUDGET_EXCEEDED", "测试图的临时楼体不得高于 1000 米。")
            for row in result["generated"]:
                a, _, c, _ = row["footprintCm"]
                boxes[row["buildingId"]] = [(a[0]+c[0])/2, (a[1]+c[1])/2, 0, c[0]-a[0], c[1]-a[1], height]
        return boxes

    @staticmethod
    def verify(answer, packet, boxes):
        invalid = Rejected("RECEIPT_MISMATCH", "UE 回读与本次临时体量不符，未确认显示。")
        if (any(answer.get(k) != packet[k] for k in ("requestId", "session", "mapName", "revision"))
                or type(answer.get("revision")) is not int):
            raise invalid
        if answer.get("ok") is not True:
            raise Rejected("DISPLAY_REJECTED", "UE 未能确认本次请求，请检查测试图和工程版本。")
        if "survey" in packet:
            survey = answer.get("survey")
            if (not isinstance(survey, dict) or not isinstance(survey.get("pointCm"), list)
                    or len(survey["pointCm"]) != 2 or type(survey.get("errorCm")) not in (float, int)
                    or not 0 <= survey["errorCm"] <= .01 or type(answer.get("buildingCount")) is not int
                    or not 0 <= answer["buildingCount"] <= 84):
                raise invalid
            for value, target in zip(survey["pointCm"], packet["survey"]["pointCm"]):
                if type(value) not in (int, float) or not target - .01 <= value <= target + .01:
                    raise invalid
            return dict(ok=True, buildingCount=answer["buildingCount"], revision=packet["revision"],
                        survey=dict(pointCm=survey["pointCm"], errorCm=survey["errorCm"]),
                        message="测试图已核对切点坐标，原有临时体量保持不变。")
        measured = answer.get("measured")
        if (type(answer.get("buildingCount")) is not int or answer["buildingCount"] != len(boxes)
                or not isinstance(measured, list) or len(measured) != len(boxes)):
            raise invalid
        seen = set()
        for row in measured:
            if (not isinstance(row, dict) or not isinstance(row.get("id"), str)
                    or row["id"] not in boxes or row["id"] in seen
                    or type(row.get("errorCm")) not in (int, float) or not 0 <= row["errorCm"] < .01
                    or any(not isinstance(row.get(k), list) or len(row[k]) != 3 for k in ("positionCm", "sizeCm"))):
                raise invalid
            seen.add(row["id"])
            for actual, target in zip(row["positionCm"] + row["sizeCm"], boxes[row["id"]]):
                if type(actual) not in (int, float) or not target - .01 < actual < target + .01:
                    raise invalid
        result = dict(ok=True, buildingCount=len(boxes), revision=packet["revision"],
                      message=f"测试图已显示 {len(boxes)} 栋临时体量" if boxes else "测试图已清空临时体量")
        if "roadComponents" in packet:
            count = answer.get("roadCount")
            if type(count) is not int or count != len(packet["roadComponents"]):
                raise Rejected("RECEIPT_MISMATCH", "UE 道路构件回读数量不一致。")
            result.update(roadCount=count, roadBatches=answer.get("roadBatches"),
                          roadTriangles=answer.get("roadTriangles"), roadBoundsCm=answer.get("roadBoundsCm"),
                          message=f"测试图已显示 {count} 个道路构件和 {len(boxes)} 栋楼")
            if "frontageBuildings" in packet:
                planned = packet["frontageBuildings"]
                if "frontageGround" in packet:
                    surfaces = answer.get("frontageGroundCount")
                    if type(surfaces) is not int or surfaces != len(packet["frontageGround"]):
                        raise Rejected("RECEIPT_MISMATCH", "UE 地块和通院巷的回读数量不一致。")
                    result["frontageGroundCount"] = surfaces
                buildings, instances, batches = (answer.get(k) for k in ("frontageCount", "frontageInstances", "frontageBatches"))
                task, node, digest, bounds = (answer.get(k) for k in ("frontageTaskId", "frontageNode", "frontageDigest", "frontageBoundsCm"))
                if (type(buildings) is not int or buildings != len(planned)
                        or type(instances) is not int or type(batches) is not int
                        or (not planned and (instances or batches or any(x is not None for x in (task, node, digest, bounds))))):
                    raise Rejected("RECEIPT_MISMATCH", "街坊楼栋数量或清空回执不一致。")
                if planned:
                    if (not 0 < batches <= instances or instances < buildings
                            or type(task) is not int or task < 0 or node != "CreatePoints → CityFrontage"
                            or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{16}", digest)
                            or not isinstance(bounds, list) or len(bounds) != 2
                            or any(not isinstance(p, list) or len(p) != 3
                                   or any(type(v) not in (int, float) or not -2e6 < v < 2e6 for v in p) for p in bounds)
                            or any(a >= b for a, b in zip(*bounds))):
                        raise Rejected("RECEIPT_MISMATCH", "UE 建筑图未返回有效的任务、点位和实例范围。")
                    for row in planned:
                        for x, y in row["footprintCm"]:
                            if not all(a-2 <= v <= b+2 for v, a, b in zip([x, y, row["zCm"]], *bounds)):
                                raise Rejected("RECEIPT_MISMATCH", "UE 实例范围未覆盖建筑基底。")
                        if row["zCm"] + row["heightCm"] > bounds[1][2] + 2:
                            raise Rejected("RECEIPT_MISMATCH", "UE 最高楼层未达到指定高度。")
                result.update(frontageCount=buildings, frontageInstances=instances, frontageBatches=batches,
                              frontageTaskId=task, frontageNode=node, frontageDigest=digest, frontageBoundsCm=bounds,
                              message=f"测试图已显示 {count} 个道路构件和 {len(boxes)+buildings} 栋楼")
                if any("detail" in b for b in planned):
                    from .refinement import verify_detail
                    result.update(verify_detail(answer, planned))
                for key in ("focusBuildingId", "focusView", "focusFloor"):
                    if key in packet:
                        if type(answer.get(key)) is not type(packet[key]) or answer[key] != packet[key]:
                            raise Rejected("RECEIPT_MISMATCH", "UE 近景楼栋或楼层与当前选择不一致。")
                        result[key] = answer[key]
            if "pcg" in packet:
                trees = answer.get("pcgCount")
                candidates = answer.get("pcgCandidates")
                options = packet["pcg"]
                seed, spacing = answer.get("pcgSeed"), answer.get("pcgSpacingCm")
                task, node, digest = (answer.get(key) for key in ("pcgTaskId", "pcgNode", "pcgDigest"))
                has_result = (type(task) is int and task >= 0 and node == "CreatePoints → SelfPruning"
                              and isinstance(digest, str) and re.fullmatch(r"[0-9a-f]{16}", digest))
                if (type(trees) is not int or type(candidates) is not int or not 0 <= trees <= candidates <= 32000
                        or trees > 8000 or (candidates and (not has_result or not trees))
                        or (not candidates and any(v is not None for v in (task, node, digest)))
                        or (options["enabled"] and (type(seed) is not int or seed != options["seed"]
                                                   or type(spacing) not in (float, int) or spacing != options["spacingCm"]))
                        or (not options["enabled"] and (candidates or seed is not None or spacing is not None))):
                    raise Rejected("RECEIPT_MISMATCH", "UE PCG 回读与请求不一致，请重新预览。")
                result.update(pcgCount=trees, pcgCandidates=candidates, pcgSeed=seed, pcgSpacingCm=spacing,
                              pcgTaskId=task, pcgNode=node, pcgDigest=digest)
                if "courtyardTreeCount" in answer:
                    yard = answer["courtyardTreeCount"]
                    total = answer.get("courtyardCandidates", 0)
                    task = answer.get("courtyardTaskId")
                    if (type(yard) is not int or type(total) is not int or not 0 <= yard <= total <= 32000
                            or (total and (not yard or type(task) is not int or task < 0
                                           or not options["enabled"] or not packet.get("frontageGround")))
                            or (not total and task is not None)):
                        raise Rejected("RECEIPT_MISMATCH", "院内树 PCG 任务或实例数不匹配。")
                    result.update(courtyardTreeCount=yard, courtyardCandidates=total, courtyardTaskId=task)
        return result

    def send_packet(self, packet, timeout=QA_TIMEOUT):
        packet["expires"] = time.time() + timeout
        temp = self.path / (packet["requestId"] + ".tmp")
        try:
            with temp.open("x", encoding="utf-8") as stream:
                stream.write(encode(packet))
            temp.replace(self.path / "preview.json")
        except OSError as exc:
            temp.unlink(missing_ok=True)
            raise Rejected("DISPLAY_FAILED", "未能写入测试图的临时请求。") from exc

    def receive(self, packet, timeout=QA_TIMEOUT):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            answer = self.read("receipt.json")
            if answer.get("requestId") == packet["requestId"]:
                if self.ready() != packet["session"]:
                    raise Rejected("UE_OFFLINE", "测试图会话已失效，未能确认显示。")
                return answer
            time.sleep(.05)
        raise Rejected("RECEIPT_TIMEOUT", "未收到匹配的 UE 回读，请核对测试图。")

    def district(self, saved, grid):
        """与预览共用单槽队列。仅取 PCG 中心线，不改变当前显示。"""
        with self.lock:
            session = self.ready()
            if not session or self.read("ready.json").get("districtEditing") is not True:
                return None
            if saved.get("mapName") != MAP_NAME or saved.get("mapPackage") != MAP_PACKAGE:
                raise Rejected("WRONG_SCOPE", "片区仅能连接独立城市测试图。")
            packet = dict(requestId=uuid.uuid4().hex, session=session, mapName=MAP_NAME,
                          mapPackage=MAP_PACKAGE, revision=self.wire_revision(session, saved["revision"]), district=grid)
            self.send_packet(packet)
            answer = self.receive(packet)
            if (answer.get("ok") is not True
                    or any(answer.get(k) != packet[k] for k in ("requestId", "session", "mapName", "revision"))
                    or type(answer.get("revision")) is not int
                    or type(answer.get("districtTaskId")) is not int or answer["districtTaskId"] < 0
                    or answer.get("districtNode") != "CreatePoints → CityDistrict"
                    or not isinstance(answer.get("districtLines"), list)):
                raise Rejected("RECEIPT_MISMATCH", "片区 PCG 任务回读不匹配，请重新试排。")
            if packet["revision"] != saved["revision"]:
                answer = dict(answer, revision=saved["revision"], wireRevision=packet["revision"])
            return answer

    def submit(self, project, data, *, trial=None):
        fields = {"protocol", "projectId", "scope", "baseRevision", "opId", "previewId", "survey", "roads", "focusBuildingId", "focusView", "focusFloor"}
        if (not isinstance(data, dict) or data.keys() - fields or not isinstance(data.get("opId"), str)
                or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", data["opId"])):
            raise Rejected("INVALID_INPUT", "临时演示只接受工程版本、操作号和预览号或测线。")
        if ("focusView" in data and ("focusBuildingId" not in data or data["focusView"] not in ("facade", "roof", "interior"))
                or "focusFloor" in data and (data.get("focusView") != "interior" or type(data["focusFloor"]) is not int)):
            raise Rejected("INVALID_INPUT", "请从当前楼栋选择有效的取景方式和楼层。")
        if "focusBuildingId" in data and (not data.get("roads") or not isinstance(data["focusBuildingId"], str)):
            raise Rejected("INVALID_INPUT", "请从当前沿街楼栋中选择预览焦点。")
        if "roads" in data and data["roads"] is not True:
            raise Rejected("INVALID_INPUT", "需要有效的道路预览标志。")
        if "survey" in data and ("previewId" in data or "roads" in data):
            raise Rejected("INVALID_INPUT", "测线和楼体预览必须分开发送。")
        # 单槽命令文件一次只等待一份回执。等待期间释放规划锁，浏览和编辑不依赖 UE。
        with self.lock:
            with project.lock:
                saved = project.snapshot()["project"]
                validate_identity(saved, data)
                validate_revision(saved, data)
                op = (saved["projectId"], data["opId"])
                session = self.ready()
                if not session or saved.get("mapName") != MAP_NAME or saved.get("mapPackage") != MAP_PACKAGE:
                    raise Rejected("UE_OFFLINE", "独立 UE 测试图尚未就绪。")
                signature = data if trial is None else (data, hashlib.sha256(encode(trial["rules"]).encode()).hexdigest())
                if op in self.replies:
                    original, previous, result = self.replies[op]
                    if original != signature or previous != session:
                        raise Rejected("OP_CONFLICT", "请求或测试图会话已变化，请重新发起演示。")
                    if not result:
                        raise Rejected("UNCONFIRMED", "上次演示未确认，请核对测试图。")
                    return result
                results = saved["results"]
                road_data = trial
                if trial is not None:
                    results = {**results, **trial["linkedResults"]}
                if "previewId" in data:
                    zone, request, candidate = project.ticket(data)
                    validate_revision(saved, request)
                    if (zone == "street") != bool(data.get("roads")):
                        raise Rejected("INVALID_PREVIEW", "预览与当前工具不匹配。")
                    if candidate["issues"]:
                        raise Rejected(candidate["issues"][0]["code"], "请先处理试排中的超限项。", [zone])
                    if zone == "street":
                        road_data = candidate
                        results = {**results, **candidate["linkedResults"]}
                    else:
                        validate_inputs(saved, request)
                        results = {**results, zone: candidate}
                packet = dict(requestId=uuid.uuid4().hex, session=session, mapName=MAP_NAME,
                              mapPackage=MAP_PACKAGE, revision=saved["revision"])
                if "survey" in data:
                    survey = data["survey"]
                    if (not isinstance(survey, dict) or set(survey) != {"pointsCm", "atCm"}
                            or type(survey["atCm"]) not in (float, int)):
                        raise Rejected("INVALID_INPUT", "请提供测线坐标和切分里程。")
                    split = project.dispatch("polyline", survey)
                    packet["survey"] = dict(pointsCm=survey["pointsCm"], atCm=split["atCm"], pointCm=split["pointCm"])
                    boxes = {}
                else:
                    boxes = self.expected(results)
                    packet["results"] = results
                    if data.get("roads") or "street" in saved:
                        if self.read("ready.json").get("roadEditing") is not True:
                            raise Rejected("UE_OFFLINE", "测试图未加载道路预览模块。")
                        if road_data is None:
                            from .road_editor import review
                            road_data = review({**saved, "results": results})
                        if road_data["issues"]:
                            raise Rejected("ROAD_COLLISION", "请先处理路网与保留物的冲突。")
                        # 只发送求解器输出的数值几何，客户端没有指定资产或路径的权限。
                        keys = ("id", "generatedBy", "role", "kind", "streetPart", "positionCm", "sizeCm", "yawDegrees", "planFootprintsCm")
                        packet["roadComponents"] = [{k: component[k] for k in keys if k in component}
                                                    for component in road_data["geometry"]["components"]]
                        buildings = road_data["geometry"].get("frontage", {}).get("buildings", [])
                        if (any(b.get("detail", {}).get("modules") for b in buildings)
                                and self.read("ready.json").get("moduleEditing") is not True):
                            raise Rejected("PCG_UNAVAILABLE", "请从立面模块入口打开新版 UE 测试图。")
                        if (any(b.get("detail", {}).get("author") for b in buildings)
                                and self.read("ready.json").get("authorEditing") is not True):
                            raise Rejected("PCG_UNAVAILABLE", "请用建筑修改入口打开带原版材质的独立测试图。")
                        if "focusBuildingId" in data or any(b.get("detail", {}).get("studio") for b in buildings):
                            if self.read("ready.json").get("studioEditing") is not True:
                                raise Rejected("PCG_UNAVAILABLE", "请通过单栋精修入口打开新版 UE 测试窗口。")
                            if "focusBuildingId" in data:
                                focus = next((b for b in buildings if b["id"] == data["focusBuildingId"]), None)
                                if focus is None:
                                    raise Rejected("INVALID_INPUT", "楼栋不在本次试排范围内。")
                                packet.update(focusBuildingId=focus["id"], focusView=data.get("focusView", "facade"))
                                if packet["focusView"] == "interior":
                                    floor = data.get("focusFloor", 1)
                                    detail = focus.get("detail", {})
                                    if (not 1 <= floor <= focus["floors"] or not detail or detail.get("fallback")
                                            or floor > 1 and not (detail.get("studio") or detail.get("author"))):
                                        raise Rejected("INVALID_INPUT", "请先为本栋设置有效室内，再预览该楼层。")
                                    packet["focusFloor"] = floor
                        if self.read("ready.json").get("frontageEditing") is True:
                            fields = ("id", "parcelId", "blockId", "roadId", "footprintCm", "zCm",
                                      "doorCm", "streetCm", "heightCm", "floors")
                            if any("detail" in b for b in buildings):
                                if self.read("ready.json").get("detailEditing") is not True:
                                    raise Rejected("PCG_UNAVAILABLE", "请使用支持单栋精修的 UE 测试窗口。")
                                fields += ("detail",)
                            packet["frontageBuildings"] = [{key: row[key] for key in fields} for row in buildings]
                            packet["frontageGround"] = ground(road_data["geometry"], road_data["rules"].get("frontage"))
                        elif buildings:
                            raise Rejected("PCG_UNAVAILABLE", "当前测试图未加载街坊建筑 PCG，请打开新版独立测试图。")
                        pcg = road_data["rules"].get("pcg")
                        if self.read("ready.json").get("pcgEditing") is True:
                            packet["pcg"] = pcg or dict(enabled=True, spacingCm=1000, seed=19)
                        elif pcg and pcg["enabled"]:
                            raise Rejected("PCG_UNAVAILABLE", "当前测试宿主不支持 PCG，请加载新版测试图或关闭行道树。")
                packet["revision"] = self.wire_revision(session, saved["revision"])
                self.send_packet(packet)
                self.replies[op] = (signature, session, None)
                if len(self.replies) > 256:
                    self.replies.popitem(last=False)
            result = self.verify(self.receive(packet), packet, boxes)
            if packet["revision"] != saved["revision"]:
                result.update(revision=saved["revision"], wireRevision=packet["revision"])
            self.replies[op] = signature, session, result
            return result


class HudsonDisplay(QADisplay):
    """整街展示使用独立宿主。工作台只能选择已组装的四栋之一或全街。"""

    def __init__(self, root):
        super().__init__(root)
        self.path = HUDSON_PATH

    def dispatch(self, route, data):
        if route == "hudsonmap":
            # 只允许读取街区使用的七张原图，浏览器不能传入路径。
            images = {name+"_"+role: ROOT / "ArtSource/RainCrossing/Surfaces" / f"T_Rain_{name}_{role}.png"
                      for name in ("Asphalt","Sidewalk") for role in ("BC","N","ORM")}
            images["Brick_H"] = ROOT / "ArtSource/Hudson/Textures/Brick_H.png"
            if (not isinstance(data,dict) or set(data)!={"key"} or not isinstance(data["key"],str)
                    or data["key"] not in images):
                raise Rejected("INVALID_INPUT", "请选择街区使用的贴图。")
            file = images[data["key"]]
            if file.resolve()!=file or not file.is_file() or not 0 < file.stat().st_size <= 16 * 1024**2:
                raise Rejected("PREVIEW_MISSING", "本机街区贴图缺失。")
            return file.read_bytes()
        if route == "hudsonfocus":
            if (not isinstance(data, dict) or set(data) != {"id"}
                    or data["id"] not in ("bookshop", "cafe", "limestone", "library", "all", "street")):
                raise Rejected("INVALID_INPUT", "请选择本次组装的楼栋或全街。")
            with self.lock:
                session = self.ready()
                if not session or self.read("ready.json").get("kit") != "hudson":
                    raise Rejected("UE_OFFLINE", "请先打开 Hudson 街景，等待 UE 组装完成。")
                packet = dict(requestId=uuid.uuid4().hex, session=session, mapName=MAP_NAME,
                              mapPackage=MAP_PACKAGE, focus=data["id"])
                self.send_packet(packet)
                answer = self.receive(packet)
                if answer.get("ok") is not True or any(answer.get(k) != v for k,v in packet.items() if k != "expires"):
                    raise Rejected("RECEIPT_MISMATCH", "UE 未确认目标街景镜头。")
                return dict(ok=True, id=data["id"])
        if data != {}:
            raise Rejected("INVALID_INPUT", "只允许读取本机 Hudson 原配方。")
        if route == "hudsonmesh":
            file = ROOT / "Saved/Temp/HudsonPreview/hudson.bin"
            if file.resolve() != file or not file.is_file() or not 0 < file.stat().st_size <= 256 * 1024**2:
                raise Rejected("PREVIEW_MISSING", "请使用 Start-City-Hudson 生成本机网格缓存。")
            return file.read_bytes()
        from .hudson import build
        try:
            return build(ROOT)
        except (ValueError, RuntimeError, OSError) as exc:
            raise Rejected("INVALID_KIT", "配方与当前构件库未通过核对，请检查 Hudson 目录。") from exc


class DistrictDisplay(QADisplay):
    """上传的仅为城市工程编辑输入。模板、地块边界和回读产物均由本地服务与 UE 生成。"""

    def __init__(self,root):
        super().__init__(root)
        self.path = HUDSON_DISTRICT_PATH

    def result(self):
        file = self.path / "result.json"
        try:
            if not self.enabled or file.resolve() != file or not 0 < file.stat().st_size < 48*1024*1024:
                raise ValueError()
            data=json.loads(file.read_bytes())
            if (data["geometryDigest"] != self.read("ready.json").get("geometryDigest")
                    or data["layoutDigest"] != self.read("ready.json").get("layoutDigest")):
                raise ValueError()
            return data
        except (OSError,KeyError,ValueError) as exc:
            raise Rejected("UE_OFFLINE","正在等待 UE PCG 装配回读。") from exc

    def dispatch(self,route,data,project):
        from . import hudson_district as district
        with self.lock:
            session=self.ready()
            if not session or self.read("ready.json").get("kit")!="hudsonDistrict":
                raise Rejected("UE_OFFLINE","请用 Start-City-Hudson-District 打开测试图，等待 UE 完成装配。")
            if not isinstance(data,dict):
                raise Rejected("INVALID_INPUT","需要城市街区请求。")
            if route=="hudsondistrict" and not data:
                return self.result()
            packet=dict(requestId=uuid.uuid4().hex,session=session,mapName=MAP_NAME,mapPackage=MAP_PACKAGE)
            if route=="hudsondistrictfocus" and set(data)=={"id"} and isinstance(data["id"],str):
                view=self.result()
                if data["id"] not in view["cameras"] and data["id"] not in [b["id"] for b in view["buildings"]]:
                    raise Rejected("INVALID_INPUT","未找到本次生成的楼栋。")
                packet.update(focus=data["id"])
            elif route=="hudsonreroll" and set(data)=={"seed"} and type(data["seed"]) is int and 1<=data["seed"]<2147483647:
                packet.update(seed=data["seed"])
            elif route=="hudsongenerate" and set(data)=={"protocol","projectId","scope","baseRevision","opId","rules","releaseIds","linkBuildings"}:
                if (not isinstance(data["opId"],str) or not isinstance(data["rules"],dict)
                        or type(data["linkBuildings"]) is not bool or not isinstance(data["releaseIds"],list)):
                    raise Rejected("INVALID_INPUT","请使用当前城市试排的地块参数。")
                saved=project.snapshot()["project"]
                validate_identity(saved,data)
                validate_revision(saved,data)
                try:
                    plan=district.prepare(saved,data)
                    candidates=json.loads((self.path/"candidates.json").read_bytes())["templates"]
                    sizes=[(b[0]-a[0],b[1]-a[1]) for a,b in (c["boundsCm"] for c in candidates)]
                    for lot in plan["lots"]:
                        if not any(w<=lot["frontCm"] and d<=lot["depthCm"] for w,d in sizes):
                            raise ValueError("地块 "+lot["parcelId"]+" 的净面宽或进深不足，已保留上次预览。")
                except ValueError as exc:
                    raise Rejected("UNSUPPORTED_PARCEL",str(exc)) from exc
                validate_revision(project.snapshot()["project"],data)
                district.write_json(self.path/"candidate.json",plan)
                packet.update(newInput=district.digest(plan),seed=plan["initialSeed"])
            else:
                raise Rejected("INVALID_INPUT","请核对地块、楼栋或种子。")
            self.send_packet(packet,40)
            reply=self.receive(packet,40)
            if not reply.get("ok") or any(reply.get(k)!=v for k,v in packet.items() if k!="expires"):
                raise Rejected("DISPLAY_REJECTED","地块尺寸或组装未通过 UE 核对，已保留原预览。")
            if "focus" in packet:
                return dict(ok=True,id=packet["focus"])
            result=self.result()
            if (reply.get("geometryDigest")!=result["geometryDigest"] or packet["seed"]!=result["seed"]
                    or "newInput" in packet and result["layoutDigest"]!=plan["layoutDigest"]):
                raise Rejected("RECEIPT_MISMATCH","街区回执与本次请求不一致。")
            return dict(ok=True,seed=result["seed"],buildingCount=result["buildingCount"],variantCount=result["variantCount"])


class CityServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 32

    def __init__(self, root):
        self.project = Project(root)
        self.projects = Projects(root, self.project)
        self.assets = AssetLibrary(root)
        self.display = QADisplay(root)
        self.studio_display = QADisplay(root, studio=True)
        self.art_display = QADisplay(root, art=True)
        self.hudson_display = HudsonDisplay(root)
        self.district_display = DistrictDisplay(root)
        self.token = secrets.token_urlsafe(32)
        self.condition = threading.Condition()
        self.stopping = False
        self.events = {"river": self.frame("snapshot", self.project.snapshot())}
        # 仅缓存初始街坊的定位参考边。可编辑的实时路网由 roadread 和 roadpreview 返回。
        self.road_context = describe(self.events["river"]["snapshot"]["project"])
        super().__init__(("127.0.0.1", 0), Handler)

    @staticmethod
    def frame(kind, snapshot):
        project = snapshot["project"]
        return dict(type=kind, revision=project["revision"], scope=project["scope"], projectId=project["projectId"],
                    opId=snapshot.get("opId"), snapshot=snapshot)

    def ensure_stream(self, key):
        project = self.projects.open(key)
        with self.condition:
            if key not in self.events:
                self.events[key] = self.frame("snapshot", project.snapshot())

    def dispatch(self, route, data, key="river"):
        if route in ("hudson", "hudsonmesh", "hudsonfocus", "hudsonmap"):
            return self.hudson_display.dispatch(route, data)
        project = self.projects.open(key)
        # 固定的独立 QA 副本按请求选择，等待回执期间不切换会话。
        if route in ("hudsondistrict","hudsondistrictfocus","hudsonreroll","hudsongenerate"):
            return self.district_display.dispatch(route,data,project)
        display = self.display
        if route in ("districtplan", "display", "modulepreview", "capabilities"):
            for host in (self.art_display, self.studio_display):
                if host.ready():
                    display = host
                    break
        if route == "projectlist":
            return self.projects.listing(data)
        if route == "projectcreate":
            return self.projects.create(data)
        if route == "workread":
            return self.projects.read(key, data)
        if route == "worksave":
            return self.projects.save(key, project, data)
        if route == "sceneai":
            from .scene_ai import suggest
            return suggest(data)
        if route == "road-import":
            from .road_import import dispatch
            try:
                return dispatch(data)
            except ValueError as exc:
                raise Rejected("INVALID_IMPORT", str(exc)) from exc
        if route in ("assets", "assetrecord", "assetimage", "approved"):
            return self.assets.dispatch(route, data)
        if route in ("modulemanifest", "modulepreview"):
            from . import facade_modules, road_editor
            fields = {"protocol", "scope", "projectId", "opId", "baseRevision"}
            optional = {"releaseIds", "linkBuildings"}
            if route == "modulepreview":
                optional.add("focusBuildingId")
            if (not isinstance(data, dict) or set(data) - optional != fields | {"rules"}
                    or not isinstance(data["opId"], str)):
                raise Rejected("INVALID_INPUT", "请从当前工程的立面模块视图发起请求。")
            saved = project.snapshot()["project"]
            validate_identity(saved, data)
            validate_revision(saved, data)
            # 重新求解输入，不接受浏览器上传的世界坐标或资源路径，不占用街区试排号。
            trial = road_editor.review(saved, dict(rules=data["rules"], releaseIds=data.get("releaseIds", []),
                                                    linkBuildings=data.get("linkBuildings", False)))
            buildings = trial["geometry"].get("frontage", {}).get("buildings", [])
            if not any(b.get("detail", {}).get("modules") for b in buildings):
                raise Rejected("INVALID_INPUT", "当前试排没有可拆分的立面。")
            validate_revision(project.snapshot()["project"], data)
            if route == "modulemanifest":
                return facade_modules.manifest(buildings)
            packet = {key: data[key] for key in fields}
            if "focusBuildingId" in data:
                packet.update(focusBuildingId=data["focusBuildingId"], focusView="facade")
            return display.submit(project, dict(packet, roads=True), trial=trial)
        if route in ("refineread", "refineexample", "p1mass"):
            from . import refinement, road_editor
            fields = {"protocol", "scope", "projectId", "opId", "baseRevision"}
            fields.update(("data", "format") if route == "p1mass" else ("rules",))
            optional = {"includeRoutes", "releaseIds"} if route == "refineread" else set()
            if not isinstance(data, dict) or set(data) - optional != fields or not isinstance(data["opId"], str):
                raise Rejected("INVALID_INPUT", "请核对精修请求与工程版本。")
            saved = project.snapshot()["project"]
            validate_identity(saved, data)
            validate_revision(saved, data)
            if route == "p1mass":
                result = refinement.import_mass(data)
            elif route == "refineexample":
                result = refinement.example(saved, data["rules"])
            else:
                result = road_editor.review(saved, dict(rules=data["rules"], inspect=True,
                                                       includeRoutes=data.get("includeRoutes", False),
                                                       releaseIds=data.get("releaseIds", [])))
            validate_revision(project.snapshot()["project"], data)
            return result
        if route == "districtplan":
            from .district import plan
            fields = {"protocol", "projectId", "scope", "baseRevision", "opId", "rules", "options"}
            if not isinstance(data, dict) or set(data) != fields or not isinstance(data["opId"], str):
                raise Rejected("INVALID_INPUT", "片区试排仅接受工程版本、现有路网和片区参数。")
            saved = project.snapshot()["project"]
            validate_identity(saved, data)
            validate_revision(saved, data)
            result = plan(saved, data["rules"], data["options"], display.district)
            validate_revision(project.snapshot()["project"], data)
            return result
        if route == "display":
            return display.submit(project, data)
        if route in ("commit", "lock", "undo", "redo"):
            self.ensure_stream(key)
        result = project.dispatch(route, data)
        if route == "capabilities":
            result["ueConnected"] = bool(display.ready())
            result["roadEditing"] = True
            result["ueRoadConnected"] = result["ueConnected"] and display.read("ready.json").get("roadEditing") is True
            result["pcgEditing"] = result["ueRoadConnected"] and display.read("ready.json").get("pcgEditing") is True
            result["frontageEditing"] = result["ueRoadConnected"] and display.read("ready.json").get("frontageEditing") is True
            result["districtEditing"] = result["ueRoadConnected"] and display.read("ready.json").get("districtEditing") is True
            result["detailEditing"] = result["ueRoadConnected"] and display.read("ready.json").get("detailEditing") is True
            result["studioEditing"] = result["detailEditing"] and display.read("ready.json").get("studioEditing") is True
            result["authorEditing"] = result["studioEditing"] and display.read("ready.json").get("authorEditing") is True
            result["moduleEditing"] = result["studioEditing"] and display.read("ready.json").get("moduleEditing") is True
            result["roadContext"] = self.road_context if key == "river" else []
        if route in ("commit", "lock", "undo", "redo"):
            with self.condition:
                if result["project"]["revision"] > self.events[key]["revision"]:
                    self.events[key] = self.frame(route, result)
                    self.condition.notify_all()
        return result

    def server_close(self):
        with self.condition:
            self.stopping = True
            self.condition.notify_all()
        super().server_close()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 20

    def log_message(self, *args):
        # SSE 的查询串只用于当前回环会话。
        pass

    def handle(self):
        try:
            super().handle()
        except (ConnectionError, TimeoutError):
            pass

    def allowed(self, token=None):
        host = "127.0.0.1:" + str(self.server.server_port)
        if self.headers.get("Host") != host or self.headers.get("Origin", "http://" + host) != "http://" + host:
            return False
        return token is None or (token.isascii() and secrets.compare_digest(token, self.server.token))

    def send(self, code, body, mime="application/json", *, embedded=False):
        self.send_response(code)
        self.send_header("Content-Type", mime if mime == "application/octet-stream" else mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN" if embedded else "DENY")
        ancestors = "'self'" if embedded else "'none'"
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         f"img-src 'self' data: blob:; frame-ancestors {ancestors}; base-uri 'none'")
        if code >= 400:
            self.close_connection = True
            self.send_header("Connection", "close")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def reject(self, status, code, message):
        self.send(status, encode(Rejected(code, message).info).encode())

    def do_POST(self):
        if not self.allowed(self.headers.get("X-Layout-Token", "")):
            return self.reject(403, "FORBIDDEN", "本机会话或请求来源无效。")
        if self.headers.get("X-Layout-Scope", MAP_NAME) != MAP_NAME:
            return self.reject(409, "WRONG_SCOPE", "地图范围与当前工程不一致。")
        if self.path not in (PREFIX+"road-import", PREFIX+"p1mass") and not re.fullmatch(PREFIX + "[a-z]+", self.path):
            return self.reject(404, "UNKNOWN_ROUTE", "没有此接口。")
        try:
            if (self.headers.get_content_type() != "application/json" or "Transfer-Encoding" in self.headers
                    or len(self.headers.get_all("Content-Length", [])) != 1):
                return self.reject(400, "INVALID_INPUT", "需要带长度的 JSON 请求。")
            length = int(self.headers["Content-Length"])
            limit = 46 * 1024 * 1024 if self.path in (PREFIX+"road-import", PREFIX+"p1mass") else MAX_BODY
            if self.path in {PREFIX + name for name in ("refineread", "refineexample", "districtplan", "roadpreview", "modulemanifest", "modulepreview", "hudsongenerate")}:
                limit = MAX_WORK
            if self.path == PREFIX + "worksave":
                limit = MAX_WORK + 4096
            if not 0 < length <= limit:
                self.reject(413, "BUDGET_EXCEEDED", f"单次请求不得超过 {limit // 1024} KiB。")
                # Windows 在未读请求体上直接关闭套接字会丢失错误响应。先半关闭写端，再限量排空。
                self.connection.shutdown(socket.SHUT_WR)
                self.connection.settimeout(.2)
                self.rfile.read(max(0, min(length, MAX_BODY * 2)))
                return
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            encode(data).encode("utf-8")  # 输入不接受 NaN、无穷大或不完整的 Unicode。
            keys = self.headers.get_all("X-City-Project", ["river"])
            if len(keys) != 1:
                raise Rejected("WRONG_SCOPE", "只允许指定一个城市工程。")
            result = self.server.dispatch(self.path[len(PREFIX):], data, keys[0])
            if self.path in (PREFIX + "assetimage", PREFIX + "hudsonmap"):
                return self.send(200, result, "image/png")
            if self.path == PREFIX + "hudsonmesh":
                return self.send(200, result, "application/octet-stream")
            payload = encode(result).encode()
        except Rejected as exc:
            status = 404 if exc.info["code"] == "UNKNOWN_ROUTE" else 409
            return self.send(status, encode(exc.info).encode())
        except (ValueError, RecursionError, OverflowError):
            return self.reject(400, "INVALID_INPUT", "请求格式或数值无效。")
        except Exception:
            return self.reject(500, "SERVICE_ERROR", "未能完成本次操作，请重新读取工程后再试。")
        self.send(200, payload)

    def do_GET(self):
        if not self.allowed():
            return self.reject(403, "FORBIDDEN", "本机来源无效。")
        try:
            url = urlsplit(self.path)
            if url.netloc or url.scheme:
                raise ValueError()
            if url.path == PREFIX + "events":
                args = parse_qs(url.query, max_num_fields=4, keep_blank_values=True)
                if not self.allowed(args.get("token", [""])[0]):
                    return self.reject(403, "FORBIDDEN", "本机会话无效。")
                if args.get("scope", [MAP_NAME]) != [MAP_NAME]:
                    return self.reject(409, "WRONG_SCOPE", "请重新载入当前地图。")
                keys = args.get("project", ["river"])
                if len(keys) != 1:
                    return self.reject(409, "WRONG_SCOPE", "只允许订阅一个城市工程。")
                self.server.ensure_stream(keys[0])
                return self.subscribe(keys[0])
        except Rejected as exc:
            return self.send(409, encode(exc.info).encode())
        except ValueError:
            return self.reject(400, "INVALID_INPUT", "地址不合法。")
        name = "index.html" if url.path == "/" else url.path[1:]
        # 只挂接建筑修改器脚本及材质贴图，原场景、存档和旧版服务不参与。
        if re.fullmatch(r"Scripts/LevelControl/Web/(?:city_[a-z_]+|terminal|workspace|roof_selection|rain_library_mesh|rain_workbench|rain_library|aurelle|panels|street_props_mesh)\.(js|css)", name):
            asset = ROOT / name
            if asset.resolve() != asset or not asset.is_file():
                return self.send(404, b"{}")
            return self.send(200, asset.read_bytes(), MIME[asset.suffix[1:]])
        if (re.fullmatch(r"ArtSource/CityEditor/(T_CE_OpeningMask\.png|InteriorPanel/(Trim/T_IP_Trim_BC\.png|Textures/T_IP_(Oak|Walnut|Plaster)_BC\.jpg))", name)
                or re.fullmatch(r"ArtSource/RainCrossing/(Signs|Displays)/T_Rain_[a-zA-Z0-9_]+\.png", name)):
            asset = ROOT / name
            if asset.resolve() != asset or not asset.is_file():
                return self.send(404, b"{}")
            return self.send(200, asset.read_bytes(), "image/png" if name.endswith(".png") else "image/jpeg")
        if name not in ("index.html", "assets.html", "author.html", "modules.html", "hudson.html") and not re.fullmatch(r"[A-Za-z0-9_-]+\.(?:js|css)", name):
            return self.send(404, b"{}")
        path = WEB / name
        if path.resolve().parent != WEB.resolve() or not path.is_file():
            return self.send(404, b"{}")
        self.send(200, path.read_bytes(), MIME[path.suffix[1:]], embedded=name in ("author.html", "modules.html"))

    def subscribe(self, key):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        # 当前街坊快照很小，每帧完整发送。即使断线期间跳过多个版本也能直接恢复。
        cursor = None
        while True:
            with self.server.condition:
                self.server.condition.wait_for(
                    lambda: self.server.stopping or self.server.events[key]["revision"] != cursor, 10)
                if self.server.stopping:
                    return
                event = self.server.events[key]
            if cursor == event["revision"]:
                self.wfile.write(b": keepalive\n\n")
            else:
                if cursor is None or event["revision"] != cursor + 1:
                    event = dict(event, type="snapshot")
                cursor = event["revision"]
                self.wfile.write(f"id: {cursor}\ndata: {encode(event)}\n\n".encode())
            self.wfile.flush()


def existing_session(root):
    """只有持有相同数据目录服务锁的进程才能被复用，避免向过期端口发送会话。"""
    session = json.loads((root / "session.json").read_text(encoding="utf-8"))
    if (type(session.get("port")) is not int or not 1024 <= session["port"] <= 65535
            or not re.fullmatch(r"[a-zA-Z0-9_-]{43}", session.get("token", ""))):
        raise ValueError("城市服务会话无效。")
    conn = http.client.HTTPConnection("127.0.0.1", session["port"], timeout=2)
    try:
        conn.request("POST", PREFIX + "snapshot", b"{}", headers={
            "Content-Type": "application/json", "X-Layout-Token": session["token"]})
        response = conn.getresponse()
        if response.status != 200 or json.loads(response.read())["project"]["scope"] != MAP_NAME:
            raise ValueError("城市服务工程不匹配。")
        return session
    finally:
        conn.close()


def launch_page(session, args):
    if args.open:
        query = "?project=river" if args.project == "river" else ""
        if args.project == "roads":
            query = "?project=river&tool=roads"
        if args.project == "river-demo":
            query = "?project=river&tool=roads&demo=river"
        if args.project in ("blocks", "block-demo"):
            query = "?project=river&tool=blocks" + ("&demo=blocks&view=mass" if args.project == "block-demo" else "")
        if args.project in ("district", "district-demo"):
            query = "?project=river&tool=district" + ("&demo=district&view=mass" if args.project == "district-demo" else "")
        if args.project == "refine-demo":
            query = "?project=river&tool=refine&demo=refine&preview=ue"
        if args.project == "studio-demo":
            query = "?demo=modules"
        if args.project == "hudson":
            query = "hudson.html"
        if args.project == "hudson-district":
            query = "hudson.html?district=1"
        if args.project == "scene-demo":
            query = "?project=river&tool=district&demo=scene&view=mass"
        webbrowser.open(f'http://127.0.0.1:{session["port"]}/{query}#{session["token"]}')


def main():
    import msvcrt
    parser = argparse.ArgumentParser(description="城市工作台 · 独立测试图")
    parser.add_argument("--root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--project", choices=("river", "home", "roads", "river-demo", "blocks", "block-demo", "district", "district-demo", "refine-demo", "scene-demo", "studio-demo", "hudson", "hudson-district"), default="river")
    args = parser.parse_args()
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    with (root / "city-server.lock").open("a+b") as guard:
        guard.seek(0)
        try:
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            for _ in range(30):
                try:
                    session = existing_session(root)
                except (OSError, ValueError, KeyError, http.client.HTTPException):
                    time.sleep(.1)
                    continue
                print("已复用本机城市工作台。", flush=True)
                launch_page(session, args)
                return
            parser.error("已有城市服务正在使用此目录，但会话未就绪。")

        with CityServer(root) as server:
            file = root / "session.json"
            temp = root / "session.tmp"
            session = dict(port=server.server_port, token=server.token)
            temp.write_text(encode(session), encoding="utf-8")
            temp.replace(file)
            try:
                print(f"本机城市工作台已就绪。端口 {server.server_port}", flush=True)
                launch_page(session, args)
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                file.unlink(missing_ok=True)
