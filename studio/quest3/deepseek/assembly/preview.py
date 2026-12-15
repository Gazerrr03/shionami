"""Render the actual full rig from review angles without changing saved cameras."""
from pathlib import Path
from math import radians, sin, cos, pi
import sys
import bpy
from mathutils import Vector

out, mode = sys.argv[-2:]
out = Path(out)
out.mkdir(exist_ok=True)
scene = bpy.context.scene
rig = scene.objects['DeepSeek']
cam = scene.camera
cam.animation_data_clear()
cam.data.animation_data_clear()
scene.use_preview_range = False
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.945, .963, 1., 1.)
r = scene.render
r.use_persistent_data = True
r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'
r.image_settings.color_mode = 'RGB'
r.image_settings.compression = 20
scene.eevee.taa_render_samples = 10 if mode == 'film' else 28


def render(name, frame, yaw, pitch, height, focus, size):
    scene.frame_set(frame)
    a, b = radians(yaw), radians(pitch)
    ray = Vector((sin(a)*cos(b), -cos(a)*cos(b), sin(b)))
    if focus == 'head':
        pose = rig.pose.bones['Head'].matrix @ rig.data.bones['Head'].matrix_local.inverted()
        focus = pose @ Vector((0, -.038, 1.457))
    cam.location = Vector(focus) + 4 * ray
    cam.rotation_euler = (-ray).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = height
    r.resolution_x, r.resolution_y = size
    r.filepath = str(out / (name + '.png'))
    bpy.ops.render.render(write_still=True)


if mode == 'stills':
    for i, a in enumerate([0, -43, 90, 149]):
        render('body-' + str(i), 476, a, 3, 1.89, (0, .05 if a else 0, .856), (640, 1080))
    for i, (frame, a) in enumerate([(160, 0), (343, 32), (516, -17), (596, 2)]):
        render('head-' + str(i), frame, a, 2, .572, 'head', (720, 720))
elif mode == 'film':
    # Three real-time excerpts. Silhouette, bow and flukes, then the reply.
    for t in range(288):
        if t < 96:
            u = t / 95
            shot = (107 + t, -10 + 18*u, 3, 1.90, (0, 0, .854))
        elif t < 168:
            u = (t - 96) / 71
            shot = (380 + t - 96, 148 - 26*u, 5, 1.89, (0, .10, .85))
        else:
            u = (t - 168) / 119
            shot = (457 + t - 168, 14 * cos(pi*u), 3, .74 - .105*u, 'head')
        render(f'shot-{t:03}', *shot, (800, 1000))
else:
    raise ValueError(mode)
