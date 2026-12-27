"""Pack a native editable Blender town and camera negatives, without runtimes.

Run once per file with --layout or --film. The location master contains every
address. Film scenes share stationary objects and mesh data, while keeping
each take's rigging, departure times and depth of field independently editable.
"""
from argparse import ArgumentParser
from pathlib import Path
from time import perf_counter
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Vector

from blender_city import Library as BaseLibrary, clean_start, make_camera, look_at, WORK, DATA, art
from film import keys, animate, camera_tracks
from framing import Stage

OUTPUT = WORK / 'release'
STATIONS = [
    ('午前', 'azur', .475, 0.), ('夕映え', 'apricot', .46, .51),
    ('雨あがり', 'indigo', .52, 1.27), ('宵', 'night', .52, 1.37),
]
CAPTIONS = {
    'furin': '軒下の音', 'harbour': '燈台', 'regatta': '白帆', 'seaside': '汐風電鉄',
    'crossing': '踏切', 'eki': '風待町駅', 'kazemachi': '風待町', 'post': '小さな郵便局長',
    'asa': '朝市', 'shirasu': '水揚げ', 'donburi': '一杯', 'kissaten': 'プリン',
    'brick': '倉庫街', 'bell': '授業の合図', 'bench': '藤の下のふたり', 'satsuki': '五月の風',
    'sakamichi': '階段の上で', 'suzu': '風守神社', 'petals': '桜吹雪', 'kumoji': '雲路',
    'umi': '海を見下ろす', 'observatory': '観測所', 'ginza': '銀座', 'afterrain': '雨あがり',
    'lastbus': '終バス', 'tanzaku': 'また、風の吹く日に。',
}


class Library(BaseLibrary):
    """The playable edition includes shallow tanks with animals under glass."""
    def display_pane(self):
        if not hasattr(self,'pane'):
            pane=bpy.data.materials.new('水槽　• polished aquarium glass')
            pane.use_nodes=True
            pane.cycles.emission_sampling='NONE'
            graph=art.Graph(pane)
            rim=graph.node('Fresnel')
            rim.inputs['IOR'].default_value=1.378
            glare=graph.node('BsdfAnisotropic')
            glare.inputs['Color'].default_value=(.585,.771,.821,1)
            glare.inputs['Roughness'].default_value=.097
            clear=graph.node('BsdfTransparent')
            clear.inputs['Color'].default_value=(.974,.992,1.,1.)
            graph.finish(graph.blend(rim.outputs[0],clear.outputs[0],glare.outputs[0]))
            self.pane=pane
        return self.pane

    def get(self, key):
        mesh = super().get(key)
        if key.startswith('tide/oki/window-'):
            for i,material in enumerate(mesh.materials):
                if material==self.mats[art.GLASS]:
                    mesh.materials[i]=self.display_pane()
        if key.endswith('/pool-surface'):
            for i, material in enumerate(mesh.materials):
                if material == self.mats[art.WATER]:
                    mesh.materials[i] = self.mats[art.CRYSTAL]
        return mesh


def note(title, body):
    text = bpy.data.texts.new(title)
    text.write(body.strip() + '\n')
    text.cursor_set(0)


def meters(scene):
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '16'
    scene.render.image_settings.exr_codec = 'ZIP'
    scene.render.filepath = '//prints/' + scene.name.split(' ・ ')[0] + '/#####'
    scene['Map revision'] = json.loads((art.DATA / 'map.json').read_text())['revision']


def changing_sky(city, schedule, tide):
    """Standard F-curves. No drivers, handlers, scripts or external packages on load."""
    times = [t[0] for t in schedule]
    blocks = []
    angles = []
    for frame, key, spin in schedule:
        p = art.PALETTE[key]
        blocks.append({'evening': p['time'], 'sky-strength': p['sky'], 'fill': (*p['fill'], 1.),
                       'horizon': (*p['haze'], 1.), 'falloff': p['fall'], 'sky-turn': spin})
        angles.append(tuple(Vector(p['sun']).to_track_quat('Z', 'Y').to_euler()))
    for item in [city.scene.world, *bpy.data.materials]:
        nt = item.node_tree
        if not nt:
            continue
        for name in blocks[0]:
            node = nt.nodes.get(name)
            if node:
                path = node.outputs[0].path_from_id('default_value')
                keys(nt, path, times, [b[name] for b in blocks], constant=True)
    sun = bpy.data.objects['日差し']
    keys(sun, 'rotation_euler', times, angles, constant=True)
    for target, key in [('energy', 'energy'), ('color', 'tint')]:
        keys(sun.data, target, times, [art.PALETTE[sky][key] for _, sky, _ in schedule], constant=True)
    water = city.mats[art.WATER].node_tree
    out = water.nodes['tide'].outputs[0]
    keys(water, out.path_from_id('default_value'), [a for a, b in tide], [.216*b for a, b in tide])


def shot_path(cam, view):
    def to_world(p):
        return (p[0], -p[2], p[1])
    # Views store feet for the engine. Blender cameras sit at the eye.
    x, y, ground = to_world(view['position'])
    look_at(cam, (x, y, ground + 1.61), to_world(view['target']), 25.4)
    cam.name = view['label']
    cam.data.name = cam.name
    cam['Location'] = view['id']


def anchor(scene, cam, name, start):
    m = scene.timeline_markers.new(name, frame=start)
    m.camera = cam


def sort_lights(objects, intensity):
    """Share power curves on identical fixtures in the layout file."""
    data = {}
    unused = []
    for ob in objects:
        lamp = ob.data
        key = tuple(lamp.color), lamp.type, lamp.energy, lamp.shadow_soft_size
        if key in data:
            ob.data = data[key]
            unused.append(lamp)
            continue
        data[key] = lamp
        frames, power = zip(*intensity)
        keys(lamp, 'energy', frames, [lamp.energy*p for p in power], constant=True)
    if unused:
        # Avoid a full dependency graph rescan per socket in a 50k-object town.
        assert all(block.users == 0 for block in unused)
        bpy.data.batch_remove(unused)


def layout(scene, city):
    scene.name = '風待町 ・ 町並み'
    meters(scene)
    # The liner is tied up in the static model. Its wake belongs to the sailing rig.
    city.build(lambda rec: rec[10] != 'liner#wake')
    city.move(0.)
    # Tree proxies are available for viewport work. Always use full geometry in renders.
    for rec in city.world['instances']:
        if rec[8] == 'medium':
            city.place(rec)
    city.sheets.clear()
    city.layer('medium').hide_render = True
    for layer in ['trees', 'furniture', 'petals', 'interiors', 'lights']:
        city.layer(layer).hide_viewport = True
    scene.cycles.samples = 36
    cams = []
    aerial = make_camera(scene)
    aerial.name = '風待町 ・ 海からの全景'
    look_at(aerial, (-153, -451, 283), (-26, 155, 7), 31.)
    cams.append(aerial)
    for view in sorted(city.world['views'], key=lambda v: v['id'] != 'windroad'):
        cam = make_camera(scene)
        shot_path(cam, view)
        cams.append(cam)
    schedule = []
    strengths = []
    marks = []
    for i, (name, sky, spin, bulbs) in enumerate(STATIONS):
        start = 1+i*len(cams)
        schedule.append((start, sky, spin))
        strengths.append((start, bulbs))
        for j, cam in enumerate(cams):
            label = name + ' / ' + cam.name
            anchor(scene, cam, label, start+j)
            marks.append(f'{start+j:3d}    {label}')
    scene.frame_end = len(marks)
    scene.camera = aerial
    changing_sky(city, schedule, [(1, 0), (len(marks), 1.45)])
    sort_lights(city.lights() + city.driving_lights(), strengths)
    sort_lights(city.room_lights(), [(f, max(.74, .8*v)) for f, v in strengths])
    scene.frame_set(1)
    note('01 ・ 从这里开始', f"""
風待町   KAZEMACHI   /   LOCATION MASTER

按左右方向键逐格切换视角。每个时段都有全景和 {len(cams)-1} 个街头机位。
上午、日落、雨后、夜晚的时段起点分别为 {'、'.join(str(t[0]) for t in schedule)} 帧。
这是全城静态布景。交通、行人和道具动画在分镜工程内。

1 Blender 单位 = 1 米。正 X 朝东，正 Y 向山，Z 向上。
同一构件的实例共享网格数据。需要只改一件时先使物体数据独立。
用 Outliner 搜索地块编号，物体自定义属性 address 对应引擎的住址。
按小键盘 0 离开相机，编辑前用 / 隔离所选物体。
实体模式用顶点色。按 F12 查看 Cycles 的印字、天空、材质与照明。

在大纲里，medium 用于视口预览，trees 用于最终渲染。
trees、petals、furniture、lights、interiors 在视口默认关闭。
在大纲的过滤器启用显示器图标，按需打开相应集合。
检查完整树冠时同时关闭 medium，避免两套枝叶叠放。
渲染包含完整几何，内存紧张时可用分镜文件打开单一镜头。

所有图像已打包。无需自动执行脚本或安装插件。
""")
    note('02 ・ 機位', '\n'.join(marks))
    note('03 ・ 地番', '\n'.join(
        f"{p['id']}    {p['district']}    {p['name']}    {p['levels']}F    {p['kit']}"
        for p in city.world['houses']))
    note('04 ・ 施設', '\n'.join(
        f"{p['id']}    {p['name']}    {p['kind']}" for p in city.world['precincts']))
    print('Town assembled', len(scene.objects), 'objects', len(cams), 'cameras', flush=True)


def action_frames(ob, pose, rec, take):
    """Keep exact samples in focus. Match the renderer's shutter subsampling."""
    path = take['tracks']
    tag = rec[10]
    if take['shutter']:
        gap = 1 if rec[8] in ('walkers', 'transport', 'transit', 'birds') else (
            6 if rec[8] == 'petals' else 3)
    else:
        gap = 1
    indices = np.unique(np.r_[0:len(path):gap, len(path)-1])
    times = [path[i][4] for i in indices]
    ob.cycles.use_deform_motion = False
    animate(ob, pose, tag, indices + take['first'], times)


def prepare_scene(scene, city, take, number):
    scene.name = f"{number:02d} ・ {CAPTIONS[take['slug']]}"
    meters(scene)
    scene.frame_start = take['first']
    scene.frame_end = take['last']
    scene.frame_current = take['first']
    scene.cycles.samples = take['samples']
    if take['shutter']:
        scene.render.use_motion_blur = True
        scene.render.motion_blur_shutter = take['shutter']
        scene.render.motion_blur_position = 'CENTER'
    scene.view_settings.exposure = take['exposure']
    scene['Take'] = take['slug']
    scene['Light'] = take['sky']
    cam = camera_tracks(make_camera(scene), take)
    cam.name = scene.name
    cam.data.name = scene.name
    anchor(scene, cam, scene.name, scene.frame_start)
    city.scene = scene
    city.groups = {}
    city.movers = []
    city.count = 0


def populate_scene(city, geog, take, scenery, prefix):
    """Only mesh data is shared between different takes of a moving actor."""
    prepare_scene(geog, city, take, prefix)
    path = take['tracks'][::16] + take['tracks'][-1:]
    eyes = [p for p, q, l, f, t, r in path]
    actors = city.actions.actors
    prev = {k: actors[k]['offset'] for k in take['offsets']}
    for k, delta in take['offsets'].items():
        actors[k]['offset'] += delta
    subject = Stage(city.world)
    cast = subject.cast([(p, q, l, t) for p, q, l, f, t, r in path], take['reach'])
    for rec in cast:
        fixed = not rec[10] or rec[10] == 'slide'
        if not fixed:
            city.place(rec)
            continue
        identity = tuple(rec)
        if identity not in scenery:
            scenery[identity] = city.place(rec)
        else:
            layer, zone = rec[8:10]
            section = zone[:3] if zone and zone[0].isdigit() else ''
            city.layer(layer, section).objects.link(scenery[identity])
    for k, offset in prev.items():
        actors[k]['offset'] = offset
    city.sheets.clear()
    if take['rooms']:
        city.room_lights(eyes, 10., take['rooms'])
    if take['bulbs']:
        city.lights(eyes, take['bulbs'], take['radius'])
        city.driving_lights(min(1., take['bulbs']))
    for ob, pose, rec in city.movers:
        action_frames(ob, pose, rec, take)
    # Keep related layers together in the Outliner.
    for (layer, section), col in city.groups.items():
        col.name = f"{prefix:02d} / {layer}" + (f" / {section}" if section else '')
    print(geog.name, len(cast), 'parts,', len(city.movers), 'motions', flush=True)


def reel(scene, city, names):
    pages = WORK / 'reel'
    edit = json.loads((pages / 'edit.json').read_text())
    takes = []
    for number, shot in enumerate(edit, start=1):
        name = shot['slug']
        if not names or name in names:
            takes.append((number, json.loads((pages / (name + '.json')).read_text())))
    if not takes or set(names) - {t['slug'] for num, t in takes}:
        raise ValueError('Unknown shot')
    # Make copies of the empty stage. The sky, sun and node trees use global frame numbers.
    scenes = [scene] + [scene.copy() for _ in takes[1:]]
    sun = bpy.data.objects['日差し']
    for scene_copy in scenes[1:]:
        scene_copy.use_fake_user = True
        for obj in list(scene_copy.collection.objects):
            if obj != sun:
                scene_copy.collection.objects.unlink(obj)
        if not scene_copy.collection.objects.get(sun.name):
            scene_copy.collection.objects.link(sun)
        scene_copy.world = scene.world
    schedule = [(v['first'], v['sky'], v['spin']) for n, v in takes]
    tide = [(v['first']+j, frame[4]) for n, v in takes for j, frame in enumerate(v['tracks'])]
    changing_sky(city, schedule, tide)
    scenery = {}
    cue = []
    start = perf_counter()
    for sc, (num, take) in zip(scenes, takes):
        populate_scene(city, sc, take, scenery, num)
        cue.append(f"{sc.frame_start:4d} — {sc.frame_end:4d}     {sc.name}     {take['slug']}")
        print('Elapsed', round(perf_counter()-start, 1), 's', flush=True)
    scene.frame_set(scene.frame_start)
    note('01 ・ 开拍', """
風待町   KAZEMACHI   /   CAMERA NEGATIVES

使用窗口上方的场景下拉框换镜头。帧号沿用全片 60 fps 时间线。
每场独立保留了机位、焦点、道具、人物与光照。
每个角色的关节在世界坐标下有自己的运动曲线。
手臂、小腿、足、车轮等分别可以编辑，actor 属性记录归属。
固定建筑共享实例。改造同一构件会在其他场景中生效。

用小键盘 0 退出机位。按 F12 看当前帧。默认输出为线性半精度 EXR。
按镜头准备的景别之外会省略模型，大幅调机位请使用全城布景文件。
整片的调色、纹章、字幕与声音在后期完成，留在放映版和母版中。
全部曲线与图像内嵌。无需启用脚本、驱动器或外部插件。
""")
    note('02 ・ 絵コンテ', '\n'.join(cue))


def deliver(scene, dest, *, edit_curve=False):
    """Pack the five textures and remove machine-specific paths from the project."""
    for screen in bpy.data.screens:
        for area in screen.areas:
            if edit_curve and area.type == 'PROPERTIES':
                area.spaces.active.context = 'MODIFIER'
            if area.type != 'VIEW_3D':
                continue
            view = area.spaces.active
            view.region_3d.view_perspective = 'CAMERA'
            view.overlay.show_overlays = edit_curve
            if edit_curve:
                view.overlay.show_extras = False
                view.overlay.show_outline_selected = False
                view.overlay.show_floor = False
                view.overlay.show_axis_x = view.overlay.show_axis_y = False
                view.region_3d.view_distance = 108.
                view.region_3d.view_location = (0., 0., 0.)
            view.shading.color_type = 'VERTEX'
            view.shading.show_cavity = False
            view.clip_end = 6400.
    print('Packing', [(s.name, s.users) for s in bpy.data.scenes], flush=True)
    bpy.ops.file.pack_all()
    for img in bpy.data.images:
        if img.source != 'FILE' or not img.filepath:
            continue
        if not img.packed_file:
            raise RuntimeError('Unpacked texture ' + img.name)
        img.filepath_raw = '//art/' + Path(img.filepath).name
    dest.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(dest), compress=True, relative_remap=False)
    print('Saved', dest.name, f'{dest.stat().st_size/1.e6:.1f} MB', flush=True)


if __name__ == '__main__':
    cli = ArgumentParser()
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument('--layout', action='store_true')
    mode.add_argument('--film', action='store_true')
    cli.add_argument('--out', type=Path)
    cli.add_argument('--takes', nargs='*', default=[])
    args = cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    file = 'Kazemachi.blend' if args.layout else 'Kazemachi-Film.blend'
    dest = (args.out or OUTPUT/file).resolve()
    if dest.exists():
        raise FileExistsError('Choose a new file to preserve the previous edition')
    scene = clean_start()
    if args.layout:
        from edition import location
        art.DATA = location()
        town = Library(art.DATA)
    else:
        town = BaseLibrary()
    if args.layout:
        layout(scene, town)
    else:
        reel(scene, town, args.takes)
    deliver(scene, dest)
