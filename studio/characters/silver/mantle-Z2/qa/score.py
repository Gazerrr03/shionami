"""Read the fixed inspection captures. No alignment search or colour fitting."""
import json
from PIL import Image
import numpy as np
from pathlib import Path
keys='report rimA rimB rimC rimD front quarter check sixty left reverse120 away back minus45 other top undertilt nearBack pastBack backHigh backLow elbow elbowUp elbowDown lookside underArm lowSide lowRear lowDeep drift farTurn'.split()
markers={'front':(231.5,971,90),'left':(560,967,30),'back':(918.5,969,-90)}
art=np.asarray(Image.open('source/turnaround.png').convert('RGB'),float)
def frame(k,typ,v):
    im=np.array(Image.open(f'qa/{v}-{typ}-{k}.png').convert('RGBA'),float)
    s=im.shape[1]//360
    a=im[:,:,3:]/255
    rgb=255+(im[:,:,:3]-255)*a
    def small(a):return a.reshape(432,s,360,s,-1).mean((1,3))
    return small(rgb),small(a)[:,:,0]>=.5,small(im[:,:,:1]*a)[:,:,0]>127
y,x=np.indices((432,360))
out={}
for k in keys:
    im={v:frame(k,'standard',v) for v in ('Z','Z1')}
    masks={v:frame(k,'id',v)[2]for v in ('Z','Z1')}
    test=np.logical_or(*masks.values())
    rec=out[k]={'visiblePx':{v:int(m.sum())for v,m in masks.items()},'windowPixels':int(test.sum())}
    def delta(mode):
        other=frame(k,mode,'Z1')[0];return int((np.max(np.abs(other-im['Z1'][0]),2)>8).sum())
    rec.update(gustChanged=delta('gust'),returnChanged=delta('return'))
    rec['noCapeIdentical']=Path(f'qa/Z-without-{k}.png').read_bytes()==Path(f'qa/Z1-without-{k}.png').read_bytes()
    if k not in markers:continue
    axis,scale,off=markers[k]
    u=np.floor(axis+.5+(x-179.5+off)*scale/971).astype(int)
    t=np.floor(14.5+(y+120-14)*scale/971).astype(int)
    ref=art[t,u]
    rec['ref']={}
    for tag in ('Z','Z1'):
        rgb,fg,_=im[tag]
        diff=np.abs(rgb-ref)
        def measures(mask):
            win=test&mask
            return {'px':int(win.sum()),'MAE':round(float(diff[win].mean()),2),'rgb24':round(float((diff.max(axis=2)[win]<=24).mean())*100,2)}
        rec['ref'][tag]={'visibleUnion':measures(y>=0),'shoulder':measures(y<112),'bias':measures((y>=112)&(y<211)),'lining':measures(y>=211)}
    print(k,rec['ref'])
for k in out:print(k,out[k]['visiblePx'],out[k]['noCapeIdentical'],out[k]['gustChanged'])
Path('review/angles.json').write_text(json.dumps(out,indent=2))


