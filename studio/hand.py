"""Continuous palm and fingernail surfaces. Measurements in metres."""

from math import cos, sin, pi

import fingering
import mesh as kit
from mesh import V, Y, at, ball, grid, lerp, mix, norm, profile, section, signed
from face import SKIN, PEACH, BODY


def capped(rows, colors):
    """Leave the first ring for the joins, close the final one in place."""
    base = grid(rows, colors, SKIN, True, True)
    stop = base + len(rows) * len(rows[0])
    kit.current.faces.append(tuple(range(stop - len(rows[0]), stop)))
    kit.current.smooth.append(True)
    return base


def fingertip(path, side, r):
    """Use the same surface for the nail and pad, even in a tight chord."""
    # Extra samples across the nail, fewer under the fingertip. Positive
    # radial direction points away from the palm on either hand.
    half = (0, 0.266, 0.529, 0.621, 1.25, 1.88, 2.51, pi)
    angles = half + tuple(-a for a in half[-2:0:-1])
    widths = [1.074, 1.082, 1.0, 0.934, 0.967, 0.91, 0.842, 0.865, 0.837, 0.74, 0.44, 0.23]
    blush = [0.12, 0.18, 0.13, 0.073, 0.34, 0.109, 0.061, 0.378, 0.197, 0.28, 0.43, 0.357]
    rows, colors = [], []
    for j, point in enumerate(path):
        normal = norm(V(path[max(0, j - 1)]) - V(path[min(len(path) - 1, j + 1)]))
        x = norm(Y.cross(normal)) * side
        y = normal.cross(x)
        pad = 1.218 if j < 2 else 1.0
        ring = [V(point) + r * widths[j] * (cos(a) * x * pad - sin(a) * y) for a in angles]
        if j == 0:
            # The openings at the knuckles sit side by side with a small
            # web between them. The dorsal sides follow the same winding.
            ring = [
                V(
                    (
                        side * 0.0122 * signed(cos(a), 0.65),
                        point[1] - side * 0.008 * sin(a),
                        -0.066 - 0.004 * sin(a) ** 6,
                    )
                )
                for a in angles
            ]
        elif j == 1:
            ring = [V((v.x, point[1] + 0.86 * (v.y - point[1]), v.z)) for v in ring]
        skin = [mix(PEACH, "e9837b", min(0.68, blush[j] + sin(a) ** 4 * 0.148)) for a in angles]
        rows.append(ring)
        colors.append(skin)
    # Inlay the crescent and the pearl highlight between the last two
    # knuckles. No floating decals or separate white ellipsoids.
    for t, dye in ((0.93, "ffded1"), (0.75, "ffcdc6"), (0.37, "ffc4bd"), (0.085, "f9b1ac")):
        row, shades = [], []
        for k, a in enumerate(angles):
            point = lerp(rows[8][k], rows[-3][k], t)
            color = mix(colors[8][k], colors[-3][k], t)
            if abs(a) < (0.42 if t > 0.89 or t < 0.15 else 0.56):
                point += norm(point - lerp(path[8], path[9], t)) * 0.00034
                color = "ffede1" if k == 1 and 0.3 < t < 0.8 else dye
            row.append(point)
            shades.append(color)
        rows.insert(9, row)
        colors.insert(9, shades)
    # Keep a bend ring near the base so
    # an extended index and a curled ring finger divide smoothly.
    rows.insert(2, [lerp(a, b, 0.48) for a, b in zip(rows[1], rows[2])])
    colors.insert(2, [mix(a, b, 0.48) for a, b in zip(colors[1], colors[2])])
    return capped(rows, [v for band in colors for v in band])


def palm(side):
    # Match the 9 points across the back and 5 across the pad of each
    # finger. The outline narrows at the wrist inside the cuff.
    levels = [
        (-0.056, 0.014, 0.0365, 0.14),
        (-0.047, 0.016, 0.037, 0.16),
        (-0.032, 0.018, 0.035, 0.19),
        (-0.009, 0.018, 0.031, 0.21),
        (0.006, 0.019, 0.029, 0.28),
        (0.018, 0.018, 0.026, 0.33),
        (0.031, 0.011, 0.016, 0.4),
        (0.034, 0.006, 0.010, 0.59),
    ]
    rows, colors = [], []
    for z, rx, ry, shade in levels:
        row = []
        for direction, count in ((side, 36), (-side, 20)):
            for k in range(count):
                y = direction * ((k + 0.5) * 2 / count - 1)
                x = direction * (1 - abs(y) ** 3.2) ** (1 / 3.2)
                row.append((rx * x, ry * y, z))
                colors.append(mix(PEACH, "ee918a", shade * 0.84 + y * y * 0.127))
        rows.append(row)
    return capped(rows, colors)


def bridge(hand, side, base, fingers):
    """Join the wrist and four shafts with shared vertices. All five poses
    then use the same skin, even when the finger directions diverge."""

    def face(indices):
        hand.faces.append(tuple(indices))
        hand.smooth.append(True)

    fingers = fingers if side > 0 else fingers[::-1]
    outer = [f + k for f in fingers for k in (4, 3, 2, 1, 0, 13, 12, 11, 10)]
    outer += [f + k for f in fingers[::-1] for k in (9, 8, 7, 6, 5)]
    for i, a in enumerate(outer):
        j = (i + 1) % len(outer)
        face((a, outer[j], base + j, base + i))
    for a, b in zip(fingers, fingers[1:]):
        face((a + 10, a + 9, b + 5, b + 4))
    # A hole or a reversed face here can become visible only in a flexed
    # pose. Check all edges while the original vertex indices are available.
    edges = set()
    for loop in hand.faces:
        for a, b in zip(loop, loop[1:] + loop[:1]):
            if a == b or (a, b) in edges:
                raise ValueError("Overlapping edge in " + hand.name)
            edges.add((a, b))
    if any((b, a) not in edges for a, b in edges):
        raise ValueError("Unclosed palm in " + hand.name)


def wrap_finger(s, v, y, length, radius):
    """Bend the nail and pad round the glazed cup as a single surface."""
    t = max(0, min(1, (-v.z - 0.067) / length))
    # The fingertips travel further along the arc, including the nail beds.
    angle = 0.382 + (-v.z - 0.067) / 0.079
    edge = (s * v.x + 0.015 * t**2) * (0.76 + 0.24 * min(1, t * 6))
    height = -v.y + y * (0.048 + t * 0.174) - 0.003 + 0.148 * (-v.z - 0.067)
    # Match the tapered glaze. Preserve pad thickness near the knuckles.
    r = 0.0487 + height / 21 + radius * (1.18 - 0.39 * t) + edge
    # Invert the wrist pose in src/game/tea.ts. X includes chest width.
    x = s * (r * cos(angle) / 0.905 - 0.102)
    z = r * sin(angle) + 0.027
    u = cos(0.65) * x + s * sin(0.65) * z
    w = cos(0.65) * z - s * sin(0.65) * x
    return V(
        (u, -cos(0.2) * (height + 0.015) + sin(0.2) * w, -sin(0.2) * (height + 0.015) - cos(0.2) * w - 0.002)
    )


def build(s, name):
    hand = section("Hand" + name, BODY, (0.254 * s, -0.062, 0.79), "Lower" + name)
    with at(0.254 * s, -0.062, 0.792, -s * 0.28):
        base = palm(s)
        fingers = []
        # 'cup' is for relaxed fingers or offering a palm. 'tea' follows
        # the drinking vessel when the wrists turn together.
        bends = hand.keys.setdefault("cup", {})
        grip = hand.keys.setdefault("tea", {})
        play = hand.keys.setdefault("play", {})
        pressure = hand.keys.setdefault("pressure", {})
        local = kit.matrix.inverted()
        for j, point in enumerate(hand.verts):
            v = local @ point
            v.x -= s * 0.0003 * min(1, max(0, -v.z / 0.065))
            grip[j] = kit.matrix @ v
        for i, h in enumerate([0.066, 0.077, 0.07, 0.054]):
            y = -0.0264 + 0.0173 * i
            r = [0.0093, 0.0096, 0.0091, 0.0082][i]
            path = [
                (0, y, -0.066),
                (0, y * 1.044, -0.073),
                (-s * 0.001, y * 1.102, -0.07 - h * 0.248),
                (-s * 0.002, y * 1.15, -0.07 - h * 0.408),
                (-s * 0.003, y * 1.167, -0.07 - h * 0.47),
                (-s * 0.004, y * 1.196, -0.07 - h * 0.52),
                (-s * 0.006, y * 1.21, -0.07 - h * 0.627),
                (-s * 0.009, y * 1.248, -0.07 - h * 0.778),
                (-s * 0.01, y * 1.254, -0.07 - h * 0.816),
                (-s * 0.014, y * 1.298, -0.07 - h),
                (-s * 0.015, y * 1.302, -0.075 - h),
                (-s * 0.015, y * 1.302, -0.076 - h),
            ]
            first = len(hand.verts)
            fingers.append(fingertip(path, s, r))
            for j in range(first, len(hand.verts)):
                v = local @ hand.verts[j]
                reach = max(0, -v.z - 0.067)
                a = min(1, reach / h) * (0.846 + 0.076 * i)
                # Arc centred at the base knuckle. Reduce splay as fingers close.
                x = v.x - s * reach * sin(a * 0.58)
                z = v.z + reach * (1 - cos(a * 0.64))
                bends[j] = kit.matrix @ V((x, v.y - (v.y - y) * 0.46, z))
                grip[j] = kit.matrix @ wrap_finger(s, v, y, h, r)
                play[j] = kit.matrix @ fingering.finger(s, v, i, y, h, 0)
                pressure[j] = kit.matrix @ fingering.finger(s, v, i, y, h, 1)
        bridge(hand, s, base, fingers)
        first = len(hand.verts)
        ball(-0.007 * s, -0.023, -0.026, 0.014, 0.016, 0.026, "ffcebd", SKIN, n=11, m=7)
        joint = len(hand.verts)
        with at(-0.007 * s, -0.025, -0.021, pitch=-0.794, roll=s * 0.214):
            thumb = kit.matrix.inverted()
            levels = [
                (-0.076, 0.001, 0.001),
                (-0.074, 0.006, 0.006),
                (-0.07, 0.009, 0.009),
                (-0.062, 0.01, 0.0098),
                (-0.052, 0.0098, 0.01),
                (-0.049, 0.0101, 0.0104),
                (-0.047, 0.01, 0.0098),
                (-0.031, 0.0107, 0.011),
                (-0.022, 0.013, 0.014),
                (0.002, 0.015, 0.016),
                (0.009, 0.012, 0.011),
            ]
            gradient = [0.43, 0.35, 0.27, 0.107, 0.038, 0.33, 0.12, 0.07, 0.17, 0.34, 0.13]
            profile(0, 0, levels, [mix(PEACH, "e98177", t) for t in gradient for i in range(12)], SKIN, 12)
            ball(s * 0.0092, 0, -0.063, 0.0018, 0.0064, 0.0075, "ffd0cc", SKIN, n=8, m=5, power=0.75)
        for j in range(first, len(hand.verts)):
            v = local @ hand.verts[j]
            curl = max(0, -v.y - 0.029)
            bends[j] = kit.matrix @ V((v.x - s * 0.48 * curl, v.y + 0.423 * curl, v.z - 0.24 * curl))
            grip[j] = kit.matrix @ V((v.x - s * 0.52 * curl, v.y + 0.535 * curl, v.z + 0.733 * curl))
            radial = thumb @ hand.verts[j] if j >= joint else None
            play[j] = pressure[j] = kit.matrix @ fingering.thumb(s, v, radial)
