"""Z8 study. Apply consistent changes to garment/body in rest space, before skinning."""
import bpy as b, numpy as np
from mathutils import Vector as V
from math import radians, sin, cos
import sys
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]
dest=Path(args[0]).resolve()
dest.mkdir(parents=True,exist_ok=True)
s=b.context.scene
s.frame_set(1501)
s.timeline_markers.clear()
sys.path[:0]=[str(Path(__file__).resolve().parents[1]/k) for k in ['painting-09A1','visit-09B']]
from portrait import calibrate
from complexion import warmth
calibrate()
warmth()
sys.path.insert(0,str(Path(__file__).resolve().parent))
from tailoring import shape,cloth,K
def setup():
    for ob in s.objects:
        if ob.type=='LIGHT':ob.hide_render=True
    s.world=b.data.worlds.new('Z8 · atelier')
    s.world.use_nodes=True
    bg=s.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value=(.72,.76,.94,1)
    bg.inputs[1].default_value=.62
    def aim(ob,pos,target):
        ob.location=V(pos)/K
        ob.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler()
    for name,pos,power,size,col in [('silk',(-2,-2.4,3.05),84,1.65,(1,.89,.84)),('edge',(1.7,.45,2.55),95,1.25,(.68,.754,1)),('fill',(.6,-2,.92),21,1.3,(.95,.87,1))]:
        data=b.data.lights.new(name,'AREA');data.energy=power;data.size=size;data.color=col
        ob=b.data.objects.new('Z8 '+name,data);s.collection.objects.link(ob)
        aim(ob,pos,(0,0,1.12))
    cam=b.data.objects.new('Z8 portrait',b.data.cameras.new('Z8 lens'));s.collection.objects.link(cam);s.camera=cam
    cam.data.type='ORTHO'
    s.render.engine='CYCLES'
    s.render.film_transparent=False
    s.render.use_freestyle=False
    s.render.use_compositing=False
    s.render.use_sequencer=False
    s.render.use_border=False
    s.render.resolution_percentage=100
    s.render.image_settings.file_format='PNG'
    s.render.image_settings.color_mode='RGB'
    s.render.use_persistent_data=True
    s.cycles.max_bounces=4;s.cycles.samples=int(args[2]);s.cycles.use_denoising=True
    s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
    s.view_settings.exposure=0
    for l in s.view_layers:l.use=l.name.startswith('DRESS')
    return cam,aim
cam,aim=setup()
def view(tag):
    typ,h,a,span,w,r={
      'full':('DRESS',.95,0,2.06,.6,1),
      'cut':('DRESS',1.30,-22,1.01,.76,1),
      'back':('DRESS',1.29,145,1.03,.82,1),
      'fit':('FIT',1.09,-27,1.66,.55,1),
      'side':('DRESS',1.19,-72,1.14,.7,1),
      'detail':('DRESS',1.381,23,.54,1,.82)
    }[tag]
    for l in s.view_layers:l.use=l.name.startswith(typ)
    s.frame_set(1501)
    cam.data.ortho_scale=span/K
    aim(cam,(3*sin(radians(a)),-3*cos(radians(a)),h),(0,0,h))
    s.render.resolution_x=int(int(args[1])*w);s.render.resolution_y=int(int(args[1])*r)
for tag in ('Z7','Z8'):
    if tag=='Z8':shape();cloth()
    elif 'only' in args:continue
    for v in args[3:]:
        if v in ('save','only'):continue
        view(v)
        s.render.filepath=str(dest/(tag+'-'+v+'.png'))
        b.ops.render.render(write_still=True)
if 'save' in args:
    view('full')
    s.render.filepath='//Z8-'
    b.ops.wm.save_as_mainfile(filepath=str(dest/'Silver-Z8.blend'),compress=True)
