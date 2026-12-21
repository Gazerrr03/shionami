"""Measure both visible edges of the eyebrow lock with fixed, hand marked art coordinates."""
import json
from pathlib import Path
import numpy as np
from trace import read
# Art sheet pixels, 520 by 620 crop, x offsets 0/1540. Dark stroke centre/edge
# approximations at the same heights. Both sides of the shared lock are visible in O and P.
ygrid=np.arange(130,326,15)
guides={
 'front':[[209,213,216,221,226,232,238,254,273,285,298,312,328,344],
          [319,329,337,345,354,359,364,367,371,374,376,378,379,380]],
 'quarter':[[140,140,142,145,149,153,158,182,192,204,217,231,246,262],
            [205,214,222,233,242,253,259,266,274,282,290,296,303,307]]}
out={'label':'03 Under sweep (two projected boundaries)','units':'px on 520 x 620 crop',
 'y':ygrid.tolist(),'hand_marked_art':guides,'sample_count_per_view':2*len(ygrid),
 'method':'longest contiguous row of ID 61, at 2x rendering scale. Boundary x relative to hand-marked art, fixed cameras. Turning is the largest absolute change between adjacent 10px chords over y 130-325.'}
for v in guides:
 for k in ('O','P'):
    assert 'Under_sweep' in json.loads(Path('qa/Id'+k+'.json').read_text())['61'][1]
    im=read(k,v)
    def edge(y):
        pixels=np.flatnonzero(im[y*2]==61)
        span=max(np.split(pixels,np.where(np.diff(pixels)>1)[0]+1),key=len)
        assert len(span)>=4, (v,k,y)
        return [span[0]/2,(span[-1]+1)/2]
    x=np.array([edge(y) for y in range(130,326)]).T
    a=x[:,ygrid-130]
    err=abs(a-np.array(guides[v]))
    angles=np.degrees(np.arctan((x[:,10:]-x[:,:-10])/10))
    delta=abs(angles[:,10:]-angles[:,:-10])
    r=out.setdefault(v,{})[k]=dict(mean_abs_px=round(float(err.mean()),2),median_abs_px=round(float(np.median(err)),2),worst_px=float(err.max()),within_4px=int((err<=4).sum()),
        mean_abs_left_right_px=err.mean(axis=1).round(2).tolist(),max_turn_left_right_deg=delta.max(axis=1).round(1).tolist(),
        max_turn_y=(delta.argmax(axis=1)+140).tolist())
    print(v,k,r)
    r["x_left_right"]=a.tolist()
Path("review/seams.json").write_text(json.dumps(out,indent=2))


