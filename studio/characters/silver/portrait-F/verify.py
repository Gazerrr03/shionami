import bpy,sys,math,hashlib,json
from pathlib import Path
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sc=bpy.context.scene
D=json.load(open('review/build.json'))
def meshes():return [o for o in sc.objects if o.type=='MESH']
exec(Path('frozen.py').read_text())
assert D['head']==fingerprint()
assert D['protected']==fingerprint({'foot','hands','base','tails','cut','head','wear','cape','core'})
rig=sc.objects['Silver | FK']
master=sc.objects['Eye | almond.L']
b=master.data.shape_keys.key_blocks
assert len(rig.data.bones)==22
assert set(o.name for o in sc.objects if o.name.startswith('F | ') and o.type=='CAMERA')=={'F | '+id for id in ('front','quarter','left','check','top','reverse','lower')}
assert len([o for o in meshes() if o.data.shape_keys])==D['keys']
for o in meshes():
 assert o.find_armature()==rig
 assert all(abs(sum(g.weight for g in v.groups)-1)<.0001 for v in o.data.vertices),o.name
for id in ('Down','Up','Profile','YawPlus','YawMinus'):
 for weight in [1.,0.]:
  b[id].value=weight;bpy.context.view_layer.update()
  arr=[o.data.shape_keys.key_blocks[id].value for o in meshes() if o.data.shape_keys and id in o.data.shape_keys.key_blocks]
  assert all(abs(w-weight)<1e-5 for w in arr)
  if weight:print('checked',id,len(arr))
print('verified', len(meshes()), D['keys'])
print('stored hair material', sum(bool(m.node_tree and m.node_tree.nodes.get('E · Porcelain silver')) for m in bpy.data.materials))
assert D['parent']==json.load(open('source/build.json'))['head']
assert fingerprint({'coif','flow','bangs'})==D['hair'] and D['hair']!=D['hairE']
for m in bpy.data.materials:
 if m.name.startswith("Clay · Fibre "):
    image=m.node_tree.nodes['Silk'].image
    assert image.packed_file and image.name.startswith('F · ')
exec(Path('qa/intersections.py').read_text())




