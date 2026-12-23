"""LevelControl 的 LGG v1。将房间意图编译成冻结轮廓，并独立细化单间房。"""

import hashlib
import json
import math
import random
import re
from pathlib import Path


ROOM_TYPES = {
    "courtyard": (3000, 2400, 4),
    "passage": (1800, 950, 2),
    "arena": (2600, 1900, 3),
}
IDENTIFIER = re.compile(r"[a-z0-9_-]{1,48}\Z")
SAMPLE_PLAN = Path(__file__).resolve().parents[2] / "Content" / "LevelControl" / "TwoRooms.json"


def number(value, label, low, high):
    if type(value) not in (int, float) or not low <= value <= high or not math.isfinite(value):
        raise ValueError(f"{label} 须在 {low} 到 {high} 之间")
    return value


def _order_rooms(rooms, connections):
    if connections is None:
        return list(rooms)
    if not isinstance(connections, list) or len(connections) != len(rooms) - 1:
        raise ValueError("connections 须覆盖所有房间并形成一条链")
    successors = {}
    predecessors = set()
    for edge in connections:
        if not isinstance(edge, list) or len(edge) != 2 or not all(isinstance(item, str) for item in edge):
            raise ValueError("每条连接须为 [上游房间 ID, 下游房间 ID]")
        start, end = edge
        if start not in rooms or end not in rooms or start == end or start in successors or end in predecessors:
            raise ValueError("connections 含无效房间、重复连接或分支")
        successors[start] = end
        predecessors.add(end)
    starts = rooms.keys() - predecessors
    if len(starts) != 1:
        raise ValueError("布局须有唯一入口")
    order = [next(iter(starts))]
    while order[-1] in successors and len(order) < len(rooms):
        order.append(successors[order[-1]])
    if len(set(order)) != len(rooms):
        raise ValueError("connections 含环或孤立房间")
    return order


def compile_outline(design):
    """校验 LGG，返回发给 UE 的轮廓和各房间的细化参数。"""
    if not isinstance(design, dict) or design.get("lggVersion", 1) != 1:
        raise ValueError("设计须为 LGG v1 对象")
    source = design.get("rooms")
    if not isinstance(source, list) or not 2 <= len(source) <= 8:
        raise ValueError("LGG v1 支持 2 至 8 间房")
    door = number(design.get("doorWidthCm", 320), "门宽", 300, 600)
    seed = design.get("seed", 0)
    if type(seed) is not int or not 0 <= seed <= 2147483647:
        raise ValueError("seed 须为 0 至 2147483647 的整数")

    rooms = {}
    counts = {}
    for entry in source:
        if not isinstance(entry, dict):
            raise ValueError("房间意图须为对象")
        room_id, kind = entry.get("id"), entry.get("kind")
        if not isinstance(room_id, str) or not IDENTIFIER.fullmatch(room_id) or room_id in rooms:
            raise ValueError("房间 ID 须为唯一的小写字母、数字、短横线或下划线标识")
        if not isinstance(kind, str) or kind not in ROOM_TYPES:
            raise ValueError(f"房间 {room_id} 的类型须为 courtyard、passage 或 arena")
        length, width, count = ROOM_TYPES[kind]
        rooms[room_id] = {
            "id": room_id,
            "lengthCm": number(entry.get("lengthCm", length), "房长", 1000, 5000),
            "widthCm": number(entry.get("widthCm", width), "房宽", door + 60, 3600),
        }
        for feature in ("sideWindows", "ceiling"):
            if feature in entry:
                if type(entry[feature]) is not bool:
                    raise ValueError(f"{feature} 须为布尔值")
                rooms[room_id][feature] = entry[feature]
        tags, group = entry.get("tags", []), entry.get("group", room_id)
        if not isinstance(tags, list) or len(tags) > 15 or any(not isinstance(tag, str) or not tag.strip() or len(tag) > 48 for tag in tags):
            raise ValueError("房间 tags 须为最多 15 个非空短文本标签")
        if not isinstance(group, str) or not IDENTIFIER.fullmatch(group):
            raise ValueError("房间 group 须为有效标识")
        rooms[room_id].update(tags=list(dict.fromkeys([kind, *tags])), group=group)
        counts[room_id] = entry.get("coverCount", count)
        if type(counts[room_id]) is not int or not 0 <= counts[room_id] <= 6:
            raise ValueError(f"房间 {room_id} 的 coverCount 须为 0 至 6 的整数")

    order = _order_rooms(rooms, design.get("connections"))
    target_room = design.get("targetRoomId", order[-1])
    if not isinstance(target_room, str) or target_room not in rooms:
        raise ValueError("targetRoomId 须为布局中的房间 ID")
    assets = design.get("assets")
    if assets is None:
        assets = json.loads(SAMPLE_PLAN.read_text(encoding="utf-8"))["assets"]
    if not isinstance(assets, dict) or any(key not in ("floor", "wall", "cover") or not isinstance(path, str)
                                           for key, path in assets.items()):
        raise ValueError("assets 须用 floor、wall、cover 对应完整资产路径")
    outline = {"schemaVersion": 1, "doorWidthCm": door, "assets": assets, "targetRoomId": target_room,
               "rooms": [rooms[room_id] for room_id in order]}
    if "playerStart" in design:
        spawn = design["playerStart"]
        if not isinstance(spawn, dict):
            raise ValueError("playerStart 须为布局内站位对象")
        outline["playerStart"] = {
            "xCm": number(spawn.get("xCm"), "玩家X", 200, sum(room["lengthCm"] for room in rooms.values()) - 200),
            "yCm": number(spawn.get("yCm"), "玩家Y", -1800, 1800),
            "yawDegrees": number(spawn.get("yawDegrees"), "玩家水平朝向", -360, 360),
        }
    return {"layout": outline, "seed": seed, "coverCounts": counts}


def refine_room(room, count, seed):
    """用房间尺寸和种子计算掩体。两侧摆放，保留中轴和后部靶位支路。"""
    if not isinstance(room, dict):
        raise ValueError("细化需要冻结轮廓中的房间对象")
    room_id = room.get("id")
    if not isinstance(room_id, str) or not IDENTIFIER.fullmatch(room_id):
        raise ValueError("细化需要有效房间 ID")
    length = number(room.get("lengthCm"), "房长", 1000, 5000)
    width = number(room.get("widthCm"), "房宽", 360, 3600)
    if type(count) is not int or not 0 <= count <= 6 or type(seed) is not int or not 0 <= seed <= 2147483647:
        raise ValueError("count 须为 0 至 6，seed 须为 0 至 2147483647，均为整数")
    rng = random.Random(hashlib.sha256(f"{seed}/{room_id}".encode()).digest())
    first_side = rng.choice((-1, 1))
    cover = []
    for index in range(count):
        spacing = 0.36 * length / count
        side = first_side * (-1 if index % 2 else 1)
        cover.append({
            "id": f"cover-{index + 1}",
            "xCm": round(0.22 * length + (index + 0.5) * spacing),
            "yCm": round(side * width * 0.33),
            "lengthCm": round(min(300, max(40, spacing * rng.uniform(0.9, 1.45)))),
            "widthCm": round(min(280, width * rng.uniform(0.16, 0.21))),
            "heightCm": rng.randrange(100, 171, 10),
        })
    return {"roomId": room_id, "cover": cover}
