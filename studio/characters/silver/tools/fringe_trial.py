"""Build two nondestructive fringe trials and compare against the locked A views."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

import bpy

HERE = Path(__file__).resolve().parents[1]
RENDERER = HERE.parents[2] / '.agents/skills/character-workshop/scripts/face_views.py'
LOCK = '刘海 · 右'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_variant(path, factor):
    # A, B, C are three positions on a single key. Retain Basis for rollback.
    bpy.ops.wm.open_mainfile(filepath=str(HERE/'source/YeXuan.blend'), load_ui=False, use_scripts=False)
    strand = bpy.context.scene.objects[LOCK]
    if strand.data.shape_keys or len(strand.data.vertices) != 1080:
        raise ValueError('Review fringe topology before continuing')
    basis = strand.shape_key_add(name='Basis', from_mix=False)
    key = strand.shape_key_add(name='Silver fringe | A 0 · B 0.5 · C 1', from_mix=False)
    for src, dst in zip(basis.data, key.data):
        # Same sheet coordinates as build.py. The root stays fixed. Ease out
        # between rows 84 and 114, then translate the tip without stretching it.
        row = 930 - src.co.z * 880 / 1.82
        t = min(1, max(0, (row - 84) / 30))
        dst.co.x = src.co.x - .008 * t * t * (3 - 2*t)
    key.value = factor
    strand.active_shape_key_index = 1
    bpy.ops.object.select_all(action='DESELECT')
    strand.select_set(True)
    bpy.context.view_layer.objects.active = strand
    bpy.context.scene.camera = next(o for o in bpy.context.scene.objects
                                    if o.type == 'CAMERA' and o.name.startswith('05 '))
    bpy.context.scene.render.filepath = '//portrait.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True, copy=True)


def trial(root):
    root = root.resolve()
    root.mkdir(parents=True, exist_ok=False)
    render = runpy.run_path(str(RENDERER))['render']
    measure = runpy.run_path(str(HERE/'tools/eye_visibility.py'))['measure']
    original = json.loads((HERE/'source/face-views.json').read_text(encoding='utf-8'))
    before = json.loads((HERE/'reviews/views/report.json').read_text(encoding='utf-8'))
    if before['recipe'] != original or digest(HERE/'source/YeXuan.blend') != original['sha256']:
        raise ValueError('Baseline or cameras have changed')
    for label, factor in [('B', .5), ('C', 1.0)]:
        model = root / (label + '.blend')
        build_variant(model, factor)
        recipe = root / (label + '.json')
        recipe.write_text(json.dumps(dict(original, source=model.name, sha256=digest(model)),
                                     ensure_ascii=False, indent=2), encoding='utf-8')
        dest = root / label
        render(recipe, dest)
        after = json.loads((dest/'report.json').read_text(encoding='utf-8'))
        if len(after['frames']) != len(before['frames']):
            raise ValueError('Missing frames')
        for a, b in zip(before['frames'], after['frames']):
            if a['matrix'] != b['matrix'] or a['image'] != b['image']:
                raise ValueError('Camera mismatch')
            if 'clear' in a['image'] and a['sha256'] != b['sha256']:
                print('Compare decoded no-hair pixels for', a['image'], flush=True)
        measure(dest, source=model)
        print('Finished', label, flush=True)
    if digest(HERE/'source/YeXuan.blend') != original['sha256']:
        raise ValueError('Source changed during trial')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
    if len(args) != 1:
        raise SystemExit('Expected a new output directory')
    trial(Path(args[0]))
