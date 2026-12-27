"""Read-only verification after reopening an exported native Blender file."""
from pathlib import Path
import json
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import DATA, WORK
from edition import location
from cycles_art import PALETTE


def value(block, prop, frame):
    original = block.path_resolve(prop)
    items = list(original) if hasattr(original, '__len__') else [original]
    if block.animation_data and block.animation_data.action:
        ad = block.animation_data
        bag = ad.action.layers[0].strips[0].channelbag(ad.action_slot)
        for line in bag.fcurves:
            if line.data_path == prop:
                items[line.array_index] = line.evaluate(frame)
    return items


def socket(tree, name, frame):
    return value(tree, tree.nodes[name].outputs[0].path_from_id('default_value'), frame)


def close(a, b, tol=.0005):
    if len(a) != len(b) or max(abs(x-y) for x, y in zip(a, b)) > tol:
        raise ValueError(f'{list(a)} != {list(b)}')


def check_film(scene):
    slug = scene['Take']
    sheet = json.loads((WORK/'reel'/(slug + '.json')).read_text())
    lo, hi = sheet['first'], sheet['last']
    assert (scene.frame_start, scene.frame_end) == (lo, hi)
    assert scene.cycles.samples == sheet['samples']
    assert scene.render.use_motion_blur == bool(sheet['shutter'])
    if sheet['shutter']:
        close([scene.render.motion_blur_shutter], [sheet['shutter']])
    cam = scene.camera
    assert cam.data.dof.use_dof == bool(sheet['iris'])
    water = next(m for m in bpy.data.materials if m.node_tree and m.node_tree.nodes.get('tide'))
    for frame in (lo, (lo+hi)//2, hi):
        p, q, lens, focus, t, _ = sheet['tracks'][frame-lo]
        close(value(cam, 'location', frame), p)
        close(value(cam.data, 'lens', frame), [lens])
        if sheet['iris']:
            close(value(cam.data, 'dof.focus_distance', frame), [focus])
        a = cam.rotation_euler.copy()
        a[:] = value(cam, 'rotation_euler', frame)
        close(a.to_matrix() @ Vector((0, 0, -1)), (Vector(q) - Vector(p)).normalized())
        close(socket(water.node_tree, 'tide', frame), [t*.216])
        close(socket(scene.world.node_tree, 'sky-turn', frame), [sheet['spin']])
        close(socket(scene.world.node_tree, 'evening', frame), [PALETTE[sheet['sky']]['time']])
        close(value(scene.objects['日差し'].data, 'energy', frame), [PALETTE[sheet['sky']]['energy']])
    assert scene.timeline_markers[0].camera == cam
    return sum(1 for ob in scene.objects if ob.get('actor') and ob.animation_data)


def check_layout(scene):
    folder = location()
    assert scene['Map revision'] == json.loads((folder/'map.json').read_text())['revision']
    world = json.loads((folder/'world.json').read_text())
    if world.get('plans'):
        # Compare actual shared meshes and each static fitting's transform
        # after reopening. The depot uses metres and retains the Z-up frame.
        from math import cos,sin
        from collections import defaultdict
        parts=defaultdict(list)
        for ob in scene.objects:
            if ob.type=='MESH' and ob.get('address'):
                parts[ob['address'],ob.data.name].append(ob)
        tested=0
        for key,x,y,z,a,sx,sy,sz,layer,lot,tag in world['instances']:
            if not key.startswith(('water/','panel/','fitting/','backroom/','dwelling/','joinery/panel',
                                   'joinery/track-','joinery/veranda-frame',
                                   'rooms/','life/','elevator/','door/','house/','tenant/')):continue
            if layer=='far' or tag and not tag.startswith(('slide','partition','liftcar','landing')):continue
            choices=parts[lot,key]
            assert choices,(lot,key)
            ob=min(choices,key=lambda o:(o.location-Vector((x,y,z))).length)
            assert len(ob.data.polygons)==world['meshes'][key][3],key
            close(ob.location,(x,y,z))
            close(ob.scale,(sx,sy,sz))
            close((cos(ob.rotation_euler.z),sin(ob.rotation_euler.z)),(cos(a),sin(a)))
            assert ob.get('actor','')==tag,(lot,key)
            choices.remove(ob)
            tested+=1
        print('Verified',tested,'architecture and furniture records',scene['Map revision'])
        if 'tree/sakura/lane' in world['meshes'] or 'tree/sakura/trained' in world['meshes']:
            # The viewport uses medium, while Cycles uses the full tree.
            # Include unaddressed planting along the roads and by the sea.
            trees=defaultdict(list)
            for ob in scene.objects:
                if ob.type=='MESH' and ob.data.name.startswith('tree/'):
                    trees[ob.data.name,int(ob.location.x)].append(ob)
            checked=0
            for key,x,y,z,a,sx,sy,sz,layer,lot,tag in world['instances']:
                if layer not in ('trees','medium'):continue
                candidates=[o for i in range(int(x)-1,int(x)+2)
                            for o in trees[key,i] if o.get('address','')==lot]
                assert candidates,(key,lot,x,y)
                ob=min(candidates,key=lambda o:(o.location-Vector((x,y,z))).length)
                close(ob.location,(x,y,z))
                close(ob.scale,(sx,sy,sz))
                close((cos(ob.rotation_euler.z),sin(ob.rotation_euler.z)),(cos(a),sin(a)))
                assert len(ob.data.polygons)==world['meshes'][key][3],key
                trees[key,int(ob.location.x)].remove(ob)
                checked+=1
            print('Verified',checked,'render and viewport tree records')

    if world.get('keepsakes'):
        effects = {ob.get('address') for ob in scene.objects if ob.type=='MESH' and ob.data.name.startswith('life/object/')}
        assert effects == set(world['keepsakes'])
        for model in ['public/engawa', 'public/lobby', 'public/concourse']:
            assert model in bpy.data.meshes, model
    if 'shioji/piano' in world['meshes']:
        assert len([ob for ob in scene.objects if ob.get('actor','').startswith('piano-')]) == 88
        assert all(ob.get('actor') != 'liner#wake' for ob in scene.objects)
        surfaces = {k for k in world['meshes'] if k.endswith('/pool-surface')}
        assert {'tide/oki/pool-surface', 'suikin/pool-surface', 'ashiyu/pool-surface'} <= surfaces
        if world.get('sento'):
            assert 'sento/pool-surface' in surfaces
        for key in world['meshes']:
            if key.startswith('tide/oki/window-'):
                assert any('aquarium' in m.name for m in bpy.data.meshes[key].materials)
        for item in surfaces:
            assert not any('inland sea' in m.name for m in bpy.data.meshes[item].materials)
    sets = {ob.get('address') for ob in scene.objects}
    assert all(h['id'] in sets for h in world['houses'])
    cameras = {ob.get('Location'): ob for ob in scene.objects if ob.type == 'CAMERA'}
    for v in world['views']:
        x, z, y = v['position']
        close(cameras[v['id']].location, [x, -y, z + 1.61])
    assert len(scene.timeline_markers) == 4*len(cameras) == scene.frame_end
    for j, key in enumerate(('azur','apricot','indigo','night')):
        frame = 1 + j*len(cameras)
        close(socket(scene.world.node_tree, 'sky-strength', frame), [PALETTE[key]['sky']])
    assert bpy.data.collections['medium'].hide_render
    assert not bpy.data.collections['trees'].hide_render
    print('Layout', len(cameras), 'cameras', len(scene.timeline_markers), 'frames',
          len(world['houses']), 'addresses')


if __name__ == '__main__':
    expected = json.loads((DATA/'map.json').read_text())['revision']
    total = frames = 0
    packed = [im for im in bpy.data.images if im.source == 'FILE' and im.filepath]
    assert len(packed) == 5 and all(im.packed_file and im.packed_file.size > 0 for im in packed)
    assert all(im.filepath.startswith('//') for im in packed)
    assert not bpy.data.libraries
    for scene in bpy.data.scenes:
        if 'Take' in scene:
            assert scene['Map revision'] == expected
        assert scene.render.engine == 'CYCLES'
        assert (scene.render.resolution_x, scene.render.resolution_y) == (2560, 1440)
        assert scene.render.fps == 60 and scene.render.fps_base == 1.
        if 'Take' in scene:
            total += check_film(scene)
            frames += 1 + scene.frame_end - scene.frame_start
        else:
            check_layout(scene)
    if '--scenes' in sys.argv:
        assert len(bpy.data.scenes) == int(sys.argv[sys.argv.index('--scenes')+1])
    if '--full' in sys.argv:
        assert (len(bpy.data.scenes), frames) == (26, 6000)
    print('OK', len(packed), 'packed images,', len(bpy.data.scenes), 'scenes,',
          len(bpy.data.objects), 'objects,', len(bpy.data.meshes), 'meshes,',
          total, 'animated parts,', frames, 'frames')
