"""UE 5.9 隔离工程的窗洞材质。--write-opening-mask 仅在离线 Python 中生成线性 RGB 数据。

UE 命令行需要 LL_CITY_QA 明确指定隔离工程，使用 -RenderOffscreen -ExecutePythonScript。
默认只新建独立的纹理与材质，LL_OPENING_VERIFY=1 只读取已保存的二者并重新检查。
"""
import hashlib
import json
import os
from pathlib import Path
import struct
import sys
import traceback
import zlib

SOURCE = Path(__file__).resolve().parent
MASK = SOURCE/'T_CE_OpeningMask.png'
SHADER = SOURCE/'CityOpeningInterior.hlsl'
INTERIOR = SOURCE/'CityInterior.hlsl'
DEST = '/Game/AI_layout/CityEditor'
NAME = 'M_CE_OpeningInterior'
ATLAS = '/Game/AI_layout/RainInteriors/T_InteriorAtlas'
ATLAS_V2 = DEST+'/T_InteriorAtlasV2'
DEFAULTS = dict(Radiance=1.35, DepthScale=1., GlassOpacity=.92, MaskWidth=1., MaskHeight=1.,
                MaskX=0., MaskY=0., MaskStyle=0.)
CHANNELS = (
    ('OpeningWidthCm',420.), ('OpeningHeightCm',280.), ('RoomIndex',1.), ('Brightness',.65), ('Phase',.5)
)


def require(ok, reason):
    if not ok:
        raise RuntimeError(str(reason))


def opening_mask():
    """每格 240×240 个有效样本，两端各留 8 px。R 为透光率，G 为压条，B 为凹槽阴影。"""
    def profile(x, y, panels):
        # 直接按方窗的有符号距离生成压条、胶条、高光和边缘透光率。
        if not panels:
            return (0, 0, 0)
        distance, top = max((min(x-l, y-t, r-x, b-y), min(y-t, x-l) < min(b-y, r-x))
                            for l,t,r,b in panels)
        if distance >= 0:
            return (255, 0, 0)
        if distance > -1:
            return (round((1+distance)*255), 6, 224)
        if distance > -2:
            return (0, 3, 241)
        if distance > -3:
            return (0, 224 if top else 104, 0)
        if distance > -6:
            return (0, 93 if top else 53, 20)
        if distance > -7:
            return (0, 43 if top else 188, 0)
        if distance > -9:
            return (0, 5, 208)
        if distance > -11:
            return (0, 0, 90)
        return (0, 0, 0)

    # PNG 原点位于左上角，第四格保留为空。前三格分别是单扇、对开、上悬气窗。
    styles = [[(11.5,11.5,228.5,228.5)],
              [(11.5,11.5,113.5,228.5),(126.5,11.5,228.5,228.5)],
              [(11.5,11.5,228.5,63.5),(11.5,75.5,228.5,228.5)], []]
    raw = bytearray()
    for y in range(256):
        raw.append(0)
        for panels in styles:
            for x in range(256):
                raw.extend(profile(x-7.5, y-7.5, panels))

    def chunk(tag, data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    header = struct.pack('>2I5B',1024,256,8,2,0,0,0)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')


def write_mask():
    data = opening_mask()
    require(not MASK.exists() or MASK.read_bytes()==data, '拒绝覆盖已有纹理 '+str(MASK))
    if not MASK.exists():
        with MASK.open('xb') as out:
            out.write(data)
    print(MASK, hashlib.sha256(data).hexdigest())



def create_material(u, tools, mask, atlas, atlas2):
    me = u.MaterialEditingLibrary
    material = tools.create_asset(NAME, DEST, u.Material, u.MaterialFactoryNew())
    require(isinstance(material,u.Material), NAME)
    material.set_editor_properties(dict(blend_mode=u.BlendMode.BLEND_TRANSLUCENT,
                                       shading_model=u.MaterialShadingModel.MSM_UNLIT,
                                       two_sided=False, used_with_instanced_static_meshes=True))

    def node(kind, x, y, **args):
        expr = me.create_material_expression(material, getattr(u,'MaterialExpression'+kind), x, y)
        require(expr,kind)
        if args:
            expr.set_editor_properties(args)
        return expr

    def wire(a, b, pin=''):
        require(me.connect_material_expressions(a,'',b,pin), (a.get_name(), b.get_name(), pin))

    def scalar(key, x, y, desc):
        return node('ScalarParameter',x,y,parameter_name=key,default_value=DEFAULTS[key],
                    desc=desc,group='城市建筑 · 视差窗')

    def custom(label, x, y, code, size, **inputs):
        sockets = []
        for key in inputs:
            socket = u.CustomInput()
            socket.set_editor_property('input_name',key)
            sockets.append(socket)
        expr = node('Custom',x,y,description=label,code=code,inputs=sockets,
                    output_type=getattr(u.CustomMaterialOutputType,'CMOT_FLOAT'+str(size)))
        for key,value in inputs.items():
            wire(value,expr,key)
        return expr

    # 继续使用普通 ISM 的五个实例字段。朝街面法线为 -Y，街上观察者右侧对应 -X。
    coords = node('LocalPosition',-2850,-1030)
    require('INSTANCE' in str(coords.get_editor_property('local_origin')).upper(),'窗坐标必须相对实例')
    normal = node('PreSkinnedNormal',-2850,-820)
    fields = [node('PerInstanceCustomData',-2850,-650+165*i,data_index=i,
                   const_default_value=value,desc=label) for i,(label,value) in enumerate(CHANNELS)]
    pane = node('VertexInterpolator',-1990,-890)
    data = node('VertexInterpolator',-1990,-475)
    wire(custom('立面坐标与正面标记',-2480,-910,
                'return float4(.5 - LocalPos.xz*.01, step(.8,-LocalNormal.y), Phase);',4,
                LocalPos=coords,LocalNormal=normal,Phase=fields[4]),pane)
    wire(custom('净宽高、房型与标记亮度',-2480,-460,
                'return float4(OpeningWidthCm, OpeningHeightCm, RoomIndex, Brightness);',4,
                **{key:fields[i] for i,(key,_) in enumerate(CHANNELS[:4])}),data)
    decoded = custom('还原室内亮度',-1750,-460,
                     'return float4(Data.xyz,Data.w-step(1.1,Data.w));',4,Data=data)

    # 直接复用原来的五面盒 + 三层室内视差片。遮罩只影响背后图像的可见范围。
    interior = custom('八种室内 · 原始视差投影',-1150,-890,INTERIOR.read_text(encoding='utf-8-sig'),3,
                      AtlasV2=node('TextureObject',-1550,-1510,texture=atlas2),
                      Atlas=node('TextureObject',-1550,-1230,texture=atlas),
                      Pane=pane,WindowData=decoded,
                      ToEye=node('CameraVectorWS',-1550,-225),
                      Outward=node('PixelNormalWS',-1550,-95),
                      Radiance=scalar('Radiance',-1550,40,'乘以每窗亮度，0 关闭室内照明'),
                      DepthScale=scalar('DepthScale',-1550,240,'标准进深 320 cm，超高窗等比调整'))
    surface = custom('可移动窗洞 · 透光、压条与凹槽',-420,-760,SHADER.read_text(encoding='utf-8-sig'),4,
                     OpeningMask=node('TextureObject',-850,-1230,texture=mask,
                                      sampler_type=u.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR),
                     Pane=pane,WindowData=data,Interior=interior,
                     GlassOpacity=scalar('GlassOpacity',-850,-360,'玻璃背后窗片的遮蔽比例'),
                     MaskWidth=scalar('MaskWidth',-850,-160,'窗洞宽度比例 0.1 至 1'),
                     MaskHeight=scalar('MaskHeight',-850,40,'窗洞高度比例 0.1 至 1'),
                     MaskX=scalar('MaskX',-850,240,'沿剩余空隙移动，-1 最左，1 最右'),
                     MaskY=scalar('MaskY',-850,440,'沿剩余空隙移动，-1 最下，1 最上'),
                     MaskStyle=scalar('MaskStyle',-850,640,'0 单扇，1 对开，2 上悬气窗'))
    rgb = node('ComponentMask',-150,-760,r=True,g=True,b=True,a=False)
    alpha = node('ComponentMask',-150,-550,r=False,g=False,b=False,a=True)
    wire(surface,rgb)
    wire(surface,alpha)
    exposure = node('EyeAdaptationInverse',70,-760)
    wire(rgb,exposure,str(me.get_material_expression_input_names(exposure)[0]))
    require(me.connect_material_property(exposure,'',u.MaterialProperty.MP_EMISSIVE_COLOR),'Emissive')
    require(me.connect_material_property(alpha,'',u.MaterialProperty.MP_OPACITY),'Opacity')
    me.recompile_material(material)
    return material


def verify(u, report, material, mask):
    me = u.MaterialEditingLibrary
    require(isinstance(mask,u.Texture2D) and not mask.get_editor_property('srgb'),'缺少线性窗洞纹理')
    require(isinstance(material,u.Material) and material.get_editor_property('used_with_instanced_static_meshes'),
            '缺少 ISM 排列')
    require(material.get_editor_property('blend_mode')==u.BlendMode.BLEND_TRANSLUCENT,'半透明材质')
    require(not material.get_editor_property('two_sided'),'禁止双面窗片')
    report['texture'] = dict(path=mask.get_path_name(),
                             compression=str(mask.get_editor_property('compression_settings')),
                             srgb=mask.get_editor_property('srgb'))
    report['parameters'] = sorted(str(k) for k in me.get_scalar_parameter_names(material))
    require(set(report['parameters'])==set(DEFAULTS),report['parameters'])
    report['defaults'] = {k:round(me.get_material_default_scalar_parameter_value(material,k),5)
                          for k in report['parameters']}
    require(report['defaults']==DEFAULTS,report['defaults'])
    stats = me.get_statistics(material)
    report['stats'] = {key:int(stats.get_editor_property(key)) for key in (
        'num_vertex_shader_instructions','num_pixel_shader_instructions',
        'num_interpolator_scalars','num_samplers')}
    require(report['stats']['num_pixel_shader_instructions']>0, '未编译视差着色器，请启用 RHI')
    report['textures'] = sorted(t.get_path_name().split('.')[0] for t in me.get_used_textures(material) if t)
    require({ATLAS,ATLAS_V2,DEST+'/'+MASK.stem}.issubset(report['textures']),report['textures'])


def build(u, project, report):
    ea = u.EditorAssetLibrary
    tools = u.AssetToolsHelpers.get_asset_tools()
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    require(MASK.read_bytes()==opening_mask(), '请核对窗洞遮罩与生成参数')
    report['sources'] = {f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (SHADER,INTERIOR,MASK)}
    path,mask_path = DEST+'/'+NAME,DEST+'/'+MASK.stem
    folder = project/'Content/AI_layout/CityEditor'
    assets = [folder/(k+'.uasset') for k in [MASK.stem,NAME]]
    if report['verifyOnly']:
        mask,material = ea.load_asset(mask_path),ea.load_asset(path)
    else:
        require(not any(file.exists() for file in assets) and not ea.does_asset_exist(path)
                and not ea.does_asset_exist(mask_path),'禁止覆盖既有资产，请改用 LL_OPENING_VERIFY=1')
        atlas,atlas2 = ea.load_asset(ATLAS),ea.load_asset(ATLAS_V2)
        require(all(isinstance(t,u.Texture2D) and t.get_editor_property('srgb') for t in [atlas,atlas2]),
                '缺少已有视差图集')
        task = u.AssetImportTask()
        task.set_editor_properties(dict(filename=str(MASK),destination_path=DEST,automated=True,
                                        replace_existing=False,replace_existing_settings=False,save=False))
        tools.import_asset_tasks([task])
        mask = ea.load_asset(mask_path)
        require(isinstance(mask,u.Texture2D) and task.get_editor_property('imported_object_paths'),MASK)
        # 保留线性 RGB 的 8 位通道数据，避免块压缩将高亮压条污染到玻璃。
        compression = next(getattr(u.TextureCompressionSettings,key) for key in dir(u.TextureCompressionSettings)
                           if key.replace('_','').upper()=='TCVECTORDISPLACEMENTMAP')
        mask.set_editor_properties(dict(srgb=False,compression_settings=compression,never_stream=True,
                                        mip_gen_settings=u.TextureMipGenSettings.TMGS_SIMPLE_AVERAGE,
                                        address_x=u.TextureAddress.TA_CLAMP,address_y=u.TextureAddress.TA_CLAMP))
        material = create_material(u,tools,mask,atlas,atlas2)
    verify(u,report,material,mask)
    if not report['verifyOnly']:
        require(ea.save_loaded_asset(mask,False) and ea.save_loaded_asset(material,False),'独立资产未保存')
    report['packages'] = {file.name:hashlib.sha256(file.read_bytes()).hexdigest() for file in assets}
    report['ok'] = True


def run():
    import unreal as u
    project = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
    require(project==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and
            os.environ.get('LL_CITY_QA')==str(project) and (project/'LiveLayout59.uproject').is_file(),project)
    check = os.environ.get('LL_OPENING_VERIFY')=='1'
    output = project/'Saved/CityEditor/Finishes'/('OpeningVerify.json' if check else 'OpeningBuild.json')
    report = dict(ok=False,engine=u.SystemLibrary.get_engine_version(),verifyOnly=check)
    try:
        build(u,project,report)
    except Exception:
        report['error'] = traceback.format_exc()
        raise
    finally:
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        u.log('CITY_OPENING '+json.dumps(report,ensure_ascii=False))


if __name__ == '__main__':
    if '--write-opening-mask' in sys.argv:
        write_mask()
    else:
        run()
