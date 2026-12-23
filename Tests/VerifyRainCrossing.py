"""离线验证雨夜十字街的配方、复用、资源和回放证据。默认不读用户正在编辑的存档。"""
from collections import Counter
from pathlib import Path
import argparse
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'ArtSource/RainCrossing'
EVIDENCE = ROOT / 'Docs/Validation/RainCrossing'
sys.path.insert(0, str(ROOT / 'Scripts/LevelControl'))
sys.path.insert(0, str(ART))
import live_layout as ll
from layout_audit import InstanceIndex
import scene

PARENT = '/Game/SenseiMaterials/Materials/M_BlendMaster'
INSIDE = '/Game/AI_layout/RainInteriors/'
DISTRICT = '/Game/AI_layout/RainCrossing/'


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(path):
    with path.open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()


def require(condition, reason):
    if not condition:
        raise AssertionError(reason)


def keys(comps):
    return {c['id']: c for c in comps}


def package(asset_path):
    base = asset_path.split('.')[0]
    require(base.startswith('/Game/') and '..' not in base, base)
    return ROOT / 'Content' / (base[6:] + '.uasset')


def verify_cameras(summary, built):
    """比对实机位置、配方、采集帧与窗片编号，防止交付时混入旧版本。"""
    shots = read(EVIDENCE/'Bookmarks.json')
    require(shots['ok'] and shots['unchanged'] and shots['unchangedComponents'] and
            shots['unchangedReceipt'] and shots['repeatInstall'], '机位切换影响了场景')
    require(shots['parts']==summary['components'] and len(shots['views'])==15, '机位检查信息缺失')
    require(shots['views']['main']['expected']==list(scene.CAMERA), '主摄像机发生变化')
    for key,data in shots['views'].items():
        expected,actual = data['expected'], data['actual']
        require(len(expected)==len(actual)==6 and all(
            abs((x-y+180)%360-180 if i==4 else x-y)<.1 for i,(x,y) in enumerate(zip(actual,expected))),
            '实际视角有偏差 '+key)
    meta = read(EVIDENCE/'Sweep/Views.json')
    depth = read(EVIDENCE/'SweepDepth.json')
    require(meta['recipeHash']==summary['recipeHash'] and meta['receiptId']==depth['receiptId'],
            '视差拍摄与配方不一致')
    require(depth['ok'] and not depth['errors'] and max(depth['maxErrorCm'],depth['maxHoldoutErrorCm'])<=5,
            '实拍进深检查未通过')
    require(set(meta['windows'])==set(depth['rooms'])=={'Office','Retail','Meeting','Hotel'},'窗景种类不完整')
    raw,encoded=set(),set()
    for name,win in meta['windows'].items():
        room = depth['rooms'][name]
        require(room['window']==win['id'] and 'room_gain' in built.objects[win['id']], '测量对象发生变化')
        require(len(room['probes'])==2 and len(win['frames'])==49, '采样不完整 '+name)
        for probe in room['probes'].values():
            for test in [probe,probe['holdout']]:
                require(test['correlation']>=.75 and test['correlation']-test['flatCorrelation']>=.1
                        and abs(test['depthCm']-probe['expectedHorizontalCm'])<=5.01, '测量可信度不足 '+name)
        for k,t in [('', ''), ('Side', '_side')]:
            require(summary['roomCameras'][name+k]==shots['views'][name.lower()+t]['expected'], '室景机位不一致')
        require(win['frames'][24]['camera'][:4]==summary['roomCameras'][name][:4], '正视窗景位置不一致')
        for i,frame in enumerate(win['frames']):
            filename=f'{name}{i:02}.webp'
            require(frame['file']==filename and frame['angle']==(i-24)*1.25 and
                    frame['sha256']==digest(EVIDENCE/'Sweep'/filename), '采集帧有变化 '+filename)
            raw.add(frame['sourceHash'])
            encoded.add(frame['sha256'])
    require(len(raw)==len(encoded)==196, '发现重复机位图像')


def verify(live=False, evidence=True):
    doc = read(ROOT / 'Examples/RainCrossing.json')
    white = read(ROOT / 'Examples/RainCrossing-Blockout.json')
    comps = doc['components']
    count = len(comps)
    require(len(keys(comps)) == count and count > 0, '稳定 ID 冲突或缺失')
    require(all(c['id'].startswith('rain/') and c['kind'] == 'asset_mesh' for c in comps), '检测到非场景构件')
    require(all(c.get('editorLabel') and c.get('editorGroup') for c in comps), '分组或名称为空')
    require({c['kind'] for c in white['components']} >= {'floor','box','arc_wall','stairs'}, '缺少圆角白盒或楼梯')
    require(ll.compile_scene(white)['parts'], '白盒不可编译')
    cmd = ll.compile_scene(doc)
    pre = ll.compile_scene(doc, True)
    require(len(pre['parts']) == 12*count and not any(x['collidable'] for x in pre['parts']), '预览件或预览碰撞异常')
    require(len(cmd['parts']) == count, '细化件数不一致')
    names = Counter(c['assetPath'].split('.')[-1] for c in comps)
    mains = {'SM_City_Arcshop', 'SM_City_Arcbelt'}
    require({k for k in names if not k.startswith('SM_Rain_')} == mains, '圆角来源或场景范围变化')
    require(names['SM_Rain_SharedWall'] == 49, '共享墙芯复用数变化')
    for piece in comps:
        path = package(piece['assetPath'])
        require(path.exists() and path.stat().st_size > 0, str(path))
    modules = ROOT / 'Content/AI_layout/RainCrossing/Modules'
    require({f.stem for f in modules.glob('*.uasset')} == set(names)-mains, '发布目录与实际网格不符')
    require(len({digest(f) for f in modules.glob('*.uasset')}) == len(names)-2, '发现逐字节相同的网格')
    require(len(read(ART/'Surfaces/bands.json')) == 56, 'Trim 条带数变化')
    signs = read(ART / 'Signs/check.json')
    require(signs['count'] == 33 and digest(ART/'Signs/T_Rain_Signs.png') == signs['sha256'].lower(), '校样与招牌图集不符')
    env = cmd['liveEnvironment']
    spec = env['planarReflection']
    walk = spec['walkwayFilm']
    require(spec['enabled'] and walk['enabled'] and spec['planeZCm'] == 0 and walk['planeZCm'] == 15, '反射标高或开关变化')
    require(len(walk['rectsCm']) == 16 and len(spec['rectsCm']) == 3, '步道与主路分区变化')
    require(env['hideTemplate'] and len({s['id'] for s in cmd['localLights']}) == len(cmd['localLights']), '底板或灯光 ID 异常')
    # 本检查不依赖 Blender。独立重建作者的厘米坐标、模块名和窗景数量。
    import modules as author
    source_scene, designs, places = author.prepare()
    require(set(designs)==set(names)-mains, '源装配与实际入库网格不同')
    require({'rain/'+m['key']:m['mesh'] for m in places} ==
            {c['id']:c['assetPath'].split('.')[-1] for c in comps if '/RainCrossing/' in c['assetPath']}, '装配放置或 ID 变化')
    levels = source_scene._room_stats
    require(levels['room_count']==245 and levels['dark_count']==45, '室景覆盖变化')
    if live:
        source = read(ll.SCENE)
        require(keys(source['components']) == keys(comps), '当前用户存档与发布样例有差异')
        actual = read(ll.COMMAND)
        receipt = read(ll.RECEIPT)
        require(not actual['preview'] and not receipt['preview'], '正在预览')
        require(actual['requestId'] == receipt['requestId'] == read(ll.ROOT/'asset-material-result.json')['requestId'], '当前回执不同步')
        require(actual['parts'] == receipt['parts'] == ll.compile_scene(source)['parts'], '回执与存档逐件核对失败')
        idx = read(ll.ROOT/'part-index.json')
        require(idx == InstanceIndex(actual['parts']).serialize(idx['requestId']), '实例分组或槽位不一致')
    if evidence:
        ev = read(EVIDENCE/'Summary.json')
        verify_cameras(ev, source_scene)
        for name,h in ev['packageHashes'].items():
            # 旧清单保留当时的摘要。只有这三个窗材质能沿薄玻璃回读记录前进。
            if name in ('AI_layout/City/M_City_Glass.uasset',
                        'AI_layout/RainCrossing/Materials/M_Rain_Glazing.uasset',
                        'AI_layout/RainCrossing/Materials/M_Rain_Guard.uasset'):
                release = EVIDENCE.parent/'CityEditor/FacadeGlass'
                item = read(release/'Packages.json')['Content/'+name]
                check = read(release/'Glass.json')
                key = '/Game/'+name.removesuffix('.uasset')
                require(check['ok'] and item['before']==h and item['after']==check['hashes'][key]
                        and 'MSM_THIN_TRANSLUCENT' in check['parents'][key]['lit'], '玻璃回读与原包衔接失败 '+name)
                h = item['after']
            # 核对后续 Marso 发布的来源、默认 UV 和目标哈希。
            if name=='SenseiMaterials/Materials/M_BlendMaster.uasset':
                history=EVIDENCE.parent/'CityEditor'
                original=read(history/'PBRRelease.json')['protected'][name]
                marso=read(history/'V2/Marso.json')
                require(original==h and marso['scope']=='published','原父材质缺少连续的发布记录')
                switch=marso['switch']
                require(switch['parameter']=='UseMarsoUV1' and (switch['defaultUV'],switch['marsoUV'])==(0,1),
                        '原街区需保留 UV0，专属 Marso 贴图使用 UV1')
                h=marso['files']['Content/'+name]
                wall_record=history/'V5/Panels.json'
                if wall_record.is_file():
                    walls=read(wall_record)
                    require(walls['previousMaster']==h and walls['scope']=='published' and walls['ok'] and
                            walls['switch']['defaultValue'] is False and walls['switch']['marsoUV']==1 and
                            walls['switch']['defaultUV']==0,'室内墙材质未保留原 UV 与 Marso 变体')
                    h=walls['files']['Content/'+name]
            require(digest(ROOT/'Content'/name)==h, '发布资产变化 '+name)
        if __package__:
            from .VerifyRainSurfaces import verify as verify_surfaces
        else:
            from VerifyRainSurfaces import verify as verify_surfaces
        verify_surfaces(ev)
        require(digest(ROOT/'Examples/RainCrossing.json')==ev['recipeHash'], '配方变化')
        audit = read(EVIDENCE / 'SceneAudit.json')
        city = read(EVIDENCE / 'CityAudit.json')
        require(audit['ok'] and not audit['errors'] and not audit['missing'] and city['ok'] and not city['collapsedUV'], '导入网格存在问题')
        require(Counter({k:m['instances'] for k,m in audit['meshes'].items()}) == names-Counter(mains), '现场复用次数有差异')
        require(audit['windows']['corners']==980 and audit['windows']['unusedCorners']==0, '室内窗片顶点数变化')
        deps = read(EVIDENCE/'Dependencies.json')
        refs = deps['refs']
        require(not deps['missing'], 'UE 依赖不全')
        require(refs[INSIDE+'M_InteriorGlass']==[INSIDE+'T_InteriorAtlas'], '室内应只使用一张图集')
        want = {DISTRICT+'Textures/T_Rain_'+kind+'_'+channel for kind in ['Tile','Trim'] for channel in ['BC','N','ORM']}
        require(set(refs[DISTRICT+'Materials/MI_Rain_Exterior']) == want|{PARENT}, '外墙材质贴图或父材质变化')
        replay = read(EVIDENCE / 'Replay.json')
        stats = replay['applied']
        require(replay['ok'] and replay['cameraVerified'] and stats['executors']==1 and stats['parts']==count, '重开回放不完整')
        require(stats['requestId']==stats['receiptId'] and stats['sharedTarget'] and stats['reflectionCameras']==1, '回放回执或反射异常')
        for path,m in stats['materials'].items():
            if 'OPAQUE' in m['blend']:
                require(m['parent']==PARENT+'.M_BlendMaster',path)
        require(len(ev['routes'])==11 and all(j['ok'] for j in ev['routes']), '第三人称路线不完整')
    return dict(whitebox=len(white['components']),parts=count,preview=len(pre['parts']),meshes=len(names),
                groups=len(set(c['editorGroup'] for c in comps)),walls=names['SM_Rain_SharedWall'],
                lights=len(cmd['localLights']),archive=evidence,currentScene=live)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--live',action='store_true',help='附加核对本工程当前存档及回执，仅在场景未继续编辑时使用')
    parser.add_argument('--source-only',action='store_true',help='生成交付档案前只检查场景和资源')
    args = parser.parse_args()
    print('PASS', json.dumps(verify(args.live,not args.source_only),ensure_ascii=False))
