from math import cos, exp, pi, sin, tau

from face import GOLD, HAIR, HEAD, HONEY, JEWEL, LIGHT, LOCK, mm
from mesh import (
    V,
    ball,
    choice,
    grid,
    mesh,
    mix,
    norm,
    rr,
    section,
    smooth_points,
    tube,
)

DEEP = "172047"
MID = "284884"
INKBLUE = "111631"
SURF = "379fba"
TIPS = "69dad6"


def stroke_lock(points, width, c=MID, thickness=0.27, front=(0, -1, 0), wave=0.2, sides=9):
    """Sweep an elliptical cross-section perpendicular to the local tangent."""
    path = list(smooth_points(points, 4))
    out = V(front)
    colors = []
    rows = []
    for i, p in enumerate(path):
        t = i / (len(path) - 1)
        d = norm(path[min(len(path) - 1, i + 1)] - path[max(0, i - 1)])
        w = norm(out.cross(d))
        n = norm(d.cross(w))
        f = (1 - t**2.2) ** 0.886
        wide = width * (0.008 + (0.41 + 0.22 * min(1, 4 * t) + sin(pi * t) * 0.53) * f)
        row = []
        for j in range(sides):
            a = tau * j / sides
            pos = p + (w * cos(a) + n * sin(a) * thickness) * wide
            row.append(mm(*pos))
            base = mix(DEEP, c, min(1, 0.18 + 0.89 * max(0, sin(a)) + 0.39 * t))
            base = mix(base, TIPS, max(0, (t - 0.589) / 0.411) ** 2 * wave)
            edge = max(0, min(1, (0.48 - sin(a)) * 1.2))
            light = exp(-((pos.z - 166 + 4 * cos(a)) ** 2) / 63) * max(0, sin(a))
            base = mix(base, "739ae9", light * 0.54)
            colors.append(mix(base, INKBLUE, edge * 0.62))
        rows.append(row)
    grid(rows, colors, LOCK, True, True)


def cap():
    section("Crown", HAIR, HEAD, "Head")
    rows = []
    colors = []
    # From crown to nape. A shorter hairline at the front leaves the face clear.
    for j in range(20):
        t = j / 19
        row = []
        for i in range(72):
            a = tau * i / 72
            side = max(0, min(1, (0.838 - cos(a)) * 2.682))
            u = t * (1.491 + 0.673 * side)
            h = 138 + 124 * cos(u) - side * (48 + 8 * sin(9 * a)) * t**4
            w = (110 + 6 * side) * sin(u) + 3.43 * side * t
            x = w * sin(a)
            y = 6 - (112 + 11 * side) * cos(a) * sin(u) + side * 12 * t**4
            row.append(mm(x, y, h))
            colors.append(mix(DEEP, MID, 0.48 + 0.137 * sin(a * 27) + 0.124 * cos(a * 19)))
        rows.append(row)
    grid(rows, colors, LOCK, True, True, True)
    nape = []
    colors = []
    for i, (h, w, d) in enumerate([(100, 108, 118), (49, 108, 113), (16, 106, 105), (-4, 97, 96), (-19, 87, 91)]):
        row = []
        for j in range(59):
            a = 1.37 + (tau - 2.74) * j / 58
            row.append(mm(w * sin(a), 11 - d * cos(a), h + sin(11 * a) * i * 2))
            colors.append(mix(DEEP, "3298b7", (0.52 + 0.27 * sin(14 * a)) * (i / 4) ** 3))
        nape.append(row)
    grid(nape, colors, LOCK, True, flip=True)
    # Back layers, darker underlayer with bright inner colour at the tips.
    for i in range(21):
        a = 0.965 + i * (tau - 1.93) / 20
        s, c = sin(a), cos(a)
        offset = rr(-0.16, 0.16)
        h = rr(-54, -14)
        path = [
            (12 * s, 8 - 17 * c, 258),
            (72 * s, 8 - 78 * c, 228),
            (108 * s, 5 - 119 * c, 178),
            (115 * s, 5 - 127 * c, 107),
            (118 * s, 8 - 121 * c, 43),
            (sin(a + offset) * 116, 8 - cos(a + offset) * 111, h * 0.41),
            (sin(a + offset + 0.118) * 86, 15 - cos(a + offset + 0.118) * 92, h),
        ]
        stroke_lock(
            path, rr(18, 28), choice([MID, "213969", "315c99", "22578b"]), 0.39, (s, -c, 0.12), rr(0.22, 0.65), 9
        )


def fringe():
    section("Fringe", HAIR, (0, -0.042, 1.649), "Head")
    # Asymmetric parted fringe. Each lock has an actual tip, edge and underside.
    for path, w, color in [
        (
            [(-21, -27, 247), (20, -64, 231), (62, -69, 204), (87, -65, 165), (95, -54, 129), (87, -56, 91)],
            26,
            "243f78",
        ),
        (
            [(-23, -37, 251), (17, -76, 226), (54, -88, 189), (71, -85, 151), (73, -78, 119), (65, -85, 109)],
            21,
            "335798",
        ),
        ([(-19, -42, 245), (-56, -60, 220), (-84, -63, 181), (-92, -53, 144), (-78, -67, 116)], 23, "284782"),
        ([(-18, -49, 246), (-42, -79, 217), (-61, -91, 179), (-65, -89, 138), (-57, -88, 118)], 21, "2e5899"),
        ([(-23, -50, 248), (-21, -83, 225), (-37, -103, 176), (-44, -104, 137), (-32, -102, 120)], 18, "305494"),
        ([(-21, -46, 245), (-4, -85, 221), (24, -105, 182), (51, -104, 145), (64, -94, 129)], 24, "284781"),
        ([(-23, -47, 249), (2, -89, 219), (17, -112, 181), (32, -113, 146), (49, -106, 133)], 19, "345993"),
        ([(-24, -52, 245), (-13, -92, 217), (-8, -113, 176), (6, -112, 130), (18, -108, 113)], 22, "2b4e8d"),
        ([(-21, -69, 235), (-27, -103, 203), (-29, -115, 156), (-22, -108, 129), (-24, -104, 116)], 9, "365ea1"),
        ([(-24, -63, 242), (-9, -102, 207), (-3, -121, 169), (-1, -117, 136), (-5, -111, 123)], 6, "31558d"),
    ]:
        stroke_lock(path, w, color, 0.34, wave=0.143)
    # Fine fly-aways cross larger shapes.
    for path in [
        [(-15, -91, 222), (8, -115, 196), (44, -114, 166), (70, -101, 122)],
        [(-39, -81, 221), (-53, -105, 184), (-55, -106, 144), (-67, -96, 114)],
        [(-62, -83, 191), (-82, -89, 165), (-85, -72, 122), (-80, -71, 95)],
        [(-25, -64, 234), (-29, -93, 214), (-27, -119, 170), (-10, -118, 126)],
    ]:
        stroke_lock(path, 2.29, "5377b8", 0.32, wave=0.05, sides=6)
    # Two unruly wisps at the part
    stroke_lock(
        [(-36, -33, 237), (-25, -29, 258), (6, -23, 280), (43, -11, 279), (59, -5, 269)], 6, "38659e", 0.38
    )
    stroke_lock([(-28, 3, 239), (-19, -8, 265), (-29, -28, 279), (-49, -34, 267)], 3.5, "294f89", 0.4)


def sides():
    for s in [-1, 1]:
        name = "R" if s > 0 else "L"
        section("Tress" + name, HAIR, (s * 0.085, -0.033, 1.599), "Head")
        locks = [
            (
                [
                    (73, -38, 212),
                    (99, -50, 168),
                    (108, -50, 97),
                    (118, -53, 14),
                    (136, -36, -28),
                    (157, -24, -31),
                ],
                21,
                "203666",
                0.52,
            ),
            (
                [(66, -61, 209), (89, -71, 168), (91, -66, 106), (96, -69, 37), (102, -81, -16), (89, -82, -49)],
                17,
                "2c518d",
                0.69,
            ),
            (
                [
                    (85, -46, 182),
                    (102, -60, 160),
                    (109, -64, 112),
                    (116, -83, 41),
                    (113, -89, 3),
                    (104, -87, -21),
                ],
                9,
                "457ab5",
                0.637,
            ),
            ([(90, -3, 172), (121, -31, 109), (131, -44, 58), (139, -41, 21), (153, -26, 12)], 9, "285591", 0.4),
            ([(78, -71, 172), (85, -83, 99), (81, -88, 60), (86, -96, 32), (83, -97, 11)], 4.4, "3d609c", 0.519),
            (
                [(98, -21, 139), (111, -35, 63), (116, -43, 21), (121, -73, -13), (105, -98, -64)],
                10.33,
                "207391",
                0.82,
            ),
        ]
        for points, w, c, wave in locks:
            stroke_lock(
                [(s * x, y, z + (rr(-7, 7) if z < 10 else 0)) for x, y, z in points],
                w,
                c,
                0.407,
                (s * 0.63, -1, 0.075),
                wave,
            )
    section("Tidepin", JEWEL, HEAD, "Head")
    # Two enamel bars set into the right temple and a five-pointed star.
    for i in range(2):
        a = mm(69 + i * 4, -96 + i, 143 - 8 * i)
        b = mm(96 + i * 3, -78, 163 - 8 * i)
        tube(a, b, 0.002466, HONEY, GOLD, n=8)
        ball(*a, 0.003, 0.003, 0.003, "ffe2a0", GOLD, n=8, m=4)
    center = mm(84, -92, 149)
    pts = [center]
    for i in range(10):
        a = i * pi / 5 + 0.24
        r = 0.01277 if i % 2 == 0 else 0.005826
        pts.append(center + V((sin(a) * r, sin(a) * r * 0.418, cos(a) * r)))
    mesh(pts, [(0, i % 10 + 1, i) for i in range(1, 11)], "ffe699", GOLD)
    ball(*center, 0.0039, 0.004, 0.0039, "fff6de", LIGHT, n=9, m=5)


def build():
    cap()
    fringe()
    sides()
