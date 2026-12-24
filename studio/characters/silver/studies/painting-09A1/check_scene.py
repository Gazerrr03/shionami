"""Open the saved copy for a camera and motion check plus a room still."""
import bpy as b,sys
from mathutils import Vector
from pathlib import Path
target=Path(sys.argv[sys.argv.index('--')+1]).resolve()
target.mkdir(parents=True,exist_ok=True)
s=b.context.scene
shots=[(1,'窗边 · 坐姿'),(22,'笔尖'),(59,'画侧'),(78,'正面'),(98,'笔尖')]
assert s.frame_end==120 and s.render.fps==18
assert sorted((m.frame,m.camera.name) for m in s.timeline_markers)==shots
assert not [img.name for img in b.data.images if img.source=='FILE' and not img.packed_file and not img.has_data]
ink=[x for x in b.data.collections['09A1 · 纸上笔触'].objects if x.name.startswith('落笔')]
assert len(ink)==5
last=[0]*5
tip=b.data.objects['右手 · 水彩笔']
board=b.data.objects['左手托板']
gaps=[]
for i in range(1,121):
    s.frame_set(i)
    ends=[o.data.bevel_factor_end for o in ink]
    assert all(a>=c-1e-6 for a,c in zip(ends,last))
    local=board.matrix_world.inverted()@tip.matrix_world.translation*1.86
    if any(0<a<1 for a in ends):
        gaps.append(abs(local.z+.0011))
        assert abs(local.x)<.21 and abs(local.y)<.16
    last=ends
assert min(last)>.999 and max(gaps)<1e-5
print('Five strokes, contact frames:',len(gaps),'Max normal error (m)',max(gaps),flush=True)
s.timeline_markers.clear()
s.camera=b.data.objects['entry']
s.frame_set(36)
s.render.resolution_x=1152;s.render.resolution_y=648
s.cycles.samples=5
s.render.filepath=str(target/'room.png')
b.ops.render.render(write_still=True)
