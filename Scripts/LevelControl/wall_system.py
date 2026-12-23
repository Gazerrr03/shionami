"""沿墙局部 X 从左端量距。父对象始终可编辑，子件以区间起点或洞口命名。"""
import math
import re

WALLS = ("wall", "door_wall", "window_wall")
CORE = "modern-core"
TILE = "/Game/AI_layout/Cathedral/Materials/M_Cathedral_Limestone.M_Cathedral_Limestone"
TRIM = "/Game/AI_layout/Cathedral/Materials/M_Cathedral_Bronze.M_Cathedral_Bronze"


def openings(component, size):
    from live_layout import number
    length, _, height = size
    items = component.get("openings")
    if items is None:
        kind = component.get("kind")
        if kind not in WALLS[1:]:
            return []
        door = kind == "door_wall"
        items = [dict(id="legacy", kind="door" if door else "window", centerCm=length/2,
                      widthCm=component.get("openingWidthCm", 320 if door else 200),
                      heightCm=component.get("openingHeightCm", 300 if door else 180),
                      sillCm=0 if door else component.get("sillHeightCm", 95))]
    if not isinstance(items, list) or len(items) > 64:
        raise ValueError("每面墙最多 64 个洞口")
    seen, result = set(), []
    for item in items:
        key = item["id"]
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", key) or key in seen:
            raise ValueError("洞口 ID 无效或重复")
        seen.add(key)
        if item["kind"] not in ("door", "window") or item.get("anchor", "left") not in ("left", "right"):
            raise ValueError(f"{key} 洞口类型或锚点无效")
        width = number(item["widthCm"], "洞口宽", 1, length-2)
        sill = number(item.get("sillCm", 0), "洞底", 0, height-1)
        top = sill + number(item["heightCm"], "洞口高", 1, height-sill)
        x = number(item["centerCm"], "洞口中心距", 1+width/2, length-1-width/2)
        if item.get("anchor") == "right":
            x = length-x
        result.append(dict(item, start=x-width/2, end=x+width/2, sill=sill, top=top))
    result.sort(key=lambda hole: hole["start"])
    for a, b in zip(result, result[1:]):
        if a["end"] > b["start"]:
            raise ValueError(f'{component["id"]} 洞口 {a["id"]} 与 {b["id"]} 冲突')
    return result


def solve(component, size, detail=True):
    """输出可直接展开的局部矩形、余量和连续 UV 建议值。未匹配区段保留白盒。"""
    length, depth, height = size
    holes = openings(component, size)
    refinement = component.get("refinement")
    if refinement and (refinement.get("package") != CORE or refinement.get("version") != "1.0.0"):
        raise ValueError("缺少匹配的 modern-core 1.0.0 规则，请先退回白盒")
    refined = bool(refinement and detail)
    pieces, gaps = [], []

    def emit(key, x, w, bottom, h, role, y=0, thickness=depth):
        if h <= 0 or w <= 0:
            return
        pieces.append(dict(key=key, role=role, offset=[x+(w-length)/2, y, bottom+h/2],
                           size=[w, thickness, h], uv=[x/400, bottom/400, w/400, h/400]))

    def span(start, end, right=False):
        cursor = start
        widths = []
        if refined:
            for width in (400, 200, 100):
                while end-cursor >= width:
                    widths.append(width)
                    cursor += width
        if end-cursor > 1e-7:
            widths.append(end-cursor)
        cursor = start
        for width in reversed(widths) if right else widths:
            gap = refined and width not in (100, 200, 400)
            if gap:
                gaps.append({"startCm": cursor, "missingCm": width})
            emit("pier/"+str(round(float(cursor), 6)), cursor, width, 0, height, "gap" if gap else "tile")
            cursor += width

    cursor = 0
    for hole in holes:
        a, b = hole["start"], hole["end"]
        span(cursor, a)
        key = "opening/"+hole["id"]
        emit(key+"/sill", a, b-a, 0, hole["sill"], "tile")
        emit(key+"/head", a, b-a, hole["top"], height-hole["top"], "tile")
        if refined:
            # 面层在洞口之外，不侵占净宽，不参与碰撞。
            for side, x in (("left", a-5), ("right", b)):
                if 0 <= x <= length-5:
                    emit(key+"/"+side, x, 5, hole["sill"], hole["heightCm"], "trim", -depth/2-2, 4)
            if hole["top"]+5 <= height:
                emit(key+"/cap", a, b-a, hole["top"], 5, "trim", -depth/2-2, 4)
        cursor = b
    # 居中门仅将一米短件靠洞布置。右端续长两米时保留原四米整件。
    mirror_short = len(holes) == 1 and holes[0]["end"]+holes[0]["start"] == length and (length-cursor)%400 == 100
    span(cursor, length, mirror_short)
    if refined:
        overrides = refinement.get("overrides", {})
        for p in pieces:
            if p["role"] != "gap":
                p["material"] = overrides.get(p["key"], TRIM if p["role"] == "trim" else component.get("materialPath") or TILE)
        orphans = sorted(overrides.keys() - {p["key"] for p in pieces})
    else:
        orphans = []
    return dict(pieces=pieces, gaps=gaps, orphanOverrides=orphans)


def door_points(component, size):
    angle = math.radians(component.get("yawDegrees", 0))
    x, y, z = component.get("positionCm", [0, 0, 0])
    for hole in openings(component, size):
        if hole["kind"] == "door":
            dx = (hole["start"]+hole["end"]-size[0])/2
            yield dict(id=component["id"]+"/"+hole["id"], widthCm=hole["widthCm"],
                       point=[x+dx*math.cos(angle), y+dx*math.sin(angle), component.get("elevationCm", z)+hole["sill"]])
