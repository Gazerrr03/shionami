"""在完整编辑器用临时组件核对饰面、受保护槽与原色恢复。无关卡写入或资源保存。"""
from pathlib import Path
from importlib.util import module_from_spec, spec_from_file_location
import hashlib
import json
import math
import traceback
import unreal as u


PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
SOURCE = PROJECT/'Content/Python/city_finishes.py'
REPORT = PROJECT/'Saved/CityEditor/Finishes/Palette.json'
ROLES = 'wall base trim frame glass roof floor rail accent light door sign inner facade'.split()
CE = '/Game/AI_layout/CityEditor/'
ROOT = '/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster'
SAMPLES = {
    'concrete': ('#B0B5B6', 'T_FP_Concrete_BC', 240),
    'metal': ('#667B8E', 'T_FP_Metal_BC', 200),
    'stone': ('#B6AC9D', 'T_FP_Stone_BC', 160),
    'brick': ('#955D48', 'T_FP_Brick_BC', 192),
}


def check(value, why):
    if not value:
        raise RuntimeError(str(why))


def materials(component):
    return [component.get_material(i) for i in range(component.get_num_materials())]


def component_for(mesh):
    obj = u.new_object(u.StaticMeshComponent)
    obj.set_static_mesh(mesh)
    return obj


def run(report):
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    world = u.get_editor_subsystem(u.UnrealEditorSubsystem).get_editor_world()
    check(world and SOURCE.is_file(), (world, str(SOURCE)))
    spec = spec_from_file_location('checked_city_finishes', SOURCE)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    report['sha256'] = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    palette = module.CityPalette(world)
    report['finishes'] = {}
    for kind, (color, texture, period) in SAMPLES.items():
        style = dict(material=kind, color=color, accent='#C88A50')
        values = {role: palette.material(role, style) for role in ROLES}
        for role, mid in values.items():
            check(isinstance(mid, u.MaterialInstanceDynamic), (kind, role, str(mid)))
            check(palette.material(role, style) == mid, (kind, role, '复用'))
            parent = mid.get_editor_property('parent')
            if role not in ('glass', 'light'):
                check(parent.get_editor_property('parent').get_path_name() == ROOT, role)
                check(parent.get_path_name().split('.')[0] ==
                      (module._PROFILE if role in module._BANDS else
                       CE + ('MI_CE_Facade' if role == 'facade' else 'MI_CE_Surface')), role)
                if role in module._BANDS:
                    lo,hi=module._BANDS[role]
                    band=mid.get_vector_parameter_value('Tiling A')
                    check(band.g==(hi-lo-4)/1024 and band.a==(lo+2)/1024, (kind,role,band))
                    for param, suffix in [('Albedo Color A','BC'),('Normal A','N'),('MaskORM A','ORM')]:
                        check(mid.get_texture_parameter_value(param).get_name()==
                              'T_FP_'+kind.capitalize()+'Trim_'+suffix, (kind,role,param))
            else:
                check(parent.get_path_name().split('.')[0] ==
                      CE + ('M_CE_Glass' if role == 'glass' else 'M_CE_Light'), role)
                model = u.MaterialShadingModel.MSM_THIN_TRANSLUCENT if role == 'glass' else u.MaterialShadingModel.MSM_DEFAULT_LIT
                check(parent.get_editor_property('shading_model') == model,role)
                check(parent.get_editor_property('used_with_instanced_static_meshes'),role)
                parameter = 'Transparency' if role == 'glass' else 'Luminance'
                check(mid.get_scalar_parameter_value(parameter) > 0, (role, parameter))
        wall = values['wall']
        maps = [wall.get_texture_parameter_value(p) for p in ('Albedo Color A', 'Normal A', 'MaskORM A')]
        check(all(isinstance(m, u.Texture2D) for m in maps), (kind, maps))
        check(maps[0].get_name() == texture, (kind, maps[0]))
        if kind == 'concrete':
            check(maps[2].get_name() == 'T_FP_Concrete_ORM', (kind, '混凝土必须非金属'))
        check([m.get_editor_property('srgb') for m in maps] == [True, False, False], (kind, 'sRGB'))
        check(not any(m.get_editor_property('virtual_texture_streaming') for m in maps), (kind, 'VT'))
        scale = wall.get_scalar_parameter_value('Size A')
        check(math.isclose(scale, 100. / period, rel_tol=1e-5), (kind, scale))
        second = palette.material('wall', dict(style, color='#FF3300'))
        tint = wall.get_vector_parameter_value('Albedo Tint A')
        check(second != wall and second.get_vector_parameter_value('Albedo Tint A') != tint,
              (kind, '换色'))
        facade = values['facade']
        for key, source in zip(('Albedo Color A', 'Normal A', 'MaskORM A'),maps):
            check(facade.get_texture_parameter_value(key) == source, (kind,key))
        uv = facade.get_scalar_parameter_value('Size A')
        check(math.isclose(uv,400. / period,rel_tol=1.e-5), (kind,uv))
        trim = [facade.get_texture_parameter_value(name).get_name()
                for name in ('Albedo Color B','Normal B','MaskORM B')]
        check(trim == ['T_Rain_Trim_BC','T_Rain_Trim_N','T_Rain_Trim_ORM'], trim)
        accent = palette.material('facade',dict(style,accent='#60ACCA'))
        check(accent.get_vector_parameter_value('Albedo Tint A') == facade.get_vector_parameter_value('Albedo Tint A')
              and accent.get_vector_parameter_value('Albedo Tint B') != facade.get_vector_parameter_value('Albedo Tint B'),
              (kind,'收边独立调色'))
        report['finishes'][kind] = dict(textures=[m.get_name() for m in maps], sizeA=scale,
                                     tint=[tint.r, tint.g, tint.b],
                                     trimMaps=trim, facadeTilingA=uv,
                                     roughness=wall.get_scalar_parameter_value('Roughness Strength A'))
    check(len({v['roughness'] for v in report['finishes'].values()}) == 4, '粗糙度应区分四类材质')
    report['components'] = {}
    rain = '/Game/AI_layout/RainCrossing/Modules/SM_Rain_'
    for path in [rain+'SharedWall', rain+'architecture_hub_left_skin', rain+'architecture_hub_right_skin',
                 rain+'architecture_hub_left_front_skin', '/Game/AI_layout/City/SM_City_Arcbelt']:
        mesh = u.load_asset(path)
        check(isinstance(mesh, u.StaticMesh), path)
        a, b = component_for(mesh), component_for(mesh)
        old = materials(a)
        check(old and old == materials(b), path)
        wall_slots = [i for i,m in enumerate(old)
                      if m.get_name() not in ('MI_Rain_Tile_ar_onyx', 'MI_Rain_Tile_ar_smoke')
                      and m.get_name().startswith(('MI_Rain_Tile_ar_', 'MI_Rain_Exterior',
                                                  'MI_Rain_Wall', 'MI_City_Surface'))]
        original = dict(material='original', color='#AED4DC')
        n = len(wall_slots)
        check(n and palette.paint(a, original) == n, (path, '原楼改色'))
        before = materials(a)
        for i, source in enumerate(old):
            if i in wall_slots:
                check(before[i].get_editor_property('parent') == source, (path, i, '动态实例套叠'))
            else:
                check(before[i] == source, (path, i, source))
        check(palette.paint(a, original) == 0, (path, '重复应用'))
        check(palette.paint(a, dict(material='stone', color='#BBCCDD')) == n, (path, '石板'))
        check(materials(b) == old, (path, '同源构件串色'))
        check(all(m == old[i] for i,m in enumerate(materials(a)) if i not in wall_slots), (path, '非外墙槽'))
        trim_count = 0
        for slot in wall_slots:
            source, applied = old[slot].get_name(), a.get_material(slot)
            check(applied.get_texture_parameter_value('Albedo Color A').get_name() == 'T_FP_Stone_BC',
                  (path, slot, '大面纹理'))
            if source != 'MI_Rain_Wall':
                for parameter in ('Albedo Color B', 'Normal B', 'MaskORM B'):
                    check(applied.get_texture_parameter_value(parameter) == before[slot].get_texture_parameter_value(parameter),
                          (path, slot, parameter))
                check(applied.get_vector_parameter_value('Tiling B') == before[slot].get_vector_parameter_value('Tiling B'),
                      (path, slot, '收边比例'))
                check(applied.get_vector_parameter_value('Albedo Tint B').r > .2, (path, slot, '收边色'))
                trim_count += 1
            if source not in ('MI_Rain_Wall', 'MI_City_Surface'):
                uv = applied.get_scalar_parameter_value('Size A')
                check(math.isclose(uv, 400. / 160., rel_tol=1.e-5),
                      (path, slot, '平铺周期'))
        check(palette.paint(a, original) == n and materials(a) == before, (path, '恢复调色'))
        check(palette.paint(a, dict(original, color='#FFFFFF')) == n and materials(a) == old, (path, '恢复原色'))
        report['components'][path] = dict(painted=n, trimVerified=trim_count, untouched=[m.get_name()
                                           for i,m in enumerate(old) if i not in wall_slots])
    for label in ('arcliner', 'foyer', 'clock', 'video'):
        path = rain + 'architecture_' + label + '_skin'
        obj = component_for(u.load_asset(path))
        old = materials(obj)
        check(old and palette.paint(obj, dict(material='brick', color='#A10000')) == 0, path)
        check(materials(obj) == old, path)
        report['components'][path] = dict(painted=0, untouched=[m.get_name() for m in old])
    room = palette.material('room',{})
    check(room.get_path_name().split('.')[0] == CE+'M_CityEditor_Interior', '保留室内视差')
    report.update(ok=True, roles=len(ROLES), room=room.get_path_name(), uniqueMIDs=len(palette.instances))


if __name__ == '__main__':
    check(PROJECT.drive.upper() == 'E:' and (PROJECT/'LiveLayout59.uproject').is_file(), PROJECT)
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    result = dict(ok=False, engine=u.SystemLibrary.get_engine_version())
    try:
        run(result)
    except Exception:
        result['error'] = traceback.format_exc()
        raise
    finally:
        REPORT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
        u.log('CITY_FINISH_CHECK ' + json.dumps(result, ensure_ascii=False))
