"""Quasistatic local/global cloth projection on the outer layer of the Z6 coat."""

import time

import scipy.sparse as sp
from scipy.sparse.linalg import splu

from kinematics import (
    N,
    arm,
    chest,
    edges,
    fi,
    j,
    lengths,
    mids,
    norm,
    normed,
    np,
    o,
    p,
    posed,
    rig,
    skin,
    to_local,
    w,
)


def step(x):
    y = x.clip(0.0, 1.0)
    return y * y * (3.0 - 2.0 * y)


def bell(x):
    return np.exp(-x * x)


def caliper(y, r):
    return np.percentile(y, [0, 2, 50, 95, 98, 100]).round(r)


def eprint(*args):
    print(*args, flush=True)


ax, h, d = o.T

shell = (ax > 30) & (h < 331) & (h > 164)
pinned = 1 - step((ax - 32) / 21) * step((h - 168) / 18) * step((328 - h) / 44)
# Keep the shoulder straps, collar and lapel seats exactly in place.
pinFront = step((d - 11) / 21) * step((67 - ax) / 11)
pinRear = step((-d - 27) / 15) * step((74 - ax) / 18)
pinTop = step((199 - h) / 12) * step((96 - ax) / 7)
pins = np.maximum.reduce([pinned, pinFront, pinRear, pinTop])
free = shell & (pins < 1)
I = np.where(free)[0]
active = fi[free[fi].any(1)]
diag = np.vstack([active[:, [0, 2]], active[:, [1, 3]]])
e = edges[free[edges].any(1)]
links = np.vstack([e, diag])
K = len(links)
zero = lengths(o, links)


def incidence(links):
    a, b = links.T
    ll = len(a)
    return sp.csr_matrix(
        (np.tile([1.0, -1.0], ll), np.stack((a, b), 1).ravel(), 2 * np.arange(ll + 1)),
        shape=(ll, len(o)),
    )


C = incidence(links)
E = incidence(e)
F = C[:, I]
# Membrane springs, diagonal shear links and isotropic bend regularization.
k = (1.35 / zero.clip(0.76, 2.75)) ** 1.2
k[len(e) :] *= 0.58
s, z, r = mids(o, links).T
k *= 1 + 4.8 * bell((s - 67) / 16) * bell((z - 261) / 22) * bell((r + 21) / 27)
L = (E.T @ sp.diags((1.15 / zero[: len(e)].clip(0.75, 2.6)) ** 1.25) @ E).tocsr()
L = L[np.where(L.diagonal() > 0)[0]]
B = L[:, I]
lap = (B.T @ B).tocsc()
pos = 0.00031 + 0.16 * pins[I] ** 3
pos += 0.043 * (step((ax[I] - 93) / 13) * step((h[I] - 228) / 43))
pos += 0.073 * step((207 - h[I]) / 17.0)
stiff = 1.4
proj = (F.T @ sp.diags(k)).tocsr()
H = splu((proj @ F + stiff * lap + sp.diags(pos)).tocsc(), permc_spec="MMD_AT_PLUS_A")
aa, bb, cc = mids(o).T
pit = (aa > 54) & (aa < 88) & (bb > 228) & (bb < 285)
zone = (aa > 42) & (bb > 163) & (bb < 310)
cap = (aa > 61) & (bb < 213)
lens = lengths(o)


def stats(x):
    st = lengths(x) / lens
    for label, mask in [("pit", pit), ("sleeve", zone), ("crown", cap)]:
        print(
            label,
            caliper(st[mask], 3),
            "mean abs",
            round(abs(st[mask] - 1).mean(), 4),
            flush=True,
        )


def normals(x):
    n = np.cross(x[fi[:, 2]] - x[fi[:, 0]], x[fi[:, 3]] - x[fi[:, 1]])
    v = np.stack(
        [np.bincount(fi.ravel(), z.repeat(4), minlength=N) for z in n.T], axis=1
    )
    return normed(v)


def sag(t):
    # The interior of the armpit is in tension. Keep the ridges on
    # the slack sides of the sleeve head, with shorter pleats on the back.
    u = ax - 71
    side = step((d + 12) / 15)
    rear = step((-d - 27) / 15)

    def tuck(v, w):
        return bell(v / w) - 0.73 * bell((v - w * 1.25) / (w * 0.86))

    r = (
        (0.92 - 0.37 * t)
        * tuck(h - 241 + 0.84 * u + 0.007 * u * u, 4.1)
        * bell((u - 8) / 16)
        * side
    )
    r += (
        (0.48 + 0.76 * t)
        * tuck(h - 251 + 0.55 * u - 0.007 * u * u, 3.8)
        * bell((u - 12) / 17)
        * side
    )
    r += (
        (0.66 + 0.63 * t)
        * tuck(h - 245 + 1.08 * u - 0.016 * u * u, 3.8)
        * bell((u - 10) / 14)
        * rear
    )
    r += 0.68 * t * tuck(h - 260 + 0.64 * u, 4.5) * bell((u - 17) / 17) * rear
    r += (
        0.76
        * t
        * tuck(h - 201 + 0.64 * d + 0.36 * (ax - 95), 4.5)
        * bell((d + 6) / 22)
        * step((ax - 78) / 15)
    )
    # A short diagonal ridge follows the changing compression at the
    # anterior armhole, with a second ridge terminating before the pit.
    r += (
        (0.48 + 2.38 * t)
        * tuck(h - 226 + 0.75 * u - 0.006 * u * u - 5 * t, 4.7)
        * bell((u - 6) / 18)
        * side
    )
    r += (
        (0.30 + 1.85 * t)
        * tuck(h - 246 + 0.38 * u - 1.3 * t, 3.7)
        * bell((u - 15) / 18)
        * side
    )
    r += (
        (0.42 + 2.78 * t)
        * tuck(h - 232 + 0.77 * u - 0.003 * u * u, 4.9)
        * bell((u - 12) / 20)
        * rear
    )
    r += (
        0.94
        * t
        * tuck(h - 212 + 0.38 * (d + 18), 5.8)
        * bell((d + 18) / 23)
        * step((ax - 82) / 13)
    )
    # A small, staggered compression fold when the arm is down, and a
    # broader fan spreading from the front notch as the arm comes up.
    r += (
        (0.96 + 0.88 * t)
        * tuck(h - 237 + 0.38 * u + 0.004 * u * u, 4.35)
        * bell((u - 7) / 18)
        * side
    )
    r += (
        (0.62 + 0.48 * t)
        * tuck(h - 219 + 0.91 * u - 0.004 * u * u, 4.95)
        * bell((u - 12) / 16)
        * side
    )
    r += (
        (0.98 + 0.87 * t)
        * tuck(h - 244 + 0.87 * u - 0.011 * u * u, 4.7)
        * bell((u - 9) / 17)
        * rear
    )
    r += (
        (0.52 + 0.42 * t)
        * tuck(h - 228 + 0.63 * u + 0.006 * u * u, 4.3)
        * bell((u - 10) / 16)
        * rear
    )
    # Keep the apex clear. Secondary folds terminate within the sleeve.
    r += 1.2 * t * tuck(h - 253 + 0.18 * u, 4.15) * bell((u - 16) / 16) * side
    return r * (1 - pins) * free * 1.21


def solve(t, rounds=265):
    start = time.perf_counter()
    m = skin(j[:N], w[:N], t)
    base = posed(o, m)
    # Suppress the sharp change in gradients left by linear skinning at the pit.
    warm = base.copy()
    wt = (
        step((h - 204) / 30)
        * step((298 - h) / 28)
        * (1 - pins)
        * step((89 - ax) / 14)
        * step((ax - 48) / 10)
    )
    g = E.T @ E
    degree = np.maximum(g.diagonal(), 1.0)
    for i in range(22):
        warm -= 0.8 * (g @ warm) * (wt * (t / 20) / degree)[:, None]
    goal = warm + normals(warm) * sag(t / 20.0)[:, None]
    X = goal.copy()
    # Minimize stretch and shear at each pose by alternating projection
    # onto rest edge lengths and an implicit sparse bending solve.
    grad = C @ goal
    delta = np.zeros((len(I), 3))
    for count in range(rounds):
        vec = grad + F @ delta
        target = normed(vec) * zero[:, None]
        nxt = H.solve(proj @ (target - grad))
        delta += 1.52 * (nxt - delta)
    # Strain limiting. Share excess tension through the connected fabric.
    # Use the same positive-definite bending preconditioner, accepting slack.
    for count in range(145):
        vec = grad + F @ delta
        size = norm(vec, axis=1)
        excess = (1.0 - 1.092 * zero / size).clip(min=0.0) + 0.72 * (
            1.0 - 0.916 * zero / size
        ).clip(max=0.0)
        if np.max(abs(excess)) < 0.001:
            break
        delta -= 1.49 * H.solve(proj @ (vec * excess[:, None]))
    X[I] += delta
    # Fair the normal component only. Use cotangent-like radial weights so
    # the narrow edge loops on the turned side do not imprint the broad fold.
    lapw = E.T @ sp.diags(1 / zero[: len(e)] ** 1.45) @ E
    fmask = (
        (1 - pins) * step((ax - 37) / 19) * step((315 - h) / 32) * step((h - 172) / 11)
    )
    gain = 0.58 * fmask / np.maximum(lapw.diagonal(), 1.0)
    gain *= 0.92 * step((ax - 72) / 13) + 0.05 * step((72 - ax) / 12)
    for i in range(3):
        n = normals(X)
        avg = lapw @ X
        X -= n * ((n * avg).sum(1) * gain)[:, None]
    # Apply the metric bounds again after fairing.
    delta = X[I] - goal[I]
    for _ in range(32):
        vec = grad + F @ delta
        size = norm(vec, axis=1)
        excess = (1 - 1.093 * zero / size).clip(min=0) + 0.75 * (
            1 - 0.909 * zero / size
        ).clip(max=0)
        delta -= 1.4 * H.solve(proj @ (vec * excess[:, None]))
    X[I] = goal[I] + delta
    # Transport the lining by the surface rotation, preserving the
    # original signed thickness. Bake the result before skinning.
    corrected = p.copy()
    corrected[I] = to_local(X[I], m[I])
    inner = posed(p[N:], m)
    n = normals(X)
    bn = normals(base)
    moved = (
        inner + (X - base) + (base - 0.64 * n - inner) * ((1 - pins) * free)[:, None]
    )
    corrected[N + I] = to_local(moved[I], m[I])
    eprint(
        t,
        "time",
        round(time.perf_counter() - start, 2),
        "delta",
        caliper(norm(X[I] - base[I], axis=1), 2),
        "normal alignment",
        np.min((n * bn).sum(1)),
    )
    stats(X)
    return corrected - p


def fit_weights(delta):
    # Fit the skinning gradient before baking residual correctives. Both panels
    # of the solidified cloth use the same weights, including at the armhole.
    rest = o
    old = skin(j[:N], w[:N], 20)
    at_full = posed(rest, old)
    arm_at_full = posed(rest, np.broadcast_to(rig[20, arm], old.shape))
    desired = posed(rest + delta[:N], old)
    vec = arm_at_full - rest
    gain = (vec * (desired - at_full)).sum(1) / ((vec * vec).sum(1) + 1.0)
    gain *= step((h - 185) / 38) * step((321 - h) / 40) * step((ax - 38) / 17)
    jj = j.copy()
    ww = w.copy()
    for i in I:
        if abs(gain[i]) < 0.00001:
            continue
        weights = {int(b): float(v) for b, v in zip(j[i], w[i]) if v > 1e-8}
        oldArm = weights.pop(arm, 0)
        ratio = float(np.clip(oldArm + gain[i], 0, 1))
        if not weights:
            weights[chest] = 1.0
        others = sum(weights.values())
        pairs = [(b, v * (1 - ratio) / others) for b, v in weights.items()]
        pairs.append((arm, ratio))
        top = sorted(pairs, key=lambda x: -x[1])[:4]
        ww[i] = 0
        jj[i] = 0
        for slot, (b, v) in enumerate(top):
            jj[i, slot] = b
            ww[i, slot] = v
        ww[i] /= ww[i].sum()
    ww[N:] = ww[:N]
    jj[N:] = jj[:N]
    return jj, ww.astype("f")


def bake():
    from scipy.spatial import cKDTree

    offsets = [solve(t) for t in range(0, 21, 5)]
    jj, ww = fit_weights(offsets[-1])
    # The draped side shares the relaxed folds only. The cape pins and
    # shoulder board stay clear. Transfer by nearest surface interpolation.
    left = np.flatnonzero((ax < -48) & (h > 193) & (h < 290))
    dist, near = cKDTree(o).query(o[left] * [-1, 1, 1], k=6)
    wt = 1 / (0.15 + dist**2)
    wt /= wt.sum(1, keepdims=True)
    factor = (
        0.86
        * step((h[left] - 193) / 27)
        * step((290 - h[left]) / 22)
        * step((-ax[left] - 48) / 16)
    )
    mirror = (
        np.einsum("ij,ijk->ik", wt, offsets[0][near]) * [-1, 1, 1] * factor[:, None]
    )
    keys = []
    for t, delta in zip(range(0, 21, 5), offsets):
        m = skin(j, w, t)
        new = skin(jj, ww, t)
        dx = delta.copy()
        a = np.r_[I, I + N]
        dx[a] = to_local(posed(p[a] + delta[a], m[a]), new[a]) - p[a]
        dx[left] = mirror
        dx[left + N] = mirror
        keys.append(dx)
    return jj, ww, np.stack(keys)
