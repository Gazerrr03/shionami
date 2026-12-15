"""Migrate an approved Blender take without rebaking any animation curves."""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from baseline import SOURCE, check_source, coordinates, labels, snapshot
from regions import eye_masks, mouth_masks, support_corners

work, out = map(Path, sys.argv[sys.argv.index('--') + 1:])
source = Path(bpy.data.filepath).parent
review = out / 'review'
config = json.loads((review / 'controls.json').read_text())
targets = config['targets']


def curves(action):
    return action.layers[0].strips[0].channelbags[0].fcurves


def split(head):
    data = head.data.shape_keys
    basis = coordinates(data.reference_key.data)
    parts = labels(head)
    regions = {**eye_masks(parts), **mouth_masks(parts, basis), 'blush': parts == 'Blush'}
    original = {k.name: coordinates(k.data) - basis for k in list(data.key_blocks)[1:]}
    action = data.animation_data.action
    saved = action.copy()
    old = {k.name: curves(saved).find(k.path_from_id('value')) for k in list(data.key_blocks)[1:]}
    curves(action).clear()
    for k in list(data.key_blocks)[1:]:
        if k.name not in targets:
            head.shape_key_remove(k)
    for name, (src, region) in targets.items():
        key = data.key_blocks.get(name) or head.shape_key_add(name=name, from_mix=False)
        key.slider_min = config['minimum'][name]
        xyz = basis + original[src] * regions[region][:, None]
        key.data.foreach_set('co', xyz.astype(np.float32).ravel())
        curves(action).new_from_fcurve(old[src], data_path=key.path_from_id('value'))
    bpy.data.actions.remove(saved)
    # An unassigned vertex or double-applied mask must fail at migration,
    # even if it did not move in the original animation.
    for src, delta in original.items():
        combined = sum(coordinates(data.key_blocks[n].data) - basis
                       for n, (s, _) in targets.items() if s == src)
        assert np.max(np.abs(combined - delta)) < 1.3e-7, src
    ids = support_corners(head, basis, work)
    head.active_shape_key_index = 0
    head.data.update()
    return ids


def face_export(scene):
    # Only the new morph deltas are transplanted into the original GLB.
    # Match the original exporter's color splits and vertex order.
    head = scene.objects['Head']
    bpy.ops.object.select_all(action='DESELECT')
    rig = scene.objects['DeepSeek']
    bpy.context.view_layer.objects.active = rig
    head.select_set(True)
    rig.select_set(True)
    head.data.color_attributes.remove(head.data.color_attributes['Flush'])
    tree = head.data.materials[0].node_tree
    tree.nodes.clear()
    output = tree.nodes.new('ShaderNodeOutputMaterial')
    shader = tree.nodes.new('ShaderNodeBsdfPrincipled')
    color = tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Porcelain'
    tree.links.new(color.outputs[0], shader.inputs['Base Color'])
    tree.links.new(shader.outputs[0], output.inputs[0])
    bpy.ops.export_scene.gltf(filepath=str(work / 'face.glb'), export_format='GLB', use_selection=True,
                              export_rest_position_armature=True, export_morph=True, export_morph_normal=False,
                              export_animations=False, export_all_vertex_colors=False, export_vertex_color='MATERIAL')


def compare(before, after, support):
    for prop in ['baseMeshes', 'bones', 'cameras']:
        assert before[prop] == after[prop], prop
    for frame, (a, b) in enumerate(zip(before['curves'], after['curves']), 1):
        assert {name: a[src] for name, (src, _) in targets.items()} == b, frame
    groups = labels(bpy.context.scene.objects['Head'])
    diff = np.load(work / 'v3.npy') - np.load(work / 'v2.npy')
    error = np.linalg.norm(diff, axis=-1) * 1000
    by_part = {str(part): error[:, groups == part].max(axis=1) for part in np.unique(groups)}
    worst = float(error.max())
    unchanged = np.ones(len(groups), bool)
    unchanged[support] = False
    preserved = float(error[:, unchanged].max())
    report = dict(sourceSHA256=SOURCE, frames=len(error), maxErrorMm=worst,
                  maxOutsideSupportMm=preserved, cornerSupportVertices=support.tolist(),
                  partMaxMm={k: float(v.max()) for k, v in by_part.items()},
                  frameMaxMm=error.max(axis=1).tolist(),
                  framePeakRegion=[str(groups[row.argmax()]) if row.max() else None for row in error],
                  partPeakFrames={k: int(v.argmax()) + 1 for k, v in by_part.items() if v.max() > 0},
                  before=before, after=after)
    (review / 'baseline.json').write_text(json.dumps(report, separators=(',', ':')) + '\n')
    print('Maximum evaluated vertex difference, mm:', worst, flush=True)
    if preserved > .001 or worst > 1.1:
        raise RuntimeError('Unexpected change to the original performance')


if __name__ == '__main__':
    if not bpy.app.background or source.resolve() == out.resolve() or Path(bpy.data.filepath).name != 'DeepSeek.blend':
        raise RuntimeError('Use a background process, Head V2/DeepSeek.blend and a separate destination')
    check_source(source)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    before = snapshot(scene, work, 'v2')
    support = split(scene.objects['Head'])
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / 'DeepSeek.blend'), compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(out / 'DeepSeek.blend'))
    compare(before, snapshot(bpy.context.scene, work, 'v3'), support)
    check_source(source)
    face_export(bpy.context.scene)
