"""写实构件的技术初审。读取本地源图、发布清单和历史 UE 回读，不把初审当成美术放行。"""

from collections import Counter
from functools import lru_cache
from hashlib import file_digest, sha256
import json
from pathlib import Path
import re
import struct

from .project import ROOT, encode


LIB = ROOT / "library/kits"
ART = ROOT / "ArtSource"
PROOF = ROOT / "Docs/Validation/CityEditor"
MASTER = ROOT / "Content/SenseiMaterials/Materials/M_BlendMaster.uasset"
POLICY = "city-pbr-2"
RULES = ROOT / "design/CityAssets"
CHANNELS = {"BC", "N", "ORM"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


@lru_cache(maxsize=4096)
def digest(path, size, timestamp, changed):
    with path.open("rb") as f:
        return file_digest(f, "sha256").hexdigest()


def sha(path):
    require(path.resolve().is_relative_to(ROOT), "证据超出本工程")
    s = path.stat()
    return digest(path, s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def package(ref):
    require(ref.startswith("/Game/") and ".." not in ref, "无效的 UE 资源引用")
    return ROOT / "Content" / (ref[6:].split(".")[0] + ".uasset")


def read(path):
    return json.loads(path.read_bytes())


def check_file(path, expected):
    require(sha(path) == expected, f"{path.name} 与验收摘要不符，须重新验证当前版本。")


def png(path, dims, expected):
    check_file(path, expected)
    with path.open("rb") as stream:
        h = stream.read(26)
    require(h[:8] == b"\x89PNG\r\n\x1a\n" and list(struct.unpack(">II", h[16:24])) == dims,
            path.name + " 图幅或文件格式不符")


class Screening:
    def __init__(self):
        self.cache = {}

    def doc(self, path):
        if path not in self.cache:
            self.cache[path] = read(path)
        return self.cache[path]

    def metro(self, name, row):
        release = PROOF / "V2/Marso.json"
        trial = PROOF / "V2/MarsoPIE.json"
        reopen = LIB / "metro_facade/reopen.json"
        src = ART / "CityEditor"
        manifest = self.doc(src / "FacadeMeshes.json")["assets"][name]
        report, play, source = map(self.doc, [release, trial, reopen])
        module = report["modules"][name]
        maps = self.doc(src / "Marso" / name / "maps.json")
        require(report["scope"] == "published" and report["engine"].startswith("5.9.")
                and report["switch"]["marsoUV"] == 1 and source["ok"], "需要匹配的 UV1 发布与重开报告")
        require(maps == module["source"] and maps["id"] == name and set(maps["sha256"]) == CHANNELS
                and maps["normal"] == "DirectX" and maps["orm"][1:] == ["roughness", "metallic"]
                and maps["orm"][0] in ("white", "ao", "bakedAO"), "通道、法线方向或贴图版本不一致")
        require([module["mesh"].split(".")[0]] == row["meshes"] and manifest["assetPath"] == module["mesh"]
                and manifest["triangles"] == module["triangles"], "母件与 UE 回读不一致")
        check_file(src / "FBX/MetroFacade" / (manifest["name"] + ".fbx"), manifest["sha256"])
        check_file(src / "MarsoUV" / (name + ".json"), manifest["marso"]["sourceHash"])
        require({p.rsplit("_", 1)[-1] for p in module["used"]} == CHANNELS, "材质贴图绑定不完整")
        for tag, expected in maps["sha256"].items():
            png(src / "Marso" / name / (tag + ".png"), maps["size"], expected)
        for ref in [module["path"], module["mesh"], *module["used"]]:
            path = package(ref)
            check_file(path, report["files"][path.relative_to(ROOT).as_posix()])
        panels = self.doc(PROOF / "V5/Panels.json")
        check_file(MASTER, panels["files"][MASTER.relative_to(ROOT).as_posix()])
        surface = source["surfaces"][name]
        require(surface["ratio"] < 1.003 and max(module["maxStretch"]) < 1.001
                and max(module["maxError"]) < 1e-6 and source["pbr"]["minTangentDot"] > .99,
                "UV 方向比、渲染回读或切线超差")
        require(play["ok"] and play["verified"] and play["requestId"]
                and {i["dynamic"] for i in play["instances"] if i["key"] == name
                     and i["material"] == module["path"].split(".")[1]} == {True, False},
                "原色与换色实例回读不完整")
        glass = ROOT / "Content/AI_layout/CityEditor/M_CE_Glass.uasset"
        return [module, surface, sha(MASTER), sha(glass), sha(reopen), sha(trial),
                sha(ROOT / "Content/AI_layout/CityEditor/M_CE_Light.uasset")]

    def aurelle(self, name, row):
        kit = LIB / "aurelle"
        au = ART / "Aurelle"
        pbr = kit / "proof/materials/PBR.json"
        uv = kit / "proof/materials/UV.json"
        ue = kit / "UE.json"
        pie = kit / "proof/PIE.json"
        catalog = self.doc(kit / "catalog.json")["parts"]
        key = next(k for k in catalog if k.lower() == name)
        part = catalog[key]
        archive, check, run = map(self.doc, (pbr, ue, pie))
        mesh = check["meshes"][key]
        metrics = self.doc(uv)[key]
        require(archive["ok"] and check["ok"] and check["version"].startswith("5.9.") and run["ok"]
                and run["apply"]["executors"] == run["preview"]["executors"] == 1, "缺少有效的 UE 验收记录")
        require(mesh["sha256"] == part["sha256"] and mesh["fullUV"] and mesh["uv0"]
                and mesh["slots"] == part["slots"] == metrics["slots"]
                and metrics["triangles"] == mesh["triangles"][0]
                and set(metrics["uv"]) == set(mesh["slots"]), "FBX、槽序或逐面 UV 记录不符")
        check_file(au / "FBX" / (part["master"].replace("AU_", "SM_AU_", 1) + ".fbx"), part["sha256"])
        deps = [mesh, metrics, sha(MASTER), sha(ue), sha(pie), sha(pbr), sha(package(row["meshes"][0]))]
        for slot, sample in metrics["uv"].items():
            require(0 < sample["minPxM"] <= sample["maxPxM"] and sample["maxEdgeRatio"] > 0, "无效纹素密度")
            family = "Glass" if slot == "AU_Parallax" else slot.removeprefix("AU_")
            if family in ("Brick", "Slate", "Stone"):
                standard = 2048 / (4 * 3.6) ** .5
                require(max(abs(sample[k] - standard) for k in ("minPxM", "maxPxM")) < .1
                        and sample["maxEdgeRatio"] < 1.112, "砖石瓦密度或方向比超出星仪契约")
            info = archive["materials"][family]
            mat = "/Game/AI_layout/Aurelle/Materials/" + info["material"]
            used = {ref.split(".")[0] for ref in check["materials"][mat + "." + info["material"]]}
            deps.append(sha(package(mat)))
            for tag in sorted(CHANNELS):
                stem = f"T_AU_{family}_{tag}"
                ref = "/Game/AI_layout/Aurelle/Textures/" + stem
                png(au / "Textures" / (stem + ".png"), [info["width"]] * 2, info["channels"][tag]["sha256"])
                compression = {"BC":"TC_BC7", "N":"TC_NORMALMAP", "ORM":"TC_MASKS"}[tag]
                require(check["textures"][ref] == [info["width"], compression, tag == "BC"]
                        and ref in used, f"{stem} 颜色空间、压缩或槽位不符")
                deps.append(sha(package(ref)))
        require(row["meshes"][0].split("/")[-1] in run["apply"]["meshes"], "缺少当前母件")
        return deps

    def street(self, name, row):
        folder = PROOF / "V4/Models"
        ledger = folder / "AssetLedger.json"
        ue = folder / "UE_check.json"
        check = self.doc(ue)
        obj = next(r for r in self.doc(ledger)["assets"] if r["key"] == name)
        uv = obj["uv"]
        src = ART / "StreetPropsV4/Marso" / name
        spec = self.doc(src / "maps.json")
        require(check["ok"] and spec["baseColor"] == "sRGB" and spec["normal"] == "DirectX"
                and spec["orm"] == ["bakedAO", "roughness", "metallic"], "核对基色、切线法线与 ORM")
        material = check["materials"][name]
        require(material["parent"].endswith("/M_BlendMaster.M_BlendMaster")
                and set(material["textures"]) == CHANNELS and material["UV"] == 1, "需核对父材质、贴图和 UV 通道")
        for ch in CHANNELS:
            png(src / (ch + ".png"), spec["size"], spec["maps"][ch])
        metrics = self.doc(folder / "ReleaseUV" / (name + ".json"))
        require(uv["nativeAccepted"] and metrics["passed"] and metrics["outside_tile_triangles"] == 0
                and not metrics["overlap"]["conflict"] and metrics["padding"]["passed"], "UV 需复验")
        deps = [uv, spec, metrics, material, sha(MASTER)]
        for ref in row["meshes"]:
            key = ref.split("/")[-1].removeprefix("SM_SP4_")
            mesh = check["meshes"][key]
            require(mesh["fullUV"] and mesh["assetPath"].split(".")[0] == ref, "网格不匹配")
            check_file(ART / "StreetPropsV4/FBX" / (ref.split("/")[-1] + ".fbx"), mesh["sha256"])
            deps.extend(sha(package(r)) for r in mesh["materials"])
        deps.extend(sha(package(r)) for r in material["textures"].values())
        return deps

    def garden(self, name, row):
        src = ART / "GardenWuchang"
        ue = LIB / "garden_wuchang/ue_check.json"
        manifest = src / "manifest.json"
        data = self.doc(manifest)
        check = self.doc(ue)
        part = data["parts"][name]
        mesh = check["meshes"][name]
        require(check["ok"] and part["slots"] == mesh["slots"] and part["sha256"] == mesh["sha256"]
                and mesh["fullUV"] and mesh["uv0"], "当前网格与 UE 槽位或 UV 回读不匹配")
        check_file(src / "FBX" / (part["mesh"] + ".fbx"), part["sha256"])
        pie = self.doc(LIB / "garden_wuchang/review/PIE.json")
        require(pie["ok"] and pie["engine"].startswith("5.9.") and part["triangles"] == mesh["triangles"][0]
                and mesh["errorCm"] < .01 and [part["assetPath"].split(".")[0]] == row["meshes"]
                and any(pie[f"preview{i}"]["executors"] == pie[f"apply{i}"]["executors"] == 1
                        and part["mesh"] in pie[f"apply{i}"]["meshes"] for i in (0, 1)), "需复验当前网格")
        deps = [mesh, sha(MASTER)]
        textures = set()
        complete = True
        for slot in mesh["slots"]:
            mat = data["materials"][slot]
            deps.extend([mat, sha(package(check["materials"][slot]))])
            if mat["type"] == "glass":
                continue
            for field, role in [("base", "BC"), ("normal", "N"), ("mask", "ORM")]:
                key = mat[field]
                tex = data["textures"][key]
                dims, compression, srgb = check["textures"][key]
                require(tex["role"] == role and dims == tex["size"] and srgb == (role == "BC")
                        and compression == {"BC":"TC_BC7","N":"TC_NORMALMAP","ORM":"TC_MASKS"}[role],
                        "贴图设置无效")
                png(src / "Textures" / (key + ".png"), dims, tex["sha256"])
                if min(dims) <= 8:
                    complete = False
                if key not in textures:
                    deps.extend([tex, sha(package("/Game/AI_layout/GardenWuchang/Textures/" + key))])
                    textures.add(key)
        require(complete and textures, "材质需复验")
        return deps

    def hudson(self, name, row):
        """纽约街景逐槽核对 FBX、UE 重开回读和实际发布包。只绑定本单件使用的依赖。"""
        kit = LIB / "hudson"
        src = ART / "Hudson"
        info = self.doc(kit / "ue_check.json")
        part = self.doc(kit / "catalog.json")["parts"][name]
        channels = self.doc(src / "UETextures/channels.json")
        mesh = info["meshes"][name]
        base = "/Game/AI_layout/Hudson/"
        ref = base + "Meshes/" + part["master"]
        require(info["ok"] is True and info["stage"] == "check" and str(info["engine"]).startswith("5.9.")
                and re.fullmatch(r"SM_HD_[A-Za-z0-9_]+", part["master"])
                and row["master"] == part["master"] and part["recipe"] == row["key"]
                and mesh["assetPath"] == ref and row["meshes"] == [ref] and mesh["sha256"] == part["sha256"],
                "缺少匹配的纽约街景发布记录")
        require(mesh["fullUV"] and mesh["uv0"] and 0 <= mesh["errorCm"] < .1
                and mesh["ucx"] == part["ucx"] and bool(mesh["ucx"]) == row["collision"]
                and mesh["triangles"][0] > 0 and part["triangles"] > 0
                and abs(mesh["triangles"][0] - part["triangles"]) <= max(2, part["triangles"] * .01)
                and mesh["slots"] and sorted(mesh["slots"]) == sorted(part["slots"])
                and mesh["materials"] == [base + "Materials/" + slot for slot in mesh["slots"]],
                "尺寸、槽序、材质绑定或 UV 无效")
        for field in ("sourceSizeCm", "sourceOriginCm"):
            require(len(part[field]) == len(mesh[field]) == 3
                    and all(abs(a-b) < .1 for a, b in zip(part[field], mesh[field])), "尺寸与原点不符")
        check_file(src / "Publish/FBX" / (part["master"] + ".fbx"), part["sha256"])
        deps = [mesh]

        def published(path):
            file = package(path)
            expected = info["files"][file.relative_to(ROOT).as_posix()]
            check_file(file, expected)
            deps.append(expected)

        published(ref)
        formats = {"BC": ("sRGB", "TC_BC7"), "N": ("DirectX", "TC_NORMALMAP"),
                   "ORM": ("Occlusion,Roughness,Metallic", "TC_MASKS")}
        opaque = False
        for slot, path in zip(mesh["slots"], mesh["materials"]):
            published(path)
            mat = info["materials"][path]
            deps.append(mat)
            if slot == "M_HD_CylinderGlass":
                glass = "/Game/AI_layout/RainCrossing/Materials/M_Rain_Glazing"
                require(mat["type"] == "glass" and mat["parent"] == glass, "玻璃父材质不符")
                deps.append(sha(package(glass)))
                continue
            if slot == "M_HD_Opal":
                require(mat["type"] == "glow", "灯罩材质不符")
                continue
            require(re.fullmatch(r"MI_HD_[A-Za-z0-9_]+", slot) and mat["type"] == "pbr"
                    and mat["parent"] == "/Game/SenseiMaterials/Materials/M_BlendMaster",
                    "不透明材质或父材质不符")
            prefix = "T_HD_" + slot.removeprefix("MI_HD_") + "_"
            expected = [base + "Textures/" + prefix + tag for tag in sorted(CHANNELS)]
            require(sorted(mat["textures"]) == expected, "材质贴图绑定不完整")
            dimensions = channels[prefix + "BC"]["size"]
            require(len(dimensions) == 2 and min(dimensions) >= 2048, "贴图尺寸无效")
            for tag, texture in zip(sorted(CHANNELS), expected):
                published(texture)
                key = prefix + tag
                source = src / "UETextures" / (key + ".png")
                spec = channels[key]
                loaded = info["textures"][texture]
                layout, compression = formats[tag]
                require(spec["source"] == source.relative_to(ROOT).as_posix() and spec["size"] == dimensions
                        and spec["role"] == tag and spec["layout"] == layout
                        and all(loaded[k] == spec[k] for k in ("role", "layout", "size", "source", "sha256"))
                        and loaded["compression"] == compression and loaded["srgb"] is (tag == "BC"),
                        "贴图通道、尺寸或颜色空间不符")
                png(source, dimensions, spec["sha256"])
                deps.append(loaded)
            opaque = True
        require(opaque, "须含已验证的写实表面")
        return deps + [sha(MASTER)]

    def inspect(self, row):
        fn = {"metro_facade": self.metro, "aurelle": self.aurelle, "street_props_v4": self.street,
              "garden": self.garden, "wuchang": self.garden, "hudson": self.hudson}.get(row["source"])
        if not fn or row.get("missing") or not row["meshes"]:
            return None
        try:
            return fn(row["key"].split("/")[-1], row)
        except (OSError, KeyError, ValueError, IndexError, TypeError, StopIteration, struct.error):
            return None


def screen(rows):
    """归档只保存版本与结论。排除键优先于版本审核和本地进度。"""
    review = Screening()
    excluded = read(RULES / "excluded.json")
    decisions = read(RULES / "review.json")
    blocked_meshes = {m for r in rows if r["key"] in excluded for m in r["meshes"]}
    for row in rows:
        key = row["key"]
        if row["type"] not in ("母件", "单件"):
            row["pbr"] = {"state": "仅引用"}
            continue
        deps = review.inspect(row)
        version = sha256(encode([POLICY, row["fingerprint"], deps]).encode()).hexdigest()[:24]
        row["fingerprint"] = version
        if key in excluded or blocked_meshes.intersection(row["meshes"]):
            state = "已排除"
        elif decisions["declined"].get(key) == version:
            state = "未通过"
        elif deps and decisions["accepted"].get(key) == version:
            state = "已入库"
        else:
            state = "待复核"
        row["pbr"] = {"state": state, "ready": bool(deps) and state in ("已入库", "待复核")}
    return dict(Counter(r["pbr"]["state"] for r in rows))
