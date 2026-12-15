"""Append the fitted body, keeping V3's weights, face materials and review cameras."""
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from math import radians
from mathutils import Quaternion


def fit(coords, rear=.029, fringe=.013, temple=.006):
    """Soft local adjustments in metres, shared by hair, hull and specular geometry."""
    p = coords.copy()
    x, y, z = coords.T
    def falloff(v, a, b):
        t = np.clip((v-a)/(b-a), 0., 1.)
        return t*t*(3-2*t)
    def band(v, a, b, c, d):
        return falloff(v, a, b)*falloff(v, d, c)
    p[:, 0] -= temple*band(x, -.122, -.093, -.075, -.055)*band(y, -.103, -.061, -.037, -.005)*band(z, 1.436, 1.468, 1.495, 1.535)
    p[:, 1] += rear*band(z, 1.20, 1.31, 1.365, 1.45)*band(y, .01, .042, .14, .21)*band(abs(x), .025, .08, .14, .22)
    p[:, 1] -= fringe*band(z, 1.20, 1.275, 1.355, 1.425)*band(y, -.175, -.116, -.049, -.016)*band(abs(x), .012, .035, .096, .135)
    p[:, 1] -= .004*band(z, 1.408, 1.441, 1.46, 1.482)*band(y, -.112, -.088, -.06, -.03)*band(x, -.098, -.072, -.054, -.028)
    p[:, 1] += .007*band(z, 1.06, 1.10, 1.134, 1.20)*band(y, .07, .116, .15, .21)*band(x, .074, .116, .158, .196)
    return p


def clear_hair(scene, rig):
    for name in ['Hair', 'Hair | Line', 'Hair | Gleam']:
        mesh = scene.objects[name].data
        p = fit(np.array([v.co[:] for v in mesh.vertices]))
        mesh.vertices.foreach_set('co', p.astype('f').ravel())
        mesh.update()

    # The locks swing in front of the raised shoulders during the two dances.
    # Preserve the recorded secondary motion and ease the correction in/out.
    for side, start, hold, release, end, degrees in [
        ('R', 736, 762, 820, 832, 17), ('R', 856, 867, 874, 888, 10),
        ('L', 864, 876, 884, 896, 10), ('R', 890, 902, 911, 920, 17),
    ]:
        bone = rig.pose.bones['Lock.' + side]
        for frame in range(start, end + 1):
            t = min(1., (frame - start) / (hold - start), (end - frame) / (end - release))
            angle = -radians(degrees) * t*t*(3-2*t)
            scene.frame_set(frame)
            bone.rotation_quaternion = Quaternion((1, 0, 0), angle) @ bone.rotation_quaternion
            bone.keyframe_insert('rotation_quaternion', frame=frame)
    scene.frame_set(1)

body_path, timing, destination = map(Path, sys.argv[sys.argv.index('--') + 1:])
motion = json.loads(timing.read_text())
scene = bpy.context.scene
assert bpy.app.background and len(motion) == 1028
assert destination.resolve() not in {Path(bpy.data.filepath).resolve(), body_path.resolve()}
scene.frame_set(1)
head, old = scene.objects['Head'], scene.objects['DeepSeek']
keys = head.data.shape_keys
assert set(motion[0][0]) == set(keys.key_blocks.keys()) - {'Basis'}
assert len(old.data.bones) == 38
old.name = 'Retired'
for name in ['Tail', 'Tail | Line', 'Body', 'Body | Line']:
    bpy.data.objects.remove(scene.objects[name], do_unlink=True)
with bpy.data.libraries.load(str(body_path), link=False) as (library, new):
    new.collections = ['DeepSeek | Body and Tail V5']
parts = new.collections[0]
scene.collection.children.link(parts)
rig = parts.objects['DeepSeek']
assert len(rig.data.bones) == 98
assert old.matrix_world == rig.matrix_world
for name in ['Head', 'Head | Line', 'Hair', 'Hair | Line', 'Hair | Gleam']:
    obj = scene.objects[name]
    assert obj.parent == old and obj.parent_type == 'OBJECT'
    for group in obj.vertex_groups:
        if group.name in old.data.bones:
            assert old.data.bones[group.name].matrix_local == rig.data.bones[group.name].matrix_local
    obj.parent = rig
    for mod in obj.modifiers:
        if mod.type == 'ARMATURE':
            mod.object = rig
for cam in bpy.data.collections['Review | Cameras'].objects:
    for constraint in cam.constraints:
        if constraint.target == old:
            constraint.target = rig
bpy.data.objects.remove(old, do_unlink=True)
rig.hide_set(False)
rig.show_in_front = False
rig.data.pose_position = 'POSE'
scene.name = 'DeepSeek'
scene.frame_start, scene.frame_end = 1, 1028
clear_hair(scene, rig)
scene.render.fps = 24
scene.timeline_markers.clear()
for position, text in [(1, 'Waiting'), (123, 'Attention'), (171, 'Listening'), (313, 'Considering'),
                       (397, 'Shift'), (471, 'Reply'), (591, 'At ease'), (721, 'Charleston Side'),
                       (833, 'Charleston Kick'), (921, 'Run')]:
    scene.timeline_markers.new(text, frame=position)
camera, contact = scene.camera, scene.objects['Contact']
for owner in [keys, camera, camera.data, contact]:
    owner.animation_data_clear()
camera.data.type = 'ORTHO'
camera.rotation_mode = 'XYZ'
for frame, (face, xyz, angles, zoom, shadow) in enumerate(motion, 1):
    for name, value in face.items():
        key = keys.key_blocks[name]
        key.value = value
        key.keyframe_insert('value', frame=frame)
    camera.location, camera.rotation_euler = xyz, angles
    camera.data.ortho_scale = zoom
    contact.location = shadow
    camera.keyframe_insert('location', frame=frame)
    camera.keyframe_insert('rotation_euler', frame=frame)
    camera.data.keyframe_insert('ortho_scale', frame=frame)
    contact.keyframe_insert('location', frame=frame)
keys.animation_data.action.name = 'DeepSeek | Face V3'
for action in {owner.animation_data.action for owner in [keys, camera, camera.data, contact]}:
    for layer in action.layers:
        for strip in layer.strips:
            for group in strip.channelbags:
                for curve in group.fcurves:
                    for p in curve.keyframe_points:
                        p.interpolation = 'LINEAR'
scene.render.resolution_x, scene.render.resolution_y = 900, 1000
scene.render.resolution_percentage = 100
scene.render.filepath = '//renders/DeepSeek-'
scene.frame_preview_start, scene.frame_preview_end = 1, 720
scene.use_preview_range = True
scene.frame_set(1)
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
head.hide_select = False
head.select_set(True)
bpy.context.view_layer.objects.active = head
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.overlay.show_overlays = False
            view.shading.type = 'MATERIAL'
            view.shading.use_scene_world = True
            view.shading.use_scene_lights = True
            view.region_3d.view_perspective = 'CAMERA'
            view.region_3d.view_camera_zoom = 0
            view.camera = camera
            view.lock_camera = False
bpy.data.orphans_purge(do_recursive=True)
assert len(bpy.data.armatures) == 1 and len(bpy.data.meshes) == 10
assert not any(obj.library or obj.data.library for obj in scene.objects if obj.data)
assert all(i.packed_file for i in bpy.data.images if i.source == 'FILE')
assert 'Drape' in scene.objects['Body'].data.color_attributes
assert 'Whale' in scene.objects['Tail'].data.color_attributes
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(destination), compress=True)
print('Saved a single rig with', len(rig.data.bones), 'bones and', len(keys.key_blocks) - 1, 'face shapes')
