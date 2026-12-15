"""Check the actual saved shapes using both authored and mixed weights."""
import json
import sys
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree
import numpy as np

work, out = map(Path, sys.argv[sys.argv.index('--') + 1:])
review = out / 'review'
head = bpy.context.scene.objects['Head']
keys = list(head.data.shape_keys.key_blocks)
names = [k.name for k in keys[1:]]
points = np.array([[v.co[:] for v in k.data] for k in keys]) * 1000
basis = points[0]
delta = points[1:] - basis
groups = np.array([head.vertex_groups[v.groups[0].group].name for v in head.data.vertices])
tri = np.array([t.vertices[:] for t in head.data.loop_triangles])
samples = json.loads((work / 'samples.json').read_text())
original = json.loads((review / 'baseline.json').read_text())['after']['curves']
states = [s['weights'] for s in samples] + original


def triangles(*regions):
    return tri[np.isin(groups[tri], regions).all(axis=1)]


def tree(faces):
    indices, inv = np.unique(faces.ravel(), return_inverse=True)
    remap = inv.reshape(faces.shape).tolist()
    return lambda p: BVHTree.FromPolygons(p[indices].tolist(), remap, all_triangles=True)


def folds(xyz, faces):
    a, b, c = xyz[faces].transpose(1, 0, 2)
    return int((np.cross(b - a, c - a)[:, 1] >= 0).sum())


def evaluate(weights):
    return basis + np.einsum('i,ijk->jk', [weights[n] for n in names], delta)


def eye(side):
    prefix = f'Eye.{side} | '
    rim = triangles(prefix + 'rim')
    edge = np.flatnonzero(groups == prefix + 'rim')[-46:]
    eyelid = tree(rim)
    iris = tree(triangles(prefix + 'iris', prefix + 'glints'))
    white = tree(triangles(prefix + 'sclera'))(basis)
    blink = 'Blink.' + side
    channels = [blink, 'Lid.Soft.' + side, 'Lid.Wide.' + side, 'Iris.Soft', 'LookSide', 'LookDown']
    seen = set()
    closed = []
    for i, weights in enumerate(states):
        key = tuple(weights[n] for n in channels)
        if key in seen:
            continue
        seen.add(key)
        p = evaluate(weights)
        gap = p[edge[1:23], 2] - p[edge[:23:-1], 2]
        lid, lens = eyelid(p), iris(p)
        assert not (lid.overlap(lens) or lid.overlap(white) or lens.overlap(white)), (side, i, key)
        assert gap.min() >= 0 and not folds(p, rim), (side, i, gap.min(), folds(p, rim))
        if weights[blink] >= .99999:
            closed.append(float(gap.max()))
    assert max(closed) <= .2
    return dict(uniqueStates=len(seen), maxClosedGapMm=max(closed), folds=0, crossings=0, intersections=0)


def lips():
    edge = np.flatnonzero(groups == 'Mouth | rim')[-42:]
    inside = triangles('Mouth | inside')
    tissue = triangles('Mouth | rim', 'Mouth | inside')
    build = tree(tissue)
    corners = [set(face) for face in tissue]
    smallest = float('inf')
    largest = 0
    seen = set()
    for i, weights in enumerate(states):
        key = tuple(weights[n] for n in names if n.startswith('Lip.'))
        if key in seen:
            continue
        seen.add(key)
        p = evaluate(weights)
        surface = build(p)
        for a, b in surface.overlap(surface):
            if a < b and corners[a].isdisjoint(corners[b]):
                raise ValueError(f'Mouth intersection in sample {i}, triangles {a} and {b}, weights {key}')
        upper, lower = p[edge[:22]], p[edge[np.r_[0, 41:20:-1]]]
        # Both paths must run left to right without backtracking. Compare at
        # every breakpoint of both piecewise linear curves in the XZ plane.
        assert all((np.diff(line[:, 0]) < 0).all() for line in [upper, lower]), (i, key)
        x = np.unique(np.r_[upper[:, 0], lower[:, 0]])[1:-1]
        top, bottom = (np.interp(x, line[::-1, 0], line[::-1, 2]) for line in [upper, lower])
        gap = top - bottom
        assert gap.min() >= 0 and not folds(p, inside), (i, key, gap.min())
        smallest = min(smallest, float(gap.min()))
        largest = max(largest, float(gap.max()))
    return dict(uniqueStates=len(seen), minInteriorGapMm=smallest, maxOpeningMm=largest,
                lipCrossings=0, innerMouthFolds=0, selfIntersections=0)


sweeps = {k: sum(s['label'] == k for s in samples) for k in sorted({s['label'] for s in samples})
          if k.startswith(('blink/', 'speech/'))}
assert len(sweeps) == 7 and min(sweeps.values()) >= 101
report = dict(creative=len(samples), original=len(original), sweeps=sweeps,
              eyes={side: eye(side) for side in 'LR'}, mouth=lips())
print(report)
(review / 'geometry.json').write_text(json.dumps(report, indent=2) + '\n')
