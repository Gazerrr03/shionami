import numpy as np,json
from pathlib import Path
d=Path("work/sweep")
spec=json.loads(Path("tailoring.js").read_text().split("export const cut=")[1].strip().rstrip(';'))
p=np.asarray(spec["surface"]).reshape(-1,3)
u=np.arange(len(p)).reshape(139,85)
a=u[:-1,:-1].ravel();b=a+1;c=a+85
ix=np.asarray(spec['shield'])
id=ix[:,0].astype(int)
r=np.cross(p[b]-p[a],p[c]-p[a])
worst=np.ones(3)*1e3
for row in json.loads((d/'runs.json').read_text()):
 file=d/row['label']
 if not file.is_file():continue
 delta=np.fromfile(file,dtype='<f4').reshape(-1,3)*971
 gap=ix[:,5]+np.sum(delta[id]*ix[:,2:5],axis=1)
 g=p+delta
 norm=np.cross(g[b]-g[a],g[c]-g[a])
 proj=np.sum(r*norm,axis=1)/np.sum(r*r,axis=1)
 arm=np.where(ix[:,1]==0,gap,100);body=np.where(ix[:,1]==1e0*3,gap,100)
 vals=[proj.min(),arm.min(),body.min()]
 if np.any(vals<worst):worst=np.minimum(worst,vals)
 if vals[0]<.15 or vals[1]<.95 or vals[2]<1.:
    print(file.name,np.round(vals,2),[divmod(int(q),85) for q in [a[proj.argmin()],id[arm.argmin()],id[body.argmin()]]])
print("min",worst)
