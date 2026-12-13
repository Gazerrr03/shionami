"""A two-storey timber house overlooking the bay. The stair opening is real."""

import json
from math import pi, sin
from pathlib import Path

from mesh import (
    CERAMIC,
    FLAT,
    IRON,
    LIT,
    OAK,
    WALNUT,
    at,
    ball,
    beam,
    box,
    cyl,
    mesh,
    rr,
    section,
    stroke,
    tint,
    tube,
)

PLAN = json.loads((Path(__file__).parent.parent / "src/game/layout.json").read_text())
LEVEL = PLAN["storey"]
WALL = "f7e0c0"
PLASTER = "fff3d8"
BASE = "684640"
SILL = "a26444"
TIMBER = "794d3f"
FRAME = "3d3c4b"
SLATE = "38445a"
DARK = "22283d"
BOARD = "bc8053"
BRASS = "daa258"
HOUSE = "01  /  Architecture"
LIVING = "02  /  Living"
LOFT = "03  /  Kitchen"
STUDIO = "04  /  Studio"
PORCH = "05  /  Veranda"
GARDEN = "06  /  Garden"
HORIZON = "07  /  Bay"


def wall(width, height, holes, thickness=0.16, c=WALL):
    """Local south-facing wall. Holes are x-min, x-max, sill, head."""
    xs = [-width / 2, width / 2] + [x for h in holes for x in h[:2]]
    for l, r in zip(sorted(xs), sorted(xs)[1:]):
        gap = next((h for h in holes if h[0] == l), None)
        spans = [(0, gap[2]), (gap[3], height)] if gap else [(0, height)]
        for b, t in spans:
            if t <= b:
                continue
            box((r + l) / 2, 0, (b + t) / 2, r - l, thickness, t - b, c, FLAT, 0.25)
            if b == 0:
                box((l + r) / 2, 0, 0.052, r - l, thickness + 0.045, 0.104, SILL, OAK)
    box(0, 0, height - 0.045, width, thickness + 0.035, 0.09, TIMBER, OAK)


def sash(l, r, b, t, count=2, open_bays=(), small=False):
    w = (r - l) / count
    # Recess the wood 7 mm behind the slim metal trim. Coplanar faces
    # flicker at a grazing angle when looking along the veranda.
    for x in [l - 0.027, r + 0.027]:
        box(x, 0, (b + t) / 2, 0.09, 0.22, t - b + 0.15, TIMBER, WALNUT)
    for z in [b, t]:
        box((l + r) / 2, 0, z, r - l + 0.16, 0.235, 0.07, SILL, OAK)
    for i in range(count):
        if i in open_bays:
            continue
        y = 0.03 * (i % 2)
        for x in [l + i * w + 0.019, l + (i + 1) * w - 0.019]:
            box(x, y, (b + t) / 2, 0.038, 0.072, t - b, FRAME, IRON)
            box(x, y + 0.041, (b + t) / 2, 0.012, 0.013, t - b, "aa8b78")
        for z in [b + 0.05, t - 0.045] + ([b + 0.64] if t - b > 1.65 and not small else []):
            box(l + (i + 0.5) * w, y, z, w, 0.063, 0.05, FRAME, IRON)
        if t - b > 1.4:
            box(l + (i + 1) * w - 0.05, 0.09, 1.07, 0.025, 0.05, 0.18, DARK, IRON)
    if b > 0.12:
        box((l + r) / 2, 0.1, b - 0.01, r - l + 0.24, 0.18, 0.046, "c38e62", OAK)


def plank_floor(z):
    # Floor planks stop short of the stairwell on L2.
    for j in range(36):
        y = -3.42 + 0.19 * j
        spans = [(-4.58, -4.31), (-0.40, 4.58)] if z and y > 1.85 else [(-4.58, 4.58)]
        for left, right in spans:
            x = left
            while x < right - 0.001:
                a = min(x + rr(1.5, 3.65), right)
                shade = tint("c98957" if z else "ad734f", rr(0.8, 1.18))
                box((x + a) / 2, y + 0.095, z - 0.023, a - x - 0.003, 0.187, 0.046, shade, OAK)
                x = a
    if not z:
        box(0, 0, -0.22, 9.42, 7.18, 0.34, "8f8784", 0, 0.4)
    else:
        # The renderer also uses these opaque rectangles for visibility.
        # Positive Z runs towards the bay in the game, negative Y in Blender.
        for x, front, w, d in PLAN["slab"]["plates"]:
            box(x, -front, z - PLAN["slab"]["drop"], w, d, 0.238, PLASTER, OAK, 0.32)


def shell():
    section("Shio | Genkan", HOUSE)
    plank_floor(0)
    wall_h = LEVEL - 0.14
    section("Shio | Upper floor", HOUSE)
    plank_floor(LEVEL)
    for floor in [0, 1]:
        section(["Shio | Stucco", "Shio | Clerestory"][floor], HOUSE)
        z = floor * LEVEL
        with at(0, -3.51, z):
            holes = (
                [(-3.94, -0.28, 0, 2.4), (0.76, 3.86, 0.57, 2.38)]
                if floor
                else [(-3.88, -0.74, 0.07, 2.23), (1.48, 3.22, 0, 2.36)]
            )
            wall(9.32, wall_h, holes)
            if floor:
                sash(*holes[0], 3, (1,))
                sash(*holes[1], 3, small=True)
            else:
                sash(*holes[0], 3)
                sash(*holes[1], 3, (0, 1))
                # Open slatted door
                with at(1.5, 0, 0, 1.43):
                    box(0.55, 0, 1.17, 1.10, 0.065, 2.32, TIMBER, WALNUT)
                    for x in range(12):
                        box(x * 0.088 + 0.063, -0.045, 1.15, 0.064, 0.03, 2.21, "ac6746", WALNUT)
                    box(0.99, -0.1, 1, 0.04, 0.075, 0.54, BRASS, IRON)
                for x in [2.76, 2.94, 3.1]:
                    box(x, -0.01, 1.17, 0.035, 0.085, 2.32, SILL, WALNUT)
        with at(0, 3.51, z, pi):
            holes = (
                [(-3.4, -1.2, 1.07, 2.09), (0.91, 3.56, 1.22, 2.25)]
                if floor
                else [(-3.55, -2.0, 1.48, 2.23), (0.05, 1.05, 1.17, 2.06)]
            )
            wall(9.32, wall_h, holes)
            for hole in holes:
                sash(*hole)
        for sign in [-1, 1]:
            with at(sign * 4.59, 0, z, sign * pi / 2):
                holes = [(-2.91, -1.25, 0.72, 2.26), (0.17, 1.62, 0.87, 2.26)]
                if sign == 1:
                    holes = [(-2.65, -0.32, 0.84, 2.23), (1.09, 2.78, 1.47, 2.23)]
                wall(6.86, wall_h, holes)
                for hole in holes:
                    sash(*hole)
        with at(0, 0, z):
            for s in (-1, 1):
                for k in (-1, 1):
                    box(4.58 * s, 3.48 * k, 1.4, 0.23, 0.245, 2.8, TIMBER, WALNUT)
                box(0, s * 3.53, 2.845, 9.46, 0.236, 0.212, TIMBER, OAK)
                box(4.598 * s, 0, 2.845, 0.241, 7.13, 0.212, TIMBER, OAK)
                # Narrow weatherboards below the upstairs windows
                if not floor:
                    for j in range(4):
                        box(s * 4.686, 0, 0.095 + 0.176 * j, 0.045, 6.87, 0.165, "91604c", OAK)
                    for l, r in [(-4.55, -3.92), (-0.68, 1.45), (3.23, 4.55)]:
                        for j in range(4):
                            box((l + r) * 0.5, -3.606, 0.095 + 0.176 * j, r - l, 0.05, 0.165, "90604a", OAK)
    section("Shio | Cypress beams", HOUSE)
    box(0, 0, 5.78, 9.3, 7.0, 0.14, PLASTER, 0, 0.32)
    for i in range(6):
        box(-4.34 + i * 1.735, 0, 5.638, 0.135, 6.92, 0.163, "ac7150", WALNUT)
    for s in [-1, 1]:
        box(0, s * 3.285, 5.63, 9.1, 0.18, 0.18, "a56941", OAK)
        box(0, s * 3.16, 5.677, 8.9, 0.085, 0.036, "ffce76", LIT)


def steps():
    section("Shio | Stair", HOUSE)
    a, b, y, w, n = (PLAN["stairs"][key] for key in ("foot", "top", "center", "width", "treads"))
    run = (b - a) / n
    rail = y - w / 2 + 0.052
    for j in range(n):
        x = a + (j + 0.5) * run
        h = LEVEL * (j + 1) / (n + 1)
        box(x, y, h - 0.032, run + 0.018, w, 0.064, "c58c5b", OAK)
        box(x - run / 2 + 0.014, y, h - 0.111, 0.035, w - 0.01, 0.158, "a46b48", WALNUT)
        box(x - run / 2 - 0.011, y, h - 0.019, 0.014, w, 0.021, "e5af6c", WALNUT)
        if j % 2 == 0:
            tube((x, rail, h), (x, rail, h + 0.86), 0.017, FRAME, n=6)
    beam((a, rail, 0.941), (b, rail, 3.714), 0.065, TIMBER, OAK)
    for v in (rail + 0.031, y + w / 2 - 0.08):
        beam((a, v, -0.04), (b, v, 2.674), 0.16, BASE, OAK)
    # Solid backing keeps the landing and the corridor visibly separate.
    for j in range(n):
        x = a + (j + 0.5) * run
        h = LEVEL * (j + 1) / (n + 1) - 0.079
        box(x, rail, h * 0.5, run, 0.091, h, "bd8764", WALNUT)
    # Gallery above staircase
    box(-2.39, 1.949, LEVEL + 0.51, 4.24, 0.125, 1.02, PLASTER, 0, 0.24)
    box(-2.39, 1.945, LEVEL + 1.028, 4.28, 0.192, 0.054, SILL, OAK)
    for i in range(13):
        box(-4.45 + i * 0.338, 1.868, LEVEL + 0.49, 0.025, 0.027, 0.941, "cb935c", WALNUT)
    box(-4.373, 2.64, LEVEL + 0.515, 0.23, 1.44, 1.03, WALL)
    box(-4.369, 2.64, LEVEL + 1.032, 0.29, 1.44, 0.058, SILL, OAK)


def roof():
    section("Shio | Kawara", HOUSE)
    for s in [-1, 1]:
        for x in (4.588 * s,):
            mesh([(x, -3.55, 5.79), (x, 3.55, 5.79), (x, 0, 7.41)], [(0, 1, 2) if x > 0 else (2, 1, 0)], WALL)
            box(x, 0, 6.35, 0.17, 0.15, 1.18, TIMBER, WALNUT)
            for h in range(6):
                box(x, 0, 6.21 + 0.081 * h, 0.21, 0.54, 0.052, FRAME)
        # Sloped sheets, stepped courses and raised seams
        with at(0, 2.03 * s, 6.555, pitch=-s * 0.416):
            box(0, 0, 0, 10.62, 4.51, 0.172, BASE, OAK)
            for j in range(19):
                box(0, s * (j * 0.236 - 2.104), 0.097, 10.644, 0.233, 0.063, tint(SLATE, rr(0.83, 1.19)), IRON)
                box(0, s * (j * 0.236 - 1.995), 0.113, 10.653, 0.022, 0.053, "4f6079", IRON)
            for j in range(43):
                box((j - 21) * 0.25, 0, 0.144, 0.023, 4.512, 0.021, "52627b", IRON)
            for a in [-1, 1]:
                box(a * 5.308, 0, 0.047, 0.126, 4.57, 0.244, "52424a")
                box(a * 5.342, 0, 0.162, 0.092, 4.58, 0.06, "7990a4", IRON)
            for i in range(26):
                box(-5.05 + i * 0.404, 0, -0.118, 0.08, 4.42, 0.087, "935e48", WALNUT)
        box(0, s * 4.09, 5.61, 10.71, 0.165, 0.19, FRAME, IRON)
        tube((-5.31, 4.186 * s, 5.56), (5.31, 4.186 * s, 5.56), 0.076, SLATE, IRON, n=8)
        for q in [-1, 1]:
            stroke(
                [
                    (q * 4.77, s * 4.146, 5.54),
                    (q * 4.77, s * 4.14, 5.24),
                    (q * 4.77, s * 3.52, 4.9),
                    (q * 4.77, s * 3.52, 0.05),
                    (q * 4.9, s * 3.52, -0.24),
                ],
                0.052,
                FRAME,
                IRON,
                n=8,
            )
            for z in [1.1, 2.93, 4.68]:
                cyl(q * 4.77, s * 3.52, z, 0.061, 0.045, "909098", IRON)
    tube((-5.46, 0, 7.58), (5.46, 0, 7.58), 0.155, SLATE, IRON, n=12)
    for i in range(24):
        x = -5.405 + i * 0.468
        tube((x, 0, 7.58), (x + 0.043, 0, 7.58), 0.17, "56617b", IRON, n=10)


def veranda():
    section("Shio | Balcony", PORCH)
    x, front, w, d = PLAN["slab"]["veranda"]
    box(x, -front, 2.76, w, d, 0.28, BASE, OAK)
    for j in range(14):
        box(0, -3.606 - j * 0.118, 2.917, 9.7, 0.111, 0.041, tint("b17c52", rr(0.77, 1.14)), OAK)
    for x in [-4.72, -0.017, 4.72]:
        box(x, -5.038, 1.21, 0.17, 0.186, 2.91, "805044", WALNUT)
        box(x, -5.038, -0.11, 0.31, 0.33, 0.42, "969199")
        for dx in [1, -1]:
            if abs(x + dx) < 5:
                beam((x, -5.038, 1.99), (x + 0.7 * dx, -5.038, 2.66), 0.11, BASE)
    for i in range(48):
        x = -4.78 + i * 0.203
        box(x, -5.081, 3.416, 0.031, 0.051, 0.966, FRAME, IRON)
    for i in range(5):
        box(-4.78 + i * 2.386, -5.081, 3.411, 0.086, 0.078, 0.996, BASE)
    for z in [3.04, 3.88]:
        box(0, -5.081, z, 9.7, 0.066, 0.05, FRAME, IRON)
        for x in [-4.78, 4.78]:
            box(x, -4.33, z, 0.074, 1.55, 0.05, FRAME, IRON)
            for j in range(8):
                box(x, -5.02 + 0.2 * j, 3.416, 0.043, 0.043, 0.92, FRAME, IRON)
    box(0, -5.082, 3.948, 9.747, 0.119, 0.079, SILL, OAK)
    box(0, -5.155, 2.72, 9.8, 0.08, 0.176, TIMBER)
    for i in range(9):
        box(-2.205, -3.74 - 0.14 * i, 0.021, 4.89, 0.136, 0.08, BOARD, OAK)
    porch = PLAN["porch"]
    for i in range(3):
        box(
            2.26,
            -(porch["edge"] - 0.515) - (porch["run"] - 0.114) * i,
            -0.058 - porch["rise"] * i,
            2.27 + 0.18 * i,
            1.03 + 0.228 * i,
            0.116,
            "aba4a5",
            CERAMIC,
        )
    for x in [-3.96, -0.51, 1.08, 3.58]:
        box(x, -3.706, 2.133, 0.19, 0.21, 0.316, FRAME, IRON)
        box(x, -3.761, 2.132, 0.172, 0.17, 0.245, "ffcc6d", LIT)
        for z in [2.02, 2.157, 2.237]:
            box(x, -3.86, z, 0.186, 0.03, 0.014, TIMBER)
    # Chaindrop glass bulbs above the street
    path = []
    for j in range(31):
        x = -4.72 + j * 0.314
        z = 2.645 - 0.27 * abs(sin(j * pi / 15))
        path.append((x, -5.205, z))
        if j % 2:
            cyl(x, -5.205, z - 0.044, 0.029, 0.085, FRAME)
            ball(x, -5.205, z - 0.12, 0.052, 0.052, 0.07, "ffc260", LIT, n=8, m=4)
    stroke(path, 0.012, FRAME, n=4)


def build():
    shell()
    steps()
    roof()
    veranda()
