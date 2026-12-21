from PIL import Image
import numpy as np,json
from scipy import ndimage as nd
from pathlib import Path
def coverage(key):
    # Take the average projected coverage of each small sensor cell at 2:3 sampling.
    a=np.asarray(Image.open('review/'+key+'.png'))[:,:,3].astype(float)/255
    assert a.shape==(1536,648)
    filt=np.array([[2,1,0],[0,1,2]])/3
    return np.einsum('aj,ijkl,bl->iakb',filt,a.reshape(512,3,216,3),filt).reshape(1024,432)>=.5
def iou(x,y):return round(float((x&y).sum()/(x|y).sum()*100),2)
report={}
for k in ('front','left','back'):
    ref=np.fromfile('source/'+k+'.mask',np.uint8).reshape(1024,432)>0
    alpha=coverage('DRESS-'+k);fg=nd.binary_fill_holes(nd.binary_closing(alpha,np.ones((3,3),bool)))
    report[k]={'clothedIoU':iou(ref,fg),'directAlphaIoU':iou(ref,alpha)}
    mismatch=ref^fg
    report[k]['differencePx']=int(mismatch.sum())
    if k=='left':report[k]['posteriorX257']=int(mismatch[:,257:].sum())
sil=coverage('FIT-front')
def central(t):
    a=np.split(np.flatnonzero(sil[t]),np.flatnonzero(np.diff(np.flatnonzero(sil[t]))>1)+1)
    return int(max(len(r) for r in a))
report['fitted']={str(t):central(t) for t in [207,220,265,300,353,443,456]}
print(report);Path('review/metrics.json').write_text(json.dumps(report,indent=2))

