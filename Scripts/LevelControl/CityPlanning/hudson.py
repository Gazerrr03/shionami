"""按 Hudson 原配方组装临街四栋。只计算 UE 世界坐标，不修改源库、工程或地图。"""
import argparse
import json
import math
from pathlib import Path
import re
import tempfile

import live_layout


# 从街上面向建筑时沿 +X 从左到右。数量用于检出不完整的装配。
BUILDINGS = {"bookshop": (57, 209), "cafe": (40, 199), "limestone": (52, 274), "library": (25, 141)}
CURB_Y = 337.5
JOINT_CM = 1.0
MESH_BASE = "/Game/AI_layout/Hudson/Meshes/"


def _require(ok, message):
    if not ok:
        raise ValueError("Hudson · " + message)


def _read(path):
    return json.loads(path.read_bytes())


def _check_kit(root, catalog, receipt, review, excluded):
    """只允许当前库有正式审核和 UE 回读的原生母件。排除优先于审核。"""
    parts = catalog["parts"]
    _require(catalog["id"] == "hudson" and catalog["unit"] == "cm"
             and catalog["placementFrame"] == "Blender" and catalog["portFrame"] == "UE",
             "套件或坐标系不符")
    _require(len(parts) == 143 and receipt["ok"] and receipt["stage"] == "check"
             and receipt["engine"].startswith("5.9.") and parts.keys() == receipt["meshes"].keys(),
             "须有 143 个匹配的 UE 5.9 母件回读")
    for key, part in parts.items():
        ref = "hudson/" + key
        _require(part["recipe"] == ref and ref not in excluded and ref in review["accepted"]
                 and review["declined"].get(ref) != review["accepted"][ref], "未入库或已排除 " + ref)
        mesh = receipt["meshes"][key]
        path = MESH_BASE + part["master"]
        _require(re.fullmatch(r"SM_HD_[A-Za-z0-9_]+", part["master"])
                 and mesh["assetPath"] == path == part["assetPath"] and mesh["sha256"] == part["sha256"]
                 and mesh["slots"] == part["slots"] and mesh["ucx"] == part["ucx"]
                 and mesh["materials"] == ["/Game/AI_layout/Hudson/Materials/" + slot for slot in part["slots"]]
                 and all(m in receipt["materials"] for m in mesh["materials"])
                 and all(math.dist(part[f], mesh[f]) < .1 for f in ("sourceSizeCm", "sourceOriginCm")),
                 "母件尺寸、材质槽或源文件与回读不符 " + key)
        package = root / "Content" / (path[6:] + ".uasset")
        _require(package.is_file(), "缺少网格 " + path)


def _bounds(boxes):
    return [[round(limit(b[i][j] for b in boxes), 4) for j in range(3)]
            for i, limit in enumerate((min, max))]


def _box(row):
    # 配方位置是局部包围盒底心。斜置灯具、活动门等按旋转后的包围投影计入净距。
    x, y, z = row["positionCm"]
    w, d, h = row["sizeCm"]
    angle = math.radians(row["yawDegrees"])
    c, s = abs(math.cos(angle)), abs(math.sin(angle))
    hx, hy = (w*c+d*s)/2, (w*s+d*c)/2
    return [[x-hx, y-hy, z], [x+hx, y+hy, z+h]]


def _component(row, part, pose):
    _require(row["kind"] == "asset_mesh" and row["assetPath"] == part["assetPath"]
             and row["sourceSizeCm"] == row["sizeCm"] == part["sourceSizeCm"]
             and row["sourceOriginCm"] == part["sourceOriginCm"]
             and row["collision"] is bool(part["ucx"]) and not row.get("mirrorX"),
             "配方偏离原尺母件 " + row["id"])
    # 沿用工程底心到网格原点的变换。目录的 Blender 厘米坐标只用于核对，不能二次翻转。
    instance, = live_layout.expand(row)
    pivot = [instance["position"][axis] for axis in "xyz"]
    yaw = instance["rotation"]["yaw"]
    x, y, z = pose["p"]
    _require(math.dist(pivot, [x, -y, z]) < 1e-5 and abs(math.remainder(yaw+pose["angle"], 360)) < 1e-6,
             "网格原点或偏航与装配记录不符 " + row["id"])
    return dict(id=row["id"], key=pose["key"], recipe=part["recipe"], label=row["editorLabel"],
                assetPath=part["assetPath"], pivotCm=pivot, yawDegrees=yaw,
                sizeCm=part["sourceSizeCm"], sourceOriginCm=part["sourceOriginCm"],
                slots=part["slots"], collision=instance["collidable"])


def _assemble(root, catalog, excluded):
    recipes = root / "Content/LevelControl/BuildLibrary/hudson"
    examples = {ex["key"]: ex for ex in catalog["examples"]}
    _require(len(examples) == len(catalog["examples"]) and examples.keys() == BUILDINGS.keys(),
             "整楼配方不全或重复")
    buildings = []
    for name, (kinds, count) in BUILDINGS.items():
        recipe = "hudson/" + name
        ex = examples[name]
        spec = _read(recipes / (name + ".json"))
        _require(recipe == ex["recipe"] and recipe not in excluded and spec["entryType"] == "assembly",
                 "整楼已排除或配方类型错误 " + recipe)
        poses = {f'library/{recipe}/{p["uid"]}': p for p in ex["items"]}
        rows = spec["components"]
        _require(len(rows) == len(ex["items"]) == len(poses) == count
                 and {r["id"] for r in rows} == poses.keys()
                 and len({r["assetPath"] for r in rows}) == kinds, "实例号、母件数或件数不符 " + recipe)
        objects = []
        for row in rows:
            pose = poses[row["id"]]
            objects.append(_component(row, catalog["parts"][pose["key"]], pose))
        buildings.append(dict(id=name, recipe=recipe, title=ex["title"], meshCount=kinds, instanceCount=count,
                              boundsCm=_bounds([_box(row) for row in rows]), components=objects))
    return buildings


def _place(buildings):
    """只平移整楼。以各栋自带铺地和路缘的外边界对齐，图书馆的石阶自然后退。"""
    span = sum(b["boundsCm"][1][0] - b["boundsCm"][0][0] for b in buildings)
    left = -(span + JOINT_CM*(len(buildings)-1))/2
    for b in buildings:
        low, high = b["boundsCm"]
        offset = b["offsetCm"] = [round(left-low[0], 4), round(CURB_Y-high[1], 4), 0]
        for point in (low, high):
            point[:] = [round(v+d, 4) for v, d in zip(point, offset)]
        for row in b["components"]:
            row["pivotCm"] = [round(v+d, 7) for v, d in zip(row["pivotCm"], offset)]
        left = high[0] + JOINT_CM
    return _bounds([b["boundsCm"] for b in buildings])


def build(root):
    """生成四套原装配的独立试排。所有位姿可直接传给 UE，缩放为 (1, 1, 1)。"""
    root = Path(root)
    kit = root / "library/kits/hudson"
    catalog = _read(kit / "catalog.json")
    receipt = _read(kit / "ue_check.json")
    policy = root / "design/CityAssets"
    excluded = set(_read(policy / "excluded.json"))
    _check_kit(root, catalog, receipt, _read(policy / "review.json"), excluded)
    buildings = _assemble(root, catalog, excluded)
    bounds = _place(buildings)
    objects = [o for b in buildings for o in b["components"]]
    _require({o["key"] for o in objects} == catalog["parts"].keys()
             and len({o["assetPath"] for o in objects}) == len(catalog["parts"]), "总装未覆盖全部母件")
    return dict(kit="hudson", version=catalog["version"], unit="cm", boundsCm=bounds, curbYCm=CURB_Y,
                meshCount=len(catalog["parts"]), instanceCount=len(objects), excludedCount=len(excluded),
                materialCount=len({s for o in objects for s in o["slots"]}),
                textureCount=len(receipt["textures"]), buildings=buildings)


def main():
    parser = argparse.ArgumentParser(description="Hudson 四栋街景试排")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    out = args.out.resolve()
    _require(out.is_relative_to((root / "Saved/Temp").resolve()) and out.suffix.lower() == ".json",
             "试排文件须为本工程 Saved/Temp 下的 JSON")
    plan = build(root)
    payload = json.dumps(plan, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=out.parent, encoding="utf-8", delete=False) as f:
        f.write(payload)
    Path(f.name).replace(out)
    print(f'Hudson · {len(plan["buildings"])} 栋 · {plan["meshCount"]} 个母件 · {plan["instanceCount"]} 个实例')


if __name__ == "__main__":
    main()
