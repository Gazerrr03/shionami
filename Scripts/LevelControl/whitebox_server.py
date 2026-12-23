"""仅供本工程使用的回环 HTTP/SSE 协调器。CLI 和 MCP 通过同一会话写入。"""
import argparse
from collections import deque
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import secrets
import threading
from urllib.parse import urlsplit, parse_qs
import webbrowser

import draft_workspace
import kit_registry
import layout_state
import level_agent
import level_follow
import live_layout as ll
import site_terrain
import unified_layout
from city_live import Trial


def connection():
    return ll.ROOT/"whitebox-session.json"


def call(endpoint, data, timeout=30):
    session = ll.read_json(connection(), {})
    if not session:
        raise RuntimeError("请先运行 Start-Whitebox.cmd")
    conn = http.client.HTTPConnection("127.0.0.1", session["port"], timeout=timeout)
    try:
        conn.request("POST", "/"+endpoint, json.dumps(data), {"X-Layout-Token": session["token"],
                                                              "Content-Type": "application/json"})
        response = conn.getresponse()
        result = json.loads(response.read())
        if response.status != 200:
            raise ValueError(result["error"])
        return result
    finally:
        conn.close()


class Hub:
    def __init__(self, root=None):
        self.workspace = draft_workspace.Workspace(root)
        self.trial = Trial(self.workspace)
        self.changed = threading.Condition()
        self.serial = 0
        self.last_play_event = None
        # 整区一次快照包含数千栋楼。慢客户端超过缓存窗口时按原有机制重取最新快照。
        self.events = deque(maxlen=4 if ll.DISTRICT else 128)
        self.exporter = None
        self._street_snapshot = None
        self._plan_ai = None
        self._parcel_ai = None

    def street_context(self, proposed=None, with_terrain=False):
        """只读预览复用同一版占地，避免每次指针移动都解析完整的撤销历史。"""
        with self.changed:
            meta = self.workspace.path.stat()
            stamp = (meta.st_ino, meta.st_size, meta.st_mtime_ns)
            if self._street_snapshot is None or self._street_snapshot[0] != stamp:
                d = self.workspace.load()
                entries = d["objects"].values()
                self._street_snapshot = stamp, tuple(c for c in entries if c.get("generatedBy")!="street"), d.get("terrain")
            items,terrain = self._street_snapshot[1:]
        if not proposed:
            return (items,terrain) if with_terrain else items
        # 试算只接受与旧楼 ID 对应的空间信息，不接受材质路径、装配表或文件名。
        if not isinstance(proposed,dict) or len(proposed)>len(items):
            raise ValueError("预览建筑列表不正确")
        result = []
        found = set()
        for c in items:
            if c["id"] not in proposed:
                result.append(c)
                continue
            data = proposed[c["id"]]
            if (not c.get("cityLotFit") or c.get("locked") or not isinstance(data,dict)
                    or c.get("kind")!=ll.city_building.KIND):
                raise ValueError("只能联动已贴合的未锁定建筑")
            ring = data["ring"]
            if not isinstance(ring,list) or not 3<=len(ring)<=128:
                raise ValueError("预览建筑轮廓无效")
            ll.validate_footprints([ring])
            entry = dict(c,positionCm=ll.vector(data["positionCm"],"建筑位置"),
                         yawDegrees=ll.number(data["yawDegrees"],"朝向",-360,360),
                         cityEntranceCm=ll.vector(data["cityEntranceCm"],"沿街入口"),
                         cityForm=dict(c["cityForm"],entryWidthCm=ll.number(data["entryWidthCm"],"入口",100,800)),
                         planFootprintsCm=[ring])
            entry.pop("elevationCm",None)
            result.append(entry)
            found.add(c["id"])
        if len(found)!=len(proposed):
            raise ValueError("联动建筑已变化，请重新读取草案")
        return (result,terrain) if with_terrain else result

    def terrain(self,data):
        """鼠标抬起后的一次完整贴地试算。编辑中本地画面不等待这次响应。"""
        action=data.get('action')
        if action=='read':
            import site_ue
            import ue_export
            return site_ue.command('read',ue_export._launch)
        if action!='preview':
            raise ValueError('未知地形操作')
        d=self.workspace.load()
        if d['draftId']!=data.get('draftId') or d['revision']!=data.get('revision'):
            raise ValueError('草案已更新，请重新进入地形处理')
        proposed=site_terrain.normalize(data['terrain'])
        before=d['objects']
        placed,stats=site_terrain.place(proposed,before.values(),before,d.get('streetReview',{}).get('lots',()))
        result=site_terrain.solve(d['street'],placed.values(),proposed,bake=True) if d.get('street') else {}
        if result.get('terraces'):
            placed.update(site_terrain.seat(placed.values(),result["lots"]))
        # 启停台地会在垂直挡边与门前铺装之间切换，需同步增删与厚度，只有标高不能还原。
        foundations=[]
        for c in result.pop('components',()):
            if c.get('role')=='terrace' or c.get('streetPart')=='forecourt':
                foundations.append(c)
            else:
                placed[c['id']]=c
        # 返回标高增量，不重发材质、完整楼体装配表。
        heights={k:[site_terrain.bottom(c),c.get('terrainShiftCm')] for k,c in placed.items()
                 if c.get("positionCm") and (c.get("terrainShiftCm") is not None or before.get(k,{}).get("terrainShiftCm") is not None)}
        return dict(heights=heights,foundations=foundations,stats=stats,review=result,
                    gradedCm=(proposed or {}).get('gradedCm',[]))

    def event(self, value):
        self.serial += 1
        if ll.DISTRICT and 'snapshot' in value:
            self.events.clear()
        self.events.append((self.serial, value))
        self.changed.notify_all()

    def dispatch(self, route, data):
        if self.workspace.root != ll.ROOT and (route in {"export-ue", "building", "manage", "references"} or
                                               route == "terrain" and data.get("action") == "read"):
            raise ValueError("此关卡仅保存工作台草案，未连接 UE 执行器。")
        if route=="export-ue" or route=="edit" and data.get("action") in ("preview","apply","cancel","reset"):
            import playtest
            live=playtest.status(self.workspace.root)
            if live.get("live") and live["phase"] in playtest.ACTIVE:
                raise ValueError("请先结束现场协作，避免跑测中重新加载整场。")
        if route == "level-marks":
            import level_regions
            return level_regions.marks(self.workspace.root,data)
        if route == "level-assembly":
            import level_regions
            return level_regions.proposal(self.workspace,data)
        if route == "level-finish":
            import level_finish
            return level_finish.render_request(data)
        if route == "level-style":
            path = self.workspace.root / "editor-style.json"
            if data:
                if (set(data) != {"scene", "display"} or data["scene"] not in
                        ("default", "facility", "ruins", "aurelle", "garden", "city", "wuchang", "gothic-church", "hudson") or
                        data["display"] not in ("gray", "white", "function", "grid")):
                    raise ValueError("选择的场景风格或显示方式无效。")
                ll.atomic(path, data)
            return ll.read_json(path, {})
        if route == "agent-check":
            return self.workspace.agent_check(data)
        if route == "parcel-ai":
            with self.changed:
                if self._parcel_ai is None:
                    from parcel_ai import ParcelAI
                    self._parcel_ai = ParcelAI()
            return self._parcel_ai.handle(data)
        if route == "plan-ai":
            with self.changed:
                if self._plan_ai is None:
                    from plan_ai import PlanAI
                    self._plan_ai = PlanAI()
            return self._plan_ai.handle(data)
        if route=="roof-preview":
            import block_roof
            items=data["items"]
            if not isinstance(items,list) or len(items)>256:
                raise ValueError("请缩小屋面选区")
            return {"meshes":block_roof.generate(items)}
        if route=="block-preview":
            import block_planning
            with self.changed:
                snapshot=self.workspace.load()
            return block_planning.preview(snapshot,data)
        if route=="street-props":
            import street_props
            with self.changed:
                current=self.workspace.load()
                if data.get("draftId")!=current["draftId"] or data.get("revision")!=current["revision"]:
                    raise ValueError("街区草案已变更，请重新核对街具")
            return street_props.plan(current,data.get("mode","upgrade"))
        if route=="road-vector":
            import road_vector
            return road_vector.dispatch(data)
        if route=="p1-geometry":
            import detail_exchange
            return detail_exchange.geometry(data.get("digest"))
        if route in ("massing","p1-detail"):
            import mass_exchange
            with self.changed:
                request = mass_exchange.request_for(self.workspace.load(),data)
            # 模型解析不占用其他页面的街道、建筑编辑锁。返回时再确认版本。
            if route=="p1-detail":
                import detail_exchange
                result=detail_exchange.run_worker(request)
            else:
                result = mass_exchange.run_worker(request)
            with self.changed:
                current = self.workspace.load()
                if current["draftId"] != data["draftId"] or current["revision"] != data["revision"]:
                    raise ValueError("解析期间用地或草案已变化，请重新选择建筑")
            return result
        if route == "export-status":
            return self.exporter.status(data) if self.exporter else {"phase":"idle"}
        if route == "street":
            import street_original
            # 路网试算不占用提交锁。应用时在工作区校验当前版本，再用最新场景求解。
            if data.get('reflowRoads') is True:
                import street_reflow
                with self.changed:
                    items,terrain=self.street_context(data.get("fitPreview"), True)
                    items=street_original.preview(data, items)
                    saved=self.workspace.load().get('street')
                return street_reflow.preview(saved,data["rules"],items,terrain,data.get("previewCurve") is True)
            items,terrain=self.street_context(data.get("fitPreview"), True)
            items=street_original.preview(data, items)
            return site_terrain.solve(data["rules"],items,terrain,data.get("previewCurve") is True,overlay=True)
        if route=="terrain":
            return self.terrain(data)
        with self.changed:
            if route == "ping":
                return {"ok": True, "blockPlanning": 2, "levelFollow": 1, "levelAgent": 2, "exportUE": 1, "terrain": 1, "cityPriority": 1, "cityMassing": 1,
                        "streetGlints": 1, "cityPlan": 1, "interiorPanel": 1, "planPatterns": 1, "planAI": 1, "grayZones": 1, "cityEnvelope": 1, "facadeParts": 1, "adGizmo": 1, "parcelAI": 1}
            if route == "export-ue":
                if self.exporter is None:
                    from ue_export import UEExport
                    self.exporter = UEExport(self)
                return self.exporter.start(data)
            if route == "building":
                return self.trial.dispatch(data)
            if route == "snapshot":
                return self.workspace.snapshot(data.get("ids"))
            if route == "catalog":
                return {"packages": kit_registry.packages(), "entries": unified_layout.library_catalog(data.get("query", "")),
                        "revision": layout_state.revisions()["catalog"]}
            if route == "library":
                design = unified_layout.library_design(data["key"], data.get("originCm"), data.get("instance"))
                return {"components": unified_layout.merge_design({"components": []}, design)[1],
                        "replaces": design.get("replacesComponents", [])}
            if route == "references":
                return {"references": kit_registry.references(data["name"])}
            if route == "manage":
                result = kit_registry.manage(**data)
                if data["action"] != "inspect":
                    d = self.workspace.load()
                    try:
                        update = self.workspace.perform(dict(action="rebaseCatalog", draftId=d["draftId"], revision=d["revision"]))
                    except ValueError:
                        update = {"snapshot": self.workspace.snapshot()}
                    self.event(dict(**update, catalogChanged=True))
                return result
            if route == "edit":
                if data.get("action") != "select":
                    self.trial.clear()
                result = self.workspace.perform(data)
                self.event(result)
                return result
        raise ValueError("未知接口")


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            pass  # 标签页关闭时 Chrome 可能回收空闲连接。

    def log_message(self, *args):
        pass  # 不在访问日志记录令牌

    def allowed(self, token):
        host = "127.0.0.1:"+str(self.server.server_port)
        return (self.headers.get("Host") == host and self.headers.get("Origin", "http://"+host) == "http://"+host
                and secrets.compare_digest(token, self.server.token))

    def send(self, code, body, mime="application/json"):
        self.send_response(code)
        if code >= 400:
            self.close_connection = True
            self.send_header("Connection", "close")
        self.send_header("Content-Type", mime+"; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not self.allowed(self.headers.get("X-Layout-Token", "")):
            return self.send(403, encode({"error": "来源或令牌无效"}))
        try:
            length = int(self.headers["Content-Length"])
            maximum = 46*1024*1024 if self.path in ("/massing","/road-vector","/p1-detail") else 5_000_000
            if ll.DISTRICT and self.path=="/edit":
                maximum=350*1024*1024
            if self.headers.get_content_type() != "application/json" or not 0 < length <= maximum:
                raise ValueError("请求大小或格式无效")
            data = json.loads(self.rfile.read(length), parse_constant=lambda x: float("nan"))
            encode(data)
            if self.path == "/current-level":
                return self.send(200, encode(level_follow.current()))
            scope = self.headers.get("X-Layout-Scope", "")
            hub = self.server.router.resolve(scope) if scope or self.path not in ("/ping", "/export-status") else self.server.hub
            if self.path == "/playtest":
                import playtest
                result = playtest.dispatch(hub.workspace, data, scope)
            elif self.path == "/agent-session":
                if self.headers.get("Origin") != self.server.agent.origin or data != {}:
                    return self.send(403, encode({"error": "请从本机工作台连接 Level Agent"}))
                # 对话历史也按地图分开，原标签页的授权不能用于下一关卡。
                with self.server.agent_lock:
                    if hub is self.server.hub:
                        agent = self.server.agent
                    else:
                        prior = self.server.map_agent
                        if not prior or prior.root != hub.workspace.root:
                            if prior:
                                prior.close()
                            self.server.map_agent = level_agent.Gateway(self.server.server_port, hub.workspace.root)
                        agent = self.server.map_agent
                    result = agent.ticket()
            else:
                result = hub.dispatch(self.path[1:], data)
            response = encode(result)
        except Exception as error:
            return self.send(409, encode({"error": str(error)}))
        self.send(200, response)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/":
            page = (ll.PROJECT/"LiveLayout.html").read_bytes()
            return self.send(200, page.replace(b"/*LEVEL_CONTEXT*/null", encode(level_follow.current()), 1), "text/html")
        if ll.DISTRICT and url.path=="/district-base.jpg":
            return self.send(200,(ll.PROJECT/"Wuchang.jpg").read_bytes(),"image/jpeg")
        if url.path in ("/LevelAgent/browser-adapter/agent.js", "/LevelAgent/browser-adapter/agent.css",
                        "/LevelAgent/browser-adapter/scene.js", "/LevelAgent/browser-adapter/refine.js"):
            return self.send(200, (ll.PROJECT/url.path[1:]).read_bytes(),
                             "text/css" if url.path.endswith(".css") else "text/javascript")
        if url.path == "/library/kits/rain_city/index.json":
            return self.send(200,(ll.PROJECT/"library/kits/rain_city/index.json").read_bytes(),"application/json")
        if re.fullmatch(r"/ArtSource/StreetPropsV4/(?:refs/props|renders/preview)/[A-Za-z0-9_-]{1,48}\.png",url.path):
            image=ll.PROJECT/url.path[1:]
            if image.resolve()==image and image.is_file() and image.stat().st_size<=8388608:
                return self.send(200,image.read_bytes(),"image/png")
            return self.send(404,b"")
        if url.path=="/library/kits/street_props_v4/index.json" or re.fullmatch(
                r"/library/kits/street_props_v4/photos/[A-Za-z0-9_-]{1,48}\.png",url.path):
            folder=ll.PROJECT/"library/kits/street_props_v4"
            is_image=url.path.endswith(".png")
            if is_image:
                folder=folder/"photos"
            file=folder/url.path.rsplit("/",1)[1]
            if file.resolve().parent!=folder or not file.is_file() or file.stat().st_size>8388608:
                return self.send(404,b"")
            return self.send(200,file.read_bytes(),"image/png" if is_image else "application/json")
        if url.path in ("/ArtSource/CityEditor/InteriorPanel/Textures/T_IP_Oak_BC.jpg",
                        "/ArtSource/CityEditor/InteriorPanel/Textures/T_IP_Walnut_BC.jpg",
                        "/ArtSource/CityEditor/InteriorPanel/Textures/T_IP_Plaster_BC.jpg",
                        "/ArtSource/CityEditor/T_CE_OpeningMask.png",
                        "/ArtSource/CityEditor/InteriorPanel/Trim/T_IP_Trim_BC.png"):
            image=ll.PROJECT/url.path[1:]
            return self.send(200,image.read_bytes(),"image/png" if image.suffix==".png" else "image/jpeg")
        if url.path in ("/ArtSource/RainCrossing/Signs/manifest.json","/ArtSource/RainCrossing/Signs/T_Rain_Signs.png",
                        "/ArtSource/RainCrossing/Displays/T_Rain_WatchA.png","/ArtSource/RainCrossing/Displays/T_Rain_WatchB.png",
                        "/ArtSource/RainCrossing/Displays/T_Rain_Horizon.png"):
            image = ll.PROJECT/url.path.lstrip("/")
            return self.send(200,image.read_bytes(),"image/png" if image.suffix==".png" else "application/json")
        if re.fullmatch(r"/library/kits/garden_wuchang/(?:recipes\.js|geo/[a-z0-9_]{1,40}\.js|thumbs/[a-z0-9_]{1,40}\.png)",url.path):
            file=ll.PROJECT/url.path[1:]
            if file.resolve()==file and file.is_file() and file.stat().st_size<=4194304:
                return self.send(200,file.read_bytes(),"image/png" if file.suffix==".png" else "text/javascript; charset=utf-8")
            return self.send(404,b"")
        if re.fullmatch(r"/library/kits/(?:aurelle/thumbs/[a-z0-9_]{1,40}|hudson/thumbs/[a-z][a-z0-9_-]{0,39})\.png",url.path):
            image=ll.PROJECT/url.path[1:]
            if image.resolve()==image and image.is_file() and image.stat().st_size<=1048576:
                return self.send(200,image.read_bytes(),"image/png")
            return self.send(404,b"")
        if url.path == "/library/kits/metro_facade/thumb.png":
            image = ll.PROJECT / "library/kits/metro_facade/thumb.png"
            return self.send(200, image.read_bytes(), "image/png") if image.is_file() else self.send(404, b"")
        if re.fullmatch(r"/library/kits/metro_facade/previews/[a-z0-9_]{1,48}\.png", url.path):
            folder = ll.PROJECT / "library/kits/metro_facade/previews"
            image = folder / url.path.rsplit("/",1)[1]
            if image.resolve().parent == folder and image.is_file() and image.stat().st_size <= 1048576:
                return self.send(200, image.read_bytes(), "image/png")
            return self.send(404, b"")
        prefix = "/Scripts/LevelControl/Web/"
        name = url.path[len(prefix):]
        if url.path.startswith(prefix) and name in {
            "city_catalog.js", "city_footprint.js", "street_stroke.js", "street_canvas.js", "city_form.js", "city_view.js", "city_editor.js",
            "city_skins.js", "city_parts.js", "city_parts_editor.js", "city_parts.css", "city_roof.js", "city_envelope_editor.js", "city_envelope.css",
            "city_original.js", "city_editor.css", "city_recipe.js", "city_exchange.js", "city_access.js",
            "city_access_editor.js","city_access.css","road_import.js","road_import.css","original_roads.js",
            "city_plan.js","city_plan_editor.js","city_plan.css","city_program.js","city_patterns.js","city_plan_symbols.js","city_gray.js","city_gray_drawing.js","city_plan_ai.js","city_facade_finish.js",
            "rain_library.js","rain_library_mesh.js","rain_workbench.js","city_detail.js","street_markings.js","street_markings.css",
            "rain_browser.js","rain_browser.css","city_ads.js","city_ads.css","street_props_mesh.js","aurelle.js","garden_wuchang.js",
            "city_kit.js", "city_kit_layout.js", "city_kit_editor.js", "city_kit_editor.css", "city_trial.js",
            "terminal.css", "terminal.js", "workspace.css", "workspace.js", "panels.js", "city_pbr.js", "city_pbr_data.js", "city_room_data.js", "city_marso_data.js",
            "level_walk.js", "level_regions.js", "level_style.js", "level_tools.js", "level_follow.js", "site_actions.js", "saved_spaces.js", "roof_selection.js", "road_presets.js", "block_planner.js", "block_planner.css",
            "city_context.js", "city_white.js", "parcel_editor.js", "parcel_editor.css", "parcel_facade.js", "parcel_ai.js", "city_facade_ai.js", "parcel_design.js", "parcel_design.css", "terrain_math.js", "terrain.js", "terrain.css"
        }:
            asset=ll.PROJECT/"Scripts/LevelControl/Web"/name
            if not asset.is_file():
                return self.send(404,b"")
            return self.send(200,asset.read_bytes(),"text/css" if name.endswith(".css") else "text/javascript")
        if url.path != "/events" or not self.allowed(parse_qs(url.query).get("token", [""])[0]):
            return self.send(403, b"{}")
        scope = parse_qs(url.query).get("scope", [""])[0]
        try:
            hub = self.server.router.resolve(scope)
        except ValueError:
            return self.send(409, b"{}")
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        cursor = None
        try:
            while True:
                with hub.changed:
                    if cursor is not None and cursor == hub.serial:
                        # PIE 在同一写锁下保存，再发布操作号。每个工作台共享一次变更广播。
                        path=hub.workspace.root/"Playtest"/"result.json"
                        for _ in range(40):
                            if hub.changed.wait_for(lambda: cursor != hub.serial, .25):
                                break
                            stamp=path.stat().st_mtime_ns if path.exists() else None
                            if stamp and stamp!=hub.last_play_event:
                                result=ll.read_json(path,{})
                                if result.get("scope")==scope and result.get("ok"):
                                    hub.event({"snapshot":hub.workspace.snapshot(),"liveEdit":result})
                                hub.last_play_event=stamp
                                break
                    if cursor is None or cursor < hub.serial-len(hub.events):
                        events = [{"snapshot": hub.workspace.snapshot(), "catalogChanged": True}]
                    else:
                        events = [d for i, d in hub.events if i > cursor]
                    cursor = hub.serial
                if scope and scope != level_follow.current()["scope"]:
                    return
                for event in events:
                    self.wfile.write(b"data: "+encode(event)+b"\n\n")
                if not events:
                    self.wfile.write(b": keepalive\n\n")
                self.wfile.flush()
        except (OSError, ConnectionError):
            return


def run(open_page=False, *, resume_session=False):
    """本机升级时可沿用当前页面的回环连接，使已打开的标签页自动重新订阅。"""
    with layout_state.write_lock("whitebox-server"):
        port, token = 0, None
        if resume_session:
            session = ll.read_json(connection(), {})
            if not isinstance(session, dict):
                raise RuntimeError("工作台会话文件无效")
            port, token = session.get("port"), session.get("token")
            if (type(port) is not int or not 1024 <= port <= 65535 or
                    not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)):
                raise RuntimeError("找不到可续接的工作台，请使用普通启动方式")
        server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        server.token = token or secrets.token_urlsafe(32)
        server.agent = level_agent.Gateway(server.server_port)
        server.agent_lock = threading.Lock()
        server.map_agent = None
        server.hub = Hub()
        server.router = level_follow.Router(server.hub)
        if not resume_session:
            ll.atomic(connection(), {"port": server.server_port, "token": server.token})
        url = address()
        print("已续接本机工作台" if resume_session else url, flush=True)
        if open_page:
            threading.Thread(target=server.agent.warm, daemon=True).start()
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
            server.agent.close()
            if server.map_agent:
                server.map_agent.close()
            connection().unlink(missing_ok=True)


def address():
    session = ll.read_json(connection(), {})
    return f'http://127.0.0.1:{session["port"]}/#{session["token"]}'


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--resume-session", action="store_true", help="升级服务时保持已打开的本机页面连接")
    parser.add_argument("--previous-editor-log", choices=["Open.log","ExportUE.log"], help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.resume_session:
        level_follow.resume_editor(args.previous_editor_log)
        run(args.open, resume_session=True)
        raise SystemExit(0)
    try:
        welcome = call("ping", {}, 1)
    except (OSError, ValueError, RuntimeError):
        run(args.open)
    else:
        if not welcome.get("exportUE"):
            print("检测到旧版工作台。请关闭原 Start-Whitebox 窗口，再重新启动以启用一键导出 UE。", flush=True)
        print(address(), flush=True)
        if args.open:
            webbrowser.open(address())
