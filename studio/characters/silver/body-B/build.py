"""Silver Body B. New meshes are built in plate units from the archived, rigged A."""
import bpy,bmesh,os,sys,json,math,hashlib,collections
from math import sin,cos,pi,tau,exp,sqrt
from mathutils import Vector,Matrix
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parent
os.chdir(root);sys.path.insert(0,str(root));sys.dont_write_bytecode=True
from source import old as g
from source.old import wp,place,clamp,interp,bell,side
S=971.
sc=bpy.context.scene; r=sc.render
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'source/Silver-Body-A.blend'
assert hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()=='bbbf93b66ad3b9bfffb49d7989c40002cd06eba119fab0503a38c5ab9f82a3dc'
def meshes():return [o for o in sc.objects if o.type=='MESH']
def run(key):exec(compile(Path(key+'.py').read_text(),key+'.py','exec'),globals())
run('frozen')
hair={'coif','bangs','flow'}
checks=json.load(open('source/checks.json'))
assert fingerprint(hair)==checks['hair'] and fingerprint()==checks['head']
protected={'head','coif','bangs','base','hands','cut'}
lockedHash=fingerprint(protected)
v=next(v for v in sc.view_layers if v.name.startswith('DRESS'))
bpy.context.window.view_layer=v
for view in sc.view_layers:view.use=view==v
V=v;rig=sc.objects['Silver | FK']
g.groups={o['part']:o.users_collection[0] for o in meshes() if not o.get('behind_shoulders')}
g.fitted=lambda p,part,name:p
g.mats={m.name.split(' · ',1)[1]:m for m in bpy.data.materials if ' · ' in m.name}
def color(rgb):
    return [((c/255+.055)/1.055)**2.4 if c>10 else c/3294.6 for c in rgb]+[1.]
def fabric(key,hex,rough=.52,metal=0):
    m=bpy.data.materials.new('B · '+key);b=m.node_tree.nodes['Principled BSDF']
    m.diffuse_color=color(bytes.fromhex(hex));m.roughness=rough;m.metallic=metal
    b.inputs['Base Color'].default_value=m.diffuse_color
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    g.mats[key]=m;return m
def plate(ob):
    a=np.empty((len(ob.data.vertices),3),np.float32)
    ob.data.vertices.foreach_get('co',a.ravel())
    return a*np.array([971,971,-971])+(0,0,985)
def assignpts(ob,pts):
    a=((pts-(0,0,985))/[971,971,-971]).astype(np.float32)
    ob.data.vertices.foreach_set('co',np.ascontiguousarray(a).ravel());ob.data.update()
def replace(ob,key):ob.data.materials[0]=g.mats[key]
def remove(ob):bpy.data.objects.remove(ob,do_unlink=True)
def ease(t):t=np.clip(t,0,1);return t*t*(3-2*t)
def ramp(t,seq):return np.interp(t,*zip(*seq))
def soften(t,a,w=1.):return np.exp(-((t-a)/w)**2)
oldrig=Path('source/rig.py').read_text()
exec(oldrig[oldrig.index('def step'):oldrig.index('for ob in meshes():assign')])
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
early='early' in args
run('locks')
if not early:run('costume')
if 'plain' not in args and not early:run('finish')
for ob in meshes():
    if not ob.modifiers.get('Silver | FK'):assign(ob)
V.update()
assert fingerprint(protected)==lockedHash and fingerprint()==checks['head']
meta=dict(head=fingerprint(),locked=lockedHash,source=checks['hair'],hair=fingerprint(hair),layers=dict(collections.Counter(o['part'] for o in V.objects if o.type=='MESH')))
print('B',meta,flush=True)
if 'trial' in args:
    r.engine='BLENDER_WORKBENCH';sc.display.render_aa='8';sc.display.shading.color_type='MATERIAL'
    sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
    r.resolution_x=432;r.resolution_y=1024;r.resolution_percentage=100
    r.film_transparent=True;r.image_settings.color_mode='RGBA'
    for k in ['front','left','back','check']:
        sc.camera=sc.objects[k]
        for ob in meshes():
            if ob.data.shape_keys:
                for b in list(ob.data.shape_keys.key_blocks)[1:]:b.value=float((k=='left' and b.name=='Profile') or (k=='check' and b.name=='YawPlus'))
        V.update()
        r.filepath=str(root/'qa'/('DRESS-'+k+'.png'))
        bpy.ops.render.render(write_still=True)
else:
    run('save')

