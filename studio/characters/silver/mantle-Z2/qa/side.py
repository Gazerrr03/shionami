"""Read the fixed inspection captures. No alignment search or colour fitting."""
import json
from PIL import Image
import numpy as np
from pathlib import Path
keys='front quarter check sixty left reverse120 away back minus45 other top undertilt'.split()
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
for k in markers:
    axis,scale,off=markers[k]
    u=np.floor(axis+.5+(x-179.5+off)*scale/971).astype(int)
    t=np.floor(14.5+(y+120-14)*scale/971).astype(int);ref=art[t,u]
    tags=['V','W','Side']
    test=np.logical_or.reduce([frame(k,"id",j)[2] for j in tags])
    for j in tags:
        diff=np.abs(frame(k,'standard',j)[0]-ref)
        print(k,j,test.sum(),np.round([diff[test].mean(),(diff.max(2)[test]<=24).mean()*100],2))

