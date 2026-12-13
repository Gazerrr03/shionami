"""Render saved cameras without rebuilding the house or overwriting any .blend edits."""

import os
import sys
from pathlib import Path

import bpy

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.open_mainfile(filepath=str(root / "studio/Shionami.blend"))
scene = bpy.context.scene
targets = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
if not targets or "all" in targets:
    targets = sorted(obj.name for obj in scene.objects if obj.type == "CAMERA")
destination = root / "output/renders"
destination.mkdir(exist_ok=True, parents=True)
if sys.platform == "darwin" and not os.getenv("CPU_ONLY"):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU" if any(d.use for d in prefs.devices) else "CPU"
else:
    scene.cycles.device = "CPU"
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "PNG"
scene.render.resolution_percentage = 100
scene.cycles.samples = int(os.getenv("SAMPLES", scene.cycles.samples))
for name in targets:
    camera = scene.objects[name]
    if camera.type != "CAMERA" or "/" in name or "\\" in name:
        raise ValueError("Expected the name of a saved camera")
    scene.camera = camera
    scene.render.filepath = str(destination / (camera.name + ".png"))
    bpy.ops.render.render(write_still=True)
