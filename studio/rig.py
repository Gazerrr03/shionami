"""Bring the shipped VRM and our own VRMA files back into Blender for posing."""

import json
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from mesh import studio_view

ROOT = HERE.parent
PACK = ROOT / "output/rex/DeepSeek"
manifest = json.loads((PACK / "avatar.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
# Isolate the extension change. DeepSeek.glb and deepseek.glb are the same file on APFS.
with tempfile.TemporaryDirectory(prefix="deepseek-import-") as folder:
    temp = Path(folder) / "rig.glb"
    shutil.copyfile(PACK / manifest["vrm"], temp)
    bpy.ops.import_scene.gltf(filepath=str(temp))
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == "ARMATURE")
if len(rig.pose.bones) != 51:
    raise ValueError("Unexpected bone count")
rig.show_in_front = True
rig.data.display_type = "STICK"
rig.data.show_names = False
rig.name = "DeepSeek | Humanoid"
scene.name = "DeepSeek | VRM pose studio"
scene.render.fps = 24


# File reader deliberately restricted to the inline float tracks written by scripts/rex.
def animation(path):
    blob = path.read_bytes()
    end = 20 + struct.unpack_from("<I", blob, 12)[0]
    doc = json.loads(blob[20:end])

    def sample(idx):
        acc = doc["accessors"][idx]
        view = doc["bufferViews"][acc["bufferView"]]
        n = {"SCALAR": 1, "VEC4": 4, "VEC3": 3}[acc["type"]]
        if acc["componentType"] != 5126:
            raise ValueError("Expected floats")
        pos = end + 8 + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        return [
            struct.unpack_from("<" + "f" * n, blob, pos + i * view.get("byteStride", n * 4))
            for i in range(acc["count"])
        ]

    anim = doc["animations"][0]
    for channel in anim["channels"]:
        target = channel["target"]
        name = doc["nodes"][target["node"]]["name"]
        sampler = anim["samplers"][channel["sampler"]]
        yield name, target["path"], zip(sample(sampler["input"]), sample(sampler["output"]))


def face(key, weight, f):
    if key == "blink":
        shapes = [(part + side, "blink") for part in ("Lids", "Iris", "Liner") for side in ("L", "R")]
    elif key == "happy":
        shapes = [("Voice", "smile")]
    else:
        return
    for mesh, name in shapes:
        shape = scene.objects["Mesh_" + mesh].data.shape_keys.key_blocks[name]
        shape.value = weight
        shape.keyframe_insert(data_path="value", frame=f)


actions = [manifest["vrma_idle"]] + [g["vrma"] for g in manifest["gestures"]]
base = 1
stills = {}
for name in actions:
    path = PACK / name
    scene.timeline_markers.new(path.stem, frame=base)
    stills[path.stem] = base + 21
    end = base
    for joint, path_type, points in animation(path):
        for (seconds,), value in points:
            f = base + round(seconds * scene.render.fps)
            end = max(f, end)
            if path_type == "translation":
                face(joint, value[0], f)
                continue
            bone = rig.pose.bones[joint]
            rest = bone.bone.matrix_local.to_quaternion()
            x, y, z, w = value
            rotation = Quaternion((w, x, -z, y))
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = rest.inverted() @ rotation @ rest
            bone.keyframe_insert(data_path="rotation_quaternion", frame=f)
    base = end + 1

scene.frame_end = base - 1
scene.frame_set(stills["wave"])
bpy.context.view_layer.update()
wrist = rig.matrix_world @ rig.pose.bones["rightHand"].head
print("VRM wave, wrist at", wrist)
if wrist.z < 1.35:
    raise ValueError("Wrist should be raised above shoulders")
scene.world = bpy.data.worlds.new("Indigo")
scene.world.color = (0.056, 0.077, 0.131)
scene.render.engine = "CYCLES"
scene.cycles.samples = 4
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x = 972
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
cam = bpy.data.cameras.new("Portrait")
o = bpy.data.objects.new("Portrait", cam)
scene.collection.objects.link(o)
o.location = (0.424, -2.876, 1.247)
o.rotation_euler = (Vector((0, 0, 0.856)) - o.location).to_track_quat("-Z", "Y").to_euler()
cam.type = "ORTHO"
cam.ortho_scale = 1.938
scene.camera = o
bpy.context.view_layer.objects.active = rig
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
studio_view()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "DeepSeek-Rig.blend"), compress=True)
for name, f in stills.items():
    if name in sys.argv or "all" in sys.argv:
        scene.frame_set(f)
        scene.render.filepath = str(ROOT / "output/renders" / ("rig-" + name + ".png"))
        bpy.ops.render.render(write_still=True)
