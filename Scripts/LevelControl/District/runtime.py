"""武昌全区的 UE 预览简模和地面。精确铺面仍按工作台三角片装配。"""
import math
import hashlib
import json
import zlib
import os
from functools import lru_cache
import live_layout as ll


@lru_cache(4608)
def _coarse(raw,height):
    # 原生首层楼板已经过凹角分片、坡度与短边校验。远景沿同一片底板挤出，保留共墙。
    rows=json.loads(raw)
    pieces=[]
    for row in rows:
        if row[0].startswith('main/f1/slab/band') and row[1]=='floor':
            part=list(row)
            part[0]='lod/'+str(len(pieces))
            part[1]='wall'
            part[5]=height*.5
            part[8]=height
            pieces.append(part)
    if not pieces:return None
    data=raw.encode('utf8')
    digest=hashlib.sha256(data).hexdigest()
    return digest,len(pieces),json.dumps(pieces,separators=(',',':'))


def stage_lods(payload,items):
    """保留原生装配表，输出按需读入的近景缓存和启动时实际装配的远景数据。"""
    cache=ll.ROOT/'CityLOD'
    cache.mkdir(parents=True,exist_ok=True)
    specs=payload['cityBuildings']
    full=payload['cityInstances']
    for c in items:
        key=c['id']
        if key not in specs or not (c.get('cityLotFit') or {}).get('survey') or c['cityForm'].get('priority') not in ('P2','P3'):
            continue
        spec=specs[key]
        low=_coarse(spec['modules'],c['sizeCm'][2])
        if not low:continue
        digest,count,modules=low
        filename=cache/(digest+'.z')
        if not filename.is_file():
            tmp=filename.with_suffix('.'+payload['requestId']+'.tmp')
            tmp.write_bytes(zlib.compress(spec['modules'].encode('utf8'),2))
            os.replace(tmp,filename)
        info=dict(digest=digest,roles=spec['roles'],count=spec['count'],rooms=spec['rooms'],
                  radius=math.hypot(*c['sizeCm'][:2])/2,height=c['sizeCm'][2],priority=c['cityForm']['priority'])
        specs[key]=dict(spec,roles=['wall'],modules=modules,count=count,rooms=0,nativeLOD=info)
    payload['nativeModuleCount']=full
    payload['cityInstances']=sum(b['count'] for b in specs.values())


def road_preview(rules):
    """按稳定中线 ID 预览大批量路网，避免蓝图对两万多片铺装逐片建模。"""
    for road in rules['roads']:
        a,b=road['a'],road['b']
        points=[a,b]
        if 'c1' in road:
            points=[[sum(pt[i]*w for pt,w in zip((a,road['c1'],road['c2'],b),
                     ((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3))) for i in (0,1)]
                     for t in (j/8 for j in range(9))]
        width=road.get('widthCm',800)+2*(road.get('walkCm',0)+road.get('bikeCm',0))
        for i,(p,q) in enumerate(zip(points,points[1:])):
            dx,dy=q[0]-p[0],q[1]-p[1]
            length=math.hypot(dx,dy)
            if length<1:
                continue
            yield from ll.expand(dict(id='wc/axis/'+road['id']+'/'+str(i),kind='box',
                positionCm=[(p[0]+q[0])/2,(p[1]+q[1])/2,0],sizeCm=[length,width,4],
                yawDegrees=math.degrees(math.atan2(dy,dx)),collision=False))


def ground(components):
    """工作台地图超过默认地板，按完整城市范围提供略低于铺装的碰撞地坪。"""
    points=[c['positionCm'] for c in components if c.get('cityLotFit',{}).get('survey') or ll.street_piece(c)]
    if not points:
        return
    def cells(values):
        return range(math.floor((min(values)-8000)/80000),math.ceil((max(values)+8000)/80000))
    # 地坪用哑光混凝土世界投影，以免将整块地皮渲染成道路补丁。
    mat='/Game/AI_layout/CityEditor/MI_CE_Surface.MI_CE_Surface'
    for x in cells([v[0] for v in points]):
        for y in cells([v[1] for v in points]):
            yield dict(id=f'wc/underlay/{x}/{y}',kind='box',positionCm=[x*80000+40000,y*80000+40000,-38],
                       sizeCm=[80000,80000,30],collision=True,materialPath=mat)

