"""在同一张不透明表面上用顶点色 R 在墙面与型材条带间切换。"""
import bpy
from hudson import HERE

def material(name,base=(.15,.14,.12),rough=.48):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nt=m.node_tree
    bs=nt.nodes.get('Principled BSDF')
    m.diffuse_color=(*base,1)
    bs.inputs['Base Color'].default_value=(*base,1)
    bs.inputs['Roughness'].default_value=rough
    bs.location=(720,160)
    nt.nodes.get('Material Output').location=(1070,160)
    return m,nt,bs

def surface():
    mat,t,b=material('MI_HD_Facade')
    link=t.links.new
    def node(ty,x,y):
        a=t.nodes.new('ShaderNode'+ty); a.location=(x,y);return a
    def sample(group,suffix,x,y):
        a=node('TexImage',x,y)
        f=HERE/'Textures'/(group+'_'+suffix+'.png')
        a.image=bpy.data.images.load(str(f),check_existing=True)
        a.image.colorspace_settings.name='sRGB' if suffix=='BC' else 'Non-Color'
        a.label=group+' · '+suffix
        return a.outputs[0]
    c=node('VertexColor',-1820,870); c.layer_name='Col'
    cols=node('SeparateColor',-1550,870)
    link(c.outputs[0],cols.inputs[0])
    def mix(a,v,mask,x,y):
        n=node('MixRGB',x,y)
        link(mask,n.inputs[0]);link(a,n.inputs[1]);link(v,n.inputs[2]);return n.outputs[0]
    def channel(suffix,y):
        base=sample('Brick',suffix,-1830,y)
        cut=sample('Stone',suffix,-1510,y)
        tile=mix(base,cut,cols.outputs[1],-1170,y)
        return mix(tile,sample('Trim',suffix,-943,y),cols.outputs[0],-595,y)
    bc=channel('BC',530)
    orm=channel('ORM',165)
    n=channel('N',-214)
    mask=node('SeparateColor',-340,126);link(orm,mask.inputs[0])
    link(mask.outputs[1],b.inputs['Roughness'])
    link(mask.outputs[2],b.inputs['Metallic'])
    # 预览时对微凹处作局部遮蔽。色图不带阴影。
    ao=node('MixRGB',-110,497); ao.blend_type='MULTIPLY'
    ao.inputs[0].default_value=.62;link(bc,ao.inputs[1]);link(mask.outputs[0],ao.inputs[2])
    # B 为几何积垢遮罩，只落在滴水区及挑檐下部，保持方向一致。
    weather=node('MixRGB',185,500);weather.blend_type='MULTIPLY'
    link(cols.outputs[2],weather.inputs[0]);link(ao.outputs[0],weather.inputs[1])
    weather.inputs[2].default_value=(.32,.29,.27,1)
    # 世界坐标只用于局部烟尘与细雨渍，打断重复开间的同色区域。
    pos=node('NewGeometry',-866,1160)
    scale=node('VectorMath',-585,1100);scale.operation='MULTIPLY'
    scale.inputs[1].default_value=(2.1,1.75,.37)
    link(pos.outputs['Position'],scale.inputs[0])
    dirt=node('TexNoise',-311,1144)
    dirt.inputs['Scale'].default_value=3.7;dirt.inputs['Detail'].default_value=6
    dirt.inputs['Roughness'].default_value=.746
    link(scale.outputs[0],dirt.inputs[0])
    adjust=node('MapRange',-63,1000)
    adjust.inputs[1].default_value=.35;adjust.inputs[2].default_value=.69
    adjust.inputs[3].default_value=0;adjust.inputs[4].default_value=.79
    link(dirt.outputs['Fac'],adjust.inputs[0])
    soot=node('MixRGB',464,795);soot.blend_type='MULTIPLY'
    link(adjust.outputs[0],soot.inputs[0]);link(weather.outputs[0],soot.inputs[1])
    soot.inputs[2].default_value=(.36,.41,.47,1.)
    # A=0 仅用于摄影山墙的旧漆字。仍然采样砖纹的法线与粗糙度。
    wear=node('MixRGB',88,1434);wear.blend_type='SCREEN'
    link(adjust.outputs[0],wear.inputs[0]);link(soot.outputs[0],wear.inputs[1])
    wear.inputs[2].default_value=(.52,.46,.345,1)
    aged=mix(wear.outputs[0],soot.outputs[0],c.outputs['Alpha'],693,1080)
    link(aged,b.inputs['Base Color'])
    split=node('SeparateColor',-332,-215);link(n,split.inputs[0])
    inv=node('Math',-106,-404);inv.operation='SUBTRACT';inv.inputs[0].default_value=1
    link(split.outputs[1],inv.inputs[1])
    comb=node('CombineColor',83,-226)
    for j in range(3):link(inv.outputs[0] if j==1 else split.outputs[j],comb.inputs[j])
    surf=node('NormalMap',355,-114);link(comb.outputs[0],surf.inputs['Color']);link(surf.outputs[0],b.inputs['Normal'])
    return mat

def glazing():
    m,t,b=material('M_HD_CylinderGlass',(.13,.165,.18),.089)
    b.inputs['Metallic'].default_value=.82
    mix=t.nodes.new('ShaderNodeMixShader');mix.location=(1060,300)
    glass=t.nodes.new('ShaderNodeBsdfTransparent');glass.location=(730,445)
    glass.inputs[0].default_value=(.96,.99,1,1)
    path=t.nodes.new('ShaderNodeLightPath');path.location=(-530,600)
    edge=t.nodes.new('ShaderNodeLayerWeight');edge.location=(-550,40)
    edge.inputs[0].default_value=.28
    tint=t.nodes.new('ShaderNodeMapRange');tint.location=(-305,97)
    tint.inputs[3].default_value=.098;tint.inputs[4].default_value=.57
    raw=t.nodes.new('ShaderNodeMath');raw.operation='SUBTRACT';raw.use_clamp=True;raw.location=(295,464)
    tex=t.nodes.new('ShaderNodeTexCoord');tex.location=(-890,-250)
    imp=t.nodes.new('ShaderNodeTexNoise');imp.location=(-620,-265)
    imp.inputs['Scale'].default_value=3.45;imp.inputs['Detail'].default_value=4
    bump=t.nodes.new('ShaderNodeBump');bump.location=(-198,-303)
    bump.inputs['Strength'].default_value=.11;bump.inputs['Distance'].default_value=.008
    t.links.new(tex.outputs['Object'],imp.inputs[0]);t.links.new(imp.outputs[0],bump.inputs['Height'])
    t.links.new(bump.outputs[0],b.inputs['Normal'])
    t.links.new(edge.outputs['Fresnel'],tint.inputs[0])
    t.links.new(tint.outputs[0],raw.inputs[0]);t.links.new(path.outputs['Is Shadow Ray'],raw.inputs[1])
    t.links.new(raw.outputs[0],mix.inputs[0]);t.links.new(glass.outputs[0],mix.inputs[1]);t.links.new(b.outputs[0],mix.inputs[2])
    out=t.nodes.get('Material Output');out.location=(1320,300);t.links.new(mix.outputs[0],out.inputs[0])
    return m
def all_mats():
    m,t,b=material('M_HD_Opal',(.85,.59,.27),.27)
    b.inputs['Emission Color'].default_value=(1.,.49,.155,1.)
    b.inputs['Emission Strength'].default_value=3.7
    return [surface(),glazing(),m]
