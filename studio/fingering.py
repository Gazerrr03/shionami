"""Play shapes for the original hands, in metres. One key for each end of
the fret span on the left, another pair for the picking stroke on the right.
The mesh and all nails keep their original topology.
"""

from math import cos, sin

from mesh import V


def bend(t, edge, abcd):
    """Cubic finger centre line with thickness perpendicular to the tangent."""
    a, b, c, d = (V(pair) for pair in abcd)
    u = 1 - t
    p = a * (u**3) + b * (3 * t * u * u) + c * (3 * t * t * u) + d * (t**3)
    along = ((b - a) * (u * u) + (c - b) * (2 * u * t) + (d - c) * (t * t)).normalized()
    return p.x + along.y * edge, p.y - along.x * edge


def finger(side, v, i, y, length, weight):
    t = max(0.0, min(1.0, (-v.z - 0.066) / (length + 0.01)))
    if t == 0:
        return v
    edge = side * v.x + 0.015 * t * t
    spread = -v.y + y * (0.05 + 0.252 * t)
    if side < 0:
        # Pick with the index pad. The other fingers curl above the strings.
        spread -= i * 0.0033 * min(1, t * 3)
        tips = [(0.108 + 0.003 * weight, 0.044 + 0.014 * weight), (0.094, 0.043), (0.084, 0.037), (0.076, 0.03)]
        d, x = bend(t, edge, [(0.064, 0), (0.095, 0.001), (0.112 - 0.005 * i, 0.016), tips[i]])
        return V((x, -spread, -d - 0.002))

    # D-shape voicing. The index presses the top three strings, the
    # middle finger is a fret higher on B. Weight grows towards the nut.
    u, w = bend(
        t,
        edge,
        [
            (0.042, 0.074),
            [(0.019, 0.057), (0.018, 0.109), (0.015, 0.112), (0.019, 0.106)][i],
            [(0.006, 0.067), (0.003, 0.088), (0.011, 0.102), (0.017, 0.101)][i],
            [(-0.007, 0.064), (0.010, 0.0561), (0.017, 0.079), (0.024, 0.087)][i],
        ],
    )
    if i < 2:
        w += (0.00208 * (1 - weight) + (0.00065 if i == 0 else 0)) * min(1, t * 4)
    span = 0.0229 + 0.0115 * weight
    spot = [0.0264, 0.0264 - span, -0.019 - 0.012 * weight, -0.036 - 0.010 * weight][i]
    spread += (spot + y) * t * t * (3 - 2 * t)
    bent = wrist(u, w, spread)
    # Let the finger leave the palm before turning its cross section.
    root = max(0, min(1, (-v.z - 0.064) / 0.018))
    return v.lerp(bent, root * root * (3 - 2 * root))


def wrist(u, w, spread):
    """Invert the fretting wrist basis in src/game/guitar.ts."""
    alpha = 0.677
    x = (u - 0.092) * sin(alpha) + (w - 0.034) * cos(alpha)
    z = (u - 0.092) * cos(alpha) - (w - 0.034) * sin(alpha) - 0.002
    return V((x, -spread, z))


def thumb(side, v, radial):
    if side < 0:
        t = max(0, min(1, (-v.y - 0.027) / 0.054))
        return v + V((0.014, 0.023, -0.008)) * t
    if radial is None:
        return v
    # Oppose the fretting fingers from behind the neck.
    t = max(0, min(1, -radial.z / 0.076))
    u, w = bend(t, -radial.x, [(0.071, 0.043), (0.042, -0.002), (0.037, 0.009), (0, 0.0106)])
    return wrist(u, w, 0.025 - 0.009 * t - radial.y)
