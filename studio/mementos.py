"""The people in this house leave little traces of an evening in progress."""

import math
from math import cos, pi, sin, sqrt, tau

from house import BASE, BRASS, STUDIO, TIMBER
from mesh import (
    CERAMIC,
    FLAT,
    IRON,
    LIT,
    PAPER,
    TEXTILE,
    WALNUT,
    arc,
    at,
    ball,
    beam,
    box,
    cyl,
    grid,
    pillow,
    section,
    stroke,
    tint,
    tube,
)
from props import BLACK, BLUE, CREAM, RED, art, greenery


def linens():
    # The comforter drapes across the bed and folds back on itself.
    def puff(x, y):
        u = x / 0.929
        edge = max(0, (abs(u) - 0.827) * 5.78)
        lift = 0.024 * cos(5.7 * x + y * 1.74) + 0.013 * sin(15 * x + 2.62 * y) + 0.011 * sin(13 * y + 11 * x)
        lift += 0.008 * sin(31 * x - 6 * y) * (0.25 + abs(u) * 0.75)
        crease = 0.019 * math.exp(-((u + 0.41 + 0.16 * y) ** 2) / 0.008)
        return lift - crease - 0.183 * edge**2.14

    rows = []
    colors = []
    depth = [(-1.174, 0.396), (-1.179, 0.478), (-1.154, 0.571), (-1.095, 0.609)]
    depth += [(-1.04 + i * 0.074, 0.622) for i in range(19)]
    depth += [
        (0.361, 0.613),
        (0.386, 0.642),
        (0.392, 0.671),
        (0.373, 0.693),
        (0.303, 0.704),
        (0.222, 0.697),
        (0.162, 0.686),
        (0.137, 0.683),
        (0.117, 0.686),
        (0.111, 0.684),
        (0.095, 0.669),
        (0.098, 0.646),
        (0.122, 0.628),
    ]
    for j, (y, z) in enumerate(depth):
        row = []
        for i in range(49):
            u = i / 24 - 1
            x = 0.929 * u
            edge = max(0, (abs(u) - 0.827) * 5.78)
            x -= 0.028 * edge**3 * u
            v = y + 0.031 * sin(3.41 * x) + 0.026 * cos(10 * x + y)
            lift = puff(x, v)
            row.append((x, v, z + lift))
            c = "7196ad" if j < 24 else "bcdada" if j not in (30, 31) else "faf0d7"
            colors.append(tint(c, 1.0 + lift * 1.64))
        rows.append(row)
    grid(rows, colors, TEXTILE, True)
    for i in (0, -1):
        stroke([row[i] for row in rows], 0.008, "8ab7ca", TEXTILE, n=4)
    # A small ochre throw, woven bands and tassels on the end.
    rows = []
    colors = []
    for j in range(19):
        row = []
        for i in range(55):
            u = i / 24 - 1.125
            x = (
                u * 0.929 - 0.028 * max(0, (abs(u) - 0.827) * 5.78) ** 3 * u
                if abs(u) < 1
                else math.copysign(0.928 + 0.008 * (abs(u) - 1), u)
            )
            y = -0.816 + 0.026 * j + 0.052 * x + 0.034 * cos(4 * x)
            drop = max(0, abs(u) - 1) * 0.853
            z = 0.646 + puff(x, y) + 0.003 * cos(35 * x + j * 0.1)
            row.append((x, y, z - drop + 0.003 * cos(2.6 * j)))
            colors.append(
                {
                    0: "916360",
                    1: "fed17a",
                    3: "fff4cc",
                    4: "fff4cc",
                    6: "bc744d",
                    12: "bc744d",
                    14: "fff4cc",
                    15: "fff4cc",
                    17: "fed17a",
                    18: "916360",
                }.get(j, "e7a04f")
            )
        rows.append(row)
    grid(rows, colors, TEXTILE)
    for j, row in enumerate(rows):
        for side in (-1, 1):
            x, y, z = row[0 if side < 0 else -1]
            tube(
                (x, y, z),
                (x + 0.018 * side, y + 0.007 * sin(j * 2), z - 0.104 + 0.012 * sin(j)),
                0.007,
                "f5c38a",
                TEXTILE,
                n=4,
                cap=False,
            )


def plush():
    # An embroidered whale. Its twin goes everywhere as the character's purse.
    ball(0, 0, 0, 0.203, 0.159, 0.146, "30779d", TEXTILE, n=24, m=13, power=0.812)
    ball(0, -0.016, -0.055, 0.188, 0.154, 0.101, CREAM, TEXTILE, n=24, m=10)
    for s in (-1, 1):
        with at(0.205 * s, -0.039, -0.04, roll=s * 0.42):
            ball(0, 0, 0, 0.083, 0.054, 0.026, "4c90a5", TEXTILE, n=10, m=5)
        ball(0.089 * s, -0.153, 0.002, 0.012, 0.011, 0.016, BLACK, TEXTILE, n=8, m=5)
        ball(0.086 * s, -0.162, 0.007, 0.005, 0.004, 0.005, CREAM, PAPER, n=5, m=3)
        ball(0.114 * s, -0.141, -0.024, 0.021, 0.01, 0.008, "ee9084", TEXTILE, n=8, m=4)
        with at(0.041 * s, 0.162, 0.067, roll=-0.53 * s):
            ball(0, 0, 0, 0.064, 0.042, 0.026, "407baf", TEXTILE, n=9, m=5)
    arc((0, -0.17, 0.003), (0.033, 0, 0), (0, 0, 0.018), 0.003, BLACK, TEXTILE, pi, tau, 9)
    for j in range(4):
        ball(0.022 * j - 0.034, -0.095, 0.127 + 0.007 * sin(j), 0.009, 0.009, 0.006, "9fdbcb", TEXTILE, n=6, m=3)


def desk():
    # A compact two octave MIDI keyboard under the monitor.
    with at(-0.057, -0.164, 0.799):
        pillow(0, 0, 0, 0.616, 0.226, 0.051, "3e4153", IRON)
        box(0, 0, 0.021, 0.581, 0.176, 0.022, BLACK)
        for i in range(15):
            x = -0.228 + i * 0.035
            box(x, -0.021, 0.036, 0.033, 0.133, 0.012, CREAM, CERAMIC)
            if i % 7 not in (2, 6) and i != 14:
                box(x + 0.017, 0.004, 0.048, 0.019, 0.081, 0.014, BLACK)
        for i in range(5):
            cyl(-0.24 + i * 0.038, 0.078, 0.035, 0.01, 0.024, BRASS if i == 1 else BLACK, n=7)
        for i in range(3):
            box(
                0.201 + i * 0.028,
                0.074,
                0.037,
                0.02,
                0.019,
                0.012,
                "7dd8db" if i else RED,
                LIT if not i else FLAT,
            )
    with at(-0.624, -0.009, 0.775, 0.17):
        box(0, 0, 0.004, 0.32, 0.255, 0.009, "b47242", PAPER)
        for s in (-1, 1):
            with at(0.075 * s, 0, 0.014, roll=-0.067 * s):
                box(0, 0, 0, 0.146, 0.24, 0.012, "f2dfad", PAPER)
                for i in range(3):
                    for j in range(5):
                        box(0, -0.086 + i * 0.066 + j * 0.008, 0.007, 0.12, 0.001, 0.001, "79737a", PAPER)
                    for j in range(4):
                        cyl(
                            0.026 * j - 0.044,
                            -0.086 + i * 0.066 + 0.004 * ((i * 2 + j) % 6),
                            0.009,
                            0.004,
                            0.002,
                            BLACK,
                            n=5,
                        )
        tube((0.104, -0.116, 0.031), (0.165, 0.061, 0.027), 0.006, RED, n=6)
    # A pair of headphones on the upright stand.
    with at(0.666, 0.149, 0.774, -0.223):
        cyl(0, 0, 0.01, 0.091, 0.02, BASE, IRON)
        cyl(0, 0, 0.144, 0.012, 0.274, TIMBER, IRON)
        tube((0, 0, 0.262), (0, -0.109, 0.262), 0.014, TIMBER, IRON)
        arc((0, -0.08, 0.163), (0.115, 0, 0), (0, 0, 0.123), 0.017, BLACK, TEXTILE, -0.135, pi + 0.135, 18, n=7)
        for s in (-1, 1):
            ball(s * 0.095, -0.079, 0.124, 0.034, 0.053, 0.063, "364564", TEXTILE, n=9, m=6)
            ball(s * 0.117, -0.079, 0.124, 0.023, 0.042, 0.05, BRASS, IRON, n=9, m=5)
    # Short tension cords and little clipped postcards.
    stroke(
        [(-0.917, 0.238, 2.518), (-0.355, 0.238, 2.426), (0.355, 0.238, 2.426), (0.914, 0.238, 2.518)],
        0.004,
        BASE,
        n=4,
    )
    for i in (-1, 1):
        tube((i * 0.916, 0.238, 2.518), (i * 0.916, 0.396, 2.518), 0.011, BRASS, n=6)
        with at(0.355 * i, 0.231, 2.284, roll=i * 0.056):
            art(1 if i > 0 else 2, 0, 0, 0, 0.226, 0.232, framed=True)
            box(0, -0.021, 0.142, 0.031, 0.026, 0.068, BRASS)
    greenery(-0.768, 0.18, 0.774, 0.293, BLUE)


def morning():
    section("Studio | The little blue whale", STUDIO)
    with at(-1.873, 0.384, 0.812, -0.128, pitch=0.16, roll=-0.14):
        plush()
    section("Studio | Nightstand", STUDIO)
    with at(-2.549, 0.86, 0.63, -0.48):
        tube((0, 0.014, 0.105), (0, -0.047, 0.105), 0.092, BLUE, CERAMIC, n=20)
        tube((0, -0.047, 0.105), (0, -0.052, 0.105), 0.079, CREAM, PAPER, n=20)
        for s in (-1, 1):
            ball(0.054 * s, 0, 0.196, 0.035, 0.032, 0.024, BRASS, IRON, n=7, m=4)
            tube((0.035 * s, 0, 0.033), (0.056 * s, -0.004, 0.003), 0.009, BRASS, n=5)
        beam((0, -0.054, 0.105), (-0.038, -0.054, 0.121), 0.005, BLACK)
        beam((0, -0.056, 0.105), (0.03, -0.056, 0.15), 0.004, RED)
    with at(-0.066, 1.315, 1.318, -0.08):
        # A monthly calendar, with the day of the seaside visit marked in ink.
        box(0, 0, 0, 0.367, 0.036, 0.561, BASE)
        box(0, -0.021, 0, 0.346, 0.013, 0.542, CREAM, PAPER)
        art(13, 0, -0.023, 0.13, 0.32, 0.252)
        for j in range(5):
            for i in range(7):
                if 7 * j + i < 2 or 7 * j + i > 32:
                    continue
                x = 0.044 * (i - 3)
                h = -0.043 - 0.047 * j
                box(x, -0.031, h, 0.016, 0.002, 0.012, RED if i in (0, 6) else BLUE)
                if (i, j) == (3, 2):
                    arc((x, -0.035, h), (0.021, 0, 0), (0, 0, 0.021), 0.003, RED, steps=10, n=4)
    section("Studio | Lantern", STUDIO)
    with at(2.177, -0.64, 2.168):
        cyl(0, 0, 0.312, 0.005, 0.54, BLACK)
        ball(0, 0, 0.147, 0.202, 0.202, 0.168, "ffcf91", LIT, n=18, m=9, power=0.8)
        for j in range(9):
            z = 0.144 + 0.036 * (j - 4)
            arc(
                (0, 0, z),
                (0.205 * sqrt(1 - ((z - 0.144) / 0.19) ** 2), 0, 0),
                (0, 0.205 * sqrt(1 - ((z - 0.144) / 0.19) ** 2), 0),
                0.004,
                "df9d5d",
                TEXTILE,
                steps=16,
                n=4,
            )
        for z in [-0.001, 0.298]:
            cyl(0, 0, z, 0.103, 0.029, BASE, WALNUT, n=12)
