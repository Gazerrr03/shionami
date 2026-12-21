"""Apply the Z7 coat to a copy of the editable Z6 Blender master."""

import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np


def load_coat(path):
    buf = path.read_bytes()
    off = 20 + struct.unpack_from("<I", buf, 12)[0]
    doc = json.loads(buf[20:off])

    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        dtype = {5126: "<f4", 5121: "B", 5123: "<u2"}[a["componentType"]]
        cols = {"VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(
            buf, dtype, a["count"] * cols, off + 8 + v.get("byteOffset", 0)
        ).reshape(-1, cols)

    (mesh,) = doc["meshes"]
    (prim,) = mesh["primitives"]
    attr = prim["attributes"]

    def blender(a):
        return np.ascontiguousarray(a[:, [0, 2, 1]] * [1, -1, 1], dtype="f")

    base = read(attr["POSITION"])
    shapes = {
        k: blender(base + read(t["POSITION"]))
        for k, t in zip(mesh["extras"]["targetNames"], prim["targets"])
    }
    bones = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    return blender(base), shapes, bones, read(attr["JOINTS_0"]), read(attr["WEIGHTS_0"])


def drive(owner, prop, expr, arm, index=None):
    curve = owner.driver_add(prop) if index is None else owner.driver_add(prop, index)
    drv = curve.driver
    var = drv.variables.new()
    var.name = "u"
    var.type = "SINGLE_PROP"
    var.targets[0].id = arm
    var.targets[0].data_path = '["Z7 Lift"]'
    drv.expression = expr


def build(folder):
    assert bpy.app.background and Path(bpy.data.filepath).name == "Silver-Z6.blend"
    scene = bpy.context.scene
    layer = next(l for l in scene.view_layers if l.name.startswith("DRESS"))
    bpy.context.window.view_layer = layer
    arm = scene.objects["Silver | FK"]
    coat = scene.objects["Jacket | tailored shell"]
    assert not coat.data.shape_keys and coat.parent == arm
    base, shapes, bones, indices, weights = load_coat(folder / "Silver-Coat-Z7.glb")
    old = np.empty_like(base)
    coat.data.vertices.foreach_get("co", old.ravel())
    assert (
        len(base) == len(coat.data.vertices) == 147438
        and np.max(abs(base - old)) < 0.003
    )
    coat.data.vertices.foreach_set("co", base.ravel())
    coat.data.update()
    coat.vertex_groups.clear()
    groups = {
        k: coat.vertex_groups.new(name=bones[k])
        for k in np.unique(indices[weights > 0])
    }
    for i, (js, ws) in enumerate(zip(indices, weights)):
        for b, w in zip(js, ws):
            if w > 0:
                groups[b].add([i], float(w), "REPLACE")
    arm["Z7 Lift"] = 0.0
    arm.id_properties_ui("Z7 Lift").update(
        min=0.0, max=1.0, description="Right arm lift and sleeve correctives"
    )
    coat.shape_key_add(name="Basis", from_mix=False)
    for step, (name, array) in enumerate(shapes.items(), 1):
        key = coat.shape_key_add(name=name, from_mix=False)
        key.data.foreach_set("co", array.ravel())
        drive(key, "value", f"max(0,1-abs(4*u-{step}))", arm)
    # The clavicle rotates around Blender +Y. Convert the world-space humerus
    # axis to the moving parent frame before driving the local quaternion.
    for name, degrees in [("Clavicle.R", 4), ("UpperArm.R", 22)]:
        bone = arm.pose.bones[name]
        assert bone.rotation_mode == "QUATERNION"
        inv = np.array(bone.bone.matrix_local.to_3x3().transposed())
        a = np.radians(degrees * 0.5)
        drive(bone, "rotation_quaternion", f"cos({a}*u)", arm, 0)
        for i, (x, y, z) in enumerate(inv, 1):
            component = str(y)
            if degrees == 22:
                r = np.radians(4)
                component = (
                    f"({y}+0.106*({x}*cos({r}*u)+{z}*sin({r}*u)))/{np.hypot(1, 0.106)}"
                )
            drive(bone, "rotation_quaternion", f"sin({a}*u)*({component})", arm, i)
    scene.name = "白银骑士 · Z7"
    scene["sourceRevision"] = "bf2775f9dc2893dad3e747f9bc7e1103a7e66b32"
    scene.render.filepath = "//Silver-Z7-"
    note = bpy.data.texts.new("00 · Z7 肩袖")
    note.write(
        "选中 Silver | FK 骨架，在自定义属性里拖动 Z7 Lift（0 到 1）试抬右臂。\n袖山、袖窿和腋下使用四个姿势校正键。预览动作上限约为 26°。披风保持原有时间轴。\n"
    )
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    layer.objects.active = arm
    layer.update()
    bpy.ops.wm.save_as_mainfile(
        filepath=str(folder / "Silver-Z7.blend"), compress=True, relative_remap=False
    )


if __name__ == "__main__":
    build(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
