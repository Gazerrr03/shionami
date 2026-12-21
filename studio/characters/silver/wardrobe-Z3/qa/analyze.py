import bpy,sys,json,numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
view=next(v for v in bpy.context.scene.view_layers if v.name.startswith("DRESS"))
bpy.context.window.view_layer=view
meta={};trees={};ps={}
for o in view.objects:
 if o.type!='MESH' or o.get('part') in ['foot','hands','head','coif','bangs']:continue
 p=np.empty(len(o.data.vertices)*3,dtype='f');o.data.vertices.foreach_get('co',p)
 p=p.reshape(-1,3)*[971,971,-971]+[0,0,985];n=o.name
 if p[:,2].min()>558:continue
 meta[n]=dict(part=o.get('part'),mat=[m.name for m in o.data.materials],bbox=np.r_[p.min(0),p.max(0)].round(2).tolist(),groups=[g.name for g in o.vertex_groups],nv=len(p),nf=len(o.data.polygons),extra=list(o.keys()))
 ps[n]=p
 trees[n]=BVHTree.FromPolygons(p.tolist(),[list(f.vertices)for f in o.data.polygons])
def hits(a,b):
 q=trees[a].overlap(trees[b])
 if not q:return None
 return len(q)
pairs={}
for a,o in meta.items():
 if o['part']!='flow' and not a.startswith(('Z3 ·','Insignia')) and not a.startswith(('Belt','Lapels','Jacket','V · Prick','Buckle','Shoulder','Jabot','Cravat','Brooch','Aiguill','Sash')):continue
 pairs[a]={}
 for b,z in meta.items():
    if b==a or z['part']=='flow':continue
    val=hits(a,b)
    if val:pairs[a][b]=val
tag=sys.argv[-1]
Path('work/'+tag+'.json').write_text(json.dumps(meta,indent=2,ensure_ascii=False))
Path('work/'+tag+'-hit.json').write_text(json.dumps(pairs,indent=2,ensure_ascii=False))
np.savez('work/'+tag+'.npz',**ps)
