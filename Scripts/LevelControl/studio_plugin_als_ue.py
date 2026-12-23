"""在两个隔离的内容插件中执行资源重定向与无重定向复验。"""
import json
import os
from pathlib import Path
import traceback
import unreal as u

here = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
expected = Path(os.environ["LL_ASSET_STAGE"]).resolve()
if (here != expected or here.drive.lower() != "e:" or here.parent.name != "LLPluginALS"
        or here.name not in ("Repack", "Verify") or (here / "Content/AdvancedLocomotionV4").exists()):
    raise RuntimeError("只在本次准备的独立空白宿主中运行")

report = {"engine": u.SystemLibrary.get_engine_version(), "objects": {}, "missing": {}}
target = "/LiveLayout/ALS4/"
old = "/Game/AdvancedLocomotionV4/"


def main():
    registry = u.AssetRegistryHelpers.get_asset_registry()
    registry.search_all_assets(True)
    registry.wait_for_completion()
    entries = registry.get_assets_by_path(target.rstrip("/"), recursive=True)
    all_paths = {str(a.package_name): a for a in entries}
    options = u.AssetRegistryDependencyOptions(include_soft_package_references=True,
                                                include_hard_package_references=True)
    pending = set(json.loads((here / "Saved/keys.json").read_text(encoding="utf8")))
    report["inputs"] = sorted(pending)
    selected = set()
    # 只取角色运行真正依赖的包，包含骨架、镜像、材质、物理和动画通知依赖。
    while pending:
        path = pending.pop()
        if path in selected:
            continue
        if path not in all_paths:
            raise RuntimeError("缺少 " + path)
        selected.add(path)
        for dep in registry.get_dependencies(path, options) or ():
            name = str(dep)
            if here.name == "Repack" and name.startswith(old):
                name = name.replace(old, target, 1)
            if name.startswith(target):
                pending.add(name)
            elif name.startswith("/Game/") or name.startswith("/Script/ST"):
                report["missing"].setdefault(path, []).append(name)
    if report["missing"]:
        raise RuntimeError("仍有宿主资产引用")
    if here.name == "Verify" and set(all_paths) != selected:
        raise RuntimeError("运行包有多余或过期资产 " + str(set(all_paths) - selected))
    objects = {path: all_paths[path].get_asset() for path in sorted(selected)}
    rig = objects[target + "CharacterAssets/MannequinSkeleton/ALS_Mannequin_Skeleton"]
    for path, asset in objects.items():
        if not asset or not asset.get_path_name().startswith(target):
            raise RuntimeError("无法加载 " + path)
        if isinstance(asset, u.AnimSequence) and asset.get_editor_property("skeleton") != rig:
            raise RuntimeError("动作不匹配 " + path)
        if isinstance(asset, u.Blueprint) and not u.BlueprintEditorLibrary.compile_blueprint(asset):
            raise RuntimeError("不能编译 " + path)
        report["objects"][path] = asset.get_class().get_name()
        if here.name == "Repack" and not u.EditorAssetLibrary.save_loaded_asset(asset, False):
            raise RuntimeError("写入失败 " + path)
    report["status"] = "DONE"


try:
    main()
except Exception:
    report["error"] = traceback.format_exc()
    raise
finally:
    (here / "Saved/result.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
