"""给含曲线的路网补算街坊。只读道路规则，结果供城市编辑器显示与检查。"""

from collections import defaultdict
import math
from typing import NamedTuple

import block_planning
import parcel_edit as pe
from street_curve import add, normal
from street_geometry import cross, dot, sub
import street_network


class _Edge(NamedTuple):
    """以来源道路和两端里程区分有向边，包括同一对路口之间的两条弧线。"""
    road: str
    start: float
    end: float

    @property
    def twin(self):
        return _Edge(self.road, self.end, self.start)

    @property
    def sign(self):
        return 1 if self.end > self.start else -1


def _graph(roads):
    origins, tangents = {}, {}
    for road in roads:
        # 锚点已执行吸附、同层归并和平顺接头修正，不能再沿原始弦线求交。
        anchors = {s: (p, u) for s, p, u, _, _ in road["anchors"]}
        stations = sorted({0, *road["junctions"], road["length"]})
        for start, end in zip(stations, stations[1:]):
            if end - start < .03:
                continue
            forward = _Edge(road["id"], start, end)
            for edge in (forward, forward.twin):
                point, unit = anchors.get(edge.start, road["guide"].frame(edge.start))
                origins[edge] = (*block_planning.point(point), road["z"])
                tangents[edge] = tuple(edge.sign * v for v in unit)
    return origins, tangents


def _rings(origins, tangents):
    """先剥离悬枝，再从入边的反向按顺时针取下一边，沿街坊左侧行走。"""
    graph = defaultdict(list)
    for edge, origin in origins.items():
        graph[origin].append(edge)
    tips = [v for v, edges in graph.items() if len(edges) == 1]
    while tips:
        for edge in graph.pop(tips.pop(), []):
            other = origins[edge.twin]
            graph[other].remove(edge.twin)
            if len(graph[other]) == 1:
                tips.append(other)
    successor = {}
    for edges in graph.values():
        edges.sort(key=lambda e: math.atan2(tangents[e][1], tangents[e][0]))
        for i, edge in enumerate(edges):
            successor[edge.twin] = edges[i-1]
    visited = set()
    for vertex in sorted(graph):
        for edge in sorted(graph[vertex], key=lambda e: origins[e.twin]):
            if edge in visited:
                continue
            ring = []
            while edge not in visited:
                visited.add(edge)
                ring.append(edge)
                edge = successor[edge]
            if len(ring) >= 2 and len({origins[e] for e in ring}) == len(ring):
                yield ring


def _corner(incoming, outgoing, origin, tangents, roads, corners):
    """相邻道路外缘交点。已有路口圆角直接采用人行道外缘的实际切点。"""
    u = tuple(-v for v in tangents[incoming.twin])
    v = tangents[outgoing]
    p = add(origin, normal(u), roads[incoming.road]["edge"])
    q = add(origin, normal(v), roads[outgoing.road]["edge"])
    det = cross(u, v)
    apex = block_planning.point(add(q, v, cross(sub(q, p), u) / det) if abs(det) > 1e-7 else q)
    for corner in corners:
        if (corner["radiusCm"] > 0 and math.dist(corner["apexCm"], apex) < .02
                and set(corner["roadIds"]) == {incoming.road, outgoing.road}):
            return [block_planning.point(k) for k in reversed(corner["arcCm"])]
    return [apex]


def _block(ring, origins, tangents, roads, corners, trim_overrun=False):
    arcs = [_corner(ring[i-1], edge, origins[edge], tangents, roads, corners.get(origins[edge], ()))
            for i, edge in enumerate(ring)]
    boundary, center, fronts, ids, labels = [], [], [], [], []
    for i, edge in enumerate(ring):
        road = roads[edge.road]
        path = road["ribbon"]
        origin, target = origins[edge], origins[edge.twin]
        arc, following = arcs[i], arcs[(i+1) % len(ring)]
        a, b = arc[-1], following[0]
        first = dot(sub(a, origin), tangents[edge])
        last = abs(edge.end-edge.start) - dot(sub(b, target), tangents[edge.twin])
        if last < first - .02:
            return None
        boundary.extend(arc)
        center.append(origin[:2])
        labels.append(edge.road + ("+" if edge.sign > 0 else "-"))
        side = [a]
        if road["guide"].curved:
            # 与铺装共享采样横断面。只保留两个切点之间的临街边，圆角单独入环。
            for j in range(len(path.ss))[::edge.sign]:
                d = (path.ss[j]-edge.start)*edge.sign
                if 0 < d < abs(edge.end-edge.start):
                    center.append(path.points[j])
                    if first + .01 < d < last - .01:
                        side.append(block_planning.point(path.at(j, edge.sign*road["edge"])))
        if trim_overrun and len(side) > 1:
            # 曲线外侧比中心线长，按中心里程裁剪后末点仍可能越过相邻步道，
            # 尤其在零半径的变宽路口。仅裁凸角紧邻切点的越界采样，保留远处回弯。
            back = tangents[ring[i-1].twin]
            ahead = tangents[ring[(i+1) % len(ring)]]
            if cross(tangents[edge], back) > 1e-7:
                while len(side) > 1 and cross(back, sub(side[1], a)) > .01:
                    side.pop(1)
            if cross(ahead, tangents[edge.twin]) > 1e-7:
                while len(side) > 1 and cross(ahead, sub(side[-1], b)) < -.01:
                    side.pop()
        boundary.extend(side[1:])
        side.append(b)
        for p, q in zip(side, side[1:]):
            fronts.append([p, q])
            ids.append(edge.road)
    if len(center) < 3 or pe.signed(center) <= 0:
        return None
    net = pe.clean(boundary, .0005)
    if len(net) < 3 or pe.signed(net) < 1:
        return None
    if not pe.simple(net):
        if not trim_overrun:
            return _block(ring, origins, tangents, roads, corners, trim_overrun=True)
        return None
    # 只按路口分段的来源定名，改变曲率、网格采样密度不会更换街坊身份。
    return dict(id=block_planning.ring_key(labels), polygonCm=net, fronts=fronts,
                zCm=origins[ring[0]][2], roadIds=ids, areaM2=round(pe.signed(net)/10000, 2))


def _conflict(candidate, existing):
    for other in existing:
        if candidate["id"] == other["id"]:
            return True
        if other.get("zCm", 0) != candidate["zCm"] or not other.get("polygonCm"):
            continue
        try:
            if block_planning.hit(candidate["polygonCm"], other["polygonCm"]):
                return True
        except ValueError:
            # 若原边界无法稳定分片，也保留原系统结果。
            return True
    return False


def enrich(rules, geometry):
    """仅补上混合路网缺失的街坊。直路网、既有街坊及其他派生数据均不重写。"""
    if not any("c1" in r or "c2" in r for r in rules["roads"]):
        return
    records, nodes, _ = street_network.layout(rules)
    origins, tangents = _graph(records)
    roads = {r["id"]: r for r in records}
    corners = {(*block_planning.point(n["point"]), n["point"][2]): n["corners"] for n in nodes}
    existing = geometry.setdefault("blocks", [])
    additions = []
    for ring in _rings(origins, tangents):
        block = _block(ring, origins, tangents, roads, corners)
        if block and not _conflict(block, existing):
            additions.append(block)
    existing.extend(sorted(additions, key=lambda b: b["id"]))
