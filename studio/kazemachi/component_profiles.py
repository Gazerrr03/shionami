"""New profiles and joinery for an existing local KZ town. All dimensions in metres, -Y faces the street."""

import itertools
from math import cos, sin, tau

import numpy as np
from kit import VERT


def col(c, m=2, s=1.0):
    a = np.frombuffer(bytes.fromhex(c), 'u1') if isinstance(c, str) else np.array(c[:3])
    return (*np.clip(np.rint(a * s), 0, 255).astype(int), m)


def mix(c, x):
    return col(c, c[3], x)


def painted_metal(c):
    return col(c, 13)


FE = painted_metal('37495a')
OX = painted_metal('293746')
BR = painted_metal('c69b60')
COP = painted_metal('975d40')
DARK = painted_metal('222d37')
STONE = col('797e84', 5)
OAK = col('ae7950')
RED = col('734137')
SILL = col('432e2a')


def direction(v):
    return v / np.linalg.norm(v)


class Builder:
    def __init__(self):
        self.verts = []
        self.tris = []

    def poly(self, pts, colour):
        pts = np.array(pts, dtype=float)
        n = direction(np.cross(pts[1] - pts[0], pts[-1] - pts[0]))
        # Soft painted occlusion and edge colour; dynamic sun stays with the original shader.
        gain = 1.0 if colour[3] == 17 else 0.917 + 0.080 * n[2] - 0.018 * n[0] - 0.056 * n[1]
        c = mix(colour, gain)
        b = len(self.verts)
        self.verts.extend((p, (0.0, 0.0), c) for p in pts)
        self.tris.extend((b, b + j, b + j + 1) for j in range(1, len(pts) - 1))

    def sweep(self, p, q, profile, c, base=(1, 0, 0), caps=True, edge=0.0):
        p = np.array(p, float)
        q = np.array(q, float)
        axis = direction(q - p)
        base = np.array(base, float)
        if abs(base @ axis) > 0.99:
            base = np.array([0.0, 1.0, 0.0])
        u = direction(base - axis * (axis @ base))
        w = np.cross(axis, u)
        off = np.array([x * u + y * w for x, y in profile])
        a = p + off
        b = q + off
        for j in range(len(profile)):
            self.poly([a[j - 1], a[j], b[j], b[j - 1]], mix(c, 1.0 + edge if j % 2 else 1.0))
        if caps:
            self.poly(a[::-1], mix(c, 0.90))
            self.poly(b, mix(c, 0.96))

    def beam(self, p, q, w, h, c, r=0, base=(1, 0, 0)):
        x = 0.5 * w
        y = 0.5 * h
        r = min(x * 0.89, y * 0.89, r)
        pts = (
            [(-x, -y), (x, -y), (x, y), (-x, y)]
            if not r
            else [
                (-x, -y + r),
                (-x + r, -y),
                (x - r, -y),
                (x, -y + r),
                (x, y - r),
                (x - r, y),
                (-x + r, y),
                (-x, y - r),
            ]
        )
        self.sweep(p, q, pts, c, base, edge=0.08 if r else 0.0)

    def box(self, p, size, c, r=0, axis=None):
        s = np.array(size, float)
        p = np.array(p, float)
        k = int(s.argmax()) if axis is None else axis
        a = np.eye(3)[k] * s[k] * 0.5
        self.beam(p - a, p + a, s[(k + 1) % 3], s[(k + 2) % 3], c, r, np.eye(3)[(k + 1) % 3])

    def rod(self, p, q, r, c, n=8, cap=True):
        self.sweep(p, q, [(r * cos(j * tau / n), r * sin(j * tau / n)) for j in range(n)], c, caps=cap)

    def pegs(self, x, y, z, r=0.012, c=BR):
        self.rod((x, y, z), (x, y - 0.006, z), r, c, 6, True)

    def tube(self, path, r, c, n=8):
        # Connected rings around each bend. The joints are closed and have a continuous silhouette.
        rings = []
        path = np.array(path, float)
        d = direction(path[1] - path[0])
        u = direction(np.cross(d, [0, 0, 1] if abs(d[2]) < 0.93 else [1, 0, 0]))
        for i, p in enumerate(path):
            d = direction(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
            u = direction(u - (u @ d) * d)
            w = np.cross(d, u)
            nxt = [p + r * (cos(j * tau / n) * u + sin(j * tau / n) * w) for j in range(n)]
            if rings:
                a = rings[-1]
                for j in range(n):
                    self.poly([a[j - 1], a[j], nxt[j], nxt[j - 1]], c)
            rings.append(nxt)
        self.poly(rings[0][::-1], c)
        self.poly(rings[-1], c)

    def lathe(self, x, y, rings, c, n=12):
        pts = []
        for z, r in rings:
            pts.append(
                np.array([(x + r * cos(j * tau / n), y + r * sin(j * tau / n), z) for j in range(n)])
            )
        for i, (a, b) in enumerate(itertools.pairwise(pts)):
            cc = c[i] if isinstance(c, list) else c
            for j in range(n):
                self.poly([a[j - 1], a[j], b[j], b[j - 1]], cc)
        self.poly(pts[0][::-1], c[0] if isinstance(c, list) else c)
        self.poly(pts[-1], c[-1] if isinstance(c, list) else c)

    def result(self):
        v = np.array(self.verts, dtype=VERT)
        f = np.array(self.tris, '<u4')
        points = v['p'][f].astype(float)
        area = np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0])
        if not np.isfinite(points).all() or (np.linalg.norm(area, axis=1) <= 2e-8).any():
            raise ValueError('Non-finite or degenerate detail geometry')
        return v, f


def ventilation(b, k):
    shell = [painted_metal('415567'), painted_metal('86a393'), painted_metal('a1adb0')][k]
    lip = [painted_metal('708895'), painted_metal('acc3aa'), painted_metal('ccd1c6')][k]
    # A flanged cast plate, a dark recessed throat and pitched, overlapping rain blades.
    b.box((0, -0.028, 0), (0.584, 0.054, 0.534), shell, 0.025, 1)
    b.box((0, -0.066, -0.014), (0.521, 0.046, 0.452), DARK, 0.022, 1)
    for s in [-1, 1]:
        b.box((s * 0.254, -0.104, -0.016), (0.026, 0.074, 0.436), lip, 0.005, 2)
        for z in (-0.234, 0.232):
            b.pegs(s * 0.263, -0.054, z, 0.012, BR if k == 1 else FE)
    b.box((0, -0.118, -0.239), (0.545, 0.124, 0.032), shell, 0.009)
    for j in range(6 + k):
        z = -0.194 + j * 0.382 / (6 + k)
        b.beam(
            (0, -0.092, z + 0.029), (0, -0.164, z - 0.002), 0.489, 0.014, mix(shell, 0.99 + 0.05 * (j % 2))
        )
        b.box((0, -0.164, z - 0.006), (0.486, 0.008, 0.014), lip)
    # Folded sheet hood with two closed cheeks, parallel folds, rolled hem and turned-out drip edge.
    b.beam((0, -0.055, 0.251), (0, -0.306, 0.012), 0.603, 0.031, shell, 0.006)
    for s in (-1, 1):
        x = s * 0.281
        b.sweep(
            (x - 0.0095, 0, 0),
            (x + 0.0095, 0, 0),
            [(-0.298, -0.026), (-0.057, -0.044), (-0.057, 0.242)],
            mix(shell, 0.89),
            base=(0, 1, 0),
        )
        b.beam((s * 0.216, -0.056, 0.259), (s * 0.216, -0.302, 0.025), 0.016, 0.025, lip, 0.004)
    b.rod((-0.306, -0.306, 0.001), (0.306, -0.306, 0.001), 0.016, lip, 8)
    b.box((0, -0.304, -0.018), (0.602, 0.018, 0.035), shell)


def screen(b, k):
    timber = ['75462e', '92573f'][k]
    w = col(timber)
    jamb = col(timber, 6)
    # Recessed cross-rails. Main and subsidiary staves have two different depths.
    for s in (-1, 1):
        b.box((s * 0.998, -0.027, 0.492), (0.082, 0.136, 1.084), jamb, 0.013)
        b.box((s * 0.996, -0.101, 0.49), (0.047, 0.02, 0.925), mix(jamb, 1.19), 0.004)
    for j, z in enumerate((0.028, 0.275 if k == 0 else 0.185, 0.78 if k == 0 else 0.823, 1.004)):
        b.box((0, -0.032, z), (2.052, 0.061, 0.049 if j in [0, 3] else 0.033), mix(w, 0.77), 0.006)
    n = 19 if k == 0 else 13
    for j, x in enumerate(np.linspace(-0.913, 0.913, n)):
        main = j % 3 == 0
        c = mix(jamb, (0.97 if main else 0.85) + 0.087 * cos(j * 3.12))
        b.box(
            (x, -0.094 if main else -0.087, 0.509),
            (0.048 if main else (0.021 if not k else 0.033), 0.077 if main else 0.06, 1.023),
            c,
            0.006 if main else 0.003,
        )
        if main:
            for z in (0.074, 0.939):
                b.box((x, -0.135, z), (0.025, 0.008, 0.024), mix(w, 1.45))
    b.box((0, -0.094, 0.002), (2.06, 0.082, 0.044), mix(w, 1.18), 0.009)
    b.box((0, -0.094, 1.0), (2.055, 0.086, 0.047), mix(w, 1.2), 0.008)
    if k == 1:
        for x in np.linspace(-0.607, 0.607, 3):
            for s in [-1, 1]:
                b.beam(
                    (x, -0.056, 0.194),
                    (x + s * 0.136, -0.056, 0.34),
                    0.022,
                    0.02,
                    mix(w, 1.21),
                    base=(0, 1, 0),
                )


def shutter(b, k):
    wood = ['754c35', '733a30', 'ae7146', '517472'][k]
    w = col(wood)
    d = col(wood, 6)
    b.box((0, -0.045, 1.291), (1.978, 0.092, 2.175), mix(d, 0.48), 0.008)
    b.box((0, -0.111, 1.293), (1.897, 0.064, 2.113), mix(d, 0.57), 0.007)
    for j, x in enumerate(np.linspace(-0.844, 0.844, 15)):
        shadow = 0.94 + 0.087 * cos(j * 3.98 + k * 7)
        # Alternating raised flutes, real chamfers rather than painted guides.
        b.box(
            (x, -0.143, 1.293),
            (0.086 if j % 3 else 0.097, 0.039 if j % 3 else 0.052, 2.118),
            mix(d, shadow),
            0.008,
        )
        if j % 3 == 0:
            b.box((x, -0.17, 1.296), (0.027, 0.013, 2.115), mix(d, shadow * 1.21), 0.004)
    for z in (0.202, 2.368):
        b.box((0, -0.092, z), (2.036, 0.156, 0.084), w, 0.014)
        b.box((0, -0.168, z + 0.019), (2.025, 0.019, 0.023), mix(w, 1.24), 0.005)
    for s in (-1, 1):
        b.box((s * 0.949, -0.105, 1.286), (0.089, 0.115, 2.119), mix(d, 0.82), 0.012)
        for z in (0.363, 2.19):
            b.box((s * 0.949, -0.163, z), (0.091, 0.009, 0.112), FE, 0.008, 1)
            b.pegs(s * 0.949, -0.167, z, 0.017)


def eave(b, k):
    # Standing-seam copper or a scalloped canvas awning over a jointed wall bracket.
    c = painted_metal('58999c') if not k else painted_metal('526675')
    for x in (-0.665, 0.665):
        b.box((x, -0.021, 0.019), (0.083, 0.045, 0.322), FE, 0.009)
        b.beam((x, -0.031, 0.139), (x, -0.448, -0.003), 0.062, 0.049, mix(c, 0.81), 0.006)
        b.beam((x, -0.031, -0.101), (x, -0.344, 0.031), 0.043, 0.043, mix(c, 0.9), 0.006)
        b.pegs(x, -0.043, -0.121, 0.014)
    b.box((0, -0.018, 0.148), (2.014, 0.041, 0.083), mix(c, 0.72), 0.008)
    if not k:
        b.beam((0, -0.019, 0.154), (0, -0.471, 0.004), 1.997, 0.041, c, 0.006)
        for x in np.linspace(-0.981, 0.981, 7):
            b.beam((x, -0.02, 0.17), (x, -0.469, 0.024), 0.027, 0.031, mix(c, 1.25), 0.006)
        b.box((0, -0.468, -0.021), (2.02, 0.057, 0.079), mix(c, 0.94), 0.009)
        b.rod((-1.005, -0.485, -0.054), (1.005, -0.485, -0.054), 0.012, mix(c, 1.24), 8)
        for x in [-0.958, 0.958]:
            b.pegs(x, -0.492, -0.014, 0.011, COP)
    else:
        b.rod((-1.01, -0.468, -0.006), (1.01, -0.468, -0.006), 0.034, FE)
        for j in range(12):
            a = -1 + j / 6 + 0.00055
            e = a + 1 / 6 - 0.0011
            fabric = col('688f94' if not j % 2 else 'fff1d2', 11)
            b.beam(
                ((a + e) / 2, -0.014, 0.156), ((a + e) / 2, -0.504, 0.018), 1 / 6 - 0.0021, 0.019, fabric
            )
            ring = [
                (a, -0.05),
                (a + 0.006, -0.092),
                (a + 0.028, -0.121),
                ((a + e) / 2, -0.138),
                (e - 0.028, -0.121),
                (e - 0.006, -0.092),
                (e, -0.05),
                (e, 0.022),
                (a, 0.022),
            ]
            b.sweep((0, -0.505, 0), (0, -0.527, 0), ring, fabric, base=(1, 0, 0))


def frame(b, k):
    # Match existing sliding leaf clearances. No change to collision, rails or opening width.
    veranda = k == 'joinery/veranda-frame'
    x = 0.758 if veranda else 0.776
    front = 0.0595 if veranda else 0.070
    top = 2.156 if veranda else 2.302
    for s in [-1, 1]:
        timber = col('784338', 6)
        if veranda:
            b.box((s * x, 0.132, 1.108), (0.132, 0.145, 2.216), timber, 0.011)
            b.box((s * 0.711, 0.178, 1.108), (0.051, 0.067, 2.199), col('b07949', 6), 0.006)
        else:
            b.box((s * x, 0.145, 1.229), (0.123, 0.15, 2.402), timber, 0.01)
            b.box((s * 0.727, 0.188, 1.229), (0.046, 0.058, 2.386), col('b07949', 6), 0.0045)
            b.box((s * 0.732, 0.132, 1.229), (0.047, 0.016, 2.367), SILL, 0.003)
            b.box((s * 0.790, -0.043, 0.0645), (0.109, 0.247, 0.068), STONE, 0.008)
            b.box((s * 0.790, -0.043, 0.106), (0.116, 0.253, 0.018), FE, 0.004)
        # A stepped reveal, contrasting arris, dark metal foot and pinned top strap.
        b.box(
            (s * (x - 0.024), front - 0.003, top * 0.515),
            (0.038, 0.017, top * 0.9),
            col('a96e49', 6),
            0.005,
        )
        b.box(
            (s * (x + 0.031), front - 0.002, top * 0.515),
            (0.016, 0.013, top * 0.9),
            col('522c28', 6),
            0.003,
        )
        b.box((s * x, front, 0.133 if veranda else 0.194), (0.124, 0.029, 0.154), FE, 0.008, 1)
        b.box((s * x, front - 0.009, top - 0.081), (0.122, 0.021, 0.109), mix(FE, 0.85), 0.009, 1)
        for dz in [-0.032, 0.032]:
            b.pegs(s * x, front - 0.018, top - 0.081 + dz, 0.011)
        b.box((s * x, front - 0.016, 0.21 if veranda else 0.271), (0.125, 0.013, 0.016), BR, 0.003)
    if veranda:
        b.box((0, 0.135, 2.228), (1.652, 0.15, 0.144), RED, 0.012)
        b.box((0, 0.295, 2.21), (3.189, 0.037, 0.137), OAK, 0.006)
        for xh in [-0.746, 0.746]:
            b.box((xh, 0.244, 2.244), (0.067, 0.098, 0.062), FE, 0.008)
        b.box((0, 0.243, 0.004), (3.18, 0.082, 0.005), FE)
        for y in [0.2, 0.286]:
            b.box((0, y, 0.008), (3.169, 0.013, 0.012), BR, 0.002)
    else:
        b.box((0, 0.131, 2.391), (1.685, 0.179, 0.178), RED, 0.012)
        b.box((0, 0.106, 2.324), (1.507, 0.246, 0.048), SILL, 0.006)
        b.box((0.814, 0.314, 1.229), (0.06, 0.211, 2.379), col('79433a', 6), 0.006)
        b.box((-0.755, 0.295, 2.418), (3.184, 0.181, 0.092), RED, 0.009)
        b.box((-0.755, 0.378, 2.338), (3.178, 0.032, 0.146), RED, 0.005)
        b.box((-0.755, 0.381, 2.303), (3.174, 0.036, 0.026), OAK, 0.004)
        b.box((-0.755, 0.295, 0.03275), (3.182, 0.143, 0.007), FE, 0.002)
        for y in [0.231, 0.359]:
            b.box((-0.755, y, 0.033), (3.146, 0.008, 0.010), BR, 0.002)
    h = top + 0.062
    trim = 0.061 if veranda else 0.043
    b.box((0, trim, h), (1.58, 0.022, 0.033), OAK, 0.005)
    for s in [-1, 1]:
        b.box((s * 0.716, trim - 0.006, h), (0.106, 0.025, 0.067), FE, 0.006, 1)
        b.pegs(s * 0.716, trim - 0.018, h, 0.015)


def bench(b):
    # Preserve seat plane at z=478 mm. Slatted hardwood with clipped edges, pegged to painted cast feet.
    for i in range(5):
        y = (i - 2) * 0.098
        b.box((0, y, 0.449), (1.84, 0.088, 0.058), mix(col('a87853'), 1 + 0.052 * cos(5 * i)), 0.009)
        for x in [-0.69, 0.69]:
            b.rod((x, y, 0.477), (x, y, 0.479), 0.0105, FE, 6)
    for i in range(3):
        z = 0.601 + i * 0.116
        y = 0.187 + i * 0.032
        b.beam(
            (0, y - 0.014, z - 0.049),
            (0, y + 0.014, z + 0.049),
            1.84,
            0.043,
            mix(col('a2714d'), 1 + 0.038 * i),
            0.007,
        )
        for x in [-0.69, 0.69]:
            b.pegs(x, y - 0.021, z, 0.011, FE)
    for x in [-0.69, 0.69]:
        b.box((x, 0, 0.391), (0.073, 0.497, 0.062), FE, 0.009)
        for s in [-1, 1]:
            b.beam((x, s * 0.214, 0.015), (x, s * 0.139, 0.394), 0.064, 0.065, FE, 0.009)
            b.box((x, s * 0.211, 0.0), (0.107, 0.128, 0.05), OX, 0.014, 2)
            b.beam((x, s * 0.163, 0.25), (x, s * 0.043, 0.373), 0.035, 0.04, mix(FE, 0.93), 0.004)
        b.box((x, 0, 0.18), (0.044, 0.364, 0.039), OX, 0.006)
        b.beam((x, 0.176, 0.233), (x, 0.305, 0.915), 0.066, 0.059, FE, 0.011)
        b.box((x, 0.303, 0.897), (0.079, 0.066, 0.045), mix(FE, 1.18), 0.007)
    b.rod((-0.69, 0, 0.18), (0.69, 0, 0.18), 0.026, OX)


def lamp(b):
    jade = painted_metal('355460')
    metal = painted_metal('486171')
    light = col('ffd28b', 17)
    # Turned foot and weatherproof bands. Existing world-space light remains within the diffuser.
    b.lathe(
        0,
        0,
        [
            (0, 0.136),
            (0.077, 0.136),
            (0.101, 0.119),
            (0.43, 0.104),
            (0.469, 0.118),
            (0.513, 0.115),
            (0.552, 0.086),
            (0.625, 0.082),
            (3.824, 0.059),
            (3.883, 0.075),
            (3.924, 0.075),
            (3.945, 0.055),
            (4.204, 0.055),
        ],
        [OX, FE, jade, FE, BR, FE, jade, metal, FE, BR, FE, jade],
        12,
    )
    b.lathe(0, 0, [(4.19, 0.056), (4.235, 0.081), (4.31, 0.049), (4.337, 0.023)], FE, 10)
    path = [
        (0, 0, 4.16),
        (0, -0.222, 4.425),
        (0, -0.45, 4.59),
        (0, -0.647, 4.645),
        (0, -0.77, 4.612),
        (0, -0.845, 4.51),
        (0, -0.845, 4.433),
    ]
    b.tube(path, 0.041, jade, 10)
    b.beam((0, -0.018, 3.892), (0, -0.462, 4.583), 0.029, 0.038, FE, 0.005)
    b.rod((0, -0.315, 4.328), (0, -0.315, 4.496), 0.014, BR, 8)
    b.lathe(
        0,
        -0.845,
        [(4.308, 0.311), (4.341, 0.311), (4.369, 0.267), (4.449, 0.13), (4.455, 0.091), (4.501, 0.068)],
        [BR, FE, jade, metal, FE],
        16,
    )
    b.lathe(
        0,
        -0.845,
        [(4.089, 0.071), (4.111, 0.133), (4.171, 0.197), (4.231, 0.219), (4.317, 0.219)],
        light,
        16,
    )
    for j in range(6):
        u = cos(j * tau / 6)
        v = sin(j * tau / 6)
        b.tube(
            [
                (d * u, -0.845 + d * v, z)
                for d, z in [(0.231, 4.329), (0.231, 4.227), (0.207, 4.164), (0.144, 4.102), (0.081, 4.086)]
            ],
            0.008,
            FE,
            6,
        )
    b.lathe(0, -0.845, [(4.081, 0.075), (4.10, 0.095)], BR, 10)


# Exact mesh IDs only. A future variant must not silently take this variant's geometry.
PROFILES = {
    'joinery/veranda-frame': (frame, 'joinery/veranda-frame'),
    'joinery/track-doma': (frame, 'joinery/track-doma'),
    'prop/bench': (bench,),
    'prop/lamp': (lamp,),
    **{f'roji/vent/{i}': (ventilation, i) for i in range(3)},
    **{f'roji/screen/{i}': (screen, i) for i in range(2)},
    **{f'roji/cap/{i}': (eave, i) for i in range(2)},
    **{f'roji/shutter/{i}': (shutter, i) for i in range(4)},
}


def remodel(key):
    generate, *args = PROFILES[key]
    builder = Builder()
    generate(builder, *args)
    return builder.result()
