# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.0"]
# ///
"""Measure full-detail building tiles in an installed Vista cache, including actual instance scales."""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from refine_components import PERIODS as P
from refine_components import building

DT = np.dtype([('p', '<f4', 3), ('uv', '<f2', 2), ('c', 'u1', 4)])


def norm32(v):
    return v / np.sqrt((v * v).sum(axis=-1, keepdims=True))


def pcuv(v, f, scale, tag):
    a = v['c'][:, 3][f]
    code = a[:, 0]
    e = (code >= 64) & (code < 112)
    s = np.abs(np.array(scale, dtype='f4'))
    if not np.all(np.isfinite(s)) or np.any(s < 1e-5):
        raise ValueError('Invalid instance scale')
    p = v['p'][f] * s
    coord = v['uv'][f].astype('f4')
    if e.any():
        if not (a[e] == a[e, :1]).all() or not (coord[e] == coord[e, :1]).all():
            raise ValueError('Different projection frames on one triangle')
        major = (code[e] // 16 - 4).astype(int)
        t = coord[e, 0]
        normal = np.ones((len(t), 3), dtype='f4')
        normal[np.arange(len(t))[:, None], np.array([[1, 2], [0, 2], [0, 1]])[major]] = t
        n = norm32(normal / s)
        u = np.eye(3, dtype='f4')[(major == 0).astype(int)]
        u = norm32(u - n * (u * n).sum(-1, keepdims=True))
        w = np.cross(n, u) * np.where(major[:, None] == 1, -1.0, 1.0).astype('f4')
        coord[e] = np.stack(((p[e] * u[:, None, :]).sum(-1), (p[e] * w[:, None, :]).sum(-1)), axis=-1) / P[
            tag[e], None, None
        ].astype('f4')
    return v['p'][f].astype(float) * np.abs(scale), coord.astype(float) * P[tag, None, None]


def buffers(town):
    revision = json.loads((town / 'map.json').read_bytes())['revision']
    cache = town.parent / 'vista-2' / revision
    index = json.loads((cache / 'index.json').read_bytes())
    if index['revision'] != revision:
        raise ValueError('Cache revision mismatch')
    raw = cache / 'cache.bin'
    nv = index['vertices']
    v = np.memmap(raw, DT, 'r', shape=(nv,))
    ix = np.memmap(raw, '<u4', 'r', offset=nv * 20)
    if ix.max() >= nv:
        raise ValueError('Invalid cache index')
    return v, ix, index['geo']


def stretch(p, q):
    """Return R + 1/R for the ratio R of the plane-to-UV singular values."""
    a, b = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    c, d = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    area = np.linalg.norm(np.cross(a, b), axis=1)
    determinant = np.abs(c[:, 0] * d[:, 1] - c[:, 1] * d[:, 0])
    energy = ((a * d[:, 1:] - b * c[:, 1:]) ** 2 + (b * c[:, :1] - a * d[:, :1]) ** 2).sum(1)
    result = np.full(len(area), np.inf)
    np.divide(energy, area * determinant, out=result, where=(area > 0) & (determinant > 1e-13))
    return result


def audit(town):
    world = json.loads((town / 'world.json').read_bytes())
    lots = {h['id'] for h in world['houses']}
    instances = defaultdict(list)
    for row in world['instances']:
        instances[row[0]].append(row)
    v, ix, geo = buffers(town)
    count = Counter(models=0, tiledModels=0, faces=0, over125=0, over200=0, collapsed=0)
    for key, rows in instances.items():
        if not building(key, rows, lots):
            continue
        count['models'] += 1
        start, n = geo[key]['level'][0]
        f = ix[start // 4 : start // 4 + n].reshape(-1, 3)
        raw = v['c'][:, 3][f]
        tags = np.where((raw >= 64) & (raw < 112), raw % 16, raw)
        valid = (tags[:, 0] > 0) & (tags[:, 0] < 16) & (tags == tags[:, :1]).all(1)
        f = f[valid]
        tag = tags[valid, 0]
        if not len(f):
            continue
        count['tiledModels'] += 1
        for scale, nt in Counter(tuple(x[5:8]) for x in rows).items():
            p, q = pcuv(v, f, scale, tag)
            if not np.isfinite(q).all() or not np.isfinite(p).all():
                raise ValueError(key)
            ratio = stretch(p, q)
            count['faces'] += len(f) * nt
            count['over125'] += int((ratio > 2.0500001).sum()) * nt
            count['over200'] += int((ratio > 2.5000001).sum()) * nt
            count['collapsed'] += int(np.isinf(ratio).sum()) * nt
    if not count['faces']:
        raise ValueError('No building tiles in cache')
    return count


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('town', type=Path, help='Town directory next to vista-2')
    cli.add_argument('--strict', action='store_true', help='Fail if any measured ratio exceeds 1.25')
    opt = cli.parse_args()
    result = audit(opt.town)
    print(json.dumps(result, indent=2))
    if opt.strict and result['over125']:
        raise SystemExit(1)
