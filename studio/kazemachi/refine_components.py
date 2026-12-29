# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.0"]
# ///
"""Create a separate walkable edition with profiled fittings and metric tile coordinates."""

import argparse
import json
import re
import shutil
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from component_profiles import PROFILES, remodel
from edition import digest
from kit import REPEAT, VERT, json_dump

PERIODS = np.array(REPEAT)
BUILDING_LAYERS = {
    'shell',
    'covers',
    'trim',
    'ridge',
    'sign',
    'doors',
    'furniture',
    'props',
    'craft',
    'petals',
}
DETAIL_LAYERS = (BUILDING_LAYERS - {'props', 'petals'}) | {'street', 'landmark', 'detail'}


def building(key, instances, lots):
    return not key.startswith(('neko-', 'fall/', 'person/')) and any(
        x[8] in BUILDING_LAYERS and x[9] in lots for x in instances
    )


def unit(v):
    return v / np.maximum(1e-24, np.linalg.norm(v, axis=-1, keepdims=True))


def frames(v, f):
    """Compute tangent basis, duplicate only vertices shared by different projections."""
    tags = v['c'][:, 3][f]
    mask = (tags[:, 0] > 0) & (tags[:, 0] < 16) & (tags == tags[:, :1]).all(1)
    if not mask.any():
        return v, f, False
    ids = np.flatnonzero(mask)
    points = v['p'][f[ids]].astype('f8')
    normal = np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0])
    ok = np.linalg.norm(normal, axis=1) > 2e-8
    normal = normal[ok]
    ids = ids[ok]
    if not len(ids):
        return v, f, False
    # Pick a deterministic major axis on either side of a coplanar triangle fan.
    axes = np.round(np.abs(unit(normal)), 4).argmax(1)
    norm = normal / normal[np.arange(len(axes)), axes, None]
    norm[np.abs(norm) < 5e-6] = 0
    slopes = norm[np.arange(len(axes))[:, None], np.array([[1, 2], [0, 2], [0, 1]])[axes]].astype('<f2')
    # Same material and local orientation share one frame, independently of viewing angle.
    packed = (np.uint64(4) + axes.astype('u8')) << np.uint64(32) | slopes.copy().view('<u4').ravel().astype(
        'u8'
    )
    tri = f[ids]
    codes = np.zeros(len(v), dtype='u8')
    codes[tri.ravel()] = packed.repeat(3)
    conflict = codes[tri] != packed[:, None]
    if conflict.any():
        a, b = np.where(conflict)
        # Preserve original indices for non-tiling materials, animation and interaction.
        pair = np.stack((tri[a, b].astype('u8'), packed[a]), axis=1)
        uniq, inv = np.unique(pair, axis=0, return_inverse=True)
        buf = np.concatenate([v, v[uniq[:, 0]]])
        f = f.copy()
        f[ids[a], b] = len(v) + inv
    else:
        buf = v.copy()
    # Share the same exact frame at corner indices even for almost coplanar very thin faces.
    norm[np.arange(len(axes))[:, None], np.array([[1, 2], [0, 2], [0, 1]])[axes]] = slopes.astype(float)
    n = unit(norm)
    t = np.eye(3)[(axes == 0).astype(int)]
    u = unit(t - n * (n * t).sum(1, keepdims=True))
    w = np.cross(n, u) * np.where(axes[:, None] == 1, -1.0, 1.0)
    pts = buf['p'][f[ids]].astype(float)
    uv = np.stack(((u[:, None] * pts).sum(-1), (w[:, None] * pts).sum(-1)), axis=-1)
    buf['uv'][f[ids].ravel()] = (uv / PERIODS[tags[ids, 0], None, None]).reshape(-1, 2)
    return buf, f, True


def refine(source, output):
    source = source.resolve(strict=True)
    output = output.resolve()
    if output.exists() or source in output.parents:
        raise ValueError('Choose a new directory outside the source edition')
    sheet = json.loads((source / 'map.json').read_bytes())
    if digest(source) != sheet['revision']:
        raise ValueError('Source town revision mismatch')
    world = json.loads((source / 'world.json').read_bytes())
    if 'metricTileMeshes' in world:
        raise ValueError('Use the original walkable edition as input')
    missing = PROFILES.keys() - world['meshes'].keys()
    if missing:
        raise ValueError(f'Missing walkable components: {sorted(missing)}')
    lots = {h['id'] for h in world['houses']}
    inst = defaultdict(list)
    for row in world['instances']:
        inst[row[0]].append(row)
    groups = defaultdict(list)
    for key, (pack, offset, n, t, bounds) in world['meshes'].items():
        if not re.fullmatch('[a-zA-Z0-9_-]+', pack):
            raise ValueError(f'Invalid component pack: {pack}')
        groups[pack].append((offset, key, n, t, bounds))
    # Keep the five-field mesh records and native 2D tile UVs intact for non-Vista readers.
    metric = world['metricTileMeshes'] = []
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix='components-', dir=output.parent) as tmp:
        stage = Path(tmp) / 'edition'
        stage.mkdir()
        for path in source.iterdir():
            if path.suffix in ('.json', '.png') and path.name not in ('map.json', 'world.json'):
                shutil.copyfile(path, stage / path.name)
        for pack, entries in groups.items():
            name = pack + '.kz'
            with (source / name).open('rb') as src, (stage / name).open('wb') as out:
                for off, k, n, t, bounds in sorted(entries):
                    src.seek(off)
                    v = np.fromfile(src, VERT, n)
                    f = np.fromfile(src, '<u4', 3 * t).reshape(-1, 3)
                    if n != len(v) or len(f) != t or (t and f.max() >= n):
                        raise ValueError(f'Invalid component data: {k}')
                    if k in PROFILES:
                        v, f = remodel(k)
                        lo = v['p'].min(0)
                        hi = v['p'].max(0)
                        if (lo < np.array(bounds[:3]) - 0.002).any() or (
                            hi > np.array(bounds[3:]) + 0.002
                        ).any():
                            raise ValueError(f'Replacement exceeds mounting envelope: {k}')
                        bounds = [round(float(x), 6) for x in np.r_[lo, hi]]
                    detail = any(x[8] in DETAIL_LAYERS for x in inst[k]) and not k.startswith(
                        ('neko-', 'person/', 'fall/')
                    )
                    if k in PROFILES or building(k, inst[k], lots) or detail:
                        v, f, changed = frames(v, f)
                        if changed:
                            metric.append(k)
                    world['meshes'][k] = [pack, out.tell(), len(v), len(f), bounds]
                    v.tofile(out)
                    f.tofile(out)
        world['stats']['unique_triangles'] = sum(m[3] for m in world['meshes'].values())
        world['stats']['triangles'] = sum(world['meshes'][r[0]][3] for r in world['instances'])
        json_dump(stage / 'world.json', world)
        sheet['revision'] = digest(stage)
        json_dump(stage / 'map.json', sheet)
        stage.rename(output)
    return {
        'revision': sheet['revision'],
        'profiles': len(PROFILES),
        'placements': sum(len(inst[k]) for k in PROFILES),
        'metricMeshes': len(metric),
    }


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('source', type=Path, help='Original walkable town with map.json')
    args.add_argument('output', type=Path, help='New town directory, never overwritten')
    opt = args.parse_args()
    print(json.dumps(refine(opt.source, opt.output), indent=2))
