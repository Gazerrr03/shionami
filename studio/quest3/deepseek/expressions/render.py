"""Offline Head V3 preview. The source scene is never saved."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

model, out = map(Path, sys.argv[sys.argv.index('--') + 1:])
plan = json.loads((out / 'preview.json').read_text())
if not bpy.app.background:
    raise RuntimeError('Run in a separate Blender background process')
if model.suffix.lower() == '.blend':
    bpy.ops.wm.open_mainfile(filepath=str(model), load_ui=False, use_scripts=False)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(model))

scene = bpy.context.scene
# Old Head V3 studies can play new samples only when all missing keys are at rest.
names = {'Blink.L', 'Blink.R', 'LookSide', 'LookDown', 'Blush', 'Iris.Soft', 'Lip.Tense', 'Lip.Open', 'Lip.Round'}
names.update(f'{stem}.{side}' for side in 'LR' for stem in
             ('Lid.Soft', 'Lid.Wide', 'Brow.Inner', 'Brow.Lift', 'Brow.Warm', 'Lip.Smile'))
names.update(k for take in plan['takes'] for frame in take['weights'] for k, v in frame.items() if v)
faces = [o for o in scene.objects if o.type == 'MESH' and o.data.shape_keys
         and names <= set(o.data.shape_keys.key_blocks.keys())]
if len(faces) != 1:
    raise ValueError('Expected one face with all active morphs')
head = faces[0]
for obj in scene.objects:
    if obj.type == 'ARMATURE':
        obj.data.pose_position = 'REST'
    if obj.type == 'MESH':
        obj.hide_render = obj != head and obj.name != 'Head | Line'

# Samples have already passed through the runtime mixer. Bypass slider
# drivers and the greeting clip, including glTF's unsigned default range.
keys = head.data.shape_keys
keys.animation_data_clear()
line = scene.objects.get('Head | Line')
outline = line.data.shape_keys if line else None
if outline:
    outline.animation_data_clear()
keys.key_blocks['LookSide'].slider_min = -1
scene.timeline_markers.clear()
cam = bpy.data.objects.new('Preview', bpy.data.cameras.new('Preview'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.type = 'ORTHO'
cam.data.ortho_scale = .23
scene.world = bpy.data.worlds.new('Preview')
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.91, .94, .99, 1)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 8
scene.render.resolution_x = scene.render.resolution_y = plan['size']
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.compression = 18
scene.render.film_transparent = False
for row, take in enumerate(plan['takes']):
    for col, yaw in enumerate(plan['views']):
        a = math.radians(yaw)
        ray = Vector((math.sin(a), -math.cos(a), 0))
        cam.location = Vector((0, -.066, 1.468)) + ray * 2
        cam.rotation_euler = (-ray).to_track_quat('-Z', 'Y').to_euler()
        for i, weights in enumerate(take['weights']):
            for name, value in weights.items():
                if name in keys.key_blocks:
                    keys.key_blocks[name].value = value
                if outline and name in outline.key_blocks:
                    outline.key_blocks[name].value = value
            bpy.context.view_layer.update()
            scene.render.filepath = str(out / 'frames' / f'{row}-{col}-{i}.png')
            bpy.ops.render.render(write_still=True)
