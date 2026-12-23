"""从有效场景和手工平移记录提取下一轮规划需要核对的构件关系。"""

import math

from live_layout import SNAP_CM, apply_placement_edits, expand, read_json


def component_bounds(component):
    """按施工件计算保守世界包围盒，包含倾斜件与资产包围框。"""
    parts = expand(component, envelope=component.get("kind") == "asset_mesh", mesh_bounds=True)
    lows, highs = [], []
    for part in parts:
        pitch, yaw = (math.radians(part["rotation"][axis]) for axis in ("pitch", "yaw"))
        cp, sp, cy, sy = map(abs, (math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)))
        x, y, z = (part["scale"][axis] * 50 for axis in "xyz")
        hx = cp * x + sp * z
        half = (cy * hx + sy * y, sy * hx + cy * y, sp * x + cp * z)
        center = tuple(part["position"][axis] for axis in "xyz")
        lows.append(tuple(c - h for c, h in zip(center, half)))
        highs.append(tuple(c + h for c, h in zip(center, half)))
    return tuple(map(min, zip(*lows))), tuple(map(max, zip(*highs)))


def intersections(a, b):
    return tuple(min(a[1][i], b[1][i]) - max(a[0][i], b[0][i]) for i in range(3))


def planning_context(root):
    original = read_json(root / "scene.json", {"components": []})
    scene, moves = apply_placement_edits(original, root)
    sketch = read_json(root / "sketch.json", {"version": 1, "units": "cm", "shapes": []})
    snap = sketch.get("snapCm", 100)
    if type(snap) is not int or snap not in SNAP_CM:
        snap = 100
    issues = [{"kind": "placementConflict", "componentId": move["id"]} for move in moves if move["status"] == "conflict"]
    active = {move["id"]: move for move in moves if move["status"] in ("applied", "pending") and move["fromCm"] != move["toCm"]}
    last_edit = original.get("layoutUndo")
    by_id = {item["id"]: item for item in scene["components"]}
    reviewed_edit = last_edit if last_edit and by_id.get(last_edit["id"]) == last_edit["after"] else None
    if active or reviewed_edit:
        after = {item["id"]: component_bounds(item) for item in scene["components"] if item.get("collision", True)}
        before = dict(after)
        for identity, move in active.items():
            if identity not in after:
                continue
            delta = [a - b for a, b in zip(move["fromCm"], move["toCm"])] + [0]
            before[identity] = tuple(tuple(x + dx for x, dx in zip(corner, delta)) for corner in after[identity])
        changed = set(active) & after.keys()
        if reviewed_edit:
            identity = reviewed_edit["id"]
            old_item = reviewed_edit["before"]
            if old_item and old_item.get("collision", True):
                before[identity] = component_bounds(old_item)
                changed.add(identity)
            elif identity in after:
                before.pop(identity, None)
                changed.add(identity)
        seen = set()
        for identity in sorted(changed):
            for other in sorted((after.keys() | before.keys()) - {identity}):
                pair = frozenset((identity, other))
                if pair in seen:
                    continue
                seen.add(pair)
                old = intersections(before[identity], before[other]) if identity in before and other in before else (-math.inf,) * 3
                new = intersections(after[identity], after[other]) if identity in after and other in after else (-math.inf,) * 3
                issue = None
                if min(new) > 5 and min(old) <= 5:
                    issue = "newBoundsOverlap"
                elif min(old) >= -5 and sum(axis > 5 for axis in old) >= 2 and min(new) < -5:
                    issue = "lostSupportOrJoint" if abs(old[2]) <= 5 else "lostJoint"
                if issue:
                    issues.append({"kind": issue, "componentId": identity, "relatedId": other})
    from layout_state import revisions
    return {"scene": scene, "sketch": sketch, "snapCm": snap, "moves": moves, "latestEdit": reviewed_edit, "issues": issues,
            "revisions": revisions(root), "editor": read_json(root/"editor-status.json", {}),
            "reviewMethod": "构件包围盒筛查。疑似碰撞、支撑、接缝和通行变化须在 UE 核验。"}
