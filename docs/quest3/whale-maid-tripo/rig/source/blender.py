import sys
from pathlib import Path

import bpy
from mathutils import Vector

if not bpy.app.background:
    raise RuntimeError('Build this study in a separate Blender process with --background --factory-startup.')

root = Path(__file__).resolve().parents[1]
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=str(root / 'Mio-baked.glb'), bone_heuristic='TEMPERANCE')
rig, = [obj for obj in scene.objects if obj.type == 'ARMATURE']
sculpt, = [obj for obj in scene.objects if obj.type == 'MESH']
assert len(rig.data.bones) == 18
assert len(sculpt.data.shape_keys.key_blocks) == 8
rig.name = 'Mio | Rig'
rig.data.display_type = 'OCTAHEDRAL'
rig.show_in_front = False
rig.hide_render = True
for section, prefixes, palette in [('Performance', ('FinL', 'FinR', 'Head', 'Curl'), 'THEME04'), ('Springs', ('Lock','CurlMid','CurlSoft','FinSoft'), 'THEME03'), ('Anchors', (), 'THEME13')]:
    group = rig.data.collections.new(section)
    for joint in rig.data.bones:
        selected = joint.name in prefixes if section == 'Performance' else joint.name.startswith(prefixes) and 'End' not in joint.name
        if (selected or section == 'Anchors') and not any(existing.name in {'Performance','Springs','Anchors'} for existing in joint.collections):
            group.assign(joint)
            joint.color.palette = palette
for item in list(rig.data.collections):
    if item.name not in {'Performance','Springs','Anchors'}:
        rig.data.collections.remove(item)
rig.data.collections['Anchors'].is_visible = False
scene.frame_start = 0
scene.frame_end = 179
for marker,frame in [('L fin', 7),('R fin',34),('Notice',62),('Look away',76),('Look back',117),('Speak',130),('Rest',166)]:
    scene.timeline_markers.new(marker,frame=frame)
camera_data = bpy.data.cameras.new('Portrait')
camera = bpy.data.objects.new('Camera',camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.type = 'ORTHO'
camera_data.ortho_scale = .45
camera_data.clip_start = .01
camera.location = (0,-1.12,.006)
camera.rotation_euler = (Vector((0,0,.001))-camera.location).to_track_quat('-Z','Y').to_euler()
scene.world = bpy.data.worlds.new('Porcelain')
scene.world.color = (.86,.914,.978)
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.render_aa = '8'
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = 896
scene.render.resolution_y = 896
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.film_transparent = False
scene.render.filepath = '//frames/mio-'
def configure(shading):
    shading.light = 'STUDIO'
    shading.studio_light = 'paint.sl'
    shading.color_type = 'VERTEX'
    shading.show_specular_highlight = False
    shading.background_type = 'WORLD'
    shading.show_cavity = True
    shading.cavity_type = 'WORLD'
    shading.curvature_ridge_factor = .34
    shading.curvature_valley_factor = .43
    shading.cavity_ridge_factor = .32
    shading.cavity_valley_factor = .58
configure(scene.display.shading)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        space = area.spaces.active
        space.clip_start = .001
        space.overlay.show_overlays = False
        space.region_3d.view_perspective = 'CAMERA'
        space.region_3d.view_camera_zoom = 12
        space.region_3d.view_location = (0,0,0)
        space.region_3d.view_distance = .58
        configure(space.shading)
scene.display.matcap_ssao_distance = .009
bpy.ops.object.select_all(action='DESELECT')
sculpt.select_set(True)
bpy.context.view_layer.objects.active = sculpt
for frame in (0,16,43,59,69,97,129,145,179):
    scene.frame_set(frame)
    print('SAMPLE',frame, [round(rig.pose.bones[name].rotation_quaternion.angle,3) for name in ['Head','FinL','FinR','CurlSoft']],{key.name:round(key.value,2) for key in sculpt.data.shape_keys.key_blocks if key.value>.001})
scene.frame_set(0)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'Mio-study.blend'),compress=True)
if args:
    for frame in args[1:]:
        scene.frame_set(int(frame))
        scene.render.filepath = str(Path(args[0]) / ('pose-'+frame+'.png'))
        bpy.ops.render.render(write_still=True)
