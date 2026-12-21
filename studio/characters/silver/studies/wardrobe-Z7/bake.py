"""Build the coat and full-character GLBs from the unmodified Z6 exports."""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial.transform import Rotation

from kinematics import (
    SOURCE,
    arm,
    attrs,
    bind,
    clav,
    glb,
    normed,
    p,
    q,
    rig,
    skin,
    world,
)

LABELS = ["Lift25", "Lift50", "Lift75", "Lift100"]


def normals(verts):
    faces = np.cross(verts[q[:, 2]] - verts[q[:, 0]], verts[q[:, 3]] - verts[q[:, 1]])
    return normed(
        np.column_stack([np.bincount(q.ravel(), a.repeat(4)) for a in faces.T])
    )


def geometry(joints, weights, keys):
    # Normals computed on the folded surface are transported back through
    # skinning. Deriving them on the inverse pose would light the pit inside out.
    a, b = q.ravel(), np.roll(q, 1, axis=1).ravel()
    ring = csr_matrix((np.ones(len(a)), (a, b)), shape=(len(p), len(p)))
    count = np.maximum(1, ring.sum(1).A)
    touched = np.any(np.abs(keys) > 1e-8, axis=(0, 2))
    fade = touched.astype(float)[:, None]
    for _ in range(4):
        fade = 0.5 * (fade + (ring @ fade) / count)
    samples = []
    for t, dx in zip(range(0, 21, 5), keys):
        pos = world(p + dx)
        m = skin(joints, weights, t)
        rot = m[:, :3, :3]
        surface = np.einsum("ijk,ik->ij", rot, pos) + m[:, :3, 3]
        n = normals(surface)
        for _ in range(2):
            n = normed(n * 0.61 + (ring @ n) / count * 0.39)
        local = normed(np.linalg.solve(rot, n[..., None])[..., 0])
        nor = normed(attrs["NORMAL"] * (1 - fade) + local * fade)
        nor[fade[:, 0] == 0] = attrs["NORMAL"][fade[:, 0] == 0]
        samples.append({"POSITION": pos.astype("<f4"), "NORMAL": nor.astype("<f4")})
    return samples


def pack(label, folder, joints, weights, samples):
    source = SOURCE / f"Silver-{label}-Z6.glb"
    data, read = glb(source)
    raw = source.read_bytes()
    start = 28 + struct.unpack_from("<I", raw, 12)[0]
    binary = bytearray(raw[start : start + data["buffers"][0]["byteLength"]])

    def add(values, typ, limits=False):
        binary.extend(b"\0" * (-len(binary) % 4))
        block = np.ascontiguousarray(values, dtype="<f4")
        view = {"buffer": 0, "byteOffset": len(binary), "byteLength": block.nbytes}
        binary.extend(block.tobytes())
        data["bufferViews"].append(view)
        accessor = {
            "bufferView": len(data["bufferViews"]) - 1,
            "componentType": 5126,
            "count": len(block),
            "type": typ,
        }
        if limits:
            accessor.update(min=block.min(0).tolist(), max=block.max(0).tolist())
        data["accessors"].append(accessor)
        return len(data["accessors"]) - 1

    node_id = next(
        i
        for i, n in enumerate(data["nodes"])
        if n.get("extras", {}).get("unit") == "coat"
    )
    mesh = data["meshes"][data["nodes"][node_id]["mesh"]]
    assert len(mesh["primitives"]) == 1
    primitive = mesh["primitives"][0]
    for attr, values in dict(samples[0], JOINTS_0=joints, WEIGHTS_0=weights).items():
        ix = primitive["attributes"][attr]
        assert np.array_equal(read(ix), attrs[attr])
        view = data["bufferViews"][data["accessors"][ix]["bufferView"]]
        dst = view.get("byteOffset", 0)
        assert view["byteLength"] == values.nbytes
        binary[dst : dst + values.nbytes] = values.tobytes()
        if attr == "POSITION":
            data["accessors"][ix].update(
                min=values.min(0).tolist(), max=values.max(0).tolist()
            )
    mesh.setdefault("extras", {})["targetNames"] = LABELS
    mesh["weights"] = [0.0] * len(LABELS)
    primitive["targets"] = [
        {
            k: add(values - samples[0][k], "VEC3", k == "POSITION")
            for k, values in sample.items()
        }
        for sample in samples[1:]
    ]
    # A standard glTF sampler carries the same rig and pose corrections into
    # standalone viewers. Ease in, hold briefly and lower without a reset pop.
    clip = {"name": "Z7 Shoulder fitting", "channels": [], "samplers": []}
    timeline = np.r_[np.arange(21), 20, np.arange(19, -1, -1)]
    times = add(
        np.r_[np.arange(21) * 0.08, 2.0, 2.0 + np.arange(1, 21) * 0.08][:, None],
        "SCALAR",
        True,
    )

    def channel(node, path, values, typ):
        output = add(values, typ)
        clip["channels"].append(
            {"sampler": len(clip["samplers"]), "target": {"node": node, "path": path}}
        )
        clip["samplers"].append(
            {"input": times, "output": output, "interpolation": "LINEAR"}
        )

    for bone in [clav, arm]:
        index = data["skins"][0]["joints"][bone]
        rest = Rotation.from_quat(data["nodes"][index]["rotation"])
        restWorld = Rotation.from_matrix(bind[bone, :3, :3])
        change = Rotation.from_matrix(rig[timeline, bone, :3, :3])
        if bone == arm:
            change = Rotation.from_matrix(rig[timeline, clav, :3, :3]).inv() * change
        keys = (rest * restWorld.inv() * change * restWorld).as_quat()
        channel(index, "rotation", keys, "VEC4")
    weights = np.maximum(0, 1 - np.abs(timeline[:, None] / 5 - np.arange(1, 5)))
    channel(node_id, "weights", weights.reshape(-1, 1), "SCALAR")
    data["animations"] = [clip]
    sc = data["scenes"][0]
    sc["name"] = "白银骑士 · Z7"
    sc.setdefault("extras", {})["sourceRevision"] = (
        "bf2775f9dc2893dad3e747f9bc7e1103a7e66b32"
    )
    data["buffers"][0]["byteLength"] = len(binary)
    header = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf8")
    header += b" " * (-len(header) % 4)
    dest = folder / f"Silver-{label}-Z7.glb"
    with dest.open("wb") as f:
        f.write(
            struct.pack(
                "<4sIII4s",
                b"glTF",
                2,
                28 + len(header) + len(binary),
                len(header),
                b"JSON",
            )
        )
        f.write(header)
        f.write(struct.pack("<I4s", len(binary), b"BIN\0"))
        f.write(binary)
    print(dest.name, dest.stat().st_size)


def export(out, joints, weights, keys):
    samples = geometry(joints, weights, keys)
    for label in ["Coat", "DRESS"]:
        pack(label, out, joints, weights, samples)


if __name__ == "__main__":
    from clothfit import bake

    out = Path(sys.argv[1]).resolve()
    out.mkdir(exist_ok=True, parents=True)
    export(out, *bake())
