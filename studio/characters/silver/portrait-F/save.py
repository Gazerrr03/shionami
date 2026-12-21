for o in sc.objects:
    if o.type=='CAMERA' and o.name.startswith('E | '):
        o.name='F | '+o.name[4:];o.data.name=o.name
sc.name='白银骑士 · F'
sc['F_Base']=metaC['parent'];sc['F_Hair']=metaC['hair']
sc['baseline']='Portrait E, F continuous hair shading'
sc.camera=sc.objects['F | front'];sc.render.filepath='//portrait-F-'
for file in ['build.py','strand.py','nest.py','weave.py','save.py','export.py','portable.py','frozen.py','clean.js']:
    bpy.data.texts.new('F · '+file).write(Path(file).read_text())
bpy.data.texts.new('00 · F 操作').write("""叶瑄 白银骑士 · 近景 F
选 F | quarter 并在 Eye | almond.L 的 YawPlus 设为 1 可看斜侧。正侧使用 Profile。
银发由两张内置贴图控制。网页版由 _FLOW 方向提供柔光，透眉只叠加眉毛。五官与服装沿用 E。
""")
bpy.context.preferences.filepaths.save_version=0
view.objects.active=master
Path('review/build.json').write_text(json.dumps(metaC,indent=2))
bpy.ops.wm.save_as_mainfile(filepath=str(root/'review/Silver-Portrait-F.blend'),compress=True,relative_remap=False)


