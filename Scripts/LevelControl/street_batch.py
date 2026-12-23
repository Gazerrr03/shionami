"""在发给 UE 的最后一步将路网派生件分区实例化。网页、规划和逐件索引仍用原始稳定 ID。"""
import json
import math
from collections import Counter

from city_building import UNITS

# 对齐局部坐标，避免远离世界原点时的浮点误差；分区可单独剔除。
CELL_CM = 50000
SHAPES = {UNITS[key]:key for key in ("box", "wedge")}


def pack(payload, roads, terrain=None, shifts=None):
    """只处理经过编译的规则铺装与道路设施；任意自定义资产保留原路径。"""
    if payload.get('preview') or not roads or (not terrain and len(roads)<32) or payload.get('streetAssemblies'):
        return
    from site_terrain import baked, DECK_CM, PAVING
    groups = {}
    kept = []
    material_keys = {}
    for part in payload["parts"]:
        key = part.get("componentId")
        path = part.get("materialPath")
        shape = SHAPES.get(part["meshPath"])
        xyz = [part["position"][k] for k in "xyz"]
        dims = [part["scale"][k]*100 for k in "xyz"]
        rotation = part["rotation"]
        if (key not in roads or not path or not shape or part['id']!=key or
                rotation["pitch"] or rotation["roll"] or min(dims)<.1 or max(dims)>100000):
            kept.append(part)
            continue
        cell = tuple(math.floor(v/CELL_CM+.5) for v in xyz)
        if cell not in groups:
            # 用该区第一件已有 ID 作为蓝图定位件。可见网格和碰撞只在实例表中出现一次。
            groups[cell] = (key, xyz, [], [])
            kept.append(dict(id=key, componentId=key, streetAnchor=True,
                             position=part['position'], rotation=dict(pitch=0,yaw=0,roll=0),
                             scale=dict(x=1,y=1,z=1), meshPath=UNITS["box"], collidable=False))
        _, origin, rows, surfaces = groups[cell]
        paving = roads[key] in ('road','walk','terrace') and part['collidable']
        role = material_keys.setdefault((path,paving),('street:p' if paving else 'street:')+str(len(material_keys)))
        local=[round(v-b,6) for v,b in zip(xyz,origin)]
        output=rows
        if terrain and roads[key] in PAVING:
            # 坡地表面的 Z 相对采样面定义，XY 仍为分区局部值。路灯等刚体继续使用共享 ISM。
            if not shifts or key not in shifts:
                raise ValueError("地形铺装缺少接地标高，请重算道路 "+key)
            local[2]=round(xyz[2]-shifts[key]+DECK_CM,6)
            output=surfaces
        output.append([key,role,shape,*local,*[round(v,6) for v in dims],rotation["yaw"],0,part["collidable"]])
    if not groups:
        return
    specs = {}
    used = Counter()
    removed = []
    draped=0
    for key, origin, rows, surfaces in groups.values():
        modules = json.dumps(rows,ensure_ascii=False,allow_nan=False,separators=(',',':'))
        if len(modules)>3000000 or len(rows)>24000:
            raise ValueError('单个街区实例表过大，请缩小街区范围')
        used.update(row[1] for row in rows+surfaces)
        removed.extend(row[0] for row in rows+surfaces if row[0]!=key)
        specs[key] = dict(origin=origin,count=len(rows),modules=modules)
        if surfaces:
            table=json.dumps(surfaces,ensure_ascii=False,allow_nan=False,separators=(',',':'))
            if len(table)>3000000:
                raise ValueError("单个地形铺装分区过大")
            specs[key].update(surfaceModules=table,surfaceCount=len(surfaces))
            draped+=len(surfaces)
    if draped:
        payload.update(surfaceGrid=baked(terrain),surfaceCount=draped)
    for field in ('placementOriginsCm','placementSizesCm'):
        for key in removed:
            payload[field].pop(key,None)
    payload.update(parts=kept,streetAssemblies=specs,streetMeshCount=sum(used.values()),
                   streetMaterials={role:dict(path=path,count=used[role]) for (path,_),role in material_keys.items()})
