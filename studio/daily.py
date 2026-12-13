"""Details along the route home. Storeys and the walkable layout stay unchanged."""

from math import cos, pi, sin, tau

from house import BASE, BOARD, BRASS, DARK, FRAME, LEVEL, LIVING, LOFT, STUDIO, TIMBER
from mesh import (
    CERAMIC,
    FLAT,
    IRON,
    LIT,
    OAK,
    PAPER,
    TEXTILE,
    arc,
    at,
    ball,
    box,
    cyl,
    grid,
    mesh,
    pillow,
    profile,
    section,
    stroke,
    tint,
    tube,
)
from props import BLUE, CREAM, MINT, RED


def slippers():
    # A pair in apricot and one in ecru, never laid out exactly parallel.
    for i, angle in enumerate((-0.082, 0.018, 0.116, 0.236)):
        warm = i < 2
        outside = "df9062" if warm else "f6e7cc"
        lining = "995747" if warm else "b29b83"
        # Leave the middle of the runner clear for a turn at the threshold.
        x = (1.463 if warm else 2.749) + (i % 2) * 0.17
        with at(x, -2.937 + 0.035 * sin(1.84 * i), 0.032, angle):
            for h, w, d, c in [
                (0.009, 0.071, 0.154, BASE),
                (0.018, 0.073, 0.156, outside),
                (0.026, 0.065, 0.146, lining),
            ]:
                profile(
                    0,
                    0,
                    [(h - 0.007, w * 0.97, d - 0.004), (h, w, d), (h + 0.006, w * 0.979, d - 0.005)],
                    c,
                    TEXTILE,
                    18,
                    0.71,
                )
            rows = []
            colors = []
            for y, r, h, c in [
                (-0.036, 0.07, 0.064, lining),
                (-0.031, 0.072, 0.066, CREAM),
                (-0.022, 0.072, 0.066, CREAM),
                (-0.02, 0.072, 0.066, outside),
                (0.053, 0.073, 0.068, outside),
                (0.12, 0.064, 0.051, outside),
                (0.148, 0.043, 0.026, outside),
                (0.152, 0.026, 0.002, outside),
            ]:
                rows.append([(r * cos(j * pi / 10), y, 0.028 + h * sin(j * pi / 10)) for j in range(11)])
                colors.extend(tint(c, 0.68 + 0.35 * sin(pi * j / 10)) for j in range(11))
            grid(rows, colors, TEXTILE, True, flip=True)
            for y in (0.014, 0.029):
                box(0, y, 0.095, 0.073, 0.006, 0.002, CREAM if warm else BLUE, TEXTILE)


def hall():
    section("Studio | Welcome home", STUDIO)
    slippers()
    # The genkan key rack hangs to the right of the sliding door.
    with at(3.86, -3.412, 1.477, pi):
        box(0, 0, 0, 0.802, 0.047, 0.11, BOARD, OAK)
        box(0, -0.021, 0.061, 0.864, 0.153, 0.03, TIMBER, OAK)
        for i in range(4):
            x = (i - 1.5) * 0.193
            tube((x, -0.025, 0.003), (x, -0.083, 0.032), 0.009, BRASS, IRON, n=6)
        for i, x in enumerate([-0.2895, -0.0965]):
            arc((x, -0.049, -0.013), (0.041, 0, 0), (0, 0, 0.043), 0.005, BRASS, IRON, steps=12, n=4)
            with at(x, -0.053, -0.066, roll=0.173 * (-1) ** i):
                box(0, 0, 0, 0.05, 0.022, 0.037, RED if i else BLUE)
                box(0, 0, -0.047, 0.019, 0.01, 0.069, "a4aaad", IRON)
                for j in range(3):
                    box(0.011, 0, -0.063 + j * 0.009, 0.01, 0.009, 0.005, CREAM, IRON)
        # Two envelopes for the next trip to the post box.
        for i, (x, c) in enumerate([(-0.221, "dac49d"), (-0.157, CREAM)]):
            with at(x, -0.053 - i * 0.018, 0.169, pitch=-0.209, roll=-0.041 + i * 0.16):
                box(0, 0, 0, 0.23, 0.012, 0.175, c, PAPER)
                box(0.076, -0.007, 0.051, 0.035, 0.003, 0.043, RED, PAPER)
                for z in (0, -0.022):
                    box(0, -0.007, z, 0.093, 0.002, 0.005, "7e7a7c", PAPER)
        # A brim, a crown and a folded ribbon, viewed from the hall.
        with at(0.195, -0.115, -0.156, pitch=pi / 2 + 0.101, roll=0.068):
            profile(
                0,
                0,
                [
                    (0, 0.215, 0.216),
                    (0.012, 0.225, 0.222),
                    (0.026, 0.134, 0.137),
                    (0.11, 0.121, 0.112),
                    (0.133, 0.098, 0.081),
                    (0.14, 0.071, 0.068),
                ],
                "eeb773",
                TEXTILE,
                26,
            )
            profile(0, 0, [(0.036, 0.136, 0.137), (0.068, 0.131, 0.131)], BLUE, TEXTILE, n=24, cap=False)
            for s in (-1, 1):
                with at(0.134, 0.037 * s, 0.05, 0.22 * s):
                    pillow(0, 0, 0, 0.027, 0.09, 0.046, BLUE, n=6)
    with at(2.194, -2.842, 0.034):
        for s in [-1, 1]:
            for i, c in enumerate([MINT, CREAM, MINT]):
                box(0, s * (0.426 + i * 0.021), 0, 1.676, 0.014, 0.002, c, TEXTILE)


def house_controls():
    section("Living | Summer wall", LIVING)
    with at(0.267, -3.39, LEVEL + 2.225, pi):
        pillow(0, -0.059, 0, 0.837, 0.209, 0.287, "eee8da", FLAT, n=16)
        box(0, -0.156, -0.065, 0.786, 0.023, 0.08, "b4afad")
        box(0, -0.169, -0.064, 0.738, 0.016, 0.058, "4b5363")
        for i in range(12):
            box(-0.344 + i * 0.063, -0.179, -0.066, 0.005, 0.019, 0.052, "b4afad")
        with at(0, -0.193, -0.086, pitch=0.32):
            box(0, 0, 0, 0.757, 0.082, 0.016, "f6efe4")
        box(-0.297, -0.166, 0.014, 0.023, 0.004, 0.008, "8fd1bc", LIT)
        box(0.322, -0.166, 0.017, 0.074, 0.004, 0.016, "b6aca0")
        stroke(
            [
                (-0.411, -0.043, -0.031),
                (-0.442, -0.043, -0.167),
                (-0.421, -0.043, -0.249),
                (-0.361, -0.041, -0.318),
            ],
            0.009,
            CREAM,
            n=6,
        )
        box(-0.367, -0.04, -0.322, 0.073, 0.036, 0.087, "e8dccb")
    with at(0.352, -3.397, LEVEL + 1.388, pi):
        box(0, 0, 0, 0.234, 0.066, 0.197, "efe3cf")
        box(-0.017, -0.037, 0.017, 0.14, 0.016, 0.10, DARK)
        box(-0.017, -0.047, 0.017, 0.124, 0.005, 0.085, "465363")
        for i in range(5):
            box(0.071, -0.034, 0.04 - i * 0.012, 0.03, 0.01, 0.003, FRAME)
        for i in range(3):
            box(-0.07 + i * 0.062, -0.042, -0.06, 0.051, 0.01, 0.024, [MINT, CREAM, RED][i])
        box(0, 0, -0.28, 0.085, 0.063, 0.162, "fff4dd")
        for z in [-0.309, -0.25]:
            box(0, -0.036, z, 0.062, 0.012, 0.048, "e9dfcc")


def snack(x, y, z):
    # The saucer sits beside the player's cream mug.
    with at(x + 0.085, y + 0.029, z + 0.454):
        profile(
            0,
            0,
            [
                (0, 0.082, 0.082),
                (0.011, 0.103, 0.103),
                (0.022, 0.139, 0.139),
                (0.026, 0.139, 0.139),
                (0.026, 0.128, 0.128),
                (0.013, 0.094, 0.094),
            ],
            CREAM,
            CERAMIC,
            24,
        )
        profile(0, 0, [(0.024, 0.14, 0.14), (0.027, 0.14, 0.14)], BLUE, CERAMIC, 24, cap=False)
        for i in range(3):
            a = i * tau / 3
            with at(0.059 * cos(a), 0.059 * sin(a), 0.014, a + 0.18 * i):
                profile(
                    0,
                    0,
                    [(0, 0.041, 0.041), (0.004, 0.046, 0.046), (0.017, 0.046, 0.046), (0.022, 0.041, 0.041)],
                    [c for c in ["b45f31", "df9141", "e8a85a", "ffc978"] for _ in range(14)],
                    PAPER,
                    14,
                )
                for j in range(7):
                    r = 0.012 + 0.006 * (j % 4)
                    cyl(r * cos(j * 2.7), r * sin(j * 2.7), 0.022, 0.0042 + 0.001 * (j % 2), 0.003, "784237", n=5)
    with at(x - 0.269, y + 0.132, z + 0.454, 0.122):
        box(0, 0, 0.003, 0.178, 0.148, 0.006, "a4cbbf", TEXTILE)
        for i in range(3):
            box(-0.078 + i * 0.012, 0, 0.007, 0.006, 0.144, 0.002, CREAM, TEXTILE)
        ball(0.016, 0.029, 0.01, 0.019, 0.028, 0.004, "b8b5a7", IRON, 8, 4)
        box(0.016, -0.044, 0.012, 0.009, 0.107, 0.006, "b8b5a7", IRON)


def kitchen():
    section("Dining | A late lunch", LOFT)
    with at(2.211, 1.316, LEVEL + 1.027, -0.14):
        pillow(0, -0.06, 0.019, 0.398, 0.292, 0.038, "99613f", OAK, 9)
        # A partly sliced loaf. Cream crumb, a dark crust and scored top.
        for i in range(5):
            with at(-0.125 + i * 0.059, -0.059 - 0.023 * cos(i), 0.039, 0.068 * (i - 3)):
                # Concentric crust and crumb rings share an outline.
                rows = []
                color = []
                edge = [
                    (-69, 0),
                    (-82, 6),
                    (-83, 102),
                    (-94, 121),
                    (-95, 141),
                    (-91, 157),
                    (-75, 169),
                    (-47, 178),
                    (0, 181),
                    (48, 177),
                    (76, 167),
                    (92, 153),
                    (95, 137),
                    (91, 114),
                    (83, 101),
                    (83, 6),
                    (69, 0),
                ]
                for x, r, tone in [
                    (-26, 0.84, "fff0bf"),
                    (-26, 0.893, "fce4a4"),
                    (-25, 0.913, "e9ab5b"),
                    (-21, 1, "bd6429"),
                    (9, 1, "da8a40"),
                    (23, 0.98, "b3653a"),
                    (25, 0.893, "ffe6ae"),
                ]:
                    rows.append([(0.001 * x, 0.001 * y * r, 0.001 * (87 + (z - 87) * r)) for y, z in edge])
                    color.extend(tint(tone, 1 - 0.21 * max(0, (z - 146) / 35)) for y, z in edge)
                grid(rows, color, PAPER, True, True, flip=True)
                mesh(rows[0], [tuple(range(len(edge)))], "ffedbc", PAPER)
                mesh(rows[-1], [tuple(reversed(range(len(edge))))], "ffedbc", PAPER)
                for j in range(6):
                    radius = 0.004 + 0.0012 * (j % 3)
                    tube(
                        (-0.0264, 0.051 * cos(j * 2.5), 0.026 + 0.022 * j),
                        (-0.0268, 0.051 * cos(j * 2.5), 0.026 + 0.022 * j),
                        radius,
                        "ecbf82",
                        PAPER,
                        n=6,
                    )
    with at(2.982, 3.003, LEVEL + 0.94):
        # Dish rail and a tea towel folded along the oven door.
        box(-0.493, -0.276, -0.181, 0.458, 0.046, 0.026, BRASS, IRON)
        for s in [-1, 1]:
            box(-0.493 + s * 0.209, -0.248, -0.18, 0.023, 0.126, 0.028, BRASS, IRON)
        cloth = []
        dyes = []
        for z, c in [
            (-0.54, BLUE),
            (-0.52, CREAM),
            (-0.51, BLUE),
            (-0.48, CREAM),
            (-0.469, CREAM),
            (-0.461, BLUE),
            (-0.45, CREAM),
            (-0.168, CREAM),
        ]:
            cloth.append(
                [(-0.656 + 0.024 * j, -0.351 + 0.016 * cos(j * 1.26), z + 0.005 * sin(j)) for j in range(13)]
            )
            dyes.extend([c] * 13)
        grid(cloth, dyes, TEXTILE)
    with at(1.399, 3.018, LEVEL + 0.983):
        profile(
            0,
            0,
            [(0, 0.091, 0.091), (0.032, 0.118, 0.118), (0.106, 0.12, 0.12), (0.161, 0.085, 0.085)],
            "8ec2b9",
            CERAMIC,
            14,
        )
        cyl(0, 0, 0.169, 0.089, 0.015, "fdf5de", CERAMIC, n=16)
        cyl(0, 0, 0.189, 0.028, 0.029, BASE, n=10)
        arc((0, 0, 0.112), (0.134, 0, 0), (0, 0, 0.159), 0.011, FRAME, IRON, end=pi, steps=13, n=5)
        tube((0.078, 0, 0.067), (0.201, 0, 0.195), 0.047, "8ec2b9", CERAMIC, r2=0.025, n=9)
        tube((0.201, 0, 0.194), (0.203, 0, 0.197), 0.019, DARK, n=8)


def build():
    hall()
    house_controls()
    kitchen()
