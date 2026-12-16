"""Reopen saved YeXuan.blend, verify shape drivers, render inspection views and a turnaround.
Usage: Python with bpy 4.5, or blender -b -P check.py. Set QUALITY=proof for faster drafts.
"""
import bpy,os,math
from mathutils import Matrix,Vector
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
P = ROOT.parents[2] / '.work' / 'silver-rebuild'
P.mkdir(parents=True, exist_ok=True)
quick=os.getenv('QUALITY')=='proof'
tests=os.getenv('VIEWS','hero,face,detail,turn,blink,eyes,outfit').split(',')
def load(which):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'source'/(which+'.blend')), load_ui=False, use_scripts=False)
    sc=bpy.context.scene
    meshes=[o for o in sc.objects if o.type=='MESH']
    assert len(meshes)>18 and all(len(o.data.vertices)>0 and len(o.data.materials)>0 for o in meshes)
    assert not [i for i in bpy.data.images if i.filepath and not i.packed_file]
    print('REOPEN',sc.name,'meshes',len(meshes),'verts',sum(len(o.data.vertices) for o in meshes),'mats',len(bpy.data.materials),flush=True)
    return sc
def snap(out,cam,w,h,samples=8):
    print('VIEW',out,cam.name,flush=True)
    sc.camera=cam
    sc.cycles.samples=2 if quick else samples
    sc.render.resolution_x=w//2 if quick else w
    sc.render.resolution_y=h//2 if quick else h
    sc.render.filepath=str(P/(('proof_' if quick else '')+out+'.png'))
    bpy.ops.render.render(write_still=True)
sc=load('YeXuan')
rig=next(o for o in sc.objects if o.type=='ARMATURE')
print('RIG',len(rig.data.bones),'bones',flush=True)
assert len(rig.data.bones)==19
for o in rig.children:
    if o.type=='MESH':
        assert len(o.vertex_groups) and all(g.name in rig.data.bones for g in o.vertex_groups)
        assert all(abs(sum(g.weight for g in v.groups)-1)<.0001 for v in o.data.vertices),o.name
        assert o.modifiers[-1].object==rig,o.name
def controls(blink=0.,smile=0.):
    rig['Blink']=float(blink);rig['Smile']=float(smile)
    rig.update_tag()
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    keys=[k for b in bpy.data.shape_keys for k in b.key_blocks if k.name!='Basis']
    for k in keys:
        assert abs(k.value-rig[k.name])<.0001,(k.name,k.value,rig[k.name])
    print('CONTROLS',len(keys),'shape keys tested',blink,smile,flush=True)
controls(1,1)
controls(.5,.6)
controls()
cams={o.name[:2]:o for o in sc.objects if o.type=='CAMERA'}
if 'hero' in tests:snap('YeXuan',cams['01'],1536,2560,24)
if 'face' in tests:snap('Portrait',cams['05'],1650,1650,26)
if 'detail' in tests:
    controls(0,1)
    snap('Smile',cams['06'],1392,1392,20)
if 'blink' in tests:
    controls(1,1)
    snap('Blink',cams['05'],1344,1344,20)
if 'eyes' in tests:
    controls()
    snap('Eyes',cams['08'],1550,820,24)
if 'outfit' in tests:
    controls()
    for ob in rig.children:
        if ob.users_collection[0].name.startswith('03 '):ob.hide_render=True
    snap('Costume',cams['07'],1710,1710,22)
    for ob in rig.children:
        if ob.users_collection[0].name.startswith('12 '):ob.hide_render=True
    snap('Seams',cams['09'],1490,1490,16)
    for ob in rig.children:ob.hide_render=False
if 'turn' in tests:
    # Build a temporary, unlinked proof scene: all silhouettes evaluated in Blender.
    # No source scene or project is saved here.
    controls()
    for o in sc.objects:
        if o.type=='MESH' and not o.parent:o.hide_render=True
    tmp=bpy.data.collections.new('Temporary inspection')
    sc.collection.children.link(tmp)
    S=1.82/880
    for i,(angle,xc) in enumerate([(0,-563),(90,-263),(180,129),(28,538)]):
        controls(0,1 if i==3 else 0)
        graph=bpy.context.evaluated_depsgraph_get()
        tf=Matrix.Translation(Vector((xc*S,0,0))) @ Matrix.Rotation(-math.radians(angle),4,'Z')
        for ob in rig.children:
            if ob.type!='MESH':continue
            ev=ob.evaluated_get(graph)
            me=bpy.data.meshes.new_from_object(ev,depsgraph=graph)
            oo=bpy.data.objects.new('View%02d'%i,me)
            oo.matrix_world=tf @ ev.matrix_world
            tmp.objects.link(oo)
    for ob in rig.children:ob.hide_render=True
    c=cams['02'];c.data.ortho_scale=1512*S;c.location.x=0
    snap('Turnaround',c,3780,2375,18)
print('OK',flush=True)
