"""为 Hudson 街区构造世界空间三向路面材质。由调用方决定是否保存资产。"""

# 保持 RainCrossing/metric_uv.py 的实际重复长度和 materials_ue.py 的 A 层设置。
_SURFACES = {
    'road': ('M_HD_StreetAsphalt', 'Asphalt', 950.0),
    'walk': ('M_HD_StreetPaving', 'Sidewalk', 240.0),
}
_TEXTURES = '/Game/AI_layout/RainCrossing/Textures/T_Rain_'
_PINS = ('BASE_COLOR', 'AMBIENT_OCCLUSION', 'ROUGHNESS', 'METALLIC', 'NORMAL', 'SPECULAR')

# 每个投影的 U 正向随面翻转，使 U、V 与外法线构成右手基。
# 由 UE 的普通 Normal 采样器负责法线解码。将各轴斜率转为世界梯度后，
# 去掉垂直于表面的分量，保证平法线贴图在斜坡和倒角处也准确还原几何法线。
_WORLD_NORMAL = """
float2 sx = SampleX.xy / max(0.2, SampleX.z);
float2 sy = SampleY.xy / max(0.2, SampleY.z);
float2 sz = SampleZ.xy / max(0.2, SampleZ.z);
float3 g = Weights.x * float3(0, sx.x * Facing.x, sx.y)
         + Weights.y * float3(sy.y, 0, sy.x * Facing.y)
         + Weights.z * float3(sz.x * Facing.z, sz.y, 0);
return normalize(Geom + Strength * (g - Geom * dot(Geom, g)));
"""


def _create(ue, dest, name, source, period):
    lib = ue.MaterialEditingLibrary
    textures = {}
    for suffix in ('BC', 'ORM', 'N'):
        path = _TEXTURES + source + '_' + suffix
        textures[suffix] = ue.load_asset(path)
        if not isinstance(textures[suffix], ue.Texture2D):
            raise RuntimeError('未找到路面贴图 ' + path)
    if ue.EditorAssetLibrary.does_asset_exist(dest+'/'+name):
        mat=ue.load_asset(dest+'/'+name)
        lib.delete_all_material_expressions(mat)
    else:
        mat = ue.AssetToolsHelpers.get_asset_tools().create_asset(name, dest, ue.Material, ue.MaterialFactoryNew())
    if not mat:
        raise RuntimeError('不能创建路面材质 ' + name)
    mat.set_editor_properties(dict(used_with_instanced_static_meshes=True, tangent_space_normal=False,
                                   two_sided=False, blend_mode=ue.BlendMode.BLEND_OPAQUE,
                                   shading_model=ue.MaterialShadingModel.MSM_DEFAULT_LIT))

    def node(kind, **props):
        obj = lib.create_material_expression(mat, getattr(ue, 'MaterialExpression' + kind), -800, 0)
        if props:
            obj.set_editor_properties(props)
        return obj

    def connect(src, dst, pin=''):
        if not lib.connect_material_expressions(src, '', dst, pin):
            raise RuntimeError((name, src, dst, pin))

    def custom(label, code, size=3, **inputs):
        pins = []
        for key in inputs:
            pin = ue.CustomInput()
            pin.set_editor_property('input_name', key)
            pins.append(pin)
        expr = node('Custom', description=label, code=code, inputs=pins,
                    output_type=getattr(ue.CustomMaterialOutputType, 'CMOT_FLOAT' + str(size)))
        for key, src in inputs.items():
            connect(src, expr, key)
        return expr

    def scalar(label, value):
        return node('ScalarParameter', parameter_name=label, default_value=value)

    # WorldPosition 默认绝对世界厘米。连续坐标交给贴图平铺，保留跨接缝的 mip 导数。
    # 使用几何法线而非 PixelNormalWS，避免法线输出形成自引用。
    pos = node('Divide')
    connect(node('WorldPosition'), pos, 'A')
    connect(scalar('Tile Size (cm)', period), pos, 'B')
    geom = node('Normalize')
    connect(node('VertexNormalWS'), geom)
    facing = custom('投影朝向', 'return step(0.0, Geom) * 2.0 - 1.0;', Geom=geom)
    weights = custom('按几何法线四次方加权',
                     'float3 w=Geom*Geom; w*=w; return w/max(w.x+w.y+w.z,1e-6);', Geom=geom)
    uvs = {}
    for axis, pair in [('x', 'yz'), ('y', 'zx'), ('z', 'xy')]:
        code = f'return Pos.{pair} * float2(Facing.{axis}, 1.0);'
        uvs[axis] = custom('世界投影 ' + axis.upper(), code, 2, Pos=pos, Facing=facing)

    def samples(suffix, sampler):
        result = dict(Weights=weights)
        for axis, uv in uvs.items():
            tex = node('TextureSample', texture=textures[suffix],
                       sampler_type=getattr(ue.MaterialSamplerType, 'SAMPLERTYPE_' + sampler))
            connect(uv, tex, 'UVs')
            result['Sample' + axis.upper()] = tex
        return result

    mix = 'return SampleX * Weights.x + SampleY * Weights.y + SampleZ * Weights.z;'
    color = custom('三向底色', mix, **samples('BC', 'COLOR'))
    orm = custom('三向遮蔽、粗糙度、金属度', mix, **samples('ORM', 'MASKS'))
    normal = custom('三向世界法线', _WORLD_NORMAL, Geom=geom, Facing=facing,
                    Strength=scalar('Normal Strength A', 0.80), **samples('N', 'NORMAL'))

    # 原雨景有水膜。晴天保留骨料起伏，把粗糙度映射到干燥路面的范围。
    asphalt=source=='Asphalt'
    tint='float3(0.78,0.80,0.84)' if asphalt else 'float3(0.82,0.81,0.79)'
    color=custom('晴天路面色','return Albedo * '+tint+';', Albedo=color)
    rough=custom('干燥路面粗糙度','return 0.57+0.32*Packed.g;' if asphalt else 'return 0.52+0.36*Packed.g;',1,Packed=orm)
    outputs = dict(BASE_COLOR=color, NORMAL=normal, SPECULAR=scalar('Specular Strength A', 0.30), ROUGHNESS=rough)
    for channel, prop in enumerate(('AMBIENT_OCCLUSION', 'ROUGHNESS', 'METALLIC')):
        if prop=='ROUGHNESS':continue
        mask = node('ComponentMask', r=channel == 0, g=channel == 1, b=channel == 2, a=False)
        connect(orm, mask)
        outputs[prop] = mask
    for key, src in outputs.items():
        if not lib.connect_material_property(src, '', getattr(ue.MaterialProperty, 'MP_' + key)):
            raise RuntimeError((name, key))
    lib.layout_material_expressions(mat)
    lib.recompile_material(mat)
    return mat


def build_roads(ue, dest, rebuild=False):
    """按 road / walk 返回两个材质，复用目标目录中已建材质，不改动原贴图或材质实例。"""
    dest = dest.rstrip('/')
    result = {}
    for key, (name, source, period) in _SURFACES.items():
        path = dest + '/' + name
        mat = (ue.load_asset(path) if not rebuild and ue.EditorAssetLibrary.does_asset_exist(path)
               else _create(ue, dest, name, source, period))
        if (not isinstance(mat, ue.Material) or mat.get_editor_property('tangent_space_normal')
                or not mat.get_editor_property('used_with_instanced_static_meshes')
                or not all(ue.MaterialEditingLibrary.get_material_property_input_node(
                    mat, getattr(ue.MaterialProperty, 'MP_' + pin)) for pin in _PINS)):
            raise RuntimeError('路面材质类型、实例支持或输出未通过检查 ' + path)
        result[key] = mat
    return result
