import bpy,bmesh,json,numpy as np,hashlib,sys
from mathutils.bvhtree import BVHTree
from pathlib import Path
sc=bpy.context.scene
v=next(v for v in sc.view_layers if v.name.startswith('DRESS'))
bpy.context.window.view_layer=v;v.update()
def meshes():return [o for o in sc.objects if o.type=='MESH']
exec(Path("frozen.py").read_text())
obs=[o for o in v.objects if o.type=='MESH']
tag=Path(bpy.data.filepath).stem.split('-')[-1]
cape=[o for o in obs if o['part']=='cape'];main=next(o for o in cape if 'fold and underside' in o.name or 'shoulder drape' in o.name)
def soup(o):
    m=o.data;vs=np.empty(len(m.vertices)*3,'f');m.vertices.foreach_get('co',vs)
    a=vs.reshape(-1,3)*[971,971,-971]+[0,0,985]
    tri=np.empty(len(m.loop_triangles)*3,'i');m.loop_triangles.foreach_get('vertices',tri);tri=tri.reshape(-1,3)
    return a,tri
def tree(a,tri):
    return BVHTree.FromPolygons(a.tolist(),tri.tolist(),all_triangles=True)
# Inspect outer edging and front binding against the same actor meshes as the drape.
panels=[o for o in cape if any(tok in o.name for tok in ['bound selvedge','bright turn','folded bias'])]
assert len(panels)==3
report={}
surroundings={}
for o in obs:
    if o['part'] in ('cape','head','bangs','coif','foot'):continue
    b,t=soup(o)
    if b[:,0].max()<40 or b[:,2].max()<164 or b[:,2].min()>527 or b[:,1].max()<-36:continue
    surroundings[o.name]=tree(b,t)
for panel in panels:
    a,f=soup(panel)
    c=tree(a,f)
    found={}
    for name,other in surroundings.items():
        hits=c.overlap(other)
        if not hits:continue
        heights=a[f[[i for i,j in hits]],2]
        found[name]=[len(hits),round(float(heights.min()),2),round(float(heights.max()),2)]
    report[panel.name]=found
    print(panel.name,found)
Path('review/edge-'+tag+'.json').write_text(json.dumps(report,indent=2))

