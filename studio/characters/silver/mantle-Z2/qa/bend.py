"""Measure the change in surface direction across the return in both Blender files."""
import bpy,json,numpy as np
from pathlib import Path
tag=Path(bpy.data.filepath).stem.split('-')[-1]
o=next(o for o in bpy.context.scene.objects if o.get('part')=='cape' and 'fold and underside' in o.name)
a=np.empty(len(o.data.vertices)*3,'f')
o.data.vertices.foreach_get('co',a)
p=(a.reshape(2,-1,85,3).mean(axis=0)*[971,971,-971]+[0,0,985])
def unit(a):
    return a/np.maximum(1.e-10,np.linalg.norm(a,axis=-1,keepdims=True))
n=unit(np.cross(np.gradient(p,axis=1),np.gradient(p,axis=0)))
a,b=n[:-1],n[1:]
dist=np.linalg.norm(np.diff(p,axis=0),axis=-1)
k=np.degrees(np.arccos(np.clip((a*b).sum(-1),-1,1)))/dist
x,d,t=((p[1:]+p[:-1])*.5).transpose(2,0,1)
# Fixed coordinates in reference-height units, on the exposed back of the upper arm.
seam=286+.292*(x-48)+.00165*np.maximum(x-85,0)**2+.042*(d-75)
valid=(abs(t-seam)<15)&(x>=75)&(x<=165)&(d>54)
stats={'count':int(valid.sum()),'median':round(float(np.median(k[valid])),3),'p95':round(float(np.percentile(k[valid],95)),3),'max':round(float(k[valid].max()),3)}
print(tag,stats)
Path(f'review/bend-{tag}.json').write_text(json.dumps(stats,indent=2))

