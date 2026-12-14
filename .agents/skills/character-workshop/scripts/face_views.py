"""Render paired face views from a JSON recipe. Works with Blender 4.5 or bpy."""
import hashlib
import json
import math
from pathlib import Path
import re
import sys

import bpy
from mathutils import Vector


def render(recipe, output):
    spec = json.loads(recipe.read_text(encoding='utf-8'))
    source = (recipe.parent / spec['source']).resolve()
    views = spec['views']
    ids = [v[0] for v in views]
    if not ids or len(set(ids)) != len(ids) or any(
        not re.fullmatch(r'[a-z0-9-]+', key) for key in ids
    ):
        raise ValueError('View IDs must be unique lowercase slugs.')
    if output.exists() and any(output.iterdir()):
        raise ValueError('Use an empty output folder to keep earlier evidence.')
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if spec.get('sha256', digest) != digest:
        raise ValueError('Source changed. Confirm the new baseline first.')
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    scene.frame_set(spec.get('frame', 1))
    for name, properties in spec.get('controls', {}).items():
        actor = scene.objects[name]
        for key, value in properties.items():
            if key not in actor:
                raise KeyError(f'Unknown control {name}.{key}')
            actor[key] = value
        actor.update_tag()
    bpy.context.view_layer.update()
    hide = [bpy.data.collections[name] for name in spec['hide_collections']]
    if not hide or any(c.hide_render or c not in list(scene.collection.children_recursive)
                       or not len(c.all_objects) for c in hide):
        raise ValueError('Choose populated, render-visible scene collections.')
    target = Vector(spec['target'])
    width = float(spec['span'])
    if not width > 0:
        raise ValueError('Expected a positive frame width.')
    data = bpy.data.cameras.new('Face inspection')
    cam = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = spec.get('samples', 8)
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.seed = 0
    scene.render.resolution_x = scene.render.resolution_y = spec.get('size', 768)
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.render.use_border = scene.render.use_stamp = False
    # Blender embeds a file path even with the visual stamp disabled.
    for prop in scene.render.bl_rna.properties:
        if prop.identifier.startswith('use_stamp_') and prop.type == 'BOOLEAN':
            setattr(scene.render, prop.identifier, False)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.quality = 96
    scene.render.use_file_extension = True
    data.clip_start, data.clip_end = width / 100, 100 * width
    data.ortho_scale = width
    data.sensor_fit = 'HORIZONTAL'
    output.mkdir(parents=True, exist_ok=True)
    report = dict(source_sha256=digest, blender=bpy.app.version_string,
                  recipe=spec, frames=[])
    for key, yaw, pitch, distance in views:
        a, e = map(math.radians, (yaw, pitch))
        if abs(pitch) >= 90 or distance < 0:
            raise ValueError('Use pitch within (-90, 90) and non-negative distance.')
        direction = Vector((math.sin(a)*math.cos(e), -math.cos(a)*math.cos(e), math.sin(e)))
        cam.location = target + direction * (distance or 8 * width)
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        data.type = 'PERSP' if distance else 'ORTHO'
        if distance:
            data.lens = data.sensor_width * distance / width
            data.clip_end = distance + width * 100
        bpy.context.view_layer.update()
        for mode in ('full', 'clear'):
            for collection in hide:
                collection.hide_render = mode == 'clear'
            file = output / f'{key}-{mode}.jpg'
            scene.render.filepath = str(file.resolve())
            bpy.ops.render.render(write_still=True)
            raw = file.read_bytes()
            if b'Blender:File:' in raw or str(source.parent).encode() in raw:
                raise ValueError('Source path embedded in output. Check metadata settings.')
            report['frames'].append({
                'image': file.name,
                'matrix': [list(row) for row in cam.matrix_world],
                'sha256': hashlib.sha256(raw).hexdigest(),
            })
            print('VIEW', file.name, flush=True)
    (output / 'report.json').write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
    )


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if len(args) != 2:
        raise SystemExit('Expected: recipe.json empty-output-dir')
    render(Path(args[0]).resolve(), Path(args[1]).resolve())
