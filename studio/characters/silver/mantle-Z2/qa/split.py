"""Report the prominence of a split along the lower silhouette of the isolated cloth.
The unit is one pixel at 360 x 432, with two subpixel samples on each axis.
A monotone slope has zero prominence. No colour or body segmentation is used.
"""
from pathlib import Path
from PIL import Image
from scipy.ndimage import median_filter
import numpy as np,sys,json
tags=sys.argv[1:] or ['Z','Z1']
out={}
for k in 'report,rimA,rimB,rimC,rimD,front,quarter,check,sixty,left,reverse120,away,back,minus45,other,top,undertilt,nearBack,pastBack,backHigh,backLow,elbow,elbowUp,elbowDown,lookside,underArm,lowSide,lowRear,lowDeep,drift,farTurn'.split(','):
    if not all(Path('qa/'+tag+'-solo-'+k+'.png').is_file() for tag in tags):continue
    row=out[k]={}
    for tag in tags:
        a=np.asarray(Image.open('qa/'+tag+'-solo-'+k+'.png').convert("RGBA"))[:,:,3]>=128
        x=np.where(a.any(0))[0]
        bottom=a.shape[0]-1-np.argmax(a[::-1],0)[x]
        y=median_filter(bottom,size=5,mode='nearest')
        depth=np.minimum(np.maximum.accumulate(y),np.maximum.accumulate(y[::-1])[::-1])-y
        row[tag]={'max':float(depth.max()/2),'area':round(float(depth.sum()/4),1)}
    print(k,*[r['max'] for r in row.values()])
if tags==['Z','Z1']: Path('review/split.json').write_text(json.dumps(out,indent=2))


