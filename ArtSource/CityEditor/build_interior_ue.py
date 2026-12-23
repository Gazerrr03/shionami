"""UE 5.9 隔离副本的实例视差窗生成器。仅创建或更新 M_CityEditor_Interior。"""
from pathlib import Path
import hashlib
import json
import os
import traceback

import unreal as u


PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
SOURCE = Path(__file__).resolve().with_name('CityInterior.hlsl')
DEST = '/Game/AI_layout/CityEditor'
NAME = 'M_CityEditor_Interior'
ATLAS = '/Game/AI_layout/RainInteriors/T_InteriorAtlas'
REPORT = PROJECT/'Saved/CityEditor/Finishes/InteriorV2.json'
ME, EA = u.MaterialEditingLibrary, u.EditorAssetLibrary
CHANNELS = (
    ('OpeningWidthCm', 420.), ('OpeningHeightCm', 280.), ('RoomIndex', 1.),
    ('Brightness', .65), ('Phase', .5),
)
DEFAULTS = dict(Radiance=1.35, DepthScale=1., GlassOpacity=.92)
# Cube 的 -Y 面朝街，观察者向 +Y 看时右侧为 -X。顶点阶段按面剔除五个非展示面。
PANE_CODE = 'return float4(.5 - LocalPos.xz*.01, step(.8,-LocalNormal.y), Phase);'
DATA_CODE = 'return float4(OpeningWidthCm, OpeningHeightCm, RoomIndex, Brightness);'


def require(value, issue):
    if not value:
        raise RuntimeError(str(issue))


def build(result):
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    tex = EA.load_asset(ATLAS)
    require(isinstance(tex, u.Texture2D) and tex.get_editor_property('srgb'), ATLAS)
    source2 = SOURCE.parent.parent/'CityInteriorsV2/T_InteriorAtlasV2.tga'
    job = u.AssetImportTask()
    job.set_editor_properties(dict(filename=str(source2), destination_path=DEST, automated=True,
                                   replace_existing=True, replace_existing_settings=True, save=False))
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([job])
    tex2 = EA.load_asset(DEST+'/T_InteriorAtlasV2')
    require(isinstance(tex2, u.Texture2D) and job.get_editor_property('imported_object_paths'), source2)
    tex2.set_editor_properties(dict(srgb=True, compression_settings=u.TextureCompressionSettings.TC_BC7,
                                    never_stream=True, address_x=u.TextureAddress.TA_CLAMP, address_y=u.TextureAddress.TA_CLAMP))
    require(EA.save_loaded_asset(tex2,False), source2)
    result.update(atlasV2=tex2.get_path_name(),sourceV2=hashlib.sha256(source2.read_bytes()).hexdigest())
    program = SOURCE.read_text(encoding='utf-8-sig')
    path = DEST + '/' + NAME
    result.update(asset=path, atlas=tex.get_path_name(), parameters=DEFAULTS,
                  data=[label for label, _ in CHANNELS], shaderSHA256=hashlib.sha256(SOURCE.read_bytes()).hexdigest())
    if EA.does_asset_exist(path):
        mat = EA.load_asset(path)
        require(isinstance(mat, u.Material) and mat.get_path_name() == path + '.' + NAME, path)
        ME.delete_all_material_expressions(mat)
    else:
        mat = u.AssetToolsHelpers.get_asset_tools().create_asset(NAME, DEST, u.Material, u.MaterialFactoryNew())
    require(isinstance(mat, u.Material), path)
    mat.set_editor_properties(dict(blend_mode=u.BlendMode.BLEND_TRANSLUCENT,
                                   shading_model=u.MaterialShadingModel.MSM_UNLIT,
                                   two_sided=False, used_with_instanced_static_meshes=True))

    def node(kind, x, y, **attributes):
        expr = ME.create_material_expression(mat, getattr(u, 'MaterialExpression' + kind), x, y)
        require(expr, kind)
        if attributes:
            expr.set_editor_properties(attributes)
        return expr

    def scalar(name, y, desc):
        return node('ScalarParameter', -1280, y, parameter_name=name, default_value=DEFAULTS[name],
                    group='城市建筑 · 视差窗', desc=desc)

    def link(a, b, pin=''):
        require(ME.connect_material_expressions(a, '', b, pin),
                (a.get_name(), b.get_name(), pin, list(ME.get_material_expression_input_names(b))))

    def custom(label, x, y, code, size, **inputs):
        sockets = []
        for key in inputs:
            socket = u.CustomInput()
            socket.set_editor_property('input_name', key)
            sockets.append(socket)
        expr = node('Custom', x, y, description=label, code=code, inputs=sockets,
                    output_type=getattr(u.CustomMaterialOutputType, 'CMOT_FLOAT' + str(size)))
        for key, value in inputs.items():
            link(value, expr, key)
        return expr

    # UE 的普通 ISM 只能在顶点阶段可靠读取自定义数据。两个 float4 同时传插值后的窗坐标与五个实例值。
    coords = node('LocalPosition', -2380, -1030)
    require('INSTANCE' in str(coords.get_editor_property('local_origin')).upper(), '窗坐标必须相对实例')
    normal = node('PreSkinnedNormal', -2380, -820)
    fields = [node('PerInstanceCustomData', -2380, -650 + 165*i, data_index=i,
                   const_default_value=value, desc=label)
              for i,(label,value) in enumerate(CHANNELS)]
    pane_vs = custom('立面坐标与正面标记', -1920, -910, PANE_CODE, 4,
                     LocalPos=coords, LocalNormal=normal, Phase=fields[4])
    data_vs = custom('净宽高、房型与亮度', -1920, -460, DATA_CODE, 4,
                     **{key: fields[i] for i,(key,_) in enumerate(CHANNELS[:4])})
    pane = node('VertexInterpolator', -1500, -890)
    data = node('VertexInterpolator', -1500, -475)
    link(pane_vs, pane)
    link(data_vs, data)
    emission = custom('八种室内 · 五面盒投影与三层视差', -850, -690, program, 3,
                      AtlasV2=node('TextureObject', -1280, -1540, texture=tex2),
                      Atlas=node('TextureObject', -1280, -1270, texture=tex),
                      Pane=pane, WindowData=data,
                      ToEye=node('CameraVectorWS', -1280, -225),
                      Outward=node('PixelNormalWS', -1280, -95),
                      Radiance=scalar('Radiance', 40, '乘以每窗亮度，0 关闭室内照明'),
                      DepthScale=scalar('DepthScale', 240, '标准进深 320 cm，超高窗等比调整'))
    exposure = node('EyeAdaptationInverse', -360, -640)
    link(emission, exposure, str(ME.get_material_expression_input_names(exposure)[0]))
    alpha = custom('仅显示临街面', -650, 100, 'return saturate(GlassOpacity) * Pane.z;', 1,
                   Pane=pane, GlassOpacity=scalar('GlassOpacity', 440, '玻璃背后窗片的遮蔽比例'))
    require(ME.connect_material_property(exposure, '', u.MaterialProperty.MP_EMISSIVE_COLOR), 'Emissive')
    require(ME.connect_material_property(alpha, '', u.MaterialProperty.MP_OPACITY), 'Opacity')
    ME.recompile_material(mat)
    # UE 5.9 在 get_statistics 内等待编译并将材质编译错误抛给 Python。需要启用 RHI。
    stats = ME.get_statistics(mat)
    result['stats'] = {key: int(stats.get_editor_property(key)) for key in (
        'num_vertex_shader_instructions', 'num_pixel_shader_instructions',
        'num_interpolator_scalars', 'num_samplers')}
    result['usedWithInstancedStaticMeshes'] = mat.get_editor_property('used_with_instanced_static_meshes')
    require(result['usedWithInstancedStaticMeshes'], 'ISM 排列未启用')
    require(mat.get_editor_property('blend_mode') == u.BlendMode.BLEND_TRANSLUCENT, '半透明材质')
    require(not mat.get_editor_property('two_sided'), '禁止双面窗片')
    require(EA.save_loaded_asset(mat, False), '不能保存 ' + path)
    package = PROJECT/'Content/AI_layout/CityEditor'/(NAME+'.uasset')
    result.update(ok=package.is_file(), bytes=package.stat().st_size,
                  packageSHA256=hashlib.sha256(package.read_bytes()).hexdigest())


if __name__ == '__main__':
    require(PROJECT.drive.upper() == 'E:' and PROJECT.name.startswith('LL59_CityEditor_')
            and (PROJECT/'LiveLayout59.uproject').is_file() and os.environ.get('LL_CITY_QA') == str(PROJECT), PROJECT)
    require(SOURCE.drive.upper() == 'E:', SOURCE)
    report = dict(ok=False, engine=u.SystemLibrary.get_engine_version())
    try:
        build(report)
    except Exception:
        report['error'] = traceback.format_exc()
        raise
    finally:
        REPORT.parent.mkdir(parents=True, exist_ok=True)
        REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        u.log('CITY_INTERIOR ' + json.dumps(report, ensure_ascii=False))
