"""直街白盒求解。固定里程和唯一生成方，所有点位均可回放或导给 PCG。"""
import hashlib
import math
import re

import live_layout as ll
from wall_system import WALLS, door_points


def affects_street(c):
    return (c.get("kind") in WALLS or c.get("kind") in ll.city_building.KINDS or c.get("locked")
            or c.get("id", "").startswith(("rain/architecture/", "rain/street/road/", "rain/street/walk/")))


def cross(a, b):
    return a[0]*b[1]-a[1]*b[0]


def local(road, xy):
    delta = [xy[i]-road["a"][i] for i in range(2)]
    return sum(x*y for x, y in zip(delta, road["unit"])), cross(road["unit"], delta)


def location(road, s, side, z=0):
    a, (x, y) = road["a"], road["unit"]
    return [round(a[0]+s*x-side*y, 5), round(a[1]+s*y+side*x, 5), a[2]+z]


def remaining(length, exclusions):
    start = 0
    for low, high in sorted(exclusions):
        if low-start >= 1:
            yield start, low
        start = max(high, start)
    if length-start >= 1:
        yield start, length


def generate(rules, components, preview_curve=False):
    if isinstance(rules,dict) and rules.get("district"):
        if not ll.DISTRICT:
            raise ValueError("请用独立的武昌工作台打开城市关卡")
    # 旧街段按原逻辑回放，避免编辑无关墙体时改动已保存的派生构件和树位。
    if (not isinstance(rules, dict) or not isinstance(rules.get("roads"), list)
            or any(not isinstance(row, dict) for row in rules["roads"])):
        raise ValueError("道路规则须包含 roads 数组")
    if any(k in rules and type(rules[k]) is not bool for k in ("network", "markings", "fixtures")):
        raise ValueError("街网、标线、设施选项须为布尔值")
    if rules.get("network") or "parcelEdits" in rules or "spaces" in rules or any("bikeCm" in row or "c1" in row or "c2" in row for row in rules["roads"]):
        from street_network import solve
        return solve(rules, components, preview_curve)
    if rules.get("version") != 1 or not 1 <= len(rules["roads"]) <= 16:
        raise ValueError("街段规则需 version 1 和 1–16 条道路")
    roads, output, trees, issues, nodes, rejected = {}, [], [], [], [], []
    doors = [d for c in components if c.get("kind") in WALLS for d in door_points(c, ll.component_size(c))]
    for record in rules["roads"]:
        key = record["id"]
        if not re.fullmatch(r"[a-z0-9_-]{1,24}", key) or key in roads:
            raise ValueError("道路 ID 无效或重复")
        a, b = [ll.vector(record[p], p) for p in ("a", "b")]
        length = ll.number(math.dist(a, b), "直路长度", 400, 100000)
        if a[2] != b[2]:
            raise ValueError("当前直段只支持同高端点")
        width = ll.number(record.get("widthCm", 800), "车行道宽", 300, 6000)
        walk = ll.number(record.get("walkCm", 350), "人行道宽", 200, 2000)
        unit = [(b[i]-a[i])/length for i in range(2)]
        roads[key] = dict(record, length=length, unit=unit, half=width/2, walk=walk,
                          yaw=math.degrees(math.atan2(unit[1], unit[0])), cuts=[], junctions={1: [], -1: []})
    for key, r in sorted(roads.items()):
        for other, q in sorted(roads.items()):
            if key >= other or r["a"][2] != q["a"][2]:
                continue
            det = cross(r["unit"], q["unit"])
            if abs(det) < 1e-6:
                continue
            delta = [q["a"][i]-r["a"][i] for i in range(2)]
            u, v = cross(delta, q["unit"])/det, cross(delta, r["unit"])/det
            if 0 <= u <= r["length"] and 0 <= v <= q["length"]:
                nodes.append(dict(id=key+"/"+other, point=location(r, u, 0)))
                # 丁字口保留贯通道路，十字口按稳定键决定交叉区域归属。
                through, branch, at = (q, r, u) if u in (0, r["length"]) else (r, q, v)
                cut = through["half"]/abs(det)
                branch["cuts"].append((max(0, at-cut), min(branch["length"], at+cut)))
                for route, s, adjacent in ((r, u, q), (q, v, r)):
                    reach = (adjacent["half"]+(adjacent["walk"] if route is through else 0))/abs(det)
                    for direction in (1, -1):
                        if any(local(route, adjacent[end])[1]*direction > .01 for end in ("a", "b")):
                            route["junctions"][direction].append((max(0, s-reach), min(route["length"], s+reach)))

    def proxy(key, role, pos, size, yaw=0, collision=True):
        output.append(dict(id="street/"+key, kind="box", generatedBy="street", role=role,
                           positionCm=pos, sizeCm=size, yawDegrees=yaw, collision=collision))
        if len(output) > ll.COMPONENT_LIMIT:
            raise ValueError("街段代理超出预算，请缩小范围")

    for key, r in sorted(roads.items()):
        length, half, walk = r["length"], r["half"], r["walk"]
        for i, (lo, hi) in enumerate(remaining(length, r["cuts"])):
            proxy(key+"/road/"+str(i), "road", location(r, (lo+hi)/2, 0, -25),
                  [hi-lo, half*2, 20], r["yaw"])
        for c in components:
            if c.get("locked") and not c.get("generatedBy"):
                x, y = local(r, c["positionCm"])
                a, b, _ = ll.component_size(c)
                angle = math.radians(c.get("yawDegrees", 0)-r["yaw"])
                dx = (a*abs(math.cos(angle))+b*abs(math.sin(angle)))/2
                dy = (a*abs(math.sin(angle))+b*abs(math.cos(angle)))/2
                if -dx < x < length+dx and abs(y) < half+walk+dy:
                    issues.append(dict(id=c["id"], road=key, reason="道路占用锁定建筑"))
        for side, direction in (("left", 1), ("right", -1)):
            prefix = key+"/"+side+"/"
            for i, (lo, hi) in enumerate(remaining(length, r["junctions"][direction])):
                proxy(prefix+"walk/"+str(i), "walk", location(r, (lo+hi)/2, direction*(half+walk/2), -20),
                      [hi-lo, walk, 20], r["yaw"])
            settings = {**rules.get("planting", {}), **r.get(side, {})}
            if settings.get("enabled") is False:
                continue
            spacing = ll.number(settings.get("spacingCm", 800), "株距", 250, 10000)
            offset = ll.number(settings.get("offsetCm", 600), "起始退让", 0, 100000)
            species = settings.get("species", ["梧桐", "榉树"])
            if not isinstance(species, list) or not species or any(not isinstance(s, str) for s in species):
                raise ValueError("树种不能为空")
            distance = offset
            while distance <= length-600:
                tree_id = prefix+f"tree/{distance:g}"
                point = location(r, distance, direction*(half+100))
                override = rules.get("overrides", {}).get(tree_id, {})
                point = ll.vector(override.get("point", point), "手工树位")
                s, y = local(r, point)
                reasons = []
                if any(a-300 <= s <= b+300 for a, b in r["junctions"][direction]):
                    reasons.append("路口")
                for d in doors:
                    x, lateral = local(r, d["point"])
                    if (abs(d["point"][2]-point[2]) < 100 and abs(lateral-y) <= walk+200
                            and abs(x-s) < d["widthCm"]/2+100):
                        reasons.append(d["id"])
                for zone in rules.get("exclusions", []):
                    if math.dist(point[:2], zone["centerCm"][:2]) < zone["radiusCm"]+100:
                        reasons.append("禁植区")
                if any(math.dist(t["point"], point) < 220 for t in trees):
                    reasons.append("相邻树冠")
                if override.get("deleted"):
                    reasons.append("手工删除")
                if reasons and not override.get("keep"):
                    rejected.append(dict(id=tree_id, reasons=reasons))
                else:
                    if reasons:
                        issues.append(dict(id=tree_id, reason="保留树冲突", related=reasons))
                    seed = hashlib.sha256(f'{rules.get("seed", 1)}:{tree_id}'.encode()).digest()
                    trees.append(dict(id=tree_id, point=point, species=override.get("species", species[seed[0]%len(species)])))
                    proxy(tree_id+"/pit", "pit", point, [120, 120, 2], r["yaw"], False)
                    proxy(tree_id+"/trunk", "trunk", point, [25, 25, 245], r["yaw"])
                    proxy(tree_id+"/crown", "crown", [*point[:2], point[2]+245], [210, 210, 200], r["yaw"], False)
                distance += spacing
    # 旧路的 UE 代理仍按保存规则输出；地块仅用于编辑，复用相同的转角避让算法。
    from street_network import junctions, lot_candidates, occupied_masks, records, lot_status
    street = records(rules)
    occupied = list(occupied_masks(components))
    lots = lot_candidates(street, junctions(street), occupied)
    return dict(components=output, lots=lots, trees=trees, junctions=nodes, rejected=rejected, issues=issues,
                lotWarnings=lot_status(lots, occupied))
