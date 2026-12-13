from math import cos, pi, sin

import daily
import mementos
from house import (
    BASE,
    BOARD,
    BRASS,
    DARK,
    FRAME,
    HOUSE,
    LEVEL,
    LIVING,
    LOFT,
    PORCH,
    SILL,
    STUDIO,
    TIMBER,
    wall,
)
from mesh import (
    CERAMIC,
    IRON,
    LIT,
    OAK,
    PAPER,
    TEXTILE,
    WALNUT,
    arc,
    at,
    ball,
    beam,
    box,
    choice,
    cyl,
    grid,
    pillow,
    profile,
    rr,
    section,
    stroke,
    tint,
    tube,
)
from props import (
    BLACK,
    BLUE,
    BOOKS,
    CREAM,
    MINT,
    PUMPKIN,
    RED,
    art,
    books,
    cabinet,
    chair,
    curtain,
    greenery,
    guitar,
    mug,
    pendant,
    stack,
    vase,
    wind_chime,
    turntable,
)


def lounge():
    z = LEVEL
    section("Living | Bay windows", LIVING)
    tube((-4.31, -3.214, z + 2.488), (0.154, -3.214, z + 2.488), 0.021, BRASS, IRON)
    for i in [-1, 1]:
        x = -4.057 if i == 1 else -0.113
        curtain(x, -3.198, z + 0.069, i)
    # Wind chime on its own pivot
    o = (-0.865, -3.788, 5.494)
    section("Furin", PORCH, o)
    with at(*o):
        wind_chime()
    section("Living | Woven rug", LIVING)
    with at(-2.615, 0.039, z):
        box(0, 0, 0.011, 3.06, 2.686, 0.022, "b76251", TEXTILE, 0.222)
        for i, c in enumerate(["f7bd83", "644352", "edab60", "ece3aa", "3d5c68"]):
            w = 3.001 - i * 0.045
            d = 2.615 - i * 0.045
            for s in [-1, 1]:
                box(0, s * d * 0.5, 0.024, w, 0.017, 0.003, c, TEXTILE)
                box(s * w * 0.5, 0, 0.024, 0.017, d, 0.003, c, TEXTILE)
        for i in range(29):
            for s in [-1, 1]:
                box(-1.48 + i * 0.105, s * 1.384, 0.012, 0.029, 0.104, 0.01, "efc493", TEXTILE)
        for ix in range(-3, 4):
            for iy in range(-3, 4):
                with at(ix * 0.383, iy * 0.323, 0.024, pi / 4):
                    box(0, 0, 0, 0.094, 0.094, 0.002, "d68764", TEXTILE)
                    box(0, 0, 0.002, 0.044, 0.044, 0.002, "fff0b3" if not (ix + iy) % 2 else "923d39", TEXTILE)
    section("Living | Sofa", LIVING)
    with at(-3.88, -0.093, z + 0.02, pi / 2):
        for i in [-1, 1]:
            for j in [-1, 1]:
                cyl(1.04 * i, 0.31 * j, 0.106, 0.052, 0.189, BASE, WALNUT)
        pillow(0, 0, 0.24, 2.374, 0.94, 0.206, "205160")
        pillow(0, 0.372, 0.611, 2.306, 0.262, 0.723, "28616b")
        for j in [-1, 0, 1]:
            pillow(j * 0.669, -0.08, 0.389, 0.66, 0.752, 0.209, "42818a")
            with at(j * 0.669, 0.214, 0.713, pitch=-0.166):
                pillow(0, 0, 0, 0.676, 0.222, 0.623, "387882")
                for k in [-1, 1]:
                    ball(k * 0.147, -0.111, 0, 0.015, 0.008, 0.015, "245260", n=6, m=4)
        for j in [-1, 1]:
            pillow(j * 1.107, -0.016, 0.458, 0.23, 0.924, 0.421, "296273")
            with at(0.803 * j, -0.053, 0.704, 0.26 * j, pitch=-0.2, roll=0.29 * j):
                pillow(0, 0, 0, 0.442, 0.208, 0.439, choice(["e89b40", "fbcd7d", "e49376"]))
                for k in [-1, 1]:
                    box(0.119 * k, -0.101, 0, 0.014, 0.018, 0.347, CREAM, TEXTILE)
        with at(0.45, -0.13, 0.677, -0.147, pitch=-0.25, roll=-0.09):
            pillow(0, 0, 0, 0.41, 0.198, 0.412, CREAM)
            art(0, 0, -0.091, 0, 0.306, 0.306)
        # Draped blanket
        grid(
            [
                [(-0.7 + 0.406 * i / 18, y, h + 0.009 * sin(i * 1.408)) for i in range(19)]
                for y, h in [
                    (-0.55, 0.088),
                    (-0.535, 0.332),
                    (-0.49, 0.471),
                    (-0.446, 0.511),
                    (-0.203, 0.512),
                    (0.03, 0.514),
                ]
            ],
            "e7be90",
            TEXTILE,
        )
    section("Living | Table and tea", LIVING)
    x, y = -2.421, -0.077
    for i in [-1, 1]:
        for j in [-1, 1]:
            beam(
                (x + i * 0.311, y + j * 0.541, z + 0.022),
                (x + i * 0.269, y + j * 0.463, z + 0.395),
                0.064,
                TIMBER,
            )
    pillow(x, y, z + 0.404, 0.801, 1.326, 0.099, "c4864f", OAK, 20)
    pillow(x, y, z + 0.192, 0.607, 1.034, 0.048, BOARD, OAK, 12)
    stack(x - 0.101, y + 0.328, z + 0.454, 2)
    mug(x + 0.117, y - 0.393, z + 0.454, CREAM)
    mug(x - 0.158, y - 0.184, z + 0.454, BLUE, movable=True)
    daily.snack(x, y, z)
    # Glass carafe with wooden lid
    profile(
        x + 0.211,
        y + 0.339,
        [(z + 0.454, 0.047, 0.047), (z + 0.581, 0.064, 0.064), (z + 0.65, 0.04, 0.04)],
        "629393",
        CERAMIC,
    )
    cyl(x + 0.211, y + 0.339, z + 0.664, 0.045, 0.025, TIMBER)
    section("Living | Reading lamp", LIVING)
    x, y = -3.918, 1.511
    cyl(x, y, z + 0.042, 0.218, 0.082, BASE, OAK)
    cyl(x, y, z + 0.73, 0.018, 1.36, BRASS, IRON)
    cyl(x, y, z + 1.376, 0.282, 0.382, "ffda88", LIT, r2=0.18, n=24)
    for h, r in [(1.195, 0.28), (1.554, 0.18)]:
        cyl(x, y, z + h, r, 0.018, BASE, n=24)
    with at(-4.41, 0.326, z + 1.516, pi / 2):
        art(7, 0, 0, 0, 0.72, framed=True)
        art(11, 0.651, 0, 0.112, 0.382, framed=True)
    with at(-4.123, -2.361, z, pi / 2):
        cabinet(0, 0, 0, 1.6, 0.496, 0.573)
        greenery(0.46, 0.008, 0.573, 0.697, CREAM)
        books(-0.677, -0.043, 0.574, 8)
    greenery(-3.177, -2.894, z, 1.095, "c6704b")
    greenery(-3.846, -2.902, z + 1.894, 0.489, "ac714b", True)
    tube((-3.846, -2.902, z + 2.59), (-3.846, -2.902, z + 2.745), 0.006, BRASS, n=4)
    guitar(-3.39, -1.639, z, 2.32)
    section("Living | Stereo", LIVING)
    with at(-2.048, 1.623, z):
        cabinet(0, 0, 0, 2.269, 0.4, 0.585, 4, TIMBER)
        for s in [-1, 1]:
            box(0.901 * s, 0, 0.779, 0.251, 0.291, 0.388, BASE, OAK)
            for h, r in [(0.725, 0.091), (0.893, 0.036)]:
                x = 0.901 * s
                tube((x, -0.144, h), (x, -0.168, h), r, BLACK, n=16)
                tube((x, -0.16, h), (x, -0.176, h), r * 0.656, "43505a", n=12)
                tube((x, -0.172, h), (x, -0.184, h), r * 0.294, BRASS, n=10)
        turntable()
        with at(0.395, 0.042, 0.801, pitch=-0.118):
            art(13, 0, -0.086, 0, 0.392)
        books(-0.741, -0.027, 0.582, 5)
    for i in range(3):
        art([0, 14, 6][i], -3.07 + i * 0.913, 1.796, z + 0.713, 0.37, framed=True)
    greenery(-0.648, 1.443, z, 0.757, MINT)
    greenery(0.248, -3.02, z, 0.881, CREAM)


def kitchen():
    section("Dining | Table", LOFT)
    z = LEVEL
    with at(2.411, -1.331, z):
        for a in [-1, 1]:
            for b in [-1, 1]:
                beam((0.81 * a, 0.397 * b, 0), (0.731 * a, 0.354 * b, 0.72), 0.068, TIMBER)
                chair(0.491 * a, 0.665 * b, 0, 0 if b > 0 else pi)
                box(0.489 * a, 0.252 * b, 0.771, 0.464, 0.325, 0.006, "86a7a2", TEXTILE)
                cyl(0.489 * a, 0.252 * b, 0.788, 0.125, 0.028, CREAM, CERAMIC, r2=0.146, n=18)
                for j in range(2):
                    box(0.489 * a + 0.169 + 0.014 * j, 0.252 * b, 0.781, 0.007, 0.219, 0.007, BASE)
        pillow(0, 0, 0.72, 1.875, 0.973, 0.091, "c78956", OAK, 20)
        vase(0, 0, 0.767, BLUE)
        mug(-0.73, -0.31, 0.767, "bb5042")
        ball(0.705, 0.094, 0.841, 0.065, 0.065, 0.061, PUMPKIN, n=9, m=5)
    for i in [-1, 1]:
        pendant(2.411 + 0.44 * i, -1.331, z + 1.776, 0.237, BLUE)
    section("Dining | Tiles and sink", LOFT)
    with at(0, 0, z):
        cabinet(2.05, 3.061, 0, 3.11, 0.671, 0.911, 6, BOARD)
        box(2.05, 3.061, 0.909, 3.16, 0.689, 0.068, CREAM, CERAMIC)
        for j in range(5):
            for i in range(20):
                x = 0.572 + i * 0.153
                if j > 0 and 1.13 < x < 3.464:
                    continue
                box(x, 3.411, 0.941 + 0.125 * j, 0.15, 0.029, 0.12, tint("6b9999", rr(0.74, 1.22)), CERAMIC)
        box(2.234, 3.054, 0.948, 0.867, 0.479, 0.019, "778794", IRON)
        box(2.234, 3.054, 0.96, 0.757, 0.388, 0.012, "485367", IRON)
        stroke(
            [
                (2.245, 3.296, 0.96),
                (2.245, 3.296, 1.223),
                (2.245, 3.248, 1.282),
                (2.245, 3.113, 1.282),
                (2.245, 3.056, 1.221),
                (2.245, 3.056, 1.181),
            ],
            0.017,
            "c3cdd0",
            IRON,
            n=8,
        )
        # Refrigerator and postcard magnets
        pillow(4.013, 2.986, 0.963, 0.817, 0.819, 1.922, "afcbbf", CERAMIC)
        box(4.013, 2.57, 0.716, 0.75, 0.031, 0.028, BASE)
        for h in [0.491, 1.045]:
            box(3.759, 2.536, h, 0.036, 0.053, 0.295, "415660", IRON)
        for j in range(4):
            with at(3.927 + j % 2 * 0.212, 2.561, 1.661 - j // 2 * 0.278, roll=0.115 * (-1) ** j):
                art(4 + j, 0, 0, 0, 0.178)
                box(0, -0.021, 0.074, 0.044, 0.017, 0.025, BRASS)
        box(1.147, 3.05, 0.948, 1.009, 0.456, 0.021, BLACK, IRON)
        for x in [0.919, 1.404]:
            cyl(x, 3.03, 0.97, 0.159, 0.023, "4b515f", IRON, n=16)
        cyl(0.923, 3.015, 1.061, 0.128, 0.177, RED, CERAMIC, n=16)
        cyl(0.923, 3.015, 1.16, 0.142, 0.029, CREAM, CERAMIC, n=18)
        cyl(0.923, 3.015, 1.196, 0.043, 0.045, BLACK)
        box(1.021, 3.092, 1.944, 1.128, 0.787, 0.123, "505663", IRON)
        box(1.021, 3.215, 2.314, 0.539, 0.406, 0.703, "666d73", IRON)
        box(1.024, 2.872, 1.876, 0.849, 0.161, 0.019, "ffe6a5", LIT)
        for i in range(5):
            h = rr(0.14, 0.294)
            x = 2.784 + i * 0.147
            cyl(x, 3.109, 0.945 + h / 2, 0.061, h, choice([CREAM, BLUE, MINT]), CERAMIC, n=9)
            cyl(x, 3.109, 0.966 + h, 0.061, 0.04, BASE, n=9)
        box(2.258, 3.197, 2.311, 2.346, 0.336, 0.055, SILL, OAK)
        for i in range(10):
            cyl(1.419 + i * 0.173, 3.167, 2.415, 0.065, 0.161, choice(BOOKS), CERAMIC, n=9)
        greenery(3.327, 3.139, 1.12, 0.321, CREAM)
        cabinet(2.113, 1.321, 0, 2.467, 0.742, 0.977, 4, BLUE)
        box(2.113, 1.321, 0.991, 2.581, 0.829, 0.072, "ddb279", OAK)
        cyl(1.347, 1.34, 1.094, 0.119, 0.126, CREAM, CERAMIC, r2=0.208, n=16)
        for i in range(6):
            ball(
                1.347 + rr(-0.11, 0.11),
                1.34 + rr(-0.096, 0.096),
                rr(1.155, 1.207),
                0.077,
                0.072,
                0.072,
                choice([PUMPKIN, RED, "b0b864"]),
                n=8,
                m=5,
            )
        stack(2.873, 1.274, 1.026, 2)
        box(2.58, 1.598, 1.207, 0.231, 0.104, 0.361, TIMBER, OAK)
        mug(1.892, 1.114, 1.031, CREAM)
        # Small everyday details
        for x in [1.16, 2.1, 3.01]:
            pendant(x, 1.321, 1.911, 0.127, "ca7243", ceiling=2.73)
        greenery(4.063, -2.871, 0, 0.98, BLUE)
        with at(4.385, 0.462, 1.695, -pi / 2):
            cyl(0, 0, 0, 0.02, 0.01, FRAME)
            tube((0, 0.058, 0), (0, 0, 0), 0.28, BASE, n=32)
            tube((0, 0, 0), (0, -0.021, 0), 0.25, CREAM, n=32)
            for i in range(12):
                box(0.215 * cos(i * pi / 6), -0.028, 0.215 * sin(i * pi / 6), 0.014, 0.011, 0.023, BLUE)
            beam((0, -0.035, 0), (-0.119, -0.035, -0.041), 0.017, BLUE)
            beam((0, -0.036, 0), (0.104, -0.036, 0.165), 0.015, RED)


def bedroom():
    section("Studio | Partition", STUDIO)
    with at(0.516, -0.04, 0, pi / 2):
        wall(6.8, 2.713, [(-2.85, -1.25, 0, 2.24), (1.84, 3.05, 0, 2.22)], 0.123)
    with at(-1.999, 1.477, 0):
        wall(4.931, 2.73, [(-2.37, -1.15, 0, 2.245)], 0.12)
    # Sliding screen with translucent-paper texture
    for j in range(2):
        x = -2.969 + j * 0.78
        box(x, 1.394, 1.171, 0.796, 0.062, 2.279, "f4cc93", PAPER)
        for k in range(5):
            box(x - 0.385 + 0.195 * k, 1.357, 1.16, 0.021, 0.026, 2.244, BASE, WALNUT)
        for k in range(9):
            box(x, 1.351, 0.031 + 0.281 * k, 0.77, 0.028, 0.026, TIMBER, OAK)
    section("Studio | Linens", STUDIO)
    with at(-1.314, 0.008, 0.01):
        for a in [-1, 1]:
            for b in [-1, 1]:
                # Both rows stop inside the bedroom. The back row used to
                # cross the sliding screen and protrude into the passage.
                y = -0.495 + b * 0.92
                box(a * 0.786, y, 0.008, 1.553, 1.828, 0.03, "d1b880", TEXTILE)
                box(a * 1.56, y, 0.024, 0.034, 1.817, 0.016, BLUE)
        box(0, 0, 0.163, 1.746, 2.325, 0.22, BASE, OAK)
        box(0, 1.136, 0.586, 1.73, 0.121, 0.865, BOARD, OAK)
        pillow(0, 0, 0.374, 1.683, 2.202, 0.277, CREAM)
        mementos.linens()
        for s in [-1, 1]:
            with at(s * 0.413, 0.819, 0.637, s * 0.116, pitch=-0.25):
                pillow(0, 0, 0, 0.748, 0.442, 0.234, "ffeac7")
        art(11, 0.084, 1.295, 1.746, 0.822, framed=True)
    cabinet(-2.764, 0.984, 0, 0.787, 0.559, 0.628, 2)
    vase(-2.792, 0.938, 0.63, CREAM)
    section("Studio | Desk", STUDIO)
    with at(-4.119, -0.465, 0, pi / 2):
        for s in [-1, 1]:
            box(s * 0.862, 0, 0.37, 0.07, 0.566, 0.74, TIMBER, WALNUT)
        box(0, 0, 0.741, 1.908, 0.67, 0.065, "d99d68", OAK)
        box(0, 0.124, 1.025, 0.087, 0.056, 0.488, FRAME)
        box(0, 0.075, 1.19, 0.796, 0.064, 0.469, DARK)
        art(5, 0, 0.031, 1.193, 0.763, 0.422)
        mementos.desk()
        stack(0.611, -0.191, 0.773, 3)
        chair(0, -0.654, 0, pi + 0.129)
    greenery(-4.028, -2.866, 0, 1.19, RED)
    section("Studio | Hall", STUDIO)
    with at(4.209, 0.098, 0, -pi / 2):
        cabinet(0, 0, 0, 4.549, 0.493, 0.762, 6, TIMBER)
        stack(-0.271, 0, 0.762, 3)
        vase(-1.825, -0.058, 0.763, CREAM)
        for i in [-1, 1]:
            art(3 if i < 0 else 4, 0.44 * i, -0.016, 1.632, 0.659, framed=True)
        greenery(1.196, 0, 0.767, 0.527, MINT)
    box(2.194, -2.842, 0.016, 1.744, 1.051, 0.032, "417779", TEXTILE)
    with at(2.356, 3.113, 0):
        cabinet(0, 0, 0, 3.496, 0.563, 0.942, 6, "744d43")
        cyl(0.436, -0.031, 1.037, 0.183, 0.179, CREAM, CERAMIC, r2=0.246)
        greenery(-0.717, 0, 0.945, 0.707, CREAM)
        stack(1.118, 0, 0.946, 4)
    for i in range(4):
        art(8 + i, 1.924 + i * 0.466, 3.297, 1.241, 0.3, framed=True)


def build():
    lounge()
    kitchen()
    bedroom()
    thresholds()
    mementos.morning()
    daily.build()


def thresholds():
    section("Studio | Doorbell", STUDIO)
    # A wooden nameplate carries the same sun and waves as the game.
    with at(0.751, -3.622, 1.422):
        box(0, 0, 0, 0.524, 0.052, 0.323, BASE, OAK)
        box(0, -0.028, 0, 0.488, 0.026, 0.286, "3a5f6d", CERAMIC)
        tube((0, -0.043, 0.047), (0, -0.049, 0.047), 0.059, "ffaf60", PAPER, n=22)
        for h in [-0.011, -0.068]:
            stroke([(i * 0.02, -0.053, h + 0.022 * sin(i * 0.582)) for i in range(-9, 10)], 0.009, CREAM, n=4)
        for s in [-1, 1]:
            ball(s * 0.212, -0.052, 0, 0.008, 0.009, 0.008, BRASS, n=5, m=3)
        box(0, 0, -0.446, 0.149, 0.079, 0.204, DARK, IRON)
        tube((0, -0.04, -0.414), (0, -0.06, -0.414), 0.03, "6d8699", IRON)
        box(0, -0.041, -0.498, 0.062, 0.021, 0.028, CREAM, CERAMIC)
    # Ceramic umbrella holder and two hooked handles.
    with at(3.871, -3.924, -0.346):
        profile(
            0,
            0,
            [
                (0, 0.126, 0.126),
                (0.398, 0.143, 0.143),
                (0.424, 0.147, 0.147),
                (0.424, 0.131, 0.131),
                (0.31, 0.126, 0.126),
            ],
            BLUE,
            CERAMIC,
        )
        for s in [-1, 1]:
            with at(0.063 * s, 0, 0.231, roll=0.161 * s):
                cyl(0, 0, 0.348, 0.009, 0.69, FRAME)
                cyl(0, 0, 0.246, 0.029, 0.429, CREAM if s > 0 else RED, TEXTILE, r2=0.079)
                arc(
                    (s * 0.051, 0, 0.651),
                    (-s * 0.052, 0, 0),
                    (0, 0, 0.05),
                    0.014,
                    BASE,
                    start=0,
                    end=3.47,
                    steps=9,
                )
    section("Living | Stair gallery", HOUSE)
    # Albums and a warm stair light on the inside of the back wall.
    for j in range(3):
        art([10, 2, 9][j], -2.389 + j * 0.538, 3.408, 2.55 + j * 0.226, 0.341, framed=True)
    box(-3.03, 3.352, 3.38, 0.121, 0.264, 0.213, TIMBER)
    cyl(-3.03, 3.203, 3.378, 0.091, 0.307, "ffe3a1", LIT, n=14)
    for h in [3.224, 3.529]:
        cyl(-3.03, 3.203, h, 0.109, 0.041, FRAME, n=12)
    section("Shio | Drying rail", PORCH)
    # The far end of the veranda has a wash rail, clothes pegs and two striped towels.
    tube((2.927, -4.797, 4.873), (4.617, -4.797, 4.873), 0.014, FRAME, IRON, n=8)
    for x in [3.007, 4.54]:
        tube((x, -4.797, LEVEL), (x, -4.797, 4.905), 0.019, "897367", IRON, n=7)
    for j in range(2):
        xx = 3.374 + j * 0.736
        for s in [-1, 1]:
            rows = []
            colors = []
            for h in [0, 0.01, 0.19, 0.481, 0.503, 0.541, 0.577, 0.587, 0.65]:
                row = []
                for k in range(16):
                    x = (k - 7.5) * 0.031
                    row.append(
                        (
                            xx + x * (1 + 0.072 * h),
                            -4.797 + s * (0.019 + 0.116 * h**2) + 0.022 * sin(x * 34) * h,
                            4.89 - h * (1 + j * 0.258) + 0.011 * sin(x * 23),
                        )
                    )
                    colors.append(
                        (BLUE if j else "e5a067") if h in (0.503, 0.541, 0.587) else ("acd7d9" if j else CREAM)
                    )
                rows.append(row)
            grid(rows, colors, TEXTILE, True, flip=s == 1)
            box(xx + s * 0.186, -4.797, 4.903, 0.023, 0.047, 0.089, RED if j else MINT)
    with at(-4.421, -4.694, LEVEL):
        greenery(0, 0, 0, 0.888, RED)
