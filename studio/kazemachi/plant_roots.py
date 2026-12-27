"""Seat tree roots on the final, rendered ground after any planar setbacks.

A verge may end on a cliff. A walkable landing is not the same as the soil
under a tree, and the trunk's own blocker can hide that landing entirely.
Work from packed triangles in metres, before measuring crown clearance.
"""
from collections import defaultdict
from math import cos, sin
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from kit import VERT, WATER, FOAM
from packing import TRIANGLE


def _supports(folder, world, samples):
    """Nearest supporting face beneath each sample and any nearby cover."""
    index = cKDTree(samples[:, :2])
    top = np.full(len(samples), -np.inf)
    above = np.full(len(samples), np.inf)
    for key, x, y, z, angle, sx, sy, sz, layer, *_ in world['instances']:
        # Raised stone beds and island gardens also live in the detail packs.
        if layer not in ('terrain', 'roads', 'backdrop', 'coast', 'water') and not (
                layer in ('craft', 'detail', 'landmark') and key.startswith(('shiomi/', 'suikin/', 'kawara/', 'tide/', 'seseragi/'))):
            continue
        group, offset, n, count, bounds = world['meshes'][key]
        radius = np.linalg.norm(np.abs(np.reshape(bounds, (2, 3))[:, :2] * [sx, sy]).max(axis=0))
        if not index.query_ball_point((x, y), radius + .01, return_length=True):
            continue
        with (folder / (group + '.kz')).open('rb') as f:
            f.seek(offset)
            v = np.fromfile(f, VERT, n)
            faces = np.fromfile(f, TRIANGLE, count)
        # River banks sometimes share a mesh with the stream.
        faces = faces[~np.isin(v['c'][faces[:, 0], 3], [WATER, FOAM])]
        if not len(faces):
            continue
        c, s = cos(angle), sin(angle)
        p = v['p'] * [sx, sy, sz]
        p[:, :2] = p[:, :2] @ [[c, s], [-s, c]]
        p += [x, y, z]
        a, b, d = p[faces].transpose(1, 0, 2)
        u, v = b - a, d - a
        normal = np.cross(u, v)
        valid = normal[:, 2] > np.linalg.norm(normal, axis=1) * .15
        if not valid.any():
            continue
        lo = np.minimum(np.minimum(a[valid, :2], b[valid, :2]), d[valid, :2])
        hi = np.maximum(np.maximum(a[valid, :2], b[valid, :2]), d[valid, :2])
        groups = index.query_ball_point((lo + hi) * .5, np.linalg.norm(hi - lo, axis=1) * .5 + 1e-6)
        lengths = np.fromiter(map(len, groups), dtype=np.intp, count=len(groups))
        if not lengths.any():
            continue
        f = np.repeat(np.flatnonzero(valid), lengths)
        j = np.fromiter((k for row in groups for k in row), dtype=np.intp, count=lengths.sum())
        dx, dy = (samples[j, :2] - a[f, :2]).T
        det = normal[f, 2]
        l = (dx * v[f, 1] - dy * v[f, 0]) / det
        r = (dy * u[f, 0] - dx * u[f, 1]) / det
        inside = (l >= -1e-6) & (r >= -1e-6) & (l + r <= 1.000001)
        h = (a[f, 2] + l * u[f, 2] + r * v[f, 2])[inside]
        j = j[inside]
        lower = h <= samples[j, 2]
        np.maximum.at(top, j[lower], h[lower])
        np.minimum.at(above, j[~lower], h[~lower])
    return top, above


def ground_roots(folder, world, nav):
    """Lower floating trees in place. All three views keep the same root."""
    groups = defaultdict(list)
    roots = []
    for r in world['instances']:
        if r[8] in ('trees', 'medium', 'treeFar'):
            groups[tuple(r[1:5])].append(r)
            if r[8] == 'trees':
                roots.append(r)
    if not roots:
        return 0
    origin = np.array([r[1:4] for r in roots], dtype=float)
    lower, upper = _supports(Path(folder), world, origin)
    moved = 0
    for i, tree in enumerate(roots):
        z = tree[3]
        # Existing roots sunk into a bank or beneath a paved verge stay put.
        # Never drag a tree off an edge to a remote valley floor.
        # The collar must meet the soil at its axis even on an embankment.
        # A nearby uphill sample cannot support the centre of a floating stem.
        floor = lower[i]
        if upper[i] < z + 2.4 or not np.isfinite(floor):
            continue
        if z - floor < .02 or z - floor > 4.:
            continue
        for record in groups[tuple(tree[1:5])]:
            record[3] = round(float(lower[i] - .012), 4)
        moved += 1
    return moved
