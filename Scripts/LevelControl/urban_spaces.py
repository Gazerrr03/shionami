"""聚落中的广场、庭院和步行巷。规则保存设计线，预览与正式铺装共用一次平面求解。"""
import math
import re

import live_layout as ll
import parcel_edit as pe
from street_curve import bounds, meets
from street_geometry import difference, dot, pieces, sub, turn
from street_lots import area


TITLES = {"square": "广场", "yard": "庭院", "lane": "小巷"}
EXTRA_SOLIDS = {"wall", "door_wall", "window_wall", "low_wall", "pillar", "round_pillar", "castle_wall"}


def direction(a, b):
    length = math.dist(a, b)
    if length < .01:
        raise ValueError("相邻顶点过近")
    return ((b[0]-a[0])/length, (b[1]-a[1])/length)


def lane(record):
    """两侧平行偏移，折点用角平分线相交。拒绝内侧翻转和尖刺。"""
    width = ll.number(record.get("widthCm"), "小巷净宽", 80, 3000)
    raw = record.get("pointsCm")
    if not isinstance(raw, list) or not 2 <= len(raw) <= 48:
        raise ValueError("巷线需要 2 至 48 个点")
    path = []
    for p in raw:
        if not isinstance(p, list) or len(p) != 2:
            raise ValueError("巷线点须为 [x,y] 厘米坐标")
        path.append([ll.number(v, "巷线坐标", -1e6, 1e6) for v in p])
    sides, length = [], sum(math.dist(a, b) for a, b in zip(path, path[1:]))
    axes = [direction(a, b) for a, b in zip(path, path[1:])]
    for sign in (1, -1):
        side = []
        for i, p in enumerate(path):
            u, v = axes[max(i-1, 0)], axes[min(i, len(axes)-1)]
            factor = 1+dot(u, v)
            if factor < .125:
                raise ValueError("巷线折返过急，请拉开转角")
            scale = sign*width*.5/factor
            q = [p[0]-(u[1]+v[1])*scale, p[1]+(u[0]+v[0])*scale]
            if side and dot(sub(q, side[-1]), u) < 1:
                raise ValueError("小巷内侧折叠，请减小净宽或拉长街段")
            side.append(q)
        sides.append(side)
    return sides[0]+sides[1][::-1], round(length, 5)


def describe(record):
    if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not re.fullmatch(
            r"space_[a-zA-Z0-9_-]{1,48}", record["id"]):
        raise ValueError("空间须使用稳定的 space_ 编号")
    kind = record.get("kind")
    if kind not in ("square", "yard", "lane"):
        raise ValueError("空间类型须为广场、庭院或小巷")
    name = record.get("name", TITLES[kind])
    if not isinstance(name, str) or not name.strip() or len(name) > 36 or any(ord(x) < 32 for x in name):
        raise ValueError("空间名称须为 1 至 36 个可见字符")
    access = record.get("access", "private" if kind == "yard" else "public")
    hours = record.get("hours", "all")
    if access not in ("public", "private", "service") or hours not in ("all", "day", "night"):
        raise ValueError("通行范围或开放时段无效")
    z = ll.number(record.get("zCm", 0), "空间标高", -900000, 900000)
    row = dict(id=record["id"], kind=kind, name=name.strip(), access=access, hours=hours, zCm=z,
               neighbors=[], reservedLotIds=[])
    if "highRoute" in record:
        link = record["highRoute"]
        if not isinstance(link, dict) or not isinstance(link.get("to"), str):
            raise ValueError("高处路线需要目标空间编号")
        row["highRoute"] = dict(to=link["to"], riseCm=ll.number(link.get("riseCm"), "高处路线相对高度", 100, 20000))
    raw = record.get("polygonCm")
    if kind == "lane":
        raw, length = lane(record)
        row.update(lengthCm=length, pointsCm=record["pointsCm"], widthCm=record["widthCm"])
    if "infrastructure" in record:
        if (record["infrastructure"]!="rail" or kind!="lane" or len(record["pointsCm"])!=2
                or record["widthCm"]<700):
            raise ValueError("铁路示意须为宽度至少 7 米的直廊")
        row["infrastructure"]="rail"
    ring = pe.read_polygon(raw)
    if any(math.dist(a, b) < 1 for a, b in pe.edges(ring)):
        raise ValueError("边长不足 1 厘米，请合并过近顶点")
    x0, y0, x1, y1 = bounds(ring)
    if math.hypot(x1-x0, y1-y0) > 100000:
        raise ValueError("单个空间对角线超过 1000 米，请分段绘制")
    row.update(polygonCm=[list(p) for p in ring], areaM2=round(area(ring)/10000, 3))
    return row


def shared_edge(a, b):
    """边界接触至少 80 cm 才计作相邻，排除仅在角点相触的情形。"""
    for p, q in pe.edges(a):
        length = math.dist(p, q)
        if length < 80-pe.SNAP:
            continue
        axis = direction(p, q)
        for r, s in pe.edges(b):
            if max(abs(turn(p, q, t)) for t in (r, s)) > pe.SNAP*length:
                continue
            lo, hi = sorted(dot(sub(t, p), axis) for t in (r, s))
            if min(length, hi)-max(0, lo) >= 80-pe.SNAP:
                return True
    return False


def solve(rules, lots, roads, nodes, occupied, emit):
    """保留手工边界与已建用地。空的自动地块只在本次解中让出，不删除来源。"""
    raw = rules.get("spaces", [])
    if not isinstance(raw, list) or len(raw) > 128:
        raise ValueError("spaces 须为至多 128 项的空间数组")
    rows, ids = [], set()
    for i, spec in enumerate(raw, 1):
        try:
            row = describe(spec)
            if row["id"] in ids:
                raise ValueError("空间编号重复")
            ids.add(row["id"])
            rows.append(row)
        except ValueError as error:
            raise ValueError(f"第 {i} 处空间 · {error}") from error
    if not rows:
        return lots, []
    # 只记录探索意图，不改变地面连通性，也不生成没有支撑的高空碰撞体。
    index = {v["id"]: v for v in rows}
    for row in rows:
        if "highRoute" in row:
            target = index.get(row["highRoute"]["to"])
            if not target or target is row or target["zCm"] != row["zCm"]:
                raise ValueError(f"{row['name']} 的高处路线须连接同标高的另一处空间")
            if target.get("highRoute", {}).get("to") == row["id"]:
                raise ValueError("高处路线为双向，请只在一端设置")
    obstacles = [(z, bounds(p), p, key) for z, p, key in pe.barriers(roads, nodes)]
    solids = [(z, top, bounds(p), p, key) for z, top, p, key, _ in occupied]
    bindings = {lot for *_, lot in occupied if lot}
    parcels = [(lot, bounds(lot["polygonCm"])) for lot in lots]
    reserved, done = set(), []
    # 交叉小巷和进入广场的巷线只铺一次。排序保证交换输入顺序也不改变铺装归属。
    for row in sorted(rows, key=lambda v: (v["kind"] == "lane", v["id"])):
        name, z, ring = row["name"], row["zCm"], row["polygonCm"]
        ext, parts = bounds(ring), pe.parts(ring)

        def hits(p):
            return any(pe.overlap(part, p) for part in parts)

        for level, box, p, key in obstacles:
            if z == level and meets(ext, box) and hits(p):
                raise ValueError(f"{name} 侵入道路或人行道 {key}，请将边界接到路侧")
        for base, top, box, p, key in solids:
            if base < z+300 and top > z-1 and meets(ext, box) and hits(p):
                raise ValueError(f"{name} 压占已有建筑或锁定构件 {key}")
        for lot, box in parcels:
            if lot["positionCm"][2] != z or not meets(ext, box):
                continue
            polys = pe.parts(lot["polygonCm"]) if lot.get("concave") else [lot["polygonCm"]]
            if not any(hits(p) for p in polys):
                continue
            key = lot["id"]
            if (lot.get("edited") or lot.get("occupiedBy") or key in bindings
                    or key in (rules.get("terraceLevels") or {})):
                raise ValueError(f"{name} 与手改、已建或指定标高的地块 {key} 重叠，请先调整边界")
            row["reservedLotIds"].append(key)
            reserved.add(key)
        masks = []
        for other, box, polys in done:
            if other["zCm"] != z or not meets(ext, box, pe.SNAP):
                continue
            overlap = any(hits(p) for p in polys)
            if overlap:
                if row["kind"] != "lane" or other["kind"] == "yard":
                    raise ValueError(f"{name} 与{other['name']}重叠，庭院或广场之间只能共边")
                masks.extend(polys)
            if overlap or shared_edge(ring, other["polygonCm"]):
                row["neighbors"].append(other["id"])
                other["neighbors"].append(row["id"])
        # 取最长边作为局部 X 轴，斜向矩形仍生成一个方块，凹形与折巷拆为凸片。
        a, b = max(pe.edges(ring), key=lambda pair: math.dist(*pair))
        axis = direction(a, b)
        count = 0
        for part in parts:
            for piece in difference(part, masks):
                for center, w, d, yaw, wedge, narrow in pieces(piece, a, axis):
                    emit(f"space/{row['id']}/{count}", "walk", [*center, z-20],
                         [w, d, 19.4 if narrow else 20], yaw, wedge=wedge, subrole=row["kind"])
                    count += 1
        if not count:
            raise ValueError(f"{name} 已完全落在其他铺装内，请调整范围")
        if row.get("infrastructure")=="rail":
            p,q=row["pointsCm"]
            ux,uy=direction(p,q)
            for i, offset in enumerate((-275,-125,125,275)):
                center=[(p[0]+q[0])*.5-uy*offset,(p[1]+q[1])*.5+ux*offset,z+.25]
                emit(f"space/{row['id']}/rail{i}","marking",center,[row["lengthCm"],12,2],
                     math.degrees(math.atan2(uy,ux)),finish="Tile_ar_carbon",subrole="rail")
        done.append((row, ext, parts))
    active = [lot for lot in lots if lot["id"] not in reserved]
    for row, box, _ in done:
        row["frontLotIds"] = [lot["id"] for lot in active if lot["positionCm"][2] == row["zCm"]
                              and meets(box, bounds(lot["polygonCm"]), pe.SNAP)
                              and shared_edge(row["polygonCm"], lot["polygonCm"])]
    return active, rows
