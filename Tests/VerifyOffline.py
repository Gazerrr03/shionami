"""不启动 UE，不触碰工作存档。检查独立包、构件编译、库引用、手工编辑和 MCP。"""
from collections import Counter
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch

project = Path(__file__).resolve().parents[1]
scripts = project / "Scripts/LevelControl"
sys.path.insert(0, str(scripts))
import unified_layout as layout
import live_layout as ll
import layout_edit
import placement_review


def check(condition, name):
    if not condition:
        raise AssertionError(name)


def load(path):
    return json.loads((project / path).read_text(encoding="utf-8-sig"))


def check_assets(values, seen):
    if isinstance(values, dict):
        for key, item in values.items():
            if isinstance(key, str) and key.startswith("/Game/"):
                check_assets(key, seen)
            check_assets(item, seen)
    elif isinstance(values, list):
        for value in values:
            check_assets(value, seen)
    elif isinstance(values, str) and values.startswith("/Game/"):
        package = values.split(".")[0]
        asset = project / "Content" / (package[6:] + ".uasset")
        check(asset.is_file(), f"缺少资源 {package}")
        seen.add(package)


def run():
    check(ll.ROOT == project / "Saved/LiveLayout/NewMap", "参数目录越界")
    check(load("LiveLayout59.uproject")["EngineAssociation"] == "5.9", "引擎版本")
    for file in (project / "Content").rglob("*"):
        if file.suffix in {".uasset", ".umap"}:
            with file.open("rb") as stream:
                check(stream.read(4) == bytes.fromhex("c1832a9e"), f"无效 UE 包或 LFS 占位 {file}")
        if file.name.startswith("BP_") and file.suffix == ".uasset":
            blob = file.read_bytes().replace(b"\\", b"/").lower()
            check(b"/saved/livelayout/" not in blob, "蓝图残留固定文件通道")
    for folder in ("Source", "Content/Python", "Scripts", "Tests", "ArtSource"):
        for file in (project / folder).rglob("*.py"):
            compile(file.read_text(encoding="utf-8-sig"), str(file), "exec")

    blank = {"components": []}
    tutorial = load("Examples/components.json")
    for design in (tutorial, load("Examples/lgg-rooms.json")):
        scene, incoming = layout.merge_design(blank, design)
        again, _ = layout.merge_design(scene, design)
        check(again == scene, "重复导入会改变内容")
        preview = ll.compile_scene({"components": incoming}, preview=True, detail=True)
        check(preview["parts"] and not any(x["collidable"] for x in preview["parts"]), "预览碰撞")
        check(ll.compile_scene(scene)["parts"], "空实体")
    try:
        ll.compile_scene({"components": [tutorial["components"][0]] * 2})
    except ValueError:
        pass
    else:
        raise AssertionError("未拦截重复 ID")

    catalog = layout.library_catalog()
    seen = set()
    check(len(catalog) > 0, "构建库为空")
    for entry in catalog:
        d = layout.library_design(entry["key"], [500, -100, 25], "smoke")
        data, incoming = layout.merge_design(blank, d)
        check(ll.compile_scene(data, preview=True, detail=True)["parts"], entry["key"])
        solid = ll.compile_scene(data)
        check_assets(solid, seen)
        check_assets(d, seen)
        check(solid["parts"] and incoming, entry["key"])

    placed, identity = layout_edit.make_candidate(blank, {}, {
        "action": "place", "kind": "ramp", "snapCm": 100, "positionCm": [155, -51, 40]})
    check(placed["components"][0]["positionCm"] == [200, -100, 40], "吸附")
    turned, _ = layout_edit.make_candidate(placed, {}, {
        "action": "rotate", "id": identity, "angleStep": 15, "yawDegrees": 44})
    check(turned["components"][0]["yawDegrees"] == 45, "角度吸附")
    removed, _ = layout_edit.make_candidate(turned, {}, {"action": "delete", "id": identity})
    restored, _ = layout_edit.make_candidate(removed, {}, {"action": "undo"})
    check(turned["components"] == restored["components"], "撤销删除")
    scratch = project / "Saved/Temp"
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as temp:
        path = Path(temp)
        ll.atomic(path / "scene.json", placed)
        ll.atomic(path / "placement-edits.json", {"version": 1, "moves": {
            identity: {"fromCm": [200, -100], "toCm": [300, -200]}}})
        plan = placement_review.planning_context(path)
        check(plan["scene"]["components"][0]["positionCm"] == [300, -200, 40], "手工移动")
        ll.atomic(path / "scene.json", tutorial)
        with patch.multiple(ll, ROOT=path, SCENE=path / "scene.json", COMMAND=path / "command.json",
                            RECEIPT=path / "receipt.json"):
            ll.atomic(ll.RECEIPT, {"requestId": "old"})
            try:
                ll.submit(placed, timeout=.01)
            except TimeoutError:
                pass
            else:
                raise AssertionError("接受了过期回执")
            check(ll.read_json(ll.SCENE, {}) == tutorial, "回执失败时覆盖正式数据")
    request = {"jsonrpc":"2.0", "id":1, "method":"tools/list"}
    proc = subprocess.run([sys.executable, "-B", str(scripts / "live_layout_mcp.py")],
                          input=(json.dumps(request) + "\n").encode(), cwd=project,
                          capture_output=True, check=True, timeout=15)
    tools = json.loads(proc.stdout)["result"]["tools"]
    check(any(t["name"] == "layout_planning" for t in tools), "MCP planning")
    return {"status": "PASS", "python": sys.version.split()[0], "kinds": len(ll.KINDS),
            "catalog": len(catalog), "catalogTypes": dict(Counter(x["entryType"] for x in catalog)),
            "catalogGroups": dict(Counter(x["key"].split("/")[0] for x in catalog)),
            "directLibraryAssets": len(seen), "mcpTools": len(tools),
            "checks": ["package headers", "Python syntax", "LGG + components", "stable IDs",
                       "preview collision", "library previews + solids", "asset paths", "snap",
                       "rotate", "delete + undo", "manual placement", "stale receipt", "MCP tools/list"]}


if __name__ == "__main__":
    print(json.dumps(run(), ensure_ascii=False, indent=2))
