exec(Path('portable.py').read_text())
run('strand')
for m in bpy.data.materials:
    if not m.node_tree:continue
    t=m.node_tree;n=t.nodes
    if n.get('C pigment') or m.name=='F · Lining':
        t.links.new(n['Principled BSDF'].outputs[0],n['Material Output'].inputs[0])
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
    path='review/Silver-'+k+'-'+stage+'.glb'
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
    assert sum('targets' in p for m in d['meshes'] for p in m['primitives'])==metaC['keys']
    for label in ['Pearl damask','Mist damask','Twilight damask','Iris facing','Mantle satin']:
        assert any(label in m['name'] and 'baseColorTexture' in m['pbrMetallicRoughness'] for m in d['materials']),label
    print('VERIFIED',k,flush=True)






