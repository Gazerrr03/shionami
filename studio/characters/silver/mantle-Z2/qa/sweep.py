"""Dense geometry check of the solver trajectory, actual welded GLB topology."""
import numpy as np, json,sys
from pathlib import Path
from mathutils.bvhtree import BVHTree
folder=Path("work/motion-Z1")
obs=json.loads((folder/'objects.json').read_text())
def mesh(o):
    i=str(o['id'])
    return np.fromfile(folder/('p'+i),dtype='<f4').reshape(-1,3)*971.,np.fromfile(folder/('f'+i),dtype='<u4').reshape(-1,3).astype(int)
def bvh(g,f):return BVHTree.FromPolygons(g.tolist(),f.tolist(),all_triangles=True)
o=next(o for o in obs if o['main'])
p,f=mesh(o)
p,ix,inv=np.unique(p,axis=0,return_index=True,return_inverse=True)
f=inv.ravel()[f]
t=json.loads(Path('tailoring.js').read_text().split('export const cut=')[1].strip().rstrip(';'))
bind=np.array(t['map']['fold_and_underside'],dtype=int)[ix]
q0=p[f]
a0=np.cross(q0[:,1]-q0[:,0],q0[:,2]-q0[:,0])
def region(arm):
    ps=[];fs=[];n=0
    for ob in obs:
        if ob['main'] or ob['moving'] or (ob['name'].startswith(('Bracer','Cuff','Sleeve','Glove','Wrist','Gauntlet'))!=arm):continue
        z,k=mesh(ob)
        ps.append(z);fs.append(k+n);n+=len(z)
    return bvh(np.vstack(ps),np.vstack(fs))
arm,body=region(True),region(False)
def check(file):
    delta=np.fromfile(file,dtype='<f4').reshape(-1,3)[bind]*971
    g=p+delta
    tree=bvh(g,f)
    bad=[(j,k)for j,k in tree.overlap(tree)if j<k and not set(f[j])&set(f[k])]
    q=g[f]
    na=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0])
    projection=(na*a0).sum(axis=1)/(a0*a0).sum(axis=1)
    issues=[len(bad),len(tree.overlap(arm)),len(tree.overlap(body))]
    if any(issues) or projection.min()<0:
        where=bind[f[int(np.argmin(projection)),0]]
        print(file.name,issues,round(float(projection.min()),2),divmod(int(where),85),flush=True)
    return dict(self=issues[0],arm=issues[1],body=issues[2],minProjectedArea=float(projection.min()))
folder2=Path('work/sweep')
tests={}
for r in json.loads((folder2/'runs.json').read_text()):
    file=folder2/r['label']
    if file.is_file():tests[file.name]=check(file)
print('tests',len(tests),'min projected area',min(t['minProjectedArea'] for t in tests.values()),flush=True)
Path('review/sweep-Z2.json').write_text(json.dumps(tests,indent=2))
assert all(t['minProjectedArea']>0 and not (t['self']+t['arm']+t['body'])for t in tests.values())
