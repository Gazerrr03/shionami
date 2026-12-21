"""Use world coordinates including Three.js skinning. Keep all cape parts in this test."""
import json,sys,numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
tag=sys.argv[-1]
folder=Path("work/skinned-"+tag)
obs=json.loads((folder/'objects.json').read_text())
def pos(o,i):
    src=('s'+str(i)+'_' if i and o['moving'] else 'p')+str(o['id'])
    return np.fromfile(folder/src,dtype='<f4').reshape(-1,3)*[971,-971,-971]+[0,985,0]
def tree(a,f):
    return BVHTree.FromPolygons(a.tolist(),f.tolist(),all_triangles=True)
def faces(o):
    return np.fromfile(folder/('f'+str(o['id'])),dtype='<u4').reshape(-1,3)
cape=[o for o in obs if o['main']]
arm=[o for o in obs if not o['main']]
groups={}
for o in arm:
    name=o['name']
    kind='hand' if 'Glove_|' in name or 'Wrist' in name else 'guard' if 'Gauntlet' in name or 'Bracer' in name else 'cuff' if 'Cuff' in name or 'elbow' in name else 'sleeve'
    groups.setdefault(kind,[]).append(o)
    o['tree']=tree(pos(o,0),faces(o))
assert set(groups)=={'sleeve','hand','guard','cuff'} and len(cape)==19
cf=[];offset=0
for o in cape:
    cf.append(faces(o)+offset);offset+=len(pos(o,0))
cf=np.vstack(cf)
def inspect(i):
    cloth=tree(np.vstack([pos(o,i)for o in cape]),cf)
    overlap={}
    for o in arm:
        hit=cloth.overlap(o['tree'])
        if hit:overlap[o['name']]=len(hit)
    # Conservative inspection of vertices against the actual triangles.
    dist={}
    if i in (0,23,-23,42,-42):
        for k,os in groups.items():
            xyz=np.vstack([pos(o,0) for o in os]);xyz=xyz[xyz[:,0]>0]
            dist[k]=round(float(min(cloth.find_nearest(p)[3] for p in xyz)),4)
    if overlap or dist: print(i,overlap,dist,flush=True)
    return dict(collisions=overlap,vertexToSurface=dist)
samples=[0]+[a*s for s in (1,-1) for a in [1,3,5,7,9,10,11,12,14,16,17,19,21,23,25,27,29,31,34,38,42,48,55,64,78,92,114,156,210]]
report={i:inspect(i) for i in samples}
out=dict(arm={k:[o['name'] for o in os] for k,os in groups.items()},cloth=len(cape),samples=len(samples),hz=90,report=report)
Path('review/arm-'+tag+'.json').write_text(json.dumps(out,indent=2))
assert all(not p['collisions'] for p in report.values())
print('PASS',len(cape),len(arm),len(samples))

