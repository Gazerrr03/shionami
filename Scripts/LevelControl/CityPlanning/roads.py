"""将 city/1 的初始边送入原有路网求解器。只返回几何描述，不读取工作台场景。"""

from collections import defaultdict

import street_network
from live_layout import vector


def initial_rules(project):
    """首轮进入道路编辑时，从固定参考边还原原工作台的网络规则。"""
    records = []
    for row in describe(project):
        records.append(dict(id=row["id"], a=row["aCm"], b=row["bCm"],
                            widthCm=row["carriagewayCm"], walkCm=row["sidewalkLeftCm"],
                            bikeCm=row["bikeCm"], frontCm=1200, depthCm=1200))
    return dict(version=1, network=True, seed=19, radiusCm=600, roads=records,
                markings=True, fixtures=True, trafficSide="inherit", markingStyle={},
                planting={"enabled": False}, overrides={}, exclusions=[])


def describe(project):
    """返回厘米制断面和沿线交点。每个层级独立求交，同层仍由原求解器按高程过滤。"""
    if not isinstance(project, dict) or project.get("protocol") != "city/1" or project.get("unit") != "cm":
        raise ValueError("道路描述需要厘米制 city/1 工程")
    if not isinstance(project.get("nodes"), list) or not isinstance(project.get("edges"), list):
        raise ValueError("道路节点与边须为数组")
    if len(project["edges"]) > 48:
        raise ValueError("当前街坊最多支持 48 条道路")

    nodes = {}
    for node in project["nodes"]:
        key = node.get("id") if isinstance(node, dict) else None
        if not isinstance(key, str) or not key.strip() or key in nodes:
            raise ValueError("道路节点 ID 无效或重复")
        level = node.get("level", 0)
        if type(level) is not int:
            raise ValueError("道路层级须为整数")
        nodes[key] = (level, vector(node.get("xyz"), "节点 " + key))

    layers = defaultdict(list)
    source = {}
    for edge in project["edges"]:
        key = edge.get("id") if isinstance(edge, dict) else None
        if not isinstance(key, str) or not key or key in source:
            raise ValueError("道路 ID 无效或重复")
        version, kind = edge.get("version", 1), edge.get("roadClass", "local")
        if type(version) is not int or version < 1 or not isinstance(kind, str) or not kind.strip():
            raise ValueError(f"道路 {key} 的版本或道路类型无效")
        start, end = edge.get("from"), edge.get("to")
        if not all(isinstance(n, str) and n in nodes for n in (start, end)):
            raise ValueError(f"道路 {key} 引用了不存在的节点")
        level, a = nodes[start]
        other, b = nodes[end]
        if type(edge.get("level", level)) is not int or level != other or level != edge.get("level", level):
            raise ValueError(f"道路 {key} 不能在两种层级间直接连接")
        if (edge.get("curve") not in (None, "line", {"type": "line"})
                or any(k in edge for k in ("c1", "c2", "grade", "verticalProfile"))):
            raise ValueError(f"道路 {key} 的四点断面只适用于同高直线")
        if edge.get("access") not in (None, "open", "public") or edge.get("connect", True) is not True:
            raise ValueError(f"道路 {key} 暂不支持隔离或限制通行的连接规则")
        profile = edge.get("profile")
        widths = {"carriagewayCm", "sidewalkLeftCm", "sidewalkRightCm"}
        if not isinstance(profile, dict) or not widths <= profile.keys() or profile.keys() - widths - {"bikeCm"}:
            raise ValueError(f"道路 {key} 的断面字段无效")
        if profile["sidewalkLeftCm"] != profile["sidewalkRightCm"]:
            raise ValueError(f"道路 {key} 的原路网断面要求两侧人行道等宽")
        entry = dict(id=key, a=a, b=b, widthCm=profile["carriagewayCm"],
                     walkCm=profile["sidewalkLeftCm"], bikeCm=profile.get("bikeCm", 0))
        if "radiusCm" in edge:
            entry["radiusCm"] = edge["radiusCm"]
        layers[level].append(entry)
        source[key] = edge

    rows = []
    for level, inputs in layers.items():
        roads, crossings, _ = street_network.layout(dict(version=1, network=True, roads=inputs))
        junctions = defaultdict(list)
        for crossing in crossings:
            for key, (_, at) in crossing["members"].items():
                junctions[key].append(dict(id=crossing["id"], pointCm=list(crossing["point"]), atCm=at,
                                           arms=crossing["arms"], type=crossing["type"],
                                           roadIds=sorted(crossing["members"])))
        for road in roads:
            key = road["id"]
            edge = source[key]
            rows.append({
                "id": key, "from": edge["from"], "to": edge["to"], "level": level,
                "roadClass": edge.get("roadClass", "local"), "version": edge.get("version", 1),
                "lengthCm": road["length"], "yawDegrees": road["yaw"],
                "carriagewayCm": edge["profile"]["carriagewayCm"], "bikeCm": road["bike"],
                "sidewalkLeftCm": road["walk"], "sidewalkRightCm": road["walk"],
                "aCm": road["a"], "bCm": road["b"],
                "roadCm": [list(p) for p in road["road"]], "outerCm": [list(p) for p in road["outer"]],
                "junctions": sorted(junctions[key], key=lambda item: (item["atCm"], item["id"])),
            })
    return sorted(rows, key=lambda row: row["id"])
