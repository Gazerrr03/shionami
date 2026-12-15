"""Small things that tell the story. All dimensions are in metres."""

import math
from math import cos, pi, sin, tau

from house import BASE, BRASS, LIVING, PLAN, TIMBER
from mesh import (
    CERAMIC,
    IRON,
    LEAF,
    LIT,
    OAK,
    PAPER,
    TEXTILE,
    WALNUT,
    V,
    Z,
    arc,
    at,
    ball,
    beam,
    box,
    choice,
    cyl,
    grid,
    lerp,
    mix,
    pillow,
    profile,
    quad,
    rr,
    section,
    tint,
    tube,
)

CREAM = "fff0d7"
BLUE = "28627b"
MINT = "9abdae"
PUMPKIN = "ed9443"
RED = "c55344"
GLASS = "78c7c0"
BLACK = "282337"
BOOKS = [CREAM, BLUE, "45658d", "f6d682", "ab453c", "394256", "f6b892", "e47956", "96b19d", "f3ead8", "9383ad"]


def art(i, x, y, z, w, h=None, framed=False):
    # Mounted print facing -Y. The Atlas UVs are attached later in the build.
    h = h or w
    if framed:
        box(x, y + 0.03, z, w + 0.11, 0.058, h + 0.11, BASE, WALNUT)
        box(x, y - 0.002, z, w + 0.073, 0.013, h + 0.073, CREAM, PAPER)
    quad(
        (x - w / 2, y - 0.011, z - h / 2),
        (x + w / 2, y - 0.011, z - h / 2),
        (x + w / 2, y - 0.011, z + h / 2),
        (x - w / 2, y - 0.011, z + h / 2),
        "ffffff",
        10 + i,
    )


def books(x, y, z, n):
    for i in range(n):
        w = rr(0.024, 0.067)
        h = rr(0.164, 0.282)
        d = rr(0.114, 0.187)
        c = choice(BOOKS)
        x += w / 2
        box(x, y, z + h / 2, w - 0.001, d, h, c, PAPER)
        box(x, y, z + h, w * 0.76, d * 0.92, 0.002, "ffe8be")
        box(x, y - d / 2, z + h * 0.73, w * 0.76, 0.004, 0.014, choice([CREAM, BRASS, BLACK]))
        if i % 2:
            box(x, y - d / 2, z + h * 0.21, w, 0.003, 0.006, BRASS)
        x += w / 2
    return x


def stack(x, y, z, n):
    for i in range(n):
        with at(x, y, z + i * 0.038, rr(-0.28, 0.28)):
            box(0, 0, 0.019, 0.179, 0.228, 0.036, choice(BOOKS), PAPER)
            box(0.005, 0, 0.02, 0.177, 0.225, 0.024, CREAM)
            if i == n - 1:
                with at(0, 0, 0.03, pitch=-pi / 2):
                    art(choice([1, 3, 5, 7, 8, 10, 14]), 0, 0, 0, 0.174, 0.221)


def mug(x, y, z, c, movable=False):
    with at(x, y, z, rr(-0.84, 0.84)):
        cyl(0, 0, 0.004, 0.074, 0.008, TIMBER, OAK, n=16)
        if movable:
            section("BlueMug", LIVING, (x, y, z))
            c = "326888"
        profile(
            0,
            0,
            [
                (0.009, 0.04, 0.04),
                (0.025, 0.048, 0.048),
                (0.109, 0.052, 0.052),
                (0.113, 0.051, 0.051),
                (0.113, 0.046, 0.046),
                (0.102, 0.046, 0.046),
            ],
            c,
            CERAMIC,
            n=20,
        )
        cyl(0, 0, 0.107, 0.045, 0.003, "703829", n=20)
        if movable:
            # A handleless Japanese cup with two glazed, running waves.
            profile(
                0,
                0,
                [(0.109, 0.053, 0.053), (0.114, 0.052, 0.052), (0.114, 0.045, 0.045), (0.107, 0.045, 0.045)],
                "f7e5c3",
                CERAMIC,
                n=24,
                cap=False,
            )
            for k in range(2):
                rows = []
                for h in (0, 0.004):
                    row = []
                    for i in range(64):
                        a = i * tau / 64
                        row.append(
                            (0.052 * cos(a), 0.052 * sin(a), 0.07 + 0.007 * sin(6 * a + 0.54 * k) + 0.008 * k + h)
                        )
                    rows.append(row)
                grid(rows, ["67c4c3", "ffeab9"][k], CERAMIC, wrap=True)
        else:
            arc((0.052, 0, 0.066), (0.036, 0, 0), (0, 0, 0.03), 0.007, c, CERAMIC, -1.85, 1.85, 10)
        cyl(0, 0, 0.036, 0.0495, 0.007, BRASS, n=20)
        if movable:
            section("Living | Table and tea", LIVING)


def vase(x, y, z, c, flowers=True):
    profile(
        x,
        y,
        [
            (z, 0.045, 0.045),
            (z + 0.05, 0.071, 0.071),
            (z + 0.13, 0.058, 0.058),
            (z + 0.165, 0.026, 0.026),
            (z + 0.216, 0.025, 0.025),
        ],
        c,
        CERAMIC,
        n=12,
    )
    if not flowers:
        return
    for i in range(8):
        a = tau * i / 8
        t = rr(0.04, 0.139)
        b = (x + cos(a) * t, y + sin(a) * t, z + rr(0.31, 0.49))
        tube((x, y, z + 0.179), b, 0.0025, "668552", n=4)
        ball(*b, 0.027, 0.029, 0.023, choice([CREAM, "ffc456", "f99381", "f2bbba"]), n=6, m=3)


def greenery(x, y, z, s=0.5, c="ca764d", hanging=False):
    with at(x, y, z, scale=s):
        profile(
            0,
            0,
            [(0, 0.154, 0.154), (0.245, 0.208, 0.208), (0.26, 0.22, 0.22), (0.30, 0.22, 0.22)],
            c,
            CERAMIC,
            n=11,
        )
        cyl(0, 0, 0.306, 0.196, 0.01, "422f36", n=10)
        for i in range(14):
            a = i * 2.399
            v = V((cos(a), sin(a), 0))
            side = V((-sin(a), cos(a), 0))
            length = rr(0.28, 0.57)
            h = rr(0.37, 0.93)
            if hanging:
                h = rr(0.24, 0.51)
            stem = V((0, 0, 0.29)) + 0.1 * v
            p = v * length + Z * h
            tip = v * (length + 0.23) + Z * (h - rr(0.04, 0.32))
            if hanging:
                tip.z -= rr(0.03, 0.57)
            tone = choice(["567645", "779e56", "467451", "38745d", "91a752", "8cb66a"])
            c1 = lerp(stem, p, 0.7)
            c1.z += 0.045
            # Fold each blade around a warmer midrib. Keep a little curve
            # all the way to the tip, including on the hanging plant.
            rows = []
            pigment = []
            for u, width in enumerate([0.004, 0.041, 0.089, 0.112, 0.102, 0.061, 0.002]):
                t = u / 6
                q = lerp(lerp(stem, c1, t), lerp(c1, tip, t), t)
                q.z += sin(t * pi) * (0.057 + h * 0.32)
                q += side * (sin(t * pi) * 0.034 * cos(i))
                twist = side + Z * (0.28 * sin(a + 2 * t))
                rows.append([q - twist * width, q + Z * (width * 0.29), q + twist * width])
                base = mix("235044", tone, 0.16 + 0.81 * sin(t * 2.32))
                pigment.extend([base, mix(base, "dee97d", 0.055 + 0.068 * t), tint(base, 0.793)])
            grid(rows, pigment, LEAF, True, False, True)
        if hanging:
            for a in [0, 2.09, 4.19]:
                tube((0.219 * cos(a), 0.219 * sin(a), 0.196), (0, 0, 1.43), 0.008, "d4b481", n=4)


def cabinet(x, y, z, width, depth, height, drawers=3, c="aa6440"):
    box(x, y, z + height * 0.5, width - 0.04, depth - 0.021, height - 0.03, c, OAK)
    box(x, y, z + height - 0.024, width, depth, 0.048, "d19960", OAK)
    for i in range(drawers):
        xx = x + width * ((i + 0.5) / drawers - 0.5)
        box(
            xx,
            y - depth / 2,
            z + height * 0.464,
            width / drawers - 0.012,
            0.036,
            height - 0.09,
            tint(c, rr(0.93, 1.096)),
            WALNUT,
        )
        box(xx, y - depth / 2 - 0.028, z + height * 0.764, 0.115, 0.038, 0.015, BRASS, IRON)


def chair(x, y, z, yaw):
    with at(x, y, z, yaw):
        for a in [-1, 1]:
            for b in [-1, 1]:
                tube((a * 0.207, b * 0.189, 0), (a * 0.15, b * 0.151, 0.44), 0.021, TIMBER, WALNUT, r2=0.031, n=7)
            beam((0.178 * a, 0.166, 0.379), (0.178 * a, 0.22, 0.864), 0.04, TIMBER)
        pillow(0, 0, 0.444, 0.45, 0.43, 0.084, "ca8756", OAK)
        pillow(0, 0.217, 0.789, 0.437, 0.077, 0.181, "bc7952", OAK)


def pendant(x, y, z, r, c, ceiling=5.69):
    tube((x, y, z + 0.1), (x, y, ceiling), 0.0075, BLACK, IRON, n=5)
    cyl(x, y, z + 0.16, 0.048, 0.147, BRASS, IRON)
    cyl(x, y, z + 0.03, r, 0.17, c, IRON, r2=r * 0.371, n=24)
    cyl(x, y, z - 0.052, r * 0.93, 0.012, "ffd983", LIT, n=24)
    ball(x, y, z - 0.072, 0.057, 0.057, 0.061, "ffedcc", LIT)


def curtain(x, y, z, sign, length=2.38):
    # Tie-back is narrower than either hem.
    rows = []
    for j in range(15):
        t = j / 14
        gather = 1 - math.exp(-((t - 0.406) ** 2) / 0.015) * 0.72
        row = []
        for i in range(37):
            u = i / 36
            a = x + sign * ((0.76 - 0.205 * t) * u * gather - 0.056)
            b = y + 0.065 * sin(10 * pi * u + t * 0.535) * gather + 0.057 * (1 - t) ** 2
            row.append((a, b, z + length * t + 0.022 * sin(tau * u * 4) * (1 - t) ** 3))
        rows.append(row)
    grid(rows, "ffeabe", TEXTILE, True, False, sign < 0)
    box(x + 0.054 * sign, y, z + 0.411 * length, 0.256, 0.144, 0.079, "bf794b", TEXTILE)


def wind_chime():
    # Porcelain bell, hollow underneath to leave room for the striker.
    levels = [
        (-0.257, 0.001, "406272"),
        (-0.273, 0.052, "4d8390"),
        (-0.327, 0.068, "75b1b9"),
        (-0.336, 0.067, "d2e8dc"),
        (-0.34, 0.073, "f9dd8f"),
        (-0.333, 0.075, "e59b41"),
        (-0.329, 0.075, "2e6898"),
        (-0.295, 0.078, "408bae"),
        (-0.27, 0.072, "83cdd2"),
        (-0.25, 0.061, "a3dfdf"),
        (-0.23, 0.042, "ffefd3"),
        (-0.22, 0.013, "eae8d2"),
    ]
    profile(0, 0, [(z, r, r) for z, r, _ in levels], [c for _, _, c in levels for _ in range(24)], CERAMIC, n=24)
    # Two continuous wave crests over the deep blue glaze.
    for offset, color in [(0, "feeed7"), (-0.012, "a0e5dc")]:
        rows = []
        for width in [0, 0.005]:
            row = []
            for j in range(48):
                t = tau * j / 48
                z = -0.301 + offset + width + 0.006 * sin(t * 6) + 0.003 * cos(t * 3)
                r = 0.0792 - abs(z + 0.295) * 0.086
                row.append((r * cos(t), r * sin(t), z))
            rows.append(row)
        grid(rows, color, CERAMIC, wrap=True)
    for s in (-1, 1):
        with at(yaw=pi / 2 * (s - 1) - 0.08):
            tube((0, 0.067, -0.273), (0, 0.074, -0.273), 0.013, "f58954", n=14)
            for x, h, w in [(-0.023, -0.278, 0.027), (-0.036, -0.27, 0.011), (0.032, -0.285, 0.019)]:
                with at(x, (0.075**2 - x * x) ** 0.5, h, yaw=-x / 0.074):
                    box(0, 0, 0, w, 0.002, 0.0025, CREAM)
    cyl(0, 0, -0.114, 0.0038, 0.228, "b74533", TEXTILE, n=6)
    cyl(0, 0, -0.214, 0.015, 0.012, BRASS, IRON)
    ball(0, 0, -0.199, 0.01, 0.01, 0.012, "d24835", n=8, m=4)
    cyl(0, 0, -0.376, 0.002, 0.25, "edb567", n=6)
    ball(0, 0, -0.359, 0.013, 0.013, 0.018, BRASS, IRON, n=10, m=6)
    ball(0, 0, -0.464, 0.007, 0.007, 0.01, "e6593c", n=8, m=4)
    # The paper strip carries her whale under the same little gold star.
    box(0, 0, -0.587, 0.064, 0.003, 0.211, "285f8b", PAPER)
    for s in (-1, 1):
        y = s * 0.0021
        box(s * 0.028, 0, -0.587, 0.0024, 0.0036, 0.204, "edd6a3", PAPER)
        for z in [-0.49, -0.685]:
            box(0, y, z, 0.057, 0.0007, 0.002, "f8da99")
        for x, z, r in [(-0.01, -0.52, 0.011), (0.014, -0.553, 0.006), (0.0, -0.576, 0.004)]:
            with at(x, y, z, roll=0.17):
                box(0, 0, 0, r * 1.5, 0.0007, r * 0.34, "ffe5a0")
                box(0, 0, 0, r * 0.33, 0.0007, 2 * r, "ffe5a0")
        ball(-0.005, y, -0.632, 0.017, 0.0014, 0.012, "a5e7e8", n=10, m=5)
        box(-0.007, 1.74 * y, -0.632, 0.003, 0.0007, 0.003, BLUE)
        for sign in [-1, 1]:
            with at(0.016, y, -0.624 + sign * 0.005, roll=-0.75 * sign):
                box(0, 0, 0, 0.015, 0.0008, 0.005, CREAM)


def turntable():
    # Keep the spindle at (-2.257, 3.650, -1.623) in the game's coordinates.
    # The browser rotates the printed label in house.frag using playback time.
    box(-0.191, 0, 0.623, 0.48, 0.362, 0.076, "63443e", WALNUT)
    box(-0.191, 0, 0.671, 0.483, 0.365, 0.022, "323343", IRON)
    box(-0.191, -0.182, 0.653, 0.477, 0.003, 0.003, BRASS, IRON)
    for i in range(6):
        box(-0.346 + i * 0.008, -0.183, 0.625, 0.003, 0.003, 0.016, "d9bc86")
    cyl(-0.209, 0, 0.693, 0.157, 0.022, "282431", IRON, n=48)
    cyl(-0.209, 0, 0.691, 0.158, 0.006, "b7b8a8", IRON, n=48)
    cyl(-0.209, 0, 0.707, 0.053, 0.009, "e47953", n=32)
    cyl(-0.209, 0, 0.715, 0.004, 0.017, "e4c796", IRON, n=10)
    # Pivot, counterweight, stylus, speed selector and a tiny amber lamp.
    cyl(-0.002, 0.109, 0.7, 0.021, 0.036, "171724", IRON)
    cyl(-0.002, 0.109, 0.72, 0.016, 0.009, "e2c494", IRON)
    tube((0.015, 0.142, 0.724), (-0.002, 0.109, 0.724), 0.012, BLACK, IRON)
    beam((-0.002, 0.109, 0.724), (-0.086, -0.041, 0.724), 0.008, "eee0c7", IRON)
    with at(-0.094, -0.051, 0.72, -0.67):
        box(0, 0, 0, 0.014, 0.036, 0.012, "422732")
        box(0, -0.01, -0.009, 0.012, 0.014, 0.009, "e55938")
        box(0.014, 0.004, 0.006, 0.029, 0.003, 0.003, BRASS)
    for x, y in [(-0.398, -0.145), (0.013, -0.145)]:
        cyl(x, y, 0.69, 0.016, 0.019, BLACK, n=12)
        cyl(x, y, 0.701, 0.014, 0.004, BRASS, IRON, n=12)
        box(x, y + 0.007, 0.7035, 0.002, 0.009, 0.001, BLACK)
    cyl(-0.396, -0.113, 0.685, 0.0045, 0.006, "ff983b", LIT)


def guitar(x, y, z, yaw):
    # Solid-body instrument on a floor stand
    with at(x, y, z, yaw):
        for s in (-1, 1):
            tube((0, 0, 0.045), (s * 0.202, -0.127, 0.018), 0.015, BLACK, n=7)
            cyl(s * 0.202, -0.127, 0.012, 0.019, 0.023, "282231", n=8)
            tube((s * 0.087, 0.038, 0.061), (s * 0.087, -0.061, 0.061), 0.013, BLACK, n=6)
        tube((0, 0, 0.045), (0, 0.171, 0.014), 0.014, BLACK, n=6)
        tube((0, 0.041, 0.028), (0, 0.118, 0.459), 0.012, BLACK, n=6)
    # Keep the tilted stand pose on the object. In local coordinates the
    # strings run up +Z, so the same guitar can sit across DeepSeek's knees.
    instrument = section("Guitar", LIVING, (x, y, z + 0.011))
    instrument.rotation = (-0.157, -0.155, yaw)
    spec = PLAN["guitar"]
    bridge, length, gap, tail, nut = (spec[k] for k in ("bridge", "length", "gap", "tail", "nut"))
    with at(*instrument.pivot, scale=spec["scale"]):
        outline = [
            (0.058, 0.07, 0.05),
            (0.081, 0.141, 0.06),
            (0.15, 0.185, 0.061),
            (0.22, 0.173, 0.061),
            (0.29, 0.116, 0.054),
            (0.33, 0.124, 0.052),
            (0.38, 0.151, 0.048),
            (0.422, 0.148, 0.044),
            (0.466, 0.093, 0.038),
            (0.485, 0.031, 0.024),
        ]
        # Sunburst lacquer. A pale binding runs around the body.
        lacquer = [
            mix("832037", "ed6b3a", abs(sin(tau * j / 24)) ** 2 * sin(pi * i / (len(outline) - 1)) ** 0.5)
            for i in range(len(outline))
            for j in range(24)
        ]
        profile(0, 0, outline, lacquer, CERAMIC, n=24, power=0.61)
        for s in (-1, 1):
            for (z, w, d), (z1, w1, d1) in zip(outline, outline[1:]):
                tube((s * w * 0.97, -d * 0.5, z), (s * w1 * 0.97, -d1 * 0.5, z1), 0.003, "f9d897", n=4, cap=False)
        ball(0.033, -0.057, 0.256, 0.093, 0.014, 0.163, CREAM, n=14, m=9)
        box(0, -0.040, 0.682, 0.071, 0.033, 0.66, "b77949", WALNUT)
        box(0, -0.0585, 0.693, 0.065, 0.009, 0.655, "463039")
        # Fret positions follow the equal-tempered scale from the nut.
        for j in range(23):
            fret = bridge + length * 2 ** (-j / 12)
            box(0, -0.064, fret, 0.065, 0.002 if j else 0.005, 0.0027 if j else 0.009, "efe5d1")
            if j in (3, 5, 7, 9, 12, 15, 17, 19, 21):
                for offset in [-0.014, 0.014] if j == 12 else [0]:
                    tube((offset, -0.062, fret + 0.012), (offset, -0.0635, fret + 0.012), 0.005, CREAM, n=6)
        box(0, -0.068, bridge, 0.085, 0.014, 0.028, "e0c793", IRON)
        box(0, -0.075, bridge - 0.008, 0.073, 0.003, 0.008, BLACK, IRON)
        for j in range(3):
            box(0, -0.063, 0.194 + j * 0.076, 0.084, 0.017, 0.028, BLACK, IRON)
            for k in range(6):
                xj = gap * (k - 2.5)
                zj = 0.194 + j * 0.076
                tube((xj, -0.071, zj), (xj, -0.072, zj), 0.0026, "bcb398", IRON, n=4)
        for j in range(6):
            u = gap * (j - 2.5)
            tube(
                (u, -tail, bridge),
                (u, -nut, bridge + length),
                0.001 - 0.000076 * j,
                "f9eccb",
                IRON,
                n=4,
                cap=False,
            )
            px = 0.03 * (1 if j >= 3 else -1)
            pz = 1.035 + 0.047 * min(j, 5 - j)
            tube((px, -0.039, pz), (px, -0.061, pz), 0.008, BRASS, IRON, n=6)
            tube((u, -nut, bridge + length), (px, -0.06, pz), 0.0012, "c5bbc2", IRON, n=4, cap=False)
        box(0, -0.013, 1.077, 0.099, 0.055, 0.178, "d39056", OAK)
        for j in range(3):
            for s in [-1, 1]:
                box(s * 0.059, -0.021, 1.035 + 0.047 * j, 0.035, 0.02, 0.024, CREAM, IRON)
            h = 0.124 + 0.043 * j
            tube((0.103, -0.054, h), (0.103, -0.078, h), 0.015, BRASS, IRON, n=10)
            tube((0.103, -0.078, h), (0.103, -0.08, h), 0.011, CREAM, IRON, n=10)
