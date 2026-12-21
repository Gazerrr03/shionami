import bpy,json,hashlib,struct,sys,os
from pathlib import Path
root=Path(__file__).resolve().parent;os.chdir(root)
sc=bpy.context.scene;assert Path(bpy.data.filepath).resolve()==root/'review/Silver-Body-B.blend'
exec(Path('portable.py').read_text())
# The Cycles pearl graph mixes the texture with a high-value fill. glTF unlit omits it.
# Reproduce that response in the portable hair atlas at export, leaving the saved master unchanged.
import numpy as np
for im in list(bpy.data.images):
    if not ('comb direction' in im.name or 'Combed silk' in im.name):continue
    width,height=im.size
    px=np.empty(width*height*4,np.float32);im.pixels.foreach_get(px)
    rgb=px.reshape(-1,4)[:,:3]
    rgb[:]=np.where(rgb<.0031308,12.92*rgb,1.055*rgb**(1/2.4)-.055)
    out=bpy.data.images.new('Silver • '+str(width),width=width,height=height,alpha=False)
    out.pixels.foreach_set(px);out.update();out.filepath_raw='//Pearl-'+str(width)+'.png';out.file_format='PNG';out.pack()
    for m in bpy.data.materials:
        if not m.node_tree:continue
        node=m.node_tree.nodes.get('Silk')
        if node and node.image==im:node.image=out
for m in bpy.data.materials:
    if not m.node_tree:continue
    t=m.node_tree;n=t.nodes
    if not (n.get('Pearl') or n.get('Fibre edge')):continue
    b=n['Principled BSDF'];b.inputs['Emission Strength'].default_value=0
    if n.get('Silk'):t.links.new(n['Silk'].outputs[0],b.inputs['Base Color'])
    t.links.new(b.outputs[0],n['Material Output'].inputs['Surface'])
for view in sc.view_layers:
    k=view.name.split(' ')[0]
    if k!='DRESS':continue
    bpy.context.window.view_layer=view
    bpy.ops.object.select_all(action='DESELECT')
    objects=[o for o in view.objects if o.type=='MESH']
    expected=sum(o.active_material.name.startswith('Clay · Fibre ') for o in objects)
    for ob in objects:ob.select_set(True)
    rig=sc.objects['Silver | FK'];rig.select_set(True);view.objects.active=rig;view.update()
    path='review/Silver-'+k+'-B.glb'
    print('EXPORTING',k,len(objects),expected,flush=True)
    bpy.ops.export_scene.gltf(filepath=str(root/path),export_format='GLB',use_selection=True,export_attributes=False,export_extras=True,export_animations=False,export_skins=True,export_cameras=False,export_lights=False,export_yup=True)
    portable(path)
    data=Path(path).read_bytes()
    d=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
    print(k,len(d['meshes']),len(d['skins']),len(d['skins'][0]['joints']),len(d['materials']),flush=True)
    assert len(d['meshes'])==len(objects)
    assert all('skin' in n for n in d['nodes'] if 'mesh' in n)
    assert len(d['skins'])==1 and len(d['skins'][0]['joints'])==22
    assert all('JOINTS_0' in p['attributes'] and 'WEIGHTS_0' in p['attributes'] for m in d['meshes'] for p in m['primitives'])
    assert sum('targets' in p for m in d['meshes'] for p in m['primitives'])==23
    for label in ['Pearl damask','Mist damask','Twilight damask','Iris facing','Mantle satin']:
        assert any(label in m['name'] and 'baseColorTexture' in m['pbrMetallicRoughness'] for m in d['materials']),label
    print('VERIFIED',k,flush=True)


