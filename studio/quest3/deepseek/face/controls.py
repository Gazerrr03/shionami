"""A head-only Blender study. Select Head > Object > Custom Properties."""
import json
import sys
from pathlib import Path

import bpy

work, out = map(Path, sys.argv[sys.argv.index('--') + 1:])
assert bpy.app.background and Path(bpy.data.filepath) == out / 'DeepSeek.blend'
review = out / 'review'
config = json.loads((review / 'controls.json').read_text())
names = list(config['targets'])


def install(head):
    keys = head.data.shape_keys
    keys.animation_data_clear()
    for name in names:
        head[name] = 0.
        head.id_properties_ui(name).update(min=config['minimum'][name], max=1., default=0.,
                                           description=f'{name} · {config["targets"][name][1]}')

    def drive(name, inputs, formula):
        key = keys.key_blocks[name]
        key.value = 0
        driver = key.driver_add('value').driver
        driver.type = 'SCRIPTED'
        for symbol, control in inputs.items():
            var = driver.variables.new()
            var.type = 'SINGLE_PROP'
            var.name = symbol
            var.targets[0].id = head
            var.targets[0].data_path = f'["{control}"]'
        driver.expression = formula

    # Simple expressions work with auto-run disabled. Driver inputs are the
    # raw sliders, never another driven key, so evaluation order is immaterial.
    handled = set()
    for group in config['groups']:
        inputs = dict(zip('abc', group['members']))
        divisor = 'max(1,' + '+'.join(inputs) + ')'
        factor = '1'
        if 'priority' in group:
            inputs['p'] = group['priority']
            factor = '(1-p)'
        for symbol, name in inputs.items():
            if symbol != 'p':
                drive(name, inputs, f'{symbol}*{factor}/{divisor}')
                handled.add(name)
    inputs = dict(l='Lip.Smile.L', r='Lip.Smile.R', t='Lip.Tense', a='Lip.Open', b='Lip.Round')
    gap = 'min(1,a+b)'
    release = f't*{gap}*(2-{gap})'
    ratio = config['pressedCornerRatio']
    for symbol in 'lrt':
        name = inputs[symbol]
        value = f't-({release})' if symbol == 't' else f'{symbol}+{ratio}*{release}'
        drive(name, inputs, f'({value})/max(1,t+max(l,r))')
        handled.add(name)
    for name in set(names) - handled:
        drive(name, {'v': name}, 'v')


def make_study(scene):
    head = scene.objects['Head']
    rig = scene.objects['DeepSeek']
    cams = sorted(bpy.data.collections['Review | Cameras'].objects, key=lambda cam: cam.name)
    scene.view_layers.remove(scene.view_layers['Review | No hair'])
    scene.camera = cams[0]
    scene.timeline_markers.clear()
    rig.data.pose_position = 'REST'
    rig.animation_data_clear()
    install(head)
    for obj in list(scene.objects):
        if obj not in (rig, head, scene.objects['Head | Line'], *cams):
            bpy.data.objects.remove(obj, do_unlink=True)
    for i, camera in enumerate(cams):
        camera.constraints.clear()
        scene.timeline_markers.new(camera.name.split(' | ')[1], frame=1 + 24 * i).camera = camera
    scene.frame_end = 24 * len(cams)
    scene.render.resolution_x = scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.filepath = '//Head-'
    scene.frame_set(1)
    rig.hide_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    head.hide_select = False
    head.hide_set(False)
    head.select_set(True)
    bpy.context.view_layer.objects.active = head
    for screen in bpy.data.screens:
        for area in screen.areas:
            space = area.spaces.active
            if area.type == 'VIEW_3D':
                space.overlay.show_overlays = False
                space.shading.type = 'MATERIAL'
                space.shading.use_scene_world = True
                space.shading.use_scene_lights = True
                space.region_3d.view_perspective = 'CAMERA'
                space.region_3d.view_camera_zoom = 4
                space.region_3d.view_location = (0, 0, 1.49)
                space.region_3d.view_distance = .49
                space.clip_start = .005
                space.camera = cams[0]
                space.lock_camera = False
            elif area.type == 'PROPERTIES' and screen.name == 'Layout':
                space.context = 'OBJECT'
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(review / 'Head.blend'), compress=True)


def verify_study():
    bpy.ops.wm.open_mainfile(filepath=str(review / 'Head.blend'))
    scene = bpy.context.scene
    head = scene.objects['Head']
    keys = head.data.shape_keys
    assert len(keys.animation_data.drivers) == len(names)
    for mark in scene.timeline_markers:
        scene.frame_set(mark.frame)
        assert scene.camera == mark.camera
    count = 0
    peak = 0
    for sample in json.loads((work / 'samples.json').read_text()):
        if sample.get('speech') is not None:
            continue
        for key in names:
            head[key] = float(sample['pose'].get(key, 0.))
        head.update_tag()
        bpy.context.view_layer.update()
        for key, expected in sample['weights'].items():
            got = keys.key_blocks[key].value
            # A Blender driver can snap near-zero values to zero. 1e-5
            # weight moves even a 20 mm shape by at most 0.0002 mm.
            peak = max(peak, abs(got - expected))
            if abs(got - expected) > 1e-5:
                raise ValueError((sample['label'], key, expected, got))
        count += 1
    evidence = dict(poses=count, cameras=len(scene.timeline_markers), maxWeightError=peak)
    (review / 'sliders.json').write_text(json.dumps(evidence, indent=2) + '\n')
    print('Blender sliders', evidence)


make_study(bpy.context.scene)
verify_study()
