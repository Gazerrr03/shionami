"""样段离线渲染。日光和室内光分开保留，以便转向检查材质。"""
import bpy,math,sys
from mathutils import Vector
from hudson import TEMP,OUT
import finish
def rig(sc,col):
    def add(name,d,at):
        o=bpy.data.objects.new(name,d)
        col.objects.link(o);o.location=at
        return o
    def point(obj,target):
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    def light(name,kind,at,target,power,color,size):
        d=bpy.data.lights.new(name,kind)
        d.energy=power;d.color=color
        if kind=='SUN':d.angle=math.radians(size)
        elif kind=='POINT':d.shadow_soft_size=size
        elif kind=='AREA':d.shape='DISK';d.size=size
        obj=add(name,d,at)
        point(obj,target)
        return obj
    sc.render.engine='CYCLES'
    sc.cycles.samples=20
    sc.cycles.use_denoising=True
    sc.cycles.max_bounces=5
    sc.cycles.glossy_bounces=3
    sc.cycles.transparent_max_bounces=12
    sc.cycles.use_adaptive_sampling=True
    sc.cycles.adaptive_threshold=.024
    sc.cycles.sample_clamp_indirect=5
    sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    sc.view_settings.exposure=.15
    sc.world=bpy.data.worlds.new('Hudson · overcast fill')
    sc.world.use_nodes=True
    t=sc.world.node_tree
    bg=t.nodes.get('Background')
    tc=t.nodes.new('ShaderNodeTexCoord')
    sep=t.nodes.new('ShaderNodeSeparateXYZ')
    curve=t.nodes.new('ShaderNodeValToRGB')
    t.links.new(tc.outputs['Normal'],sep.inputs[0])
    t.links.new(sep.outputs[2],curve.inputs[0])
    cr=curve.color_ramp
    cr.elements[0].color=(.37,.44,.56,1)
    cr.elements[1].color=(.14,.25,.50,1)
    cr.elements.new(.07).color=(.96,.90,.77,1)
    cr.elements.new(.24).color=(.42,.57,.86,1)
    t.links.new(curve.outputs[0],bg.inputs[0])
    bg.inputs[1].default_value=.724
    light('Key | afternoon','SUN',(12,-10,14),(0,0,0),4.35,(1,.828,.643),2.25)
    light('Sky | street','AREA',(16,-11,16),(6,0,6),840,(.73,.865,1.),12.)
    light('Sky | upper','AREA',(-3,3,20),(1,1,11),970,(.86,.94,1),8)
    m,_,_=finish.material('SET | Portland',(.42,.42,.415),.88)
    floor=bpy.data.meshes.new('Studio')
    floor.from_pydata([(x,y,z) for y,z in [(-260,-.18),(26,-.18)]+[(26+25*math.sin(j*math.pi/64),24.82-25*math.cos(j*math.pi/64)) for j in range(1,33)]+[(51,140)] for x in (-320,320)],[],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(34)])
    for face in floor.polygons:face.use_smooth=True
    floor.materials.append(m);add('Plinth',floor,(0,0,0))
    for x in (0,8,12):
        for j in range(3):
            a=x+1.01+j*.98
            light('Display wash','AREA',(a,.48,2.25),(a,.86,1.31),22,(1,.53,.255),.67)
    for a in (4.48,7.57):
        light('Case','AREA',(a,.285,2.22),(a,.64,1.52),16,(1,.52,.234),.30)
    for a in (1.3,2.76,3.63):
        light('Entry aisle','POINT',(6,a,2.25), (6,a,0),62,(1,.55,.246),.26)
    light('Entrance fill','AREA',(6,-.11,2.26),(6,2.61,1.1),54,(1,.615,.288),1.42)
    for j,ids in enumerate(linings()):
        for i,inner in enumerate(ids):
            if inner==1:
                a=i*4+2.39
                z=3.6*(j+1)+.96
                light('Reading light','POINT',(a,.202,z),(a,.39,z),3,(1,.59,.346),.118)
    for key,at,aim,width,h,w,shift in SHOTS:
        c=add('CAM_'+key,bpy.data.cameras.new(key),at)
        point(c,aim)
        c.data.lens=width
        c.data.clip_end=1750
        c.data.shift_y=shift
        if key=='Facade':sc.camera=c
def linings():
    return [(2,1,0,2),(1,0,2,0),(0,2,0,1)]
# 名称、机位、目标、焦距、像高、像宽、移轴。
SHOTS=[
 ('Facade',(-9.4,-39,4.9),(8.28,2,4.9),67,1824,1840,.11),
 ('Entry',(1.11,-11.43,1.62),(5.97,.14,1.62),48,1024,1840,.022),
 ('Masonry',(1.04,-6.6,5.26),(2.9,0,5.26),46,1380,1640,.02),
 ('Iron',(7.45,-11.65,6.83),(12,-.77,6.83),45,1572,1752,-.023),
 ('Stoop',(8.78,-4.38,1.58),(5.84,.35,1.49),44,1176,1620,-.035),
 ('Order',(1.7,-3.1,6.38),(3.84,-.09,6.38),55,1150,1620,.034),
 ('Brick',(.51,-1.25,5.98),(.592,0,5.85),59,930,1472,.04),
 ('Front',(8,-43.6,5.9),(8,0,5.9),78,1696,1856,.079),
 ('Crown',(-1,-7.3,13.35),(4.36,-.24,13.35),58,1012,1760,.064)]
def render(sc,names,draft=False,folder=None):
    try:
        pref=bpy.context.preferences.addons['cycles'].preferences
        pref.compute_device_type='OPTIX'
        pref.get_devices()
        for d in pref.devices:d.use=d.type=='OPTIX'
        if any(d.use for d in pref.devices):sc.cycles.device='GPU'
    except Exception as e:print('GPU',str(e))
    dst=folder or (TEMP if draft else OUT/'views')
    dst.mkdir(exist_ok=True,parents=True)
    for name,pt,look,f,h,w,shift in SHOTS:
        if name not in names:continue
        sc.camera=bpy.data.objects['CAM_'+name]
        sc.camera.location=pt
        sc.camera.rotation_euler=(Vector(look)-Vector(pt)).to_track_quat('-Z','Y').to_euler()
        sc.camera.data.lens=f
        sc.camera.data.shift_y=shift
        sc.render.resolution_x=w;sc.render.resolution_y=h
        sc.render.resolution_percentage=57 if draft else 100
        sc.cycles.samples=6 if draft else (32 if name=='Facade' else 40)
        sc.render.filepath=str(dst/(name+'.png'))
        print('RENDER',name,sc.render.filepath,flush=True)
        bpy.ops.render.render(write_still=True)
