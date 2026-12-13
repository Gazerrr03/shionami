"""Opaque painted crowns and foreground leaves, with no transparent sorting in stereo."""

from math import cos, sin, sqrt, tau

from mesh import (
    CANOPY,
    LEAF,
    PAPER,
    V,
    Z,
    choice,
    grid,
    lerp,
    mesh,
    mix,
    norm,
    rr,
    tint,
)


def spray(p, r, c, leaves=22):
    # A flattened, scalloped crown. The cool, shaded centre sits behind sprays
    # of leaves, tilted to catch the light at the silhouette.
    p = V(p)
    n = 10
    start = rr(0, tau)
    rows = []
    colors = []
    shade = mix(c, "164958", 0.57)
    crown = mix(c, "9cb74c", 0.24)
    for height, radius in [(-0.69, 0.077), (-0.35, 0.82), (0.146, 0.946), (0.573, 0.642), (0.709, 0.067)]:
        row = []
        for i in range(n):
            a = start + tau * i / n + 0.155 * height + rr(-0.064, 0.064)
            shape = radius * r * (0.99 + 0.103 * sin(3 * a) + rr(-0.148, 0.133))
            dz = height * r + rr(-0.117, 0.117) * radius * r
            row.append(p + V((cos(a) * shape, sin(a) * shape, dz)))
            colors.append(tint(mix(shade, crown, max(0, min(1, 0.43 + height * 0.57))), rr(0.63, 1.04)))
        rows.append(row)
    grid(rows, colors, CANOPY, True, True)
    # Spread samples across the canopy with a golden angle so they don't all
    # collect on one side. A few leafy triangles at the rim hide the scaffold.
    for i in range(leaves):
        a = start + 2.39996 * i
        b = -0.64 + 1.694 * (i + rr(0.03, 0.964)) / leaves
        d = V((cos(a), sin(a), 0))
        lateral = Z.cross(d)
        s = sqrt(max(0.02, 1 - b * b))
        base = p + (d * s + Z * (0.681 * b)) * r * rr(0.857, 1.02)
        lit = mix(shade, crown, 0.47 + 0.48 * b)
        color = tint(lit, rr(0.89, 1.695))
        length = r * rr(0.196, 0.371)
        for j in [-1, 0, 1]:
            front = d * (0.89 - 0.339 * abs(j)) + lateral * (j * 0.678)
            tip = base + length * (front + Z * (rr(-0.92, 0.357) + b * 0.61))
            mid = lerp(base, tip, 0.54) + Z * 0.058 * r
            side = Z.cross(front) * r * rr(0.079, 0.133)
            sunlit = tint(mix(color, "d9d973", 0.104 * max(0, b)), rr(0.81, 1.17))
            mesh(
                [base, mid - side, tip, mid + side],
                [(0, 1, 2), (2, 3, 0)],
                [tint(color, 0.65), sunlit, tint(sunlit, 1.15), tint(sunlit, 0.89)],
                LEAF,
                True,
            )


def hydrangea(x, y, size):
    p = V((x, y, -0.212 + size * 0.514))
    spray(p, size, choice(["307863", "367363", "3b8560", "3c7958"]), 23)
    # Seven small domes per plant. Each floret shares its centre with four
    # coloured petals. Keep the deeper colours at the base of the blooms.
    for i in range(7):
        a = i * 2.4
        b = 0.153 + i * 0.169
        direction = V((cos(a) * cos(b), sin(a) * cos(b), sin(b)))
        pos = p + size * (direction * 0.929 + Z * (0.235 - 0.229 * b))
        radius = size * rr(0.206, 0.274)
        hue = choice(["6979d5", "8d9fea", "6a98ed", "c67fae", "95acff", "a084d8"])
        right = norm(direction.cross(Z))
        up = direction.cross(right)
        for j in range(11):
            t = 2.39996 * j + a
            w = 0.15 + 0.082 * j
            out = right * cos(t) + up * sin(t)
            facing = direction * sqrt(1 - w * w) + out * w
            q = pos + facing * radius
            side = norm(facing.cross(out))
            cross = facing.cross(side)
            s = radius * rr(0.336, 0.499)
            pigment = mix(hue, "ffe7df", rr(0.064, 0.311) + 0.12 * facing.z)
            # A narrow notch between the petals reads even at a distance.
            points = [q - facing * s * 0.197]
            colors = [tint(hue, 0.763)]
            for k in range(8):
                angle = k * tau / 8 + t
                v = side * cos(angle) + cross * sin(angle)
                points.append(q + v * s * (0.536 if k % 2 else 1.16) + facing * s * 0.198)
                colors.append(tint(pigment, rr(0.963, 1.354) if not k % 2 else 0.876))
            mesh(points, [(0, k + 1, (k + 1) % 8 + 1) for k in range(8)], colors, PAPER, True)


def verge(x1, x2):
    # Varied low, folded leaves between the round flower heads.
    for j in range(round((x2 - x1) * 12)):
        p = V((rr(x1, x2), rr(-6.829, -6.667), -0.201))
        base = choice(["277762", "6b944c", "37745b", "428663"])
        for k in range(4):
            direction = V((rr(-0.262, 0.262), rr(-0.077, 0.081), rr(0.114, 0.444)))
            edge = V((-0.034, rr(-0.03, 0.016), 0.014))
            q = p + direction * 0.573
            mid = q - V((0, 0.028, 0.016))
            lighter = mix(base, "dded6a", rr(0.046, 0.234))
            mesh(
                [p, q - edge, mid, q + edge, p + direction],
                [(0, 1, 2), (0, 2, 3), (1, 4, 2), (2, 4, 3)],
                [tint(base, 0.662), base, lighter, base, tint(lighter, 1.11)],
                LEAF,
                True,
            )
