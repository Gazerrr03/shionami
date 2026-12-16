"""Print the Silver neutral-pose baseline from Blender, without saving the scene."""
import hashlib
import json
from collections import Counter
from pathlib import Path

import bpy

source = Path(__file__).resolve().parents[1] / "source/YeXuan.blend"
bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
scene = bpy.context.scene
rig, = [obj for obj in scene.objects if obj.type == "ARMATURE"]
parts = [obj for obj in rig.children if obj.type == "MESH"]
for name in ("Blink", "Smile"):
    rig[name] = 0.0
rig.update_tag()
scene.frame_set(1)
graph = bpy.context.evaluated_depsgraph_get()
groups = Counter()
shapes = Counter()
eyes = {}
invalid = 0

for obj in parts:
    invalid += sum(abs(sum(g.weight for g in v.groups) - 1) > 0.0001
                   for v in obj.data.vertices)
    if obj.data.shape_keys:
        shapes.update(key.name for key in obj.data.shape_keys.key_blocks[1:])
    evaluated = obj.evaluated_get(graph)
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        groups[obj.users_collection[0].name.split()[0]] += len(mesh.loop_triangles)
        if obj.name.startswith("眼白."):
            # Front view along +Y. Sample the central column of the sclera grid.
            points = [evaluated.matrix_world @ v.co for v in mesh.vertices]
            x0 = min(p.x for p in points)
            x1 = max(p.x for p in points)
            z = [p.z for p in points if abs(p.x - (x0+x1)/2) < 1e-6]
            if len(z) < 2:
                raise ValueError("Sclera topology changed. Review landmark selection.")
            eyes[obj.name[-1]] = (x0, x1, max(z)-min(z))
    finally:
        evaluated.to_mesh_clear()

if invalid or set(eyes) != {"L", "R"}:
    raise ValueError(f"Invalid weights: {invalid}, eyes: {sorted(eyes)}")
width = sum(x1-x0 for x0, x1, _ in eyes.values()) / 2
gap = max(e[0] for e in eyes.values()) - min(e[1] for e in eyes.values())
report = {
    "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
    "blender": bpy.app.version_string,
    "pose": {"frame": 1, "Blink": 0, "Smile": 0},
    "rigged_mesh_objects": len(parts),
    "bones": len(rig.data.bones),
    "non_basis_shape_keys_by_name": shapes,
    "invalid_weight_sums": invalid,
    "triangles_excluding_stand": sum(groups.values()),
    "triangles_by_collection_prefix": groups,
    "sclera_center_height_over_width": {
        k: round(h / (x1 - x0), 5) for k, (x0, x1, h) in eyes.items()
    },
    "inner_gap_over_mean_sclera_width": round(gap / width, 5),
}
print(json.dumps(report, sort_keys=True, indent=2))
