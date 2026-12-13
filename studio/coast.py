"""The street and bay. Branches use a small number of overlapping leaf fans."""

import math
from math import cos, pi, sin, tau

from botany import hydrangea, spray, verge
from house import BASE, DARK, FRAME, GARDEN, HORIZON, LEVEL, PLAN, SILL, SLATE
from mesh import (
    FLAT,
    IRON,
    LEAF,
    LIT,
    OAK,
    PAPER,
    PAVING,
    TEXTILE,
    WALNUT,
    WARM_WINDOW,
    V,
    X,
    Z,
    arc,
    at,
    ball,
    beam,
    box,
    choice,
    col,
    cyl,
    grid,
    mesh,
    mix,
    pillow,
    rng,
    rr,
    section,
    stroke,
    tint,
    tube,
)
from props import BLACK, BLUE, CREAM, MINT, RED, greenery


def maple(x, y, h):
    with at(x, y, -0.35, rr(0, tau), scale=h):
        tube((0, 0, 0), (0.047, -0.03, 0.639), 0.048, "55433c", WALNUT, r2=0.023, n=8)
        for i in range(12):
            t = i * 2.39
            z = 0.38 + i * 0.036
            direction = V((cos(t), sin(t), 0))
            p = V((0.04, -0.03, z))
            m = p + direction * rr(0.081, 0.122) + Z * rr(0.065, 0.14)
            tip = m + direction * rr(0.062, 0.211) + Z * rr(0.032, 0.134)
            tube(p, m, 0.021, "574238", WALNUT, r2=0.013, n=6)
            tube(m, tip, 0.013, "6f5143", WALNUT, r2=0.006, n=5)
            spray(tip, rr(0.107, 0.176), choice(["417655", "7ea248", "286861", "8da446", "498553"]), 35)
        spray((0, 0, 1.053), 0.174, "72a75b", 33)


def basket():
    # Willow rods disappear behind alternate bands. The sides taper in
    # towards a shallow base and the back is strapped onto the handlebars.
    with at(0.558, 0, 0.726):
        box(0, 0, 0, 0.23, 0.257, 0.016, "96633f", OAK)
        for turn in range(4):
            with at(yaw=pi / 2 * turn):
                x, y = (0.114, 0.128) if turn % 2 else (0.128, 0.114)
                for i in range(-4, 5):
                    beam(
                        (x * i / 4, -y, 0), ((x + 0.041) * i / 4, -y - 0.041, 0.216), 0.011, "ce8c50", OAK, 0.009
                    )
                for j in range(12):
                    h = 0.011 + j * 0.018
                    span = x + h * 0.19
                    box(
                        0,
                        -y - h * 0.19 + (-1) ** j * 0.004,
                        h,
                        2 * span,
                        0.007,
                        0.015,
                        ["a96f3d", "dfa160", "b57e44", "e6a967"][j % 4],
                        OAK,
                    )
                for h in [0.006, 0.217]:
                    box(0, -y - h * 0.19, h, 2 * (x + h * 0.19) + 0.018, 0.016, 0.016, "925538", OAK)
        for s in [-1, 1]:
            beam((-0.148, 0.084 * s, 0.219), (-0.11, 0.063 * s, 0.006), 0.021, "723d29")
            beam((-0.15, 0.082 * s, 0.163), (-0.239, 0.104 * s, 0.222), 0.019, "643732")
            beam((0.076, 0.057 * s, -0.006), (-0.056, 0.042 * s, -0.391), 0.009, "476a75", IRON)
        box(0.151, 0, 0.147, 0.012, 0.071, 0.031, "573633", OAK)
        box(0.158, 0, 0.147, 0.004, 0.062, 0.023, "ecd69b", IRON)
        # A folded indigo gingham liner, spilling over the near edge.
        with at(-0.041, -0.174, 0.222, 0.043, pitch=-0.17):
            box(0, 0, -0.056, 0.134, 0.007, 0.115, "fff0cc", TEXTILE)
            for j in range(7):
                box(-0.06 + j * 0.02, -0.004, -0.056, 0.009, 0.002, 0.115, "759abb", TEXTILE)
                box(0, -0.005, -0.006 - j * 0.017, 0.135, 0.002, 0.007, "5279a2", TEXTILE)
            box(0, 0.047, 0, 0.134, 0.097, 0.009, "bbd3d9", TEXTILE)
        # The morning's loaf, tucked into a folded kraft bag.
        with at(0.034, -0.006, 0.114, roll=0.238):
            box(0, 0, 0.023, 0.097, 0.111, 0.188, "c48c58", PAPER)
            box(0, 0, 0.108, 0.1, 0.114, 0.023, "e9c087", PAPER)
            ball(0, 0, 0.158, 0.046, 0.045, 0.148, "da813a", n=14, m=8, power=0.74)
            for j in range(3):
                with at(0.018, -0.034, 0.151 + j * 0.049, -0.988, roll=0.35):
                    ball(0, 0, 0, 0.009, 0.033, 0.012, "ffdea2", n=8, m=4)


def bike(x, y, z):
    with at(x, y, z, 0.064):
        for s in [-1, 1]:
            arc((s * 0.502, 0, 0.331), (0.319, 0, 0), (0, 0, 0.319), 0.023, DARK, steps=26, n=6)
            arc((s * 0.502, 0, 0.331), (0.297, 0, 0), (0, 0, 0.297), 0.009, "c3b8a8", IRON, steps=24, n=4)
            arc(
                (s * 0.502, 0, 0.331),
                (0.364, 0, 0),
                (0, 0, 0.364),
                0.021,
                "e6d7b7",
                IRON,
                start=0.13 if s < 0 else 0.61,
                end=2.86 if s < 0 else 2.2,
                steps=15,
                n=5,
            )
            tube((s * 0.502, -0.047, 0.331), (s * 0.502, 0.047, 0.331), 0.026, "d5be87", IRON, n=8)
            for i in range(9):
                v = V((0.3 * cos(i * pi / 9), 0, 0.3 * sin(i * pi / 9)))
                center = V((s * 0.502, 0, 0.331))
                tube(center - v, center + v, 0.0028, "9599a2", IRON, n=3, cap=False)
            tube((s * 0.502, 0, 0.331), (0.062, -0.016, 0.342), 0.016, BLUE, IRON)
        a = (-0.13, 0, 0.794)
        b = (0.356, 0, 0.836)
        k = (0.018, 0, 0.327)
        stroke([(-0.502, 0, 0.331), a, k, b, (0.502, 0, 0.331)], 0.024, "319197", IRON, n=8)
        stroke([a, (0.157, 0, 0.623), b], 0.019, "52aa9a", IRON)
        for s in (-1, 1):
            stroke([a, (-0.52, 0.041 * s, 0.331), (0.018, 0.043 * s, 0.327)], 0.011, "227986", IRON)
            tube((0.315, 0.186 * s, 1.021), (0.18, 0.264 * s, 1.063), 0.023, "6e3624", WALNUT)
            beam((0.018, 0.053 * s, 0.327), (0.018, 0.063 * s, 0.327 + s * 0.137), 0.016, "aebbc3", IRON)
            box(0.018, 0.101 * s, 0.327 + s * 0.137, 0.076, 0.095, 0.023, "424150")
            box(0.018, 0.15 * s, 0.327 + s * 0.137, 0.043, 0.006, 0.014, "ffbd58")
        stroke(
            [(0.31, -0.153, 1.025), (0.368, -0.176, 0.894), (0.331, -0.152, 0.725), (0.375, -0.036, 0.66)],
            0.006,
            BLACK,
        )
        stroke([(-0.5, -0.033, 0.33), (-0.58, -0.179, 0.009), (-0.495, -0.21, 0.009)], 0.009, FRAME, IRON)
        ball(0.32, -0.141, 1.04, 0.034, 0.034, 0.022, "eca04d", IRON, n=10, m=5)
        cyl(0.32, -0.141, 1.062, 0.007, 0.006, "fff1b4", IRON, n=8)
        arc(k, (0.106, 0, 0), (0, 0, 0.106), 0.018, FRAME, IRON)
        pillow(-0.152, 0, 0.828, 0.254, 0.185, 0.094, BASE)
        stroke([b, (0.306, 0, 0.969), (0.324, -0.179, 1.02), (0.182, -0.264, 1.063)], 0.016, "8a8d99", IRON)
        stroke([(0.306, 0, 0.969), (0.324, 0.179, 1.02), (0.182, 0.264, 1.063)], 0.016, "8a8d99", IRON)
        basket()


def yard():
    section("Garden | Path", GARDEN)
    # Small cliff, asphalt, concrete curbs and a path through flower beds
    box(0, 3.12, -1.534, 65, 21.64, 2.34, "719362")
    box(0, -7.932, -1.457, 75, 2.267, 2.255, "78727c", PAVING)
    for y in [-7.037, -8.911]:
        box(0, y, -0.319, 75, 0.111, 0.022, "e2d5b5")
    for x in range(-13, 14):
        box(x, -6.657, -0.308, 0.986, 0.235, 0.138, "a8a09e")
    # Concrete gutter, drain covers, cast-iron municipal access plates.
    for x in [-9, -7, 3, 8]:
        box(x, -6.663, -0.238, 0.57, 0.204, 0.014, "46434d", IRON)
        for j in range(15):
            box(x - 0.264 + j * 0.0378, -6.663, -0.229, 0.015, 0.18, 0.009, "86808a", IRON)
    for x in [-5.08, 5.144]:
        cyl(x, -7.38, -0.328, 0.297, 0.013, "524c54", IRON, n=22)
        cyl(x, -7.38, -0.319, 0.275, 0.007, "72686a", IRON, n=22)
        for i in range(8):
            with at(x, -7.38, -0.315, i * pi / 4):
                box(0, 0.138, 0, 0.03, 0.168, 0.007, "544c57", IRON)

    for j in range(4):
        for i in range(3):
            box(1.622 + i * 0.58, -4.977 - j * 0.433, -0.331, 0.564, 0.417, 0.062, tint("b89f87", rr(0.8, 1.22)))
    for s in [-1, 1]:
        start = -6.095 if s < 0 else 3.359
        stop = 1.149 if s < 0 else 6.095
        w = stop - start
        mid = (start + stop) / 2
        box(mid, -6.39, -0.074, w, 0.148, 0.591, "b5aaa6")
        box(mid, -6.39, 0.248, w, 0.194, 0.078, "ddd2bc")
        for i in range(round(w / 0.124)):
            box(
                start + i * 0.124,
                -6.39,
                0.561,
                0.092,
                0.061,
                0.681,
                choice(["87554a", "a66c4a", "885845"]),
                WALNUT,
            )
        box(mid, -6.39, 0.892, w + 0.03, 0.092, 0.058, BASE)
        box(s * 6.06, 0, 0.207, 0.154, 12.747, 1.106, "ab9991")
        box(s * 6.06, 0, 0.802, 0.196, 12.747, 0.092, CREAM)
        for j in range(10):
            spray(
                (s * 5.732, j * 1.144 - 4.956, 0.492), rr(0.49, 0.948), choice(["629459", "7a9846", "5b9254"]), 7
            )
    section("Garden | Porch", GARDEN)
    for j in range(4):
        greenery(-4.11 + j * 0.45, -4.589, 0.06, rr(0.37, 0.74), choice([MINT, RED, CREAM]))
    for j in range(4):
        greenery(-0.52 + j * 0.247, -4.574, 0.06, rr(0.37, 0.511), choice([MINT, RED, "c5674c"]))
    # Beyond the last stone step. Leave a clear patch by the umbrella stand.
    greenery(3.864, -4.953, -0.343, 1.03, BLUE)
    greenery(4.361, -4.702, -0.343, 1.19, RED)
    section("Garden | Bicycle", GARDEN)
    # A strip of paving under both tyres and the kickstand. Subdivide the
    # upper surfaces so the baked contact shading reaches the ground, too.
    for j in range(5):
        a = -0.651 + j * 0.373
        color = ["97857a", "ab9783", "a78e78", "988277", "ac9586"][j]
        box(a + 0.183, -5.46, -0.358, 0.366, 0.56, 0.02, color)
        grid([[(a + i * 0.061, -5.74 + k * 0.056, -0.346) for i in range(7)] for k in range(11)], color)
    bike(0.29, -5.456, -0.335)
    section("Garden | Porch", GARDEN)
    # Mailbox and gate, little white nameplate and brass slot
    box(3.367, -6.367, 0.232, 0.284, 0.314, 1.257, "a49b93")
    box(3.367, -6.369, 0.906, 0.341, 0.379, 0.098, CREAM)
    box(3.367, -6.595, 0.559, 0.463, 0.259, 0.379, "b73029", IRON)
    box(3.367, -6.613, 0.772, 0.507, 0.317, 0.061, "da5835", IRON)
    box(3.367, -6.732, 0.664, 0.382, 0.019, 0.041, BLACK)
    box(3.367, -6.729, 0.485, 0.128, 0.016, 0.041, CREAM)
    for dx in [-0.052, 0.052]:
        tube((3.367 + dx, -6.734, 0.485), (3.367 + dx, -6.743, 0.485), 0.004, FRAME, IRON, n=5)
    tube((3.51, -6.729, 0.446), (3.51, -6.75, 0.446), 0.024, "dbc3a8", IRON, n=10)
    box(3.51, -6.753, 0.446, 0.006, 0.007, 0.021, BLACK)
    # A cream envelope, slipped part-way into the brass flap.
    with at(3.32, -6.74, 0.658, 0.077, pitch=-0.654):
        box(0, -0.048, 0, 0.209, 0.108, 0.004, "ffefd2", PAPER)
        box(0.072, -0.076, 0.003, 0.032, 0.029, 0.002, "8ebcba", PAPER)
    box(1.103, -6.363, 0.212, 0.247, 0.244, 1.154, "bda08b")
    box(1.103, -6.363, 0.851, 0.246, 0.248, 0.206, "ffca73", LIT)
    box(1.103, -6.363, 0.981, 0.308, 0.31, 0.053, SLATE)
    # Laundry, planter and external compressor
    for i in range(4):
        greenery(3.154 + i * 0.413, -4.79, LEVEL, 0.47, choice([CREAM, RED, MINT]))
    with at(4.915, -1.882, -0.184, pi / 2):
        box(0, 0, 0.366, 0.994, 0.49, 0.705, "c5c0ae")
        tube((0.116, -0.25, 0.369), (0.116, -0.275, 0.369), 0.265, "736e6c", n=22)
        for i in range(12):
            box(0.116, -0.284, 0.115 + i * 0.046, 0.51, 0.019, 0.014, CREAM)
        stroke(
            [(-0.316, 0.036, 0.412), (-0.643, 0.036, 0.412), (-0.643, 0.036, 2.194), (-0.643, 0.197, 2.238)],
            0.052,
            CREAM,
        )
    for s in [-1, 1]:
        for j in range(8):
            spray(
                (s * 7.182, -5.09 + 1.453 * j, 0.692), rr(0.69, 1.02), choice(["53884c", "4a806a", "769749"]), 29
            )
        for j in range(12):
            spray(
                (s * rr(6.33, 7.58), rr(-5.73, -4.16), rr(0.513, 1.543)),
                rr(0.41, 0.705),
                choice(["4c7d64", "609554", "295b55"]),
                29,
            )
    section("Garden | Ajisai", GARDEN)
    for x1, x2, n in [(-6.174, 0.928, 12), (3.599, 6.206, 5)]:
        box((x1 + x2) / 2, -6.64, -0.259, x2 - x1, 0.387, 0.12, "594838")
        for j in range(n):
            w = (x2 - x1) / n
            x = x1 + w * (j + 0.5)
            box(x, -6.823, -0.224, w - 0.009, 0.051, 0.173, choice(["b1947c", "ac7961", "b69178"]))
            hydrangea(x + rr(-0.081, 0.067), -6.615 + rr(-0.066, 0.029), rr(0.213, 0.464))
        verge(x1, x2)
    for s in [-1, 1]:
        for i in range(3):
            # Leave room for the cable poles at either side of the gate.
            x = s * (6.493 + i * 0.593)
            close = abs(x - 7.712) < 0.35 or abs(x + 6.62) < 0.35
            hydrangea(x, -5.767 if close else -6.13, rr(0.38, 0.582))
    section("Garden | Leaves", GARDEN)
    for xyz in [(-6.285, -5.132, 3.955), (5.751, -4.731, 3.029), (8.463, 3.507, 5.782), (-8.127, 3.761, 5.862)]:
        maple(*xyz)
    for j in range(340):
        x, y = rr(-6.1, 6.1), rr(-6.61, -3.76)
        if 1.279 < x < 3.11 or -4.7 < x < 0.282 and y > -4.851:
            continue
        for i in range(3):
            p = V((x + rr(-0.069, 0.072), y + rr(-0.044, 0.058), -0.368))
            mesh(
                [p, p + V((0.041, 0.018, 0)), p + V((rr(-0.134, 0.134), rr(-0.098, 0.104), rr(0.064, 0.292)))],
                [(0, 1, 2)],
                choice(["7a9f4e", "b6b651", "60864e"]),
                LEAF,
            )


def utility():
    section("Town | Wires", HORIZON)
    for x in [-16.2, -6.62, 7.712, 20.33]:
        cyl(x, -6.55, 4.137, 0.132, 8.974, "666675", r2=0.094, n=10)
        for z in [6.766, 8.302]:
            box(x, -6.55, z, 0.105, 1.781, 0.093, FRAME)
            for s in [-0.78, -0.45, 0.45, 0.78]:
                cyl(x, -6.55 + s, z + 0.101, 0.049, 0.116, CREAM, n=7)
        for z in [1.13, 2.14, 4.94, 6.21, 7.31]:
            cyl(x, -6.55, z, 0.145, 0.067, SLATE, n=9)
        cyl(x + 0.258, -6.56, 6.237, 0.196, 0.611, "787884")
        box(x, -6.94, 4.79, 0.161, 0.831, 0.116, SLATE)
        box(x, -7.335, 4.732, 0.242, 0.439, 0.052, "ffd384", LIT)
        with at(x, -6.694, 2.314):
            box(0, 0, 0, 0.224, 0.052, 0.513, "316985")
            for z in [-0.21, 0.21]:
                box(0, -0.029, z, 0.168, 0.012, 0.016, CREAM)
            for j in range(3):
                box(0, -0.029, 0.109 - 0.096 * j, 0.074, 0.012, 0.039, CREAM)
        for j in range(8):
            box(x, -6.559, 0.207 + j * 0.123, 0.254, 0.246, 0.057, "dfa328")
    for x, r in [(-16.2, -6.62), (-6.62, 7.712), (7.712, 20.33)]:
        for y, z, h in [
            (-0.78, 8.49, 0.527),
            (-0.45, 8.49, 0.537),
            (0.78, 8.49, 0.527),
            (0.45, 8.49, 0.537),
            (0.786, 6.929, 0.314),
            (-0.51, 6.928, 0.66),
            (0.12, 5.886, 0.777),
        ]:
            stroke(
                [(x + (r - x) * j / 12, -6.55 + y, z - sin(pi * j / 12) * h) for j in range(13)],
                0.013,
                "333348",
                IRON,
                n=4,
            )


def neighbour(x, w, h, rc):
    # Low-contrast material breaks on the two houses that frame our street.
    side = -1 if x > 0 else 1
    metal = "72606a"
    box(0, -3.272, 0.19, w, 0.104, 0.46, "948789")
    box(0, -3.291, h * 0.485, w, 0.22, 0.095, metal)
    box(0, -3.47, h - 0.116, w + 0.656, 0.472, 0.129, "af9986")
    box(0, -3.724, h - 0.146, w + 0.714, 0.118, 0.137, rc)
    for s in [-1, 1]:
        box(s * (w * 0.5 + 0.019), 0, h * 0.488, 0.095, 6.5, 0.082, metal)
        box(s * (w * 0.5 - 0.16), -3.355, h * 0.478, 0.084, 0.089, h * 0.967, metal)
        beam((s * (w * 0.5 - 0.16), -3.344, h - 0.276), (s * (w * 0.5 - 0.16), -3.736, h - 0.164), 0.088, metal)
        for j in range(2):
            z = h * (0.28 + 0.448 * j)
            box(s * w * 0.248, -3.422, z + h * 0.116, w * 0.333, 0.38, 0.063, rc)
            box(s * w * 0.248, -3.397, z - h * 0.111, w * 0.318, 0.292, 0.049, "82726c")
            # Recessed blinds and a warm transom behind the frame.
            box(s * w * 0.248, -3.381, z + h * 0.077, w * 0.302, 0.039, 0.045, FRAME)
            for k in range(4):
                box(s * w * 0.248 + w * 0.035, -3.368, z + h * 0.023 * k, w * 0.071, 0.016, 0.018, "dac1ab")
        if side * s > 0:
            x0 = s * w * 0.244
            box(x0, -3.69, h * 0.605, w * 0.413, 1.013, 0.112, "d1bba1")
            box(x0, -4.166, h * 0.685, w * 0.413, 0.09, 0.761, "aa8067")
            box(x0, -4.179, h * 0.763, w * 0.417, 0.092, 0.068, rc)
            for k in [-1, 1]:
                box(x0 + k * w * 0.197, -3.765, h * 0.685, 0.073, 0.866, 0.784, "b79681")
            for j in range(12):
                box(x0 + (j - 5.5) * w * 0.033, -4.22, h * 0.685, 0.014, 0.012, 0.74, "815e53")
            box(x0, -3.73, h * 0.84, w * 0.36, 0.043, 0.044, "968680")
            for j, color in enumerate(["b9d5d3", "bf9991"]):
                box(x0 - 0.396 + j * 0.57, -3.751, h * 0.792, 0.429, 0.022, 0.485, color, TEXTILE)


def town():
    section("Town | Neighbours", HORIZON)
    for x in range(-3, 4):
        for y in range(3):
            if x == 0 and y == 0:
                continue
            xx = x * 10.05 + rr(-0.75, 0.75)
            yy = y * 8.73 + rr(-1.69, 1.7)
            if y == 0:
                xx += math.copysign(1.49, xx)
            h = rr(4.45, 6.16)
            w = rr(5.66, 7.29)
            with at(xx, yy, -0.391, rr(-0.18, 0.181)):
                box(0, 0, h / 2, w, 6.5, h, choice(["d6beb1", "cbc6ba", "dbc8a5", "a7b7b4", "dbc3b1"]))
                rc = choice(["425370", "86524e", "4e617a", "484a58"])
                for s in [-1, 1]:
                    with at(0, s * 1.829, h + 0.494, pitch=-s * 0.358):
                        box(0, 0, 0, w + 0.683, 3.96, 0.246, rc)
                    for j in range(2):
                        for k in [-1, 1]:
                            z = h * (0.28 + 0.448 * j)
                            box(k * w * 0.248, s * 3.27, z, w * 0.295, 0.129, h * 0.207, SLATE)
                            lamp = (x + y + 3 * j + k + s) % 4 == 0
                            shade = choice(["839699", "b1a399", "786874", "b47c59"])
                            box(
                                k * w * 0.248,
                                s * 3.34,
                                z,
                                w * 0.27,
                                0.026,
                                h * 0.193,
                                "eba967" if lamp else shade,
                                WARM_WINDOW if lamp else FLAT,
                            )
                            box(k * w * 0.248, s * 3.375, z, 0.066, 0.046, h * 0.197, FRAME)
                            box(s * w * 0.5, k * 1.422, z, 0.121, 1.86, h * 0.188, SLATE)
                            box(
                                s * (w * 0.5 + 0.067),
                                k * 1.422,
                                z,
                                0.042,
                                1.69,
                                h * 0.181,
                                "dfa474" if lamp else "7c8f95",
                                WARM_WINDOW if lamp else FLAT,
                            )
                            box(s * (w * 0.5 + 0.096), k * 1.422, z, 0.041, 0.05, h * 0.181, FRAME)
                            box(s * (w * 0.5 + 0.136), k * 1.422, z + h * 0.1, 0.366, 2.062, 0.077, rc)
                    mesh(
                        [(s * w / 2, -3.25, h), (s * w / 2, 3.25, h), (s * w / 2, 0, h + 1.16)],
                        [(0, 1, 2)],
                        "bdaea7",
                    )
                cyl(-1.048, 0, h + 1.78, 0.033, 1.848, FRAME, n=5)
                for j in range(4):
                    box(-1.048 + j * 0.236, 0, h + 2.587, 0.031, 0.772, 0.031, FRAME)
                if abs(x) == 1 and y == 0:
                    neighbour(x, w, h, rc)
            if abs(x) == 1 and y == 0:
                # The block wall follows the kerb even for an angled house.
                box(xx, -6.041, 0.012, w + 0.745, 0.198, 0.722, "af9c92")
                box(xx, -6.041, 0.449, w + 0.827, 0.238, 0.152, "857982")
                for j in range(14):
                    box(xx + (j - 6.5) * (w + 0.69) / 14, -6.147, 0.014, 0.014, 0.011, 0.681, "8c7972")
    section("Town | Headland", HORIZON)
    for side in [-1, 1]:
        # Overlapping contours are softly lit so the distant range reads as a painting.
        for band in range(3):
            c = ["507984", "7796b1", "acaacc"][band]
            rows = [[] for _ in range(5)]
            colors = [[] for _ in rows]
            for j in range(231):
                a = side * (0.836 - band * 0.055 + j * 0.0114)
                radius = 79 + band * 33 + 6 * sin(a * 7)
                peak = (
                    0.081
                    + 0.028 * band
                    + 0.032 * sin(a * 8.53 + side + band * 1.81)
                    + 0.012 * cos(a * 27 + band * 1.76)
                    + 0.004 * sin(a * 51 + band)
                    + 0.0031 * cos(a * 115 + side)
                )
                height = (peak + rr(-0.0017, 0.0017)) * radius * min(1, j * 0.049)
                for n, t in enumerate([-0.21, 0.08, 0.409, 0.717, 1.0]):
                    w = radius * (0.76 + 0.059 * n + 0.011 * sin(a * 37 - n * 1.5))
                    rows[n].append((w * sin(a), -w * cos(a), -2.39 + height * t))
                    colors[n].append(tint(c, 1.02 + 0.119 * n + rr(-0.049, 0.049)))
            grid(rows, sum(colors, []), 0, True, flip=side == 1)
    ridge = []
    for j in range(123):
        x = -35 + j * 0.308
        height = rr(0.145, 0.567) + 1.93 * sin(j * pi / 122) + 1.272 * sin(j * pi / 61) ** 2
        ridge.append((x, -55.86 + 0.646 * sin(j * 0.053), height - 2.31))
    grid(
        [[(x, y + 1.98, -2.79) for x, y, z in ridge], ridge],
        [tint("435f6d", 0.92 + 0.15 * sin(j * 0.54) + 0.09 * sin(j * 0.22)) for j in range(len(ridge))] * 2,
        0,
        True,
        flip=True,
    )
    for x, y, z in ridge[::3]:
        spray((x, y, z - 0.054), rr(0.624, 1.334), choice(["496e71", "6d8382", "599178"]), 8)
    # A low harbour wall, a walk above the water and a few lit fishing sheds.
    # Sea level is -2.28. Put *all* thresholds on a continuous dry quay.
    for i in range(27):
        x = -31.7 + i * 1.24
        box(x, -53.57, -2.14, 1.268, 4.06, 0.763, tint("646574", 0.912 + 0.06 * (i % 4)))
        box(x, -51.53, -1.732, 1.237, 0.316, 0.11, "a69a91")
        if i % 3 == 0:
            cyl(x, -51.563, -1.624, 0.062, 0.179, "64584f", IRON, n=5)
            cyl(x, -51.563, -1.517, 0.103, 0.044, "817462", IRON, n=5)
    for j in [14, 20, 26, 35, 42, 48, 59, 68, 74, 80, 88, 96, 105]:
        x, y, z = ridge[j]
        height = rr(0.677, 1.121)
        w = rr(0.879, 1.441)
        with at(x, rr(-52.994, -52.447), -1.764, rr(-0.146, 0.109)):
            box(0, 0, height * 0.5, w, 0.869, height, choice(["b4a594", "cfb497", "789499", "b38973"]))
            box(-w * 0.19, 0.446, 0.281, w * 0.27, 0.02, 0.571, "545469")
            box(w * 0.238, 0.443, height - 0.31, w * 0.29, 0.024, 0.216, "474f64")
            rc = choice(["495d74", "914e4a", "345563", "354560"])
            for s in [-1, 1]:
                with at(0, s * 0.235, height + 0.094, pitch=-s * 0.44):
                    box(0, 0, 0, w + 0.174, 0.637, 0.094, rc)
                if rr(0, 1) > 0.23:
                    box(
                        w * (0.24 + s * 0.064),
                        0.465,
                        height - 0.31,
                        w * 0.108,
                        0.022,
                        0.148,
                        choice(["fdc073", "ffde91"]),
                        LIT,
                    )
    for x in [-30.198, -24.113, -13.381, -6.278, -3.049]:
        cyl(x, -51.887, -1.021, 0.029, 1.491, "534959", n=5)
        box(x, -51.788, -0.228, 0.064, 0.261, 0.072, "434968")
        box(x, -51.652, -0.259, 0.078, 0.145, 0.07, "ffcd88", LIT)
    # The short stone pier reaches below sea level.
    box(-14.206, -50.991, -2.06, 9.658, 1.235, 0.51, "6a747b")
    for i in range(11):
        cyl(-18.917 + i * 0.934, -50.889, -1.93, 0.046, 0.603, "5f5253", n=5)
    cyl(-18.721, -54.37, -1.331, 1.121, 2.116, "5c676a", r2=0.806)
    cyl(-18.721, -54.37, -0.321, 0.873, 0.117, "9e9485")
    cyl(-18.721, -54.37, 0.625, 0.793, 2.03, "8f8279", r2=0.534)
    cyl(-18.721, -54.37, 3.19, 0.393, 0.544, "af4c4d", r2=0.362)
    cyl(-18.721, -54.37, 4.013, 0.346, 0.382, "af4c4d", r2=0.326)
    cyl(-18.721, -54.37, 3.13, 0.439, 3.87, "ead7bb", r2=0.272)
    cyl(-18.721, -54.37, 4.821, 0.579, 0.128, "424a60")
    for j in range(8):
        t = j * tau / 8
        cyl(-18.721 + 0.493 * cos(t), -54.37 + 0.493 * sin(t), 5.062, 0.029, 0.495, "405273", n=4)
    cyl(-18.721, -54.37, 5.06, 0.526, 0.493, "ffb44d", LIT)
    cyl(-18.721, -54.37, 5.503, 0.696, 0.419, RED, r2=0.051)
    for i in range(12):
        with at(rr(-40, 50), rr(-69, -32), -2.18):
            box(0, 0, 0, 1.21, 0.376, 0.183, "eee1c2")
            cyl(0, 0, 0.546, 0.012, 0.994, FRAME, n=4)
            mesh([(-0.519, 0, 0.152), (0, 0, 0.97), (0, 0, 0.152)], [(0, 1, 2)], choice([CREAM, "e58761"]))


def build():
    # Separate outdoor seeds keep garden changes from moving the distant bay.
    rng.seed(9)
    yard()
    utility()
    rng.seed(41)
    town()
    rng.seed(15)
    shoreline()


def shoreline():
    section("Bay | Tideline", HORIZON)
    # The playable slope and the visual slope share each break point.
    profile = PLAN["shore"]

    def sea_floor(z):
        for (a, lo), (b, hi) in zip(profile, profile[1:]):
            if z <= b:
                return lo + (hi - lo) * (z - a) / (b - a)
        return profile[-1][1]

    rows = []
    pigments = []
    for (a, lo), (b, hi) in zip(profile, profile[1:]):
        for j in range(5):
            z = a + (b - a) * j / 5
            row = []
            for i in range(105):
                x = (i - 52) * 0.916
                # Keep the packed sand on the walking path flatter than the
                # loose sand beside it without changing the random seed.
                roughness = min(1, 0.18 + max(0, abs(x - 2.3) - 1.3) * 0.62)
                row.append((x, -z, sea_floor(z) + rr(-0.025, 0.019) * roughness))
                wet = min(1, max(0, (z - 15.491) / 2.2 + rr(-0.16, 0.13)))
                pigments.append(tint(mix("efc996", "b18a71", wet), rr(0.939, 1.074)))
            rows.append(row)
    rows.append([(x, -17.91 + 0.146 * sin(x * 1.437), -2.28) for x, y, z in rows[-1]])
    pigments.extend([col("987567")] * 105)
    grid(rows, pigments, 9, True, flip=True)
    for i in range(145):
        x = rr(-12, 12)
        z = rr(10.469, 17.707)
        r = rr(0.012, 0.057)
        # Pebbles collect on both sides of the strip of packed sand. Leave
        # the last curve down to the water clear even when she turns back.
        path = 2.62 - 0.08 * (z - 10.7) - max(0, z - 13.5) * 0.14
        if abs(x - path) < 0.47:
            x += 0.54 if x > path else -0.54
        with at(x, -z, sea_floor(z) + 0.012, rr(-pi, pi), pitch=0.22):
            ball(
                0, 0, 0, r * 1.3, r, r * 0.5, choice(["bc8f7d", "a48268", "b28d76", "e6c9a0", "fff2d7"]), n=5, m=3
            )
    for s in [-1, 1]:
        for i in range(12):
            x = s * (5.31 + i * 0.976)
            z = rr(9.366, 10.212)
            h = sea_floor(z) - 0.056
            for j in range(21):
                q = V((x + rr(-0.61, 0.631), -z + rr(-0.455, 0.294), h))
                v = V((rr(0.03, 0.14), rr(-0.13, 0.22), rr(0.217, 0.619)))
                mesh(
                    [q, q + X * 0.051, q + v + X * 0.067],
                    [(0, 1, 2)],
                    choice(["9ba45a", "bfad63", "6c9b69", "7e8e4d"]),
                    LEAF,
                )
            for j in range(4):
                xx = x + rr(-0.217, 0.362)
                p = (xx, -z, h)
                t = (xx + 0.113, -z - 0.118, h + rr(0.39, 0.693))
                tube(p, t, 0.006, "aeaa59", LEAF, n=3, cap=False)
                tube(t, (t[0] + 0.083, t[1] - 0.046, t[2] + 0.144), 0.019, "f1cf8f", LEAF, r2=0.003, n=4)
        # Sand fence and weathered posts flank the path down to the beach.
        for i in range(10):
            x = s * (6.037 + i * 1.56)
            z = 9.213
            h = sea_floor(z) - 0.013
            cyl(x, -z, h + 0.35, 0.055, 0.823, "896351", WALNUT, n=7)
            if i:
                stroke(
                    [(x - s * 1.56 * j / 9, -z, h + 0.693 - 0.201 * sin(j * pi / 9)) for j in range(10)],
                    0.017,
                    "d6c3a0",
                    PAPER,
                    n=4,
                )
    # Breakwater. Uneven clusters frame the open water.
    for s in [-1, 1]:
        for i in range(32):
            r = rr(0.528, 1.372)
            x = s * rr(11.43, 17.331)
            y = rr(-25.48, -15.355)
            with at(x, y, -2.32, rr(0, pi), rr(-0.48, 0.476), rr(-0.31, 0.47)):
                ball(
                    0,
                    0,
                    0,
                    1.28 * r,
                    r,
                    rr(0.681, 1.568) * r,
                    choice(["585e74", "6a6b7a", "807876", "475363"]),
                    n=7,
                    m=4,
                )
    for x, y, s in [(11.789, -23.625, 1), (-12.838, -21.657, -1)]:
        cyl(x, y, -0.202, 0.103, 2.641, "684d43", WALNUT, n=9)
        cyl(x, y, 0.746, 0.112, 0.321, CREAM, n=9)
        cyl(x, y, 1.132, 0.141, 0.196, "f64247" if s == 1 else "79dfcf", LIT, n=8)
    # A little rowing skiff hauled above high water.
    with at(-7.452, -12.077, -0.901, -0.31, pitch=0.28):
        for s in [-1, 1]:
            rail = []
            for i in range(13):
                k = i / 12
                rail.append(
                    (
                        -1.61 + 3.22 * k,
                        s * (0.531 * sin(k * pi) ** 0.62 + 0.011),
                        0.367 + 0.172 * (2 * k - 1) ** 2,
                    )
                )
            grid([[(x * 0.78, y * 0.41, 0.025) for x, y, z in rail], rail], BLUE if s == -1 else "658998")
            stroke(rail, 0.031, "f3e1b9", n=5)
        for x in [-0.62, 0.042, 0.672]:
            box(x, 0, 0.289, 0.216, 0.807, 0.046, "bb865b", OAK)
        with at(0.064, 0, 0.445, 1.31):
            tube((0, -1.122, 0), (0, 1.039, 0), 0.027, SILL, OAK, n=6)
            box(0, 1.168, 0, 0.159, 0.369, 0.043, CREAM)
