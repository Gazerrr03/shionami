"""Combine the high-resolution house and companion with the runtime's animation."""

import json
import math
import os
import pathlib
import sys

import bpy
from mathutils import Vector as V

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from mesh import studio_view
from photograms import selected_frames

ROOT = HERE.parent
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
recital = "window" in args
title = "Window" if recital else "Evening"
data = json.loads((ROOT / ".work" / ("window.json" if recital else "take.json")).read_text())
bpy.ops.wm.open_mainfile(filepath=str(HERE / "Shionami.blend"))
scene = bpy.context.scene
scene.name = "Shionami | A window left ajar" if recital else "Shionami | An evening together"
cast = bpy.data.collections.new("08  /  DeepSeek")
scene.collection.children.link(cast)
with bpy.data.libraries.load(str(HERE / "DeepSeek.blend"), link=False) as (src, dst):
    dst.collections = [name for name in src.collections if name.startswith("DeepSeek | ")]
for collection in dst.collections:
    cast.children.link(collection)
if "DeepSeek" not in cast.all_objects:
    raise ValueError("Rebuild DeepSeek.blend before sampling a take.")


def animate():
    scene.frame_start = 1
    scene.frame_end = data["count"]
    scene.render.fps = data["fps"]
    for name, channels in data["tracks"].items():
        node = bpy.data.objects[name] if name in ("BlueMug", "Guitar") else cast.all_objects[name]
        node.rotation_mode = "QUATERNION"
        for prop, values in channels.items():
            shape = prop.startswith("key.")
            owner = node.data.shape_keys.key_blocks[prop[4:]] if shape else node
            key = "value" if shape else prop
            for f, vec in enumerate(values, 1):
                setattr(owner, key, vec[0] if shape else vec)
                if len(values) > 1:
                    owner.keyframe_insert(data_path=key, frame=f)
    bell = bpy.data.objects["Furin"]
    for f in range(1, scene.frame_end + 1, 2):
        t = f / data["fps"]
        dt = max(0, t - data["cut"] / data["fps"])
        bell.rotation_euler.y = 0.046 * math.sin(2 * t) + 0.336 * math.sin(8.5 * dt) * math.exp(-1.42 * dt)
        bell.keyframe_insert(data_path="rotation_euler", index=1, frame=f)
    # Keep these effects in the file as regular keyframes. No script is run
    # when an artist opens the .blend.
    cloth = bpy.data.objects["Living | Bay windows"]
    cloth.shape_key_add(name="Basis")
    key = cloth.shape_key_add(name="Sea breeze")
    for point in key.data:
        x, y, z = point.co
        if z < 3.96 and abs(y + 3.19) < 0.2 and x < 0.11:
            point.co.y += 0.151 * max(0, 3.96 - z) ** 2 * (0.8 + 0.2 * math.sin(4 * x))
    nt = bpy.data.materials["Water | swell"].node_tree
    noise = next(n for n in nt.nodes if n.type == "TEX_NOISE")
    source = noise.inputs[0].links[0].from_socket
    add = nt.nodes.new("ShaderNodeVectorMath")
    add.operation = "ADD"
    add.location = (-910, 191)
    nt.links.new(source, add.inputs[0])
    nt.links.new(add.outputs[0], noise.inputs[0])
    for f in range(1, scene.frame_end + 10, 8):
        t = f / data["fps"]
        key.value = 0.489 + 0.326 * math.sin(1.615 * t) + 0.165 * math.sin(2.852 * t)
        key.keyframe_insert(data_path="value", frame=f)
        add.inputs[1].default_value = (0.015 * t, -0.152 * t, 0.033 * math.sin(t))
        add.inputs[1].keyframe_insert(data_path="default_value", frame=f)
    strips = scene.sequence_editor_create().strips
    strips.new_sound("潮声与风铃", str(ROOT / data["ambience"]), 2, 1).sound.pack()
    if "music" in data:
        song = data["music"]
        strip = strips.new_sound(song["name"], str(ROOT / song["path"]), 3, song["frame"])
        strip.volume = song["gain"]
        strip.sound.pack()
    for entry in data["voices"]:
        clip = strips.new_sound(entry["name"], str(ROOT / entry["path"]), 1, entry["frame"])
        clip.volume = entry.get("gain", 1.0)
        clip.sound.pack()
    scene.sync_mode = "AUDIO_SYNC"


def rising_steam(trail):
    """Use the same cup and wisp coordinates as the game, one sample per four frames."""
    samples = trail["frames"]
    indices = trail["triangles"]
    mesh = bpy.data.meshes.new("Tea | warmth")
    mesh.from_pydata(samples[0][1], [], [indices[i : i + 3] for i in range(0, len(indices), 3)])
    mesh.update()
    opacity = mesh.attributes.new("Warmth", "FLOAT", "POINT")
    opacity.data.foreach_set("value", [float(a) * 0.68 for a in trail["alpha"]])
    obj = bpy.data.objects.new("Tea | warmth", mesh)
    cast.objects.link(obj)
    obj.visible_shadow = False
    obj.visible_diffuse = False

    mat = bpy.data.materials.new("Steam | ivory")
    mesh.materials.append(mat)
    tree = mat.node_tree
    tree.nodes.clear()

    def node(kind, x, y):
        n = tree.nodes.new("ShaderNode" + kind)
        n.location = (x, y)
        return n

    weight = node("Attribute", -540, 180)
    weight.attribute_name = "Warmth"
    air = node("BsdfTransparent", -540, -80)
    steam = node("Emission", -540, -220)
    steam.inputs[0].default_value = (1, 0.918, 0.829, 1)
    blend = node("MixShader", -220, 30)
    tree.links.new(weight.outputs["Fac"], blend.inputs[0])
    tree.links.new(air.outputs[0], blend.inputs[1])
    tree.links.new(steam.outputs[0], blend.inputs[2])
    tree.links.new(blend.outputs[0], node("OutputMaterial", 20, 30).inputs[0])

    obj.shape_key_add(name="Basis")
    keys = mesh.shape_keys
    keys.use_relative = False
    for i, (f, positions) in enumerate(samples):
        key = keys.key_blocks[0] if i == 0 else obj.shape_key_add(name=str(f), from_mix=False)
        key.data.foreach_set("co", [value for point in positions for value in point])
        key.interpolation = "KEY_LINEAR"
        keys.eval_time = key.frame
        keys.keyframe_insert(data_path="eval_time", frame=f)
    for f, hidden in [(1, True), (samples[0][0], False), (samples[-1][0] + 1, True)]:
        obj.hide_viewport = obj.hide_render = hidden
        obj.keyframe_insert(data_path="hide_render", frame=f)
        obj.keyframe_insert(data_path="hide_viewport", frame=f)


def lens(name, feet, target, mm, frame):
    x, z, y = feet
    return lens_at(name, (x, -y, z + 1.532), target, mm, frame)


def lens_at(name, location, target, mm, frame):
    cam = bpy.data.cameras.new(name)
    o = bpy.data.objects.new(name, cam)
    scene.collection.objects.link(o)
    o.location = location
    o.rotation_euler = (V(target) - o.location).to_track_quat("-Z", "Y").to_euler()
    cam.lens = mm
    cam.clip_start = 0.025
    cam.clip_end = 500
    cam.dof.use_dof = True
    cam.dof.focus_distance = (V(target) - o.location).length
    cam.dof.aperture_fstop = 5.61
    marker = scene.timeline_markers.new(name, frame=frame)
    marker.camera = o
    return o


def evening():
    rising_steam(data["warmth"])
    door = data["door"]
    tea = data["tea"]
    cut = data["cut"]
    street = lens("00  Coming home", (7.94, 1.468, 15.77), (0, -0.7, 3.25), 26, 1)

    def slide(cam, from_frame, to_frame, offset, target):
        for frame in (from_frame, to_frame):
            if frame == to_frame:
                cam.location += V(offset)
            cam.rotation_euler = (V(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
            for name in ["location", "rotation_euler"]:
                cam.keyframe_insert(data_path=name, frame=frame)

    slide(street, 1, door - 1, (-1.52, 0.92, 0.37), (0, -0.7, 3.25))
    a = lens("01  Welcome", data["room"], (-1.21, -1.045, 4.344), 31, door)
    lens("02  Listen", data["room"], (-1.21, -1.045, 4.436), 40, door + 61)
    seat = list(data["sofa"])
    seat[1] -= 0.31
    lens("03  Tea for two", seat, (-3.59, -0.196, 3.946), 31, tea)
    e = lens("04  A sip", (-2.036, 2.624, 0.444), (-3.511, -0.167, 4.047), 39, tea + 177)
    slide(e, tea + 177, cut - 1, (-0.069, -0.173, 0.022), (-3.511, -0.167, 4.047))
    lens("05  Nothing to say", data["deck"], (-3.048, -4.952, 4.328), 20, cut)
    for frame, title in [
        (door + 8, "回来啦"),
        (door + 66, "侧耳"),
        (door + 110, "摸摸头"),
        (tea + 9, "喝茶"),
        (tea + 291, "抿一口"),
        (cut + 12, "风铃"),
        (cut + 91, "看海"),
        (cut + 160, "回头"),
    ]:
        scene.timeline_markers.new(title, frame=frame)
    scene.frame_set(door + 21)
    scene.camera = a


animate()
if recital:
    from recital import cameras
    from ink import grade

    grade(cast)
    cameras(scene, data, lens_at)
else:
    evening()
proofs = selected_frames(scene, recital)
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.cycles.samples = 28
scene.cycles.use_denoising = True
scene.render.filepath = "//../output/renders/"
studio_view()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / (title + ".blend")), compress=True)
if "final" not in args:
    scene.render.resolution_percentage = 48
    scene.cycles.samples = 4
scene.cycles.samples = int(os.getenv("SAMPLES", scene.cycles.samples))
if "CPU_ONLY" in os.environ:
    scene.cycles.device = "CPU"
elif sys.platform == "darwin":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    if any(d.use for d in prefs.devices):
        scene.cycles.device = "GPU"
for frame, tag in proofs:
    if tag in args or "all" in args:
        scene.frame_set(frame)
        scene.render.filepath = str(ROOT / "output/renders" / (tag + ".png"))
        bpy.ops.render.render(write_still=True)
