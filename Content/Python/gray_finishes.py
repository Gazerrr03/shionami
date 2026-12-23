"""灰空间铺地、分面和屋顶饰面。尺寸和纹理周期独立，共享世界投射母实例。"""
import unreal as u
from city_finishes import _CE, _PROJECTED, _linear


# 依次为现有贴图组、参考色、目标色、以厘米计的平铺周期、粗糙度、法线和高光强度。
_FLOORS={
    'zone_wood': ('Oak', '#A17E57', '#B5845C', 180., .93, .72, .50),
    'zone_soft': ('Plaster', '#ABA3A0', '#63898A', 160., 1.05, .35, .35),
}


def material(palette,role):
    """石板、橡木和青灰哑光地坪各复用一个临时实例，不改变建筑外墙颜色。"""
    if role=='zone_stone':
        return palette._surface('paving','#CEC4AD')
    if role not in _FLOORS:
        raise ValueError('未知灰空间铺地')
    return _projected(palette,role,_FLOORS[role][2])


def envelope_material(palette,role):
    """透明护栏沿用玻璃。实面按材种、色号复用 M_BlendMaster 动态实例。"""
    from city_envelope import ROLE
    match=ROLE.fullmatch(role)
    if not match:
        raise ValueError('未知立面或屋顶饰面')
    kind,hex_color=match.groups()
    tint='#'+hex_color
    if kind=='oak':
        return _projected(palette,'zone_wood',tint)
    return palette._surface(kind,tint)


def opening_material(palette,opening):
    """遮罩参数按整栋共用。起始楼层由各窗片的实例数据指定，不拆分材质批次。"""
    from city_envelope import OPENING_STYLES
    path=_CE+'M_CE_OpeningInterior'
    params={'MaskWidth':opening['widthPct']/100.,'MaskHeight':opening['heightPct']/100.,
            'MaskX':opening['offsetX']/100.,'MaskY':opening['offsetY']/100.,
            'MaskStyle':float(OPENING_STYLES.index(opening['style']))}
    key=(path,*params.values())
    if key not in palette.instances:
        mid=palette._dynamic(palette._load(path,u.Material),opaque=False)
        for name,value in params.items():
            mid.set_scalar_parameter_value(name,value)
        palette.instances[key]=mid
    return palette.instances[key]


def _projected(palette,role,tint):
    key=(_PROJECTED,role,tint)
    if key in palette.instances:
        return palette.instances[key]
    group,ref,_,period,rough,normal,spec=_FLOORS[role]
    mid=palette._dynamic(palette._load(_PROJECTED,u.MaterialInstanceConstant))
    path=_CE+'InteriorPanel/T_IP_'+group+'_'
    for param,suffix in (('Albedo Color A','BC'),('Normal A','N'),('MaskORM A','ORM')):
        mid.set_texture_parameter_value(param,palette._load(path+suffix,u.Texture2D))
    mid.set_scalar_parameter_value('Size A',100./period)
    mid.set_scalar_parameter_value('Roughness Strength A',rough)
    mid.set_scalar_parameter_value('Normal Strength A',normal)
    mid.set_scalar_parameter_value('Specular Strength A',spec)
    rgb=[target/base for target,base in zip(_linear(tint),_linear(ref))]
    mid.set_vector_parameter_value('Albedo Tint A',u.LinearColor(*rgb,1.))
    palette.instances[key]=mid
    return mid
