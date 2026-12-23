"""共用 M_BlendMaster 内墙 UV 变体。染色仅分配按材质和颜色复用的动态实例。"""
import re
import unreal as u
from city_finishes import _LEGACY, _linear

_BASE='/Game/AI_layout/CityEditor/InteriorPanel/'
_SOURCE=_BASE+'MI_CE_InteriorPanel'
# sRGB 参考色来自源贴图通道均值，保留明暗、细木纹、粗糙度和凹凸。
_PRESETS={'oak':('Oak','#A17E57',.93,.72),'walnut':('Walnut','#726E69',1.,.75),
          'plaster':('Plaster','#ABA3A0',1.,.45),'trim':('Trim','#FFFFFF',1.,1.)}


def material(palette,role):
    key=(_SOURCE,role)
    if key in palette.instances:
        return palette.instances[key]
    if role=='ip_trim':
        kind,color='trim','#FFFFFF'
    else:
        match=re.fullmatch(r'ip_(plaster|oak|walnut|stone|brick|metal|concrete)_([0-9A-F]{6})',role)
        if not match:
            raise ValueError('内墙饰面参数不合法')
        kind,color=match[1],'#'+match[2]
    if kind in _PRESETS:
        group,ref,rough,normal=_PRESETS[kind]
        paths=[_BASE+'T_IP_'+group+'_'+tag for tag in ('BC','N','ORM')]
        spec=.5
    else:
        item=_LEGACY[kind]
        paths=[item.color_map,item.normal_map,item.orm_map]
        ref,rough,normal,spec=item.reference,item.roughness,item.normal,item.specular
    mid=palette._dynamic(palette._load(_SOURCE,u.MaterialInstanceConstant))
    for param,path in zip(('Albedo Color A','Normal A','MaskORM A'),paths):
        mid.set_texture_parameter_value(param,palette._load(path,u.Texture2D))
    mid.set_scalar_parameter_value('Normal Strength A',normal)
    mid.set_scalar_parameter_value('Roughness Strength A',rough)
    mid.set_scalar_parameter_value('Specular Strength A',spec)
    rgb=[target/base for target,base in zip(_linear(color),_linear(ref))]
    mid.set_vector_parameter_value('Albedo Tint A',u.LinearColor(*rgb,1.))
    palette.instances[key]=mid
    return mid
