"""只安装 JSON 配方。ZIP 在内存中检查，不解压路径，不写内容目录。"""
import base64
import hashlib
import io
import json
import re
import zipfile

import layout_state as state
import live_layout as ll

BUILTIN = {"id": "builtin", "title": "内置建筑", "version": "1.0.0", "requires": {}, "enabled": True}
KEY = r"[a-z][a-z0-9_-]{0,39}"


def registry():
    return ll.read_json(ll.ROOT/"packages.json", {"builtin": dict(BUILTIN)})


def active(packages, name):
    pkg = packages.get(name)
    return bool(pkg and pkg["enabled"] and all(active(packages, dep) for dep in pkg["requires"]))


def packages():
    data = registry()
    return [{**{k: v for k, v in p.items() if k != "entries"}, "active": active(data, key)}
            for key, p in data.items()]


def check_package(encoded):
    raw = base64.b64decode(encoded, validate=True)
    if len(raw) > 2_000_000:
        raise ValueError("包超过 2 MB")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        infos = archive.infolist()
        names = {i.filename for i in infos}
        if (len(infos) != len(names) or not 2 <= len(names) <= 129 or "manifest.json" not in names
                or sum(i.file_size for i in infos) > 4_000_000):
            raise ValueError("包结构、重复路径或解压大小不合法")
        manifest = json.loads(archive.read("manifest.json"))
        key, version, requires = manifest["id"], manifest["version"], manifest["requires"]
        if (not re.fullmatch(KEY, key) or not re.fullmatch(r"\d+\.\d+\.\d+", version)
                or key == "builtin" or (ll.PROJECT/"Content/LevelControl/BuildLibrary"/key).exists()
                or manifest["engine"] != "5.9" or manifest["protocol"] != 1):
            raise ValueError("包 ID、版本、引擎或协议冲突")
        data = registry()
        if key in requires or not all(active(data, dep) and data[dep]["version"] == v for dep, v in requires.items()):
            raise ValueError("依赖版本缺失、已停用或循环引用")
        if names != {"manifest.json", *manifest["files"]}:
            raise ValueError("文件清单不一致")
        entries = {}
        for filename, checksum in manifest["files"].items():
            if not re.fullmatch("entries/"+KEY+r"\.json", filename):
                raise ValueError("仅支持 entries 下的 JSON 配方")
            content = archive.read(filename)
            if hashlib.sha256(content).hexdigest() != checksum:
                raise ValueError("校验摘要不匹配")
            design = json.loads(content)
            entry = filename[8:-5]
            if set(design)-{"title", "components", "entryType", "sockets"} or not design["components"]:
                raise ValueError("不支持的配方字段或空配方")
            for c in design["components"]:
                if not c["id"].startswith("library/"+key+"/"+entry) or "kit" in c or "refinement" in c:
                    raise ValueError("配方 ID 或归属无效")
                ll.vector(c["positionCm"], "构件位置")
                for field in ("assetPath", "materialPath"):
                    path = c.get(field)
                    if path and (not re.fullmatch(r"/Game/AI_layout/[A-Za-z0-9_/]+(?:\.\w+)?", path)
                                 or not (ll.PROJECT/"Content"/(path.split(".")[0][6:]+".uasset")).is_file()):
                        raise ValueError("引用资产不可用")
            ll.compile_scene(design)
            ll.compile_scene(design, preview=True, detail=True)
            entries[entry] = design
    result = dict(id=key, title=manifest["title"], version=version, requires=requires,
                  enabled=True, entries=entries, bytes=len(raw), checksum=hashlib.sha256(raw).hexdigest())
    state.digest(result)
    if key in data and data[key]["checksum"] != result["checksum"]:
        raise ValueError("同名库已安装，禁止覆盖锁定版本")
    return result


def references(name):
    hits = ["依赖包 "+p["id"] for p in packages() if name in p["requires"]]

    def visit(data, label):
        if isinstance(data, dict):
            if data.get("package") == name:
                hits.append(label)
            for k, v in data.items():
                visit(v, label+"/"+str(data.get("id", k)))
        elif isinstance(data, list):
            for v in data:
                visit(v, label)
    for filename in ("scene.json", "draft.json", "preview-scene.json", "batch-history.json", "placement-edits.json"):
        visit(ll.read_json(ll.ROOT/filename, {}), filename)
    return sorted(set(hits))


def manage(action, name=None, archive=None):
    with state.write_lock():
        data = registry()
        if action in ("inspect", "install"):
            pkg = check_package(archive)
            if action == "inspect":
                return {**pkg, "entries": list(pkg["entries"])}
            name = pkg["id"]
            data.setdefault(name, pkg)
        elif name not in data:
            raise ValueError("库不存在")
        elif action == "remove":
            hits = references(name)
            if name == "builtin" or hits:
                raise ValueError("不能移除内置库或在用库 "+", ".join(hits[:10]))
            del data[name]
        elif action in ("enable", "disable"):
            data[name]["enabled"] = action == "enable"
        else:
            raise ValueError("未知库操作")
        ll.atomic(ll.ROOT/"packages.json", data)
        return packages()


def catalog_designs():
    data = registry()
    if active(data, "builtin"):
        folder = ll.PROJECT/"Content/LevelControl/BuildLibrary"
        for path in sorted(folder.glob("*/*.json")):
            yield path.relative_to(folder).with_suffix("").as_posix(), ll.read_json(path, {}), data["builtin"]
    for key, pkg in data.items():
        if active(data, key):
            for entry, design in pkg.get("entries", {}).items():
                yield key+"/"+entry, design, pkg


def resolve(name):
    for key, design, pkg in catalog_designs():
        if key == name:
            return design, {"package": pkg["id"], "version": pkg["version"], "entry": key}
    raise ValueError("找不到可用构件 "+name)


def validate_change(before, after, data=None):
    """停用的已锁定构件允许继续重放，新引用必须从活动包解析。"""
    for field in ("kit", "refinement"):
        ref = after.get(field)
        if ref and ref != (before or {}).get(field):
            if data is None:
                data = registry()
            name = ref["package"]
            if not active(data, name) or data[name]["version"] != ref["version"]:
                raise ValueError("未安装或停用的库 "+name)
