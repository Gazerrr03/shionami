"""纽约街景模块与整楼配方。默认在 Saved/Temp/Hudson 预检，显式 --publish 后才合并正式目录。"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import os
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'ArtSource/Hudson/Publish'
TEMP = ROOT / 'Saved/Temp/Hudson'
KIT = Path('library/kits/hudson')
RECIPES = Path('Content/LevelControl/BuildLibrary/hudson')
INDEX = Path('library/index.json')
SERIES = 'hudson'
TITLE = '纽约街景'
BUILDINGS = {'bookshop', 'limestone', 'library', 'cafe'}
CLASSES = {'bookshop': '街角书店', 'limestone': '石灰岩老楼', 'library': '公共图书馆', 'cafe': '红砖咖啡馆'}
sys.path.insert(0, str(ROOT / 'Scripts/LevelControl'))
import kit_preflight as qa
import live_layout as ll


def require(test, label):
    if not test:
        raise ValueError(label)


def sha(path):
    with path.open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()


def encode(obj):
    return (json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + '\n').encode('utf-8')


def put(path, payload, expected=None):
    """同目录原子替换，保留未改变文件的写入时间。"""
    if expected is None and path.is_file() and path.read_bytes() == payload:
        return True
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as fp:
        fp.write(payload)
    try:
        if expected is not None and path.read_bytes() != expected:
            return False
        if payload != expected:
            os.replace(fp.name, path)
        return True
    finally:
        Path(fp.name).unlink(missing_ok=True)


def bottom(row):
    x, y, z = row['sourceOriginCm']
    return [x, y, z - row['sourceSizeCm'][2] / 2]


def build_component(row, identity, group, origin=None, angle=0):
    # 源网格中心和接口已经是 UE 厘米。仅装配位姿从 Blender 翻 Y 和偏航。
    yaw = math.remainder(-angle, 360.0) or 0
    position = [0, 0, 0]
    if origin is not None:
        x, y, z = origin
        cx, cy, cz = bottom(row)
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        position = [round(t, 7) for t in (x + cx*c - cy*s, -y + cx*s + cy*c, z + cz)]
    return dict(id='library/hudson/' + identity, kind='asset_mesh',
                assetPath=row['assetPath'], sourceSizeCm=row['sourceSizeCm'],
                sourceOriginCm=row['sourceOriginCm'], sizeCm=row['sourceSizeCm'],
                positionCm=position, yawDegrees=yaw, collision=bool(row['ucx']),
                editorGroup=TITLE + ' · ' + group, editorLabel=row['title'])


def stable_uid(uid):
    # 预留 24 字符实例名和路径分隔符，避免二次实例化时超过 96 字符。
    require(isinstance(uid, str) and uid.strip(), '缺少实例 UID')
    if re.fullmatch(r'[A-Za-z0-9_.-]{1,40}', uid):
        return uid
    stem = re.sub(r'[^A-Za-z0-9_-]+', '_', uid).strip('_')[:22] or 'item'
    return stem + '_' + hashlib.sha256(uid.encode('utf-8')).hexdigest()[:16]


def prepare(data):
    parts = data['parts']
    examples = data['examples']
    groups = []
    descriptors = {}
    require(parts, '没有母件')
    require(len(examples) == 4 and {e['key'] for e in examples} == BUILDINGS, '四栋建筑键不完整')
    require(not set(parts).intersection(BUILDINGS), '建筑键与单件键冲突')
    for key, row in parts.items():
        require(re.fullmatch(qa.kit_registry.KEY, key), f'单件键无效 {key}')
        master = row['master']
        require(re.fullmatch(r'SM_HD_[A-Za-z0-9_]+', master), f'母件名无效 {master}')
        expected = '/Game/AI_layout/Hudson/Meshes/' + master
        require(row['assetPath'] in (expected, expected + '.' + master), '网格目录不匹配 ' + key)
        row['assetPath'] = expected
        require(row['triangles'] > 0 and row['slots'], '检查网格和材质 ' + key)
        require(row['ucx'] >= 0, '碰撞体数量无效 ' + key)
        for k in ('sourceOriginCm', 'sourceSizeCm'):
            qa.vector(row[k], key + '.' + k)
        model = (SOURCE / row.get('model', 'FBX/' + master + '.fbx')).resolve()
        require(model.is_relative_to(SOURCE) and model.suffix.lower() == '.fbx', '模型源路径无效 ' + key)
        row.update(recipe='hudson/' + key, fbx=model.relative_to(ROOT).as_posix(),
                   thumbnail='thumbs/' + key + '.png')
        if row['group'] not in groups:
            groups.append(row['group'])
        obj = build_component(row, key, row['group'])
        offset = bottom(row)
        sockets = {p['id']: dict(type=p['type'], normal=p['normal'], up=p['up'],
                    positionCm=[round(t-o, 7) for t, o in zip(p['xyz'], offset)])
                   for p in row['ports']}
        descriptors[key] = dict(schemaVersion=1, entryType='module', title=TITLE + ' · ' + row['title'],
                                components=[obj], sockets=sockets)
    for ex in examples:
        key = ex['key']
        label = ex.get('title') or CLASSES[key]
        ex.update(recipe='hudson/' + key, title=label, thumbnail='thumbs/' + key + '.png')
        ids, components = set(), []
        for pose in ex['items']:
            uid = stable_uid(pose['uid'])
            require(uid.casefold() not in ids, '楼内重复 UID ' + key + '/' + uid)
            ids.add(uid.casefold())
            pt = qa.vector(pose['p'], uid)
            row = parts[pose['key']]
            obj = build_component(row, key + '/' + uid, label, pt, pose['angle'])
            # 调用本工程实际编译器反算网格原点，覆盖负坐标、偏心原点和斜置。
            unpacked, = ll.expand(obj)
            position = [unpacked['position'][k] for k in 'xyz']
            require(math.dist(position, [pt[0], -pt[1], pt[2]]) <= 1e-5 and
                    abs(math.remainder(unpacked['rotation']['yaw'] + pose['angle'], 360)) < 1e-6 and
                    list(unpacked['scale'].values()) == [1, 1, 1], '装配变换不一致 ' + obj['id'])
            components.append(obj)
        descriptors[key] = dict(schemaVersion=1, entryType='assembly', title=TITLE + ' · ' + label,
                                 components=components)
    cat = dict(id=SERIES, version='1.0.0', title=TITLE, unit='cm', groups=groups,
               parts=parts, examples=examples, portFrame='UE', placementFrame='Blender')
    return cat, descriptors


def registration(cat, publish):
    kit = ROOT / KIT
    blend = kit / 'hudson.blend'
    rows = list(cat['parts'].values())
    # 程序包只验证磁盘依赖和编译，场景实测另行记录。
    if publish:
        require(blend.is_file() and blend.stat().st_size > 0, '缺少 ' + str(blend))
        require((kit / 'blender_assets.cats.txt').is_file(), '缺少 Blender 分类表')
        for obj in rows + cat['examples']:
            thumb = kit / obj['thumbnail']
            require(thumb.is_file() and thumb.stat().st_size > 0, '缺少缩略图 ' + str(thumb))
        for row in rows:
            require(sha(ROOT / row['fbx']) == row['sha256'], 'FBX 与清单版本不一致 ' + row['master'])
            asset = ROOT / 'Content' / (row['assetPath'][6:] + '.uasset')
            require(asset.is_file() and asset.stat().st_size > 0, '缺少 UE 网格 ' + str(asset))
    components = [dict(id=r['master'], dims_m=[round(x/100, 8) for x in r['sourceSizeCm']],
                       tris=r['triangles'], meshes=1,
                       connectors=[r['master'] + '.' + p['id'] for p in r['ports']]) for r in rows]
    return dict(name=TITLE + ' / Hudson', id=SERIES, type='kit', category='kits',
                stage='installed' if publish else 'preview',
                tags=['modular', 'limestone', 'brick', 'storefront', 'neoclassical'],
                description='石灰岩老楼、街角书店、公共图书馆与红砖咖啡馆，可拆分装配。',
                source=(KIT / blend.name).as_posix(), source_sha256=sha(blend) if blend.is_file() else '',
                components=components, tris=sum(r['triangles'] for r in rows),
                materials=sorted({mat for r in rows for mat in r['slots']}),
                contract='kits/hudson/kit.md', path='kits/hudson/hudson.blend',
                catalog='kits/hudson/catalog.json', thumbnail='kits/hudson/thumbs/bookshop.png')


def contract(cat):
    summary = '\n'.join(
        f"| [{e['title']}]({e['thumbnail']}) | " + chr(96) + e['recipe'] + chr(96) +
        f" | {len(e['items'])} |" for e in cat['examples'])
    return f"""# 纽约街景 · Hudson

版本 {cat['version']}。[按建筑查看拆件](index.html) · [Blender 母件](hudson.blend) · [构件与端口](catalog.json) · [建模源](../../../ArtSource/Hudson/)。
共 {len(cat['parts'])} 个母件。室内制作范围为临街展示、门厅及窗后可见部分。

| 整楼 | 工作台配方 | 实例 |
|---|---|---:|
{summary}

## 安装与定位

- 单件使用 hudson/短键，整楼按表中键名调用。配方位于 Content/LevelControl/BuildLibrary/hudson。模型源、摘要、材质槽、碰撞数、实际尺寸及端口按目录逐件登记。
- 源场景采用米，+Z 朝上，−Y 朝街。目录 examples 的 p 为 Blender 厘米，angle 为度。工作台和 UE 对 Y 与偏航取反。sourceOriginCm 是 UE 本地包围盒中心。单件以底心为零，配方 sockets 的位置等于原端口 xyz 减去底心，normal 与 up 不变。
- 书店与石灰岩楼的标准开间为 400 × 360 cm。柱脚、柱头承面、柱顶分别在本层 +19、+295、+338 cm，腰线接至上一层 +19 cm。按接口类型和轴向原尺装配。
- 立面共用四方连续砖石和十六带收边图。保留 UV、顶点色和槽序。雕饰用独立 PBR 贴图，母件已完成镜像处理，配方不再缩放。
- 在项目根运行 ArtSource/Hudson/publish.py 可预检。显式 --publish 会更新本系列目录、配方和共享索引的 Hudson 记录。正式库登记后可用 shelf.py 刷新拆件图录。
- 离线已核对四栋楼的装配位置和接口。资产库已核对单件与整栋配方的检索和预览。UE 5.9 已重开回读材质、贴图、网格与碰撞，未在关卡中测试通行或帧率。
""".encode('utf-8')


def merge_index(destination, record):
    """从最新索引原位替换本套件记录。文件变更时重读重试。"""
    index = ROOT / INDEX
    for _ in range(5):
        raw = index.read_bytes()
        rows = json.loads(raw, object_pairs_hook=qa.unique)
        require(isinstance(rows, list), '共享索引须为列表')
        matches = [i for i, r in enumerate(rows) if r['id'] == SERIES]
        require(len(matches) <= 1, '重复 Hudson 记录')
        if matches:
            rows[matches[0]] = record
        else:
            rows.append(record)
        payload = encode(rows)
        if put(destination / INDEX, payload, raw if destination == ROOT else None):
            return
    raise RuntimeError('共享索引发生连续写入，未合并')


def run(source, publish):
    from check_ports import mates
    cat, entries = prepare(qa.read(source))
    joints = mates(cat)
    record = registration(cat, publish)
    TEMP.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(dir=TEMP, prefix='publish-'))
    files = {KIT / 'catalog.json': encode(cat), KIT / 'kit.md': contract(cat)}
    files.update({RECIPES / (k + '.json'): encode(v) for k, v in entries.items()})
    for path, payload in files.items():
        put(staging / path, payload)
    result = qa.catalog(staging / KIT / 'catalog.json', staging / RECIPES)
    result['assemblyJointPairs'] = sum(joints.values())
    if publish:
        check=qa.read(ROOT / KIT / 'ue_check.json')
        require(check.get('ok') and check.get('stage')=='check' and set(check['meshes'])==set(cat['parts']), '需要本版 UE 重开复验')
        for k,row in cat['parts'].items():
            require(row['sha256']==check['meshes'][k]['sha256'], '已更新网格，需重新验证 '+k)
        for path,expected in check['files'].items():
            require(sha(ROOT / path)==expected,'发布包已变更 '+path)
        result.update(qa.recipes(staging / RECIPES))
        for path, payload in files.items():
            put(ROOT / path, payload)
    else:
        for design in entries.values():
            for preview, detail in ((True, False), (True, True), (False, False)):
                require(ll.compile_scene(design, preview=preview, detail=detail)['parts'], design['title'])
    target = ROOT if publish else staging
    merge_index(target, record)
    print('HUDSON', 'PUBLISHED' if publish else 'DRY RUN', target)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publish', action='store_true', help='通过预检后发布到正式目录')
    parser.add_argument('--parts', type=Path, help='预检时可指定暂存清单')
    args = parser.parse_args()
    if args.publish and args.parts:
        parser.error('--parts 只用于预检')
    run(args.parts or SOURCE / 'parts.json', args.publish)
