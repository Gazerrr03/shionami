"""Read the fixed inspection captures. No alignment search or colour fitting."""
import json
from PIL import Image
import numpy as np
from pathlib import Path
keys='front quarter check sixty left reverse120 away back minus45 other top undertilt nearBack pastBack backHigh backLow'.split()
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
import sys
models=sys.argv[1:]
for k in markers:
 axis,scale,off=markers[k]
 u=np.floor(axis+.5+(x-179.5+off)*scale/971).astype(int)
 t=np.floor(14.5+(y+120-14)*scale/971).astype(int)
 art0=art[t,u]
 masks={v:frame(k,'id',v)[2]for v in models}
 window=np.logical_or.reduce(list(masks.values()))
 guard=frame(k,'bareguard','X')[2]
 print("view",k,window.sum())
 for v in models:
    color=frame(k,'standard',v)[0];diff=np.abs(color-art0)
    rates=[]
    for w in [window,window&(y<150),window&(y>=150)&(y<241),window&(y>=241)]:
        rates.append(float(np.round(100*(diff.max(2)[w]<=24).mean(),1)))
    print(v,round(diff[window].mean(),2),rates,"guard",round(100*(guard&~masks[v]).sum()/guard.sum(),1))

