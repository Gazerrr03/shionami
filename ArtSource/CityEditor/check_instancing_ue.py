"""只读提取建筑实例化前后材质的参数、依赖、表达式数与使用标志。必须指向隔离副本。"""
from pathlib import Path
import hashlib
import json
import os
import traceback

import unreal as u

PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
assert PROJECT.drive.upper() == 'E:' and PROJECT.name.startswith('LL59_CityEditor_')
assert os.environ['LL_CITY_QA'] == str(PROJECT)
OUT = PROJECT / 'Saved/CityEditor/Finishes'
LABEL = os.environ['LL_CITY_MATERIALS']
assert LABEL in ('Before', 'After')
MASTER = '/Game/SenseiMaterials/Materials/M_BlendMaster'
BASE = '/Game/AI_layout/RainCrossing/Materials/'
ME = u.MaterialEditingLibrary
registry = u.AssetRegistryHelpers.get_asset_registry()


def parameter_value(mat, kind, param, instance):
    prefix = 'get_material_instance_' if instance else 'get_material_default_'
    sample = getattr(ME, prefix + kind + '_parameter_value')(mat, param)
    if kind == 'vector':
        return [sample.r, sample.g, sample.b, sample.a]
    if kind == 'texture':
        return sample.get_path_name() if sample else None
    return sample


def describe(path):
    rel = path.removeprefix('/Game/')+'.uasset'
    sha = hashlib.sha256((PROJECT/'Content'/rel).read_bytes()).hexdigest()
    mat = u.EditorAssetLibrary.load_asset(path)
    instance = isinstance(mat, u.MaterialInstanceConstant)
    assert isinstance(mat, u.Material) or instance
    root = mat.get_base_material() if instance else mat
    base = root.get_path_name().split('.')[0]
    assert base == (MASTER if instance else path)
    parameters = {}
    for kind in ('scalar', 'vector', 'texture', 'static_switch'):
        names = getattr(ME, 'get_'+kind+'_parameter_names')(mat)
        parameters[kind] = {str(n): parameter_value(mat, kind, n, instance) for n in names}
    payload = dict(parameters=parameters, parent=base, blend=str(root.get_editor_property('blend_mode')),
                   twoSided=root.get_editor_property('two_sided'), expressions=ME.get_num_material_expressions(root),
                   dependencies=sorted(str(s) for s in registry.get_dependencies(path, u.AssetRegistryDependencyOptions(
                       include_hard_package_references=True, include_soft_package_references=True))))
    return rel, dict(sha256=sha, ism=root.get_editor_property('used_with_instanced_static_meshes'), values=payload)


report = dict(ok=False, engine=u.SystemLibrary.get_engine_version())
try:
    registry.wait_for_completion()
    materials = dict(describe(p) for p in (MASTER, BASE+'M_Rain_Glazing', BASE+'M_Rain_Lumina', BASE+'MI_Rain_Wall'))
    report.update(materials=materials, ok=True)
except Exception:
    report['error'] = traceback.format_exc()
    u.log_error(report['error'])
finally:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT/(LABEL+'.json')).write_text(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2), encoding='utf-8')
