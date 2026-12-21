"""Collision sampling of the actual exported GLB after preview deformations (rest pose)."""
import json, sys, numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
tag=sys.argv[-1]
folder=Path("work/bindings-"+tag)
obs=json.loads((folder/'objects.json').read_text())
def pos(o,i):
    src=('s'+str(i)+'_' if i and o['moving'] else 'p')+str(o['id'])
    return np.fromfile(folder/src,dtype='<f4').reshape(-1,3)*[971,-971,-971]+[0,985,0]
def tree(a,f):
    return BVHTree.FromPolygons(a.tolist(),f.tolist(),all_triangles=True)
main=next(o for o in obs if o['main'])
for o in obs:
    o['f']=np.fromfile(folder/('f'+str(o['id'])),dtype='<u4').reshape(-1,3)
    if not o['moving']:o['tree']=tree(pos(o,0),o['f'])

def inspect(i):
    overlap={}
    for src in obs:
        if not src["main"]:continue
        panel=tree(pos(src,i),src['f'])
        for obj in obs:
            if obj['main']:continue
            test=obj['tree'] if 'tree' in obj else tree(pos(obj,i),obj['f'])
            hits=panel.overlap(test)
            if hits:overlap[src['name']+' @ '+obj['name']]=len(hits)
    print(i,overlap,flush=True)
    return overlap
res={i:inspect(i) for i in [0]+[a*s for s in [1,-1]for a in [10,17,23,31,42,64,92]]}
out=dict(bindings=[o['name'] for o in obs if o['main']],surroundings=len(obs)-3,hz=90,overlap=res)
Path('review/binding-test-'+tag+'.json').write_text(json.dumps(out,indent=2))
assert len(out['bindings'])==3 and not any(res.values())

