"""Re-test the main hair and new strands against the eyelids, upper costume and hands."""
import bpy
import sys
from pathlib import Path
from mathutils.bvhtree import BVHTree
import numpy as np
import json

scene = bpy.context.scene
head, body, hair, silk = [scene.objects[k] for k in ('Head','Body','Hair','Hair | Silk')]
def region(obj, predicate=None):
    triangles = [t.vertices[:] for t in obj.data.loop_triangles if not predicate or predicate(t.vertices)]
    used, inds = np.unique(np.array(triangles).ravel(),return_inverse=True)
    faces = inds.reshape(-1,3).tolist()
    dest = np.empty(3*len(obj.data.vertices),dtype=np.float32)
    def sample(graph):
        obj.evaluated_get(graph).data.vertices.foreach_get('co',dest)
        return BVHTree.FromPolygons(dest.reshape(-1,3)[used].tolist(),faces,all_triangles=True)
    return sample

groups = [head.vertex_groups[v.groups[0].group].name for v in head.data.vertices]
islands = body.data.attributes['DeepSeekIsland'].data
eyes = region(head, lambda t: groups[t[0]].startswith('Eye.'))
outfit = region(body, lambda t: any(body.data.vertices[i].co.z>.99 for i in t) or
                islands[t[0]].value in (3,4,5,6,21,22,35,36))
layers = {obj.name:region(obj) for obj in (hair,silk)}
failures = []
for frame in range(1, scene.frame_end+1):
    scene.frame_set(frame)
    graph = bpy.context.evaluated_depsgraph_get()
    skin, cloth = eyes(graph),outfit(graph)
    for label,fn in layers.items():
        layer = fn(graph)
        eye = layer.overlap(skin)
        hits = layer.overlap(cloth)
        if eye or hits:
            failures.append(dict(frame=frame,layer=label,eye=len(eye),outfit=len(hits),
                                 triangle=(hits or eye)[0][0]))
result = dict(frames=frame,bones=len(scene.objects['DeepSeek'].data.bones),failures=failures)
Path(sys.argv[-1]).write_text(json.dumps(result,indent=2))
print('Hair intersections',len(failures),failures[:4])
assert not failures
