"""Build Face V4 study shapes on a copy of hair-v2/DeepSeek.blend.

Preserves all 13,389 Head vertices, all 4,514 Head|Line vertices, and all 21
legacy Head V3 shape keys bit-for-bit. Adds 25 new atomic Face V4 shape keys
covering mouth, jaw, cheeks, eyelids, and eyebrows, plus synchronized shape keys
on Head|Line so the anime outline follows every facial deformation cleanly.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils.kdtree import KDTree

OUT_DIR = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
OUT_DIR.mkdir(parents=True, exist_ok=True)
if (OUT_DIR / 'DeepSeek-FaceV4.blend').exists():
    raise FileExistsError('Choose a fresh directory for Face V4')


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def get_group_indices(obj, name):
    gid = obj.vertex_groups[name].index
    return np.array(
        [v.index for v in obj.data.vertices if any(g.group == gid for g in v.groups)],
        dtype=np.int32,
    )


def build():
    head = bpy.data.objects['Head']
    line = bpy.data.objects['Head | Line']
    mesh = head.data
    n_verts = len(mesh.vertices)

    basis = np.array([v.co[:] for v in mesh.vertices], dtype=np.float64) * 1000.0
    lbasis = np.array([v.co[:] for v in line.data.vertices], dtype=np.float64) * 1000.0

    # Read existing 21 Head V3 shape keys (in mm deltas)
    existing_keys = [k.name for k in head.data.shape_keys.key_blocks[1:]]
    existing_deltas = {}
    for kname in existing_keys:
        co = np.array([v.co[:] for v in head.data.shape_keys.key_blocks[kname].data], dtype=np.float64) * 1000.0
        existing_deltas[kname] = co - basis

    # Anatomical vertex groups
    scalp = get_group_indices(head, 'Scalp')
    mouth_rim = get_group_indices(head, 'Mouth | rim').reshape(9, 42)
    mouth_in = get_group_indices(head, 'Mouth | inside').reshape(6, 20)
    mouth_light = get_group_indices(head, 'Mouth | light')
    blush = get_group_indices(head, 'Blush')

    ring0 = basis[mouth_rim[0]]  # (42, 3) outer seam with Scalp
    ring8 = basis[mouth_rim[8]]  # (42, 3) inner lip line
    lip_cz = 1420.62
    half_w = float(ring8[0, 0])  # ~15.78 mm

    # Precompute exact per-vertex parametric radial fraction alpha[r, k] along ring0 -> ring8 in Basis!
    # Using each vertex's own neutral radial progression guarantees rings 0..8 NEVER overtake or cross each other!
    seg_vec = ring8 - ring0  # (42, 3)
    seg_len2 = np.sum(seg_vec * seg_vec, axis=1)  # (42,)
    alpha_rim = np.zeros((9, 42), dtype=np.float64)
    for r in range(9):
        rel = basis[mouth_rim[r]] - ring0
        proj = np.sum(rel * seg_vec, axis=1) / np.maximum(seg_len2, 1e-6)
        alpha_rim[r] = np.clip(proj, 0.0, 1.0)
    alpha_rim[0] = 0.0
    alpha_rim[8] = 1.0

    # Precompute Mouth | light attachment to underlying Mouth | rim skin (rings 3..6)
    # Each Mouth | light vertex finds its 3 nearest lower-lip Mouth | rim vertices so it ALWAYS rides
    # cleanly on top of the lower lip skin with preserved forward (-Y) clearance!
    rim_flat = mouth_rim[2:7].ravel()
    kd_mrim = KDTree(len(rim_flat))
    for i, vi in enumerate(rim_flat):
        kd_mrim.insert(basis[vi], int(vi))
    kd_mrim.balance()

    light_anchors = []
    for vi in mouth_light:
        hits = kd_mrim.find_n(basis[vi], 4)
        ids = np.array([h[1] for h in hits], dtype=np.int32)
        dists = np.array([max(h[2], 0.05) for h in hits], dtype=np.float64)
        w = (1.0 / dists)
        w /= w.sum()
        light_anchors.append((vi, ids, w))

    def mouth_surface_y(x, z):
        """True anime midline/cheek Y(x, z) fitted directly to Basis vertices (mm).
        In Blender: more negative Y = further forward; more positive Y = receding backward.
        Measured Basis midline:
          Z=1435.6 (dz=+15): Y=-102.21
          Z=1421.0 (dz=  0): Y= -98.10
          Z=1407.5 (dz=-13): Y= -94.70
          Z=1400.4 (dz=-20): Y= -93.17
          Z=1384.7 (dz=-36): Y= -88.52
        Slope is dY/dZ ≈ -0.275 (dropping Z recedes BACKWARD in +Y!).
        """
        u = x / half_w
        dz = z - lip_cz
        return -98.10 + 2.25 * (u * u) - 0.275 * dz + 0.0015 * (dz * dz)

    def apply_mouth_sculpt(delta, ring8_target, inside_target, radial_power=1.0, light_extra_y=-0.22, skin_follow=None):
        """Write collision-free deltas for Mouth|rim, Mouth|inside, and surface-tracked Mouth|light."""
        d8 = ring8_target - ring8  # (42, 3)
        # Apply smooth radial interpolation using exact parametric ring fraction alpha_rim[r, k]^radial_power
        # For r=6,7, alpha_rim is already ~0.92..0.97, guaranteeing ring7 ALWAYS moves with ring8 without overtaking!
        for r in range(1, 9):
            w = (alpha_rim[r] ** radial_power)[:, None]
            delta[mouth_rim[r]] += d8 * w

        # Gentle 1-pass Laplacian tangential smoothing on inner mid-rings (r=2..6) ONLY in X/Z if needed
        # (keeps mesh rings crisp and eliminates bunching near compressed corners!)
        if skin_follow is not None:
            skin_follow(delta)

        delta[mouth_in] += inside_target - basis[mouth_in]

        # Track Mouth | light strictly to the deformed Mouth | rim skin underneath + crisp forward clearance!
        for vi, ids, w in light_anchors:
            avg_d = np.sum(delta[ids] * w[:, None], axis=0)
            # Keep slight -Y forward clearance so light strip never clips into curved lip skin
            avg_d[1] += light_extra_y
            delta[vi] += avg_d

    def build_inside_from_lips(r8_pos, row_t, row_y_back, teeth_mm=None):
        """Construct strictly ordered, non-folding 6x20 Mouth | inside positions from target ring8 (42, 3).

        Guarantees row 0 > row 1 > row 2 > row 3 > row 4 > row 5 in Z at every column c=0..19,
        and strictly behind the lip line (+Y) with generous clearance near corners.
        """
        upper = r8_pos[1:21]           # (20, 3), +X to -X
        lower = r8_pos[41:21:-1]       # (20, 3), +X to -X
        gap = np.maximum(upper[:, 2] - lower[:, 2], 0.02)
        u_col = np.linspace(1.0, -1.0, 20)
        arch_depth = 1.0 - 0.45 * (u_col ** 4)

        out = np.zeros((6, 20, 3), dtype=np.float64)
        # Compute per-column strictly monotonic fractions ts[0..5] in (0, 1)
        ts = np.tile(np.array(row_t, dtype=np.float64)[:, None], (1, 20))
        if teeth_mm is not None:
            # Target crisp upper teeth band height (in mm), clamped safely to <= 32% of local mouth gap!
            t_teeth = np.clip(teeth_mm * (1.0 - 0.45 * (u_col ** 2)) / np.maximum(gap, 0.2), 0.09, 0.34)
            ts[0] = np.minimum(0.05, t_teeth * 0.22)
            ts[1] = t_teeth
            ts[2] = np.maximum(ts[1] + 0.08, row_t[2])
            ts[3] = np.maximum(ts[2] + 0.14, row_t[3])
            ts[4] = np.maximum(ts[3] + 0.14, row_t[4])
            ts[5] = np.maximum(ts[4] + 0.10, row_t[5])
            ts[5] = np.minimum(ts[5], 0.96)
            # Re-ensure strict monotonicity if clamped
            for r in range(4, 0, -1):
                ts[r] = np.minimum(ts[r], ts[r + 1] - 0.03)
            ts[0] = np.minimum(ts[0], ts[1] - 0.02)

        for r in range(6):
            t = ts[r][:, None]
            p = upper * (1.0 - t) + lower * t
            # Recess cleanly behind lip plane (+Y); near corners keep at least +0.45mm clearance
            p[:, 1] += np.maximum(row_y_back[r] * arch_depth, 0.42 if r in (0, 5) else 0.75)
            out[r] = p
        return out

    new_deltas = {}

    # =========================================================================
    # 1. Lip.Flat.L / Lip.Flat.R — Remove built-in +1.87mm smile curl -> flat -> frown
    # =========================================================================
    def make_lip_flat(side):
        d = np.zeros_like(basis)
        x8 = ring8[:, 0]
        t_left = smoothstep(x8, -5.0, 5.0)
        side_w = t_left if side == 'L' else (1.0 - t_left)
        u = np.abs(x8) / half_w

        target8 = ring8.copy()
        dz = (-3.40 * (u ** 1.65) + 0.35 * (1.0 - u * u)) * side_w
        dx = -np.sign(x8) * (1.35 * (u ** 1.5)) * side_w
        dy = -0.30 * (u ** 1.5) * side_w

        target8[:, 0] += dx
        target8[:, 1] += dy
        target8[:, 2] += dz

        inside = build_inside_from_lips(
            target8,
            row_t=[0.12, 0.26, 0.42, 0.60, 0.78, 0.90],
            row_y_back=[0.50, 0.95, 1.15, 1.50, 1.40, 0.65],
        )
        apply_mouth_sculpt(d, target8, inside, radial_power=0.95, light_extra_y=-0.18)
        return d

    new_deltas['Lip.Flat.L'] = make_lip_flat('L')
    new_deltas['Lip.Flat.R'] = make_lip_flat('R')

    # =========================================================================
    # 2. Lip.Pinch — Straining to hold back laughter (B2 拼命忍住: ┣━┫)
    # =========================================================================
    def make_lip_pinch():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        pinch_scale = 0.62   # ±15.78 -> ±9.78mm (-38% horizontal compression)
        seam_z = 1421.15

        for k in range(42):
            x0 = ring8[k, 0]
            nx = x0 * pinch_scale
            au = abs(x0) / half_w
            is_upper = 1 <= k <= 20
            is_lower = 22 <= k <= 41
            dc = min(k, 42 - k, abs(k - 21))
            if k in (0, 21):
                nz = seam_z
            else:
                flare = 0.38 * np.exp(-0.22 * ((dc - 1.5) ** 2)) if dc <= 5 else 0.0
                mid_tuck = 0.22 * (1.0 - au * au)
                nz = seam_z + mid_tuck + (0.09 + flare) * (1.0 if is_upper else -1.0)
            # Subtle inward press (+Y) at corners, keep lower lip flush/recessed behind upper lip
            ny = mouth_surface_y(nx, nz) - 0.45 * (1.0 - au * au) + 0.85 * (au ** 3)
            if is_lower:
                ny += 0.20 * (1.0 - au * au)
            target8[k] = [nx, ny, nz]

        upper = target8[1:21]
        lower = target8[41:21:-1]
        inside = np.zeros((6, 20, 3), dtype=np.float64)
        for c in range(20):
            if c in (0, 19):
                ts = [0.74, 0.83, 0.88, 0.92, 0.95, 0.98]
                yb = [0.75, 1.25, 1.45, 1.65, 1.60, 1.15]
            elif c in (1, 18):
                ts = [0.62, 0.76, 0.84, 0.89, 0.93, 0.97]
                yb = [0.75, 1.25, 1.45, 1.65, 1.60, 1.15]
            else:
                ts = [0.16, 0.30, 0.45, 0.62, 0.78, 0.90]
                yb = [0.75, 1.25, 1.45, 1.65, 1.60, 1.15]
            for r in range(6):
                p = upper[c] * (1.0 - ts[r]) + lower[c] * ts[r]
                p[1] += yb[r]
                inside[r, c] = p

        def pinch_dimple(delta):
            for r in range(2, 7):
                for k in range(42):
                    dc = min(k, 42 - k, abs(k - 21))
                    if dc <= 5:
                        wc = np.exp(-0.28 * (dc * dc)) * np.sin((r / 8.0) * np.pi)
                        delta[mouth_rim[r, k], 1] += 0.85 * wc

        apply_mouth_sculpt(d, target8, inside, radial_power=0.88, light_extra_y=-0.24, skin_follow=pinch_dimple)
        return d

    new_deltas['Lip.Pinch'] = make_lip_pinch()

    # =========================================================================
    # 3. Lip.Pout — Cute tiny puckered 'o' pout (A2 不服气 & '呜' phoneme)
    #    Feminine anime pout: upper lip leads softly forward, lower lip stays
    #    cleanly behind upper lip (NO underbite!).
    # =========================================================================
    def make_lip_pout():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        rx = 4.3
        rz_up = 2.05
        rz_lo = 2.05
        cz = 1420.3

        for k in range(42):
            if k <= 21:
                theta = (k / 21.0) * np.pi
                nx = rx * np.cos(theta)
                nz = cz + rz_up * (np.sin(theta) ** 0.82)
                # Gentle cute upper lip forward pout (-1.8mm)
                ny = mouth_surface_y(nx, nz) - 1.85 * (1.0 - 0.35 * (nx / rx) ** 2)
            else:
                theta = ((k - 21) / 21.0) * np.pi
                nx = -rx * np.cos(theta)
                nz = cz - rz_lo * (np.sin(theta) ** 0.82)
                # Lower lip puckers slightly less far forward than upper lip -> delicate feminine profile!
                ny = mouth_surface_y(nx, nz) - 1.25 * (1.0 - 0.35 * (nx / rx) ** 2)
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.10, 0.16, 0.34, 0.56, 0.76, 0.92],
            row_y_back=[0.52, 1.18, 2.05, 2.50, 2.10, 0.98],
        )
        apply_mouth_sculpt(d, target8, inside, radial_power=0.95, light_extra_y=-0.26)
        return d

    new_deltas['Lip.Pout'] = make_lip_pout()

    # =========================================================================
    # 4. Lip.Open.Laugh — Joyous anime D-shaped open laugh with CRISP UPPER TEETH
    #    & warm pink tongue (B4 笑出声!).
    #    Side profile: lower lip follows the true receding anime chin slope
    #    (+4.5mm cleanly behind upper lip -> ZERO protruding lower-lip shelf!).
    # =========================================================================
    def make_lip_open_laugh():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        rx = 18.8
        cz_corner = 1423.8

        for k in range(42):
            if k <= 21:
                u = np.cos((k / 21.0) * np.pi)
                nx = rx * u
                nz = 1423.25 + 0.55 * (u * u)
                ny = mouth_surface_y(nx, nz) - 0.25 * (1.0 - u * u)
            else:
                u = -np.cos(((k - 21) / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 2.15))
                nz = cz_corner - 16.4 * arch
                # Follow true receding jaw/chin slope + gentle inward tuck so lower lip sits cleanly behind upper!
                ny = mouth_surface_y(nx, nz) + 0.95 * arch
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.015, 0.21, 0.31, 0.48, 0.64, 0.93],
            row_y_back=[0.48, 0.92, 3.10, 3.50, 2.40, 0.98],
            teeth_mm=3.20,
        )

        # Smooth lower-lip cushion relaxation on mid rings r=3..7 so lower lip skin blends into chin with ZERO bulge!
        def smooth_lower_profile(delta):
            for r in range(2, 8):
                # Extra subtle backward Y relaxation right below lower lip center (k=25..38)
                t_r = np.sin((r / 8.0) * np.pi)
                for k in range(24, 40):
                    u_lo = np.sin(((k - 21) / 21.0) * np.pi)
                    delta[mouth_rim[r, k], 1] += 1.45 * (u_lo ** 1.4) * t_r

        apply_mouth_sculpt(d, target8, inside, radial_power=0.96, light_extra_y=-0.26, skin_follow=smooth_lower_profile)
        return d

    new_deltas['Lip.Open.Laugh'] = make_lip_open_laugh()

    # =========================================================================
    # 5. Lip.Open.Tall — Delighted vertical oval 'O/D' mouth (A3 惊喜 / 真有米饭?)
    #    Side profile: lower lip recedes smoothly along true chin slope!
    # =========================================================================
    def make_lip_open_tall():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        rx = 12.2
        cz_corner = 1419.6

        for k in range(42):
            if k <= 21:
                u = np.cos((k / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 1.9))
                nz = cz_corner + 5.6 * arch
                ny = mouth_surface_y(nx, nz) - 0.30 * arch
            else:
                u = -np.cos(((k - 21) / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 1.85))
                nz = cz_corner - 11.6 * arch
                ny = mouth_surface_y(nx, nz) + 1.05 * arch
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.04, 0.09, 0.21, 0.42, 0.58, 0.93],
            row_y_back=[0.48, 1.45, 3.10, 3.40, 2.30, 0.95],
        )

        def smooth_lower_profile(delta):
            for r in range(2, 8):
                t_r = np.sin((r / 8.0) * np.pi)
                for k in range(24, 40):
                    u_lo = np.sin(((k - 21) / 21.0) * np.pi)
                    delta[mouth_rim[r, k], 1] += 1.35 * (u_lo ** 1.4) * t_r

        apply_mouth_sculpt(d, target8, inside, radial_power=1.00, light_extra_y=-0.26, skin_follow=smooth_lower_profile)
        return d

    new_deltas['Lip.Open.Tall'] = make_lip_open_tall()

    # =========================================================================
    # 6. Lip.Open.Small — Sweet compact open smile (A4 藏不住了)
    # =========================================================================
    def make_lip_open_small():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        rx = 13.4
        cz_corner = 1422.5

        for k in range(42):
            if k <= 21:
                u = np.cos((k / 21.0) * np.pi)
                nx = rx * u
                nz = 1421.9 + 0.60 * (u * u)
                ny = mouth_surface_y(nx, nz) - 0.15 * (1.0 - u * u)
            else:
                u = -np.cos(((k - 21) / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 1.85))
                nz = cz_corner - 6.6 * arch
                ny = mouth_surface_y(nx, nz) + 0.55 * arch
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.05, 0.16, 0.30, 0.50, 0.68, 0.93],
            row_y_back=[0.46, 0.95, 2.15, 2.45, 1.75, 0.80],
        )
        apply_mouth_sculpt(d, target8, inside, radial_power=1.05, light_extra_y=-0.24)
        return d

    new_deltas['Lip.Open.Small'] = make_lip_open_small()

    # =========================================================================
    # 7. Lip.Open.Worry — Small tender downturned open mouth ⌢ (A1 听你说)
    # =========================================================================
    def make_lip_open_worry():
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        rx = 9.8
        cz_corner = 1419.1

        for k in range(42):
            if k <= 21:
                u = np.cos((k / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 1.75))
                nz = cz_corner + 3.55 * arch
                ny = mouth_surface_y(nx, nz) - 0.18 * arch
            else:
                u = -np.cos(((k - 21) / 21.0) * np.pi)
                nx = rx * u
                arch = max(0.0, 1.0 - (abs(u) ** 1.8))
                nz = cz_corner + 0.45 * arch
                ny = mouth_surface_y(nx, nz) + 0.45 * arch
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.07, 0.14, 0.34, 0.56, 0.76, 0.93],
            row_y_back=[0.65, 1.25, 2.00, 2.25, 1.75, 0.95],
        )
        apply_mouth_sculpt(d, target8, inside, radial_power=0.88, light_extra_y=-0.24)
        return d

    new_deltas['Lip.Open.Worry'] = make_lip_open_worry()

    # =========================================================================
    # 8. Lip.Slip.L / Lip.Slip.R — Sweet unilateral "almost couldn't hold it" leak
    # =========================================================================
    def make_lip_slip(side):
        d = np.zeros_like(basis)
        target8 = ring8.copy()
        sgn = 1.0 if side == 'L' else -1.0

        for k in range(42):
            x0, y0, z0 = ring8[k]
            u_signed = (x0 / half_w) * sgn
            w_act = smoothstep(u_signed, -0.15, 0.85)
            w_hold = smoothstep(-u_signed, -0.15, 0.85)
            is_upper = 1 <= k <= 20
            is_lower = 22 <= k <= 41

            nx = x0 * (1.0 - 0.12 * w_hold)
            base_z = z0 + 1.55 * (w_act ** 1.35) - 2.15 * (w_hold ** 1.5)
            crack = np.exp(-((u_signed - 0.42) / 0.40) ** 2) * w_act * smoothstep(1.0 - abs(u_signed), 0.04, 0.22)
            if is_upper:
                nz = base_z + 0.80 * crack
            elif is_lower:
                nz = base_z - 2.15 * crack
            else:
                nz = base_z
            ny = mouth_surface_y(nx, nz) + (0.45 * crack if is_lower else 0.0)
            target8[k] = [nx, ny, nz]

        inside = build_inside_from_lips(
            target8,
            row_t=[0.08, 0.19, 0.38, 0.58, 0.76, 0.92],
            row_y_back=[0.65, 1.20, 1.75, 2.00, 1.65, 0.95],
        )
        apply_mouth_sculpt(d, target8, inside, radial_power=1.08, light_extra_y=-0.24)
        return d

    new_deltas['Lip.Slip.L'] = make_lip_slip('L')
    new_deltas['Lip.Slip.R'] = make_lip_slip('R')

    # =========================================================================
    # 9. Jaw.Open — True chin & lower-jaw drop on Scalp + Mouth|rim + Mouth|light
    #    Balanced anatomical hinge (cy=-35, cz=1438, 4.6°) -> drops chin ~5.5mm Z
    #    with only ~2.6mm backward Y so chin flows smoothly right beneath the lower lip!
    # =========================================================================
    def make_jaw_open():
        d = np.zeros_like(basis)
        theta = np.deg2rad(4.6)
        cy_piv, cz_piv = -35.0, 1438.0

        for vi in scalp:
            x, y, z = basis[vi]
            wz = 1.0 - smoothstep(z, 1408.0, 1444.0)
            wy = 1.0 - smoothstep(y, -35.0, 5.0)
            w = wz * wy * smoothstep(z, 1356.0, 1374.0)
            if w <= 1e-4:
                continue
            dy_p = y - cy_piv
            dz_p = z - cz_piv
            a = theta * w
            ny = cy_piv + dy_p * np.cos(a) - dz_p * np.sin(a)
            nz = cz_piv + dy_p * np.sin(a) + dz_p * np.cos(a)
            nx = x * (1.0 - 0.018 * w)
            d[vi] = [nx - x, ny - y, nz - z]

        for r in range(6):
            ring_fade = 1.0 - smoothstep(r, 0.0, 4.8)
            for k in range(42):
                vi = mouth_rim[r, k]
                x, y, z = basis[vi]
                wz = 1.0 - smoothstep(z, 1406.0, 1422.0)
                wy = 1.0 - smoothstep(y, -35.0, 5.0)
                w = wz * wy * ring_fade
                if w <= 1e-4:
                    continue
                dy_p = y - cy_piv
                dz_p = z - cz_piv
                a = theta * w
                ny = cy_piv + dy_p * np.cos(a) - dz_p * np.sin(a)
                nz = cz_piv + dy_p * np.sin(a) + dz_p * np.cos(a)
                nx = x * (1.0 - 0.018 * w)
                d[vi] = [nx - x, ny - y, nz - z]

        for vi, ids, w in light_anchors:
            avg_d = np.sum(d[ids] * w[:, None], axis=0)
            avg_d[1] -= 0.44
            d[vi] += avg_d
        return d

    new_deltas['Jaw.Open'] = make_jaw_open()

    # =========================================================================
    # 10. Cheek.Puff.L / Cheek.Puff.R — Cute anime puffed cheeks (visibly rounds jawline!)
    # =========================================================================
    def make_cheek_puff(side):
        d = np.zeros_like(basis)
        sgn = 1.0 if side == 'L' else -1.0
        cx, cy, cz = 48.0 * sgn, -72.0, 1428.0

        def puff_field(vi, ring_fade=1.0):
            x, y, z = basis[vi]
            if x * sgn < 10.0:
                return None
            dx = (x - cx) / 25.0
            dy = (y - cy) / 30.0
            dz = (z - cz) / 22.0
            g = np.exp(-0.5 * (dx * dx + dy * dy + dz * dz))
            g *= smoothstep(x * sgn, 14.0, 26.0)
            g *= 1.0 - smoothstep(z, 1456.0, 1472.0)
            g *= smoothstep(z, 1384.0, 1405.0)
            g *= smoothstep(-y, 22.0, 48.0)
            g *= ring_fade
            if g < 1e-4:
                return None
            # Generous cute anime hamster-puff outward laterally & forward!
            return np.array([7.2 * sgn * g, -3.8 * g, -0.6 * g])

        for vi in scalp:
            v = puff_field(vi)
            if v is not None:
                d[vi] = v
        for r in range(5):
            rf = 1.0 - smoothstep(r, 0.0, 4.5)
            for k in range(42):
                vi = mouth_rim[r, k]
                v = puff_field(vi, rf)
                if v is not None:
                    d[vi] = v
        for vi in blush:
            v = puff_field(vi, 1.08)
            if v is not None:
                d[vi] = v
        return d

    new_deltas['Cheek.Puff.L'] = make_cheek_puff('L')
    new_deltas['Cheek.Puff.R'] = make_cheek_puff('R')

    # =========================================================================
    # 11. Cheek.Raise.L / Cheek.Raise.R — Joyful cheek apple lift
    # =========================================================================
    def make_cheek_raise(side):
        d = np.zeros_like(basis)
        sgn = 1.0 if side == 'L' else -1.0
        cx, cy, cz = 48.0 * sgn, -74.0, 1450.0

        def raise_field(vi, rf=1.0):
            x, y, z = basis[vi]
            if x * sgn < 12.0:
                return None
            dx = (x - cx) / 24.0
            dy = (y - cy) / 26.0
            dz = (z - cz) / 17.0
            g = np.exp(-0.5 * (dx * dx + dy * dy + dz * dz))
            g *= smoothstep(x * sgn, 16.0, 28.0)
            g *= 1.0 - smoothstep(z, 1468.0, 1478.0)
            g *= smoothstep(z, 1412.0, 1430.0)
            g *= smoothstep(-y, 35.0, 58.0) * rf
            if g < 1e-4:
                return None
            return np.array([1.4 * sgn * g, -2.0 * g, 2.4 * g])

        for vi in scalp:
            v = raise_field(vi)
            if v is not None:
                d[vi] = v
        for vi in blush:
            v = raise_field(vi, 1.05)
            if v is not None:
                d[vi] = v
        return d

    new_deltas['Cheek.Raise.L'] = make_cheek_raise('L')
    new_deltas['Cheek.Raise.R'] = make_cheek_raise('R')

    # =========================================================================
    # 12–14. EYE & EYELID CONTROLS (Zero rim folds, zero iris/sclera overlap!)
    # =========================================================================
    def build_eye_controls(side):
        prefix = f'Eye.{side} | '
        blink_d = existing_deltas[f'Blink.{side}']

        eye_rim = get_group_indices(head, prefix + 'rim').reshape(9, 46)
        lid_edge = get_group_indices(head, prefix + 'lid edge').reshape(2, 46)
        upper_lash = get_group_indices(head, prefix + 'upper lash')
        wing = get_group_indices(head, prefix + 'wing')
        lower_lash = get_group_indices(head, prefix + 'lower lash')
        accent = get_group_indices(head, prefix + 'accent')
        lower_acc = get_group_indices(head, prefix + 'lower accents')
        waterline = get_group_indices(head, prefix + 'waterline')
        crease = get_group_indices(head, prefix + 'crease')
        sclera_pts = basis[get_group_indices(head, prefix + 'sclera')]
        iris_pts = basis[get_group_indices(head, prefix + 'iris')]
        glints_pts = basis[get_group_indices(head, prefix + 'glints')]
        eye_inner_pts = np.vstack([sclera_pts, iris_pts, glints_pts])

        kd_inner = KDTree(len(eye_inner_pts))
        for i, pt in enumerate(eye_inner_pts):
            kd_inner.insert((pt[0], pt[2], 0.0), i)
        kd_inner.balance()

        def ensure_clearance(pos_arr, min_margin=0.95):
            out = pos_arr.copy()
            for idx in range(len(out)):
                x, y, z = out[idx]
                _, nearest_i, dist_xz = kd_inner.find((x, z, 0.0))
                if dist_xz < 4.5:
                    inner_y = eye_inner_pts[nearest_i, 1]
                    max_y = inner_y - min_margin
                    if y > max_y:
                        out[idx, 1] = max_y
            return out

        def eye_u(x_arr):
            ax = np.abs(x_arr)
            return np.clip((ax - 47.75) / 22.25, -1.2, 1.2)

        # ---- 12. Lid.Happy.L/R (Ultra-gentle +1.4mm smooth smile-arch enhancement over Blink) ----
        # Preserves original Blink eye position & seamless outer wing flow (zero upward eye migration or kink!).
        d_happy = blink_d.copy()
        rim_arch_r = np.array([0.0, 0.12, 0.26, 0.44, 0.62, 0.78, 0.89, 0.96, 1.0])

        def happy_arch_offset(pts_blink, scale=1.0):
            u = eye_u(pts_blink[:, 0])  # -1 inner corner, 0 center, +1 outer corner
            dome = np.maximum(0.0, 1.0 - (u * u))
            corner_fade = smoothstep(u, -0.96, -0.45) * (1.0 - smoothstep(u, 0.72, 0.99))
            dz = (1.4 * (dome ** 1.35) * corner_fade) * scale
            dy = -0.10 * dome * corner_fade * scale
            out = np.zeros_like(pts_blink)
            out[:, 1] = dy
            out[:, 2] = dz
            return out

        for r in range(1, 9):
            idxs = eye_rim[r]
            pts_b = basis[idxs] + d_happy[idxs]
            d_happy[idxs] += happy_arch_offset(pts_b, rim_arch_r[r])
        for row in range(2):
            idxs = lid_edge[row]
            pts_b = basis[idxs] + d_happy[idxs]
            d_happy[idxs] += happy_arch_offset(pts_b, 1.0)
        for grp in [upper_lash, wing, lower_lash, accent, lower_acc, waterline, crease]:
            pts_b = basis[grp] + d_happy[grp]
            d_happy[grp] += happy_arch_offset(pts_b, 1.0)

        for grp in [eye_rim[1:].ravel(), lid_edge.ravel(), waterline]:
            p_final = ensure_clearance(basis[grp] + d_happy[grp], min_margin=0.95)
            d_happy[grp] = p_final - basis[grp]

        # ---- 13. Lid.Squint.L/R (Delicate sweet lower-lid smile lift — NEVER hides bright blue lower iris!) ----
        # Only rises ~0.27 * Blink (~3.4mm) so the luminous sky-blue lower iris & sparkles stay 100% bright & pure!
        d_squint = np.zeros_like(basis)
        k_lower_w = np.zeros(46, dtype=np.float64)
        k_upper_w = np.zeros(46, dtype=np.float64)
        for k in range(46):
            if 24 <= k <= 45:
                t = np.sin(((k - 23) / 23.0) * np.pi)
                k_lower_w[k] = 0.27 * (t ** 0.85)
            elif 1 <= k <= 22:
                t = np.sin((k / 23.0) * np.pi)
                k_upper_w[k] = 0.08 * (t ** 0.90)
            elif k == 0:
                k_lower_w[k] = 0.03
            elif k == 23:
                k_lower_w[k] = 0.02

        for r in range(1, 9):
            for k in range(46):
                vi = eye_rim[r, k]
                w = k_lower_w[k] + k_upper_w[k]
                d_squint[vi] = blink_d[vi] * w
        for row in range(2):
            for k in range(46):
                vi = lid_edge[row, k]
                w = k_lower_w[k] + k_upper_w[k]
                d_squint[vi] = blink_d[vi] * w

        for grp in [waterline, lower_acc]:
            for vi in grp:
                u = eye_u(basis[vi, 0])
                t = max(0.0, 1.0 - u * u)
                d_squint[vi] = blink_d[vi] * (0.26 * (0.35 + 0.65 * t))
        for vi in lower_lash:
            if blink_d[vi, 2] > 0:
                d_squint[vi] = blink_d[vi] * 0.24
            else:
                d_squint[vi] = blink_d[vi] * 0.04

        for grp in [upper_lash, crease, accent]:
            for vi in grp:
                d_squint[vi] = blink_d[vi] * 0.08
        for vi in wing:
            d_squint[vi] = blink_d[vi] * 0.03 + np.array([0.0, 0.0, 0.30])

        for grp in [eye_rim[1:].ravel(), lid_edge.ravel(), waterline]:
            p_final = ensure_clearance(basis[grp] + d_squint[grp], min_margin=0.95)
            d_squint[grp] = p_final - basis[grp]

        # ---- 14. Lid.Firm.L/R (Bright crisp upper lid ONLY — ZERO lower-lid lift!) ----
        d_firm = np.zeros_like(basis)
        for r in range(1, 9):
            for k in range(46):
                vi = eye_rim[r, k]
                if 1 <= k <= 22:
                    t = np.sin((k / 23.0) * np.pi)
                    d_firm[vi] = blink_d[vi] * (0.30 * (t ** 0.78))
        for row in range(2):
            for k in range(46):
                vi = lid_edge[row, k]
                if 1 <= k <= 22:
                    t = np.sin((k / 23.0) * np.pi)
                    d_firm[vi] = blink_d[vi] * (0.30 * (t ** 0.78))
        for grp in [upper_lash, crease, accent]:
            for vi in grp:
                u = eye_u(basis[vi, 0])
                t = max(0.0, 1.0 - 0.55 * u * u)
                d_firm[vi] = blink_d[vi] * (0.29 * t)
        for vi in wing:
            d_firm[vi] = blink_d[vi] * 0.10

        for grp in [eye_rim[1:].ravel(), lid_edge.ravel(), waterline]:
            p_final = ensure_clearance(basis[grp] + d_firm[grp], min_margin=0.95)
            d_firm[grp] = p_final - basis[grp]

        return d_happy, d_squint, d_firm

    for side in ('L', 'R'):
        dh, ds, df = build_eye_controls(side)
        new_deltas[f'Lid.Happy.{side}'] = dh
        new_deltas[f'Lid.Squint.{side}'] = ds
        new_deltas[f'Lid.Firm.{side}'] = df

    # =========================================================================
    # 15–16. EYEBROW CONTROLS — Fit smooth front-forehead surface Y(x, z)!
    #    (Strictly filtered to front face Y < -40 so it NEVER matches back of skull!)
    # =========================================================================
    front_mask = (basis[scalp, 1] < -40.0) & (basis[scalp, 2] > 1485.0) & (basis[scalp, 2] < 1560.0)
    forehead_pts = basis[scalp][front_mask]
    # Fit smooth symmetric polynomial y_surf(x, z) = c0 + c1*x^2 + c2*(z-1525) + c3*(z-1525)^2 + c4*x^4
    fx = forehead_pts[:, 0] / 70.0
    fz = (forehead_pts[:, 2] - 1525.0) / 30.0
    A_fh = np.column_stack([np.ones_like(fx), fx * fx, fz, fz * fz, fx ** 4, (fx * fx) * fz])
    fh_coef, _, _, _ = np.linalg.lstsq(A_fh, forehead_pts[:, 1], rcond=None)

    def forehead_y(x, z):
        ux = x / 70.0
        uz = (z - 1525.0) / 30.0
        return (
            fh_coef[0]
            + fh_coef[1] * (ux * ux)
            + fh_coef[2] * uz
            + fh_coef[3] * (uz * uz)
            + fh_coef[4] * (ux ** 4)
            + fh_coef[5] * (ux * ux) * uz
        )

    def build_brow_controls(side):
        sgn = 1.0 if side == 'L' else -1.0
        brow = get_group_indices(head, f'Eye.{side} | brow')
        bp = basis[brow]
        ax = np.abs(bp[:, 0])
        t = np.clip((ax - 22.7) / (70.9 - 22.7), 0.0, 1.0)

        # Preserve each brow vertex's exact neutral front-offset from the smooth forehead surface!
        orig_y_offset = bp[:, 1] - np.array([forehead_y(x, z) for x, _, z in bp])

        # ---- Brow.Furrow (determined / pouting / effortful inward-down slant, clearly visible below bangs!) ----
        d_furrow = np.zeros_like(basis)
        for i, vi in enumerate(brow):
            x, y, z = bp[i]
            ti = t[i]
            # Inner drops -13.5mm (down to Z~1515, cleanly visible above inner eye!), outer drops -2.5mm!
            nz = z + (-13.5 * ((1.0 - ti) ** 1.15) - 2.5 * ti)
            nx = x - sgn * (2.2 * (1.0 - ti))
            ny = forehead_y(nx, nz) + orig_y_offset[i]
            d_furrow[vi] = [nx - x, ny - y, nz - z]

        # ---- Brow.Worry (sweet tender 八字眉 — inner clearly visible below bangs, outer softly down) ----
        d_worry = np.zeros_like(basis)
        for i, vi in enumerate(brow):
            x, y, z = bp[i]
            ti = t[i]
            # Inner sits at -7.8mm (clearly visible in clear forehead space above inner eye!), outer at -16.5mm -> crisp tender 八字眉!
            nz = z + (-7.8 * (1.0 - ti) - 16.5 * (ti ** 1.15))
            nx = x - sgn * (1.5 * (1.0 - ti))
            ny = forehead_y(nx, nz) + orig_y_offset[i]
            d_worry[vi] = [nx - x, ny - y, nz - z]

        return d_furrow, d_worry

    for side in ('L', 'R'):
        dfur, dwor = build_brow_controls(side)
        new_deltas[f'Brow.Furrow.{side}'] = dfur
        new_deltas[f'Brow.Worry.{side}'] = dwor

    # Write ALL 25 new shape keys onto Head
    all_new_names = list(new_deltas.keys())
    for name in all_new_names:
        key = head.data.shape_keys.key_blocks.get(name) or head.shape_key_add(name=name, from_mix=False)
        key.slider_min = 0.0
        key.slider_max = 1.0
        co_m = (basis + new_deltas[name]) / 1000.0
        key.data.foreach_set('co', co_m.astype(np.float32).ravel())
    head.active_shape_key_index = 0
    head.data.update()

    # Synchronize Head | Line shape keys with Head
    surf_groups = {'Scalp', 'Mouth | rim', 'Eye.L | rim', 'Eye.R | rim', 'Nose'}
    vg_names = [g.name for g in head.vertex_groups]
    surf_indices = np.array(
        [v.index for v in mesh.vertices if any(vg_names[g.group] in surf_groups for g in v.groups)],
        dtype=np.int32,
    )
    kd_surf = KDTree(len(surf_indices))
    for i, vi in enumerate(surf_indices):
        kd_surf.insert(basis[vi], int(vi))
    kd_surf.balance()

    line_to_head = np.array([kd_surf.find(co)[1] for co in lbasis], dtype=np.int32)
    if not line.data.shape_keys:
        line.shape_key_add(name='Basis', from_mix=False)

    all_head_deltas = {**existing_deltas, **new_deltas}
    line_deltas = {}
    for kname, hdelta in all_head_deltas.items():
        ld = hdelta[line_to_head]
        if np.max(np.abs(ld)) > 0.01:
            line_deltas[kname] = ld
            lkey = line.data.shape_keys.key_blocks.get(kname) or line.shape_key_add(name=kname, from_mix=False)
            lkey.slider_min = -1.0 if kname == 'LookSide' else 0.0
            lkey.slider_max = 1.0
            lco_m = (lbasis + ld) / 1000.0
            lkey.data.foreach_set('co', lco_m.astype(np.float32).ravel())
    line.active_shape_key_index = 0
    line.data.update()

    blend_out = OUT_DIR / 'DeepSeek-FaceV4.blend'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_out), compress=True)

    def to_gltf_m(arr_mm):
        m = arr_mm / 1000.0
        out = np.empty_like(m, dtype=np.float32)
        out[:, 0] = m[:, 0]
        out[:, 1] = m[:, 2]
        out[:, 2] = -m[:, 1]
        return out

    manifest = {
        'headVertexCount': int(n_verts),
        'lineVertexCount': int(len(lbasis)),
        'legacyKeys': existing_keys,
        'newKeys': all_new_names,
        'lineKeys': list(line_deltas.keys()),
    }
    (OUT_DIR / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    to_gltf_m(basis).tofile(OUT_DIR / 'head_basis.f32')
    to_gltf_m(lbasis).tofile(OUT_DIR / 'line_basis.f32')
    np.stack([to_gltf_m(new_deltas[k]) for k in all_new_names], axis=0).tofile(OUT_DIR / 'head_new_deltas.f32')
    np.stack([to_gltf_m(line_deltas[k]) for k in manifest['lineKeys']], axis=0).tofile(OUT_DIR / 'line_deltas.f32')
    print(f'Built Face V4 cleanly: {len(all_new_names)} new Head keys, {len(line_deltas)} synced Head|Line keys')


if __name__ == '__main__':
    build()
