"""矩形片区的等距中心线、街道形态和显式出口。复用普通路网的断面与求交。"""
import hashlib
import math
import re

import parcel_edit
from street_curve import Guide, bounds, intersections, meets
from street_geometry import rect, sub
import street_network


INSET = 600  # 边路半幅 3 米车行道 + 3 米步道
LIMIT = 1_000_000
FIELDS = {"id", "boundsCm", "blockWidthCm", "blockDepthCm", "pattern", "branches", "exit", "seed"}


def _integer(value, low, high, label):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"{label}需为 {low} 至 {high} 范围的整数")
    return value


def _bounds(raw, inset):
    if not isinstance(raw, list) or len(raw) != 4:
        raise ValueError("片区范围应为左下和右上角的四个整数厘米坐标")
    x, y, r, t = [_integer(v, -LIMIT, LIMIT, "片区坐标") for v in raw]
    if any(not 6000 <= span+2*inset <= 100000 for span in (r-x, t-y)):
        raise ValueError("片区宽度和高度均须为 60 至 1000 米，请按左下、右上顺序输入")
    return x, y, r, t


def prepare(options):
    """外框留足步道，再对两轴按目标尺寸取最近的街坊数。"""
    if (not isinstance(options, dict) or set(options) != FIELDS or not isinstance(options["id"], str)
            or not re.fullmatch(r"d_[a-z0-9]{8}", options["id"])):
        raise ValueError("片区字段或片区标识无效")
    if (options["pattern"] not in ("grid", "skew", "curve") or type(options["branches"]) is not bool
            or options["exit"] not in ("none", "north", "south", "east", "west")):
        raise ValueError("请检查片区路型、支路和出口方向")
    _integer(options["seed"], 0, 2147483647, "片区种子")
    x, y, r, t = _bounds(options["boundsCm"], 0)
    def count(length, goal):
        _integer(goal, 5000, 30000, "目标街坊尺寸")
        n = max(1, (2*(length-2*INSET)+goal)//(2*goal))
        if n > 10:
            raise ValueError("片区每轴最多 10 个街坊，请增大目标尺寸或缩小范围")
        return n
    return dict(boundsCm=[x+INSET, y+INSET, r-INSET, t-INSET],
                cols=count(r-x, options["blockWidthCm"]), rows=count(t-y, options["blockDepthCm"]))


def lines(grid):
    """与 UE 节点相同的厘米均分。先水平从南往北，再垂直从西往东，正方向出线。"""
    if not isinstance(grid, dict) or set(grid) != {"boundsCm", "cols", "rows"}:
        raise ValueError("中心线网格字段不完整")
    x, y, r, t = _bounds(grid["boundsCm"], INSET)
    def positions(a, b, n):
        _integer(n, 1, 10, "街坊行列数")
        return [a+(2*(b-a)*i+n)//(2*n) for i in range(n+1)]
    return ([[[x, v, 0], [r, v, 0]] for v in positions(y, t, grid["rows"])]
            + [[[u, y, 0], [u, t, 0]] for u in positions(x, r, grid["cols"])])


def _centers(options, grid, centers):
    if grid != prepare(options):
        raise ValueError("片区范围或目标尺寸变化，请重新生成中心线")
    expected = lines(grid)
    if not isinstance(centers, list) or len(centers) != len(expected):
        raise ValueError("片区中心线数量不符")
    for pair, want in zip(centers, expected):
        if (not isinstance(pair, list) or len(pair) != 2
                or any(not isinstance(p, list) or len(p) != 3 or
                       any(type(v) not in (float, int) for v in p) for p in pair) or pair != want):
            raise ValueError("片区中心线坐标或顺序不符，请重新计算")
    return [[[int(v) for v in p] for p in pair] for pair in centers]


def _seed(options, name):
    return int.from_bytes(hashlib.sha256(f"{options['seed']}/{name}".encode()).digest()[:4], "big")


def _road(options, suffix, a, b, name, main=False):
    return dict(id=options["id"]+"_"+suffix, a=a, b=b, name=name, widthCm=1000 if main else 600,
                bikeCm=100 if main else 0, walkCm=300, radiusCm=450, frontCm=1200, depthCm=1200)


def _base(options, grid, centers):
    rows, cols = grid["rows"], grid["cols"]
    x, y, r, t = grid["boundsCm"]
    result = []
    for k, (a, b) in enumerate(centers):
        horizontal = k <= rows
        i, count = (k, rows) if horizontal else (k-rows-1, cols)
        along = 0 if horizontal else 1
        across = 1-along
        interior = 0 < i < count
        key = ("h" if horizontal else "v")+str(i)
        road = _road(options, key, a, b, ("横街 " if horizontal else "纵街 ")+str(i+1),
                     interior and i == (count+1)//2)
        result.append(road)
        if not interior:
            continue
        # 偏移同时受街坊间距及街长约束，端部角度不致令断面越出选框。
        spacing = ((t-y) if horizontal else (r-x))//count
        length = b[along]-a[along]
        sample = _seed(options, key)
        magnitude = min(1200, length//12, spacing*(8+sample%7)//100)
        shift = magnitude if sample & 1 else -magnitude
        if options["pattern"] == "skew":
            a[across] -= shift
            b[across] += shift
        elif options["pattern"] == "curve" and (not horizontal or cols == 1):
            # 一族弧街交一族直街，避免两个方向同时曲折时的额外切片和狭窄夹角。
            for j in (1, 2):
                p = a[:]
                p[along] += (length*j+1)//3
                p[across] += shift
                road[f"c{j}"] = p
    return result


def _branches(options, grid, roads):
    """在一至两个边缘街坊内补短支路，保留端头，不切穿对街。"""
    rows, cols = grid["rows"], grid["cols"]
    x, y, r, t = grid["boundsCm"]
    vertical = roads[rows+1:]
    depth = min(3200, (t-y)*2//(5*rows))
    for i in range(min(2, rows)):
        j = _seed(options, f"s{i}") % cols
        end = "a" if i == 0 else "b"
        mid = (vertical[j][end][0]+vertical[j+1][end][0]+1)//2
        a = [mid, y if i == 0 else t, 0]
        b = [mid, a[1]+(depth if i == 0 else -depth), 0]
        yield _road(options, f"s{i}", a, b, "街坊支路 "+str(i+1))


def _existing(existing, box):
    """保留旧道路及其锁定状态。既有同层铺装进入选区时拒绝整批覆盖。"""
    x, y, r, t = box
    region = [(x, y), (r, y), (r, t), (x, t)]
    if any(not isinstance(row, dict) or not {"id", "a", "b"} <= row.keys() for row in existing):
        raise ValueError("原街段缺少标识或端点")
    records = street_network.records(dict(version=1, network=True, roads=existing))
    sources = {row["id"]: row for row in existing}
    for road in records:
        if road["z"] != 0:
            continue
        guide = Guide(sources[road["id"]])
        half = road["edge"]
        if meets(box, guide.extent, half) and _brushes(guide, half, region):
            raise ValueError(f'片区与原有道路 {road["id"]} 重叠，请移动范围后重试')
        yield guide, half


def _outlet(options, grid, roads, existing):
    side = options["exit"]
    # 北为正 Y，东为正 X。沿出口方向优先续接中间街段，其次选周边街的中点。
    axis = 1 if side in ("north", "south") else 0
    sign = 1 if side in ("east", "north") else -1
    end = "b" if sign > 0 else "a"
    rows, cols = grid["rows"], grid["cols"]
    stems = roads[rows+1:rows+cols+2] if axis else roads[:rows+1]
    center = (stems[0][end][1-axis]+stems[-1][end][1-axis])/2
    starts = sorted((road[end][:] for road in stems[1:-1]), key=lambda a: abs(a[1-axis]-center))
    # 斜街可能恰好错开短的既有道路，此时再试街坊边中点，不强行截断原路。
    gaps = []
    for first, last in zip(stems, stems[1:]):
        middle = first[end][:]
        middle[1-axis] = (first[end][1-axis]+last[end][1-axis]+1)//2
        gaps.append(middle)
    starts.extend(sorted(gaps, key=lambda a: abs(a[1-axis]-center)))
    choices = []
    for order, a in enumerate(starts):
        reach = min(10000+INSET, LIMIT-sign*a[axis])
        if reach < INSET+400:
            continue
        b = a[:]
        b[axis] += sign*reach
        ray = Guide(dict(a=a, b=b, id="outlet"))
        matches = [(s, g.road_id) for g, _ in existing for s, _ in intersections(ray, g)]
        distance, owner = min(matches) if matches else (2000+INSET, None)
        if distance > reach or distance < INSET:
            continue
        value = a[axis]+sign*round(distance, 5)
        # 浏览器 JSON 会省略整数的小数点，整数坐标直接按相同类型交付。
        b[axis] = int(value) if value == int(value) else value
        # 仅允许末端的明确连接，不能从侧面擦入另一条道路。
        unit = (0, sign) if axis else (sign, 0)
        mask = rect(a, unit, 0, distance, -INSET, INSET)
        if any(g.road_id != owner and meets(bounds(mask), g.extent, half)
               and _brushes(g, half, mask) for g, half in existing):
            continue
        choices.append((owner is None, distance, order, a, b))
    if not choices:
        raise ValueError("出口超出工程边界或与原有道路重叠，请换一个方向")
    _, _, _, a, b = min(choices)
    return _road(options, "out", a, b, "片区出口")


def _brushes(guide, half, mask):
    box = bounds(mask)
    for a, b in zip(guide.xy, guide.xy[1:]):
        if not meets(box, bounds([a, b]), half):
            continue
        length = math.dist(a, b)
        u = tuple(v/length for v in sub(b, a))
        if parcel_edit.overlap(rect(a, u, 0, length, -half, half), mask):
            return True
    return False


def validate_outlet(roads, protected):
    """选框之外只允许明确的出口。按完整断面核对河面、步道与保留地，允许仅共边。"""
    outlets = [r for r in roads if r["id"].endswith("_out")]
    if not outlets:
        return
    if len(outlets) != 1 or "c1" in outlets[0] or "c2" in outlets[0]:
        raise ValueError("片区只支持一条直线出口")
    segment, = street_network.records(dict(version=1, network=True, roads=outlets))
    envelope = segment["outer"]
    for x, y, r, t in protected:
        if (any(type(v) not in (float, int) or not math.isfinite(v) for v in (x, y, r, t))
                or x >= r or y >= t):
            raise ValueError("片区保留范围无效")
        if parcel_edit.overlap(envelope, [(x, y), (r, y), (r, t), (x, t)]):
            raise ValueError("片区出口占用河面、滨水步道或保留地，请更换出口方向或关闭出口")


def generate(options, grid, centers, existing):
    """校验 PCG 或离线等价线组，仅返回片区新增路段。旧道路不拆分、不改写。"""
    centerlines = _centers(options, grid, centers)
    if not isinstance(existing, list) or len(existing) > 48:
        raise ValueError("原街段数量超过路网预算")
    roads = _base(options, grid, centerlines)
    if options["branches"]:
        roads.extend(_branches(options, grid, roads))
    if len(existing)+len(roads)+int(options["exit"] != "none") > 48:
        raise ValueError("片区与原街段合计超过 48 条道路预算")
    guides = list(_existing(existing, tuple(options["boundsCm"])))
    if options["exit"] != "none":
        roads.append(_outlet(options, grid, roads, guides))
    if {r["id"] for r in roads}.intersection(r["id"] for r in existing):
        raise ValueError("片区编号与原有道路重复，请重新建立片区")
    return roads
