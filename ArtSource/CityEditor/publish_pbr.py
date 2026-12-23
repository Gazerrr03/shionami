"""把已回读的 UE 5.9 城市材质与立面构件发布到主工程。默认只核对，不接触地图、场景和指令。"""
import argparse
import hashlib
import json
from pathlib import Path
from archive_instancing import ROOT, OLD, CURRENT, GALLERY, ART, MASTER, atomic, digest, read

SOURCE = Path(__file__).resolve().parent
BACKUP = ROOT / "Saved/CityEditor/PrePBR"
REPORT = GALLERY / "CityEditor/PBRRelease.json"
TILES = "alloy ash base blue bronze carbon fog grout linen mist onyx red sand slate smoke steel".split()
SURFACES = "Asphalt Exterior Ochre Patch Red Sidewalk Wall White Yellow".split()
MODULES = ("wall_100 wall_200 wall_400 ribbon_400 tall_400 grid_400 curtain_400 shop_400 "
           "door_200 pier_100 round_r200 chamfer_200 turn_45 end_50").split()
RAIN = "/Game/" + ART + "Materials/"
ED = "/Game/AI_layout/CityEditor/"
EXISTING = {RAIN + "MI_Rain_" + name for name in SURFACES + ["Tile_ar_" + t for t in TILES]}
EXISTING |= {RAIN + "M_Rain_Guard", RAIN + "M_Rain_Glazing", "/Game/AI_layout/City/MI_City_Surface",
             "/Game/AI_layout/City/M_City_Glass"}
NEW = {ED + name for name in
       "MI_CE_Facade MI_CE_Surface M_CE_Glass M_CE_Light T_CE_Concrete_ORM T_CE_CityTrim_ORM".split()}


def require(value, msg):
    if not value:
        raise ValueError(msg)


def to_file(key):
    require(key.startswith("/Game/") and ".." not in key and "\\" not in key and ":" not in key, key)
    return key[6:] + ".uasset"


def sha(data):
    return hashlib.sha256(data).hexdigest() if data is not None else None


def stable_parts(path):
    rows = read(path)["components"]
    stable = {r["id"]: r for r in rows}
    require(len(rows) == len(stable) == 592, path)
    return stable


def plan(qa, run):
    qa_root = ROOT.parent if ROOT.parent.name == "QA" else ROOT.parent / "LiveLayout59_Local/QA"
    require(qa.drive.upper() == "E:" and qa.parent == qa_root and
            qa.name.startswith("LL59_CityEditor_") and qa != ROOT, qa)
    require(run.startswith("CEPlay") and run[6:].isdigit(), run)
    checks = qa / "Saved/CityEditor"
    logs = qa / "Saved/Logs" / (run + ".log")
    log = logs.read_text(encoding="utf-8", errors="replace")
    require("LogExit: Exiting" in log and all(msg not in log for msg in
            ("LogPython: Error", "LogMaterial: Warning", "Failed to compile", "Ensure condition failed",
             "LogWindows: Error", "Default Material", "CITY_BUILDING_TRIAL")), logs)
    first, after, palette = [read(checks / "Finishes" / (name+".json"))
                             for name in ("PBRBefore", "PBRAfter", "Palette")]
    fb = read(checks / "Facade/Check.json")
    info = read(SOURCE / "FacadeMeshes.json")
    require(all(x["ok"] and x["engine"] == after["engine"] for x in (first, after, palette, fb)) and
            after["engine"].startswith("5.9."), "UE 回读")
    require(palette["roles"] == 14 and palette["sha256"] == digest(ROOT / "Content/Python/city_finishes.py"),
            "材质角色")
    require(set(after["plannedExisting"]) == EXISTING and set(after["changed"]) == EXISTING | NEW and
            set(after["protected"]) == set(after["unchanged"]) and len(after["protected"]) == 11 and
            len(after["textures"]) == 20 and after["layerCount"] == 47, "PBR 清单")
    require(fb["manifestHash"] == digest(SOURCE / "FacadeMeshes.json") and
            info["sourceHash"] == digest(ROOT / "library/kits/metro_facade/metro_facade.blend") and
            info["catalogHash"] == digest(ROOT / "library/kits/metro_facade/catalog.json"), "Blender 输入")
    require(fb["meshes"] == 14 and fb["triangles"] == 2864 and fb["convexCount"] == 228
            and set(fb["assets"]) == set(info["assets"]) == set(MODULES), "立面构件")
    restore = read(checks / run / "Restored.json")
    reopened = read(checks / run / "ReopenAll.json")
    require(reopened["ok"] and reopened["instances"] == 1213 and len(reopened["assemblies"]) == 5, "重开回读")
    require(restore["ok"] and restore["parts"] == restore["solids"] == 592 and not restore["preview"]
            and restore["instances"] == restore["trial"] == 0, "试装清理")
    live = qa / "Saved/LiveLayout/NewMap"
    for kind in ("command", "receipt", "asset-material-result"):
        require(read(live / (kind + ".json"))["requestId"] == restore["requestId"], kind)
    recipe = ROOT / "Examples/RainCrossing.json"
    require(stable_parts(live / "scene.json") == stable_parts(recipe), "原街区恢复")
    docs = {p: (BACKUP / p.relative_to(ROOT)).read_bytes() for p in (OLD, CURRENT)}
    index = json.loads(docs[OLD])["packageHashes"]
    published = json.loads(docs[CURRENT])["hashes"]
    require(digest(recipe) == json.loads(docs[OLD])["recipeHash"] and len(index) == 566, "基础清单")
    evidence = dict(engine=after["engine"], recipeSHA256=digest(recipe), requestId=restore["requestId"],
                    restoredParts=restore["parts"], originalPackageCount=len(index),
                    sourceBlend=info["sourceHash"], catalog=info["catalogHash"], manifest=fb["manifestHash"],
                    palette=palette["sha256"], roles=palette["roles"], layers=after["layerCount"],
                    textures=len(after["textures"]), modules=len(MODULES), triangles=fb["triangles"],
                    collisionHulls=fb["convexCount"], previous={}, protected={}, packageHashes={})
    inputs = {}
    for key, h in after["hashes"].items():
        rel = to_file(key)
        require(h == digest(qa / "Content" / rel), rel)
        if key in after["protected"]:
            require(h == first["hashes"][key] == digest(ROOT / "Content" / rel), rel)
            evidence["protected"][rel] = h
        else:
            require(key in EXISTING | NEW, rel)
            inputs[rel] = h
    require(MASTER in evidence["protected"] and len(inputs) == 35, "材质范围")
    for name in MODULES:
        m = fb["assets"][name]
        row = info["assets"][name]
        key = ED + "Modules/SM_CE_" + name
        require(m["assetPath"] == row["assetPath"] == key + ".SM_CE_" + name
                and m["renderDataChecked"] and m["customCollision"] and m["fullUV"]
                and m["sourceHash"] == row["sha256"] == digest(SOURCE / "FBX/MetroFacade" / ("SM_CE_" + name + ".fbx")),
                name)
        rel = to_file(key)
        inputs[rel] = digest(qa / "Content" / rel)
    for expected in ("SM_CityEditor_Quarter", "SM_CityEditor_Wedge"):
        rel = to_file(ED + expected)
        require(digest(ROOT / "Content" / rel) == digest(qa / "Content" / rel), rel)
        evidence["protected"][rel] = digest(ROOT / "Content" / rel)
    for rel, old in index.items():
        if rel not in inputs:
            require(digest(ROOT / "Content" / rel) == old, rel)
    for key in sorted(EXISTING):
        rel = to_file(key)
        old = digest(BACKUP / "Content" / rel)
        require(old == first["hashes"][key] == index[rel] and old != inputs[rel], rel)
        evidence["previous"][rel] = old
        for path in docs:
            if path == CURRENT:
                if not rel.startswith(ART):
                    continue
                require(published[rel[len(ART):]] == old, rel)
            require(docs[path].count(old.encode()) == 1, rel)
            docs[path] = docs[path].replace(old.encode(), inputs[rel].encode())
    evidence["packageHashes"] = dict(sorted(inputs.items()))
    changes = []
    def stage(path, data, expected):
        require(path.resolve() == path and path.is_relative_to(ROOT), path)
        was = path.read_bytes() if path.exists() else None
        if was == data:
            return
        require(sha(was) == expected, "本地文件有额外改动，停止发布 " + str(path))
        changes.append((path, was, data))
    for rel, h in sorted(inputs.items()):
        data = (qa / "Content" / rel).read_bytes()
        require(sha(data) == h, rel)
        stage(ROOT / "Content" / rel, data, evidence["previous"].get(rel))
    for path, data in docs.items():
        stage(path, data, digest(BACKUP / path.relative_to(ROOT)))
    stage(REPORT, (json.dumps(evidence, indent=2, ensure_ascii=False) + "\n").encode(), None)
    return changes


def publish(changes):
    done = []
    try:
        for path, was, data in changes:
            require((path.read_bytes() if path.exists() else None) == was, path)
            atomic(path, data)
            done.append((path, was, data))
            require(digest(path) == sha(data), path)
    except BaseException:
        for path, was, data in reversed(done):
            if path.is_file() and digest(path) == sha(data):
                if was is not None:
                    atomic(path, was)
                else:
                    path.unlink()
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("qa", type=Path)
    parser.add_argument("run")
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    changes = plan(args.qa.resolve(), args.run)
    print("Reviewed 29 existing and 20 new packages. Pending files including manifests:", len(changes))
    if args.publish and changes:
        publish(changes)
        require(not plan(args.qa.resolve(), args.run), "发布复核")
        print("Published and read back all packages.")
