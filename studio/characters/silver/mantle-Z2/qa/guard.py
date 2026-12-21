from pathlib import Path
import json,numpy as np
from PIL import Image
def pixels(v,m):
    a=np.array(Image.open(f"qa/{v}-{m}-{k}.png").convert('RGBA'))
    return int(((a[:,:,0]>127)&(a[:,:,3]>127)).sum())
out={}
for k in 'back,nearBack,pastBack,front,quarter,away,left'.split(','):
    den=pixels('Z','bareguard')
    row=out[k]={'uncovered':den}
    for tag in ('Z','Z1'):
        n=pixels(tag,'guard')
        row[tag]={'px':n,'pct':round(100*n/den,2) if den else None}
    print(k,row)
Path('review/guard.json').write_text(json.dumps(out,indent=2))


