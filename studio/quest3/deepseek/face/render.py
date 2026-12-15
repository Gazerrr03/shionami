"""Blender proof only. No camera-dependent shape corrections or reference overlays."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

work, mode = sys.argv[sys.argv.index('--') + 1:]
work = Path(work)
samples = json.loads((work / 'samples.json').read_text())
film = [s['weights'] for s in samples if s['label'] == 'film']
scene = bpy.context.scene
head = scene.objects['Head']
rig = scene.objects['DeepSeek']
camera = scene.camera
assert bpy.app.background
camera.animation_data_clear()
camera.data.animation_data_clear()
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.compression = 20
scene.eevee.taa_render_samples = 12 if mode == 'film' else 24
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.955, .969, .996, 1)


def shoot(name, yaw=0, pitch=0, hair=True, span=.356, focus=(0, -.036, 1.489), distance=0, size=720):
    for mesh in scene.objects:
        if mesh.type == 'MESH':
            mesh.hide_render = not mesh.name.startswith(('Head', 'Body') + (('Hair',) if hair else ()))
    a, b = map(math.radians, (yaw, pitch))
    ray = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    camera.location = Vector(focus) + ray * (distance or 3)
    camera.rotation_euler = (-ray).to_track_quat('-Z', 'Y').to_euler()
    if distance:
        camera.data.type = 'PERSP'
        camera.data.lens = 36 * distance / span
    else:
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = span
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.filepath = str(work / (name + '.png'))
    bpy.context.view_layer.update()
    bpy.ops.render.render(write_still=True)


def pose(weights):
    for key in list(head.data.shape_keys.key_blocks)[1:]:
        key.value = weights[key.name]


if mode in ('before', 'after'):
    for frame in [112, 146, 160, 179]:
        scene.frame_set(frame)
        motion = rig.pose.bones['Head'].matrix @ rig.data.bones['Head'].matrix_local.inverted()
        shoot(f'{mode}-{frame}', span=.398, focus=motion @ Vector((0, -.063, 1.516)), size=880)
    rig.data.pose_position = 'REST'
    head.data.shape_keys.animation_data_clear()
    for key in list(head.data.shape_keys.key_blocks)[1:]:
        key.value = 0
    shoot(mode + '-rest', hair=False)
    # Deliberately combine new inputs on V2 here. These are stress cases,
    # kept separate from the approved original take above.
    shy = dict(Bashful=1, LookSide=-.77, LookDown=.7, Blush=1)
    closed = {'Blink.L': 1, 'Blink.R': 1}
    raw = [{**shy, **closed}, {**closed, 'Surprise': 1}, {**shy, 'Surprise': 0, 'Parted': 1}]
    live = [film[41], film[75], [s['weights'] for s in samples if s['label'] == 'speech/shy'][34]]
    for i, weights in enumerate(raw if mode == 'before' else live):
        pose({k.name: weights.get(k.name, 0.) for k in list(head.data.shape_keys.key_blocks)[1:]})
        shoot(f'{mode}-mix-{i}', span=.301, focus=(0, -.046, 1.47))
    # Identical camera, inputs and clock on both sides. V2 has no isolated
    # round vowel, so the nearest available whole-expression key is Surprise.
    for i, (name, old_pose) in enumerate([('smile', {'Smile': 1, 'Blush': .36}),
                                          ('shy', shy), ('bright', {'Surprise': 1})]):
        ramp = [s for s in samples if s['label'] == 'speech/' + name]
        for j in range(36):
            sample = ramp[round(j * 100 / 35)]
            weights = sample['weights']
            if mode == 'before':
                vowel = sample['speech']
                gap = vowel['weight'] * vowel['open']
                weights = dict(old_pose, Parted=gap * (1 - vowel['round']),
                               Surprise=max(old_pose.get('Surprise', 0), gap * vowel['round']))
            pose({k.name: weights.get(k.name, 0.) for k in list(head.data.shape_keys.key_blocks)[1:]})
            shoot(f'{mode}-voice-{i*36+j:03}', span=.293, focus=(0, -.046, 1.468), size=512)
elif mode in ('views', 'film'):
    rig.data.pose_position = 'REST'
    head.data.shape_keys.animation_data_clear()
    if mode == 'views':
        for i, t in enumerate([29, 41, 75, 122]):
            pose(film[t])
            for j, (yaw, pitch) in enumerate([(0, 0), (36, 0), (90, 0), (-32, 23), (17, -21), (24, 0)]):
                shoot(f'view-{i}-{j}', yaw, pitch, j == 5, .325 if j == 5 else .349,
                      distance=.62 if j == 5 else 0)
        for i, key in enumerate(['smile', 'shy', 'bright']):
            ramp = [s for s in samples if s['label'] == 'speech/' + key]
            for j, t in enumerate([0, 34, 68, 100]):
                pose(ramp[t]['weights'])
                shoot(f'mouth-{i}-{j}', span=.293, focus=(0, -.046, 1.468))
    else:
        for t, frame in enumerate(film):
            pose(frame)
            yaw = -26 * math.sin(2 * math.pi * t / (len(film) - 1))
            shoot(f'film-{t:03}', yaw, 3, span=.378, distance=.69, size=800)
            shoot(f'clean-{t:03}', hair=False, span=.337, size=800)
else:
    raise ValueError(mode)
