"""Art direction shared across every shot. Sun shadows and reflections are ray traced.

Swatches in sRGB, calculations in scene linear. A fill term simulates reflected skylight
with baked local ambient occlusion; this keeps foliage and hairline wires stable at 60 Hz.
"""
from math import pi, sin, cos
from pathlib import Path
import bpy
from mathutils import Vector

from kit import DATA, ART, PLAIN, ROAD, WATER, PRINT, LITPRINT, GLASS, LIGHT, LEAF, GLINT, SCREEN, FOAM, MIRROR, CRYSTAL

MATERIALS={}
IMAGES={}
NAMES={0:'染　• pigments',ROAD:'雨　• wet asphalt',PRINT:'墨　• lettering',LITPRINT:'行灯　• shop lamps',
       GLASS:'水色　• windows',LIGHT:'灯　• glow',LEAF:'葉　• petals',
       SCREEN:'障子　• shoji',GLINT:'光　• glints',FOAM:'泡　• foam',WATER:'凪　• inland sea',MIRROR:'銀　• polished',CRYSTAL:'瑠璃　• handblown glass'}
# Parameter blends are named for straightforward editing in the .blend file.
PALETTE={
    'azur': dict(time=0.,sky=1.1,sun=(.48,-.58,.78),energy=3.48,tint=(1.,.917,.77),fill=(.244,.315,.477),haze=(.213,.471,.816),fall=.00046),
    'morning':dict(time=.08,sky=1.15,sun=(.78,-.57,.37),energy=3.85,tint=(1.,.80,.54),fill=(.295,.345,.508),haze=(.433,.568,.884),fall=.00052),
    'hikari':dict(time=.017,sky=1.063,sun=(-.735,-.428,.673),energy=4.23,tint=(1.,.862,.657),fill=(.274,.356,.49),haze=(.285,.512,.821),fall=.00045),
    'apricot':dict(time=.65,sky=1.32,sun=(-.9,-.5,.32),energy=4.28,tint=(1.,.571,.29),fill=(.27,.274,.478),haze=(.65,.369,.32),fall=.00057),
    'indigo':dict(time=1.,sky=.72,sun=(-.8,-.24,.31),energy=.38,tint=(.49,.51,1.),fill=(.073,.113,.253),haze=(.115,.173,.412),fall=.00090),
    'night':dict(time=1.,sky=.39,sun=(.26,-.564,.74),energy=.16,tint=(.40,.52,1.),fill=(.04,.063,.16),haze=(.047,.094,.25),fall=.00087),
}


def image(path):
    name=path.name
    if name not in IMAGES:
        IMAGES[name]=bpy.data.images.load(str(path.resolve()),check_existing=True)
    return IMAGES[name]


class Graph:
    def __init__(self,mat):
        self.t=mat.node_tree
        self.t.nodes.clear()
        self.placement={}
        self.used={}
    def node(self,kind,name=None):
        node=self.t.nodes.new('ShaderNode'+kind)
        if name:
            node.name=node.label=name
        return node
    def apply(self,socket,value):
        if hasattr(value,'node'):
            self.t.links.new(value,socket)
        else:
            socket.default_value=value
    def val(self,name,vector=False):
        if name not in self.used:
            n=self.node('RGB' if vector else 'Value',name)
            self.used[name]=n.outputs[0]
        return self.used[name]
    def math(self,op,a,b=None,c=None):
        n=self.node('Math')
        n.operation=op
        for i,v in enumerate((a,b,c)):
            if v is not None:self.apply(n.inputs[i],v)
        return n.outputs[0]
    def vec(self,op,a,b):
        n=self.node('VectorMath')
        n.operation=op
        self.apply(n.inputs[0],a)
        self.apply(n.inputs[3 if op=='SCALE' else 1],b)
        return n.outputs[0]
    def xyz(self,x,y,z=0.):
        n=self.node('CombineXYZ')
        for i,v in enumerate((x,y,z)): self.apply(n.inputs[i],v)
        return n.outputs[0]
    def parts(self,v):
        n=self.node('SeparateXYZ')
        self.apply(n.inputs[0],v)
        return n.outputs
    def mix(self,f,a,b):
        n=self.node('MixRGB')
        for i,v in enumerate((f,a,b)): self.apply(n.inputs[i],v)
        return n.outputs[0]
    def tex(self,img,uv):
        n=self.node('TexImage')
        n.image=image(img)
        n.extension='REPEAT'
        n.interpolation='Linear'
        self.apply(n.inputs['Vector'],uv)
        return n.outputs[0]
    def emit(self,c,strength=1.):
        n=self.node('Emission')
        self.apply(n.inputs[0],c)
        self.apply(n.inputs[1],strength)
        return n.outputs[0]
    def diffuse(self,c):
        n=self.node('BsdfDiffuse')
        self.apply(n.inputs[0],c)
        return n.outputs[0]
    def combine(self,a,b):
        n=self.node('AddShader')
        self.apply(n.inputs[0],a)
        self.apply(n.inputs[1],b)
        return n.outputs[0]
    def blend(self,f,a,b):
        n=self.node('MixShader')
        for i,v in enumerate((f,a,b)):self.apply(n.inputs[i],v)
        return n.outputs[0]
    def finish(self,s,world=False):
        o=self.node('OutputWorld' if world else 'OutputMaterial')
        self.apply(o.inputs[0],s)
        # Readable node graph, including shared intermediate nodes.
        seen={}
        def place(node,depth):
            if seen.get(node,-1)>=depth:return
            seen[node]=depth
            for i in node.inputs:
                for link in i.links:place(link.from_node,depth+1)
        place(o,0)
        pos={}
        for node,depth in seen.items():
            node.location=(-depth*247,pos.get(depth,0))
            pos[depth]=node.location.y-(370 if node.type in ('TEX_IMAGE','RGB','NEW_GEOMETRY') else 240)


def sky():
    w=bpy.data.worlds.new('夏空　• Wind from the Seto Sea')
    w.use_nodes=True
    bpy.context.scene.world=w
    w.cycles.sampling_method='NONE'
    g=Graph(w)
    x,y,z=g.parts(g.node('TexCoord').outputs['Generated'])
    lon=g.math('ARCTAN2',y,x)
    lat=g.math('ARCSINE',z)
    u=g.math('MULTIPLY_ADD',lon,3/(2*pi),g.val('sky-turn'))
    v=g.math('MINIMUM',.999,g.math('MAXIMUM',.002,g.math('MULTIPLY_ADD',lat,1.25,.048)))
    # Blend an overlap at each repeat of the sky. The painted clouds themselves
    # stay fixed in world space during camera travel.
    u=g.math('MULTIPLY',g.math('FRACT',u),.94)
    seam=g.math('MAXIMUM',g.math('MULTIPLY_ADD',u,-16.666667,1.),0.)
    uv=g.xyz(u,v)
    other=g.xyz(g.math('ADD',u,.94),v)
    def tile(path):
        return g.mix(seam,g.tex(path,uv),g.tex(path,other))
    day=tile(ART/'sora.png')
    sunset=tile(ART/'yoizora.png')
    c=g.mix(g.val('evening'),day,sunset)
    b=g.node('Background')
    g.apply(b.inputs[0],c)
    g.apply(b.inputs[1],g.val('sky-strength'))
    g.finish(b.outputs[0],True)
    sun=bpy.data.lights.new('日差し','SUN')
    sun.angle=.009
    lamp=bpy.data.objects.new('日差し',sun)
    bpy.context.scene.collection.objects.link(lamp)
    return w


def color_attr(g):
    n=g.node('VertexColor')
    n.layer_name='Tint'
    return n.outputs[0]


def pigment_atlas(g,c):
    # Tile coordinate is interpolated in local UV, then wrapped within its own swatch.
    uv=g.node('TexCoord').outputs['UV']
    index=g.node('Attribute')
    index.attribute_name='Tile'
    k=g.math('ROUND',index.outputs['Fac'])
    x=g.math('MODULO',k,4.)
    y=g.math('SUBTRACT',3.,g.math('FLOOR',g.math('MULTIPLY',k,.25)))
    frac=g.vec('FRACTION',uv,(0,0,0))
    frac=g.vec('ADD',g.vec('SCALE',frac,.994),(.003,.003,0))
    tc=g.vec('SCALE',g.vec('ADD',frac,g.xyz(x,y)),.25)
    tint=g.tex(DATA/'surfaces.png',tc)
    return g.vec('MULTIPLY',c,g.vec('SCALE',tint,1.124))


def sea(g,c,night):
    world=g.node('NewGeometry').outputs['Position']
    a=g.vec('MULTIPLY',world,(.195,.553,.30))
    tide=g.val('tide')
    a=g.vec('ADD',a,g.xyz(tide,0.))
    if (DATA/'ripples.png').exists():
        tex=g.tex(DATA/'ripples.png',g.vec('SCALE',a,.055))
    else:
        n=g.node('TexNoise')
        g.apply(n.inputs['Vector'],a)
        n.inputs['Scale'].default_value=3.8
        n.inputs['Detail'].default_value=3.
        tex=n.outputs[0]
    n=g.node('Bump')
    n.inputs['Strength'].default_value=.625
    n.inputs['Distance'].default_value=.138
    g.apply(n.inputs['Height'],tex)
    norm=n.outputs[0]
    gloss=g.node('BsdfAnisotropic')
    gloss.inputs['Color'].default_value=(.85,.97,1.,1.)
    gloss.inputs['Roughness'].default_value=.034
    g.apply(gloss.inputs['Normal'],norm)
    fr=g.node('Fresnel')
    fr.inputs['IOR'].default_value=1.36
    g.apply(fr.inputs['Normal'],norm)
    f=g.math('MULTIPLY_ADD',fr.outputs[0],.54,.136)
    waves=g.vec('MULTIPLY',c,g.vec('ADD',(.765,.79,.92),g.vec('SCALE',tex,.381)))
    waves=g.vec('MULTIPLY',waves,g.mix(night,(.89,1.05,1.08,1.),(.106,.119,.31,1.)))
    body=g.combine(g.emit(waves,.761),g.diffuse(g.vec('SCALE',c,.16)))
    shader=g.blend(f,body,gloss.outputs[0])
    # Two wave trains intersect. Bright, narrow flecks travel across the bay,
    # independently of the moving clouds reflected in the long swell.
    uv=g.vec('MULTIPLY',world,(.0171,.0471,.0))
    uv=g.vec('ADD',uv,g.xyz(0.,g.math('MULTIPLY',tide,-.046)))
    cap=g.tex(DATA/'ripples.png',uv)
    def tips(x,threshold,k):
        return g.math('MINIMUM',1.,g.math('MAXIMUM',0.,g.math('MULTIPLY_ADD',x,k,-threshold*k)))
    glints=g.math('MULTIPLY',tips(tex,.293,5.67),tips(cap,.437,10.511))
    flux=g.math('MULTIPLY',glints,g.math('MULTIPLY_ADD',night,-1.632,1.762))
    return g.combine(shader,g.emit(g.mix(night,(.73,1.,1.,1.),(1.,.674,.315,1.)),flux))


def make_material(tag):
    name=NAMES[tag]
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.diffuse_color=(.58,.67,.68,1.)
    mat.cycles.emission_sampling='NONE'
    g=Graph(mat)
    tint=color_attr(g)
    night=g.val('evening')
    if tag in (0,ROAD):
        tint=pigment_atlas(g,tint)
    elif tag in (PRINT,LITPRINT):
        tint=g.vec('MULTIPLY',tint,g.tex(DATA/'lettering.png',g.node('TexCoord').outputs['UV']))
    geom=g.node('NewGeometry')
    normal=geom.outputs['Normal']
    z=g.parts(normal)[2]
    hemi=g.math('MULTIPLY_ADD',z,.347,.92)
    sky_tint=g.vec('SCALE',g.val('fill',True),hemi)
    ambient=g.vec('MULTIPLY',sky_tint,tint)
    diffuse=tint
    if tag==WATER:
        shader=sea(g,tint,night)
    elif tag==CRYSTAL:
        # One thin shell, clear through the centre and silver at grazing angles.
        v=g.node('Fresnel')
        v.inputs['IOR'].default_value=1.523
        spec=g.node('BsdfAnisotropic')
        spec.inputs['Roughness'].default_value=.056
        g.apply(spec.inputs[0],g.mix(.63,tint,(1.0,.971,.876,1.)))
        pane=g.node('BsdfTransparent')
        g.apply(pane.inputs[0],g.mix(.641,tint,(1.,1.,1.,1.)))
        f=g.math('MULTIPLY_ADD',v.outputs[0],.831,.135)
        soft=g.combine(g.emit(tint,.072),pane.outputs[0])
        shader=g.blend(f,soft,spec.outputs[0])
    elif tag==MIRROR:
        n=g.node('BsdfAnisotropic')
        n.inputs['Roughness'].default_value=.103
        g.apply(n.inputs[0],tint)
        shader=n.outputs[0]
    elif tag in (LIGHT,GLINT):
        weight=g.math('MULTIPLY_ADD',night,2.1 if tag==LIGHT else .8,1.15 if tag==LIGHT else 1.85)
        shader=g.emit(tint,weight)
    elif tag in (GLASS,SCREEN):
        y=g.parts(g.node('TexCoord').outputs['UV'])[1]
        brightness=g.math('MULTIPLY_ADD',y,.56,.589)
        # Warm lit windows are chosen in the kit, not randomly per frame.
        if tag==GLASS:
            reflection=g.vec('MULTIPLY',tint,g.mix(night,(.42,.63,.78,1.),(.06,.155,.29,1.)))
            gloss=g.node('BsdfAnisotropic')
            gloss.inputs['Roughness'].default_value=.086
            solid=g.blend(.23,g.emit(reflection,brightness),gloss.outputs[0])
        else:
            reflection=g.mix(night,g.vec('MULTIPLY',tint,(.387,.53,.65)),(2.31,1.012,.343,1.))
            solid=g.emit(reflection,brightness)
        glass=g.node('BsdfTransparent')
        f=g.node('LightPath').outputs['Is Shadow Ray']
        # Backfaces seen from indoors retain a clear view out to the street.
        tr=g.math('MAXIMUM',g.math('MULTIPLY',f,.78),g.math('MULTIPLY_ADD',geom.outputs['Backfacing'],.52,.225))
        shader=g.blend(tr,solid,glass.outputs[0])
    else:
        if tag==LITPRINT:
            ambient=g.vec('ADD',ambient,g.vec('SCALE',tint,g.math('MULTIPLY_ADD',night,1.22,.214)))
        if tag==LEAF:
            ambient=g.vec('MULTIPLY',ambient,(1.39,1.43,1.28))
            diffuse=g.vec('SCALE',diffuse,.88)
        if tag==FOAM:
            ambient=g.vec('SCALE',ambient,1.47)
        shader=g.combine(g.diffuse(diffuse),g.emit(ambient))
        if tag==ROAD:
            # The roadway has a fine aggregate under a less uniform, reflective
            # layer of water. Interpolate its coverage at dusk, preserving pigment.
            pos=geom.outputs['Position']
            uv=g.vec('MULTIPLY',pos,(.094,.093,.106))
            rain=g.tex(DATA/'ripples.png',uv)
            mist=g.tex(DATA/'ripples.png',g.vec('SCALE',uv,3.72))
            n=g.node('Bump')
            n.inputs['Strength'].default_value=.392
            n.inputs['Distance'].default_value=.022
            g.apply(n.inputs['Height'],mist)
            sheen=g.node('BsdfAnisotropic')
            sheen.inputs['Color'].default_value=(.97,.92,.96,1.)
            g.apply(sheen.inputs['Roughness'],g.math('MULTIPLY_ADD',rain,.242,.106))
            g.apply(sheen.inputs['Normal'],n.outputs[0])
            glancing=g.node('Fresnel')
            glancing.inputs['IOR'].default_value=1.36
            g.apply(glancing.inputs['Normal'],n.outputs[0])
            w=g.math('MULTIPLY_ADD',glancing.outputs[0],.559,.146)
            wet=g.math('MAXIMUM',0.,g.math('MULTIPLY_ADD',night,1.63,-.63))
            shader=g.blend(g.math('MULTIPLY',wet,w),shader,sheen.outputs[0])
    d=g.node('CameraData').outputs['View Distance']
    # Softened aerial perspective instead of a fixed far clipping boundary.
    air=g.math('POWER',g.math('MULTIPLY',d,g.val('falloff')),1.27)
    trans=g.math('EXPONENT',g.math('MULTIPLY',air,-1.))
    shader=g.blend(trans,g.emit(g.val('horizon',True)),shader)
    g.finish(shader)
    return mat


def palette():
    sky()
    for tag in NAMES:
        MATERIALS[tag]=make_material(tag)
    return MATERIALS


def set_weather(key='azur',turn=.475):
    scene=bpy.context.scene
    p=PALETTE[key]
    r={'evening':p['time'],'sky-strength':p['sky'],'fill':p['fill'],'horizon':p['haze'],'falloff':p['fall'],'sky-turn':turn}
    for mat in [scene.world,*bpy.data.materials]:
        if not mat.node_tree:continue
        for name,v in r.items():
            n=mat.node_tree.nodes.get(name)
            if n:
                n.outputs[0].default_value=(*v,1.) if isinstance(v,tuple) else v
    sun=bpy.data.objects['日差し']
    sun.rotation_euler=Vector(p['sun']).to_track_quat('Z','Y').to_euler()
    sun.data.energy=p['energy']
    sun.data.color=p['tint']
    scene['Light']=key


def render_prefs(scene):
    # On a 16 GB unified-memory Mac the Metal queue can otherwise grow
    # past 5 GiB, pushing the denoiser and the rest of the session into swap.
    # This controls in-flight paths only, never pixel or sample counts.
    import sys, os
    if sys.platform=='darwin':
        os.environ.setdefault('CYCLES_CONCURRENT_STATES_BASELINE','1048576')
        os.environ.setdefault('CYCLES_CONCURRENT_STATES_MIN','262144')
        os.environ.setdefault('CYCLES_CONCURRENT_STATES_MAX','2097152')
    scene.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type='METAL'
        # A scout needs only a few frames. Avoid compiling the scene-specific
        # integrator for every change of the camera or temporary lighting.
        if '--proof' in sys.argv or any(s.endswith('scout.py') for s in sys.argv):
            p.kernel_optimization_level='INTERSECT'
        p.get_devices()
        for device in p.devices:device.use=device.type=='METAL'
        scene.cycles.device='GPU' if any(device.use for device in p.devices) else 'CPU'
    except (TypeError,AttributeError):
        scene.cycles.device='CPU'
    scene.cycles.use_denoising=True
    scene.cycles.denoiser='OPENIMAGEDENOISE'
    scene.cycles.denoising_use_gpu=True
    scene.cycles.denoising_prefilter="FAST"
    scene.cycles.denoising_input_passes='RGB_ALBEDO_NORMAL'
    scene.cycles.max_bounces=2
    scene.cycles.diffuse_bounces=0
    scene.cycles.transmission_bounces=0
    scene.cycles.transparent_max_bounces=3
    scene.cycles.glossy_bounces=1
    scene.cycles.sample_clamp_indirect=3.5
    scene.cycles.use_adaptive_sampling=False
    scene.cycles.use_auto_tile=False
    scene.cycles.use_light_tree=True
    scene.cycles.samples=12
    scene.cycles.seed=822
    scene.cycles.use_animated_seed=False
    scene.render.use_persistent_data=True
    scene.render.resolution_percentage=100
    scene.render.resolution_x=2560
    scene.render.resolution_y=1440
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.quality=98
    scene.render.fps=60
    scene.render.fps_base=1
    scene.view_settings.view_transform='Standard'
    scene.view_settings.look='None'
    scene.view_settings.exposure=0.
    scene.view_settings.gamma=1.
    scene.render.film_transparent=False
    scene.render.filter_size=1.36
    print('Cycles',scene.cycles.device,flush=True)
