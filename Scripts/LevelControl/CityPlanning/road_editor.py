"""独立城市工程的道路编辑。路面、转弯、设施、地块与街坊仍由原路网模块生成。"""

from copy import deepcopy
from itertools import combinations
import math
import re

import street_curve
import street_network
import street_reflow
from . import district, refinement, kernel, roads, road_blocks, frontage as block_plan
from .project import Rejected, difference, objects, verify_geometry


RULE_FIELDS = {
    "version", "network", "roads", "seed", "radiusCm", "markings", "fixtures", "trafficSide",
    "markingStyle", "planting", "overrides", "exclusions", "parcelEdits", "terraceLevels",
    "blockPlans", "spaces", "terrainSlope", "pcg", "frontage", "districts", "districtOnly", "refine",
}
ROAD_FIELDS = {
    "id", "a", "b", "c1", "c2", "name", "widthCm", "bikeCm", "walkCm", "frontCm", "depthCm",
    "radiusCm", "locked",
}


def current(project):
    # 空 roads 是用户已采纳的清空操作，不得回落到初始的参考边。
    return deepcopy(project["street"]) if "street" in project else roads.initial_rules(project)


def indexed(rules):
    items = {r["id"]: r for r in rules["roads"]}
    items["street/rules"] = {k: v for k, v in rules.items() if k != "roads"}
    return items


def validate(project, rules):
    if (not isinstance(rules, dict) or rules.keys() - RULE_FIELDS or type(rules.get("version")) is not int
            or rules["version"] != 1 or rules.get("network") is not True or not isinstance(rules.get("roads"), list)):
        raise Rejected("INVALID_ROAD", "请输入版本 1 的道路网络规则。")
    if len(rules["roads"]) > 48:
        raise Rejected("BUDGET_EXCEEDED", "当前街坊最多 48 条道路。")
    district.validate(rules)
    if "refine" in rules:
        refinement.validate(rules["refine"])
    if "frontage" in rules:
        block_plan.validate(rules["frontage"])
    if "pcg" in rules:
        pcg = rules["pcg"]
        if (not isinstance(pcg, dict) or set(pcg) != {"enabled", "spacingCm", "seed"}
                or type(pcg["enabled"]) is not bool
                or type(pcg["spacingCm"]) is not int or not 400 <= pcg["spacingCm"] <= 5000
                or type(pcg["seed"]) is not int or not 0 <= pcg["seed"] <= 2147483647):
            raise Rejected("INVALID_PCG", "行道树间距须为 4–50 米，种子须为非负的 32 位有符号整数。")
    if any(type(rules.get(k, True)) is not bool for k in ("markings", "fixtures")):
        raise Rejected("INVALID_ROAD", "标线和设施选项须为布尔值。")
    slope = rules.get("terrainSlope", {})
    if not isinstance(slope, dict) or slope.keys() - {"xPercent", "yPercent"}:
        raise Rejected("INVALID_ROAD", "现况地形只接受 X 和 Y 两个方向的百分比坡度。")
    for value in slope.values():
        street_network.ll.number(value, "地形坡度百分比", -1000, 1000)
    street_network.ll.number(rules.get("radiusCm", 600), "路口转弯半径", 0, 3000)
    reserved = {v["id"] for v in project["areas"] + project["nodes"]}
    for road in rules["roads"]:
        if (not isinstance(road, dict) or road.keys() - ROAD_FIELDS or not {"id", "a", "b"} <= road.keys()
                or not isinstance(road["id"], str) or road["id"] in reserved
                or re.fullmatch(r"(east|west)-[bp]\d+", road["id"])):
            raise Rejected("INVALID_ROAD", "街段的标识或字段无效，请检查与建筑、区域的重名。")
        if (type(road.get("locked", False)) is not bool or not isinstance(road.get("name", ""), str)
                or len(road.get("name", "")) > 120):
            raise Rejected("INVALID_ROAD", "街段名称或锁定状态不正确。")
    street_network.records(rules)
    proposed = indexed(rules)
    for old in current(project)["roads"]:
        if old.get("locked") and proposed.get(old["id"]) not in (old, dict(old, locked=False)):
            raise Rejected("LOCKED", "锁定道路须先单独解锁后再编辑。", [old["id"]])


def mask(key, ring, height):
    """固定河岸地块与楼体均为轴对齐矩形，转换成既有道路避让接口使用的占地。"""
    a, _, c, _ = ring
    return dict(id=key, kind="box", positionCm=[(a[0]+c[0])/2, (a[1]+c[1])/2, 0],
                sizeCm=[c[0]-a[0], c[1]-a[1], min(100000, height)], locked=True)


def obstacles(project, results):
    items = [mask(a["id"], a["polygonCm"], 400) for a in project["areas"]
             if a.get("locked") or a["kind"] in ("publicWay", "protectedSite")]
    for result in results.values():
        for row in result["generated"]:
            if "buildingId" not in row:
                continue
            item = mask(row["buildingId"], row["footprintCm"], result["metrics"]["heightCm"])
            x, y, _ = item["positionCm"]
            # 入口使用原照明模块的局部坐标，防止路灯遮门。保留河岸宗地身份。
            item.update(kind="city_building", cityLotId=row["parcelId"], cityForm={"entryWidthCm": 160},
                        cityEntranceCm=[row["doorCm"][0]-x, row["doorCm"][1]-y, 0])
            items.append(item)
    return items


def problem(code, message, ids, point=None):
    return dict(code=code, message=message, objectIds=ids, locationCm=point,
                remedy="请移动街段或调整断面，避开保护范围及已采纳建筑。")


def analyze(rules, geometry):
    """区分可通行道路组、围合街坊和异高投影交点。平路相对地表的纵坡按实际采样方向计算。"""
    source = {r["id"]: r for r in rules["roads"]}
    links = {key: set() for key in source}
    for junction in geometry["junctions"]:
        keys = set(junction["id"].split("/")) & source.keys()
        for key in keys:
            links[key].update(keys - {key})
    crossings, guides = [], {}
    tol = 2.01 if any("c1" in r for r in source.values()) else .01
    for key, other in combinations(sorted(source), 2):
        a, b = source[key], source[other]
        dz = abs(a["a"][2] - b["a"][2])
        if not dz:
            # 连续切线和共线端点没有交通路口，但同属可通行网络。
            if any(math.dist(a[m], b[n]) <= tol for m in ("a", "b") for n in ("a", "b")):
                links[key].add(other)
                links[other].add(key)
            continue
        for k in (key, other):
            if k not in guides:
                guides[k] = street_curve.Guide(source[k])
        for station, _ in street_curve.intersections(guides[key], guides[other]):
            point, _ = guides[key].frame(station)
            crossings.append(dict(roadIds=[key, other], pointCm=list(point), clearanceCm=dz))
    groups = []
    todo = set(source)
    while todo:
        stack, found = [min(todo)], set()
        while stack:
            k = stack.pop()
            if k in todo:
                todo.remove(k)
                found.add(k)
                stack.extend(links[k] - found)
        groups.append(dict(roadIds=sorted(found)))
    geometry["connections"] = groups
    terrain = rules.get("terrainSlope", {})
    x, y = terrain.get("xPercent", 0), terrain.get("yPercent", 0)
    slopes = []
    for line in geometry["centerlines"]:
        peak = 0
        for p, q in zip(line["pointsCm"], line["pointsCm"][1:]):
            dx, dy = q[0]-p[0], q[1]-p[1]
            if dx or dy:
                peak = max(peak, abs(x*dx+y*dy)/math.hypot(dx, dy))
        slopes.append(dict(id=line["id"], maxPercent=round(peak, 5), roadPercent=0))
    return crossings, slopes


def frontage(rules, area):
    """只跟随完全覆盖本区临街面的平行主路。支路、失去依附的楼和手工保护区保留。"""
    segment = next((r for r in rules["roads"] if r["id"] == area.get("frontEdgeId", "edge-main")), None)
    if not segment or "c1" in segment or "c2" in segment:
        return None
    a, b = segment["a"], segment["b"]
    left, right = sorted([a[0], b[0]])
    if (a[1] != b[1] or a[2] != 0 or left > area["polygonCm"][0][0] or right < area["polygonCm"][1][0]):
        return None
    ref = street_network.records(dict(rules, roads=[segment]))[0]
    return a[1] + ref["edge"]


def linked_buildings(project, saved, proposed):
    updates, issues, warnings = {}, [], []
    for area in project["areas"]:
        key = area["id"]
        old = project["results"].get(key)
        if area.get("locked") or not old or old["through"] != "building":
            continue
        previous, current_front = frontage(saved, area), frontage(proposed, area)
        if previous is None or current_front is None:
            warnings.append(problem("UNLINKED", "临街范围变化，原建筑保持位置。", [key]))
            continue
        offset = current_front - previous
        if abs(offset) < .001:
            continue
        rules = deepcopy(old["rules"])
        rules["streetSetbackCm"] += offset
        try:
            result = kernel.solve(area, rules, old["through"])
            verify_geometry(area, result["generated"], old["through"])
            if result["issues"] or objects(result | {"rules": rules}).keys() != objects(old).keys():
                raise ValueError("联动后楼栋身份或规则发生变化")
        except ValueError:
            issues.append(problem("LINK_OUTSIDE_AREA", "保持退界会使楼体越界，请调整道路或关闭联动。", [key]))
            continue
        updates[key] = {**old, **result, "rules": rules}
    return updates, issues, warnings


def solve(project, rules, results, saved=None):
    items = obstacles(project, results)
    if saved and saved.get("parcelEdits") and rules.get("parcelEdits") == saved["parcelEdits"] and rules != saved:
        rules, report = street_reflow.reflow(saved, rules, items)
    else:
        report = None
    geometry = street_network.solve(rules, items)
    road_blocks.enrich(rules, geometry)
    if "centerlines" not in geometry:
        geometry["centerlines"] = [dict(id=r["id"], pointsCm=[r["a"], r["b"]], lengthCm=math.dist(r["a"], r["b"]))
                                   for r in sorted(rules["roads"], key=lambda row: row["id"])]
    for key in ("blocks", "spaces", "blockLanes"):
        geometry.setdefault(key, [])
    geometry.setdefault("blockNetworks", {})
    # 河岸楼栋绑定的是固定宗地，旧求解器生成的候选地块有另一套 ID。
    owned = {item["id"] for item in items if item.get("cityLotId")}
    geometry["lotWarnings"] = [w for w in geometry["lotWarnings"] if w.get("id") not in owned]
    positions = {item["id"]: item["positionCm"] for item in items}
    issues = [problem("ROAD_COLLISION", f'{item["reason"]} · {item["id"]}',
                      [item["road"], item["id"]], positions.get(item["id"])) for item in geometry["issues"]]
    if report:
        geometry["parcelReflow"] = report
        if report["dropped"]:
            issues.append(problem("PARCEL_CONFLICT", "现有手调地界无法保留，请先核对地块。", report["dropped"]))
    return rules, geometry, issues


def review(project, req=None):
    """预览与重开走相同的完整求解路径。仅采纳规则，派生网格不写入工程历史。"""
    saved = current(project)
    proposed = deepcopy(req.get("rules")) if req is not None else saved
    link = req.get("linkBuildings", False) if req else False
    if type(link) is not bool:
        raise Rejected("INVALID_ROAD", "联动选项须为布尔值。")
    include_routes = req.get("includeRoutes", False) if req else False
    if type(include_routes) is not bool:
        raise Rejected("INVALID_INPUT", "通行路线开关须为布尔值。")
    try:
        validate(project, proposed)
        linked, problems, warnings = linked_buildings(project, saved, proposed) if link else ({}, [], [])
        proposed, geometry, issues = solve(project, proposed, {**project["results"], **linked}, saved)
        crossings, slopes = analyze(proposed, geometry)
        profiles = district.profiles(proposed, geometry)
        if "frontage" in proposed:
            options = proposed["frontage"]
            plan = block_plan.generate(project, geometry, options, profiles)
            geometry["frontage"] = plan
            district.summarize(geometry)
            warnings.extend(plan.get("warnings", []))
            if not geometry["blocks"]:
                warnings.append(dict(code="OPEN_BLOCK", message="尚未围合街坊。把同高道路首尾接通后将自动分地。"))
            elif options["blockIds"] and not set(options["blockIds"]) <= {b["id"] for b in geometry["blocks"]}:
                warnings.append(dict(code="BLOCK_CHANGED", message="路网改变了原选区，请重新选街坊或切换至全部。"))
            edits = set(options["overrides"]) - {"b-" + row["id"][2:] for row in plan["parcels"]}
            if edits:
                warnings.append(dict(code="DORMANT_EDITS", message=f"{len(edits)} 项单栋手改在当前范围没有对应地块，已保留设置。"))
        if "refine" in proposed or "refine" in saved or include_routes or (req and req.get("inspect")):
            issues.extend(refinement.check(project, saved, proposed, geometry, req or {}))
    except Rejected:
        raise
    except (KeyError, TypeError, IndexError, ArithmeticError) as exc:
        raise Rejected("INVALID_ROAD", "请检查道路端点、断面、曲线控制点和地块规则。") from exc
    except ValueError as exc:
        code = "BUDGET_EXCEEDED" if "预算" in str(exc) else "INVALID_ROAD"
        raise Rejected(code, str(exc)) from exc
    before, after = indexed(saved), indexed(proposed)
    before.update(project.get("frontageIndex", {}))
    after.update(block_plan.inventory(geometry.get("frontage", {})))
    for key, item in linked.items():
        before.update(objects(project["results"][key]))
        after.update(objects(item))
    return dict(areaId="street", revision=project["revision"], baseRevision=project["revision"],
                rules=proposed, geometry=geometry, issues=issues + problems, warnings=warnings,
                linkedResults=linked, crossings=crossings, slopes=slopes, **difference(before, after))


def building_issues(project, key, candidate):
    """反向核验，避免先铺路再建楼绕开碰撞检查。"""
    if "street" not in project or candidate["through"] != "building":
        return []
    try:
        return solve(project, current(project), {**project["results"], key: candidate})[2]
    except ValueError as exc:
        return [problem("ROAD_COLLISION", str(exc), [key])]
