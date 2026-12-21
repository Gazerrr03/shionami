"""Compare the inboard edge of the ivory trim, projected frontally.
Coordinates are in the existing, fixed 971-unit drawing frame, with y=14 at the crown.
These are manual landmarks, not a mask of the entire character.
"""
import numpy as np,json,sys
from pathlib import Path
def ease(x):
    a=np.clip(x,0.,1.);return a*a*(3.-2.*a)
def gauss(x,c,r):return np.exp(-((x-c)/r)**2)
def setup(name):
    ns={'gauss':gauss,'ease':ease}
    exec(Path(name).read_text(),ns)
    return ns
def inspect(ns):
    p=ns['silhouette']
    h,w=p.shape[:2]
    lead=ns['lead']
    reference=np.array([78,78,77,76,75,74,74,77,81,86,90,95,100,106,112,117,123,129,135,140,146,152,157,161,165])
    y=np.arange(210.,331.,5.)
    xy=np.zeros_like(y)
    for i,t in enumerate(y):
        q=lead(t)
        v=np.interp(t,ns['sample'](p,q,np.linspace(0,1,h))[:,2],np.linspace(0,1,h))
        xy[i]=ns['coord'](q,v)[0]
    delta=np.abs(xy-reference)
    return {'station':y.tolist(),'drawing':reference.tolist(),'projection':np.round(xy,2).tolist(),
            'mae':round(float(delta.mean()),3),'max':round(float(delta.max()),3)}
a,b=setup('qa/base_pattern.py'),setup('pattern.py')
out={'Z':inspect(a),'Z1':inspect(b)}
pa,pb=a['silhouette'],b['silhouette']
for k in ('Z','Z1'):print(k,out[k])
for name,mask in [('upperReturn',(pa[:,:,2]<=260.)&(np.linspace(0,1,pa.shape[1])[None,:]>=.77)),('shoulder',pa[:,:,2]<181)]:
    d=np.linalg.norm((pb-pa)[mask],axis=-1)
    out[name]=dict(points=int(len(d)),max=float(d.max()))
    print(name,out[name])
if len(sys.argv)>1 and sys.argv[1]=='Z1':Path('review/facing.json').write_text(json.dumps(out,indent=2))


