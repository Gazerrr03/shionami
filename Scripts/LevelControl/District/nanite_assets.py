"""为独立武昌项目创建不透明实例专用的 Nanite 资源。保留引擎和原项目母件。"""
import unreal as u
from pathlib import Path
import json
project=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
if project.drive!='E:' or not (project/'Wuchang.level').exists():
    raise RuntimeError("只能在独立武昌关卡中启用")
lib=u.EditorAssetLibrary
meshes=u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
report={}
for key,src in [('Box','/Engine/BasicShapes/Cube'),('Wedge','/Game/AI_layout/CityEditor/SM_CityEditor_Wedge'),('Quarter','/Game/AI_layout/CityEditor/SM_CityEditor_Quarter')]:
    dst='/Game/AI_layout/Wuchang/SM_WC_'+key
    asset=lib.load_asset(dst) if lib.does_asset_exist(dst) else lib.duplicate_asset(src,dst)
    if not asset:raise RuntimeError("无法准备 "+dst)
    settings=asset.get_editor_property('nanite_settings')
    settings.set_editor_property('enabled',True)
    settings.set_editor_property('fallback_percent_triangles',1.)
    settings.set_editor_property('fallback_relative_error',0.)
    asset.set_editor_property('nanite_settings',settings)
    if not lib.save_loaded_asset(asset,False):raise RuntimeError("无法保存 "+dst)
    report[key]=dict(path=dst,enabled=asset.get_editor_property('nanite_settings').get_editor_property('enabled'))
    u.log('WUCHANG_MESH '+str(report[key]))
assert all(r['enabled'] for r in report.values())
(project/'Saved/Temp/NaniteAssets.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
