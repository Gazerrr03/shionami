"""Compare original, increased lamp power and local shader calibration on the same pose."""
import bpy as b, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from portrait import calibrate
target=Path(sys.argv[sys.argv.index('--')+1]).resolve()
target.mkdir(parents=True,exist_ok=True)
s=b.context.scene
s.frame_set(1501)
s.camera=b.data.objects['meet']
s.render.resolution_percentage=65
s.cycles.samples=3
s.render.use_persistent_data=True
s.render.use_border=True
s.render.use_crop_to_border=True
s.render.border_min_x=.392
s.render.border_max_x=.832
s.render.border_min_y=.31
s.render.border_max_y=.97
for mode in ['old','fill','local']:
    b.data.objects['画室 · 柔光'].data.energy=195 if mode=='fill' else 51
    if mode=='local':calibrate()
    s.render.filepath=str(target/(mode+'.png'))
    b.ops.render.render(write_still=True)
