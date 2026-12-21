"""Read-only comparison. Fixed windows in 01. No search over camera, colors, cropping or pixels."""
import numpy as np
from PIL import Image
import sys,json
from pathlib import Path
from scipy import ndimage as ndi
art=np.array(Image.open('source/head.png').convert('RGB'),float)
# One set of original head-sheet windows in each view. Angular gaps and overlaps with hair count.
views={
 'front':(0,[(148,292,381,366),(228,383,305,453),(226,456,308,504),(170,299,354,524)]),
 'quarter':(1540,[(81,288,310,367),(142,380,213,454),(147,457,231,503),(122,298,286,514)]),
 'left':(500,[(94,284,184,363),(42,383,104,451),(70,452,131,495),(79,290,194,516)])}
def read(path):
 a=np.array(Image.open(path).convert('RGBA'),float)
 f=a.shape[1]//520;assert a.shape==(620*f,520*f,4)
 c=255+(a[:,:,:3]-255)*a[:,:,3:]/255
 return c.reshape(620,f,520,f,3).mean((1,3))
def edge(m):
 lum=m@[.2126,.7152,.0722]
 return np.hypot(ndi.sobel(lum,0),ndi.sobel(lum,1))>=80
def stats(a,b):
 diff=abs(a-b);e=edge(a);g=edge(b)
 pre=(ndi.distance_transform_edt(~e)[g]<=2).mean()
 rec=(ndi.distance_transform_edt(~g)[e]<=2).mean()
 return [round(float(diff.mean()),2),round(float((diff.max(axis=2)<=24).mean()*100),2),round(float(200*pre*rec/(pre+rec+1e-8)),2)]
out={}
for vers in sys.argv[1:]:
 out[vers]={}
 for view,(x0,boxes) in views.items():
    ref=art[:620,x0:x0+520]
    b=read('qa/'+vers+'-head-'+view+'.png')
    allbox=np.zeros(ref.shape[:2],bool)
    r=out[vers][view]={}
    for i,((l,t,x,y),region) in enumerate(zip(boxes,['eyes','nose','lips','face'])):
        if i<3:allbox[t:y,l:x]=True
        r[region]=stats(ref[t:y,l:x],b[t:y,l:x])
    delta=abs(ref-b)[allbox];r['features']=[round(float(delta.mean()),2),round(float((delta.max(axis=1)<=24).mean()*100),2)]
    r['head']=stats(ref[23:552,34:483],b[23:552,34:483])
    print(vers,view,' '.join(k+' '+'/'.join(map(str,v)) for k,v in r.items()))
Path('qa/results.json').write_text(json.dumps(out,indent=2))

