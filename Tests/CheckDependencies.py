"""由 UE Python commandlet 执行，列出包注册表的工程内软引用与硬引用。"""
from pathlib import Path
import json
import unreal as u

project = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()))
registry = u.AssetRegistryHelpers.get_asset_registry()
registry.search_all_assets(True)
options = u.AssetRegistryDependencyOptions(include_soft_package_references=True, include_hard_package_references=True)
deps = {}
for file in (project / "Content").rglob("*"):
    if file.suffix not in (".umap", ".uasset"):
        continue
    key = "/Game/" + file.relative_to(project / "Content").with_suffix("").as_posix()
    deps[key] = sorted(str(j) for j in registry.get_dependencies(key, options) or [] if str(j).startswith("/Game/"))
missing = sorted(set(j for values in deps.values() for j in values) - set(deps))
report = {"engine": u.SystemLibrary.get_engine_version(), "packages": len(deps), "missing": missing, "refs": deps}
(project / "Saved/DependencyCheck.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
if missing:
    raise RuntimeError(str(missing))
u.log("LAYOUT_DEPS_OK " + str(len(deps)))
