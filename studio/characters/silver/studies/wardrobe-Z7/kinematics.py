import json
import struct
from pathlib import Path

import numpy as np
from numpy.linalg import norm
from scipy.spatial.transform import Rotation

SOURCE = Path(__file__).resolve().parent.parent / "wardrobe-Z6"


def glb(path):
    buf = Path(path).read_bytes()
    off = 20 + struct.unpack_from("<I", buf, 12)[0]
    d = json.loads(buf[20:off])

    def read(idx):
        a = d["accessors"][idx]
        v = d["bufferViews"][a["bufferView"]]
        k = {"VEC2": 2, "VEC4": 4, "VEC3": 3, "MAT4": 16, "SCALAR": 1}[a["type"]]
        return np.frombuffer(
            buf,
            dtype={5126: "f", 5121: "B", 5123: "H", 5125: "I"}[a["componentType"]],
            count=a["count"] * k,
            offset=off + 8 + v.get("byteOffset", 0) + a.get("byteOffset", 0),
        ).reshape(-1, k)

    return d, read


def design(a):
    return a * np.array([-971.0, -971.0, 971.0]) + [0.0, 985.0, 0.0]


def world(a):
    return (a - [0.0, 985.0, 0.0]) / [-971.0, -971.0, 971.0]


def normed(a):
    return a / np.maximum(norm(a, axis=-1, keepdims=True), 1e-15)


def transform(x, m):
    return np.einsum("ijk,ik->ij", m[:, :3, :3], x) + m[:, :3, 3]


def vectors(x, m):
    return np.einsum("ijk,ik->ij", m[:, :3, :3], x)


def skin(j, w, t):
    return np.einsum("ij,ijkl->ikl", w, rig[t][j])


def posed(x, m):
    return design(transform(world(x), m))


def to_local(y, m):
    return design(
        np.linalg.solve(m[:, :3, :3], (world(y) - m[:, :3, 3])[..., None])[..., 0]
    )


D, read = glb(SOURCE / "Silver-Coat-Z6.glb")
bones = D["skins"][0]["joints"]
names = [D["nodes"][k]["name"].replace(".", "") for k in bones]
bind = np.linalg.inv(
    read(D["skins"][0]["inverseBindMatrices"])
    .astype(float)
    .reshape(-1, 4, 4)
    .transpose(0, 2, 1)
)
clav = names.index("ClavicleR")
arm = names.index("UpperArmR")
chest = names.index("Chest")


def lift(i):
    # Reproduce Z6's two world-space axes. Rotate around the current
    # upper-arm head, which moves when the clavicle lifts.
    out = np.tile(np.eye(4), (len(names), 1, 1))

    def about(center, axis, angle):
        mat = np.eye(4)
        mat[:3, :3] = Rotation.from_rotvec(
            np.radians(angle * i / 20) * normed(np.array(axis))
        ).as_matrix()
        mat[:3, 3] = center - mat[:3, :3] @ center
        return mat

    c = about(bind[clav, :3, 3], [0, 0, -1.0], 4)
    u = about((c @ bind[arm])[:3, 3], [0.106, 0.0, -1.0], 22)
    out[clav] = c
    # All descendants of the upper arm move as a rigid chain here.
    queue = [bones[arm]]
    while queue:
        k = queue.pop()
        out[bones.index(k)] = u @ c
        queue.extend(D["nodes"][k].get("children", []))
    return out


rig = np.array([lift(i) for i in range(21)])
prim = D["meshes"][0]["primitives"][0]
attrs = {k: read(v) for k, v in prim["attributes"].items()}
# Z6 exports each quad in order as ABC, ACD. The second half of
# the vertices is the turned lining with identical original weights.
tri = read(prim["indices"]).reshape(-1, 6)
assert np.array_equal(tri[:, [0, 2]], tri[:, [3, 4]])
q = tri[:, [0, 1, 2, 5]]
p = design(attrs["POSITION"])
N = len(p) // 2
j = attrs["JOINTS_0"]
w = attrs["WEIGHTS_0"].astype(float)
o = p[:N]
assert np.max(abs(norm(o - p[N:], axis=1) - 0.64)) < 1e-4
fi = q[q.max(axis=1) < N]
edges = np.unique(
    np.sort(np.stack([fi.ravel(), np.roll(fi, 1, axis=1).ravel()], 1), axis=1), axis=0
)


def lengths(x, e=edges):
    return norm(x[e[:, 0]] - x[e[:, 1]], axis=1)


def mids(a, e=edges):
    return (a[e[:, 0]] + a[e[:, 1]]) / 2
