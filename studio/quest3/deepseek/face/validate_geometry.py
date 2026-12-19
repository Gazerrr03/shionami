"""Strict BVHTree geometry validator for Face V4 study.

Checks:
1. All 25 new atomic targets individually at weights 0.25, 0.5, 0.75, 1.0
2. Eight review poses from v4-poses.json
3. Selected transitions, cheek pressure, jaw and vowel combinations
Verifies:
- Zero mouth self-intersections, zero lip crossings, zero inner-mouth folds
- Zero Mouth|light <-> Mouth|rim/Scalp intersections
- Zero eyelid <-> iris/glints/sclera intersections, zero eyelid rim folds
- Closed eye gap <= 0.20mm for Lid.Happy.L/R
"""
import json
import sys
import subprocess
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree
import numpy as np

OUT_DIR = Path(sys.argv[sys.argv.index('--') + 1]).resolve()

head = bpy.data.objects['Head']
keys = list(head.data.shape_keys.key_blocks)
names = [k.name for k in keys[1:]]
points = np.array([[v.co[:] for v in k.data] for k in keys], dtype=np.float64) * 1000.0
basis = points[0]
delta = points[1:] - basis
name_to_idx = {n: i for i, n in enumerate(names)}

vg_names = [g.name for g in head.vertex_groups]
def get_primary_group(v):
    for g in v.groups:
        n = vg_names[g.group]
        if n not in ('Head', 'Neck'):
            return n
    return 'NONE'

groups = np.array([get_primary_group(v) for v in head.data.vertices])
head.data.calc_loop_triangles()
tri = np.array([t.vertices[:] for t in head.data.loop_triangles], dtype=np.int32)


def triangles(*regions):
    return tri[np.isin(groups[tri], regions).all(axis=1)]


def make_tree_builder(faces):
    indices, inv = np.unique(faces.ravel(), return_inverse=True)
    remap = inv.reshape(faces.shape).tolist()
    return lambda p: BVHTree.FromPolygons(p[indices].tolist(), remap, all_triangles=True)


def folds(xyz, faces):
    a, b, c = xyz[faces].transpose(1, 0, 2)
    return int((np.cross(b - a, c - a)[:, 1] >= 0).sum())


def evaluate(pose):
    p = basis.copy()
    for k, w in pose.items():
        if w != 0.0 and k in name_to_idx:
            p += w * delta[name_to_idx[k]]
    return p


# Prebuild BVH builders
mouth_edge = np.flatnonzero(groups == 'Mouth | rim')[-42:]
mouth_inside = triangles('Mouth | inside')
mouth_tissue = triangles('Mouth | rim', 'Mouth | inside')
mouth_light = triangles('Mouth | light')
mouth_skin = triangles('Mouth | rim', 'Scalp')

bvh_mouth = make_tree_builder(mouth_tissue)
bvh_light = make_tree_builder(mouth_light)
bvh_mskin = make_tree_builder(mouth_skin)
mouth_corners = [set(face) for face in mouth_tissue]

eye_data = {}
for side in ('L', 'R'):
    prefix = f'Eye.{side} | '
    rim = triangles(prefix + 'rim')
    edge = np.flatnonzero(groups == prefix + 'rim')[-46:]
    eye_data[side] = {
        'rim': rim,
        'edge': edge,
        'eyelid': make_tree_builder(rim),
        'iris': make_tree_builder(triangles(prefix + 'iris', prefix + 'glints')),
        'white': make_tree_builder(triangles(prefix + 'sclera'))(basis),
    }


def check_pose(label, pose):
    p = evaluate(pose)
    issues = []

    # 1. Mouth checks
    surf = bvh_mouth(p)
    mouth_hits = 0
    for a, b in surf.overlap(surf):
        if a < b and mouth_corners[a].isdisjoint(mouth_corners[b]):
            mouth_hits += 1
    if mouth_hits:
        issues.append(f'mouth_self_intersect={mouth_hits}')

    light_hits = len(bvh_light(p).overlap(bvh_mskin(p)))
    if light_hits:
        issues.append(f'mouth_light_intersect={light_hits}')

    upper, lower = p[mouth_edge[:22]], p[mouth_edge[np.r_[0, 41:20:-1]]]
    if not all((np.diff(line[:, 0]) < 0).all() for line in (upper, lower)):
        issues.append('lip_x_backtrack')
    else:
        xs = np.unique(np.r_[upper[:, 0], lower[:, 0]])[1:-1]
        top = np.interp(xs, upper[::-1, 0], upper[::-1, 2])
        bot = np.interp(xs, lower[::-1, 0], lower[::-1, 2])
        min_gap = float((top - bot).min())
        if min_gap < -1e-4:
            issues.append(f'lip_crossing={min_gap:.3f}mm')
    in_folds = folds(p, mouth_inside)
    if in_folds:
        issues.append(f'inner_mouth_folds={in_folds}')

    # 2. Eye checks
    for side in ('L', 'R'):
        ed = eye_data[side]
        edge = ed['edge']
        gap = p[edge[1:23], 2] - p[edge[:23:-1], 2]
        lid = ed['eyelid'](p)
        lens = ed['iris'](p)
        white = ed['white']
        if lid.overlap(lens):
            issues.append(f'eye.{side}_lid_iris_overlap')
        if lid.overlap(white):
            issues.append(f'eye.{side}_lid_sclera_overlap')
        if gap.min() < -1e-4:
            issues.append(f'eye.{side}_lid_crossing={gap.min():.3f}mm')
        rf = folds(p, ed['rim'])
        if rf:
            issues.append(f'eye.{side}_rim_folds={rf}')
        if pose.get(f'Lid.Happy.{side}', 0) >= 0.999:
            if gap.max() > 0.20:
                issues.append(f'eye.{side}_happy_closed_gap={gap.max():.3f}mm')

    return issues


# Build comprehensive test suite
manifest = json.loads((OUT_DIR / 'manifest.json').read_text())
cases = []

# A. Every new atomic key at 0.25, 0.5, 0.75, 1.0
for k in manifest['newKeys']:
    for w in (0.25, 0.5, 0.75, 1.0):
        cases.append((f'atomic/{k}@{w}', {k: w}))

# B. Eight review expressions (not a runtime trigger list)
PRESETS = json.loads(Path(__file__).with_name('v4-poses.json').read_text())

for name, pose in PRESETS.items():
    cases.append((f'preset/{name}', pose))

# C. Speech & transition mixes (crucial for talking while emoting!)
for t in (0.25, 0.5, 0.75, 1.0):
    # Transition B2_hold_laugh -> B3_sweet_slip -> B4_big_laugh
    def lerp(a, b, s):
        keys_all = set(a) | set(b)
        return {k: a.get(k, 0.0) * (1 - s) + b.get(k, 0.0) * s for k in keys_all}
    cases.append((f'trans/hold_to_slip@{t}', lerp(PRESETS['B2_hold_laugh'], PRESETS['B3_sweet_slip'], t)))
    cases.append((f'trans/slip_to_laugh@{t}', lerp(PRESETS['B3_sweet_slip'], PRESETS['B4_big_laugh'], t)))
    # Talking while holding flat serious face
    cases.append((f'speech/flat_open@{t}', {'Lip.Flat.L': 0.55, 'Lip.Flat.R': 0.55, 'Lip.Open': t, 'Jaw.Open': 0.5 * t}))
    # Talking while holding back laughter (Lip.Pinch releases with open)
    cases.append((f'speech/pinch_open@{t}', {
        'Lip.Pinch': 1.0 - t * (2 - t), 'Lip.Open': t, 'Jaw.Open': 0.45 * t,
        'Cheek.Puff.L': 0.8 * (1 - 0.5 * t), 'Cheek.Puff.R': 0.8 * (1 - 0.5 * t),
        'Lid.Squint.L': 0.9, 'Lid.Squint.R': 0.9,
    }))
    # Talking while smiling warmly
    cases.append((f'speech/smile_open@{t}', {'Lip.Smile.L': 0.8, 'Lip.Smile.R': 0.8, 'Lip.Open': t, 'Jaw.Open': 0.55 * t}))
    # Talking with tall surprise / round vowel
    cases.append((f'speech/round_jaw@{t}', {'Lip.Round': t, 'Jaw.Open': 0.4 * t}))

# Keep the raw artist inputs as a control. The runtime result must be
# evaluated by the same mixer as the app, including the handoff at the lip rim.
def check_all(samples):
    failures = {}
    for label, pose in samples:
        issues = check_pose(label, pose)
        if issues:
            failures[label] = issues
    return dict(total=len(samples), failed=len(failures), failures=failures)


mixer = """
import { readFileSync } from 'node:fs'
import { composeDeepSeekFace } from './src/game/deepseek-face.ts'
const samples = JSON.parse(readFileSync(0, 'utf8'))
console.log(JSON.stringify(samples.map(([label, pose]) => [label, composeDeepSeekFace(pose)])))
"""
mixed = subprocess.run(['node', '--experimental-strip-types', '--input-type=module', '-e', mixer],
                       cwd=Path(__file__).resolve().parents[4], input=json.dumps(cases),
                       text=True, capture_output=True, check=True)
report = {'raw': check_all(cases), 'composed': check_all(json.loads(mixed.stdout))}
(OUT_DIR / 'geometry_report.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
if report['composed']['failed']:
    raise ValueError('Face V4 mixer failed the Blender geometry checks')
