"""检查与精修。街坊求解后按楼栋稳定键叠加手改，批量参数只提供缺省值。"""
from copy import deepcopy
import hashlib
import json
import math
import re

from . import facade_modules
from .project import ROOT, Rejected, encode

DEFAULT = dict(limits=dict(heightM=20, walkLimitM=150, serviceLimitM=120),
               defaults=dict(facade="auto", roof="auto", interior="none"), edits={})
SIGNATURE = r"b-b[a-f0-9]{12}-[0-9]+-[0-9]+"
TYPES = dict(facade=("auto", "modern", "brick", "stone"),
             roof=("auto", "flat", "equipment"), interior=("none", "shop", "residential", "office"),
             corridor=("closed", "walk", "service", "both"))
NUMBERS = dict(floors=(1, 12), bays=(1, 6), doorPct=(10, 90), servicePct=(10, 90))
EDIT_FIELDS = set(TYPES) | set(NUMBERS) | {"anchor", "locked", "part", "partner", "p1", "studio", "author", "modules"}
KITS = {"metro_facade": "modern", "aurelle": "stone"}
EMPTY_STUDIO = dict(sign="none", windows=[], levels=[], props=[])
PROP_SIZE = dict(ac=(140, 90, 90), vent=(80, 80, 110), tank=(150, 150, 165),
                 table=(140, 75, 75), bed=(160, 210, 58), sofa=(190, 90, 86), shelf=(110, 45, 180))
ROOF_PROPS = {"ac", "vent", "tank"}
AUTHOR_PART_LIMIT = 2048
AUTHOR_TOTAL_LIMIT = 12000


def _check(ok, message):
    if not ok:
        raise Rejected("INVALID_REFINEMENT", message)


def _key(key):
    return isinstance(key, str) and re.fullmatch(SIGNATURE, key)


def _label(text, limit):
    # 名称仅作显示。资源路径、脚本、命令和文件引用不属于参数楼的输入。
    return (isinstance(text, str) and 0 < len(text) <= limit and text.strip() and ".." not in text
            and re.fullmatch(r"[\w ·•，。()（）\-#.]+", text))


def _author_plan(plan, p):
    """原系统单一矩形参数楼只开放首层。复用其平面字段、饰面和校验范围。"""
    import city_plan as layout
    layout.signature({"cityPlan":plan}, p)
    _check(len(plan["levels"]) == 1, "原建筑系统的普通参数楼仅支持首层平面。")
    level = plan["levels"][0]
    _check(isinstance(level, dict) and level.keys() == {"floor", "walls", "rooms"}
           and layout.integer(level["floor"], 1, 1) and isinstance(level["walls"], list)
           and len(level["walls"]) <= 128 and isinstance(level["rooms"], list)
           and len(level["rooms"]) <= 24, "室内平面须为首层，最多 128 面墙、24 个房间。")
    def point(v):
        return layout.point(v) and abs(v[0]) <= p["widthCm"]/2+1 and abs(v[1]) <= p["depthCm"]/2+1
    ids = set()
    for room in level["rooms"]:
        _check(isinstance(room, dict) and room.keys()-{"zone"} == {"id", "name", "ring"}
               and layout.valid_id(room["id"]) and room["id"] not in ids and _label(room["name"], 28)
               and room.get("zone", "outline") in ("outline", "stone", "wood", "soft")
               and isinstance(room["ring"], list) and 3 <= len(room["ring"]) <= 16
               and all(map(point, room["ring"])), "室内房间编号、名称、灰空间或轮廓无效。")
        ids.add(room["id"])
    for wall in level["walls"]:
        _check(isinstance(wall, dict) and wall.keys()-{"glazed", "finish", "tint"} ==
               {"id", "a", "b", "thicknessCm", "doors"} and layout.valid_id(wall["id"])
               and wall["id"] not in ids and point(wall["a"]) and point(wall["b"])
               and layout.integer(wall["thicknessCm"], 8, 40) and type(wall.get("glazed", False)) is bool
               and isinstance(wall.get("finish", "plaster"), str) and wall.get("finish", "plaster") in layout.FINISHES
               and isinstance(wall.get("tint", ""), str) and ("tint" not in wall or re.fullmatch("#[A-F0-9]{6}", wall["tint"]))
               and isinstance(wall["doors"], list) and len(wall["doors"]) <= 8
               and not (wall.get("glazed") and wall["doors"]), "室内隔墙的尺寸、位置或材质无效。")
        ids.add(wall["id"])
        length = math.dist(wall["a"], wall["b"])
        _check(length >= 40, "室内隔墙太短。")
        names, openings = set(), []
        for door in wall["doors"]:
            _check(isinstance(door, dict) and door.keys() == {"id", "widthCm", "heightCm", "offsetCm", "hinge", "swing"}
                   and layout.valid_id(door["id"]) and door["id"] not in names and door["hinge"] in ("left", "right")
                   and type(door["swing"]) is int and door["swing"] in (-1, 1)
                   and layout.integer(door["widthCm"], 85, 260) and layout.integer(door["heightCm"], 190, 320)
                   and layout.integer(door["offsetCm"], 0, length), "室内门的编号、位置、尺寸或开启方向无效。")
            names.add(door["id"])
            openings.append((door["offsetCm"]-door["widthCm"]/2, door["offsetCm"]+door["widthCm"]/2))
        end = 0
        for left, right in sorted(openings):
            _check(left-end >= 11.99 and right <= length-11.99, "室内门洞重叠或过于靠近墙端。")
            end = right


def _author(row):
    """只接收 CityRecipe 的编辑参数和九列局部几何，不接受路径、对象变换或执行请求。"""
    import city_building as building
    import city_envelope
    import city_plan
    data = row["author"]
    _check(isinstance(data, dict) and data.keys() == {"state", "style", "parts"}, "原建筑编辑数据字段不完整。")
    _check("partner" not in row, "请先拆分共用屋顶再使用原建筑系统。")
    state, parts = data["state"], data["parts"]
    _check(isinstance(state, dict) and state.keys()-{"plan", "envelope"} == {"name", "params", "nightPercent"}
           and _label(state["name"], 80) and city_plan.integer(state["nightPercent"], 0, 100),
           "原建筑的名称、亮窗比例或编辑字段无效。")
    p = state["params"]
    _check(isinstance(p, dict) and p.keys() == building.ENUMS.keys() | building.LIMITS.keys()
           | {"canopy"} | building.grade_fields(p), "原建筑参数缺失或包含未开放的字段。")
    for name, choices in building.ENUMS.items():
        _check(p[name] in choices, "原建筑选项无效 " + name)
    for name, bounds in building.LIMITS.items():
        _check(building.num(p[name], *bounds), "原建筑尺寸超限 " + name)
    _check(city_plan.integer(p["floors"], 1, 12) and city_plan.integer(p["bays"], 1, 6)
           and city_plan.integer(p["annexFloors"], 0, p["floors"]) and type(p["canopy"]) is bool,
           "原建筑限 1–12 层、1–6 开间，请核对楼层和雨棚。")
    _check(p["groundCm"] == p["floorCm"] == 330 and p["parapetCm"] == 0
           and p["annex"] == "none" and p["corner"] == "square",
           "原建筑须保持矩形基底、330 厘米层高、零附加女儿墙，不得增加附楼。")
    _check(all(row.get(k, p[k]) == p[k] for k in ("floors", "bays")), "精修楼层或开间与原建筑参数不一致。")
    _check(abs(p["entryOffsetCm"])+p["entryWidthCm"]/2 <= p["widthCm"]/2+.05, "主入口超出临街墙面。")
    building.style(data["style"])
    if "plan" in state:
        _author_plan(state["plan"], p)
    if "envelope" in state:
        envelope = state["envelope"]
        city_envelope.signature({"cityEnvelope":envelope}, p)
        _check(all(_label(item["name"], 24) for item in envelope.get("pieces", [])), "立面构件名含无效字符。")
    _check(isinstance(parts, list) and 1 <= len(parts) <= AUTHOR_PART_LIMIT,
           f"每栋原建筑须有 1–{AUTHOR_PART_LIMIT} 件，请简化立面、室内或屋面。")
    for item in parts:
        _check(isinstance(item, list) and len(item) == 9, "原建筑模块须为九列局部几何。")
        role, shape, x, y, z, w, d, h, yaw = item
        _check(isinstance(role, str) and (role in building.ROLES or city_envelope.ROLE.fullmatch(role)
               or city_plan.panel_role(role) or role in city_plan.ZONE_ROLES)
               and shape in building.SHAPES, "未知的原建筑材质角色或构件形状。")
        _check(all(building.num(v, -40000, 40000) for v in (x, y, z)) and building.num(yaw, -720, 720)
               and all(building.num(v, .1, 40000) for v in (w, d, h)), "原建筑构件位置、尺寸或朝向无效。")
        theta = math.radians(yaw)
        u, v = abs(math.cos(theta)), abs(math.sin(theta))
        _check(abs(x)+(u*w+v*d)/2 <= p["widthCm"]/2+500 and abs(y)+(u*d+v*w)/2 <= p["depthCm"]/2+500
               and z-h/2 >= -200 and z+h/2 <= p["floors"]*330+500, "原建筑构件超出本栋局部范围。")
    size = len(encode(data).encode("utf-8"))
    _check(size <= 512*1024, "单栋原建筑数据不能超过 512 KiB。")
    return len(parts), size


def _studio(data, floors, bays, joined):
    """用有效层数和开间核对每一项。只对派生数据排序，保留草稿原顺序。"""
    _check(isinstance(data, dict) and data.keys() == EMPTY_STUDIO.keys(),
           "单栋精修须且仅须提供 sign、windows、levels 和 props。")
    _check(data["sign"] in ("none", "board", "blade", "awning"), "招牌须选无、横招、竖招或雨棚。")
    for field, label, limit in (("windows", "窗格", 66), ("levels", "楼层用途", 11), ("props", "道具", 24)):
        _check(isinstance(data[field], list), f"{label}须为清单。")
        _check(len(data[field]) <= limit, f"每栋最多编辑 {limit} 项{label}。")
    seen = set()
    for item in data["windows"]:
        _check(isinstance(item, dict) and item.keys() == {"floor", "bay", "kind"}, "窗格须指定楼层、开间和窗型。")
        floor, bay = item["floor"], item["bay"]
        _check(type(floor) is int and 2 <= floor <= floors, f"窗格只能放在二层及以上，本栋共 {floors} 层。")
        _check(type(bay) is int and 1 <= bay <= bays, f"第 {floor} 层的窗格开间须在 1 到 {bays} 之间。")
        _check(item["kind"] in ("wide", "narrow", "solid", "balcony"), f"第 {floor} 层第 {bay} 开间窗型无效。")
        _check((floor, bay) not in seen, f"第 {floor} 层第 {bay} 开间重复指定了窗型。")
        seen.add((floor, bay))
    seen.clear()
    for item in data["levels"]:
        _check(isinstance(item, dict) and item.keys() == {"floor", "use"}, "楼层用途须指定楼层和用途。")
        floor = item["floor"]
        _check(type(floor) is int and 2 <= floor <= floors, f"分层用途从二层设置，本栋共 {floors} 层。")
        _check(item["use"] in TYPES["interior"], f"第 {floor} 层的室内用途无效。")
        _check(floor not in seen, f"第 {floor} 层重复指定了用途。")
        seen.add(floor)
    seen.clear()
    for item in data["props"]:
        _check(isinstance(item, dict) and item.keys() == {"id", "floor", "kind", "x", "y", "turn"},
               "道具须指定编号、楼层、种类、中心坐标和朝向。")
        key, floor, kind = item["id"], item["floor"], item["kind"]
        _check(isinstance(key, str) and re.fullmatch(r"p_[0-9a-f]{8}", key), "道具编号须为 p_ 加 8 位小写十六进制数。")
        _check(key not in seen, f"道具编号 {key} 重复。")
        seen.add(key)
        _check(type(floor) is int and 0 <= floor <= floors, f"道具 {key} 须放在屋顶或 1 到 {floors} 层。")
        _check(isinstance(kind, str) and kind in PROP_SIZE, f"道具 {key} 的种类无效。")
        _check((floor == 0) == (kind in ROOF_PROPS), f"道具 {key} 的类型与楼层不符。设备仅放屋面，家具仅放室内。")
        _check(floor != 0 or not joined, "共用屋顶不能单独布置设备，请先拆分屋顶。")
        _check(all(type(item[k]) is int and 0 <= item[k] <= 100 for k in ("x", "y")),
               f"道具 {key} 的中心坐标须为 0 到 100 的整数百分比。")
        _check(type(item["turn"]) is int and 0 <= item["turn"] <= 3, f"道具 {key} 的朝向须为 0 到 3 个直角。")
    return dict(sign=data["sign"], windows=sorted(data["windows"], key=lambda w: (w["floor"], w["bay"])),
                levels=sorted(data["levels"], key=lambda entry: entry["floor"]),
                props=sorted(data["props"], key=lambda p: (p["floor"], p["id"])))


def _fit_props(studio, body, row):
    """按建筑本地坐标验算。真实 P1、旋转楼、开廊和屋面都采用最终矩形。"""
    a, b, _, d = body
    width, depth = math.dist(a, b), math.dist(a, d)
    passage = row.get("corridor", "closed") != "closed"
    entry = width * row.get("doorPct", 50) / 100
    # CityFrontage 首层直通廊两侧各有最多 18 cm 实体隔墙。
    corridor_half = min(275, width * .14) / 2 + 18
    placed = {}
    eps = .001
    for item in studio["props"]:
        key, floor = item["id"], item["floor"]
        x, y = width * item["x"] / 100, depth * item["y"] / 100
        w, h, _ = PROP_SIZE[item["kind"]]
        if item["turn"] % 2:
            w, h = h, w
        left, bottom, right, top = x-w/2, y-h/2, x+w/2, y+h/2
        _check(min(left, bottom, width-right, depth-top) >= 35-eps,
               f"道具 {key} 的外缘距外墙不足 35 厘米，请向内移动或转向。")
        _check(not (floor == 1 and passage and abs(x-entry) < w/2+corridor_half-eps),
               f"道具 {key} 挡住了首层穿廊或隔墙，请移到通道两侧。")
        level = placed.setdefault(floor, [])
        for other, l, btm, r, t in level:
            _check(left >= r-eps or bottom >= t-eps or right <= l+eps or top <= btm+eps,
                   f"同层道具 {key} 与 {other} 重叠，请移开后再试。")
        level.append((key, left, bottom, right, top))


def validate(config):
    _check(isinstance(config, dict) and config.keys()-{"modular"} == DEFAULT.keys(), "精修规则不完整。")
    _check(type(config.get("modular", False)) is bool, "立面模块拆分开关须为布尔值。")
    limits, defaults, edits = (config[k] for k in ("limits", "defaults", "edits"))
    _check(isinstance(limits, dict) and set(limits) == set(DEFAULT["limits"]) and all(
        type(v) in (int, float) and 1 <= v <= (100 if k == "heightM" else 3000)
        for k, v in limits.items()), "请检查限高和通行距离，使用米为单位。")
    _check(isinstance(defaults, dict) and set(defaults) == set(DEFAULT["defaults"])
           and all(v in TYPES[k] or (k == "facade" and v == "mixed") for k, v in defaults.items()), "批量样式无效。")
    _check(isinstance(edits, dict) and len(edits) <= 240, "单栋编辑最多 240 栋。")
    modules = total_bytes = 0
    for key, row in edits.items():
        _check(_key(key) and isinstance(row, dict) and not row.keys() - EDIT_FIELDS
               and isinstance(row.get("anchor"), str) and re.fullmatch(r"[0-9a-f]{20}", row["anchor"]),
               "请重新选择地块对应的沿街建筑。")
        for k, allowed in TYPES.items():
            _check(k not in row or row[k] in allowed, "立面、屋顶、室内或通廊选项无效。")
        for k, (lo, hi) in NUMBERS.items():
            _check(k not in row or type(row[k]) is int and lo <= row[k] <= hi, "请检查层数、开间数和门位百分比。")
        _check(type(row.get("locked", False)) is bool and (not row.get("locked") or
               {"floors", "facade", "interior", "roof", "bays"} <= row.keys()), "锁定时请固定楼层和样式。")
        _check(isinstance(row.get("part", ""), str) and re.fullmatch(r"[a-zA-Z0-9_.:/-]{0,80}", row.get("part", "")),
               "构件键仅支持英文、数字和分隔符。")
        if "partner" in row:
            other = row["partner"]
            _check(_key(other) and key != other and isinstance(edits.get(other), dict)
                   and edits[other].get("partner") == key and "floors" in row
                   and "p1" not in row, "合顶须选择两栋共墙、同高的普通建筑。")
        if "p1" in row:
            p = row["p1"]
            _check(isinstance(p, dict) and set(p) == {"digest", "widthCm", "depthCm", "heightCm", "format"}
                   and p["format"] in ("obj", "stl", "glb", "3dm")
                   and isinstance(p["digest"], str) and re.fullmatch(r"[a-f0-9]{24}", p["digest"])
                   and all(type(p[k]) in (float, int) and 300 <= p[k] <= 4000 for k in ("widthCm", "depthCm", "heightCm")),
                   "P1 体块的轮廓或高度无效。")
            _check(p["heightCm"] <= 3960 and row.get("floors") == int(p["heightCm"]/330+.5),
                   "P1 按回传高度折算层数，需先解除体块才能改层。")
        if row.get("corridor", "closed") != "closed":
            _check(row.get("doorPct", 50) == row.get("servicePct", 50), "直通廊的主入口和后门须对齐。")
        if "studio" in row:
            _studio(row["studio"], row.get("floors", 12), row.get("bays", 6), "partner" in row)
        if "modules" in row:
            facade_modules.validate(row["modules"], key)
        if "author" in row:
            try:
                count, size = _author(row)
            except Rejected:
                raise
            except (ValueError, KeyError, TypeError, ArithmeticError, RecursionError) as error:
                raise Rejected("INVALID_REFINEMENT", "原建筑编辑数据无效。" + str(error)[:120], [key]) from error
            modules += count
            total_bytes += size
            _check(modules <= AUTHOR_TOTAL_LIMIT and total_bytes <= 2*1024**2, "原建筑合计不能超过 12000 个模块或 2 MiB。")


def _parts():
    """只解析本项目两套固定目录的构件键，输入键不拼接文件路径。"""
    result = {}
    for name, style in KITS.items():
        try:
            parts = json.loads((ROOT/"library/kits"/name/"catalog.json").read_text(encoding="utf-8-sig"))["parts"]
            for item in parts:
                key = item["id"] if isinstance(item, dict) else item
                result[name+"/"+key] = "brick" if key in ("Brick", "Clay", "ClayCool") else style
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return result


def _point(a, b, t):
    return [round(u+(v-u)*t, 5) for u, v in zip(a, b)]


def _anchor(b):
    coords = [round(n*10) for p in b["footprintCm"] for n in p]
    return hashlib.sha256(encode([b["roadId"], b["parcelId"], round(b["zCm"]*10), coords]).encode()).hexdigest()[:20]


def _touch(a, b):
    if a["blockId"] != b["blockId"] or a["roadId"] != b["roadId"] or a["zCm"] != b["zCm"]:
        return False
    p, q = a["footprintCm"], b["footprintCm"]
    return any(max(math.dist(x[1], y[0]), math.dist(x[2], y[3])) <= 2
               for x, y in ((p, q), (q, p)))


def _street(door, body, path):
    """门沿真实墙面移动，出门点投影至对应曲线的人行道外缘。"""
    u, v = (body[1][i]-body[0][i] for i in range(2))
    def station(p):
        return u*(p[0]-door[0])+v*(p[1]-door[1])
    for a, b in zip(path, path[1:]):
        x, y = station(a), station(b)
        if x <= .1 and y >= -.1 and y > x:
            return _point(a, b, min(1, max(0, -x/(y-x))))
    raise Rejected("INVALID_ENTRY", "主入口未对准本宗的临街边。")


def _apply(b, lot, row, defaults, parts):
    key = b["id"]
    a, c, d, e = b["footprintCm"]
    width, depth = math.dist(a, c), math.dist(a, e)
    p1 = row.get("p1")
    b["anchor"] = _anchor(b)
    b["envelopeCm"] = [round(width, 3), round(depth, 3)]
    if p1:
        if p1["widthCm"] > width+.05 or p1["depthCm"] > depth+.05:
            raise Rejected("P1_OUTSIDE", "P1 体块超过本栋的可建面宽或进深，原楼已保留。", [key])
        x = max(0, (1-p1["widthCm"]/width)/2)
        y = min(1, p1["depthCm"]/depth)
        back1, back2 = _point(a, e, y), _point(c, d, y)
        b["footprintCm"] = [_point(a,c,x), _point(a,c,1-x), _point(back1,back2,1-x), _point(back1,back2,x)]
        width = p1["widthCm"]
    a, c, d, e = b["footprintCm"]
    z = b["zCm"]
    author = row.get("author")
    params = author["state"]["params"] if author else {}
    if author:
        _check(abs(params["widthCm"]-math.dist(a,c)) <= .1 and abs(params["depthCm"]-math.dist(a,e)) <= .1,
               "原建筑的面宽或进深与当前基底不符，请先还原快调再改变基底。")
    b["floors"] = params.get("floors", row.get("floors", b["floors"]))
    b["heightCm"] = b["floors"]*330
    door = .5 + params["entryOffsetCm"]/params["widthCm"] if author else row.get("doorPct", 50)/100
    b["doorCm"] = [*_point(a,c,door), z]
    b["streetCm"] = [*_street(b["doorCm"], b["footprintCm"], lot["frontagePathCm"]), z]
    b["serviceCm"] = [*_point(e,d,row.get("servicePct", 50)/100), z]
    part = row.get("part", "")
    other = row.get("partner")
    fallback = bool(part and part not in parts)
    roof_id = "r_"+hashlib.sha256(encode(sorted([key, other])).encode()).hexdigest()[:12] if other else ""
    # 将混搭规则解析成原生 CityFrontage 已支持的材质。按稳定楼号取样，避免邻楼随编辑漂移。
    facade = defaults["facade"]
    if facade == "mixed":
        variant = hashlib.sha256(key.encode("utf-8")).digest()[0] % 8
        facade = ("auto", "modern", "auto", "brick", "stone", "brick", "auto", "stone")[variant]
    b["detail"] = dict(facade=parts.get(part, row.get("facade", facade)),
                       bays=params.get("bays", row.get("bays", min(5, max(1, int(width/290+.5))))),
                       serviceDoorCm=b["serviceCm"], roof="joined" if other else row.get("roof", defaults["roof"]),
                       roofGroup=roof_id, interior=row.get("interior", defaults["interior"]),
                       fallback=fallback, p1=bool(p1), corridor=not fallback and not author and row.get("corridor","closed") != "closed")
    if "studio" in row and row["studio"] != EMPTY_STUDIO:
        studio = _studio(row["studio"], b["floors"], b["detail"]["bays"], bool(other))
        _fit_props(studio, b["footprintCm"], row)
        if not fallback and not author:
            b["detail"]["studio"] = studio
    if author and not fallback:
        # 原系统的可编辑状态只进工程，渲染端只接收固定材质、局部几何和亮窗设置。
        b["detail"]["author"] = dict(style=author["style"], parts=author["parts"],
                                      nightPercent=author["state"]["nightPercent"], use=params["use"])


def _capacity(plan):
    area = plan["stats"]["blockAreaM2"]
    footprint = gross = 0
    for b in plan["buildings"]:
        a, c, _, e = b["footprintCm"]
        value = math.dist(a, c) * math.dist(a, e)/10000
        footprint += value
        gross += value*b["floors"]
    plan["stats"].update(footprintM2=round(footprint,2), grossFloorAreaM2=round(gross,2),
                         coverage=round(footprint/area,6) if area else 0, far=round(gross/area,6) if area else 0)


def decorate(geometry, config):
    """得到真实入口与共墙关系，未通过保护检查的试排不允许采纳。"""
    plan = geometry.get("frontage", {"buildings": [], "parcels": []})
    buildings = {b["id"]: b for b in plan["buildings"]}
    lots = {p["id"]: p for p in plan["parcels"]}
    edits, limits = config["edits"], config["limits"]
    issues = []
    def flag(key, code, message, hard=False):
        b = buildings.get(key)
        issues.append(dict(buildingId=key, objectIds=[key], code=code, message=message, blocking=hard,
                           locationCm=b["doorCm"] if b else None))
    parts = _parts() if any(v.get("part") for v in edits.values()) else {}
    for key, row in edits.items():
        if key not in buildings or row["anchor"] != _anchor(buildings[key]):
            raise Rejected("PROTECTED_BUILDING", "本次操作会移除或移动已精修楼栋，请先恢复该栋或调整生成范围。", [key])
    for key, b in buildings.items():
        row = edits.get(key, {})
        _apply(b, lots[b["parcelId"]], row, config["defaults"], parts)
        if config.get("modular"):
            facade_modules.configure(b, row.get("modules", {}))
        if b["detail"]["fallback"]:
            flag(key, "MISSING_PART", f'缺件 {row["part"]}，保留白模。')
        if b["heightCm"] > limits["heightM"]*100+.01:
            flag(key, "HEIGHT_LIMIT", f'楼高 {b["heightCm"]/100:g} m，超限 {b["heightCm"]/100-limits["heightM"]:.2f} m。请减层或调整限高。', True)
    for key, b in buildings.items():
        b["mates"] = sorted(k for k, n in buildings.items() if k != key and _touch(b, n)
                            and not n["detail"]["p1"] and not n["detail"]["fallback"])
        partner = edits.get(key, {}).get("partner")
        if partner and (partner not in b["mates"] or buildings[partner]["floors"] != b["floors"]):
            raise Rejected("INVALID_ROOF", "合顶两栋必须共墙、同高，且都有可用的立面。", [key, partner])
    if buildings:
        _capacity(plan)
    if config.get("modular"):
        plan["moduleSummary"] = facade_modules.summary(buildings.values())
    else:
        plan.pop("moduleSummary", None)
    return issues


def check(project, saved, proposed, geometry, request):
    config = proposed.get("refine", DEFAULT)
    edits = config["edits"]
    prior = saved.get("refine", DEFAULT)["edits"]
    released = request.get("releaseIds", [])
    _check(isinstance(released, list) and len(released) <= 240 and all(_key(k) for k in released), "解除保护的楼栋编号无效。")
    for key, old in prior.items():
        row = edits.get(key)
        if old.get("locked") and row not in (old, dict(old, locked=False)):
            raise Rejected("LOCKED", "已采纳的锁定楼须先单独解锁并采纳。", [key])
        if row is None and key not in released:
            raise Rejected("PROTECTED_BUILDING", "请先在单栋精修中明确恢复受保护对象。", [key])
        if (row is not None and old.get("studio", EMPTY_STUDIO) != EMPTY_STUDIO
                and "studio" not in row and key not in released):
            raise Rejected("PROTECTED_BUILDING", "本次操作会丢失单栋精修，请保留设置或明确清空。", [key])
        if row is not None and "author" in old and "author" not in row and key not in released:
            raise Rejected("PROTECTED_BUILDING", "本次操作会丢失原建筑编辑结果，请先明确还原快调。", [key])
        if row is not None and old.get("modules") and "modules" not in row and key not in released:
            raise Rejected("PROTECTED_BUILDING", "本次操作会丢失立面模块换型，请保留设置或明确清空。", [key])
    issues = decorate(geometry, config)
    limits = config["limits"]
    buildings = geometry.get("frontage", {}).get("buildings", [])
    corridors = {b["id"]: edits[b["id"]]["corridor"] for b in buildings if b["detail"]["corridor"]}
    include_routes = request.get("includeRoutes", False)
    if include_routes:
        from . import access
        obstacles = [dict(polygonCm=a["polygonCm"], zCm=0) for a in project["areas"]]
        data = access.solve(dict(geometry, accessObstacles=obstacles),
                            dict(corridors=corridors, walkLimitM=limits["walkLimitM"], serviceLimitM=limits["serviceLimitM"]))
    else:
        # 室内图直接使用精修后的前后门，即使不构建街坊通行图也能显示穿廊。
        segments = [dict(blockId=b["blockId"], buildingId=b["id"], mode=corridors.get(b["id"], "closed"),
                         pointsCm=[b["doorCm"], b["serviceCm"]])
                    for b in sorted(buildings, key=lambda b: (b["blockId"], b["id"]))]
        data = dict(blocks=[], routes=[], corridors=segments, unreachable=[], stats={})
    for route in data["routes"]:
        if route["reachable"] and not route["overLimit"]:
            continue
        walk = route["mode"] == "walk"
        label = "步行" if walk else "后勤"
        limit = limits["walkLimitM" if walk else "serviceLimitM"]
        key = route["buildingId"]
        b = next(b for b in geometry["frontage"]["buildings"] if b["id"] == key)
        message = (f'{label} {route["lengthM"]} m，超出 {route["lengthM"]-limit:.1f} m。'
                   if route["reachable"] else f'{label}不可达 · {route["reason"]}')
        issues.append(dict(buildingId=key, objectIds=[key], code="DISTANCE" if route["reachable"] else "NO_ACCESS",
                           message=message, blocking=False, locationCm=b["doorCm" if walk else "serviceCm"]))
    geometry["inspection"] = dict(data, includeRoutes=include_routes, limits=limits, issues=issues, protectedCount=len(edits))
    return [i for i in issues if i["blocking"]]


def example(project, rules):
    """初次联调沿用六街坊实际方案，选择一栋临街小店及相邻楼合顶。"""
    from . import road_editor
    if "refine" in rules:
        raise Rejected("INVALID_REFINEMENT", "已有精修记录，请直接选择单栋。")
    scene = road_editor.review(project, {"rules":rules})
    geometry = scene["geometry"]
    config = deepcopy(DEFAULT)
    decorate(geometry, config)
    buildings = geometry.get("frontage", {}).get("buildings", [])
    _check(buildings, "请先生成街坊建筑。")
    edits = config["edits"]
    for i, b in enumerate(buildings):
        if i % 4 == 2:
            edits[b["id"]] = dict(anchor=b["anchor"], facade="brick" if i%8==2 else "stone")
    chosen = next((b for b in buildings if b["id"] == "b-b93a614fca792-2-2"), buildings[0])
    edits[chosen["id"]] = dict(anchor=chosen["anchor"], facade="modern", interior="shop", roof="equipment",
                               corridor="walk", bays=3)
    first = next((b for b in buildings if b["mates"] and chosen["id"] not in [b["id"], *b["mates"]]), None)
    if first:
        second = next(b for b in buildings if b["id"] == first["mates"][0])
        for b, other in ((first, second), (second, first)):
            edits[b["id"]] = dict(anchor=b["anchor"], roof="flat", floors=4, partner=other["id"], facade="brick")
    return dict(rules=dict(rules, refine=config), selected=chosen["id"])


def import_mass(data):
    import mass_exchange
    if data["format"] not in ("obj", "glb", "stl", "3dm") or not isinstance(data["data"], str):
        raise Rejected("INVALID_P1", "请上传 OBJ、GLB、STL 或 3DM 的封闭矩形体块。")
    try:
        return mass_exchange.run_worker(dict(action="frontage", format=data["format"], data=data["data"],
            site=dict(boundaryCm=[[0,0],[4000,0],[4000,4000],[0,4000]], setbackCm=0), options={}))
    except ValueError as exc:
        raise Rejected("INVALID_P1", str(exc)) from exc


def _verify_studio(row, building, verify):
    """实例的合并包围盒按本栋临街边建立的局部坐标系核验。"""
    detail = building["detail"]
    planned = detail["studio"]
    try:
        actual = _studio(row.get("studio"), building["floors"], detail["bays"], detail["roof"] == "joined")
    except Rejected:
        verify(False)
        return
    verify(actual == planned)
    measured = row.get("studioMeasured")
    pending = {p["id"]: p for p in planned["props"]}
    verify(isinstance(measured, list) and len(measured) == len(pending))
    a, b, _, d = building["footprintCm"]
    yaw = math.degrees(math.atan2(b[1]-a[1], b[0]-a[0]))
    for item in measured:
        verify(isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"] in pending)
        p = pending.pop(item["id"])
        size = PROP_SIZE[p["kind"]]
        floor = p["floor"]
        base = (building["floors"]*330-41 if floor == 0 else 2 if floor == 1 else (floor-1)*330+5)
        center = [a[i]+(b[i]-a[i])*p["x"]/100+(d[i]-a[i])*p["y"]/100 for i in range(2)]
        center.append(building["zCm"]+base+size[2]/2)
        for field, target in (("positionCm", center), ("sizeCm", size)):
            measured_value = item.get(field)
            verify(isinstance(measured_value, list) and len(measured_value) == 3
                   and all(type(v) in (int, float) and abs(v) <= 2e6 for v in measured_value)
                   and math.dist(measured_value, target) <= 1)
        rotation = item.get("yawDegrees")
        verify(type(rotation) in (int, float) and abs(rotation) <= 3600
               and abs((rotation-yaw+p["turn"]*90+180) % 360-180) <= .1)


def _author_bounds(building):
    """由楼底中心和临街边恢复每件的世界坐标范围。附加亮窗片不参与主体边界核对。"""
    a, b, c, _ = building["footprintCm"]
    yaw = math.atan2(b[1]-a[1], b[0]-a[0])
    u, v = math.cos(yaw), math.sin(yaw)
    cx, cy = (a[0]+c[0])/2, (a[1]+c[1])/2
    low, high = [math.inf]*3, [-math.inf]*3
    for _, _, x, y, z, w, d, h, angle in building["detail"]["author"]["parts"]:
        theta = yaw + math.radians(angle)
        co, si = abs(math.cos(theta)), abs(math.sin(theta))
        center = (cx+u*x-v*y, cy+u*y+v*x, building["zCm"]+z)
        for i, size in enumerate((co*w+si*d, si*w+co*d, h)):
            low[i] = min(low[i], center[i]-size/2)
            high[i] = max(high[i], center[i]+size/2)
    return [low, high]


def _verify_author(row, building, verify):
    source = building["detail"]["author"]
    count = len(source["parts"])
    night = row.get("authorNightInstances", 0)
    verify(type(row.get("authorParts")) is int and row["authorParts"] == count and
           type(night) is int and 0 <= night <= count and row["instances"] == count+night)
    verify(type(row.get("authorNightPercent")) is int and row["authorNightPercent"] == source["nightPercent"]
           and row.get("authorStyle") == source["style"] and row.get("studio") is None)
    bounds = row.get("authorBoundsCm")
    verify(isinstance(bounds, list) and len(bounds) == 2)
    for measured, target in zip(bounds, _author_bounds(building)):
        verify(isinstance(measured, list) and len(measured) == 3
           and all(type(v) in (int, float) and abs(v) <= 2e6 and abs(v-t) <= 2 for v, t in zip(measured, target)))


def verify_detail(answer, buildings):
    """按稳定 ID 逐栋核对 PCG 的门、缺件、楼型和共享屋顶输出。"""
    def verify(valid):
        if not valid:
            raise Rejected("RECEIPT_MISMATCH", "UE 单栋精修回读与试排不一致，请重新预览。")
    expected = {b["id"]: b for b in buildings if "detail" in b}
    rows = answer.get("detailReadback")
    verify(isinstance(rows, list) and len(rows) == len(expected))
    counts = dict(detailCount=len(expected), serviceDoorCount=0, joinedRoofCount=0, p1Count=0, fallbackCount=0)
    studio_count = sum("studio" in b["detail"] for b in expected.values())
    if studio_count or "studioCount" in answer:
        counts["studioCount"] = studio_count
    author_count = sum("author" in b["detail"] for b in expected.values())
    if author_count or "authorCount" in answer:
        counts["authorCount"] = author_count
    instances = 0
    for row in rows:
        verify(isinstance(row, dict) and isinstance(row.get("id"), str) and row["id"] in expected)
        b = expected.pop(row["id"])
        d = b["detail"]
        verify(type(row.get("instances")) is int and row["instances"] > 0)
        instances += row["instances"]
        if "author" in d:
            _verify_author(row, b, verify)
            continue
        verify("authorParts" not in row)
        verify(row.get("fallback") is d["fallback"] and row.get("p1") is d["p1"])
        if "studio" in d:
            _verify_studio(row, b, verify)
        else:
            verify(row.get("studio") is None and row.get("studioMeasured") in (None, []))
        counts["p1Count"] += int(d["p1"])
        if d["fallback"]:
            counts["fallbackCount"] += 1
            verify(row["instances"] == 1 and row.get("doorCm") is None and row.get("serviceDoorCm") is None)
            continue
        verify(all(row.get(k) == d[k] for k in ("facade", "bays", "roof", "interior"))
               and type(row["bays"]) is int and row.get("corridor") is d["corridor"])
        counts["joinedRoofCount"] += int(d["roof"] == "joined")
        counts["serviceDoorCount"] += 1
        for k, p in (("doorCm", b["doorCm"]), ("serviceDoorCm", d["serviceDoorCm"])):
            actual = row.get(k)
            verify(isinstance(actual, list) and len(actual) == 3 and all(type(v) in (int,float) for v in actual)
                   and math.dist(actual, p) <= 1)
    verify(all(type(answer.get(k)) is int and answer[k] == n for k, n in counts.items()))
    verify(instances == answer["frontageInstances"])
    modules = facade_modules.verify_receipt(answer, buildings, verify)
    return dict(counts, detailReadback=rows, **modules)
