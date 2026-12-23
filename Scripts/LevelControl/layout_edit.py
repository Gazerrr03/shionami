"""提交 Layout 控件的单项编辑，等待蓝图回执后再保存正式场景。"""

from layout_state import write_lock as edit_lock
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sys
import uuid


import live_layout as layout

if __name__ == "__main__" and Path(sys.argv[1]).resolve() != layout.ROOT:
    raise ValueError("编辑请求目录与本工程的 NewMap 不一致")


PALETTE = {
    "door_wall": {"sizeCm": [400, 30, 300], "openingWidthCm": 180, "openingHeightCm": 220},
    "stairs": {"sizeCm": [400, 200, 100], "stepCount": 6},
    "ramp": {"sizeCm": [400, 200, 100], "thicknessCm": 20},
    "window_wall": {"sizeCm": [400, 30, 300], "openingWidthCm": 180, "openingHeightCm": 120, "sillHeightCm": 100},
}
ANGLE_STEPS = (1, 5, 15, 30, 60, 90)
SIZE_FIELDS = ("lengthCm", "widthCm", "heightCm")
PARAMETERS = {
    "door_wall": {"openingWidthCm", "openingHeightCm"},
    "window_wall": {"openingWidthCm", "openingHeightCm", "sillHeightCm"},
    "stairs": {"stepCount"}, "ramp": {"thicknessCm"},
}


def snap(value, step):
    return math.copysign(math.floor(abs(value) / step + .5) * step, value)


def sized(component, size):
    excluded = {*SIZE_FIELDS, "sizeCm"}
    if component.get("kind") != "ramp":
        excluded.add("thicknessCm")
    return {**{key: value for key, value in component.items() if key not in excluded}, "sizeCm": size}


def resize(component, request):
    if component.get("kind") in ("city_building", "city_kit"):
        raise ValueError("请在网页的建筑详情调整整栋尺寸，门窗和附楼会一同更新")
    original = layout.component_size(component)
    targets = request["sizeCm"]
    grid = request["snapCm"]
    if grid not in layout.SNAP_CM or len(targets) != 2 or all(value is None for value in targets):
        raise ValueError("无效的缩放尺度或轴")
    result = list(original)
    kind = component.get("kind", "box")
    module = component.get("moduleCm", 1)
    for axis, target in enumerate(targets):
        if target is None:
            continue
        step = math.lcm(grid, module) if axis in layout.module_axes(kind) else grid
        result[axis] = max(step, snap(layout.number(target, "缩放尺寸", 0, 100000), step))
    if kind in ("round_pillar", "oculus_dome"):
        result[0] = result[1] = result[0] if targets[0] is not None else result[1]
    changed = sized(component, result)
    if kind in ("door_wall", "window_wall") and "openings" not in component and not component.get("lockOpening") and result[0] != original[0]:
        opening = component.get("openingWidthCm", 320 if kind == "door_wall" else 200)
        changed["openingWidthCm"] = max(1, min(result[0] - 2, opening * result[0] / original[0]))
    return changed


def modify(component, request):
    action = request["action"]
    if action == "delete":
        return None
    if action == "rotate":
        step = request["angleStep"]
        if step not in ANGLE_STEPS:
            raise ValueError("无效的旋转吸附角度")
        yaw = snap(layout.number(request["yawDegrees"], "朝向", -720, 720), step)
        return {**component, "yawDegrees": (yaw + 180) % 360 - 180}
    if action == "resize":
        return resize(component, request)
    if action == "parameters":
        values = request["values"]
        allowed = {*SIZE_FIELDS, *PARAMETERS.get(component.get("kind"), ())}
        if not values.keys() <= allowed:
            raise ValueError("包含当前构件不支持的参数")
        size = layout.component_size(component)
        for axis, field in enumerate(SIZE_FIELDS):
            if field in values:
                size[axis] = layout.number(values[field], field, 1, 100000)
        if "stepCount" in values:
            step_count = layout.number(values["stepCount"], "踏步级数", 1, 128)
            if step_count != int(step_count):
                raise ValueError("踏步级数须为整数")
            values = {**values, "stepCount": int(step_count)}
        return {**sized(component, size), **{key: value for key, value in values.items() if key not in SIZE_FIELDS}}
    raise ValueError("未知 Layout 编辑操作")


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() if value else 0


def make_candidate(scene, journal, request):
    components = list(scene["components"])
    candidate = {**scene, "components": components}
    action = request["action"]
    now = datetime.now(timezone.utc).isoformat()
    if action == "undo":
        history = scene.get("layoutUndo")
        pending = journal.get("undo")
        if pending and timestamp(pending.get("editedAt")) > timestamp(scene.get("layoutUndoUpdatedAt")):
            history = pending
        if not history:
            raise ValueError("没有可重置的构件操作")
        identity = history["id"]
        current = next((item for item in components if item["id"] == identity), None)
        if current != history["after"]:
            raise ValueError("该构件已在其他操作中更新，重置已停止")
        components[:] = [item for item in components if item["id"] != identity]
        if history["before"] is not None:
            components.insert(min(history["index"], len(components)), history["before"])
        candidate["layoutUndo"] = None
        if history.get("action") == "move":
            candidate["layoutMoveResolved"] = {**scene.get("layoutMoveResolved", {}), identity: history["editedAt"]}
    else:
        if action == "place":
            kind, grid = request["kind"], request["snapCm"]
            if kind not in PALETTE or grid not in layout.SNAP_CM:
                raise ValueError("无效的构件或吸附尺度")
            x, y, z = layout.vector(request["positionCm"], "放置位置")
            identity = "layout-" + uuid.uuid4().hex[:12]
            before, index = None, len(components)
            after = {"id": identity, "kind": kind, **PALETTE[kind], "positionCm": [snap(x, grid), snap(y, grid), z]}
            components.append(after)
        else:
            identity = request["id"]
            index = next((i for i, item in enumerate(components) if item["id"] == identity), None)
            if index is None:
                raise ValueError("构件已变更，请重新选择")
            before = components[index]
            after = modify(before, request)
            if after is None:
                components.pop(index)
            elif after == before:
                return scene, identity
            else:
                components[index] = after
        candidate["layoutUndo"] = {"id": identity, "index": index, "action": action, "before": before, "after": after, "editedAt": now}
    candidate["layoutUndoUpdatedAt"] = now
    return candidate, identity


def run(request):
    with edit_lock():
        command = layout.read_json(layout.COMMAND, {})
        receipt = layout.read_json(layout.RECEIPT, {})
        if not receipt.get("requestId") or command.get("requestId") != receipt["requestId"] or request.get("receipt") != receipt["requestId"]:
            raise RuntimeError("蓝图正在更新，请重新选择后再编辑")
        source = layout.SCENE.read_bytes() if layout.SCENE.exists() else None
        scene = layout.read_scene()
        journal = layout.read_json(layout.ROOT / "placement-edits.json", {"moves": {}})
        candidate, identity = make_candidate(scene, journal, request)
        if candidate == scene:
            return {"ok": True, "id": identity, "changed": False}
        request_id = request["requestId"]
        layout.submit(candidate, timeout=16, persist_after_receipt=True, honor_placement_edits=False,
                          request_id=request_id, restore_materials=request.get("editor", True), expected_scene_bytes=source)
        return {"ok": True, "id": identity, "changed": True}


if __name__ == "__main__":
    request_file, result_file = map(Path, sys.argv[2:4])
    try:
        response = run(json.loads(request_file.read_text(encoding="utf-8-sig")))
    except Exception as error:
        response = {"ok": False, "message": str(error)}
    layout.atomic(result_file, response)
