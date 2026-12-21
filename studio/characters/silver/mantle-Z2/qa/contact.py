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
a,f=soup(main)
c=tree(a,f);ct=a[f].mean(axis=1)
intersections={}
def check(pairs,k):
    arr=np.array([i for i,j in pairs])
    if len(arr)==0:return
    if k=='self':
        for i,j in pairs:print(i,j,[(int(h//85)%139,int(h%85))for h in f[i]],ct[i].round(2))
    b=ct[arr];rec=[len(arr),b.min(0).round(2).tolist(),b.max(0).round(2).tolist()]
    intersections[k]=rec;print(k,rec)
check([(i,j) for i,j in c.overlap(c) if i<j and not(set(f[i])&set(f[j]))],'self')
for o in obs:
    if o['part'] in ('cape','head','bangs','coif','foot'):continue
    b,t=soup(o)
    if b[:,0].max()<40 or b[:,2].max()<164 or b[:,2].min()>527 or b[:,1].max()<-36:continue
    check(c.overlap(tree(b,t)),o.name)
rig=sc.objects['Silver | FK']
bound=0
for o in cape:
    assert o.find_armature()==rig
    for p in o.data.vertices:
        assert len(p.groups)>0 and abs(sum(g.weight for g in p.groups)-1)<1e-5
        bound+=1
        assert all(o.vertex_groups[g.group].name=='Clavicle.L' for g in p.groups)
    bm=bmesh.new();bm.from_mesh(o.data)
    assert all(e.is_manifold for e in bm.edges),o.name
    bm.free()
protected=fingerprint({o['part']for o in meshes()if o.get('part')!='cape'})
bm=bmesh.new();bm.from_mesh(main.data)
chi=len(bm.verts)-len(bm.edges)+len(bm.faces)
boundary=sum(not e.is_manifold for e in bm.edges)
bad=sum(not e.is_contiguous for e in bm.edges)
traversed=set()
islands=0
for pt in bm.verts:
    if pt in traversed:continue
    islands+=1
    stack=[pt]
    while stack:
        p=stack.pop()
        if p in traversed:continue
        traversed.add(p)
        stack.extend(e.other_vert(p)for e in p.link_edges)
topo=dict(euler=chi,bodyCount=islands,boundary=boundary,windingMismatch=bad,tunnels=islands-chi//2)
bm.free()
print('topology',topo)
if tag in ('Y','Z','Fast'):assert topo==dict(euler=2,bodyCount=1,boundary=0,windingMismatch=0,tunnels=0)
res={'topology':topo,'intersections':intersections,'rest':protected,'cape':fingerprint({'cape'}),'vertices':bound,'meshes':len(cape),'bones':len(rig.data.bones),'images':len([i for i in bpy.data.images if i.packed_file])}
print('stats',list(res.items())[1:])
Path('review/contact-'+tag+'.json').write_text(json.dumps(res,indent=2))

