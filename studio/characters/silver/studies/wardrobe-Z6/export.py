"""Export the editable Z6 master without writing back to the blend file.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 Silver-Z6.blend -P export.py -- OUT
"""

import json
import struct
import sys
from collections import Counter
from pathlib import Path

import bmesh
import bpy
import numpy as np

JACKET = "Jacket | tailored shell"


def check_coat(obj):
    """Check shared edges on the actual subdivided surface, before the GLB exporter runs."""
    mesh = obj.data
    assert len(mesh.materials) == 1 and obj["unit"] == "coat"
    assert not any(face.material_index for face in mesh.polygons)
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        assert all(e.is_manifold for e in bm.edges), (
            "Coat has open or non-manifold edges"
        )
        assert all(v.is_manifold for v in bm.verts), "Isolated or non-manifold vertex"
        bm.faces.ensure_lookup_table()
        seen = {bm.faces[0]}
        stack = list(seen)
        while stack:
            face = stack.pop()
            for edge in face.edges:
                for adjacent in edge.link_faces:
                    if adjacent not in seen:
                        seen.add(adjacent)
                        stack.append(adjacent)
        assert len(seen) == len(bm.faces), "Detached shells in the same object"
        print("Connected coat:", len(bm.verts), "vertices,", len(seen), "faces")
    finally:
        bm.free()


def cage(obj):
    mesh = obj.data
    assert all(len(f.vertices) == 4 for f in mesh.polygons)
    pos = np.empty((len(mesh.vertices), 3), dtype="f")
    mesh.vertices.foreach_get("co", pos.ravel())
    return {
        "name": obj.name,
        "p": np.round(pos[:, [0, 2, 1]].astype(float) * [1, 1, -1], 7).ravel().tolist(),
        "q": [tuple(f.vertices) for f in mesh.polygons],
        "edges": [i for e in mesh.edges for i in e.vertices],
        "groups": [g.name.replace(".", "") for g in obj.vertex_groups],
        "weights": [
            [(g.group, round(g.weight, 6)) for g in v.groups] for v in mesh.vertices
        ],
    }


def strand_directions(obj):
    """Encode the normalized hair tangent in the secondary vertex colour."""
    me = obj.data
    n = me["strand_width"]
    xyz = np.empty((len(me.vertices), 3), "f")
    me.vertices.foreach_get("co", xyz.ravel())
    rings = xyz[:-2].reshape(-1, n, 3)
    path = rings.mean(axis=1)
    t = np.gradient(path, axis=0)
    # Smooth the centreline tangent before expanding it over the cross section.
    for step in range(3):
        t[1:-1] = 0.25 * (t[:-2] + 2 * t[1:-1] + t[2:])
    t /= np.maximum(np.linalg.norm(t, axis=-1, keepdims=True), 1.0e-9)
    assert np.min(np.linalg.norm(t, axis=-1)) > 0.99, obj.name
    arr = np.ones((len(xyz), 4), "f")
    arr[:-2, :3] = np.repeat(t[:, [0, 2, 1]] * [0.5, 0.5, -0.5] + 0.5, n, axis=0)
    arr[-2:] = arr[[0, -3]]
    me.color_attributes["Fibre"].data.foreach_set("color", arr.ravel())
    me.update()


def finish_glb(path, expected):
    # The packed texture is already a colour rendering of the pearly highlight.
    # Portrait pigments and luminous hair use KHR_materials_unlit.
    p = Path(path)
    buf = p.read_bytes()
    off = 20 + struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:off])
    assert doc["images"] and all("bufferView" in im for im in doc["images"])
    textured = set()
    for i, mat in enumerate(doc["materials"]):
        if mat.get("extras", {}).get("finishU"):
            m = bpy.data.materials[mat["name"]].node_tree.nodes["Principled BSDF"]
            mat["emissiveFactor"] = [
                float(a * m.inputs["Emission Strength"].default_value)
                for a in m.inputs["Emission Color"].default_value[:3]
            ]
        if mat["name"].startswith(("C · ", "E · Threads", "F · Lining")):
            mat["pbrMetallicRoughness"] = {}
            mat["extensions"] = {"KHR_materials_unlit": {}}
        if not mat["name"].startswith("Clay · Fibre "):
            continue
        pbr = mat["pbrMetallicRoughness"]
        assert "baseColorTexture" in pbr, mat
        mat["pbrMetallicRoughness"] = {
            "baseColorTexture": pbr["baseColorTexture"],
            "baseColorFactor": [1, 1, 1, 1],
        }
        mat["extensions"] = {"KHR_materials_unlit": {}}
        mat.setdefault("extras", {}).update(silverK=True, silverL=True)
        textured.add(i)
    count = 0
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            if doc["materials"][prim["material"]]["name"].startswith(
                ("C · ", "E · Threads", "F · Lining")
            ):
                assert "COLOR_0" in prim["attributes"], mesh["name"]
            if doc["materials"][prim["material"]]["name"] == "F · Lining":
                # The exporter reserves a constant white primary colour for
                # an unconnected base. Use the actual backing pigment.
                attr = prim["attributes"]
                if "COLOR_1" in attr:
                    attr["COLOR_0"] = attr.pop("COLOR_1")
                assert doc["accessors"][attr["COLOR_0"]]["componentType"] == 5123
            if prim["material"] not in textured:
                continue
            attr = prim["attributes"]
            assert "COLOR_0" in attr and "COLOR_1" in attr
            assert "TEXCOORD_0" in attr
            attr["_FLOW"] = attr.pop("COLOR_1")
            if "COLOR_2" in attr:
                attr["COLOR_0"] = attr.pop("COLOR_2")
            a = doc["accessors"][attr["_FLOW"]]
            assert (
                a["normalized"] and a["componentType"] == 5123 and a["type"] == "VEC4"
            )
            count += 1
    assert count == expected, count
    used = doc.setdefault("extensionsUsed", [])
    if "KHR_materials_unlit" not in used:
        used.append("KHR_materials_unlit")
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf8")
    raw += b" " * (-len(raw) % 4)
    pack = struct.pack("<II", len(raw), 0x4E4F534A) + raw + buf[off:]
    p.write_bytes(buf[:8] + struct.pack("<I", len(pack) + 12) + pack)


def read_glb(path):
    with path.open("rb") as f:
        header = f.read(20)
        return json.loads(f.read(struct.unpack_from("<I", header, 12)[0]))


def save_model(path, objects, rig, view):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    rig.select_set(True)
    view.objects.active = rig
    view.update()
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_attributes=True,
        export_extras=True,
        export_animations=False,
        export_skins=True,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )
    strands = sum(o.active_material.name.startswith("Clay · Fibre ") for o in objects)
    if strands:
        finish_glb(path, strands)
    glb = read_glb(path)
    nodes = [n for n in glb["nodes"] if "mesh" in n]
    assert len(nodes) == len(objects) == len(glb["meshes"])
    assert len(glb["skins"]) == 1 and len(glb["skins"][0]["joints"]) == 52
    assert all(n.get("skin") == 0 for n in nodes)
    coats = [n for n in nodes if n.get("extras", {}).get("unit") == "coat"]
    assert len(coats) == 1 and coats[0]["name"] == JACKET
    primitives = glb["meshes"][coats[0]["mesh"]]["primitives"]
    assert len(primitives) == 1, "The entire coat must use one primitive"
    primitive = primitives[0]
    assert {
        "JOINTS_0",
        "WEIGHTS_0",
        "NORMAL",
        "TEXCOORD_0",
        "_RELIEF",
        "_SEAM",
        "_PRESS",
    } <= primitive["attributes"].keys()
    material = glb["materials"][primitive["material"]]
    assert "baseColorTexture" in material["pbrMetallicRoughness"]
    assert "region5" not in material.get("extras", {})
    assert sum("targets" in p for m in glb["meshes"] for p in m["primitives"]) == (
        37 if strands else 0
    )
    print(
        "Verified",
        path.name,
        "nodes",
        len(nodes),
        "coat triangles",
        glb["accessors"][primitive["indices"]]["count"] // 3,
    )


def main():
    assert bpy.app.background and Path(bpy.data.filepath).name == "Silver-Z6.blend"
    out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    out.mkdir(exist_ok=True, parents=True)
    scene = bpy.context.scene
    view = next(v for v in scene.view_layers if v.name.startswith("DRESS"))
    bpy.context.window.view_layer = view
    coat = scene.objects[JACKET]
    rig = scene.objects["Silver | FK"]
    check_coat(coat)
    objects = [o for o in view.objects if o.type == "MESH"]
    assert [o for o in objects if o.get("unit") == "coat"] == [coat]
    assert not any(o.get("unit") == "panel" for o in objects)
    guides = bpy.data.collections["Z6 · Control cages"].objects
    assert len(guides) == 3 and len(guides["Cage · " + JACKET].data.materials) == 1
    (out / "cages.json").write_text(
        json.dumps([cage(o) for o in guides], separators=(",", ":"))
    )
    # Export only the rest shape. The editable source keeps the four 151-frame caches.
    scene.frame_set(1)
    baked = [o for o in objects if o["part"] == "cape" and o.data.shape_keys]
    assert len(baked) == 4 and all(
        len(o.data.shape_keys.key_blocks) == 151 for o in baked
    )
    for obj in baked:
        obj.shape_key_clear()
    for obj in objects:
        if obj.active_material.name.startswith("Clay · Fibre "):
            strand_directions(obj)
    for mat in bpy.data.materials:
        tree = mat.node_tree
        if not tree:
            continue
        nodes = tree.nodes
        if nodes.get("C pigment") or mat.name == "F · Lining":
            tree.links.new(
                nodes["Principled BSDF"].outputs[0], nodes["Material Output"].inputs[0]
            )
        if nodes.get("Pearl") or nodes.get("Fibre edge"):
            bsdf = nodes["Principled BSDF"]
            bsdf.inputs["Emission Strength"].default_value = 0
            if nodes.get("Silk"):
                tree.links.new(nodes["Silk"].outputs[0], bsdf.inputs["Base Color"])
            tree.links.new(bsdf.outputs[0], nodes["Material Output"].inputs[0])
    # Keep the export dependency graph limited to the dressed view. Other fitting
    # layers and guide cages have already been recorded and remain in the source.
    selected = set(objects)
    for other in list(scene.objects):
        if other.type == "MESH" and other not in selected:
            bpy.data.objects.remove(other, do_unlink=True)
    for obj in objects:
        assert obj.parent == rig and obj.find_armature() == rig
    view.update()
    print("Layers", Counter(o["part"] for o in objects))
    save_model(out / "Silver-DRESS-Z6.glb", objects, rig, view)
    save_model(out / "Silver-Coat-Z6.glb", [coat], rig, view)


if __name__ == "__main__":
    main()
