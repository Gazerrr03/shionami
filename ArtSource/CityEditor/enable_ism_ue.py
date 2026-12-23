"""在独立编辑器副本启用 ISM 材质排列。只改三个母材质的使用标记及墙面实例的编译缓存。"""
from pathlib import Path
import json
import os
import traceback

import unreal as u

PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
assert PROJECT.drive == "E:" and PROJECT.name.startswith("LL59_CityEditor_")
assert os.environ.get("LL_CITY_QA") == str(PROJECT)
REPORT = PROJECT / "Saved/CityEditor/Finishes/Instancing.json"
MASTER = "/Game/SenseiMaterials/Materials/M_BlendMaster"
BASE = "/Game/AI_layout/RainCrossing/Materials/"
PROPERTY = "used_with_instanced_static_meshes"
ME = u.MaterialEditingLibrary
EA = u.EditorAssetLibrary


def run(report):
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    items = {}
    report["materials"] = items
    masters = (MASTER, BASE+"M_Rain_Glazing", BASE+"M_Rain_Lumina")
    for path in masters:
        mat = EA.load_asset(path)
        assert isinstance(mat, u.Material)
        row = items[path] = dict(before=bool(mat.get_editor_property(PROPERTY)))
        if not row["before"]:
            mat.set_editor_property(PROPERTY, True)
            ME.recompile_material(mat)
            assert EA.save_loaded_asset(mat, False), path
        row["after"] = bool(mat.get_editor_property(PROPERTY))
        assert row["after"]
    wall = EA.load_asset(BASE+"MI_Rain_Wall")
    assert wall.get_base_material().get_path_name().split(".")[0] == MASTER
    if not items[MASTER]["before"]:
        ME.update_material_instance(wall)
        assert EA.save_loaded_asset(wall, False)
    report["parent"] = wall.get_base_material().get_path_name()
    report["ok"] = True


report = dict(ok=False)
try:
    run(report)
except Exception:
    report["error"] = traceback.format_exc()
    u.log_error(report["error"])
finally:
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
