# All visibility variants use the same hair. Keep the historical section meshes excluded.
for vl in sc.view_layers:
    for coll in vl.layer_collection.children:
        if coll.name.startswith(('12  ','12 B','12 C')):coll.exclude=coll.name.startswith('12 C')
sc.name='叶瑄  /  细化 B';sc['baseline']='Silver-Body-A.blend / V08 roots, head & shape keys locked / new lengths and tailoring'
sc['V08_Hair']='Unchanged crown and bangs. B lengths active in all view layers.'
sc['B_HairGeometry']=meta['hair'];sc['basis']='A bind pose. Same 971px scale and 3 orthographic cameras.'
sc.camera=sc.objects['front'];r.filepath='//preview-'
for o in meshes():
    if o.data.shape_keys:
        for k in list(o.data.shape_keys.key_blocks)[1:]:k.value=0
V.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        p=area.spaces.active;p.shading.color_type='MATERIAL';p.overlay.show_relationship_lines=False
        p.region_3d.view_rotation=sc.camera.rotation_euler.to_quaternion()
bpy.ops.object.select_all(action='DESELECT');V.objects.active=rig
for file in ['build.py','locks.py','costume.py','finish.py','save.py']:
    bpy.data.texts.new('B · '+file).write(Path(file).read_text())
bpy.data.texts.new('00 · 细化 B 操作').write("""白银骑士 B  |  由身体 A 副本制作
DRESS 默认整装。SUIT 为无披风及后摆的礼服。FIT 为贴身体型。
三层共用完整发型。历史截面 12 C 仅归档。骨架沿用 A，发丝与披挂的弹性试验运行在本地 3D 查看器里。
程序生成的丝织纹样已内嵌。前视与左侧、背面相机沿用原标定。静态整装按 648 × 1536 渲染。
""")
meta['count']=sum(meta['layers'].values())
Path('review/build.json').write_text(json.dumps(meta,indent=2))
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'review/Silver-Body-B.blend'),compress=True)

