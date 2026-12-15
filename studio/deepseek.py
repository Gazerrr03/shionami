"""Build and inspect the companion independently of the house."""

import os
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
os.chdir(ROOT)
(ROOT / ".work").mkdir(exist_ok=True)
(ROOT / "output/renders").mkdir(exist_ok=True, parents=True)
import bpy
import face
from face import BODY, HEAD, PORTRAIT
from mesh import (
    V,
    assemble,
    export,
    parts,
    reset,
    rgb,
    section,
    solid_paint,
    studio_view,
)

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
reset()
scene = bpy.context.scene
section("DeepSeek", BODY)
section("Hips", BODY, (0, 0, 0.876), "DeepSeek")
section("Spine", BODY, (0, 0, 0.998), "Hips")
section("Chest", BODY, (0, 0, 1.176), "Spine")
section("Neck", BODY, (0, 0, 1.369), "Chest")
section("Head", PORTRAIT, HEAD, "Neck")
face.build()
# Add independent modules here.
import hair

hair.build()
import figure

figure.build()
mat = solid_paint()
assemble(mat)
export(ROOT / ".work/deepseek.glb")
# Preview material with low contrast on the face.
nt = mat.node_tree
bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
pigment = next(n for n in nt.nodes if n.type == "VERTEX_COLOR")
bs.inputs["Specular IOR Level"].default_value = 0.036
bs.inputs["Emission Strength"].default_value = 0.664
nt.links.new(pigment.outputs[0], bs.inputs["Emission Color"])
scene.render.engine = "CYCLES"
if sys.platform == "darwin":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    if any(d.use for d in prefs.devices):
        scene.cycles.device = "GPU"
scene.cycles.samples = 16 if "final" in args else 2
scene.cycles.max_bounces = 1
scene.view_settings.view_transform = "Standard"
scene.render.resolution_percentage = 100
scene.render.resolution_x = 1080 if "final" in args else 720
scene.render.resolution_y = 1200 if "final" in args else 800
scene.world = bpy.data.worlds.new("Sea mist")
scene.world.color = rgb("8aa4bd")
sun = bpy.data.lights.new("Rim", "SUN")
ob = bpy.data.objects.new("Key", sun)
scene.collection.objects.link(ob)
ob.rotation_euler = V((0.483, 0.697, -0.49)).to_track_quat("-Z", "Y").to_euler()
sun.angle = 0.19
sun.energy = 1.36


def preview(name, origin, target, sz):
    data = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, data)
    scene.collection.objects.link(cam)
    cam.location = origin
    cam.rotation_euler = (V(target) - V(origin)).to_track_quat("-Z", "Y").to_euler()
    data.type = "ORTHO"
    data.ortho_scale = sz
    scene.camera = cam
    if name in args:
        scene.render.filepath = str(ROOT / "output/renders" / (name + ".png"))
        bpy.ops.render.render(write_still=True)


preview("threequarter", (0.693, -1, 1.601), (0, -0.01, 1.482), 0.548)
preview("profile", (1, -0.14, 1.559), (0, -0.01, 1.501), 0.561)
preview("portrait", (0, -1.8, 1.522), (0, 0, 1.531), 0.373)
preview("full", (0.26, -2, 0.921), (0, 0, 0.849), 1.91)
scene.camera = bpy.data.objects["threequarter"]
studio_view()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "studio/DeepSeek.blend"), compress=True)
if "blink" in args:
    for p in parts.values():
        for name in p.keys:
            if name in ("smile", "blink", "cheer"):
                p.obj.data.shape_keys.key_blocks[name].value = 1
            if name == "aa":
                p.obj.data.shape_keys.key_blocks[name].value = 0.48
    preview("blink", (0, -1.8, 1.522), (0, 0, 1.531), 0.364)
