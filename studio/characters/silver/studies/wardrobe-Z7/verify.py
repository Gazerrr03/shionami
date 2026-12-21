"""Reopen the Z7 Blender scene and compare the actual 21 right-arm poses."""

import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

folder = Path(__file__).resolve().parent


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


def arrays(prim, read):
    return [
        read(prim["attributes"][name]) for name in ["POSITION", "JOINTS_0", "WEIGHTS_0"]
    ]


def shell(doc):
    (n,) = [n for n in doc["nodes"] if n.get("extras", {}).get("unit") == "coat"]
    (prim,) = doc["meshes"][n["mesh"]]["primitives"]
    return prim


def matrix_at(i, animation, doc, read):
    # The three TRS channels affect all descendants. Test the matrices from
    # the exported animation, independent of Blender's property drivers.
    skin = doc["skins"][0]
    joint = {node: k for k, node in enumerate(skin["joints"])}
    inverse = read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    mats = np.zeros_like(inverse)

    def visit(k, acc):
        n = doc["nodes"][k]
        q = animation[k][i] if k in animation else n.get("rotation", [0, 0, 0, 1])
        local = Matrix.LocRotScale(
            Vector(n.get("translation", [0, 0, 0])),
            Quaternion((q[3], *q[:3])),
            Vector(n.get("scale", [1, 1, 1])),
        )
        parent = acc @ local
        if k in joint:
            mats[joint[k]] = np.array(parent) @ inverse[joint[k]]
        for kid in n.get("children", []):
            visit(kid, parent)

    for n in doc["scenes"][0]["nodes"]:
        visit(n, Matrix.Identity(4))
    assert np.allclose(mats[:, 3, 3], 1)
    return mats


def skinned(mats, p, j, w):
    m = np.einsum("ij,ijkl->ikl", w, mats[j])
    return np.einsum("ijk,ik->ij", m[:, :3, :3], p) + m[:, :3, 3]


def graph(points, indices):
    return BVHTree.FromPolygons((points * 971).tolist(), indices, all_triangles=True)


def blender_pose(arm, coat, i):
    arm["Z7 Lift"] = i / 20
    arm.update_tag()
    bpy.context.view_layer.update()
    eva = coat.evaluated_get(bpy.context.evaluated_depsgraph_get())
    p = np.empty((len(eva.data.vertices), 3), "f")
    eva.data.vertices.foreach_get("co", p.ravel())
    return p[:, [0, 2, 1]] * [1, 1, -1]


def check():
    scene = bpy.context.scene
    arm = scene.objects["Silver | FK"]
    coat = scene.objects["Jacket | tailored shell"]
    assert len(coat.data.materials) == 1
    old, r0 = glb(folder.parent / "wardrobe-Z6" / "Silver-Coat-Z6.glb")
    single, rs = glb(folder / "Silver-Coat-Z7.glb")
    doc, read = glb(folder / "Silver-DRESS-Z7.glb")
    assert len(doc["meshes"]) == 421 and len(doc["skins"][0]["joints"]) == 52
    a, b, c = shell(old), shell(single), shell(doc)
    assert np.array_equal(r0(a["indices"]), read(c["indices"]))
    for k in c["attributes"]:
        assert np.array_equal(rs(b["attributes"][k]), read(c["attributes"][k]))
    for l, r in zip(b["targets"], c["targets"]):
        for k in l:
            assert np.array_equal(rs(l[k]), read(r[k]))
    rest, j0, w0 = arrays(a, r0)
    x, j, w = arrays(c, read)
    assert np.allclose(w.sum(1), 1, atol=1e-6)
    deltas = np.stack([read(t["POSITION"]) for t in c["targets"]])
    (clip,) = doc["animations"]
    tracks = {}
    for channel in clip["channels"]:
        data = read(clip["samplers"][channel["sampler"]]["output"])
        if channel["target"]["path"] == "rotation":
            tracks[channel["target"]["node"]] = data
        else:
            influences = data.reshape(-1, 4)
    assert np.array_equal(influences[:21], influences[21:][::-1])
    for data in tracks.values():
        assert np.array_equal(data[:21], data[21:][::-1])
    f = read(c["indices"]).reshape(-1, 3)
    close = (np.abs(rest[:, 0]) * 971 > 18) & (985 - rest[:, 1] * 971 < 350)
    shell_faces = f[close[f].any(1)].tolist()
    q = read(c["indices"]).reshape(-1, 6)[:, [0, 1, 2, 5]]
    q = q[q.max(1) < len(x) // 2]
    edges = np.unique(
        np.sort(np.column_stack([q.ravel(), np.roll(q, 1, axis=1).ravel()]), axis=1),
        axis=0,
    )
    u, v = edges.T
    ran = (rest[u] + rest[v]) * 0.5 * 971
    zone = (
        (-ran[:, 0] > 54)
        & (-ran[:, 0] < 88)
        & (985 - ran[:, 1] > 228)
        & (985 - ran[:, 1] < 285)
    )
    u, v = u[zone], v[zone]

    def length(pos):
        return np.linalg.norm(pos[u] - pos[v], axis=1)

    others = []
    for n in doc["nodes"]:
        if "mesh" not in n:
            continue
        info = n.get("extras", {})
        if info.get("unit") not in ("epaulet", "cravat", "badge") and info.get(
            "part"
        ) not in ("flow", "bangs", "coif", "cape", "hands"):
            continue
        for prim in doc["meshes"][n["mesh"]]["primitives"]:
            p, ids, ww = arrays(prim, read)
            tris = read(prim["indices"]).reshape(-1, 3)
            height = 985 - p[:, 1] * 971
            mask = (height > 140) & (height < 365)
            tris = tris[mask[tris].any(1)]
            if not len(tris):
                continue
            pts, ix = np.unique(tris.ravel(), return_inverse=True)
            others.append(
                (n["name"], p[pts], ids[pts], ww[pts], ix.reshape(-1, 3).tolist())
            )
    report = []
    for t in range(21):
        matrices = matrix_at(t, tracks, doc, read)
        before = skinned(matrices, rest, j0, w0)
        pos = x + np.einsum("k,kij->ij", influences[t], deltas)
        after = skinned(matrices, pos, j, w)
        actual = blender_pose(arm, coat, t)
        err = float(np.max(np.linalg.norm(after - actual, axis=1)))
        tree = graph(after, shell_faces)
        bad = [
            (l, r)
            for l, r in tree.overlap(tree)
            if l < r and not set(shell_faces[l]).intersection(shell_faces[r])
        ]
        contacts = {}
        for name, r, ids, ww, tris in others:
            hits = tree.overlap(graph(skinned(matrices, r, ids, ww), tris))
            if hits:
                contacts[name] = len(hits)
        state = {
            "lift": t * 5,
            "maxPositionError": err,
            "self": len(bad),
            "contacts": contacts,
        }
        for label, verts, base in [("Z6", before, rest), ("Z7", after, x)]:
            strain = length(verts) / length(base)
            state[label] = [
                round(float(n), 5) for n in np.percentile(strain, [0, 50, 98, 100])
            ]
        report.append(state)
        print(state, flush=True)
    print("Edges checked", len(u), "neighbours", len(others), flush=True)
    assert not any(
        r["self"] or r["contacts"] or r["maxPositionError"] > 0.00001 for r in report
    )
    assert max(r["Z7"][3] for r in report) < 1.15
    assert abs(arm["Z7 Lift"] - 1) < 1e-6
    assert not any(c.driver.is_valid is False for c in arm.animation_data.drivers)
    if "--" in sys.argv:
        output = Path(sys.argv[sys.argv.index("--") + 1])
        output.write_text(
            json.dumps(
                {
                    "edgeCount": len(u),
                    "neighbouringPrimitives": len(others),
                    "edgeRatios": ["minimum", "median", "p98", "maximum"],
                    "frames": report,
                },
                indent=2,
            )
            + "\n"
        )
    print("Verified shoulder motion")


if __name__ == "__main__":
    check()
