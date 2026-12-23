"""按街坊核算步行及后勤手推通行。通廊是明确授权的正后门通行线，默认不开放。"""
from collections import defaultdict, deque, OrderedDict
import hashlib
import heapq
import json
import math
import threading

from block_infill import Clearance
import parcel_edit as pe
from site_terrain import world_ring
from street_curve import add, bounds, closest, lerp, meets, normal, normalize
from street_geometry import cross, dot, sub, turn


DEFAULTS = dict(walkLimitM=150, serviceLimitM=120, corridors={})
_CACHE = OrderedDict()
_LOCK = threading.Lock()


def _options(options):
    if options is None:
        return DEFAULTS
    if not isinstance(options, dict) or options.keys()-DEFAULTS.keys():
        raise ValueError("通行设置只接受步行、后勤距离和穿廊权限")
    out = {**DEFAULTS, **options}
    for k in ("walkLimitM", "serviceLimitM"):
        if type(out[k]) not in (float, int) or not 0 <= out[k] <= 100000:
            raise ValueError("通行距离上限需为 0 至 100000 米")
    table = out["corridors"]
    if (not isinstance(table, dict) or len(table) > 240 or
            any(not isinstance(k, str) or not k or len(k) > 160 or v not in ("closed", "walk", "service", "both")
                for k, v in table.items())):
        raise ValueError("请指定每栋楼的穿廊权限，最多 240 栋")
    return out


def _xyz(p, z):
    return [round(p[0], 5), round(p[1], 5), z]


def _middle(path):
    lengths = [math.dist(a, b) for a, b in zip(path, path[1:])]
    remain = sum(lengths)*.5
    for (a, b), length in zip(zip(path, path[1:]), lengths):
        if length and remain <= length:
            return lerp(a, b, remain/length)
        remain -= length
    return path[0]


def _pierces(a, b, poly):
    """线段是否经过凸片内部。共边步道允许沿地界通行，不允许横穿私地。"""
    low, high = 0., 1.
    for p, q in pe.edges(poly):
        margin = .01*math.dist(p, q)
        s, t = turn(p, q, a)-margin, turn(p, q, b)-margin
        if max(s, t) <= 0:
            return False
        if s <= 0:
            low = max(low, s/(s-t))
        elif t <= 0:
            high = min(high, s/(s-t))
        if low >= high:
            return False
    return True


def _free(a, b, fences, owner=None):
    box = bounds((a, b))
    return not any(key != owner and meets(box, extent) and _pierces(a, b, poly)
                   for key, extent, poly in fences)


class _Graph:
    """外街、院内和每个门各有专属节点，坐标重合也不能绕过门禁。"""
    def __init__(self):
        self.points, self.edges = [], []
        self.targets, self.corridors = {}, {}
        self.start = None
        self.lane = None

    def point(self, p):
        self.points.append(tuple(p[:2]))
        self.edges.append([])
        return len(self.points)-1

    def join(self, a, b, key=None):
        d = math.dist(self.points[a], self.points[b])
        self.edges[a].append((b, d, key))
        self.edges[b].append((a, d, key))

    def paths(self, mode, permits):
        """一次最短路覆盖全部目标。切换通廊权限不改变街道和院内几何。"""
        costs = {self.start: 0.}
        back = {}
        heap = [(0., self.start)]
        while heap:
            d, i = heapq.heappop(heap)
            if costs[i] < d:
                continue
            for j, delta, key in self.edges[i]:
                if key is not None and permits.get(key) not in ("both", mode):
                    continue
                value = d+delta
                if value < costs.get(j, math.inf)-1e-7:
                    costs[j] = value
                    back[j] = i, key
                    heapq.heappush(heap, (value, j))
        return costs, back


def _street_node(graph, ring, marks, p):
    """只吸附到本街坊真实步道外缘，不投到平行的邻侧道路。"""
    for i, (a, b) in enumerate(pe.edges(ring)):
        if not meets(bounds((a, b)), (*p, *p), .05):
            continue
        fraction, d = closest(p, a, b)
        if d <= .05:
            node = graph.point(lerp(a, b, fraction))
            marks[i].append((fraction, node))
            return node
    return None


def _visible(field, a, b):
    """巷网扫描格已留出净距，沿主轴每格至少采样一次。"""
    w = field.w
    x, y = a%w, a//w
    dx, dy = b%w-x, b//w-y
    n = max(abs(dx), abs(dy))
    for j in range(1, n):
        if not field.free[(y+round(j*dy/n))*w+x+round(j*dx/n)]:
            return False
    return True


def _connect_court(graph, field, terminals):
    """先连无遮挡直线。凹角、内部道路或保护区遮挡时再在扫描格中搜索绕行。"""
    if len(terminals) < 2:
        return
    cells = list(terminals)
    parent = {k: k for k in cells}
    def root(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k
    for i, a in enumerate(cells):
        others = cells[i+1:]
        if len(cells) > 40 and i > 0:
            others = sorted(others, key=lambda b: math.dist(field.xy(a), field.xy(b)))[:8]
        for b in others:
            if _visible(field, a, b):
                graph.join(terminals[a], terminals[b])
                parent[root(b)] = root(a)
    pending = set(cells)
    while pending:
        start = min(pending)
        targets = {k for k in pending if root(k) != root(start)}
        if not targets:
            break
        q, back = deque([start]), {start: None}
        while q and targets:
            cur = q.popleft()
            for d in field.moves:
                nxt = cur+d
                if not field.free[nxt] or nxt in back:
                    continue
                back[nxt] = cur
                q.append(nxt)
                if nxt not in targets:
                    continue
                path = [nxt]
                while back[path[-1]] is not None:
                    path.append(back[path[-1]])
                # 仅删除有实际视线的中间点，不能把拐弯路径拉直穿过围墙。
                i, node = 0, terminals[nxt]
                while i < len(path)-1:
                    j = i+1
                    while j+1 < len(path) and _visible(field, path[i], path[j+1]):
                        j += 1
                    end = terminals[start] if j == len(path)-1 else graph.point(field.xy(path[j]))
                    graph.join(node, end)
                    i, node = j, end
                parent[root(nxt)] = root(start)
                targets = {k for k in targets if root(k) != root(start)}
        pending = targets


def _landing(p, direction, parcel):
    """后门沿自身法线到本宗后界。遇侧界或反向的后院不借邻宗绕过。"""
    a, b = parcel[-1], parcel[-2]
    edge = sub(b, a)
    den = cross(direction, edge)
    if abs(den) < 1e-7:
        return
    d, t = cross(sub(a, p), edge)/den, cross(sub(a, p), direction)/den
    if d >= -.05 and -.00001 <= t <= 1.00001:
        return add(p, direction, max(0, d))


def _door(raw, a, b, z):
    if (not isinstance(raw, (list, tuple)) or len(raw) != 3 or raw[2] != z or
            any(type(v) not in (float, int) or not -2e6 <= v <= 2e6 for v in raw)):
        return None
    p = tuple(raw[:2])
    return p if pe.on_segment(p, a, b, .05) else None


def _build(ring, z, parcels, buildings, lanes, barriers):
    graph = _Graph()
    fences = []
    for key, raw in parcels.items():
        for part in pe.parts(raw):
            fences.append((key, bounds(part), part))
    for mask in barriers:
        fences.append(("", bounds(mask), mask))
    box = bounds(ring)
    half = max(70, math.ceil(max(box[2]-box[0], box[3]-box[1])/700))
    field = Clearance(ring, [r[2] for r in fences], half)
    terminals = {}
    corners = [graph.point(v) for v in ring]
    marks = [[(0, i), (1, j)] for i, j in pe.edges(corners)]

    def link(node, exit_point, direction, owner=None):
        if exit_point is None or not _free(graph.points[node], exit_point, fences, owner):
            return
        cell = field.near(add(exit_point, direction, half+field.step))
        if cell is None or not _free(exit_point, field.xy(cell), fences):
            return
        point = graph.point(exit_point)
        graph.join(node, point)
        if cell not in terminals:
            terminals[cell] = graph.point(field.xy(cell))
        graph.join(point, terminals[cell])

    for lane in lanes:
        poly = lane["polygonCm"]
        front = _middle(poly[:-2])
        back = lerp(poly[-2], poly[-1], .5)
        origin = _street_node(graph, ring, marks, front)
        if origin is None:
            continue
        if graph.start is None:
            graph.start, graph.lane = origin, lane["id"]
        link(origin, back, normalize(sub(back, front)))
    if graph.start is None:
        graph.start = corners[min(range(len(ring)), key=lambda i: tuple(ring[i]))]

    for building in buildings:
        key, owner = building["id"], building["parcelId"]
        parcel = parcels.get(owner)
        a, b, c, d = building["footprintCm"]
        door = _door(building.get("doorCm"), a, b, z)
        service = _door(building.get("serviceCm", [*lerp(c, d, .5), z]), d, c, z)
        front = graph.point(door) if door is not None else None
        rear = graph.point(service) if service is not None else None
        graph.targets[key] = {"walk": front, "service": rear}
        if not parcel:
            continue
        street = building.get("streetCm")
        if front is not None and street and len(street) == 3 and street[2] == z:
            p = street[:2]
            if (any(pe.on_segment(p, x, y, .05) for x, y in zip(parcel, parcel[1:-2]))
                    and _free(p, door, fences, owner)):
                street_node = _street_node(graph, ring, marks, p)
                if street_node is not None:
                    graph.join(front, street_node)
        if rear is not None:
            axis = normal(normalize(sub(b, a)))
            link(rear, _landing(service, axis, parcel), axis, owner)
        if front is not None and rear is not None and _free(door, service, fences, owner):
            graph.join(front, rear, key)
            graph.corridors[key] = [door, service]
    for row in marks:
        row.sort()
        for (_, a), (_, b) in zip(row, row[1:]):
            if _free(graph.points[a], graph.points[b], fences):
                graph.join(a, b)
    _connect_court(graph, field, terminals)
    return graph


def _graph(block, parcels, buildings, lanes, barriers):
    ring, z = block["polygonCm"], block["zCm"]
    key = hashlib.sha256(json.dumps((ring, z, parcels, buildings, lanes, barriers),
                                    sort_keys=True, allow_nan=False, separators=(",", ":")).encode()).digest()
    with _LOCK:
        if key in _CACHE:
            _CACHE.move_to_end(key)
            return _CACHE[key]
    graph = _build(ring, z, parcels, buildings, lanes, barriers)
    # 缓存不保留扫描栅格、通行权或上次的最短路，权限改变仅需重新选边。
    if len(graph.points) <= 1600:
        with _LOCK:
            _CACHE[key] = graph
            _CACHE.move_to_end(key)
            while len(_CACHE) > 32:
                _CACHE.popitem(last=False)
    return graph


def _barriers(geometry):
    for row in [*geometry.get("accessObstacles", []), *geometry.get("spaces", []),
                *(p for p in geometry.get("lots", []) if p.get("edited"))]:
        poly = row["polygonCm"]
        for mask in pe.parts(poly if pe.signed(poly) > 0 else poly[::-1]):
            yield row.get("zCm", row.get("positionCm", [0, 0, 0])[2]), bounds(mask), mask
    for row in geometry.get("components", []):
        if row.get("role") == "road":
            mask = world_ring(row)
            yield row["positionCm"][2]+25, bounds(mask), mask


def _route(graph, key, mode, result, block, limit):
    z = block["zCm"]
    costs, previous = result
    end = graph.targets[key][mode]
    points, via = [], []
    reason = ""
    if end not in costs:
        if end is None:
            reason = "入口不在本层指定立面"
        elif mode == "service":
            reason = "后门未接通公共院地或通院巷"
        else:
            reason = "主入口未接通本街坊步道"
    else:
        node = end
        while True:
            p = _xyz(graph.points[node], z)
            if not points or p != points[-1]:
                points.append(p)
            if node == graph.start:
                break
            node, corridor = previous[node]
            if corridor:
                via.append(corridor)
        points.reverse()
        via.reverse()
    distance = costs.get(end)
    return dict(blockId=block["id"], buildingId=key, mode=mode, pointsCm=points, via=via,
                reachable=distance is not None, reason=reason,
                lengthCm=round(distance, 4) if distance is not None else None,
                lengthM=round(distance/100, 2) if distance is not None else None,
                overLimit=distance is not None and distance > limit*100+.001)


def solve(geometry, options=None):
    """每坊以通院巷街口为公共起点，无巷可用时取固定街角。返回两种通行方式各自的最短路线。"""
    config = _options(options)
    permits = config["corridors"]
    plan = geometry.get("frontage", {})
    if len(plan.get("buildings", [])) > 240:
        raise ValueError("通行检查最多支持 240 栋建筑")
    grouped, lots, lanes = defaultdict(list), defaultdict(dict), defaultdict(list)
    for p in plan.get("parcels", []):
        lots[p["blockId"]][p["id"]] = p["polygonCm"]
    for lane in plan.get("lanes", []):
        lanes[lane["blockId"]].append(lane)
    for b in plan.get("buildings", []):
        grouped[b["blockId"]].append({k: b[k] for k in ("id", "parcelId", "footprintCm", "doorCm",
                                                       "serviceCm", "streetCm") if k in b})
    barriers = list(_barriers(geometry)) if grouped else []
    blocks, routes, corridors = [], [], []
    for block in sorted(geometry.get("blocks", []), key=lambda b: b["id"]):
        key, z = block["id"], block["zCm"]
        buildings = sorted(grouped[key], key=lambda r: r["id"])
        if not buildings:
            continue
        box = bounds(block["polygonCm"])
        masks = [poly for level, extent, poly in barriers if abs(level-z) < .01 and meets(box, extent)]
        graph = _graph(block, lots[key], buildings, sorted(lanes[key], key=lambda r: r["id"]), masks)
        blocks.append(dict(blockId=key, startCm=_xyz(graph.points[graph.start], z), laneId=graph.lane,
                           buildingCount=len(buildings)))
        for bid, path in graph.corridors.items():
            corridors.append(dict(blockId=key, buildingId=bid, mode=permits.get(bid, "closed"),
                                  pointsCm=[_xyz(p, z) for p in path]))
        for mode in ("walk", "service"):
            paths = graph.paths(mode, permits)
            routes.extend(_route(graph, b["id"], mode, paths, block, config[mode+"LimitM"]) for b in buildings)
    unreachable = [{k: r[k] for k in ("buildingId", "blockId", "mode", "reason")} for r in routes if not r["reachable"]]
    stats = dict(blockCount=len(blocks), buildingCount=len(routes)//2, unreachableCount=len(unreachable),
                 overLimitCount=sum(r["overLimit"] for r in routes))
    for mode in ("walk", "service"):
        valid = [r for r in routes if r["mode"] == mode and r["reachable"]]
        stats[mode+"Reachable"] = len(valid)
        stats[mode+"Unreachable"] = stats["buildingCount"]-len(valid)
        stats[mode+"OverLimit"] = sum(r["overLimit"] for r in valid)
        stats[mode+"MaxM"] = max((r["lengthM"] for r in valid), default=0)
    return dict(blocks=blocks, routes=routes, corridors=corridors, unreachable=unreachable, stats=stats)
