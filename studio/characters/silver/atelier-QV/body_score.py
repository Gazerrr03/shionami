from PIL import Image
import numpy as np,json,sys
from pathlib import Path
from scipy.ndimage import distance_transform_edt as edt,sobel
art,bend=[np.array(Image.open('source/'+f+'.png').convert('RGB'),float)for f in ['turnaround','knee']]
views=json.load(open('source/cameras.json'))['views']
def sample(v):
    y,x=np.indices((1024,432));k=v['pxPerUnit']/971
    ix=np.floor((x-215.5)*k+v['axisX']+.5).astype(int);iy=np.floor((y-14)*k+v['crownY']+.5).astype(int)
    def inside(box):
        l,t,r,b=box;return (ix>=l)&(ix<r)&(iy>=t)&(iy<b)
    rgb=np.full((1024,432,3),255.)
    for src,win in [(art,v['window']),(bend,v['bounds'])]:
        m=inside(win);rgb[m]=src[iy[m],ix[m]]
    return rgb
out={}
for v,cfg in views.items():
    m=np.fromfile('source/'+v+'.mask',np.uint8).reshape(1024,432)>0
    a=sample(cfg);out[v]={}
    for tag in sys.argv[1:]:
        im=np.asarray(Image.open(f'qa/{tag}-full-{v}.png').convert('RGBA'),float)
        s=im.shape[0]//1024
        b=im.reshape(1024,s,432,s,4).mean((1,3));fg=b[:,:,3]>=127.5
        rgb=b[:,:,:3]*(b[:,:,3:]/255)+255-b[:,:,3:];diff=abs(rgb-a).max(axis=2)
        both=fg&m;union=fg|m
        rec={}
        def score(mask):return round(float((mask&both&(diff<=24)).sum()/(mask&union).sum()*100),2)
        rec['rgb24']=score(union);rec['maskIoU']=round(float(both.sum()/union.sum()*100),2)
        y,x=np.indices(m.shape)
        for key,l,h in [('collar',134,254),('waist',255,469),('legs',470,721),('shoes',722,986)]:rec[key]=score((y>=l)&(y<h))
        out[v][tag]=rec;print(v,tag,*rec.values())
Path('review/body.json').write_text(json.dumps(out,indent=1))

