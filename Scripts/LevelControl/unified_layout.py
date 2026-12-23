"""在同一个 NewMap 蓝图工作台中导入 LGG 房间设计或参数构件。"""

import argparse
import json
import math
from pathlib import Path
import re
import sys

from lgg import compile_outline, refine_room


PROJECT = Path(__file__).resolve().parents[2]
BUILD_LIBRARY = PROJECT / "Content/LevelControl/BuildLibrary"

import live_layout
import kit_registry
import layout_state


def lgg_components(design):
    """用 LGG 的房间顺序、门洞、窗带、顶板和掩体参数生成可编辑白盒。"""
    compiled = compile_outline(design)
    layout_id = design.get("layoutId", "default")
    if not isinstance(layout_id, str) or not re.fullmatch(r"[a-z0-9_-]{1,24}", layout_id):
        raise ValueError("layoutId 需为 1 至 24 位小写字母、数字、短横线或下划线")
    prefix = f"lgg/{layout_id}/"
    ox, oy, oz = live_layout.vector(design.get("originCm", [1000, 8000, 0]), "LGG 原点")
    parts = []

    def block(name, kind, x, y, z, length, width, height):
        parts.append({"id": prefix + room["id"] + "/" + name, "kind": kind,
                      "positionCm": [ox + x, oy + y, oz + z], "sizeCm": [length, width, height]})

    start = 0
    rooms = compiled["layout"]["rooms"]
    door = compiled["layout"]["doorWidthCm"]
    for index, room in enumerate(rooms):
        length, width = room["lengthCm"], room["widthCm"]
        middle = start + length / 2
        block("floor", "floor", middle, 0, -30, length, width, 30)
        for direction, side in ((-1, "left"), (1, "right")):
            y = direction * (width - 30) / 2
            if room.get("sideWindows"):
                block(side + "-sill", "low_wall", middle, y, 0, length, 30, 95)
                block(side + "-lintel", "wall", middle, y, 310, length, 30, 90)
                count = math.ceil(length / 350)
                for pier in range(count + 1):
                    x = start + max(20, min(length - 20, pier * length / count))
                    block(f"{side}-pier-{pier}", "pillar", x, y, 95, 40, 30, 215)
            else:
                block(side, "wall", middle, y, 0, length, 30, 400)
        if room.get("ceiling"):
            block("ceiling", "floor", middle, 0, 400, length, width, 30)
        if index == 0:
            block("start-wall", "wall", start, 0, 0, 30, width, 400)
        else:
            seam = max(width, rooms[index - 1]["widthCm"])
            block("entry-left", "wall", start, -(seam + door) / 4, 0, 30, (seam - door) / 2, 400)
            block("entry-right", "wall", start, (seam + door) / 4, 0, 30, (seam - door) / 2, 400)
            block("entry-header", "wall", start, 0, 300, 30, door, 100)
        if index == len(rooms) - 1:
            block("end-wall", "wall", start + length, 0, 0, 30, width, 400)
        cover = refine_room(room, compiled["coverCounts"][room["id"]], compiled["seed"])["cover"]
        for item in cover:
            block(item["id"], "box", start + item["xCm"], item["yCm"], 0,
                  item["lengthCm"], item["widthCm"], item["heightCm"])
        start += length
    return prefix, parts


def read_scene():
    return live_layout.read_scene()


def library_design(name, origin_cm=None, instance=None):
    """读取库内方案，并将局部坐标落到指定的关卡原点。"""
    if not re.fullmatch(r"[a-z0-9_-]+/[a-z0-9_-]+", name):
        raise ValueError("构建库条目须采用 系列/条目 格式")
    design, source = kit_registry.resolve(name)
    origin = live_layout.vector(origin_cm if origin_cm is not None else [0, 0, 0], "构建库落位原点")
    if instance is not None and not re.fullmatch(r"[a-z0-9_-]{1,24}", instance):
        raise ValueError("实例名须为 1 至 24 位小写字母、数字、短横线或下划线")
    for part in design["components"]:
        part["kit"] = source
        position = live_layout.vector(part["positionCm"], "构建库局部坐标")
        part["positionCm"] = [coordinate + offset for coordinate, offset in zip(position, origin)]
        if instance is not None:
            part["id"] = f"library/{instance}/{part['id'].removeprefix('library/')}"
    if instance is not None and design.get("replacesComponents"):
        design["replacesComponents"] = [
            f"library/{instance}/{identity.removeprefix('library/')}"
            for identity in design["replacesComponents"]
        ]
    return design


def library_catalog(query=""):
    entries = []
    for key, design, pkg in kit_registry.catalog_designs():
        entry = {"key": key, "title": design.get("title", key.split("/")[1]), "parts": len(design["components"]),
                 "package": pkg["id"], "version": pkg["version"]}
        entry["entryType"] = design.get("entryType", "module" if entry["parts"] == 1 else "assembly")
        if design.get('sockets'):
            entry['sockets'] = list(design['sockets'])
        if query.casefold() in json.dumps(entry, ensure_ascii=False).casefold():
            entries.append(entry)
    return entries


def prepare_editor():
    """预先投递正式场景，使标准播放入口也能恢复上次的实体。"""
    with layout_state.write_lock():
        import play_edit
        play_edit.recover()
        scene = read_scene()
        payload = live_layout.compile_scene(scene)
        live_layout.stage_scene_restore(payload,scene)
        live_layout.atomic(live_layout.COMMAND, payload)
        return scene.get('terrain')


def merge_design(scene, design):
    if not isinstance(design, dict) or ("rooms" in design) == ("components" in design):
        raise ValueError("JSON 须包含 LGG rooms 或蓝图 components")
    existing = scene["components"]
    if "rooms" in design:
        prefix, parts = lgg_components(design)
        existing = [item for item in existing if not item["id"].startswith(prefix)]
    else:
        parts = design["components"]
        if not isinstance(parts, list) or any(not isinstance(item, dict) or not isinstance(item.get("id"), str) for item in parts):
            raise ValueError("components 须为带字符串 id 的构件对象数组")
        if design.get('fitArcLandings'):
            from stair_connections import fit_arc_landings
            if len(parts)!=1 or parts[0].get('kind')!='asset_mesh':
                raise ValueError('弧梯接驳模板需要一个楼梯网格')
            stair = parts[0]
            _,landings = fit_arc_landings(stair,design,stair['id']+'/',
                                          design['landingMaterialPath'],design['landingRailMaterialPath'])
            parts = [stair,*landings]
        ids = {item["id"] for item in parts}
        if len(ids) != len(parts):
            raise ValueError("导入的构件 ID 重复")
        replaces = design.get("replacesComponents", [])
        if not isinstance(replaces, list) or any(not isinstance(identity, str) or not identity.startswith("library/") for identity in replaces):
            raise ValueError("replacesComponents 须为构建库构件 ID 数组")
        ids.update(replaces)
        ids.update(live_layout.city_building.replaces(parts, {c["id"]: c for c in existing}))
        existing = [item for item in existing if item["id"] not in ids]
    return {**scene, "components": [*existing, *parts]}, parts


def run(operation, design=None, *, detail=True, ticket=None):
    with layout_state.write_lock():
        if ticket is not None:
            layout_state.check_ticket(ticket)
        return _run(operation, design, detail=detail)


def _run(operation, design, *, detail):
    scene = read_scene()
    if operation == "restore":
        return live_layout.submit(scene, timeout=25, persist=False)
    if operation == "cancel":
        return live_layout.submit({"components": []}, preview=True, timeout=25)
    combined, incoming = merge_design(scene, design)
    if operation == "preview":
        return live_layout.submit({"components": incoming}, preview=True, timeout=25, detail=detail)
    return live_layout.submit(combined, timeout=25, persist_after_receipt=True)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("preview", "apply", "restore", "cancel", "catalog"))
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--input", type=Path)
    source.add_argument("--library", help="构建库条目，格式为 系列/条目")
    parser.add_argument("--origin-cm", type=float, nargs=3, metavar=("X", "Y", "Z"), help="库内方案落位原点")
    parser.add_argument("--instance", help="为构建库条目指定独立实例名")
    parser.add_argument("--outline", action="store_true", help="preview 时只显示粗轮廓")
    args = parser.parse_args()
    if args.library is None and (args.origin_cm is not None or args.instance is not None):
        parser.error("--origin-cm 和 --instance 需搭配 --library")
    if args.operation in ("preview", "apply") and args.input is None and args.library is None:
        parser.error("preview/apply 需要 --input JSON 或 --library 条目")
    if args.library is not None and args.operation not in ("preview", "apply"):
        parser.error("--library 仅用于 preview/apply")
    if args.operation == "catalog":
        if args.input is not None:
            parser.error("catalog 无需 --input")
        print(json.dumps(library_catalog(), ensure_ascii=False, indent=2))
        return
    if args.library is not None:
        try:
            design = library_design(args.library, args.origin_cm, args.instance)
        except ValueError as error:
            parser.error(str(error))
    else:
        design = json.loads(args.input.read_text(encoding="utf-8-sig")) if args.input else None
    print(json.dumps(run(args.operation, design, detail=not args.outline), ensure_ascii=False))


if __name__ == "__main__":
    main()
