"""Read the local Head V2 take in a background Blender process."""
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np

SOURCE = {
    'Mio.blend': 'd182bd1acb5b0c7950bb4e56b4f06348d9a357942db4773f911a8c67bbb6e061',
    'Mio.glb': '055e5ec35569762d85ad7f4283126ef1e74196afa0d59f1287ca1c5a8efddd28',
}


def check_source(source):
    for name, expected in SOURCE.items():
        if hashlib.sha256((source / name).read_bytes()).hexdigest() != expected:
            raise ValueError(f'{name} does not match the Head V2 baseline')


def coordinates(points):
    result = np.empty(len(points) * 3, np.float32)
    points.foreach_get('co', result)
    return result.reshape(-1, 3)


def labels(head):
    return np.array([head.vertex_groups[v.groups[0].group].name for v in head.data.vertices])


def snapshot(scene, work, tag):
    head = scene.objects['Head']
    rig = scene.objects['Mio']
    keys = list(head.data.shape_keys.key_blocks)[1:]
    assert len(rig.pose.bones) == 38
    assert (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 408, 24)
    assert scene.view_layers['Review | No hair'].layer_collection.children['Hair | Toggle'].exclude
    assert len(bpy.data.collections['Review | Cameras'].objects) == 11
    base = {o.name: hashlib.sha256(coordinates(o.data.vertices)).hexdigest()
            for o in scene.objects if o.type == 'MESH'}
    bones, weights = [], []
    path = work / (tag + '.npy')
    poses = np.lib.format.open_memmap(path, mode='w+', dtype=np.float32,
                                      shape=(408, len(head.data.vertices), 3))
    for frame in range(1, 409):
        scene.frame_set(frame)
        bones.append([np.asarray(b.matrix, dtype='<f4') for b in rig.pose.bones])
        weights.append({k.name: k.value for k in keys})
        evaluated = head.evaluated_get(bpy.context.evaluated_depsgraph_get())
        poses[frame - 1] = coordinates(evaluated.data.vertices)
    scene.frame_set(1)
    poses.flush()
    return {'baseMeshes': base, 'bones': hashlib.sha256(np.array(bones)).hexdigest(),
            'curves': weights, 'cameras': [o.name for o in bpy.data.collections['Review | Cameras'].objects]}


def capture(out):
    path = Path(bpy.data.filepath)
    if not bpy.app.background or path.name != 'Mio.blend':
        raise ValueError('Load Head V2/Mio.blend in background mode')
    check_source(path.parent)
    scene = bpy.context.scene
    head = scene.objects['Head']
    keys = head.data.shape_keys
    if len(keys.key_blocks) != 10:
        raise ValueError('Expected neutral and nine V2 keys')
    out.mkdir(parents=True, exist_ok=False)
    take = snapshot(scene, out, 'v2')
    # Keep the neutral basis separate from frame 1, which already has a pose.
    np.save(out / 'neutral.npy', coordinates(keys.reference_key.data))
    np.save(out / 'regions.npy', labels(head))
    take.update(sourceSHA256=SOURCE, fps=24, metresPerUnit=scene.unit_settings.scale_length,
                keyFrames=[112, 146, 160, 179], views={
                    cam.name: dict(matrix=np.asarray(cam.matrix_world).tolist(),
                                   projection=cam.data.type, lens=cam.data.lens,
                                   span=cam.data.ortho_scale)
                    for cam in bpy.data.collections['Review | Cameras'].objects})
    check_source(path.parent)
    (out / 'take.json').write_text(json.dumps(take, indent=2) + '\n')


if __name__ == '__main__':
    capture(Path(sys.argv[sys.argv.index('--') + 1]))
