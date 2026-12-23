"""把已经核验的本地构件库加入 Blender 5.3 独立版。仅保存本地偏好。"""
from pathlib import Path
import hashlib
import json
import bpy

ROOT = Path(__file__).resolve().parents[3]
LIBRARY = ROOT / "library"
FOLDER = LIBRARY / "kits/metro_facade"
ASSET = FOLDER / "metro_facade.blend"
NAME = "LiveLayout 59"


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify():
    if bpy.app.version[:2] != (5, 3):
        raise ValueError("需要 Blender 5.3")
    config = Path(bpy.utils.user_resource("CONFIG")).resolve()
    if config != Path(bpy.app.binary_path).resolve().parent / "portable/config" or config.drive.upper() != "E:":
        raise RuntimeError("只支持 E 盘独立版本")
    report = json.loads((FOLDER / "reopen.json").read_text(encoding="utf-8"))
    manifest = json.loads((ROOT / "ArtSource/CityEditor/FacadeMeshes.json").read_text(encoding="utf-8"))
    if not (report["ok"] and digest(ASSET) == report["libSHA256"] == manifest["sourceHash"]
            and digest(FOLDER / "catalog.json") == manifest["catalogHash"]):
        raise ValueError("源文件与 UE 发布版不一致")
    with bpy.data.libraries.load(str(ASSET), assets_only=True) as (src, dst):
        assets = set(src.objects)
    if len(assets) != 14 or assets != {x["master"] for x in manifest["assets"].values()}:
        raise ValueError("资产标记")
    cats = [line for line in (LIBRARY / "blender_assets.cats.txt").read_text(encoding="utf-8").splitlines()
            if ":现代临街立面/" in line]
    if len(cats) != 6:
        raise ValueError("资产目录")
    return dict(assets=len(assets), categories=len(cats))


def library():
    libs = bpy.context.preferences.filepaths.asset_libraries
    entry = None
    for lib in libs:
        if lib.name == NAME and (not lib.path or Path(lib.path).resolve() != LIBRARY):
            raise RuntimeError("已有同名资产库，保留本地设置")
        if lib.path and Path(lib.path).resolve() == LIBRARY:
            if entry is not None or lib.name != NAME or lib.is_project_defined or lib.use_remote_url:
                raise RuntimeError("此目录已经单独配置")
            entry = lib
    return entry


def register():
    result = verify()
    entry = library()
    # 5.3 独立版动态枚举不提供 APPEND_REUSE，链接模式让重复放置复用同一源网格。
    changed = not entry or entry.import_method != "LINK" or not entry.enabled
    if changed:
        if not entry:
            entry = bpy.context.preferences.filepaths.asset_libraries.new(name=NAME, directory=str(LIBRARY))
        entry.import_method = "LINK"
        entry.enabled = True
        if "FINISHED" not in bpy.ops.wm.save_userpref():
            raise RuntimeError("偏好保存失败")
    result.update(ok=True, saved=changed, linked=library().import_method == "LINK")
    print("LL59_LIB " + json.dumps(result))


if __name__ == "__main__":
    register()
