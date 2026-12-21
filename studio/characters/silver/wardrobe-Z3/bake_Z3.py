"""Bake the simulated cut into a copy. Absolute time keys keep binding editable."""
import bpy,numpy as np,json
from mathutils.kdtree import KDTree
from pathlib import Path
scene=bpy.context.scene
bpy.context.preferences.edit.keyframe_new_interpolation_type='LINEAR'
bpy.context.preferences.filepaths.save_version=0
scene.frame_start=1;scene.frame_end=151;scene.render.fps=30;scene.render.fps_base=1.
scene.frame_set(1)
for key in ['fold_and_underside','bound_selvedge','bright_turn','folded_bias']:
    o=bpy.data.objects['Z1 · Mantle | '+key.replace('_',' ')]
    assert not o.data.shape_keys
    base=np.empty(len(o.data.vertices)*3,dtype='f')
    o.data.vertices.foreach_get('co',base)
    base=base.reshape(-1,3)
    sample=np.load('work/bind-'+key+'.npy')
    tr=KDTree(len(sample))
    for j,v in enumerate(sample):tr.insert(v,j)
    tr.balance()
    co=base[:,[0,2,1]]*[971,971,-971]
    near=[tr.find(v) for v in co]
    ids=np.array([i for _,i,err in near])
    deviation=max(err for _,i,err in near)
    print(key,'fit',deviation,'vertices',len(co),flush=True)
    assert deviation<.003
    paths=np.memmap('work/'+key+'.cache',dtype='f',mode='r',shape=(151,len(sample),3))
    assert np.max(np.abs(paths[0]))==0.
    o.shape_key_add(name="Z1 • Rest",from_mix=False)
    state=o.data.shape_keys;state.use_relative=False
    state.key_blocks[0].interpolation='KEY_LINEAR'
    for t in range(1,151):
        frame=o.shape_key_add(name='Z2 • %03d'%(t+1),from_mix=False)
        frame.interpolation='KEY_LINEAR'
        d=paths[t,ids,:][:,[0,2,1]]*[1,-1,1]
        frame.data.foreach_set('co',np.ascontiguousarray(base+d,dtype='f').ravel())
    assert abs(state.key_blocks[-1].frame-1500)<.1
    for tick in [0,150]:
        state.eval_time=tick*10
        state.keyframe_insert(data_path="eval_time",frame=tick+1,group='Z2 • Drape')
    for layer in state.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for key in fc.keyframe_points:key.interpolation='LINEAR'
                    fc.update()
    o['cloth']='Z2   /   XPBD 180 Hz · 30 fps'
scene.timeline_markers.clear()
for label,f in [('重力释放',1),('顺风',51),('顺风展开',57),('逆风',101),('逆风回收',108),('静置',151)]:
    scene.timeline_markers.new(label,frame=f)
for f in ['cloth.js','bake.mjs','physics.js','prepare_cloth.py','bake.py']:
    txt=bpy.data.texts.new('Z2 • '+f)
    txt.write(Path(f).read_text())
txt=bpy.data.texts.new('00 • Z2 披风模拟')
txt.write("""Z2    披风布料试验
1–50 帧重力落定。51–100 帧顺风，101–151 帧逆风。以每秒 30 帧播放。
工作台使用 180 Hz 子步计算。此处烘焙了披风主体与三条滚边，保留 Z1 在 Basis。
姿态为立姿。碰撞基于这套站姿取样。若改动骨架，需重算碰撞和烘焙。
头发和礼服的预览风动未写入本文件。
""")
scene.frame_set(57)
print('time at 57',state.eval_time)
assert abs(state.eval_time-560)<.01
scene.frame_set(51)
txt=bpy.data.texts.new('00 • Z3 衣装分层')
txt.write("""Z3    腰部和肩部
DRESS 视图层内有 12 个标有 Z3 的构件分组。按集合控制显隐。
前衣片、翻领和蓝里襟、肩章、领巾、胸前徽饰、宽腰带、斜带和吊带、珐琅与扣件、红穗、腰链和吊坠、袖饰、贴肩发束。
原始发束 UV 与发色保留。前发调整在静态基形中。网页中可测试不同方向的风。时间轴保留 Z2 披风的 151 帧烘焙。
""")
bpy.ops.wm.save_as_mainfile(filepath=str(Path('review/Silver-Z3.blend').resolve()),compress=True,relative_remap=False)


