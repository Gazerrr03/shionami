"""以稳定子件 ID 做离线分组、作用范围和装配检查。分组数不等于渲染调用次数。"""
import math

import wall_system


class InstanceIndex:
    """模拟实例数组的交换删除，蓝图仍按 payload.parts 顺序创建组件。"""
    def __init__(self, parts=()):
        self.groups = {}
        self.reverse = {}
        self.parts = {}
        for part in parts:
            if part["id"] in self.parts:
                raise ValueError("派生 ID 重复 "+part["id"])
            self.upsert(part)

    @staticmethod
    def group(part):
        return part["meshPath"], part.get("materialPath"), part["collidable"]

    def remove(self, key):
        group, slot = self.reverse.pop(key)
        del self.parts[key]
        entries = self.groups[group]
        last = entries.pop()
        if slot < len(entries):
            entries[slot] = last
            self.reverse[last] = (group, slot)
        if not entries:
            del self.groups[group]

    def upsert(self, part):
        key = part["id"]
        group = self.group(part)
        if key in self.reverse and self.reverse[key][0] != group:
            self.remove(key)
        if key not in self.reverse:
            entries = self.groups.setdefault(group, [])
            self.reverse[key] = (group, len(entries))
            entries.append(key)
        self.parts[key] = part

    def difference(self, other):
        old, new = self.parts, other.parts
        return {"removed": sorted(old.keys()-new.keys()), "added": sorted(new.keys()-old.keys()),
                "updated": sorted(k for k in old.keys() & new.keys() if old[k] != new[k]),
                "unchanged": sum(old[k] == new[k] for k in old.keys() & new.keys())}

    def summary(self):
        meshes = {key[0] for key in self.groups}
        return dict(parts=len(self.parts), meshes=len(meshes), materials=len({k[1] for k in self.groups if k[1]}),
                    groups=len(self.groups), reuse=round(1-len(meshes)/len(self.parts), 4) if self.parts else 0)

    def serialize(self, request):
        return {"requestId": request,
                "groups": [dict(meshPath=k[0], materialPath=k[1], collidable=k[2], ids=ids)
                           for k, ids in self.groups.items()],
                "byId": {key: {"componentId": self.parts[key]["componentId"], "slot": slot, "group": index}
                         for index, ids in enumerate(self.groups.values()) for slot, key in enumerate(ids)}}


def inspect(items):
    """只检查传入范围，楼梯头部空间为中心线踏步至上方楼板的几何估计。"""
    import live_layout as ll
    payload = ll.compile_scene({"components": items})
    index = InstanceIndex(payload["parts"])
    issues, stairs = [], []
    decks = [c for c in items if c.get("kind") == "floor"]
    for c in items:
        if c.get("refinement"):
            solution = wall_system.solve(c, ll.component_size(c))
            issues.extend(dict(id=c["id"], kind="missingSpan", **gap) for gap in solution["gaps"])
            issues.extend(dict(id=c["id"], kind="orphanOverride", key=k) for k in solution["orphanOverrides"])
        if c.get("kind") == "stairs":
            clearance = []
            for step in ll.expand(c):
                p = step["position"]
                top = p["z"]+step["scale"]["z"]*50
                for floor in decks:
                    x, y, z = floor.get("positionCm", [0, 0, 0])
                    z = floor.get("elevationCm", z)
                    length, width, thickness = ll.component_size(floor)
                    angle = math.radians(floor.get("yawDegrees", 0))
                    dx, dy = p["x"]-x, p["y"]-y
                    if (abs(dx*math.cos(angle)+dy*math.sin(angle)) < length/2
                            and abs(dy*math.cos(angle)-dx*math.sin(angle)) < width/2 and z+thickness > top):
                        clearance.append(z-top)
            minimum = min(clearance, default=None)
            stairs.append(dict(id=c["id"], minHeadroomCm=minimum))
            if minimum is not None and minimum < 210:
                issues.append(dict(id=c["id"], kind="lowHeadroom", clearanceCm=minimum))
    result = dict(components=len(items), **index.summary(), issues=issues, stairs=stairs)
    if payload.get("cityBuildings"):
        result.update(cityBuildings=len(payload["cityBuildings"]), cityInstances=payload["cityInstances"])
    return result
