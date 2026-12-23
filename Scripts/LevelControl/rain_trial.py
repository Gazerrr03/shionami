"""广告试装数据。浏览器和 PIE 间仅交换本地注册编号及位姿，不采用外部网格路径。"""
from functools import lru_cache
import re

import live_layout as ll
import rain_library


@lru_cache(maxsize=1)
def registry():
    db = rain_library.index()
    originals = {c['id']: c for c in db['components'] if c['id'] in db['hosts']}
    sources = {}
    for s in db['signs']:
        component = s['component']
        m = re.fullmatch(r'/Game/AI_layout/RainLibrary/SM_RL_Ad_([a-f0-9]{16})\.SM_RL_Ad_\1', component['assetPath'])
        if not m:
            raise ValueError('本机广告库编号异常')
        sources[m[1]] = component
    buildings = {b['anchorId']: set(b['ids']) for b in db['buildings']}
    return db['hosts'], originals, {r['id']: r for r in db['signs']}, sources, buildings


def pose(row):
    return dict(positionCm=ll.vector(row.get('positionCm'), '广告位置'),
                sizeCm=ll.vector(row.get('sizeCm'), '广告尺寸', 1, 100000),
                yawDegrees=ll.number(row.get('yawDegrees', 0), '广告角度', -360, 360),
                mirrorX=row.get('mirrorX', False))


def expand(item):
    """试装和正式施工调用同一个网格轴心换算，源尺寸和资产路径只从库内取。"""
    hosts, originals, _, sources, _ = registry()
    key, kind = item['source'], item['kind']
    if kind == 'board' and key in sources:
        source = sources[key]
        asset = source['assetPath']
    elif kind in ('shell', 'original') and key in hosts:
        source = originals[key]
        asset = hosts[key]['assetPath' if kind == 'shell' else 'originalPath']
    else:
        raise ValueError('广告试装素材未登记')
    comp = dict(id=item['id'], kind='asset_mesh', assetPath=asset,
                sourceSizeCm=source['sourceSizeCm'], sourceOriginCm=source['sourceOriginCm'],
                collision=False, **pose(item))
    return ll.expand(comp)[0]


def compile_ads(data, msg, objects, scene):
    if not isinstance(data, dict) or set(data) != {'anchorId', 'split', 'boards'}:
        raise ValueError('广告试装数据无效')
    anchor, split, boards = data['anchorId'], data['split'], data['boards']
    if (not isinstance(anchor, str) or not anchor or len(anchor) > 96
            or not isinstance(split, list) or len(split) > 64 or not all(isinstance(x, str) for x in split)
            or len(set(split)) != len(split) or not isinstance(boards, list) or len(boards) > 256):
        raise ValueError('广告试装范围无效')
    ids = set(msg['ids'])
    assembly = 'assembly' in msg
    if ((assembly and split) or (ids and anchor not in ids)
            or (not ids and (anchor in objects or anchor in scene))):
        raise ValueError('广告试装所属建筑无效')
    # 草案里的原子件可能已被删掉，正式楼仍有旧灯箱。两个版本均按宿主找，不按 ID 前缀猜测。
    hide = set()
    for bucket in (objects, scene):
        for key, c in bucket.items():
            rel = c.get('rainSign') or c.get('rainBoard')
            if rel and rel.get('hostId') in ids:
                if c.get('locked'):
                    raise ValueError('所属广告已锁定，请先解锁')
                hide.add(key)
    if not split and not boards and not hide and (assembly or not any(
            container.get(k, {}).get('rainSplit') for container in (objects, scene) for k in ids)):
        return
    hosts, _, signs, sources, buildings = registry()
    owners = {}
    items = []
    if not assembly:
        clone = objects[anchor].get('rainClone')
        scope = clone + '/' if clone else ''
        allowed = buildings.get(anchor.removeprefix(scope), set())
        if not ids.issubset({scope+k for k in allowed}):
            raise ValueError('广告试装仅允许同一栋原楼的构件')
        for key in sorted(ids):
            c = objects[key]
            prefix = (c['rainClone'] + '/') if c.get('rainClone') else ''
            src = key.removeprefix(prefix)
            if src not in hosts or key != prefix + src:
                continue
            if c.get('assetPath') not in (hosts[src]['assetPath'], hosts[src]['originalPath']):
                continue
            owners[key] = prefix
            if key not in split and not c.get('rainSplit') and not scene.get(key, {}).get('rainSplit'):
                continue
            # 试装拆分外壳或完整恢复原件。定位取只读草案，不接受客户端另传的壳体变换。
            p = pose(c)
            if 'elevationCm' in c:
                p['positionCm'][2] = c['elevationCm']
            items.append(dict(id=key, kind='shell' if key in split else 'original', source=src, **p))
            hide.add(key)
    if not set(split).issubset(owners):
        raise ValueError('只能对所属楼的已登记外壳拆分广告')
    added = 0
    used = set()
    for row in boards:
        if (not isinstance(row, dict) or set(row) != {'id', 'host', 'source', 'extra',
                'positionCm', 'sizeCm', 'yawDegrees', 'mirrorX'}
                or type(row['extra']) is not bool or type(row['mirrorX']) is not bool
                or not all(isinstance(row[k], str) for k in ('id', 'host', 'source'))
                or row['source'] not in sources or row['id'] in used):
            raise ValueError('广告素材或试装编号无效')
        key, host = row['id'], row['host']
        used.add(key)
        if row['extra']:
            added += 1
            if added > 64 or host != anchor or not re.fullmatch(r'city/board/[a-z0-9_-]{5,32}', key):
                raise ValueError('附加广告必须属于当前建筑，数量最多 64 块')
        else:
            if host not in split:
                raise ValueError('原广告须关联本楼拆分外壳')
            prefix = owners[host]
            s = signs.get(key.removeprefix(prefix))
            if (not key.startswith(prefix) or not s or prefix+s['hostId'] != host
                    or prefix+s['buildingId'] != anchor):
                raise ValueError('广告编号与原楼不匹配')
        for bucket in (objects, scene):
            prior = bucket.get(key)
            if prior and (prior.get('rainBoard' if row['extra'] else 'rainSign') or {}).get('hostId') != host:
                raise ValueError('广告与场内其他构件冲突')
        items.append(dict(id=key, kind='board', source=row['source'], **pose(row)))
    for item in items:
        expand(item)
    if items or hide:
        msg['ads'] = items
        msg['adHide'] = sorted(hide)
