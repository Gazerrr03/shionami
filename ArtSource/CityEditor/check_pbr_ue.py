"""UE 5.9 的只读材质检查。LL_CITY_PBR_STAGE=Before / After。需要完整渲染器。"""
from pathlib import Path
import hashlib
import json
import os
import traceback
import unreal as u


PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
OUT = PROJECT/'Saved/CityEditor/Finishes'
STAGE = os.environ.get('LL_CITY_PBR_STAGE', 'Before')
MASTER = '/Game/SenseiMaterials/Materials/M_BlendMaster'
CITY = '/Game/AI_layout/City/'
RAIN = '/Game/AI_layout/RainCrossing/Materials/'
TEX = '/Game/AI_layout/RainCrossing/Textures/T_Rain_'
CE = '/Game/AI_layout/CityEditor/'
TILES = 'alloy ash base blue bronze carbon fog grout linen mist onyx red sand slate smoke steel'.split()
RAIN_GROUPS = 'Asphalt Exterior Ochre Patch Red Sidewalk Wall White Yellow'.split()
OLD = [CITY+'MI_City_Surface'] + [RAIN+'MI_Rain_'+s for s in RAIN_GROUPS + ['Tile_ar_'+t for t in TILES]]
GLASS = [CITY+'M_City_Glass', RAIN+'M_Rain_Glazing', RAIN+'M_Rain_Guard']
NEW = [CE+name for name in ('MI_CE_Facade', 'MI_CE_Surface', 'M_CE_Glass', 'M_CE_Light')]
FX = [RAIN+'M_Rain_'+s for s in 'Glints Horizon Lumina Rain Signs Sky WatchA WatchB'.split()]
FX += ['/Game/AI_layout/RainInteriors/M_InteriorGlass', CE+'M_CityEditor_Interior']
ME, EA = u.MaterialEditingLibrary, u.EditorAssetLibrary


def require(value, issue):
    if not value:
        raise RuntimeError(str(issue))


def guard():
    require(PROJECT.drive.upper() == 'E:' and PROJECT.name.startswith('LL59_CityEditor_')
            and (PROJECT/'LiveLayout59.uproject').is_file() and os.environ.get('LL_CITY_QA') == str(PROJECT), PROJECT)


def sha(path):
    file = PROJECT/'Content'/(path.removeprefix('/Game/')+'.uasset')
    return hashlib.sha256(file.read_bytes()).hexdigest() if file.is_file() else None


def asset(path):
    obj = EA.load_asset(path)
    require(obj and obj.get_path_name().split('.', 1)[0] == path, path)
    return obj


def encode(value):
    if isinstance(value, u.LinearColor):
        return [value.r, value.g, value.b, value.a]
    if isinstance(value, u.Object):
        return value.get_path_name().split('.', 1)[0]
    return value


def parameters(mat):
    prefix = 'get_material_instance_' if isinstance(mat, u.MaterialInstanceConstant) else 'get_material_default_'
    result = {}
    for kind in ('scalar', 'texture', 'vector', 'static_switch'):
        getter = getattr(ME, prefix+kind+'_parameter_value')
        names = getattr(ME, 'get_'+kind+'_parameter_names')(mat)
        result[kind] = {str(key): encode(getter(mat,key)) for key in names}
    return result


def describe(mat):
    instance = isinstance(mat, u.MaterialInstanceConstant)
    base = mat.get_base_material() if instance else mat
    info = dict(parent=encode(mat.get_editor_property('parent')) if instance else None,
                blend=str(base.get_editor_property('blend_mode')), lit=str(base.get_editor_property('shading_model')),
                ism=bool(base.get_editor_property('used_with_instanced_static_meshes')))
    if instance:
        info.update(parameters(mat))
        info['layers'] = 'AB' if info['static_switch'].get('Second Material Layer?') else 'A'
    elif base.get_editor_property('blend_mode') == u.BlendMode.BLEND_TRANSLUCENT:
        info['lighting'] = str(base.get_editor_property('translucency_lighting_mode'))
        info['ports'] = {}
        for channel in ('BASE_COLOR', 'ROUGHNESS', 'METALLIC', 'SPECULAR', 'OPACITY', 'EMISSIVE_COLOR'):
            expr = ME.get_material_property_input_node(base, getattr(u.MaterialProperty,'MP_'+channel))
            if expr:
                row = dict(node=expr.get_name())
                if isinstance(expr, u.MaterialExpressionConstant):
                    row['value'] = expr.get_editor_property('r')
                elif isinstance(expr, u.MaterialExpressionConstant3Vector):
                    row['value'] = encode(expr.get_editor_property('constant'))
                elif isinstance(expr, u.MaterialExpressionScalarParameter):
                    row.update(value=expr.get_editor_property('default_value'),
                               name=str(expr.get_editor_property('parameter_name')))
                info['ports'][channel] = row
    return info


def graph(mat):
    result = {}
    for node in ME.get_material_expressions(mat):
        kind = node.get_class().get_name().removeprefix('MaterialExpression')
        pins = ME.get_material_expression_input_names(node)
        wires = ME.get_inputs_for_material_expression(mat, node)
        outputs = ME.get_input_node_output_names_for_material_expression(node)
        data = dict(type=kind, inputs={str(name) or str(j): [other.get_name(),str(pin)]
                    for j,(name,other,pin) in enumerate(zip(pins,wires,outputs)) if other})
        if kind in ('ScalarParameter','VectorParameter','StaticBoolParameter','StaticSwitchParameter',
                    'TextureSampleParameter2D','TextureObjectParameter'):
            data['parameter'] = str(node.get_editor_property('parameter_name'))
        if kind in ('TextureSampleParameter2D','TextureObjectParameter'):
            data['sampler'] = str(node.get_editor_property('sampler_type'))
        if kind == 'ComponentMask':
            data['mask'] = ''.join(k for k in 'rgba' if node.get_editor_property(k))
        if kind == 'NamedRerouteUsage':
            ref = ME.get_named_reroute_declaration(node)
            data['declaration'] = ref.get_name() if ref else None
        result[node.get_name()] = data
    return result


def statistics(mat):
    values = ME.get_statistics(mat)
    return {k:int(values.get_editor_property(k)) for k in
            ('num_pixel_shader_instructions','num_vertex_shader_instructions','num_samplers')}


def verify_source_graph(nodes):
    """沿父图的实际接线验证遮罩。A、B 三个开关的 true 引脚必须分别通向 R、G、B。"""
    result = {}
    for layer in 'AB':
        roots = [v for v in nodes.values() if v['type']=='MakeMaterialAttributes'
                 and 'Metallic' in v['inputs']
                 and nodes[v['inputs']['Metallic'][0]].get('parameter') == 'Use Metallic? '+layer]
        require(len(roots)==1, (layer,'找不到属性输出'))
        root = roots[0]
        routes = result[layer] = {}
        for output, channel in [('AmbientOcclusion','r'), ('Roughness','g'), ('Metallic','b')]:
            pending = [(root['inputs'][output][0], [])]
            while pending:
                key, trail = pending.pop()
                if key in trail:
                    continue
                node = nodes[key]
                trail = trail + [key]
                param, kind = node.get('parameter'), node['type']
                inputs = node['inputs']
                if param == 'MaskORM '+layer:
                    require('SAMPLERTYPE_LINEAR_COLOR' in node['sampler'], key)
                    require(any(nodes[k].get('mask') == channel for k in trail), (output,trail))
                    require(any(nodes[k].get('parameter') == 'Use Mask? '+layer for k in trail),trail)
                    routes[output] = dict(source=param, channel=channel, path=trail)
                    break
                if kind == 'StaticSwitchParameter':
                    edges = [inputs['True']]
                elif kind == 'MaterialFunctionCall' and 'Texture' in inputs:
                    edges = [inputs['Texture']]
                else:
                    edges = inputs.values()
                pending.extend((src,trail) for src,_ in edges)
            require(output in routes, (layer,output,'未追踪到 MaskORM'))
    return result


def verify_glass(mat):
    """从磁盘回读透射输出接线、参数和实际编译结果。"""
    import architectural_glass
    key = mat.get_name()
    pane = architectural_glass.PANES[key]
    info = describe(mat)
    require(info['ism'] and 'MSM_THIN_TRANSLUCENT' in info['lit'] and 'BLEND_TRANSLUCENT' in info['blend']
            and 'TLM_SURFACE_PER_PIXEL_LIGHTING' in info['lighting'],key)
    require(mat.get_editor_property('screen_space_reflections') and
            mat.get_editor_property('refraction_method') == u.RefractionMode.RM_NONE,key)
    require(mat.get_editor_property('two_sided') == pane.two_sided,key)
    channels = info['ports']
    require(channels['METALLIC']['value']==0 and channels['SPECULAR']['value']==.5,key)
    for port,name,value in [('OPACITY','Transparency',pane.opacity),('ROUGHNESS','GlassRoughness',pane.roughness)]:
        require(channels[port]['name']==name and abs(channels[port]['value']-value)<1.e-5,(key,port))
    thin, = [n for n in ME.get_material_expressions(mat) if isinstance(n,u.MaterialExpressionThinTranslucentMaterialOutput)]
    tint = ME.get_inputs_for_material_expression(mat,thin)[0]
    require(isinstance(tint,u.MaterialExpressionVectorParameter) and
            str(tint.get_editor_property('parameter_name'))=='GlassTransmission',key)
    rgb = encode(tint.get_editor_property('default_value'))[:3]
    require(all(0 < v <= 1 and abs(v-ref)<1.e-5 for v,ref in zip(rgb,pane.transmission)),key)
    info.update(f0=.04,transmission=rgb,twoSided=pane.two_sided,ssr=True,stats=statistics(mat))
    require(info['stats']['num_pixel_shader_instructions']>0,key)
    return info


def verify(report):
    before = json.loads((OUT/'PBRBefore.json').read_text(encoding='utf-8'))
    build = json.loads((OUT/'PBRBuild.json').read_text(encoding='utf-8'))
    require(before['ok'] and build['ok'], '需要成功的读取和构建报告')
    report['channels'] = build['channels']
    report['masterORM'] = verify_source_graph(before['masterExpressions'])
    hashes = report['hashes']
    hashes.update({CE+name:sha(CE+name) for name in build['channels']})
    require(all(hashes[p] == before['hashes'][p] for p in before['protected']), '父材质或特效被改写')
    require(hashes == build['hashes'], '构建报告与重新加载的文件不一致')
    report['changed'] = [p for p in hashes if hashes[p] != before['hashes'].get(p)]
    report['unchanged'] = [p for p in hashes if hashes[p] == before['hashes'].get(p)]
    report['existingDiff'] = {}
    report['textures'] = {}
    report['layerCount'] = 0
    rows = report['materials']
    for path in OLD+NEW[:2]:
        mat, info = asset(path), rows[path]
        require(info['parent'] == MASTER and info['ism'] and 'MSM_DEFAULT_LIT' in info['lit']
                and 'BLEND_OPAQUE' in info['blend'],path)
        info['stats'] = statistics(mat)
        used = info['usedTextures'] = sorted(encode(t) for t in ME.get_material_used_textures(mat) if t)
        switches, scalars = info['static_switch'], info['scalar']
        require(switches['UseOldVertexBlending?'] and not switches['Third Material Layer?']
                and not switches['CH01 Brick FourWay Mode'], (path, '分层模式'))
        info['maps'] = {}
        if path in OLD:
            baseline = before['materials'][path]
            diff = {k:[v,info[kind][k]] for kind in ('texture','static_switch','vector','scalar')
                    for k,v in baseline[kind].items() if info[kind][k] != v}
            allowed = {'Use AO? '+layer for layer in info['layers']}
            if path == CITY+'MI_City_Surface':
                allowed.update({'Normal A','Roughness Strength A','MaskORM A','MaskORM B'})
                allowed.update(prefix+layer for layer in 'AB' for prefix in
                               ('Use Mask? ','Use Metallic? ','Use Specular? '))
            require(diff.keys() <= allowed, (path,'未授权差异',diff))
            report['existingDiff'][path] = diff
        if path in NEW:
            facade = path == NEW[0]
            require(info['layers']==('AB' if facade else 'A'), (path, 'A/B'))
            require(switches['Triplanar? A'] != facade and not switches['Triplanar Local Space? A'],path)
            if facade:
                require(not switches['Triplanar? B'] and
                        all(info['vector']['Tiling '+s] == [1.,1.,0.,0.] for s in 'AB'),path)
            else:
                require(abs(scalars['Size A']-.25)<1.e-5 and not switches['Extra Size & Offset Options? A'],path)
        for layer in info['layers']:
            require(all(switches[key+layer] for key in ('Use Mask? ','Use AO? ','Use Metallic? ',
                                                       'Use Specular? ')), (path,layer,'开关'))
            require(all(scalars[key+layer] > 0. for key in ('AO Intensity ','AO Power ','Normal Strength ',
                                                          'Specular Strength ','Roughness Strength ')), (path,layer,'强度'))
            sample = info['maps'][layer] = {}
            for key, role in (('Albedo Color ','BC'),('Normal ','N'),('MaskORM ','ORM')):
                t = info['texture'][key+layer]
                require(t and t.startswith('/Game/AI_layout/'),(path,key,layer,t))
                if path in NEW:
                    require(t==TEX+('Tile_' if layer=='A' else 'Trim_')+role,(path,layer,role,t))
                require(t in used, (path,layer,'编译后未取样',t,used))
                sample[role] = t
                if t not in report['textures']:
                    obj = asset(t)
                    report['textures'][t] = dict(srgb=obj.get_editor_property('srgb'),
                                                compression=str(obj.get_editor_property('compression_settings')),
                                                flipGreen=bool(obj.get_editor_property('flip_green_channel')),
                                                virtual=bool(obj.get_editor_property('virtual_texture_streaming')),
                                                sha256=sha(t))
                tex = report['textures'][t]
                require(tex['srgb'] == (role=='BC') and not tex['virtual'],(t,tex))
                if role=='N':
                    require('TC_NORMALMAP' in tex['compression'] and not tex['flipGreen'],(t,tex))
            report['layerCount'] += 1
    city = rows[CITY+'MI_City_Surface']['maps']
    require(city['A']['ORM'] == CE+'T_CE_Concrete_ORM' and city['B']['ORM']==CE+'T_CE_CityTrim_ORM', city)
    for path in GLASS+NEW[2:]:
        info = rows[path]
        info['stats'] = statistics(asset(path))
        require(info['ism'] and 'BLEND_TRANSLUCENT' in info['blend']
                and 'TLM_SURFACE_PER_PIXEL_LIGHTING' in info['lighting'], path)
        channels = info['ports']
        require(set(channels) >= {'BASE_COLOR','METALLIC','SPECULAR','ROUGHNESS','OPACITY'}, path)
        require(channels['METALLIC']['value'] == 0. and channels['SPECULAR']['value'] == .5, path)
        if path == NEW[3]:
            require('MSM_DEFAULT_LIT' in info['lit'] and 'EMISSIVE_COLOR' in channels and channels['ROUGHNESS']['value']>.2,path)
        else:
            info.update(verify_glass(asset(path)))
        if path in GLASS:
            base = before['materials'][path]['ports']
            report['existingDiff'][path] = {k:[base[k].get('value'),v.get('value')]
                                            for k,v in channels.items() if k in base and v!=base[k]}


def scan(report):
    u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
    report['materials'] = rows = {}
    report['hashes'] = {p:sha(p) for p in [MASTER]+OLD+GLASS+FX+NEW}
    report['plannedExisting'] = OLD+GLASS
    report['plannedNew'] = NEW
    report['protected'] = [MASTER]+FX
    for path in [MASTER]+OLD+GLASS+FX+NEW:
        if path in NEW and STAGE == 'Before' and not EA.does_asset_exist(path):
            continue
        mat = asset(path)
        rows[path] = describe(mat)
    if STAGE == 'Before':
        report['masterExpressions'] = graph(asset(MASTER))
    else:
        verify(report)
    report['ok'] = True


if __name__ == '__main__':
    guard()
    require(STAGE in ('Before', 'After'), STAGE)
    report = dict(ok=False, stage=STAGE, engine=u.SystemLibrary.get_engine_version())
    try:
        scan(report)
    except Exception:
        report['error'] = traceback.format_exc()
        raise
    finally:
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT/('PBR'+STAGE+'.json')).write_text(json.dumps(report, ensure_ascii=False, indent=2),encoding='utf-8')
        u.log('CITY_PBR_CHECK ' + STAGE + ' ' + str(report['ok']))
