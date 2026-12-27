"""Run in Blender. Convert community extension outputs to reusable lightweight sources.

No extension registration is written to the artist's Blender preferences.
"""
from pathlib import Path
import importlib.util
import sys

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2] / '.work/kaze'
sys.path.insert(0, str(ROOT / 'addons'))
from antlandscape import ant_noise  # noqa: E402


def saplings():
    spec = importlib.util.spec_from_file_location(
        'bl_ext.user_default.sapling_tree_gen', ROOT / 'addons/sapling_tree_gen/__init__.py'
    )
    sapling = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = sapling
    spec.loader.exec_module(sapling)
    sapling.register()
    for number, kind in enumerate(('hill_cherry', 'japanese_maple', 'small_pine', 'small_maple', 'weeping_willow', 'apple', 'monterey_pine')):
        destination = ROOT / 'dev' / (kind + '.npz')
        if destination.exists():
            continue
        existing = set(bpy.context.scene.objects)
        result = bpy.ops.curve.tree_add(preset=kind)
        assert 'FINISHED' in result
        bpy.context.view_layer.update()
        obs = [o for o in bpy.context.scene.objects if o not in existing and o.type == 'MESH']
        print(kind, [(o.name, len(o.data.vertices)) for o in obs], flush=True)
        tree = next(o for o in obs if o.name.split('.')[0] == 'tree')
        leaves = [o for o in obs if o.name.startswith(('leaves', 'blossoms'))]
        if not leaves:
            print('Missing foliage', kind, flush=True)
            continue
        # Keep all primary fork silhouettes, collapse the thinnest twigs in the reusable trunk.
        count = len(tree.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
        if count > 1500:
            modifier = tree.modifiers.new(name='Twig simplification', type='DECIMATE')
            modifier.ratio = min(1.0, 1350 / count)
        graph = bpy.context.evaluated_depsgraph_get()
        def points(obj):
            ob = obj.evaluated_get(graph)
            verts = np.empty((len(ob.data.vertices), 3), dtype='f')
            ob.data.vertices.foreach_get('co', verts.ravel())
            mat = np.array(ob.matrix_world)
            return (verts @ mat[:3, :3].T + mat[:3, 3]).astype('f')
        branches = points(tree)
        mesh = tree.evaluated_get(graph).data
        tris = np.empty((len(mesh.loop_triangles), 3), dtype='i')
        mesh.loop_triangles.foreach_get('vertices', tris.ravel())
        canopy = np.concatenate([points(o) for o in leaves])
        keep = np.random.default_rng(801+number).permutation(len(canopy))[:12000]
        np.savez_compressed(destination, branch=branches, tris=tris, canopy=canopy[keep])
        print('Prepared', kind, branches.shape, tris.shape, canopy.shape, flush=True)


def rocks():
    coords = np.linspace(-17.5, 17.5, 801)
    def sample(x, y):
        return ant_noise.slick_rock((x,y,.428), .89, 2.18, 6, 1., 2., .42, 'PERLIN_ORIGINAL', 'PERLIN_ORIGINAL')
    ridge = np.array([[sample(x, y) for x in coords] for y in coords], dtype='f')
    print('landscape', np.percentile(ridge, [0, 5, 50, 90, 100]), flush=True)
    np.save(ROOT / 'dev/ridge.npy', ridge)


if __name__ == '__main__':
    rocks()
    saplings()
