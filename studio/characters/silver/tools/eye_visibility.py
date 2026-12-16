"""Measure geometric visibility in the neutral frame of the Silver model."""
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def surfaces(objects, graph):
    vertices, triangles, owners = [], [], []
    for obj in objects:
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            offset = len(vertices)
            vertices.extend(evaluated.matrix_world @ v.co for v in mesh.vertices)
            triangles.extend(tuple(offset + i for i in t.vertices) for t in mesh.loop_triangles)
            owners.extend([obj.name] * len(mesh.loop_triangles))
        finally:
            evaluated.to_mesh_clear()
    return BVHTree.FromPolygons(vertices, triangles, all_triangles=True), owners


def measure(path, source=None):
    report = json.loads((path/'report.json').read_text(encoding='utf-8'))
    spec = report['recipe']
    source = source or Path(__file__).resolve().parents[1] / 'source/YeXuan.blend'
    if hashlib.sha256(source.read_bytes()).hexdigest() != report['source_sha256']:
        raise ValueError('Model changed since rendering')
    bpy.ops.wm.open_mainfile(filepath=str(source.resolve()), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    scene.frame_set(spec['frame'])
    for name, controls in spec['controls'].items():
        for key, v in controls.items():
            scene.objects[name][key] = v
        scene.objects[name].update_tag()
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    face, names = surfaces(bpy.data.collections['01  面部  /  Portrait'].objects, graph)
    hair, strands = surfaces([obj for name in spec['hide_collections']
                              for obj in bpy.data.collections[name].objects], graph)
    matrices = {frame['image']: Matrix(frame['matrix']) for frame in report['frames']}
    targets = [stem + suffix for stem in ('眼尾朱砂', '紫晶虹膜') for suffix in ('.L', '.R')]
    if not set(targets) <= set(names):
        raise ValueError('Check eye object names')
    size = spec['size']
    step = spec['span'] / size
    result = {}
    for key, _, _, distance in spec['views']:
        camera = matrices[key + '-full.jpg']
        if camera != matrices[key + '-clear.jpg']:
            raise ValueError('Camera pair mismatch')
        visible = {name: Counter() for name in targets}
        forward = camera.to_3x3() @ Vector((0, 0, -1))
        # Scan the middle half of the frame. Record coverage of each opaque
        # eye mesh only where it is the nearest facial surface on that ray.
        for y in range(-size//4, size//4):
            start = camera @ Vector(((0.5-size/2)*step, (y+0.5)*step, 0))
            delta = camera.to_3x3() @ Vector((step, 0, 0))
            for x in range(size):
                point = start + delta*x
                origin = camera.translation if distance else point
                ray = (point + distance*forward - origin).normalized() if distance else forward
                _, _, idx, depth = face.ray_cast(origin, ray)
                if idx is None or names[idx] not in visible:
                    continue
                hit = hair.ray_cast(origin, ray, depth)[2]
                visible[names[idx]]['visible' if hit is None else strands[hit]] += 1
        result[key] = visible
    (path/'visibility.json').write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
    measure(Path(args[0]))
