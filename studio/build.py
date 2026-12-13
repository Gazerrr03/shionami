"""Run with Blender in background. Keeps all file writes inside this project."""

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
import house
from mesh import V, assemble, col, export, parts, reset, studio_view

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
reset()
scene = bpy.context.scene
house.build()
import interior

interior.build()
import coast

coast.build()


def camera(name, xyz, look, lens):
    data = bpy.data.cameras.new(name)
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    obj.rotation_euler = (V(look) - V(xyz)).to_track_quat("-Z", "Y").to_euler()
    data.lens = lens
    data.clip_start = 0.03
    data.clip_end = 400
    if name in ("tray", "bread", "entry", "song", "records", "furin", "loaf", "whale", "strings"):
        data.dof.use_dof = True
        data.dof.focus_distance = (V(look) - V(xyz)).length
        data.dof.aperture_fstop = 4.63 if name in ("entry", "tray", "records") else 3.55
    return obj


def lamp(name, kind, xyz, target, energy, color, size):
    l = bpy.data.lights.new(name, kind)
    o = bpy.data.objects.new(name, l)
    scene.collection.objects.link(o)
    o.location = xyz
    o.rotation_euler = (V(target) - V(xyz)).to_track_quat("-Z", "Y").to_euler()
    l.energy = energy
    l.color = col(color)
    if kind == "SUN":
        l.angle = size
    elif kind == "AREA":
        l.shape = "DISK"
        l.size = size
    else:
        l.shadow_soft_size = size


def lighting():
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if sys.platform == "darwin":
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        for d in prefs.devices:
            d.use = d.type == "METAL"
        if any(d.use for d in prefs.devices):
            scene.cycles.device = "GPU"
    scene.cycles.samples = 32 if "final" in args else 4
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.sample_clamp_indirect = 3
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.resolution_x = 1920 if "final" in args else 920
    scene.render.resolution_y = int(scene.render.resolution_x * 9 / 16)
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Shonan | summer")
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.44, 0.62, 1, 1)
    bg.inputs[1].default_value = 0.74
    lamp("West light", "SUN", (-4.2, -8, 2.75), (0, 0, 0), 7.8, "ffdaac", 0.038)
    lamp("Skylight", "AREA", (-1.8, -3.15, 4.7), (-1, 1.6, 3), 64, "e5efff", 3.2)
    lamp("Veranda bounce", "AREA", (2.55, -3.15, 4.6), (1, 0.65, 3.5), 49, "dfedff", 2.6)
    lamp("West bounce", "AREA", (-4.2, -1.8, 4.57), (1, 0, 3.4), 34, "e3eeff", 2.5)
    lamp("Dining pendant", "POINT", (2.4, -1.15, 4.46), (0, 0, 0), 53, "ffc274", 0.24)
    lamp("Reading lamp", "POINT", (-3.73, 1.326, 4.2), (0, 0, 0), 42, "ffba54", 0.14)
    lamp("Counter light", "AREA", (2.6, 2.74, 4.72), (2.55, 3.05, 3.5), 40, "ffbf67", 1.5)
    lamp("Studio light", "AREA", (-2, -2.95, 1.64), (-1, 1, 1), 190, "ffe6c5", 2.7)
    lamp("Stair light", "POINT", (-2.89, 3.094, 3.382), (0, 0, 0), 71, "ffb475", 0.218)
    lamp("Entry lamp", "POINT", (2, -2.5, 1.94), (0, 0, 0), 85, "ffb358", 0.23)
    lamp("Street bounce", "AREA", (1.84, -6.29, 1.84), (0.604, -5.48, 0.28), 21, "ffe1b2", 2.14)
    lamp("Hall", "POINT", (2.177, -0.64, 2.03), (0, 0, 0), 49, "ffd095", 0.31)


def make():
    assemble()
    import shading

    shading.print_uvs()
    if "check" not in args:
        shading.bake_occlusion()
    if "check" not in args:
        export(ROOT / ".work/house.glb")
    lighting()
    shading.paint()
    shading.panorama()
    cams = [
        camera("room", (0.494, 1.405, 4.392), (-1.907, -1.67, 4.05), 22),
        camera("street", (7.94, -15.77, 3.0), (0, -0.7, 3.25), 26),
        camera("dining", (-0.92, -2.94, 4.42), (2.2, 1.13, 4.03), 23),
        camera("studio", (0.18, -2.76, 1.41), (-2.02, 0.21, 1.05), 22),
        camera("stairs", (-0.21, 2.71, 4.48), (-3.28, 2.814, 2.44), 18),
        camera("porch", (2.497, -4.58, 4.25), (-1.2, -4.91, 4.17), 23),
        camera("tide", (6.11, -16.35, -0.892), (-19.13, -40.33, 2.08), 28),
        camera("door", (1.671, -6.907, 1.24), (1.68, -2, 0.99), 24),
        camera("song", (-2.843, -1.056, 1.342), (-4.12, -0.53, 1.02), 30),
        camera("entry", (3.412, -1.274, 1.119), (3.26, -3.498, 0.99), 25),
        camera("tray", (-3.238, 0.53, 4.194), (-2.425, -0.078, 3.429), 33),
        camera("bread", (0.986, 0.421, 4.562), (2.169, 1.247, 4.088), 49),
        camera("records", (-0.715, -0.403, 4.24), (-2.67, 1.69, 3.66), 32),
        camera("furin", (-0.825, -3.325, 4.981), (-0.991, -3.788, 5.056), 14.1),
        camera("whale", (-2.184, -0.675, 1.023), (-1.993, 0.384, 0.817), 37),
        camera("loaf", (1.81, -6.098, 1.032), (0.558, -5.475, 0.349), 28),
        camera("strings", (-2.333, -0.821, 3.612), (-3.387, -1.734, 3.416), 22),
    ]
    scene.camera = cams[0]
    studio_view()
    if "check" not in args:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "studio/Shionami.blend"), compress=True)
    for cam in cams:
        if cam.name in args or "all" in args:
            scene.camera = cam
            dest = ROOT / (".work/proofs" if "check" in args else "output/renders")
            dest.mkdir(exist_ok=True, parents=True)
            scene.render.filepath = str(dest / (cam.name + ".png"))
            bpy.ops.render.render(write_still=True)
    print(len(parts), "sections;", sum(len(p.verts) for p in parts.values()), "vertices")


make()
