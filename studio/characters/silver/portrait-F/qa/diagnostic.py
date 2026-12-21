"""Compare fixed crops in the final Chrome output with one feature off at a time.
Does not change images. These counts are local diagnostics, not similarity scores."""
from pathlib import Path
from PIL import Image
import numpy as np, json
windows={'forelock':[442,279,529,373],'ear':[838,843,875,923],'lash':[431,612,617,693],'cheek':[676,828,733,874]}
out={'windows':windows}
for v in ('E','F'):
    def get(kind):
        return np.array(Image.open(f'qa/{v}-{kind}-head-quarter.png').convert('RGB'),np.int16)
    base=get('all')
    assert (Path('qa')/f'{v}-all-head-quarter.png').read_bytes()==(Path('qa')/f'Hi{v}-head-quarter.png').read_bytes()
    glow=base-get('matte')
    veil=base-get('veilOff')
    r=out[v]={}
    for area,(l,t,rt,bt) in windows.items():
        if area in ('forelock','ear'):
            # A horizontal seam changes from one scanline to the next.
            change=abs(np.diff(glow[t:bt,l:rt].astype(float)@[.2126,.7152,.0722],axis=0))
            r[area]={'pairs':int(change.size),'jumps_above_3':int((change>3).sum()),'peak':round(float(change.max()),2),'p99':round(float(np.percentile(change,99)),2)}
        else:
            g=abs(veil[t:bt,l:rt]).max(axis=2)
            r[area]={'px':int(g.size),'veil_above_4':int((g>4).sum())}
for view in ('front','quarter','left','back'):
    assert (Path('qa')/f'HiE-clear-{view}.png').read_bytes()==(Path('qa')/f'HiF-clear-{view}.png').read_bytes()
print(json.dumps(out,indent=2))
Path('review/diagnostic.json').write_text(json.dumps(out,indent=2))
