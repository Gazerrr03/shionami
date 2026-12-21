import json,sys
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import label,binary_erosion
for v in sys.argv[1:]:
 rows={}
 for path in sorted(Path("qa/spin-"+v).glob("*.png")):
    a=np.array(Image.open(path).convert("RGBA"))
    visible=(a[:,:,0]>=128)&(a[:,:,3]>=128)
    sizes=sorted(np.bincount(label(visible,np.ones((3,3)))[0].ravel())[1:].tolist(),reverse=True)
    rows[path.stem]=sizes
 assert len(rows)==78
 print(v,'feedback',rows['156.5_-59.4'],'split',sum(1 for d in rows.values() if len(d)>1 and d[1]>0),'max',max((d[1] if len(d)>1 else 0,k) for k,d in rows.items()))
 print([(k,s[1:3]) for k,s in rows.items() if len(s)>1 and s[1]>10][:17])
 Path('review/visibility-'+v+'.json').write_text(json.dumps(rows,indent=2))
