"""DeepSeek's layered knit, skirt, hands, bag and jewellery. Pivots are in rest space."""

from math import asin, cos, exp, pi, sin, tau

import hand
from face import (
    AQUA,
    BODY,
    CLOTH,
    CLOTHES,
    GEM,
    GOLD,
    HONEY,
    INK,
    JEWEL,
    LIGHT,
    NAVY,
    PEACH,
    SKIN,
)
from mesh import (
    V,
    arc,
    at,
    ball,
    beam,
    box,
    grid,
    lerp,
    mesh,
    mix,
    profile,
    section,
    signed,
    smooth_points,
    stroke,
    tint,
    tube,
)

CREAM = COTTON = "fff0d5"
FOLD = "e6c7b9"
RIB = "f1d6bd"
SALT = "faf8e8"
SEA = "276080"
TIDE = "1a2546"
DEEP = "10182e"
TEAL = "32a8b4"
LEATHER = "623e3b"
KNIT_SHADOW = "b29db0"


def pullover(levels):
    """Raise a button placket and paired ribs directly on the knitted surface."""
    # More stations along the front edge so the trim survives close-ups.
    edge = [
        0.07,
        0.084,
        0.09,
        0.105,
        0.123,
        0.16,
        0.213,
        0.29,
        0.30,
        0.325,
        0.347,
        0.381,
        0.412,
        0.442,
        0.469,
        0.49,
        0.511,
        0.58,
        0.65,
        0.719,
        0.78,
        0.844,
        0.902,
        0.954,
        0.987,
        1,
    ]
    angles = [asin(x) for x in [-u for u in edge[::-1]] + [0] + edge] + [
        pi / 2 + pi * j / 23 for j in range(1, 23)
    ]
    rows, colors = [], []
    for z, w, d, dy, shadow in levels:
        row = []
        for a in angles:
            u, v = sin(a), cos(a)
            q = abs(u)
            ridge = 0.0
            crease = 0.0
            if v > 0:
                if q < 0.1:
                    ridge = 0.0038
                if 0.089 < q < 0.12:
                    crease = 0.43
                if 0.305 < q < 0.49:
                    ridge = 0.0025 * cos((q - 0.325) * 44)
                    crease = 0.2 - 0.18 * cos((q - 0.325) * 44)
                if 0.289 < q < 0.306 or 0.485 < q < 0.502:
                    crease = 0.41
            # Light lost under the collar and near the armholes.
            shade = shadow + 0.34 * q**4 + 0.081 * sin(16 * a + 0.73) * (q**2)
            if v > 0:
                shade += 0.23 * exp(-(((z - 1.267 - q * 0.093) / 0.038) ** 2))
            taper = max(0, min(1, (z - 1.046) / 0.019, (1.36 - z) / 0.064))
            row.append((w * u, dy - d * v - ridge * taper, z))
            colors.append(mix(COTTON, KNIT_SHADOW, min(0.96, shade + crease * taper)))
        rows.append(row)
    grid(rows, colors, CLOTHES, True, True)


def sleeve(s, levels):
    """Sloped fabric folds. Centres and radii are specified in millimetres."""
    rows, colors = [], []
    for z, cx, cy, w, d, tilt, shade in levels:
        row = []
        for i in range(28):
            a = tau * i / 28
            x, y = cos(a), sin(a)
            fold = sin(3 * a + 0.018 * z) + 0.49 * cos(5 * a - 0.027 * z)
            along = 0.68 * sin(a + 0.15 * s) + 0.38 * cos(a * 2 + 0.34)
            dz = along * tilt
            r = min(2.8, abs(tilt) * 0.24) * fold
            row.append((s * (cx + (w + r) * x) * 0.001, (cy + (d + r) * y) * 0.001, (z + dz) * 0.001))
            # A recessed inner arm, cool on the shadow side and warm at the edge.
            dark = shade + 0.37 * max(0, -x) ** 2 - 0.04 * fold + 0.135 * max(0, y)
            colors.append(mix(COTTON, KNIT_SHADOW, max(0, min(0.98, dark))))
        rows.append(row)
    grid(rows, colors, CLOTHES, True, True, flip=s < 0)
    for i in (0, -1):
        face = tuple(range(28))
        if (i == 0) == (s > 0):
            face = face[::-1]
        mesh(rows[i], [face], FOLD, CLOTHES)


def stripe(x, y, z, w, d, h, color, flag=CLOTHES):
    profile(x, y, [(z - h / 2, w, d), (z + h / 2, w, d)], color, flag, n=32, cap=False)


def knit():
    section("Neck", BODY)
    profile(
        0,
        0,
        [
            (1.313, 0.08, 0.049),
            (1.376, 0.052, 0.046),
            (1.403, 0.047, 0.045),
            (1.447, 0.046, 0.044),
            (1.515, 0.051, 0.051),
        ],
        PEACH,
        SKIN,
        32,
    )
    section("Waist", CLOTH, (0, 0, 0.998), "Spine")
    pullover(
        [
            (0.914, 0.175, 0.124, 0, 0.5),
            (0.961, 0.174, 0.115, 0, 0.27),
            (1.032, 0.15, 0.109, 0, 0.26),
            (1.043, 0.154, 0.111, 0, 0.07),
            (1.054, 0.152, 0.109, 0, 0.1),
            (1.062, 0.149, 0.107, 0, 0.31),
            (1.082, 0.154, 0.107, 0, 0.06),
            (1.121, 0.151, 0.108, 0, 0.12),
            (1.166, 0.157, 0.104, 0, 0.24),
            (1.211, 0.164, 0.107, 0, 0.24),
        ]
    )
    section("Knit", CLOTH, (0, 0, 1.176), "Chest")
    pullover(
        [
            (1.119, 0.149, 0.107, 0, 0.12),
            (1.149, 0.159, 0.114, 0, 0.116),
            (1.194, 0.174, 0.123, -0.013, 0.029),
            (1.232, 0.18, 0.124, -0.018, 0.03),
            (1.256, 0.181, 0.119, -0.014, 0.075),
            (1.279, 0.181, 0.112, -0.009, 0.07),
            (1.304, 0.188, 0.105, -0.005, 0.119),
            (1.329, 0.192, 0.09, 0, 0.19),
            (1.348, 0.183, 0.081, 0, 0.28),
            (1.362, 0.156, 0.072, 0, 0.35),
            (1.377, 0.088, 0.067, 0, 0.42),
        ]
    )
    for i, (y, z) in enumerate([(-0.139, 1.207), (-0.125, 1.162), (-0.109, 1.117), (-0.108, 1.072)]):
        if i == 2:
            section("Waist", CLOTH)
        tube((0, y + 0.006, z), (0, y - 0.010, z), 0.0084, HONEY, GOLD, n=14)
        ball(0, y - 0.010, z, 0.0062, 0.0023, 0.0062, "ffecad", GOLD, n=8, m=4)
        for x in [-0.0023, 0.0023]:
            ball(x, y - 0.0124, z, 0.0009, 0.0006, 0.0009, LEATHER, CLOTHES, n=5, m=3)
    section("Collar", CLOTH, (0, 0, 1.176), "Chest")
    # A folded sailor collar, bound in two colours.
    for s in [-1, 1]:
        rows = []
        points = [
            [
                (0.048, 0.074, 1.376),
                (0.076, 0.002, 1.386),
                (0.051, -0.085, 1.364),
                (0.040, -0.102, 1.331),
                (0.01, -0.133, 1.274),
            ],
            [
                (0.175, 0.065, 1.363),
                (0.181, -0.029, 1.372),
                (0.149, -0.105, 1.319),
                (0.098, -0.133, 1.285),
                (0.019, -0.155, 1.233),
            ],
        ]
        a, b = [list(smooth_points(path, 6)) for path in points]
        for p, q in zip(a, b):
            row = []
            for t in (0, 0.418, 0.537, 0.544, 0.586, 0.592, 0.689, 0.695, 0.832, 0.839, 0.964, 1):
                v = lerp(p, q, t)
                v.x *= s
                v.y -= 0.009 * sin(pi * t)
                v.z += 0.009 * sin(pi * t)
                row.append(v)
            rows.append(row)
        grid(
            rows,
            [
                c
                for row in rows
                for c in [TIDE, SEA, NAVY, HONEY, HONEY, TIDE, NAVY, SALT, SALT, NAVY, NAVY, DEEP]
            ],
            CLOTHES,
            True,
            flip=s > 0,
        )
        for index in (0, -1):
            stroke([row[index] for row in rows], 0.002, TIDE, CLOTHES, n=4)
        # Ribbon ends
        rows = []
        dyes = []
        for t in (0, 0.12, 0.22, 0.34, 0.46, 0.55, 0.67, 0.78, 0.842, 0.86, 0.893, 0.915, 0.935, 1.0):
            row = []
            for u, c in zip(
                (-1, -0.88, -0.82, -0.731, -0.676, 0, 0.45, 0.8, 1),
                ("13738c", TEAL, "a2f7df", "a2f7df", TEAL, "5dcad2", "269eab", "156789", "143758"),
            ):
                wave = 0.012 * abs(u) * t**7
                row.append(
                    V(
                        (
                            ((0.017 + 0.034 * t) + u * 0.019) * s,
                            -0.157 + 0.022 * t * t - 0.007 * cos(u * pi),
                            1.259 - 0.109 * t + 0.009 * u * t - wave,
                        )
                    )
                )
                dyes.append(HONEY if 0.859 < t < 0.9 else tint(c, 0.59 + 0.47 * min(1, t * 2.9)))
            rows.append(row)
        grid(rows, dyes, CLOTHES, flip=s > 0)
    # Drape the flap over the curved back. Its top edge meets the two sailor lapels.
    rows = []
    dyes = []
    for z, depth, c in [
        (1.189, 0.128, NAVY),
        (1.197, 0.128, NAVY),
        (1.198, 0.128, SALT),
        (1.203, 0.128, SALT),
        (1.204, 0.128, NAVY),
        (1.211, 0.128, NAVY),
        (1.212, 0.128, SALT),
        (1.217, 0.128, SALT),
        (1.218, 0.128, NAVY),
        (1.246, 0.124, NAVY),
        (1.298, 0.116, SEA),
        (1.342, 0.102, NAVY),
        (1.368, 0.087, NAVY),
        (1.376, 0.079, NAVY),
    ]:
        row = []
        for i in range(27):
            u = i / 13 - 1
            x = u * (0.171 + 0.134 * (z - 1.189))
            y = depth * (1 - 0.267 * u * u) + 0.002 * cos(11 * u)
            row.append((x, y, z + 0.004 * cos(5 * u)))
            dyes.append(tint(c, 1 + 0.121 * sin(u * 11)))
        rows.append(row)
    grid(rows, dyes, CLOTHES, True, flip=True)
    for i in (0, -1):
        stroke([r[i] for r in rows], 0.0023, TIDE, CLOTHES, n=5)
    for s in [-1, 1]:
        # Gold tail stitched on the back of the collar.
        pts = [
            (0, 0.128, 1.244),
            (0.004 * s, 0.128, 1.264),
            (0.033 * s, 0.126, 1.274),
            (0.021 * s, 0.128, 1.257),
            (0.009 * s, 0.128, 1.254),
        ]
        mesh(pts, [tuple(range(5)) if s > 0 else tuple(reversed(range(5)))], HONEY, GOLD)
    ball(0, -0.146, 1.262, 0.028, 0.02, 0.025, TEAL, CLOTHES, n=16)
    tube((0, -0.157, 1.268), (0, -0.174, 1.268), 0.0194, HONEY, GOLD, n=20)
    ball(0, -0.175, 1.268, 0.0154, 0.0076, 0.0154, "1c7890", GEM, n=18)
    ball(-0.008, -0.182, 1.277, 0.0021, 0.001, 0.0021, SALT, LIGHT, n=8, m=4)
    # Two enamel fins in front of a blue cabochon. The same mark is sewn on the back.
    for s in [-1, 1]:
        pts = [
            (0, -0.1833, 1.259),
            (0.0016 * s, -0.1833, 1.266),
            (0.0076 * s, -0.1833, 1.2685),
            (0.0113 * s, -0.1833, 1.274),
            (0.0045 * s, -0.1833, 1.273),
            (0, -0.1833, 1.269),
        ]
        mesh(pts, [(0, 1, 5), (1, 2, 4, 5), (2, 3, 4)], "ffe1a4", GOLD)
    # A ribbed funnel neck overlaps the collar and shades the neck seam.
    profile(
        0,
        0,
        [
            (1.352, 0.063, 0.052),
            (1.368, 0.069, 0.059),
            (1.379, 0.076, 0.068),
            (1.399, 0.068, 0.061),
            (1.402, 0.064, 0.059),
            (1.402, 0.049, 0.046),
            (1.37, 0.05, 0.047),
        ],
        RIB,
        CLOTHES,
        42,
        cap=False,
    )
    for i in range(45):
        a = i * tau / 45
        tube(
            (0.075 * cos(a), 0.067 * sin(a), 1.38),
            (0.068 * cos(a), 0.061 * sin(a), 1.399),
            0.0016,
            "fae4c6",
            CLOTHES,
            n=4,
            cap=False,
        )
    stripe(0, 0, 1.382, 0.076, 0.068, 0.003, CREAM)
    stripe(0, 0, 1.398, 0.069, 0.062, 0.0028, SALT)
    section("Hem", CLOTH, (0, 0, 0.998), "Spine")
    ribbing = [
        (0.974, 0.166, 0.112, FOLD),
        (0.988, 0.181, 0.121, RIB),
        (1.016, 0.17, 0.119, "d6b5a5"),
        (1.038, 0.162, 0.116, RIB),
        (1.052, 0.158, 0.116, RIB),
        (1.054, 0.158, 0.116, CREAM),
        (1.058, 0.158, 0.116, CREAM),
        (1.059, 0.153, 0.106, FOLD),
    ]
    profile(
        0,
        0,
        [(z, w, d) for z, w, d, c in ribbing],
        [tint(c, [0.887, 0.98, 1.064, 0.928][i % 4]) for z, w, d, c in ribbing for i in range(116)],
        CLOTHES,
        116,
    )
    stripe(0, 0, 0.999, 0.183, 0.126, 0.027, NAVY)
    stripe(0, 0, 0.996, 0.184, 0.128, 0.004, HONEY)
    box(0, -0.127, 0.998, 0.053, 0.009, 0.039, HONEY, GOLD)
    box(0, -0.134, 0.998, 0.039, 0.007, 0.026, NAVY)
    box(0.006, -0.139, 0.998, 0.023, 0.004, 0.004, HONEY, GOLD)


def skirt():
    pleats = section("Skirt", CLOTH, (0, 0, 0.918), "Hips")
    # Paired knife pleats. Keep the fabric between the knees when walking.
    rows = []
    colors = []
    for z, w, d, f, c in [
        (0.611, 0.267, 0.216, 0.019, DEEP),
        (0.619, 0.272, 0.22, 0.018, TEAL),
        (0.625, 0.271, 0.219, 0.018, TIDE),
        (0.634, 0.268, 0.215, 0.018, HONEY),
        (0.64, 0.268, 0.215, 0.018, NAVY),
        (0.65, 0.267, 0.214, 0.018, NAVY),
        (0.729, 0.249, 0.192, 0.014, "284b72"),
        (0.842, 0.212, 0.157, 0.011, NAVY),
        (0.924, 0.196, 0.14, 0.009, "1f344f"),
        (0.969, 0.187, 0.128, 0.006, NAVY),
        (0.988, 0.181, 0.121, 0.004, TIDE),
        (1.007, 0.155, 0.109, 0.003, TIDE),
    ]:
        row = []
        for i in range(120):
            a = i * tau / 120 + 0.16 * (1 - z)
            offset = [-1, -0.62, 0.37, 0.38, 0.28][i % 5]
            r = f * offset
            row.append(((w + r) * sin(a), -(d + r) * cos(a), z + f * 0.281 * sin(a * 6)))
            colors.append(tint(c, [0.62, 0.76, 1.22, 1.08, 0.93][i % 5]))
        rows.append(row)
    base = grid(rows, colors, CLOTHES, False, True)
    # Sitting pose. Each station preserves the coloured hem and levels the
    # folds over both thighs. The back tucks into the cushion at the hips.
    seat = pleats.keys.setdefault("sit", {})
    stations = [
        (0.501, 0.142, 0.76, 0.802),
        (0.503, 0.142, 0.771, 0.804),
        (0.504, 0.141, 0.779, 0.806),
        (0.505, 0.141, 0.791, 0.808),
        (0.503, 0.141, 0.803, 0.811),
        (0.497, 0.14, 0.845, 0.815),
        (0.411, 0.139, 0.916, 0.822),
        (0.282, 0.141, 0.959, 0.85),
        (0.186, 0.141, 0.973, 0.924),
    ]
    for j, (front, back, top, bottom) in enumerate(stations):
        for i in range(120):
            a = i * tau / 120 + 0.16 * (1 - rows[j][i][2])
            pleat = [-1, -0.62, 0.37, 0.38, 0.28][i % 5]
            v = signed(cos(a), 0.36) * 0.5 + 0.5
            x = (0.209 + 0.029 * (1 - j / 8) + 0.007 * pleat) * signed(sin(a), 0.566)
            y = back - (front + back) * v - 0.004 * pleat * cos(a)
            z = bottom + (top - bottom) * v + 0.007 * pleat * v + 0.006 * sin(4 * a) * v
            seat[base + 120 * j + i] = V((x, y, z))
    # Little cross-body whale bag with two fins and an embroidered belly.
    section("Bag", JEWEL, (0.146, -0.105, 0.975), "Hips")
    with at(0.149, -0.169, 0.854, 0.295, roll=0.13):
        for s in [-1, 1]:
            tube((0.061 * s, 0, 0.021), (-0.018, 0.086, 0.146), 0.006, LEATHER, CLOTHES, n=8)
        arc((-0.014, 0.064, 0.131), (0.013, 0, 0), (0, 0, 0.013), 0.0026, HONEY, GOLD, steps=10)
        ball(0, 0, 0, 0.095, 0.05, 0.073, "32719d", CLOTHES, n=18, m=11, power=0.828)
        ball(0, -0.009, -0.031, 0.083, 0.045, 0.044, CREAM, CLOTHES, n=18)
        for s in [-1, 1]:
            ball(s * 0.047, -0.046, 0.005, 0.006, 0.003, 0.009, DEEP, INK)
            ball(s * 0.045, -0.049, 0.009, 0.002, 0.0016, 0.003, SALT, LIGHT, n=6, m=4)
            ball(s * 0.061, -0.047, -0.006, 0.008, 0.002, 0.003, "ee9c89", INK, n=8, m=5)
            with at(s * 0.094, 0, -0.014, roll=s * 0.644):
                ball(0, 0, 0, 0.027, 0.011, 0.01, "265579", CLOTHES)
        arc((0, -0.053, 0.003), (0.019, 0, 0), (0, 0, 0.013), 0.0018, DEEP, INK, pi, 2 * pi, 10)
        for i in range(3):
            ball(
                0.003 + i * 0.014,
                -0.032,
                0.051 + 0.009 * sin(i * 1.2),
                0.005,
                0.004,
                0.005,
                AQUA,
                CLOTHES,
                n=7,
                m=4,
            )


def embroidery():
    """Round dusk badge sewn onto the left sleeve, following its cylinder."""

    def project(x, y, extra=0.0):
        a = -0.911 + x / 0.071
        return V(
            (
                0.206 - 0.162 * y + (0.073 + extra) * cos(a),
                0.005 - 0.077 * y + (0.076 + extra) * sin(a),
                1.209 + y,
            )
        )

    def disc(r, fill, extra):
        ring = [project(r * cos(tau * i / 32), r * sin(tau * i / 32), extra) for i in range(32)]
        mesh(
            [project(0, 0, extra), *ring], [(0, i + 1, (i + 1) % 32 + 1) for i in range(32)], fill, CLOTHES, True
        )

    disc(0.042, NAVY, 0)
    disc(0.038, HONEY, 0.0007)
    disc(0.036, TIDE, 0.0013)
    disc(0.031, "194068", 0.002)
    # Partial sun above a pair of wave crests.
    for i in range(2):
        points = [
            project(0.025 * (j / 10 - 1), -0.004 - 0.008 * i + 0.0032 * sin(0.51 * j + 1.4 * i), 0.005)
            for j in range(21)
        ]
        stroke(points, 0.0016, [SALT, AQUA][i], CLOTHES, 4)
    sun = [project(0.011 * cos(pi * j / 12), 0.003 + 0.011 * sin(pi * j / 12), 0.0055) for j in range(13)]
    mesh(sun, [tuple(range(13))], HONEY, GOLD)
    for x, y in [(-0.019, 0.009), (0.015, 0.018)]:
        k = 0.004
        mesh(
            [
                project(x, y + k * 1.2, 0.005),
                project(x - k * 0.65, y, 0.005),
                project(x, y - k * 1.2, 0.005),
                project(x + k * 0.65, y, 0.005),
            ],
            [(0, 1, 2, 3)],
            SALT,
            LIGHT,
        )


def arm(s):
    name = "R" if s > 0 else "L"
    x = 0.179 * s
    shoulder = section("Upper" + name, BODY, (x, 0, 1.33), "Chest")
    sleeve(
        s,
        [
            (983, 223, 0, 14, 14, 0, 0.17),
            (989, 223, 0, 31, 31, 0, 0.16),
            (998, 223, 0, 45, 45, 0, 0.14),
            (1014, 223, 0, 60, 60, 0, 0.11),
            (1032, 223, 0, 69, 69, 0, 0.09),
            (1056, 223, 1, 72, 72, -1, 0.1),
            (1073, 222, 8, 75, 78, -9, 0.26),
            (1089, 220, 8, 70, 72, -12, 0.54),
            (1096, 219, 9, 74, 75, -11, 0.22),
            (1107, 219, 10, 77, 77, -8, 0.01),
            (1127, 217, 10, 73, 74, 3, 0.09),
            (1144, 214, 9, 71, 72, 10, 0.22),
            (1152, 213, 8, 73, 73, 10, 0.02),
            (1196, 208, 6, 71, 72, 1, 0.04),
            (1263, 197, 1, 67, 70, 2, 0.036),
            (1311, 191, 0, 64, 69, 1, 0.117),
            (1340, 182, 0, 57, 59, 1, 0.038),
            (1355, 171, 0, 39, 44, 0, 0.01),
            (1360, 164, 0, 17, 21, 0, 0.13),
        ],
    )
    if s > 0:
        embroidery()
    # The wool folds under the collar when an elbow comes forward.
    fold = shoulder.keys.setdefault("lift", {})
    for i, v in enumerate(shoulder.verts):
        inner = max(0, min(1, (0.232 - s * v.x) / 0.047))
        top = max(0, min(1, (v.z - 1.211) / 0.088))
        forward = max(0, min(1, (0.018 - v.y) / 0.052))
        fold[i] = v + V((0.008 * s, 0.033, -0.006)) * inner * top * forward
    section("Lower" + name, BODY, (0.223 * s, 0, 1.054), "Upper" + name)
    sleeve(
        s,
        [
            (804, 253, -61, 45, 47, 0, 0.66),
            (833, 251, -56, 54, 59, 0, 0.66),
            (842, 254, -53, 64, 67, 2, 0.56),
            (853, 255, -51, 73, 73, 4, 0.21),
            (862, 252, -50, 74, 72, 6, 0.01),
            (874, 249, -54, 66, 68, 8, 0.33),
            (880, 248, -54, 65, 66, 8, 0.67),
            (887, 248, -51, 73, 73, 8, 0.19),
            (898, 247, -49, 77, 78, 7, 0.007),
            (911, 246, -48, 75, 74, 4, 0.012),
            (927, 245, -45, 70, 71, -6, 0.18),
            (936, 245, -44, 70, 68, -10, 0.38),
            (947, 244, -42, 72, 71, -9, 0.08),
            (996, 235, -22, 77, 75, -2, 0.051),
            (1034, 228, -6, 78, 78, -1, 0.072),
            (1054, 223, 0, 77, 77, 0, 0.096),
            (1075, 223, 0, 74, 74, 0, 0.099),
            (1094, 223, 0, 66, 66, 0, 0.11),
            (1111, 223, 0, 52, 52, 0, 0.126),
            (1123, 223, 0, 34, 34, 0, 0.14),
            (1129, 223, 0, 16, 16, 0, 0.147),
        ],
    )
    # Keep the stripes in the very same surface as the cuff in close-up.
    rings = [
        (0.772, NAVY),
        (0.787, NAVY),
        (0.788, CREAM),
        (0.7925, CREAM),
        (0.7935, NAVY),
        (0.798, NAVY),
        (0.799, CREAM),
        (0.8035, CREAM),
        (0.8045, NAVY),
        (0.831, NAVY),
        (0.832, HONEY),
        (0.836, HONEY),
        (0.837, NAVY),
        (0.844, NAVY),
    ]
    profile(
        0.254 * s,
        -0.061,
        [(0.8, 0.031, 0.035), (0.779, 0.033, 0.037), (0.772, 0.044, 0.049)]
        + [(z, 0.049 + 0.214 * (z - 0.772), 0.053 + 0.241 * (z - 0.772)) for z, _ in rings],
        [
            tint(color, 1 + 0.116 * sin(tau * i / 9))
            for color in [DEEP, DEEP, TIDE] + [c for _, c in rings]
            for i in range(36)
        ],
        CLOTHES,
        36,
        cap=False,
    )
    hand.build(s, name)


def leg(s):
    side = "R" if s > 0 else "L"
    section("Thigh" + side, BODY, (s * 0.094, 0, 0.889), "Hips")
    profile(
        s * 0.094,
        0,
        [
            (0.433, 0.046, 0.057),
            (0.48, 0.052, 0.062),
            (0.526, 0.056, 0.059),
            (0.612, 0.068, 0.073),
            (0.769, 0.082, 0.088),
            (0.891, 0.081, 0.089),
        ],
        "37304a",
        CLOTHES,
        n=20,
    )
    section("Calf" + side, BODY, (s * 0.094, 0, 0.461), "Thigh" + side)
    profile(
        s * 0.094,
        0,
        [
            (0.069, 0.038, 0.049),
            (0.139, 0.036, 0.041),
            (0.231, 0.046, 0.05, 0, 0.009),
            (0.339, 0.057, 0.064, 0, 0.016),
            (0.385, 0.056, 0.061, 0, 0.011),
            (0.449, 0.05, 0.059),
            (0.493, 0.045, 0.053),
        ],
        "393750",
        CLOTHES,
        20,
    )
    section("Shoe" + side, BODY, (0.094 * s, 0, 0.083), "Calf" + side)
    with at(0.094 * s, 0, 0, 0.088 * s):
        profile(
            0,
            -0.053,
            [(0.003, 0.057, 0.121), (0.012, 0.061, 0.127), (0.042, 0.061, 0.127)],
            "302535",
            CLOTHES,
            n=22,
            power=0.701,
        )
        profile(
            0,
            -0.053,
            [
                (0.032, 0.059, 0.126),
                (0.061, 0.058, 0.123),
                (0.082, 0.052, 0.117),
                (0.124, 0.046, 0.062, 0, 0.045),
            ],
            LEATHER,
            CLOTHES,
            n=22,
            power=0.742,
        )
        # Raised leather apron and a brass bit along the instep.
        row = []
        for i in range(29):
            t = i / 28 * pi
            row.append(
                (0.045 * signed(cos(t), 0.72), -0.085 - 0.077 * signed(sin(t), 0.73), 0.106 - 0.021 * sin(t))
            )
        stroke(row, 0.0027, "9b7060", CLOTHES, 5)
        beam((-0.053, -0.112, 0.102), (0.053, -0.112, 0.102), 0.009, "835345", CLOTHES, 0.027)
        for sign in [-1, 1]:
            arc((0.023 * sign, -0.119, 0.112), (0.008, 0, 0), (0, 0.006, 0.004), 0.0025, HONEY, GOLD, steps=10)
        beam((-0.019, -0.119, 0.112), (0.019, -0.119, 0.112), 0.0047, HONEY, GOLD)
        stripe(0, -0.053, 0.036, 0.062, 0.129, 0.004, "744939")
        for j in range(3):
            stripe(0, 0.002, 0.131 + 0.023 * j, 0.049, 0.054, 0.022, CREAM)
        stripe(0, 0.002, 0.181, 0.05, 0.055, 0.003, TEAL)
        stripe(0, 0.002, 0.187, 0.05, 0.055, 0.004, NAVY)


def build():
    knit()
    skirt()
    for s in [-1, 1]:
        arm(s)
        leg(s)
