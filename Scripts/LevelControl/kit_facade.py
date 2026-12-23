"""把 Sensei 套件落实到 LiveLayout 模块表。读取已发布清单时不启动 Blender 和 Node。"""
from functools import lru_cache
import hashlib
import json
import math
import re
from pathlib import Path

from city_building import require,checked_table

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
KIT="metro_facade"
FOLDER=ROOT/"library/kits"/KIT
CATALOG=FOLDER/"catalog.json"


@lru_cache(maxsize=2)
def _catalog(stamp):
    data=json.loads(CATALOG.read_text(encoding="utf-8"))
    require(data["id"]==KIT and data["version"]==1, "请核对现代立面构件库版本")
    return data,{p["id"]:p for p in data["parts"]}


def catalog():
    if not CATALOG.is_file():
        raise ValueError("缺少 library/kits/metro_facade/catalog.json，请恢复立面套件")
    return _catalog(CATALOG.stat().st_mtime_ns)


def move(x,y,ox,oy,yaw):
    angle=math.radians(yaw)
    c,s=math.cos(angle),math.sin(angle)
    return ox+x*c-y*s,oy+x*s+y*c


def close(a,b):
    return len(a)==len(b) and all(abs(x-y)<.0001 for x,y in zip(a,b))


@lru_cache(maxsize=16)
def _verify(sequence,raw,stamp):
    """依据母件、端口约束和顺序独立复算，避免外部文件只改尺寸、跳过收口或移动单个子件。"""
    data,parts=_catalog(stamp)
    count,_,_=checked_table(raw)
    rows=json.loads(raw)
    require(all(isinstance(k,str) and k in parts for k in sequence),'未知立面母件')
    require(count==sum(len(parts[k]['modules']) for k in sequence),'装配数量与母件不匹配')
    used={}
    x=y=yaw=0.
    ix=0
    available=True
    bounds=[math.inf,math.inf,-math.inf,-math.inf]
    rings=[]
    placements=[]
    for name in sequence:
        require(available,'末端或闭环之后不能继续接件')
        p=parts[name]
        used[name]=n=used.get(name,0)+1
        require(re.fullmatch(r'[a-z0-9_]{1,48}',name) is not None,'立面母件短名无效')
        placements.append((name+'_'+str(n), name, x, y, yaw, any(m[11] for m in p['modules'])))
        for ring in p['rings']:
            rings.append([move(a,b,x,y,yaw) for a,b in ring])
        for template in p['modules']:
            k,role,shape,u,v,z,w,d,h,turn,f,hit=template
            cx,cy=move(u,v,x,y,yaw)
            angle=(yaw+turn+180)%360-180
            for a,b in ((-w/2,-d/2),(w/2,-d/2),(-w/2,d/2),(w/2,d/2)):
                if a>0 and b>0 and shape=='wedge':continue
                tx,ty=move(a,b,cx,cy,angle)
                bounds=[min(bounds[0],tx),min(bounds[1],ty),max(bounds[2],tx),max(bounds[3],ty)]
            actual=rows[ix]
            if ix==0:offset=(cx-actual[3],cy-actual[4])
            require(actual[:3]==[f'{name}_{n}_{k}',role,shape] and
                    close(actual[3:9],[cx-offset[0],cy-offset[1],z,w,d,h]) and
                    abs((actual[9]-angle+180)%360-180)<.0001 and actual[10:]==[f,hit],
                    '立面子件与端口不匹配 '+actual[0])
            ix+=1
        available=len(p['ports'])==2
        if available:
            port=p['ports'][1]
            x,y=move(*port["xyz"][:2],x,y,yaw)
            yaw=(yaw+math.degrees(math.atan2(port['normal'][1],port['normal'][0])))%360
            if math.hypot(x,y)<1e-6 and abs(math.cos(math.radians(yaw))-1)<1e-6:available=False
    x0,y0,x1,y1=bounds
    require(close(offset,[(x0+x1)/2,(y0+y1)/2]),'立面基点有偏移')
    # 母件网格以入端为原点。100/100/100 表示共享原网格的单位缩放，不可拉伸 UV 或门洞。
    units=tuple((key,'facade','kit:'+name,round(x-offset[0],5),round(y-offset[1],5),0,
                 100,100,100,round((angle+180)%360-180,5),1,hit) for key,name,x,y,angle,hit in placements)
    return (x1-x0,y1-y0,data['heightCm']),[[(x-offset[0],y-offset[1]) for x,y in r] for r in rings],units


def validate_kit(c,size):
    import live_layout
    spec=c.get("cityKit")
    require(isinstance(spec,dict) and set(spec)=={"id","version","sequence"} and spec["id"]==KIT
            and spec["version"]==1 and not set(c)&{"cityForm","citySource","cityShapeKey"},
            "请在立面拼装中选择可用套件")
    sequence=spec["sequence"]
    require(isinstance(sequence,list) and 1<=len(sequence)<=80 and
            all(isinstance(k,str) for k in sequence),"一个装配组支持 1–80 件")
    raw=c.get("cityModules")
    require(isinstance(raw,str) and len(raw)<=3000000,"缺少立面模块表")
    footprints=c.get("planFootprintsCm")
    require(isinstance(footprints,list) and 1<=len(footprints)<=320 and all(
        isinstance(r,list) and 3<=len(r)<=128 for r in footprints),'立面轮廓无效')
    live_layout.validate_footprints(footprints)
    catalog()
    actual,rings,units=_verify(tuple(sequence),raw,CATALOG.stat().st_mtime_ns)
    require(close(size,actual) and max(size)<=40000,"立面尺寸由拼接序列决定")
    require(len(rings)==len(footprints) and all(len(a)==len(b) and all(close(p,q) for p,q in zip(a,b))
            for a,b in zip(rings,footprints)),'立面轮廓与母件不匹配')
    return units


def street_front(c, strict=True):
    """按开间和实际端口拼临街面。保留单栋的楼板、侧墙、室内与自定义立面。"""
    if not c.get('blockHouse'):
        return [], []
    p=c['cityForm']
    spec=c['blockHouse']
    if spec.get('kit')!=KIT or spec.get('version')!=1:
        raise ValueError('临街母件版本变化，请重新试排')
    rounded=p['corner']=='round' and p['corners']=='front' and p['radiusCm']==210
    if (p['corner']!='square' and not rounded) or c.get('cityMassing') or c.get('cityEnvelope',{}).get('faces'):
        return [], []
    w=p['widthCm']-(420 if rounded else 0)
    if abs(w-round(w/200)*200)>.1 or p['groundCm']!=360 or p['entryOffsetCm']!=0:
        return [], ['wall_360 · 门口居中，首层 3.6 米，面宽为 2 米的倍数']
    data,parts=catalog()
    missing,rows=[],[]
    for level in range(1,p['floors']+1):
        if level>1 and p['floorCm']!=360:
            break
        window={'tall':'tall_400','grid':'grid_400','curtain':'curtain_400','ribbon':'ribbon_400','solid':'wall_400'}[p['window']]
        center='shop_400' if int(round(w/200))%2==0 else 'door_200'
        side=int(round((w-(400 if center=='shop_400' else 200))/2))
        wing=[window]*(side//400)+(['wall_200'] if side%400 else [])
        sequence=wing+[center if level==1 else (window if center=='shop_400' else 'wall_200')]+wing[::-1]
        x=-w/2
        if rounded:
            k='round_r200'
            part=parts.get(k)
            if not part or not (ROOT/'Content/AI_layout/CityEditor/Modules'/('SM_CE_'+k+'.uasset')).is_file():
                missing.append(f'{k} · {level} 层临街转角')
            else:
                port=part['ports'][1]
                require(port['type']=='wall_360' and port['normal']==[0,1,0] and port['xyz']==[200,200,0],
                        '转角端口不兼容 '+k)
                for end,px,dy,yaw in [('left',x-200,210,-90),('right',-x,10,0)]:
                    rows.append([f'block/f{level}/{end}','facade','kit:'+k,px,-p['depthCm']/2+dy,
                                 (level-1)*360,100,100,100,yaw,level,True])
        for n,k in enumerate(sequence):
            part=parts.get(k)
            if not part or not (ROOT/'Content/AI_layout/CityEditor/Modules'/('SM_CE_'+k+'.uasset')).is_file():
                missing.append(f'{k} · {level} 层第 {n+1} 开间')
                continue
            port=part['ports'][1]
            require(port['type']=='wall_360' and port['normal']==[1,0,0] and port['xyz'][1:]==[0,0],'构件端口不兼容 '+k)
            rows.append([f'block/f{level}/{n}','facade','kit:'+k,x,-p['depthCm']/2+10,
                         (level-1)*360,100,100,100,0,level,True])
            x+=port['xyz'][0]
        if not missing:
            require(abs(x-w/2)<.1,'立面未按端口闭合')
    return rows,missing


def attach_block(c,result):
    """UE 直接实例化库母件，斜面复用旋转后的三棱柱。"""
    import block_roof
    units,missing=street_front(c)
    if missing:
        raise ValueError(c['id']+' 缺件 · '+missing[0])
    pitches=list(block_roof.slopes(c['roofMesh'])) if c.get('roofMesh') else []
    if not (units or pitches):
        return result
    levels={u[10] for u in units}
    rows=[row for row in json.loads(result['modules']) if not
          (row[10] in levels and row[0].startswith(tuple(f'main/f{row[10]}/{face}/' for face in ('front','corner0','corner1'))))]
    rows.extend(units)
    rows.extend(pitches)
    result.update(modules=json.dumps(rows,separators=(',',':')),count=len(rows),
                  roles=list(dict.fromkeys([*result['roles'],*(r[1] for r in units+pitches)])),
                  roofParts=len(pitches),kitParts=len(units),sharedRoof=bool(pitches))
    return result
