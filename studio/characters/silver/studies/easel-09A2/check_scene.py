"""Reopen 09A2 independently. Check camera cuts, dip, and growing paint trails."""
import bpy as b
from mathutils import Vector
from pathlib import Path

s=b.context.scene
assert (s.frame_start,s.frame_end,s.render.fps,s.render.fps_base)==(1,108,18,1)
shots=[(1,'调色盘'),(23,'窗边画架'),(51,'肩后 · 灯影'),(87,'提笔')]
assert sorted((m.frame,m.camera.name) for m in s.timeline_markers)==shots
missing=[i.name for i in b.data.images if i.source=='FILE' and not i.packed_file
         and not Path(b.path.abspath(i.filepath)).is_file()]
assert not missing,missing
ink=[o for o in b.data.collections['09A2 · 水中灯影'].objects if o.name.startswith('灯影 · ')]
assert len(ink)==3
tip=b.data.objects['右手 · 水彩笔']
board=b.data.objects['左手 · 枫木调色盘']
canvas=b.data.objects['画布 · 近岸']

def endpoint(ob,fraction):
    pts=[ob.matrix_world@p.co.xyz for p in ob.data.splines[0].points]
    lengths=[(p-q).length for p,q in zip(pts,pts[1:])]
    remaining=sum(lengths)*fraction
    for i,d in enumerate(lengths):
        if remaining<=d:
            return pts[i].lerp(pts[i+1],remaining/d)
        remaining-=d
    return pts[-1]

last=[0]*3
errors=[]
normal=[]
counts=[0]*3
for i in range(1,109):
    s.frame_set(i)
    pos=tip.matrix_world.translation
    if 11<=i<=15:
        pickup=(board.matrix_world.inverted()@pos)*1.86
        assert (pickup-Vector((-.107,-.025,.009))).length<.0041, (i,pickup)
    ends=[o.data.bevel_factor_end for o in ink]
    assert all(a>=c-1e-6 for a,c in zip(ends,last))
    for j,f in enumerate(ends):
        if 0<f<1:
            counts[j]+=1
            normal.append(abs((canvas.matrix_world.inverted()@pos).z*1.86+.00145))
            errors.append((endpoint(ink[j],f)-pos).length*1.86)
    last=ends
assert min(counts)>9 and min(last)>.999
print('Stroke frames', counts,'Largest plane error (m)',max(normal),'Largest tip error (m)',max(errors),flush=True)
assert max(normal)<1e-5 and max(errors)<.0004
print('09A2 verified',flush=True)
