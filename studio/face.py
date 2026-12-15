"""Facial construction in millimetres, converted to world space on emission.
Lids, lashes and mouth are surfaces on the same cheek contour. The blink,
vowels and smile are independent glTF morph targets rather than texture swaps.
"""

from functools import lru_cache
from math import cos, exp, pi, sin, sqrt

import mesh as kit
from mesh import V, ball, choice, grid, mix, parts, section, smooth_points, tube

BODY = "DeepSeek | 01 / Figure"
PORTRAIT = "DeepSeek | 02 / Portrait"
HAIR = "DeepSeek | 03 / Hair"
CLOTH = "DeepSeek | 04 / Clothes"
JEWEL = "DeepSeek | 05 / Details"
SKIN, INK, LOCK, CLOTHES, GEM, GOLD, LIGHT = range(10, 17)
PEACH = "ffddce"
SHADE = "f4ab9e"
LINE = "321e37"
HONEY = "e9ac51"
NAVY = "173252"
AQUA = "55cccc"
HEAD = (0, 0, 1.478)


def mm(x, y, z):
    return V((x * 0.001, y * 0.001, 1.43 + z * 0.001))


def facepart(name):
    return section(name, PORTRAIT, HEAD, "Head")


# chin, jaw, cheekbone and cranium stations (height, half-width, centre Y, front, back)
stations = [
    (0, 2, -53, 3, 3),
    (4, 17, -48, 27, 22),
    (11, 32, -34, 47, 41),
    (19, 46, -23, 62, 55),
    (30, 61, -11, 77, 67),
    (39, 71, -7, 82.6, 74),
    (47, 78, -4, 86, 79),
    (55, 83, -2, 88.5, 85),
    (64, 87, -1, 90, 93),
    (78, 92, 0, 92, 101),
    (103, 98, 0, 94, 108),
    (129, 100, 0, 96, 112),
    (156, 100, 0, 93, 111),
    (185, 93, 0, 83, 101),
    (207, 78, 0, 70, 86),
    (227, 55, 0, 52, 64),
    (238, 32, 0, 30, 36),
    (243, 2, 0, 2, 2),
]


@lru_cache(2048)
def dimensions(z):
    for a, b in zip(stations, stations[1:]):
        if z <= b[0]:
            k = (max(0, z) - a[0]) / (b[0] - a[0])
            return [x + (y - x) * k for x, y in zip(a[1:], b[1:])]
    return stations[-1][1:]


def fall(x, y):
    return exp(-x * x - y * y)


def surface(x, z):
    w, cy, f, _ = dimensions(z)
    y = cy - f * max(0, 1 - (x / w) ** 2) ** 0.381
    y -= 8.55 * fall(x / 8.8, (z - 64) / 10.4) + 3.57 * fall(x / 7.7, (z - 78) / 21)
    y += 2.2 * fall((abs(x) - 41) / 25, (z - 95) / 17)
    y -= 2.94 * fall(x / 24, (z - 38) / 14)
    y -= 2.84 * fall((abs(x) - 56) / 31, (z - 66) / 23)
    return y


def skin():
    facepart("Contour")
    rows = []
    colors = []
    for z in sorted(set([s[0] for s in stations] + list(range(15, 167, 3)) + [196, 216, 234, 241])):
        w, cy, f, b = dimensions(z)
        row = []
        for i in range(88):
            a = 2 * pi * i / 88
            x = w * sin(a)
            y = surface(x, z) if cos(a) > 0 else cy + b * abs(cos(a))
            row.append(mm(x, y, z))
            blush = (
                fall((abs(x) - 55) / 26, (z - 74) / 13) * 0.539
                + fall(x / 12, (z - 61) / 7) * 0.406
                + fall(x / 22, (z - 35) / 8) * 0.212
            )
            warm = fall((abs(x) - 45) / 36, (z - 111) / 16) * 0.225
            base = mix(PEACH, "ffb69e", min(0.55, 0.19 * (abs(x) / 98) ** 3 + max(0, (28 - z) / 66)))
            base = mix(base, "fc8291", min(0.86, blush + warm) if cos(a) > 0 else 0)
            # Painted cool half-tone under the fringe and below the chin.
            ao = 0.18 * max(0, min(1, (z - 103 + 5 * sin(x * 0.101)) / 19)) + 0.22 * max(0, (9 - z) / 9)
            colors.append(mix(base, "ae615f", ao))
        rows.append(row)
    grid(rows, colors, SKIN, True, True)
    for s in [-1, 1]:
        ball(0.095 * s, -0.002, 1.508, 0.016, 0.015, 0.031, "ffc2ae", SKIN, n=14)
        ball(0.102 * s, -0.014, 1.51, 0.008, 0.004, 0.019, "e99288", SKIN, n=10)
        # Tiny drops move with the head.
        tube((s * 0.102, -0.013, 1.489), (s * 0.105, -0.023, 1.468), 0.0012, HONEY, GOLD, n=6)
        ball(s * 0.105, -0.023, 1.469, 0.0049, 0.0044, 0.007, AQUA, GEM, n=8, m=7)
        ball(s * 0.105, -0.023, 1.476, 0.003, 0.003, 0.003, HONEY, GOLD, n=8, m=4)
        for i in range(4):
            x = s * (44 + 4 * i)
            a = 76 - i * 0.89
            mark([(x - 1.22, a - 2.5), (x + 1.176, a + 1.4)], 0.34, "ed8e8a", depth=1.44)
    mark([(-1.99, 61.21), (-1.21, 59.99), (1.47, 59.26)], 0.448, "cb7670", depth=1.48)
    mark([(-2.4, 67.74), (-1.45, 69.36), (0, 69.65)], 0.86, "fff4d9", depth=1.5)
    mark([(-4, 29), (-1.7, 28.875), (2.4, 29)], 0.84, "fff3e1")


def morphgrid(rows, color, keys=None, flag=INK, reverse=False):
    base = grid(rows, color, flag, True, False, reverse)
    for name, values in (keys or {}).items():
        changes = kit.current.keys.setdefault(name, {})
        for i, v in enumerate([v for row in values for v in row]):
            changes[base + i] = v
    return base


def mark(points, width, c, depth=1.2):
    pts = list(smooth_points([(x, z, 0) for x, z in points], 4))
    rows = []
    for sign in [-1, 1]:
        row = []
        for i, p in enumerate(pts):
            v = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            x = p.x - sign * v.y * width
            z = p.y + sign * v.x * width
            row.append(mm(x, surface(x, z) - depth, z))
        rows.append(row)
    morphgrid(rows, c)


# The whites and iris share one curved, moving lid boundary.
def bounds(x):
    u = (x - 42.5) / 27.8
    a = max(0, 1 - u * u)
    return 93.8 + 0.82 * u - 10.36 * a**0.729, 93.8 + 1.87 * u + 14.91 * a**0.638


def eye(s):
    side = "R" if s > 0 else "L"
    facepart("Lids" + side)

    def point(x, z, d, closed=False):
        u = (x - 42.5) / 27.8
        y = surface(x, z) - 1.74 - 3.18 * max(0, 1 - u * u) - d
        if closed:
            z = 90.82 + 2.58 * u + 1.488 * u * u + (z - 92) * 0.002
            y = surface(x, z) - 2.4 - d
        return mm(x * s, y, z)

    def piece(coords, c, depth):
        rows = [[point(x, z, depth) for x, z in row] for row in coords]
        closed = [[point(x, z, depth, True) for x, z in row] for row in coords]
        morphgrid(rows, c, {"blink": closed}, reverse=s < 0)

    xs = [14.7 + j * 55.6 / 28 for j in range(29)]
    piece(
        [[(x, a + (b - a) * t) for x in xs for a, b in [bounds(x)]] for t in [0, 0.51, 0.77, 1]],
        [v for v in ["fff4ec", "fffaf2", "fbf6f9", "c8b6c6"] for x in xs],
        0,
    )
    facepart("Iris" + side)

    def oval(x, z, w, h, c, depth, n=14, m=5, clip=False):
        rows = []
        for j in range(m + 1):
            row = []
            for i in range(n + 1):
                u = sin((i / n - 0.5) * pi * 0.993)
                a = x + u * w
                q = sqrt(max(0, 1 - u * u)) * h
                lo, hi = z - q, z + q
                if clip:
                    floor, ceil = bounds(a)
                    lo = max(floor + 0.34, lo)
                    hi = min(ceil + 0.39, hi)
                row.append((a, lo + (hi - lo) * j / m))
            rows.append(row)
        piece(rows, [v for v in c for i in range(n + 1)] if isinstance(c, list) else c, depth)

    x = 40.2
    z = 96.26
    oval(x, z, 13.94, 14.96, "261933", 0.48, 22, 7, True)
    oval(
        x,
        z,
        12.61,
        13.64,
        ["9de3df", "4dd1ce", "1695b1", "226095", "263769", "272148", "201832"],
        0.89,
        22,
        6,
        True,
    )
    oval(x, z + 1.18, 6.307, 8.419, ["375490", "182342", "161b3b", "181433"], 1.36, 13, 3)
    oval(x - 1.15, z - 7.5, 3.31, 0.862, "8ffcf2", 1.86, 8, 2)
    for i in range(8):
        a = pi * (0.09 + i * 0.113)
        oval(
            x + 10.117 * cos(a),
            z - 0.5 - 9.811 * sin(a),
            0.54,
            0.992,
            choice(["96edde", "4ab7da", "5cbaba"]),
            1.56,
            5,
            2,
        )
    oval(x - 5.61 * s, z + 5.16, 3.64, 3.576, "fffefa", 2.135, 12, 4)
    oval(x + 6.614 * s, z - 5.033, 1.62, 1.53, "f5ffff", 2.243, 8, 3)
    oval(x - 9.12 * s, z + 0.518, 0.98, 0.93, "d9fffa", 2.122, 6, 3)
    facepart("Liner" + side)
    for top in [False, True]:
        rows = [[], []]
        shut = [[], []]
        for j in [-1, 1]:
            for i in range(37):
                u = i / 36
                x = 14.7 + 55.6 * u
                a, b = bounds(x)
                thick = (
                    ((0.104 + 2.769 * max(0, sin(pi * u)) ** 0.61) * (0.435 + u)) if top else (0.66 * (0.14 + u))
                )
                z = (b if top else a) + j * thick
                d = 2.83 if top else 2.42
                rows[j > 0].append(point(x, z, d))
                z = 90.82 + 2.58 * (2 * u - 1) + 1.488 * (2 * u - 1) ** 2 + j * thick * 0.77
                shut[j > 0].append(mm(s * x, surface(x, z) - 5.62, z))
        morphgrid(rows, LINE if top else "723a4a", {"blink": shut}, reverse=s < 0)
    for i, (x0, dz) in enumerate([(59, 1.85), (63, 1), (65, -0.6)]):
        top = bounds(x0)[1]
        rows = [[], []]
        target = [[], []]
        for j in [-1, 1]:
            for k in range(8):
                t = k / 7
                x = x0 + t * (76.7 - x0 - i * 2)
                z = top + t * (101.36 - top + dz * 3.04) + (-2.31 + j * 2.59) * (1 - t)
                rows[j > 0].append(point(x, z, 3))
                zz = 92.5 + 4.06 * t + j * 1.67 * (1 - t)
                target[j > 0].append(mm(x * s, surface(x, zz) - 5.9, zz))
        morphgrid(rows, LINE, {"blink": target}, reverse=s < 0)
    mark([(s * 23, 110), (s * 35, 114.1), (s * 49, 115), (s * 61, 111.11)], 0.396, "df9989", depth=2.28)
    # The cheeks lift the closed lid into an arc. Apply the same displacement
    # to every layer so a bright iris cannot peek out between the eyelashes.
    for part in ("Lids", "Iris", "Liner"):
        strip = parts[part + side]
        arched = strip.keys["cheer"] = {}
        for i, closed in strip.keys["blink"].items():
            x = abs(closed.x) * 1000
            z = (closed.z - 1.43) * 1000
            u = (x - 42.5) / 27.8
            rise = max(-1.28, 8.19 - 9.15 * u * u - 1.04 * u)
            depth = surface(x, z + rise) - surface(x, z)
            arched[i] = strip.verts[i] + 0.001 * V((0, depth, rise))
    facepart("Brow" + side)
    brow = [[], []]
    worry = [[], []]
    for j in [-1, 1]:
        for i in range(21):
            t = i / 20
            x = (20.67 + 47 * t) * s
            z = (
                121
                + 5.53 * sin(pi * t)
                - 1.66 * t
                + j * (0.23 + 1.44 * max(0, sin(pi * (t * 0.887 + 0.116))) ** 0.615)
            )
            brow[j > 0].append(mm(x, surface(x, z) - 1.88, z))
            z += 6.8 - 11.38 * t
            worry[j > 0].append(mm(x, surface(x, z) - 1.99, z))
    lifted = [[p + V((0, -0.00069, 0.004 + 0.002 * sin(i * pi / 20))) for i, p in enumerate(row)] for row in brow]
    morphgrid(brow, "52374d", {"concern": worry, "lift": lifted}, reverse=s < 0)


def mouth():
    facepart("Voice")

    def lips(shape):
        rows = []
        width, height, bend = {
            "idle": (15.71, 2.061, 1.56),
            "aa": (16.8, 14.65, 1.46),
            "oh": (8.145, 12.44, 0.04),
            "smile": (18.92, 2.979, 4.282),
            "sad": (13.27, 2.04, -2.28),
        }[shape]
        parted = shape in ["aa", "oh"]
        for v in [0, 0.089, 0.35, 0.736, 0.871, 0.958, 1] if parted else [0, 0.081, 0.249, 0.51, 0.858, 0.893, 1]:
            row = []
            for k in range(33):
                t = (k - 16) / 16
                x = width * t
                r = max(0, 1 - t * t) ** 0.454
                z = 39.2 + t * t * bend + (v - 0.574) * r * height
                row.append(mm(x, surface(x, z) - 1.882, z))
            rows.append(row)
        return rows

    c = ["9b414e", "d86670", "f7948c", "7d3545", "61293c", "fde6da", "593044"]
    morphgrid(lips("idle"), [k for k in c for i in range(33)], {m: lips(m) for m in ["aa", "oh", "smile", "sad"]})


def build():
    skin()
    eye(-1)
    eye(1)
    mouth()
