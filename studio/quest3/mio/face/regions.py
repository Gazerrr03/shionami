"""Head V2 vertex ownership, using the original art groups rather than a camera projection."""
import json

import numpy as np

from baseline import coordinates, labels


def eye_masks(parts):
    regions = {'iris': np.zeros(len(parts), bool)}
    for side in 'LR':
        start = f'Eye.{side} | '
        iris = np.isin(parts, [start + 'iris', start + 'glints'])
        brow = parts == start + 'brow'
        regions['iris'] |= iris
        regions['brow.' + side] = brow
        regions['lid.' + side] = np.char.startswith(parts, start) & ~brow & ~iris & (parts != start + 'sclera')
    return regions


def mouth_masks(parts, basis):
    mouth = np.char.startswith(parts, 'Mouth | ')
    # A 10 mm smooth midline shared by the two corners. Their sum exactly
    # restores the original smile, including inner mouth and lip highlight.
    t = np.clip(.5 + basis[:, 0].astype(float) / .010, 0, 1)
    left = t * t * (3 - 2 * t)
    return {'mouth': mouth, 'corner.L': mouth * left, 'corner.R': mouth * (1 - left)}


def support_corners(head, basis, work):
    """Let the nearby skin travel with lifted corners without moving the lip edge."""
    rim = np.flatnonzero(labels(head) == 'Mouth | rim').reshape(9, 42)
    # On V2 the innermost rings overtake their neighbours in a broad smile.
    # Follow the lateral and upward displacement of the nearest corner. Zero
    # weight on both boundaries locks the face seam and the drawn lip line.
    along = np.cos(np.arange(42) * (np.pi / 21))
    t = np.clip((np.abs(along) - .53) / .47, 0, 1)
    radial = np.array([0, .10, .36, .78, 1, .77, .40, .13, 0])
    falloff = radial[:, None] * (t * t * (3 - 2 * t))
    nearest = rim[-1, np.where(along > 0, 0, 21)]
    for name, amount in [('Lip.Smile.L', .31), ('Lip.Smile.R', .31), ('Lip.Tense', .18)]:
        shape = head.data.shape_keys.key_blocks[name]
        xyz = coordinates(shape.data)
        follow = (xyz[nearest] - basis[nearest]) * [1., 0., 1.]
        xyz[rim] += follow[None, :, :] * falloff[:, :, None] * amount
        shape.data.foreach_set('co', xyz.ravel())
    ids = rim[falloff > 0]
    # glTF uses Y up. Match by neutral positions instead of assuming that
    # Blender and the runtime enumerate the vertices in the same order.
    points = basis[ids][:, [0, 2, 1]] * [1, 1, -1]
    (work / 'support.json').write_text(json.dumps(points.tolist()))
    return ids
