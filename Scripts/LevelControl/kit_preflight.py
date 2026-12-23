"""构件库离线预检。只读输入，ZIP 仅在本工程 Saved/Temp 的隔离注册表试装。"""
import argparse
import base64
import json
import math
from pathlib import Path
import re
import tempfile
from unittest.mock import patch
import zipfile

import kit_registry
import live_layout as ll
import unified_layout


DIST_CM = 0.01
ANGLE_DEG = 0.1


def need(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(pairs):
    result = {}
    for k, v in pairs:
        need(k not in result, f"JSON 重复键 {k}")
        result[k] = v
    return result


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique)


def vector(v, label):
    need(isinstance(v, list) and len(v) == 3 and all(
        type(n) in (int, float) and math.isfinite(n) for n in v), f"{label} 需要三个有限数值")
    return v


def angle(a, b):
    return math.degrees(2 * math.asin(min(1., math.dist(a, b) / 2)))


def port(p, point, label):
    need(isinstance(p.get("type"), str) and p["type"].strip(), label + " 缺少接口类型")
    vector(p[point], label)
    n, u = vector(p["normal"], label), vector(p["up"], label)
    need(all(abs(math.hypot(*v) - 1) < 1e-5 for v in (n, u)), label + " 方向须为单位向量")
    need(abs(sum(a*b for a, b in zip(n, u))) < 1e-5, label + " 法向与上向不正交")


def world(part, key, pose):
    """Metro 风格的单层序列。先旋转局部端口，再加母件源原点。"""
    p = part[key]
    r = math.radians(pose["yaw"])
    c, s = math.cos(r), math.sin(r)

    def rotate(v):
        x, y, z = v
        return [c*x - s*y, s*x + c*y, z]

    return (p["type"], [v + t for v, t in zip(rotate(p["xyz"]), vector(pose["xyz"], key))],
            rotate(p["normal"]), rotate(p["up"]))


def check_sequence(example, ports):
    poses = example["placements"]
    label = str(example["id"])
    need(poses and example["sequence"] == [p["id"] for p in poses], label + " 排列与序列不一致")
    need(type(example["closed"]) is bool, label + " 缺少闭环标志")
    for pose in poses:
        need(pose["id"] in ports, label + " 引用缺件 " + str(pose["id"]))
        vector(pose["xyz"], label)
        need(type(pose["yaw"]) in (float, int) and math.isfinite(pose["yaw"]), label + " 偏航无效")
    pairs = list(zip(poses, poses[1:]))
    if example["closed"]:
        pairs.append((poses[-1], poses[0]))
    for i, (left, right) in enumerate(pairs, 1):
        a, b = ports[left["id"]], ports[right["id"]]
        where = f"{label} 接缝 {i} {left['id']} → {right['id']}"
        need("out" in a and "in" in b, where + " 缺少出入口或在末端后接件")
        ta, pa, na, ua = world(a, "out", left)
        tb, pb, nb, ub = world(b, "in", right)
        need(ta == tb, where + " 类型不同")
        gap = math.dist(pa, pb)
        need(gap <= DIST_CM + 1e-9, f"{where} 错位 {gap:.6f} cm")
        need(angle(na, [-x for x in nb]) <= ANGLE_DEG and angle(ua, ub) <= ANGLE_DEG,
             where + " 法向或上向错位")
    return len(pairs)


def check_sockets(part, ports, recipe, key):
    """验证原尺寸无旋转单件的模型端口与底心配方。"""
    need(recipe.get("entryType") == "module" and len(recipe["components"]) == 1,
         key + " 需要单件配方")
    obj = recipe["components"][0]
    sockets = recipe.get("sockets", {})
    need(set(sockets) == set(ports), key + " sockets 与 ports 名称不同")
    need(obj["kind"] == "asset_mesh" and not obj.get("mirrorX") and not obj.get("yawDegrees")
         and obj["positionCm"] == [0, 0, 0], key + " 需原尺寸、零偏航、底心为零的网格单件")
    size, center = (vector(obj[f], key) for f in ("sourceSizeCm", "sourceOriginCm"))
    need(math.dist(vector(obj["sizeCm"], key), size) <= DIST_CM, key + " 单件缩放异常")
    for field, value in (("sourceSizeCm", size), ("sourceOriginCm", center), ("assetPath", obj["assetPath"])):
        if field in part:
            need(part[field] == value, f"{key} 与源目录 {field} 不一致")
    offset = [center[0], center[1], center[2] - size[2]/2]
    for name, p in ports.items():
        s = sockets[name]
        label = key + "." + name
        port(s, "positionCm", label)
        expected = [x-y for x, y in zip(p["xyz"], offset)]
        need(math.dist(s["positionCm"], expected) <= DIST_CM + 1e-9, f"{label} 应为 {expected} cm")
        need(p["type"] == s["type"] and all(angle(p[k], s[k]) <= ANGLE_DEG for k in ("normal", "up")),
             label + " 类型或方向与源端口不同")


def catalog(path, folder=None):
    data = read(path)
    need(isinstance(data.get("id"), str) and data["id"].strip() and "version" in data,
         "目录缺少 ID 或版本")
    need(data.get("unit", "cm") == "cm", "目录须使用厘米")
    rows = data["parts"]
    entries = rows.items() if isinstance(rows, dict) else ((p["id"], p) for p in rows)
    ports, keys, masters = {}, set(), set()
    for key, p in entries:
        need(re.fullmatch(r"[A-Za-z0-9_-]+", key) and key.lower() not in keys, f"重复或非法母件键 {key}")
        keys.add(key.lower())
        need(p["master"] and p["master"].casefold() not in masters, key + " 母件名称重复或为空")
        masters.add(p["master"].casefold())
        ports[key] = {}
        for v in p["ports"]:
            name = v["id"]
            need(isinstance(name, str) and name and name not in ports[key], f"{key} 端口名称重复或为空")
            port(v, "xyz", key + "." + name)
            ports[key][name] = v
        if folder:
            check_sockets(p, ports[key], read(folder / (key.lower() + ".json")), key)
    need(ports, "无母件")
    joints, sequences, items, names = 0, 0, 0, set()
    for example in data.get("examples", []):
        name = example.get("id") or example.get("key")
        need(name and name not in names, f"示例 ID 为空或重复 {name}")
        names.add(name)
        if "placements" in example:
            joints += check_sequence(example, ports)
            sequences += 1
        elif "items" in example:
            need(example["items"], f"{name} 示例为空")
            for row in example["items"]:
                need(row["key"] in ports, "示例引用缺件 " + str(row["key"]))
                items += 1
        else:
            raise ValueError("未识别的示例结构")
    return dict(kit=data["id"], masters=len(ports), ports=sum(map(len, ports.values())),
                noPorts=[key for key, names in ports.items() if not names], sequences=sequences,
                observedJoints=joints, itemReferencesOnly=items, socketModules=len(keys) if folder else 0)

def check_entry(key, design, ids, meshes):
    """用现有编译器检查白盒、详细预览与实体，不下发 UE 指令。"""
    prefix = "library/" + key
    need(design.get("title") and design["components"], key + " 缺少标题或构件")
    need(design.get("entryType", "module") in ("module", "assembly"), key + " 条目类型错误")
    for c in design["components"]:
        identity = c["id"]
        need(identity == prefix or identity.startswith(prefix + "/"), key + " ID 不属于条目 " + identity)
        need(identity not in ids, key + " ID 重复 " + identity)
        ids.add(identity)
        need("kit" not in c and "refinement" not in c, key + " 不应预写实例归属")
        for field in ("assetPath", "materialPath"):
            if field in c:
                ref = c[field]
                need(re.fullmatch(r"/Game/AI_layout/[A-Za-z0-9_/]+(?:\.\w+)?", ref), key + " 资源路径错误")
                package = ref.split(".")[0]
                asset = ll.PROJECT / "Content" / (package[6:] + ".uasset")
                need(asset.is_file(), key + " 找不到 " + ref)
                if field == "assetPath":
                    meshes.add(package.casefold())
    for preview, detail in [(True, False), (True, True), (False, False)]:
        out = ll.compile_scene(design, preview=preview, detail=detail)["parts"]
        need(out, key + " 编译结果为空")
        need(not preview or not any(p.get("collidable") for p in out), key + " 预览出现碰撞")


def recipes(folder):
    series = folder.name
    need(re.fullmatch(kit_registry.KEY, series), "配方目录应按系列命名")
    ids, meshes = set(), set()
    paths = sorted(folder.glob("*.json"))
    need(paths, "目录中找不到配方")
    for path in paths:
        need(re.fullmatch(kit_registry.KEY, path.stem), "非法条目名 " + path.name)
        check_entry(series + "/" + path.stem, read(path), ids, meshes)
    return dict(series=series, entries=len(paths), componentRows=len(ids), uniqueAssetMeshPaths=len(meshes))


def packages(paths):
    """复用真实注册器。禁用、删除等操作只在本函数创建的临时目录进行。"""
    parent = ll.PROJECT / "Saved/Temp"
    parent.mkdir(parents=True, exist_ok=True)
    ordered, ids, meshes = [], set(), set()
    with tempfile.TemporaryDirectory(prefix="kit-test-", dir=parent) as temp:
        root = Path(temp)
        with patch.multiple(ll, ROOT=root, SCENE=root/"scene.json", COMMAND=root/"command.json",
                            RECEIPT=root/"receipt.json"):
            for path in paths:
                need(path.stat().st_size <= 2_000_000, "包超过 2 MB")
                archive = base64.b64encode(path.read_bytes()).decode("ascii")
                pkg = kit_registry.manage("inspect", archive=archive)
                name = pkg["id"]
                need(name not in ordered, name + " 重复传入")
                ordered.append(name)
                kit_registry.manage("install", archive=archive)
                before = kit_registry.registry()
                kit_registry.manage("install", archive=archive)
                need(before == kit_registry.registry(), name + " 重复安装改变注册表")
                for item in pkg["entries"]:
                    key = name + "/" + item
                    check_entry(key, before[name]["entries"][item], ids, meshes)
                    instance = unified_layout.library_design(key, [0, 0, 0], "kitqa")
                    ll.compile_scene(instance)
                kit_registry.manage("disable", name)
                need(not kit_registry.active(kit_registry.registry(), name), name + " 未停用")
                kit_registry.manage("enable", name)
                need(kit_registry.active(kit_registry.registry(), name), name + " 未恢复")
            for name in reversed(ordered):
                kit_registry.manage("remove", name)
            need(set(kit_registry.registry()) == {"builtin"}, "试装注册表有残留")
    return dict(isolated=True, installedAndRemoved=ordered, componentRows=len(ids), uniqueAssetMeshPaths=len(meshes))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    modes = cli.add_subparsers(dest="mode", required=True)
    cat = modes.add_parser("catalog", help="目录端口与有序示例，选配原尺寸单件配方交叉核对")
    cat.add_argument("file", type=Path)
    cat.add_argument("--recipes", type=Path)
    modes.add_parser("recipes", help="检查指定系列配方目录").add_argument("folder", type=Path)
    modes.add_parser("packages", help="按依赖顺序提供 ZIP，隔离试装").add_argument("files", type=Path, nargs="+")
    args = cli.parse_args()
    try:
        if args.mode == "catalog":
            result = catalog(args.file, args.recipes)
        elif args.mode == "recipes":
            result = recipes(args.folder)
        else:
            result = packages(args.files)
        print(json.dumps(dict(status="PASS", scope=args.mode, **result), ensure_ascii=False, indent=2))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, AttributeError, IndexError,
            ArithmeticError, zipfile.BadZipFile) as error:
        cli.exit(1, f"FAIL [{args.mode}] {error}\n")


if __name__ == "__main__":
    main()

