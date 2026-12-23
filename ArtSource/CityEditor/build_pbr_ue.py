"""立面 PBR 通道与受光薄片。先 py -3 -B build_pbr_ue.py --pack，再用 QA 编辑器执行本文件。"""
from pathlib import Path
import hashlib
import json
import os
import sys
import traceback


HERE = Path(__file__).resolve().parent
ART = HERE.parent
PACKS = ('T_CE_Concrete_ORM','T_CE_CityTrim_ORM')
# 旧城市图集的区间沿用 ArtSource/City/bake_trim.py、export_ue.py。
# G/B 为表面用途的材质设定。涂漆、玻璃背板、石材按非金属，裸露铝边和不锈钢滴水按金属。
BANDS = (
    (384, '预制墙板', .66, 0.), (704, '幕墙裙板', .35, 0.),
    (960, '涂层腰线', .42, 0.), (1216, '铝合金洞口包边', .36, 1.),
    (1408, '不锈钢滴水', .39, 1.), (1600, '路缘石', .72, 0.),
    (1728, '涂层窗梃', .34, 0.), (1856, '防滑踏面', .71, 0.),
    (2048, '端盖和色板', .48, 0.),
)


def require(value, why):
    if not value:
        raise RuntimeError(str(why))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def pack_sources():
    """只重排线性数据通道。保留原烘焙 AO、像素行、UV、色图、法线及文件本身。"""
    from PIL import Image
    grain = ART/'RainCrossing/Surfaces/T_Rain_Tile_ORM.png'
    trim = ART/'City/Trim_AO.png'
    with Image.open(grain) as rgb, Image.open(trim) as old:
        require(rgb.mode == old.mode == 'RGB' and rgb.size == (1024,1024) and old.size == (2048,2048),
                '原图集尺寸已变，需复核原始分区')
        red, green, _ = rgb.split()
        yield PACKS[0], Image.merge('RGB', (red,green,Image.new('L',rgb.size,0))), grain, dict(
            red='沿用细骨料孔隙 AO，线性读取', green='沿用同源微颗粒粗糙度，实例强度 1.44',
            blue='混凝土为非金属，全零', periodCm=400)
        ao, g, b = old.split()
        require(ao.tobytes() == g.tobytes() == b.tobytes(), '需要单通道烘焙遮蔽')
        y = 0
        for end, _, rough, metal in BANDS:
            rect = (0,y,old.width,end)
            g.paste(round(rough*255),rect)
            b.paste(round(metal*255),rect)
            y = end
        require(y == old.height, '旧城市收边区间未覆盖图集')
        yield PACKS[1], Image.merge('RGB',(ao,g,b)), trim, dict(
            red='保留旧版 Trim_AO 烘焙逐像素值', green='按旧图集九条分区配置粗糙度',
            blue='按旧图集九条分区配置金属度', bandsEndRowNameRoughMetal=BANDS, uv='原始 UV0')


def pack():
    qa = Path(os.environ['LL_CITY_QA']).resolve()
    require(qa.drive.upper() == 'E:' and qa.name.startswith('LL59_CityEditor_')
            and (qa/'LiveLayout59.uproject').is_file(), qa)
    target = qa/'Saved/CityEditor/Finishes'
    target.mkdir(parents=True, exist_ok=True)
    report = {}
    for name, image, source, rule in pack_sources():
        dest = target/(name+'.png')
        image.save(dest, compress_level=3)
        report[name] = dict(source=source.relative_to(ART).as_posix(), sourceSHA256=digest(source),
                            sha256=digest(dest), size=image.size, space='linear RGB8', rule=rule,
                            ranges0to255=image.getextrema())
    (target/'PBRChannels.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))


def generate(report):
    import unreal as u
    import architectural_glass
    from importlib.util import spec_from_file_location, module_from_spec
    spec = spec_from_file_location('ce_pbr_audit', HERE/'check_pbr_ue.py')
    audit = module_from_spec(spec)
    spec.loader.exec_module(audit)
    audit.guard()
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    out, CE, TEX, ME, EA = audit.OUT, audit.CE, audit.TEX, audit.ME, audit.EA
    asset = audit.asset
    tools = u.AssetToolsHelpers.get_asset_tools()
    baseline = json.loads((out/'PBRBefore.json').read_text(encoding='utf-8'))
    channels = json.loads((out/'PBRChannels.json').read_text(encoding='utf-8'))
    require(baseline['ok'] and baseline['stage'] == 'Before', '先执行只读 PBRBefore')
    require(set(channels) == set(PACKS), '请先运行 --pack')
    protected = baseline['protected']
    for path in protected:
        require(audit.sha(path) == baseline['hashes'][path], '受保护资产已变动 '+path)
    report.update(channels=channels, protected=protected, new=audit.NEW+[CE+s for s in PACKS],
                  existing=audit.OLD+audit.GLASS, changedParameters={}, statistics={})
    dirty = {}
    imports = []
    for name in PACKS:
        row = channels[name]
        file = out/(name+'.png')
        require(digest(file)==row['sha256'] and digest(ART/row['source'])==row['sourceSHA256'], name)
        job = u.AssetImportTask()
        job.set_editor_properties(dict(filename=str(file), destination_path=CE.rstrip('/'), automated=True,
                                       replace_existing=True, replace_existing_settings=True, save=False))
        imports.append(job)
    tools.import_asset_tasks(imports)
    for name, job in zip(PACKS, imports):
        path = CE + name
        require(list(job.get_editor_property('imported_object_paths')) == [path+'.'+name], path)
        img = asset(path)
        require(isinstance(img,u.Texture2D), path)
        # 父材质的 MaskORM 是 Linear Color 采样器，BC7 线性存储可避免跨通道压缩污染。
        img.set_editor_properties(dict(srgb=False, compression_settings=u.TextureCompressionSettings.TC_BC7,
                                       virtual_texture_streaming=False))
        dirty[path] = img
    master = asset(audit.MASTER)
    require(master.get_editor_property('used_with_instanced_static_meshes'), 'M_BlendMaster 未启用 ISM')

    def get_or_create(path, cls, factory):
        folder, name = path.rsplit('/',1)
        obj = asset(path) if EA.does_asset_exist(path) else tools.create_asset(name,folder,cls,factory())
        require(isinstance(obj,cls), path)
        dirty[path] = obj
        return obj

    def instance(path):
        new = path in audit.NEW
        facade = path == CE+'MI_CE_Facade'
        if new:
            obj = get_or_create(path,u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew)
            ME.clear_all_material_instance_parameters(obj)
            ME.set_material_instance_parent(obj,master)
        else:
            obj = asset(path)
        require(obj.get_editor_property('parent') == master, path)
        changes = report['changedParameters'][path] = {}
        def put(kind, key, value):
            if not new:
                before = audit.encode(getattr(ME,'get_material_instance_'+kind+'_parameter_value')(obj,key))
                if before == audit.encode(value):
                    return
            setter = getattr(ME,'set_material_instance_'+kind+'_parameter_value')
            if kind == 'static_switch':
                success = setter(obj, key, value, u.MaterialParameterAssociation.GLOBAL_PARAMETER, False)
            else:
                success = setter(obj, key, value)
            require(success, (path,key))
            changes[key] = audit.encode(value)
        if new:
            for key, enabled in {'UseOldVertexBlending?':True, 'Second Material Layer?':facade,
                                 'Third Material Layer?':False, 'Puddle Layer?':False,
                                 'Use Character Hair Card Alpha':False, 'CH01 Brick FourWay Mode':False}.items():
                put('static_switch',key,enabled)
            layers = 'AB' if facade else 'A'
        else:
            layers = baseline['materials'][path]['layers']
        for layer in layers:
            # Use Mask? 为 true 时，父图在三处静态分支读取同一张 ORM 的 R/G/B。
            # 单独的 Ambient Occlusion 贴图输入用于关闭遮罩时的备用分支，不覆盖它。
            for key in ('Use Mask? ', 'Use Metallic? ', 'Use Specular? ', 'Use AO? '):
                put('static_switch', key+layer, True)
            if new:
                group = 'Tile_' if layer=='A' else 'Trim_'
                for key, suffix in [('Albedo Color ','BC'), ('Normal ','N'), ('MaskORM ','ORM')]:
                    put('texture',key+layer,asset(TEX+group+suffix))
                for key in ('Triplanar Local Space? ', 'Extra Size & Offset Options? ', 'Use Height Texture? '):
                    put('static_switch',key+layer,False)
                put('static_switch','Triplanar? '+layer,not facade)
                put('vector','Tiling '+layer,u.LinearColor(1.,1.,0.,0.))
                put('vector','Albedo Tint '+layer,u.LinearColor(1.,1.,1.,1.))
                for key, value in [('Normal Strength ',.83),('AO Intensity ',1.),('AO Power ',1.),
                                   ('Roughness Strength ',1.),('Specular Strength ',.5)]:
                    put('scalar',key+layer,value)
                if not facade:
                    put('scalar','Size A',.25)
            elif path == audit.CITY+'MI_City_Surface':
                # 原 A 的法线为引擎纯平占位，B 的烘焙法线与两层颜色、UV、强度均保留。
                if layer=='A':
                    put('texture','Normal A',asset(TEX+'Tile_N'))
                    put('scalar','Roughness Strength A',1.44)
                put('texture','MaskORM '+layer,asset(CE+PACKS[0 if layer=='A' else 1]))
        if changes:
            ME.update_material_instance(obj)
            dirty[path] = obj
        return obj

    def lamp(path):
        mat = get_or_create(path,u.Material,u.MaterialFactoryNew)
        ME.delete_all_material_expressions(mat)
        mat.set_editor_properties(dict(blend_mode=u.BlendMode.BLEND_TRANSLUCENT,
             shading_model=u.MaterialShadingModel.MSM_DEFAULT_LIT, two_sided=True,
             used_with_instanced_static_meshes=True,
             translucency_lighting_mode=u.TranslucencyLightingMode.TLM_SURFACE_PER_PIXEL_LIGHTING))
        def node(kind, y, x=-850, **properties):
            obj = ME.create_material_expression(mat, getattr(u,'MaterialExpression'+kind), x, y)
            require(obj,kind)
            if properties:
                obj.set_editor_properties(properties)
            return obj
        def bind(port,obj):
            require(ME.connect_material_property(obj,'',getattr(u.MaterialProperty,'MP_'+port)),(path,port))
        def control(key, y, default):
            return node('ScalarParameter',y,parameter_name=key,default_value=default,group='城市立面')
        color = (.74,.64,.48)
        bind('BASE_COLOR',node('Constant3Vector',-550,constant=u.LinearColor(*color,1.)))
        bind('METALLIC',node('Constant',-315,r=0.))
        bind('SPECULAR',node('Constant',-160,r=.5))
        bind('ROUGHNESS',node('Constant',0,r=.31))
        bind('OPACITY',node('Constant',155,r=.94))
        tint = node('Constant3Vector',380,constant=u.LinearColor(1.,.79,.52,1.))
        power = control('Luminance',600,2.)
        product = node('Multiply',410,-380)
        require(ME.connect_material_expressions(tint,'',product,'A'),path)
        require(ME.connect_material_expressions(power,'',product,'B'),path)
        bind('EMISSIVE_COLOR',product)
        ME.recompile_material(mat)
        return mat

    for path in audit.NEW[:2]+audit.OLD:
        obj = instance(path)
        report['statistics'][path] = audit.statistics(obj)
    report['statistics'][audit.NEW[3]] = audit.statistics(lamp(audit.NEW[3]))
    for path in audit.GLASS+[CE+'M_CE_Glass']:
        mat = architectural_glass.build(get_or_create(path,u.Material,u.MaterialFactoryNew))
        report['changedParameters'][path] = architectural_glass.PANES[mat.get_name()]._asdict()
        report['statistics'][path] = audit.statistics(mat)
    report['save'] = list(dirty)
    require(u.EditorLoadingAndSavingUtils.save_packages([obj.get_outer() for obj in dirty.values()], False),
            'PBR 包保存失败')
    report['hashes'] = {path:audit.sha(path) for path in report['existing']+report['new']+protected}
    require(all(report['hashes'][p] == baseline['hashes'][p] for p in protected),'受保护包变化')
    report['ok'] = True


if __name__ == '__main__':
    if '--pack' in sys.argv:
        pack()
    else:
        import unreal as u
        qa = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
        require(qa.drive.upper() == 'E:' and qa.name.startswith('LL59_CityEditor_')
                and os.environ.get('LL_CITY_QA') == str(qa) and (qa/'LiveLayout59.uproject').is_file(),qa)
        report = dict(ok=False,engine=u.SystemLibrary.get_engine_version())
        try:
            generate(report)
        except Exception:
            report['error'] = traceback.format_exc()
            raise
        finally:
            (qa/'Saved/CityEditor/Finishes/PBRBuild.json').write_text(
                json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            u.log('CITY_PBR_BUILD ' + str(report['ok']))
