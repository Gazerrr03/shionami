import bpy, numpy as np, json
from pathlib import Path
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
scene=bpy.context.scene
assert scene.frame_end==151 and scene.render.fps==30
keys=['fold_and_underside','bound_selvedge','bright_turn','folded_bias']
items={}
for key in keys:
    o=bpy.data.objects['Z1 · Mantle | '+key.replace('_',' ')]
    mesh=o.data
    assert len(mesh.shape_keys.key_blocks)==151
    ref=np.empty(len(mesh.vertices)*3,dtype=np.float32)
    mesh.vertices.foreach_get('co',ref)
    ref=ref.reshape(-1,3)
    fit=np.load('work/bind-'+key+'.npy')
    tr=KDTree(len(fit))
    for j,v in enumerate(fit):tr.insert(v,j)
    tr.balance()
    ids=[tr.find(q)[1] for q in ref[:,[0,2,1]]*[971,971,-971]]
    paths=np.memmap('work/'+key+'.cache',dtype='f',mode='r',shape=(151,len(fit),3))
    faces=np.array([list(f.vertices)for f in mesh.loop_triangles],dtype=int)
    items[key]=o,paths,ref,ids,faces
folder=Path("work/skinned-Z1")
points=[];indices=[];n=0
for ob in json.loads((folder/'objects.json').read_text()):
    if ob['main']:continue
    i=str(ob['id'])
    q=np.fromfile(folder/('p'+i),dtype='<f4').reshape(-1,3)[:,[0,2,1]]*[1,-1,1]
    f=np.fromfile(folder/('f'+i),dtype='<u4').reshape(-1,3)
    points.append(q);indices.append(f+n);n+=len(q)
arm=BVHTree.FromPolygons(np.vstack(points).tolist(),np.vstack(indices).tolist(),all_triangles=True)
report={}
for frame in range(1,152):
    scene.frame_set(frame)
    dg=bpy.context.evaluated_depsgraph_get()
    errors=[];hits=0;inversions=0
    for key,(o,paths,ref,ids,f) in items.items():
        assert abs(o.data.shape_keys.eval_time-10*(frame-1))<.02
        item=o.evaluated_get(dg)
        p=np.empty(len(item.data.vertices)*3,dtype='f')
        item.data.vertices.foreach_get('co',p)
        p=p.reshape(-1,3)
        expected=ref+paths[frame-1,ids,:][:,[0,2,1]]*[1,-1,1]
        errors.append(float(np.max(np.abs(p-expected))))
        tree=BVHTree.FromPolygons(p.tolist(),f.tolist(),all_triangles=True)
        hits+=len(tree.overlap(arm))
        if key==keys[0]:
            inversions=sum(1 for j,k in tree.overlap(tree) if j<k and not set(f[j])&set(f[k]))
    report[frame]=dict(maxError=max(errors),arm=hits,self=inversions)
    if frame%30==1 or max(errors)>1e-6 or hits or inversions:print(frame,report[frame],flush=True)
Path('review/baked-Z2.json').write_text(json.dumps(report,indent=2))
assert all(r['maxError']<1e-6 and r['arm']==0 and r['self']==0 for r in report.values())
print("PASS",len(report),max(r['maxError']for r in report.values()))
