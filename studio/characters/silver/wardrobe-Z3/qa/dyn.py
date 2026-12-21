"""Collision sampling of the actual exported GLB after preview deformations (rest pose)."""
import json, sys, numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
tag=sys.argv[-1]
folder=Path("work/motion-"+tag)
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
# Weld only identical positions in the rest mesh. The GLB has duplicated UV rims.
p=pos(main,0)
g,idx,inv=np.unique(p,axis=0,return_index=True,return_inverse=True)
f=inv.ravel()[main['f']]
e=np.vstack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]])
ed,counts=np.unique(np.sort(e,axis=1),axis=0,return_counts=True)
assert np.all(counts==2)
chi=len(g)-len(ed)+len(f)
print("euler",chi,"welded vertices",len(g),"triangles",len(f),flush=True)
assert chi==2
def inspect(i):
    a=pos(main,i)
    assert np.max(np.abs(a-a[idx][inv.ravel()]))<1.e-6
    a=a[idx];c=tree(a,f);err={}
    def collect(label,bad):
        if not bad:return
        pts=a[f[[j for j,k in bad]]].mean(1)
        err[label]=[len(bad),np.round(pts.min(0),2).tolist(),np.round(pts.max(0),2).tolist()]
    collect('self',[(j,k)for j,k in c.overlap(c)if j<k and not set(f[j])&set(f[k])])
    for o in obs:
        if o is main:continue
        ob=o['tree'] if 'tree' in o else tree(pos(o,i),o['f'])
        collect(o['name'],c.overlap(ob))
    print(i,err,flush=True)
    return err
res={i:inspect(i) for i in [0]+[a*s for s in [1,-1]for a in [10,17,23,31,42,64,92]]}
out=dict(topology=dict(points=len(g),triangles=len(f),euler=chi),meshes=len(obs),hz=90,overlap=res)
Path('review/dynamic-'+tag+'.json').write_text(json.dumps(out,indent=2))

