"""沿已求解的街坊内缘分宗。所有工作坐标为厘米，不读取场景或写入工程。"""
from bisect import bisect_left, bisect_right
from collections import defaultdict, OrderedDict
import hashlib
import json
import math
import threading

import parcel_edit as pe
from site_terrain import world_ring
from street_curve import bounds, lerp, meets, normalize
from street_geometry import cross, cut, dot, rect, sub
from street_lots import area, contains

from .frontage import validate


MAX_PARCELS = 240
LANE_CM = 400
EPS = .01
_CACHE = OrderedDict()
_CACHE_LOCK = threading.Lock()


def _level(z):
    if type(z) not in (float, int) or not -2e6 <= z <= 2e6:
        raise ValueError("街坊标高必须是范围内的有限厘米数")
    return z


def _points(raw, minimum=2):
    if not isinstance(raw, (tuple, list)) or not minimum <= len(raw) <= 512:
        raise ValueError("街坊边界点数无效或超过 512 点预算")
    for p in raw:
        if (not isinstance(p, (tuple, list)) or len(p) != 2 or
                any(type(v) not in (float, int) or not -2e6 <= v <= 2e6 for v in p)):
            raise ValueError("街坊边界需要有限的二维厘米坐标")
    return [tuple(p) for p in raw]


def _ring(raw):
    ring = pe.clean(_points(raw, 3))
    if len(ring) < 3 or abs(pe.signed(ring)) < 1 or not pe.simple(ring):
        raise ValueError("街坊或保护区轮廓自交或退化")
    return ring if pe.signed(ring) > 0 else ring[::-1]


def _xy(p):
    return [round(p[0], 5), round(p[1], 5)]


def _cells(box):
    x, y, r, t = [math.floor(v / 3200) for v in box]
    if (r-x+1)*(t-y+1) > 64:
        return None
    return [(a, b) for a in range(x, r+1) for b in range(y, t+1)]


class _Occupied:
    """按平面格网筛选凸片。河岸等大范围掩膜只存一次。"""
    def __init__(self, geometry, obstacles):
        self.grid = defaultdict(list)
        self.large = []
        self.all = []
        for row in [*obstacles, *geometry.get("spaces", []), *geometry.get("blockLanes", [])]:
            z = _level(row.get("zCm", 0))
            for part in pe.parts(_ring(row["polygonCm"])):
                self.add(part, z)
        # 断头路不会切开街坊，仍占用街坊内部。采用原有三角补面和箱体的实际投影。
        for piece in geometry.get("components", []):
            role = piece.get("role")
            if role not in ("road", "walk"):
                continue
            z = _level(piece["positionCm"][2]) + (25 if role == "road" else 20)
            self.add(_points(world_ring(piece), 3), z, paved=True)

    def add(self, poly, z, paved=False):
        box = bounds(poly)
        cells = _cells(box)
        entry = (len(self.all), box, poly, z, paved)
        self.all.append(entry)
        if cells is None:
            self.large.append(entry)
        else:
            for cell in cells:
                self.grid[cell].append(entry)

    def conflicts(self, poly, z):
        box = bounds(poly)
        cells = _cells(box)
        rows = [self.all] if cells is None else [self.large, *(self.grid.get(c, ()) for c in cells)]
        seen = set()
        for group in rows:
            for i, other, mask, level, paved in group:
                if i in seen or not meets(box, other):
                    continue
                seen.add(i)
                # 地块只在同层互斥。桥面以下预留最高 12 层的净空，改层数不重分宗。
                if abs(level-z) > EPS and not (paved and z < level <= z+12*330):
                    continue
                if pe.overlap(poly, mask):
                    return True
        return False


class _Side:
    """合并同一路段的连续横断面，按真实临街弧长定位，宗地分界用共用法线。"""
    def __init__(self, key, line):
        self.key = key
        self.line = line
        self.join = {}
        self.stations = [0.]
        self.units = []
        for a, b in zip(line, line[1:]):
            self.stations.append(self.stations[-1] + math.dist(a, b))
            self.units.append(normalize(sub(b, a)))
        self.length = self.stations[-1]

    def at(self, s):
        i = min(len(self.units)-1, max(0, bisect_right(self.stations, s)-1))
        a, b = self.stations[i:i+2]
        u = self.units[i]
        if s < EPS and False in self.join:
            u = self.join[False]
        elif s > self.length-EPS and True in self.join:
            u = self.join[True]
        elif i and abs(s-a) < EPS:
            v = self.units[i-1]
            u = normalize((u[0]+v[0], u[1]+v[1]))
        return lerp(self.line[i], self.line[i+1], (s-a)/(b-a)), u

    def slice(self, start, end):
        a, left = self.at(start)
        b, right = self.at(end)
        return [a, *self.line[bisect_right(self.stations, start+EPS):bisect_left(self.stations, end-EPS)], b], left, right


def _sides(block):
    fronts, ids = block["fronts"], block["roadIds"]
    if len(fronts) != len(ids) or len(fronts) > 1024:
        raise ValueError("街坊临街边与道路来源不对应或超过预算")
    groups = []
    for raw, key in zip(fronts, ids):
        a, b = _points(raw)
        if math.dist(a, b) < EPS:
            continue
        if groups and groups[-1][0] == key and math.dist(groups[-1][1][-1], a) < EPS:
            groups[-1][1].append(b)
        else:
            groups.append((key, [a, b]))
    if len(groups) > 1 and groups[0][0] == groups[-1][0] and math.dist(groups[-1][1][-1], groups[0][1][0]) < EPS:
        groups[0][1][:0] = groups.pop()[1][:-1]
    if not groups:
        return []
    # 图形旋转或采样点增减不改变首边，边序也不依赖后续排布的优先级。
    first = min(range(len(groups)), key=lambda i: (groups[i][0], groups[i-1][0], groups[(i+1)%len(groups)][0]))
    sides = [_Side(k, line) for k, line in groups[first:]+groups[:first]]
    for i, side in enumerate(sides):
        prev = sides[i-1]
        a, b = prev.units[-1], side.units[0]
        if math.dist(prev.line[-1], side.line[0]) < EPS and dot(a, b) > .93:
            # 平顺续段共用端点法线，防止把微小切线误差误作锐角路口。
            prev.join[True] = side.join[False] = normalize((a[0]+b[0], a[1]+b[1]))
    return sides


def _trim(side, neighbor, end, depth, reserved):
    """在转角用相邻街界及其已占后界限定开间。斜街还须检查进深处的净宽。"""
    if end in side.join:
        return 0
    p, u = (side.line[-1], side.units[-1]) if end else (side.line[0], side.units[0])
    q, v = (neighbor.line[0], neighbor.units[0]) if end else (neighbor.line[-1], neighbor.units[-1])
    rate = cross(v, u)*(-1 if end else 1)
    if rate <= .01:
        return 0
    back = cross(v, sub(p, q)) + min(0, depth*dot(u, v))
    return max(0, ((depth if reserved else 0)-back)/rate)


def _shape(side, start, end, config, lane=False):
    """将曲线弦方向作为楼体横轴。保留真实前界，按两侧分界线的最窄截面内接矩形。"""
    path, left, right = side.slice(start, end)
    a, b = path[0], path[-1]
    width = math.dist(a, b)
    if width < 1:
        return
    u = normalize(sub(b, a))
    if min(dot(u, left), dot(u, right)) < .5:
        return
    local = [(dot(u, sub(p, a)), cross(u, sub(p, a))) for p in path]
    if any(q[0]-p[0] < .001 for p, q in zip(local, local[1:])):
        return
    front = max(y for x, y in local) + config["setbackCm"]
    rear = front + config["depthCm"]
    depth = rear + config["yardCm"]
    def limits(t):
        return (-t*cross(u, left)/dot(u, left), width-t*cross(u, right)/dot(u, right))
    lo, hi = limits(depth)
    if hi-lo < 100:
        return
    poly = path + rect(a, u, lo, hi, 0, depth)[2:]
    if lane:
        return poly, min(width, hi-lo)
    l0, r0 = limits(front)
    l1, r1 = limits(rear)
    lo = max(0, l0, l1)+config["gapCm"]/(2*dot(u, left))
    hi = min(width, r0, r1)-config["gapCm"]/(2*dot(u, right))
    if hi-lo < 300-EPS:
        return
    body = rect(a, u, lo, hi, front, rear)
    # 门中点沿临街立面外法线，投到同一宗地的实际步道边。
    x = (lo+hi)/2
    j = next(i for i in range(1, len(local)) if local[i][0] >= x)
    t = (x-local[j-1][0])/(local[j][0]-local[j-1][0])
    street = lerp(path[j-1], path[j], t)
    return poly, (body, lerp(body[0], body[1], .5), street), path, depth


def _claim(poly, parts, occupied, z):
    """对凸片核验完整面积，避免仅看四角时跨出凹边。所有检查通过才登记占地。"""
    if not pe.simple(poly) or pe.signed(poly) < 1:
        return False
    try:
        pieces = pe.parts(poly)
    except ValueError:
        return False
    for piece in pieces:
        if occupied.conflicts(piece, z):
            return False
        if len(parts) == 1:
            if not all(contains(parts[0], p, EPS) for p in piece):
                return False
        elif area(piece)-sum(area(cut(piece, region)[0]) for region in parts
                             if meets(bounds(piece), bounds(region))) > .1:
            return False
    for piece in pieces:
        occupied.add(piece, z)
    return True


def _height(key, o):
    change = o["overrides"].get(key, {})
    raw = hashlib.sha256(f'{o["seed"]}/{key}'.encode()).digest()
    delta = int.from_bytes(raw[:4], "big") % (2*o["variation"]+1) - o["variation"]
    return change.get("floors", max(1, min(12, o["floors"]+delta)))


def _access(side, start, span, width, config, parts, occupied, z):
    """预留通院巷。向内收窄的弯路需扩大巷口，确保前后净宽均不少于 4 米。"""
    gap = LANE_CM
    for _ in range(4):
        count = int((span-gap+EPS)//width)
        if count < 2:
            return
        middle = start+(span-gap)*(count//2)/count
        proposal = _shape(side, middle, middle+gap, config, True)
        if not proposal:
            return
        poly, clear = proposal
        if clear >= LANE_CM-EPS:
            if _claim(poly, parts, occupied, z):
                return gap, poly, clear
            return
        gap += math.ceil((LANE_CM-clear)*1.25)


def _fill(block, ring, occupied, o, result):
    parts, sides = pe.parts(ring), _sides(block)
    depth = o["depthCm"]+o["setbackCm"]+o["yardCm"]
    # 过大的楼间距需要降低宗地数量，保留至少 3 米的可建净开间。
    width, key, z = max(o["frontCm"], o["gapCm"]+300), block["id"], _level(block["zCm"])
    first, claimed, lane, skipped = len(result["parcels"]), set(), None, 0
    attempts = 0
    for i in sorted(range(len(sides)), key=lambda k: (-round(sides[k].length, 3), k)):
        side, before, after = sides[i], (i-1)%len(sides), (i+1)%len(sides)
        start = _trim(side, sides[before], False, depth, (before, True) in claimed)
        stop = side.length - _trim(side, sides[after], True, depth, (after, False) in claimed)
        span = stop-start
        if span < width-EPS:
            continue
        gap = 0
        if lane is None and span >= 2*width+LANE_CM:
            # 留在两宗之间，尽量居中。入口若被占用，继续尝试其余临街边。
            proposal = _access(side, start, span, width, o, parts, occupied, z)
            if proposal:
                gap, access, clear = proposal
                lane = dict(id="l-"+key, blockId=key, roadId=side.key, zCm=z,
                            widthCm=round(clear, 5), polygonCm=list(map(_xy, access)), areaM2=round(area(access)/10000, 4))
        n = int((span-gap+EPS)//width)
        attempts += n
        if attempts > 2048:
            raise ValueError("街坊候选地块超过计算预算，请缩小选择范围")
        step = (span-gap)/n
        for j in range(n):
            lo = start + j*step + (gap if j >= n//2 else 0)
            shape = _shape(side, lo, lo+step, o)
            if not shape or not _claim(shape[0], parts, occupied, z):
                skipped += 1
                continue
            if len(result["parcels"]) >= MAX_PARCELS:
                raise ValueError("本次分地超过 240 宗预算，请减少街坊或增大面宽")
            if not j:
                claimed.add((i, False))
            if j == n-1:
                claimed.add((i, True))
            poly, (body, door, street), path, actual = shape
            suffix = f"{key}-{i}-{j}"
            common = dict(blockId=key, roadId=side.key, zCm=z)
            parcel = dict(**common, id="p-"+suffix, polygonCm=list(map(_xy, poly)), areaM2=round(area(poly)/10000, 4),
                          frontCm=round(step, 5), depthCm=round(actual, 5), frontageCm=[_xy(path[0]), _xy(path[-1])],
                          frontagePathCm=list(map(_xy, path)))
            result["parcels"].append(parcel)
            bid = "b-"+suffix
            if o["mode"] == "parcels" or o["overrides"].get(bid, {}).get("omit"):
                continue
            floors = _height(bid, o)
            result["buildings"].append(dict(**common, id=bid, parcelId=parcel["id"], footprintCm=list(map(_xy, body)),
                                           doorCm=[*_xy(door), z], streetCm=[*_xy(street), z],
                                           heightCm=floors*330, floors=floors))
    def note(code, message):
        result["warnings"].append(dict(code=code, blockId=key, message=message))
    if len(result["parcels"]) == first:
        note("NO_FRONTAGE", "未找到可容纳设定面宽、进深和退距的临街用地。")
    elif not lane:
        note("NO_LANE", "未找到可容纳 4 米通院口的临街位置。")
    else:
        result["lanes"].append(lane)
    if skipped:
        note("FRONTAGE_SKIPPED", f"{skipped} 处因边界、占用或净宽不足保留为空地。")


def _encoded(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True).encode("utf-8")


def _one(block, occupied, config):
    """缓存只用本坊几何、有效规则和附近全部占地。跨街坊的保护范围会使两侧同时失效。"""
    prefix = "b-"+block["id"]+"-"
    local = dict(config, blockIds=[], overrides={k: v for k, v in config["overrides"].items() if k.startswith(prefix)})
    box = bounds(_points(block["polygonCm"], 3))
    nearby = [(poly, z, paved) for _, extent, poly, z, paved in occupied.all if meets(box, extent, 1)]
    key = hashlib.sha256(_encoded((block, local, nearby))).digest()
    with _CACHE_LOCK:
        payload = _CACHE.get(key)
        if payload is not None:
            _CACHE.move_to_end(key)
    if payload is not None:
        # 只保存不可变字节，每次交给调用方的都是新列表。回放原精度的凸片供后续街坊避让。
        measure, rows, masks = json.loads(payload)
        for poly, z in masks:
            occupied.add(poly, z)
        return measure, rows
    ring = _ring(block["polygonCm"])
    measure = area(ring)/10000
    rows = dict(parcels=[], buildings=[], lanes=[], warnings=[])
    before = len(occupied.all)
    _fill(block, ring, occupied, local, rows)
    payload = _encoded((measure, rows, [(row[2], row[3]) for row in occupied.all[before:]]))
    # 单条不超过 128 KiB，总有效载荷最多 8 MiB，线程锁不覆盖几何计算。
    if len(payload) <= 128*1024:
        with _CACHE_LOCK:
            _CACHE[key] = payload
            _CACHE.move_to_end(key)
            while len(_CACHE) > 64:
                _CACHE.popitem(last=False)
    return measure, rows


def generate(geometry, options, obstacles, profiles=None):
    """按已求解的道路边界返回分宗和排楼结果，不更改输入。超出总预算时整批拒绝。"""
    if profiles is None:
        validate(options)
    elif not isinstance(profiles, dict) or len(profiles) > 512:
        raise ValueError("街坊分区规则无效或超过预算")
    else:
        for config in profiles.values():
            if config is not None:
                validate(config)
    blocks = geometry["blocks"]
    if len(blocks) > 512 or len(obstacles) > 1024 or len(geometry.get("components", [])) > 12000:
        raise ValueError("街坊、保护区或路面构件超出计算预算")
    selected = set(options["blockIds"]) if profiles is None else set()
    result = dict(parcels=[], buildings=[], lanes=[], warnings=[], activeBlockIds=[])
    occupied = _Occupied(geometry, obstacles)
    total, count = 0., 0
    for block in sorted(blocks, key=lambda b: b["id"]):
        key = block["id"]
        config = profiles.get(key) if profiles is not None else options
        if config is None or (selected and key not in selected):
            continue
        result["activeBlockIds"].append(key)
        measure, rows = _one(block, occupied, config)
        if len(result["parcels"])+len(rows["parcels"]) > MAX_PARCELS:
            raise ValueError("本次分地超过 240 宗预算，请减少街坊或增大面宽")
        for name, values in rows.items():
            result[name].extend(values)
        total += measure
        count += 1
    parcels, buildings = result["parcels"], result["buildings"]
    used = sum(area(p["polygonCm"])/10000 for p in parcels)
    lanes = sum(area(p["polygonCm"])/10000 for p in result["lanes"])
    footprint = sum(area(b["footprintCm"])/10000 for b in buildings)
    gfa = sum(area(b["footprintCm"])*b["floors"]/10000 for b in buildings)
    result["stats"] = dict(blockCount=count, parcelCount=len(parcels), buildingCount=len(buildings),
                           blockAreaM2=round(total, 2), parcelAreaM2=round(used, 2), laneAreaM2=round(lanes, 2),
                           unassignedM2=round(max(0, total-used-lanes), 2), footprintM2=round(footprint, 2),
                           grossFloorAreaM2=round(gfa, 2), coverage=round(footprint/total, 6) if total else 0,
                           far=round(gfa/total, 6) if total else 0)
    return result
