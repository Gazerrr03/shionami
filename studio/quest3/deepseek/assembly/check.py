"""Reopen the saved assembly and test the joints changed by assembly on every frame."""
from pathlib import Path
import sys
import json

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

work = Path(sys.argv[-1])
scene = bpy.context.scene
rig = scene.objects['DeepSeek']
head, body, hair = [scene.objects[k] for k in ['Head', 'Body', 'Hair']]
keys = head.data.shape_keys.key_blocks
motion = json.loads((work / 'timing.json').read_text())
assert len(bpy.data.armatures) == 1 and len(rig.data.bones) == 98
assert len(keys) == 22 and len(motion) == scene.frame_end == 1028
assert not bpy.data.libraries
assert all(i.packed_file for i in bpy.data.images if i.source == 'FILE')
assert all(ob.parent == rig and ob.modifiers[0].object == rig
           for ob in scene.objects if ob.type == 'MESH' and ob.name != 'Contact')
assert all(cam.constraints[0].target == rig for cam in bpy.data.collections['Review | Cameras'].objects)
assert 'Drape' in body.data.color_attributes and 'Whale' in scene.objects['Tail'].data.color_attributes


def coordinates(mesh):
    values = np.empty(3 * len(mesh.vertices), np.float32)
    mesh.vertices.foreach_get('co', values)
    return values.reshape(-1, 3)


def triangles(obj):
    return np.asarray([t.vertices[:] for t in obj.data.loop_triangles])


def surface(tris):
    used, indices = np.unique(tris.ravel(), return_inverse=True)
    faces = indices.reshape(-1, 3).tolist()
    return lambda xyz: BVHTree.FromPolygons(xyz[used].tolist(), faces, all_triangles=True)


# Broad-phase pruning uses rest labels. Include hands and cuffs even though
# their rest height is below the hair. The neck is intended to enter the collar.
h, b = coordinates(head.data), coordinates(body.data)
ht, bt = triangles(head), triangles(body)
groups = np.array([head.vertex_groups[v.groups[0].group].name for v in head.data.vertices])
islands = np.array([v.value for v in body.data.attributes['DeepSeekIsland'].data])
eyes = surface(ht[np.char.startswith(groups[ht[:, 0]], 'Eye.')])
hair_mesh = surface(triangles(hair))
upper = bt[(b[bt, 2].max(axis=1) > .99) | np.isin(islands[bt[:, 0]], [3, 4, 5, 6, 21, 22, 35, 36])]
clothes = surface(upper)
skin = surface(ht)
contact_counts = []
failures = []
max_error = 0.
for frame, (weights, *_) in enumerate(motion, 1):
    scene.frame_set(frame)
    graph = bpy.context.evaluated_depsgraph_get()
    xyz, outfit, locks = (coordinates(obj.evaluated_get(graph).data) for obj in (head, body, hair))
    max_error = max(max_error, max(abs(keys[k].value - v) for k, v in weights.items()))
    cloth, strands = clothes(outfit), hair_mesh(locks)
    contacts = skin(xyz).overlap(cloth)
    contact_counts.append(len(contacts))
    # The back of the neck can overlap the collar when the chin tilts up.
    off_seam = sum(1 for i, j in contacts if islands[upper[j, 0]] != 0
                   or np.abs(h[ht[i], 0]).max() > .055 or h[ht[i], 2].min() > 1.39)
    hair_cloth = len(strands.overlap(cloth))
    hair_eye = len(strands.overlap(eyes(xyz)))
    if not contacts or off_seam or hair_cloth or hair_eye:
        failures.append(dict(frame=frame, collar=len(contacts), outside=off_seam, hairCloth=hair_cloth, hairEye=hair_eye))
report = dict(frames=len(motion), bones=len(rig.data.bones), controls=len(keys)-1,
              maxWeightError=max_error, collarContactRange=[min(contact_counts), max(contact_counts)],
              failures=failures, packedTextures=[i.name for i in bpy.data.images if i.source == 'FILE'])
(work / 'qa/assembly.json').write_text(json.dumps(report, indent=2) + '\n')
print('Assembly checks', len(failures), 'failures', failures[:5], 'max weight error', max_error)
assert not failures and max_error < 1e-5
