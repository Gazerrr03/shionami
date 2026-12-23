"""城市资产开发台。按工作台的稳定键合并目录，不展开写入任何场景。"""

from collections import Counter
from contextlib import contextmanager
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import re
import threading
import uuid

from .project import ROOT, Rejected, encode
from .asset_pbr import screen, sha


KITS = ROOT / "library/kits"
RECIPES = ROOT / "Content/LevelControl/BuildLibrary"
PLAN = ROOT / "design/CityAssets/plan.json"
SOURCES = {
    "metro_facade": "现代立面", "aurelle": "星仪街区", "city": "城市商业街",
    "street_props_v4": "街道设施", "garden": "花园门廊", "wuchang": "武昌街区",
    "rain_city": "霁川原景", "modules": "通用母件", "academy": "学院",
    "gothic-church": "哥特教堂", "sophia-library": "索菲亚", "hudson": "纽约街景",
}
RAIN = dict(component="原件", scene="整场", group="分组", building="楼栋", sign="广告", marking="标线")
STAGES = ["待评估", "待改造", "制作中", "待验收", "阻塞", "未通过", "已验收"]
FIELDS = {"owner": 50, "note": 1200}
CHECKS = {
    "material": "已核对写实材质、微表面细节、光照响应与贴图质量",
    "model": "已核对结构、倒角、分件和连接细节，植被已核对枝叶及轮廓",
}
ID = re.compile(r"[A-Za-z0-9_-]+")
UE_PATH = re.compile(r"/Game/[A-Za-z0-9_/]+(?:\.[A-Za-z0-9_]+)?")


def read(path):
    return json.loads(path.read_bytes())


def fingerprint(value):
    return sha256(encode(value).encode()).hexdigest()[:24]


def relative(path):
    return path.relative_to(ROOT).as_posix()


def png(*options):
    for p in options:
        if p.suffix == ".png" and p.is_file() and p.resolve().is_relative_to(ROOT):
            return relative(p)
    return ""


def mesh_path(ref):
    if not UE_PATH.fullmatch(ref):
        raise ValueError(f"资源路径无效 {ref}")
    return ref.split(".")[0]


def keypart(value):
    if not ID.fullmatch(value):
        raise ValueError(f"无效目录键 {value}")
    return value


def mesh_info(ref):
    file = ROOT / "Content" / (ref[6:] + ".uasset")
    if not file.is_file() or not file.resolve().is_relative_to(ROOT / "Content"):
        return None
    with file.open("rb") as f:
        if f.read(4) != bytes.fromhex("c1832a9e"):
            return None
    s = file.stat()
    return [s.st_size, s.st_mtime_ns]


def components(items):
    """保留方向、尺寸、碰撞等摘要。构件和配方行数不作模型数量。"""
    result = dict(count=len(items), meshes=sorted({mesh_path(c["assetPath"]) for c in items if c.get("assetPath")}))
    if len(items) == 1:
        obj = items[0]
        result.update(size=obj.get("sizeCm"), collision=obj.get("collision", True))
    return result


def collect():
    import kit_registry

    rows, hashes = {}, {}
    plan = read(PLAN)
    registered = read(ROOT / "library/index.json")
    kits = {kit["id"]: kit for kit in registered if kit.get("type") == "kit"}
    base = {"aurelle", "metro_facade", "garden_wuchang"}
    if set(kits) not in (base, base | {"hudson"}) or len(registered) != len(kits):
        raise ValueError("共享库的套件范围已变更，请核对新增来源及其入口。")
    for name, kit in kits.items():
        if not all((ROOT / "library" / kit[k]).is_file() for k in ("catalog", "contract", "path")):
            raise ValueError(f"{name} 缺少目录、契约或 Blender 源")

    def add(key, title, kind, data, **extra):
        if key in rows:
            raise ValueError("重复资产键 " + key)
        rows[key] = dict(key=key, title=title, type=kind, source=key.split("/")[0], **extra)
        hashes[key] = fingerprint(data)

    # 通用入口与安装器使用同一份活动注册表。附加包无权提供文件系统路径。
    for key, obj, pkg in kit_registry.catalog_designs():
        series, name = map(keypart, key.split("/"))
        if key.count("/") != 1:
            raise ValueError("无效配方键 " + key)
        kind = obj.get("entryType", "module" if len(obj["components"]) == 1 else "assembly")
        image = ""
        origin = "工作台活动包 " + pkg["id"]
        if pkg["id"] == "builtin":
            origin = relative(RECIPES / (key + ".json"))
            if series in ("garden", "wuchang", "aurelle", "hudson"):
                folder = KITS / ("garden_wuchang" if series in ("garden", "wuchang") else series)
                image = png(folder / "thumbs" / (name + ".png"))
            elif series == "city":
                image = png(ROOT / "ArtSource/City/Views" / (name + ".png"),
                            ROOT / "ArtSource/City" / (name + ".png"))
        add(key, obj["title"], "单件" if kind == "module" else "装配", obj, route="layout_library",
            version=str(pkg["version"]), origin=origin, image=image, sockets=obj.get("sockets", {}),
            **components(obj["components"]))

    # 源目录的端口以母件原点为基准，配方 sockets 以包围盒底心为基准。
    for kit_id, kit in kits.items():
        folder = KITS / kit_id
        cat = read(folder / "catalog.json")
        parts = cat["parts"]
        if isinstance(parts, list):
            parts = {p["id"]: p for p in parts}
        indexed = {p["id"]: p for p in kit["components"]}
        if len(indexed) != len(parts) or {p["master"] for p in parts.values()} != set(indexed):
            raise ValueError(f"{kit_id} 共享目录与母件不一致")
        for name, part in parts.items():
            keypart(name)
            master = part["master"]
            meta = indexed[master]
            if kit_id == "metro_facade":
                key = kit_id + "/" + name
                add(key, part["label"], "母件", part, route="layout_kit_assemble", count=1,
                    meshes=["/Game/AI_layout/CityEditor/Modules/SM_CE_" + name],
                    origin=relative(folder / "catalog.json"), image=png(folder / "previews" / (name + ".png")),
                    size=[round(x*100, 4) for x in meta["dims_m"]])
            else:
                key = part.get("recipe", kit_id + "/" + name.lower())
                if key not in rows:
                    raise ValueError("母件未找到活动配方 " + key)
                if part.get("assetPath") and mesh_path(part["assetPath"]) not in rows[key]["meshes"]:
                    raise ValueError("母件与配方网格不一致 " + key)
                if kit_id == "hudson":
                    if (key != "hudson/" + name or rows[key]["type"] != "单件" or rows[key]["count"] != 1
                            or rows[key]["meshes"] != [mesh_path(part["assetPath"])]):
                        raise ValueError("纽约街景的母件键与单件配方不匹配 " + key)
                    rows[key]["group"] = part.get("group", "")
            rows[key].update(master=master, ports=part["ports"], contract=relative(folder / "kit.md"),
                             blend="library/" + kit["path"], kitVersion=str(cat["version"]),
                             triangles=part.get("triangles", meta.get("tris")), slots=part.get("slots", []))
            hashes[key] = fingerprint([hashes[key], part, meta])
        if kit_id == "hudson":
            # 装配可按同一系列检索，始终以引用项列出，不能计为独立母件。
            refs = {mesh_path(p["assetPath"]) for p in parts.values()}
            for ex in cat["examples"]:
                key = ex["recipe"]
                row = rows.get(key)
                if (not key.startswith("hudson/") or not row or row["type"] != "装配"
                        or not row["meshes"] or not set(row["meshes"]) <= refs):
                    raise ValueError("纽约街景装配与母件目录不匹配 " + key)
                row.update(contract=relative(folder / "kit.md"), blend="library/" + kit["path"],
                           kitVersion=str(cat["version"]))
                hashes[key] = fingerprint([hashes[key], ex])
        if kit_id == "metro_facade":
            for ex in cat["examples"]:
                name = keypart(ex["id"])
                key = kit_id + "/example/" + name
                seq = [rows[kit_id + "/" + k] for k in ex["sequence"]]
                add(key, ex["label"], "示例", ex, route="layout_kit_assemble", count=len(seq),
                    sequence=ex["sequence"], meshes=sorted({p for r in seq for p in r["meshes"]}),
                    origin=relative(folder / "catalog.json"), contract=relative(folder / "kit.md"),
                    blend=kit["source"], kitVersion=str(cat["version"]),
                    image=png(ROOT / "environments/modern_crossing" / (name + ".png")))

    street = KITS / "street_props_v4"
    props = read(street / "index.json")
    checked = {c["id"]: c for c in read(street / "kit_check.json")["components"]}
    for e in props["entries"]:
        name = keypart(e["key"])
        master = "street_kit_" + name + "_v01"
        meta = checked[master]
        info = components(e["components"])
        # 支架是路口专用的附属件，不能冒充四个独立信号灯。
        if name == "TrafficHead":
            info["linked"] = sorted(mesh_path(m["assetPath"]) for k, m in props["meshes"].items()
                                    if k.startswith("Support_"))
        info["size"] = [round(x*100, 4) for x in meta["dims_m"]]
        add("street_props_v4/" + name, e["name"], "母件", [e, meta], route="街道设施",
            master=master, connectors=meta["connectors"], material=e["material"], triangles=meta["tris"],
            contract=relative(street / "kit.md"), origin=relative(street / "index.json"),
            blend=relative(street / "street_props_v4.blend"), kitVersion=str(props["version"]),
            image=png(ROOT / "ArtSource/StreetPropsV4/renders/pbr" / (name + ".png")), **info)

    rain = KITS / "rain_city"
    data = read(rain / "index.json")
    parts = {e["id"]: e for e in data["components"]}
    for e in data["entries"]:
        ref = e["key"]
        info = components([e] if e.get("assetPath") else [parts[k] for k in e["ids"]])
        if ref in data["hosts"]:
            info["linked"] = [mesh_path(data["hosts"][ref]["assetPath"])]
        meta = data["assets"].get(e.get("assetPath"), {})
        add("rain_city/" + ref, e["name"], RAIN[e["kind"]], [e, info], route="霁川原件",
            original=ref, group=e["group"], host=e.get("hostId") or e.get("buildingId"), tag=e.get("tag"),
            slots=meta.get("slots", []), triangles=meta.get("triangles"), origin=relative(rain / "index.json"),
            contract=relative(rain / "kit.md"), kitVersion=str(data["version"]), **info)

    refs = {m for item in rows.values() for m in item["meshes"] + item.get("linked", [])}
    expected = {mesh_path(m) for m in data["assets"]} | {mesh_path(o["assetPath"]) for o in props["meshes"].values()}
    if not expected.issubset(refs):
        raise ValueError("专用库存在未关联的网格 " + str(sorted(expected - refs)[:3]))
    stamps = {m: mesh_info(m) for m in refs}
    missing = sorted(m for m in refs if not stamps[m])
    candidates, tasks = {}, {}
    for pack in plan["packs"]:
        pid = keypart(pack["id"])
        if pid in tasks or pack["priority"] not in ("P0", "P1", "P2") or type(pack["target"]) != int or pack["target"] <= 0:
            raise ValueError(f"开发包编号、优先级或数量无效 {pid}")
        tasks[pid] = fingerprint(pack)
        for k in pack["keys"] + pack.get("examples", []):
            if k not in rows:
                raise ValueError("计划引用了不存在的资产 " + k)
        for k in pack["keys"]:
            if k in candidates or rows[k]["type"] not in ("母件", "单件"):
                raise ValueError("候选不能重复归包或以装配抵单件 " + k)
            candidates[k] = pid
    for key, r in rows.items():
        paths = r["meshes"] + r.get("linked", [])
        independent = r["type"] in ("母件", "单件")
        versions = [(m, sha(ROOT / "Content" / (m[6:] + ".uasset")) if independent and stamps[m] else stamps[m])
                    for m in paths]
        r["fingerprint"] = fingerprint([hashes[key], r.get("kitVersion"), r.get("version"), versions])
        if any(not stamps[m] for m in paths):
            r["missing"] = True
        if key in candidates:
            r["pack"] = candidates[key]
    screening = screen(rows.values())
    for row in rows.values():
        if row["pbr"]["state"] == "已入库":
            cover = ROOT / "Docs/城市资产/previews" / (row["fingerprint"] + ".png")
            row["image"] = png(cover) or row.get("image", "")
    return dict(plan=plan, rows=list(rows.values()), tasks=tasks, sources=SOURCES, stages=STAGES, checks=CHECKS,
                stats=dict(pbr=screening, entries=len(rows), meshes=len(refs), missing=missing, candidates=len(candidates),
                           recipes=sum(r["route"] == "layout_library" for r in rows.values()),
                           types=dict(Counter(r["type"] for r in rows.values())),
                           thumbnails=sum(bool(r.get("image")) for r in rows.values()),
                           registered=sum(len(k["components"]) for k in kits.values())))


def eligible(row):
    return bool(row and row["type"] in ("母件", "单件") and row["meshes"] and not row.get("missing")
                and row["pbr"]["state"] in ("待复核", "已入库") and row["pbr"].get("ready"))


def approved_keys(rows, state):
    approved = []
    for key, row in rows.items():
        if not eligible(row):
            continue
        record = state["records"].get(key)
        if record is None:
            if row["pbr"]["state"] == "已入库":
                approved.append(key)
        elif (record.get("fingerprint") == row["fingerprint"] and record.get("stage") == "已验收"
              and record.get("checks") == sorted(CHECKS)):
            approved.append(key)
    return sorted(approved)


class AssetLibrary:
    """每个工作区独立保存进度。清单随源库重读，开发记录按键和版本保留。"""

    def __init__(self, root):
        self.path = Path(root) / "asset-progress.json"
        self.lock = threading.Lock()
        self.images = {}

    def state(self):
        return read(self.path) if self.path.exists() else {"revision": 0, "records": {}}

    def dispatch(self, route, data):
        if route == "assets" and data == {}:
            return self.snapshot()
        if route == "approved" and data == {}:
            snapshot = self.snapshot()
            passed = set(snapshot["approved"])
            return dict(revision=snapshot["revision"], rows=[dict(r, pbr={"state": "已入库"}) for r in snapshot["rows"]
                                                            if r["key"] in passed])
        if route == "assetimage" and isinstance(data, dict) and set(data) == {"key"}:
            return self.preview(data["key"])
        if route == "assetrecord":
            return self.save(data)
        raise Rejected("INVALID_INPUT", "资产请求参数无效。")

    def snapshot(self):
        with self.lock:
            snapshot = collect()
            self.images = {r["key"]: r["image"] for r in snapshot["rows"] if r.get("image")}
            state = self.state()
            approved = approved_keys({r["key"]: r for r in snapshot["rows"]}, state)
            for row in snapshot["rows"]:
                key = row["key"]
                decision = row["pbr"]
                prev = state["records"].get(key, {})
                if key in approved:
                    decision["state"] = "已入库"
                elif decision["state"] in ("已入库", "待复核"):
                    rejected = prev.get("fingerprint") == row["fingerprint"] and prev.get("stage") == "未通过"
                    decision["state"] = "未通过" if rejected else "待复核"
            snapshot["stats"]["pbr"] = dict(Counter(r["pbr"]["state"] for r in snapshot["rows"]))
            return dict(snapshot, **state, approved=approved)

    def preview(self, key):
        name = self.images.get(key) if isinstance(key, str) else None
        if not name:
            raise Rejected("NO_PREVIEW", "请重新读取构件目录。")
        path = (ROOT / name).resolve()
        if not path.is_relative_to(ROOT) or path.suffix != ".png" or not path.is_file():
            raise Rejected("NO_PREVIEW", "该预览图不可用。")
        return path.read_bytes()

    @contextmanager
    def writer(self):
        """城市服务和独立窗口可能并存，共用一把目录锁。"""
        import msvcrt
        with self.lock, self.path.with_suffix(".lock").open("a+b") as guard:
            guard.seek(0)
            try:
                msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError as exc:
                raise Rejected("BUSY", "另一个窗口正在保存进度，请稍后刷新。") from exc
            try:
                yield
            finally:
                guard.seek(0)
                msvcrt.locking(guard.fileno(), msvcrt.LK_UNLCK, 1)

    def save(self, payload):
        with self.writer():
            fields = {"key", "revision", "fingerprint", "stage", "pack", "checks", *FIELDS}
            if (not isinstance(payload, dict) or set(payload) != fields or type(payload["revision"]) != int
                    or not all(isinstance(payload[f], str) for f in fields - {"revision", "checks"})
                    or not isinstance(payload["checks"], list)
                    or any(not isinstance(k, str) or k not in CHECKS for k in payload["checks"])
                    or any(len(payload[k]) > limit for k, limit in FIELDS.items())
                    or payload["stage"] not in STAGES):
                raise Rejected("INVALID_INPUT", "记录格式或状态错误。")
            state = self.state()
            if payload["revision"] != state["revision"]:
                raise Rejected("STALE_BASE", "进度已被其他页面更新，请刷新后再编辑。")
            snapshot = collect()
            key, pack = payload["key"], payload["pack"]
            rows = {r["key"]: r for r in snapshot["rows"]}
            is_task = key == "pack/" + pack and pack in snapshot["tasks"]
            row = rows.get(key)
            if not is_task and (not row or (pack and pack not in snapshot["tasks"])):
                raise Rejected("INVALID_INPUT", "未找到对应资产或开发包。")
            signature = snapshot["tasks"][pack] if is_task else row["fingerprint"]
            if payload["fingerprint"] != signature:
                raise Rejected("STALE_ASSET", "来源版本已变化，请刷新后复核。")
            record = {k: v.strip() for k, v in payload.items() if k not in ("key", "revision", "checks")}
            if row and row["pbr"]["state"] in ("已排除", "仅引用"):
                raise Rejected("PBR_BLOCKED", "此条目不参与入库或归包。")
            if record["stage"] == "已验收":
                if not eligible(row) or sorted(payload["checks"]) != sorted(CHECKS):
                    raise Rejected("PBR_BLOCKED", "只有写实材质与模型细节均通过的当前版本可以入库。")
                record["checks"] = sorted(CHECKS)
                for other in approved_keys(rows, state):
                    if other != key and rows[other]["meshes"] == row["meshes"]:
                        raise Rejected("DUPLICATE_MESH", f"同一组网格已在 {other} 登记。")
            record["updated"] = datetime.now().isoformat(timespec="seconds")
            state["records"][key] = record
            state["revision"] += 1
            temp = self.path.with_suffix("." + uuid.uuid4().hex + ".tmp")
            try:
                temp.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                temp.replace(self.path)
            finally:
                temp.unlink(missing_ok=True)
            return dict(state, approved=approved_keys(rows, state))
