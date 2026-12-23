"""UE 编辑器的建筑薄玻璃生成源。仅构图和设置实例参数，保存由各系列发布器负责。"""

from typing import NamedTuple

import unreal as u


class Pane(NamedTuple):
    # 线性 RGB 表示法向穿过玻璃的介质透过率。界面反射由 Thin Translucent 计算。
    transmission: tuple
    roughness: float
    opacity: float
    two_sided: bool = True


# 保留已发布的四个 Material 路径，现有静态网格、旧存档和动态实例直接复用。
PANES = {
    'M_CE_Glass': Pane((.930, .977, .970), .069, .018, False),
    'M_City_Glass': Pane((.898, .964, .966), .076, .021, False),
    'M_Rain_Glazing': Pane((.954, .984, .980), .056, .012),
    'M_Rain_Guard': Pane((.814, .947, .911), .089, .027),
}


def build(mat):
    """从同一张节点图重建指定旧路径。清玻璃用逐像素高光，避免平窗的整幅屏幕折射。"""
    preset = PANES[mat.get_name()]
    edit = u.MaterialEditingLibrary
    # 5.9 会在创建节点时编译中间状态。薄玻璃输出接好后再启用对应着色模型。
    mat.set_editor_property('shading_model', u.MaterialShadingModel.MSM_DEFAULT_LIT)
    edit.delete_all_material_expressions(mat)
    mat.set_editor_properties(dict(
        blend_mode=u.BlendMode.BLEND_TRANSLUCENT,
        translucency_lighting_mode=u.TranslucencyLightingMode.TLM_SURFACE_PER_PIXEL_LIGHTING,
        screen_space_reflections=True, refraction_method=u.RefractionMode.RM_NONE,
        used_with_instanced_static_meshes=True, two_sided=preset.two_sided))

    def node(kind, x, y, **props):
        expr = edit.create_material_expression(mat, getattr(u, 'MaterialExpression'+kind), x, y)
        if not expr:
            raise RuntimeError('创建玻璃节点失败 '+kind)
        if props:
            expr.set_editor_properties(props)
        return expr

    def output(port, expr):
        if not edit.connect_material_property(expr, '', getattr(u.MaterialProperty, 'MP_'+port)):
            raise RuntimeError('无法连接玻璃输出 '+port)

    def scalar(name, y, value, desc):
        return node('ScalarParameter', -450, y, group='建筑玻璃', parameter_name=name,
                    default_value=value, slider_min=0., slider_max=1., desc=desc)

    output('BASE_COLOR', node('Constant3Vector', -450, -525, constant=u.LinearColor(.10, .12, .12, 1.)))
    output('METALLIC', node('Constant', -450, -310, r=0.))
    output('SPECULAR', node('Constant', -450, -150, r=.5))
    output('ROUGHNESS', scalar('GlassRoughness', 10, preset.roughness, '表面粗糙度，越小倒影越清晰'))
    # 保持 P1 已导入实例的旧参数语义。这里是表面薄灰的不透明度，透色由独立输出控制。
    output('OPACITY', scalar('Transparency', 210, preset.opacity, '表面不透明度，清玻璃接近 0'))
    tint = node('VectorParameter', -850, 470, parameter_name='GlassTransmission', group='建筑玻璃',
                default_value=u.LinearColor(*preset.transmission, 1.), desc='法向透射颜色，线性 RGB 取值大于 0 且不超过 1')
    thin = node('ThinTranslucentMaterialOutput', -395, 485)
    if not edit.connect_material_expressions(tint, 'RGB', thin, 'TransmittanceColor'):
        raise RuntimeError('薄玻璃透射颜色未接通')
    mat.set_editor_property('shading_model', u.MaterialShadingModel.MSM_THIN_TRANSLUCENT)
    edit.recompile_material(mat)
    return mat
