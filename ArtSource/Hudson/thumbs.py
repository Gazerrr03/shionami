"""构件库文件、单件实渲缩略图及分类。四栋装配可单独从资产浏览器拖出。"""
import bpy,math,sys,json
from pathlib import Path
from mathutils import Vector
import numpy as np
here=Path(__file__).resolve().parent
pub=here/'Publish'
kit=here.parents[1]/'library/kits/hudson'
thumb=kit/'thumbs'
args=sys.argv[sys.argv.index('--')+1:]
pilot='pilot' in args
load=lambda path:json.loads(path.read_text(encoding='utf8'))
db=load(pub/'parts.json')
poses=load(here/'Review/Buildings.json')['buildings']
bpy.ops.wm.open_mainfile(filepath=str(pub/'source.blend'),load_ui=True)
bpy.context.preferences.filepaths.save_version=0
sc=bpy.context.scene
lib=bpy.data.collections['10_Kit_Masters']
show=bpy.data.collections['40_Assembly']
masters={k:bpy.data.objects[r['master']] for k,r in db['parts'].items()}
assert len(masters)==len([o for o in lib.objects if o.type=='MESH'])
sc.render.engine='CYCLES'
sc.cycles.samples=6
sc.cycles.use_denoising=True
sc.cycles.max_bounces=5;sc.cycles.sample_clamp_indirect=4
sc.cycles.transparent_max_bounces=10
pref=bpy.context.preferences.addons['cycles'].preferences
try:
    pref.compute_device_type='OPTIX';pref.get_devices()
    for d in pref.devices:d.use=d.type=='OPTIX'
    if any(d.use for d in pref.devices):sc.cycles.device='GPU'
except Exception as e:print(e)
sc.render.use_persistent_data=True
sc.render.resolution_x=sc.render.resolution_y=320
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGB'
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.view_settings.exposure=.25
sc.world=bpy.data.worlds.new('Studio | 浅暖灰')
sc.world.use_nodes=True
t=sc.world.node_tree;bg=t.nodes.get('Background')
bg.inputs[0].default_value=(.72,.81,.96,1)
bg.inputs[1].default_value=.59
mix=t.nodes.new('ShaderNodeMixShader');bg2=t.nodes.new('ShaderNodeBackground')
bg2.inputs[0].default_value=(.78,.751,.71,1)
lp=t.nodes.new('ShaderNodeLightPath')
t.links.new(lp.outputs['Is Camera Ray'],mix.inputs[0])
t.links.new(bg.outputs[0],mix.inputs[1]);t.links.new(bg2.outputs[0],mix.inputs[2])
t.links.new(mix.outputs[0],t.nodes.get('World Output').inputs[0])
def link(obj):
    sc.collection.objects.link(obj);return obj
cd=bpy.data.cameras.new('Studio | 正交')
cd.type='ORTHO';cd.clip_end=500
cam=link(bpy.data.objects.new(cd.name,cd));sc.camera=cam
def sun(name,energy,color,angle):
    ld=bpy.data.lights.new(name,'SUN');ld.energy=energy
    ld.color=color;ld.angle=math.radians(angle)
    return link(bpy.data.objects.new(name,ld))
a=sun('Studio | 西南',4.2,(1,.854,.69),6)
b=sun('Studio | 天光',1.8,(.72,.83,1.),9)
def frame(k,o):
    w,d,h=o.dimensions
    view=(.42,-1,.34)
    if k.startswith('orn_'):view=(-.54,-1,.31)
    if k.startswith('orn_lion'):view=(-.93,-1,.38)
    if k.startswith('hd_return') or k.startswith('stone_return'):view=(-1 if k.endswith('_l') else 1,-.68,.38)
    if k.startswith('escape'):view=(.5,-1,.56)
    if k.startswith('cafe_shade'):view=(.24,-1,.13)
    if h<.32*max(w,d) and d>.33*w or k.endswith('flatroof'):view=(.43,-.85,1.24)
    if k.startswith('set_gable'):view=(-1 if k.endswith('_l') else 1,-.41,.32)
    if k.startswith('set_rainpipe'):view=(-1 if k.endswith('_l') else 1,-.58,.18)
    if k.startswith(('hd_drip_l','hd_drip_r','hd_jamb_l','hd_jamb_r')):view=(-1 if k.endswith('_l') else 1,-.74,.43)
    if k=='set_envelope':view=(-.7,-1,.87)
    if k in ('set_floor','cafe_floor_rib'):view=(.45,-1,-.72)
    if k=='orn_lion_r':view=(.93,-1,.38)
    if k=='retail_door_inside':view=(-.45,1,.18)
    if k=='set_stacks':view=(-.47,-1,.53)
    if 'letter' in k or 'inscription' in k:view=(-1,-.125,.06) if d>w else (.125,-1,.08)
    bg2.inputs[0].default_value=(.065,.062,.057,1) if 'letter' in k else (.78,.751,.71,1)
    q=(-Vector(view)).to_track_quat('-Z','Y')
    cam.rotation_euler=q.to_euler()
    co=np.empty(len(o.data.vertices)*3,'f')
    o.data.vertices.foreach_get('co',co)
    local=co.reshape(-1,3)@np.array(q.to_matrix())
    lo=local.min(0);hi=local.max(0)
    cd.ortho_scale=max(hi[0]-lo[0],hi[1]-lo[1])*1.145
    cam.location=q@Vector((.5*(hi[0]+lo[0]),.5*(hi[1]+lo[1]),hi[2]+25))
    for target,direction in [(a,(-.86,.89,.73)),(b,(.81,.56,-.43))]:
        target.rotation_euler=(-(q@Vector(direction))).to_track_quat('-Z','Y').to_euler()
def preview(o,k):
    with bpy.context.temp_override(id=o):
        assert bpy.ops.ed.lib_id_load_custom_preview(filepath=str(thumb/(k+'.png')))=={'FINISHED'}
show.hide_render=True;show.hide_viewport=True
lib.hide_render=False;lib.hide_viewport=False
for o in masters.values():o.hide_render=True
bpy.context.view_layer.update()
for k,o in masters.items():
    if pilot and k not in ('hud_segment_fit','orn_capital','hd_order','shop_portal','cafe_party','escape_rise','cafe_letter_001'):continue
    dest=thumb/(k+'.png')
    if ('all' in args or k in args or not dest.exists()):
        o.hide_render=False
        frame(k,o)
        sc.render.filepath=str(dest)
        bpy.ops.render.render(write_still=True)
        o.hide_render=True
    preview(o,k)
    print('THUMB',k,flush=True)
if not pilot and "draft" not in args:
    for o in masters.values():o.hide_render=False
    lib.hide_render=True;lib.hide_viewport=True
    show.hide_render=False;show.hide_viewport=False
    cats=(pub/'categories.txt').read_text(encoding='utf8')
    (kit/'blender_assets.cats.txt').write_text('VERSION 1\n\n'+cats,encoding='utf8')
    for ex in db['examples']:
        k=ex['key']
        col=show.children['HUDSON · '+ex['title']]
        assert len(col.objects)==len(ex['items'])
        col.instance_offset=poses[k.capitalize()]['offset']
        col.asset_mark()
        col.asset_data.description=ex['title']+' · 纽约街景'
        col.asset_data.catalog_id=cats.splitlines()[-1].split(':')[0]
        col.asset_data.tags.new('纽约街景')
        preview(col,k)
    for o in (cam,a,b):bpy.data.objects.remove(o,do_unlink=True)
    sc.camera=None
    sc.render.filepath='//';sc.render.use_persistent_data=False;sc.cycles.samples=32
    sc.render.resolution_x=2400;sc.render.resolution_y=1200
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(kit/'hudson.blend'),compress=True)
