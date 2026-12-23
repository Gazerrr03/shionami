"""工作台与 Landscape 共用的世界厘米高程。原始采样不做累积修改，地块、路网与构件在同一次编辑内更新。"""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
import math
import json

# 车行面比侧石低 5 cm，窄三角再低 0.6 cm。给原生碰撞留出净距，避免共面闪烁。
DECK_CM = 9
SIZES = (64, 127, 253, 505)
MAX_SAMPLES = 505*505
PAVING = frozenset(("road", "walk", "bike", "marking", "curb"))


def finite(v, limit=1_000_000):
    return type(v) in (int, float) and -limit <= v <= limit


def normalize(data):
    """严格限制高度场预算。仅接受数据，不接收外部文件名、命令或引擎对象路径。"""
    if data is None:
        return None
    if not isinstance(data, dict) or type(data.get('version')) is not int or data.get("version") != 1 or data.get("source") not in ("design", "ue"):
        raise ValueError("地形格式错误，请重新读取 Landscape 或新建地形")
    cols, rows = data.get('cols'), data.get('rows')
    if (not all(type(n) is int and 2 <= n <= 2049 for n in (rows, cols)) or cols*rows > MAX_SAMPLES
            or data['source'] == 'design' and (cols not in SIZES or rows not in SIZES)):
        raise ValueError("地形采样尺寸无效，新建地形每边支持 64、127、253、505 个采样点")
    origin, step, z = data.get('originCm'), data.get('stepCm'), data.get('heightsCm')
    if (not isinstance(origin, list) or len(origin) != 2 or not all(map(finite, origin)) or
            not finite(step, 10000) or step < 1 or any(abs(origin[i]+step*(n-1))>1_000_000 for i,n in enumerate((cols,rows)))):
        raise ValueError("地形范围需位于工作台坐标内，网格间隔为 1 至 10000 厘米")
    if not isinstance(z, list) or len(z) != cols*rows or not all(finite(v, 900000) for v in z):
        raise ValueError("地形高度样本丢失、超限或包含非法数值")
    key = data.get('id')
    if not isinstance(key, str) or not 1 <= len(key) <= 160 or not key.isprintable():
        raise ValueError("地形标识无效")
    scope = data.get('scope', 'city')
    if scope not in ('network','city','all') or type(data.get("grade", True)) is not bool:
        raise ValueError("地形跟随范围无效")
    terraces=data.get("terraces",True)
    interval=data.get("terraceStepCm",50)
    if type(terraces) is not bool or not finite(interval,1000) or interval<0:
        raise ValueError("台地分级间隔应在 0 至 10 米之间")
    return dict(version=1,source=data["source"],id=key,originCm=origin,stepCm=step,cols=cols,rows=rows,
                heightsCm=z,scope=scope,grade=data["source"]=='design' and data.get('grade', True),
                terraces=terraces,terraceStepCm=interval)


def baked(t):
    """原始高程与局部基坪分开保存，编辑器收到的是与网页一致的合成高度。"""
    if not t:
        return None
    data={k:t[k] for k in ('version','source','id','originCm','stepCm','rows','cols','heightsCm')}
    if t.get('gradedCm'):
        h=data['heightsCm'][:]
        for i,z in t['gradedCm']:
            h[i]=z
        data['heightsCm']=h
    return data


class Field:
    def __init__(self, terrain):
        self.x,self.y=terrain['originCm']
        self.n,self.m=terrain['cols'],terrain['rows']
        self.d=terrain['stepCm']
        self.z=baked(terrain)['heightsCm']

    def contains(self,x,y):
        return (self.x-1e-5 <= x <= self.x+(self.n-1)*self.d+1e-5 and
                self.y-1e-5 <= y <= self.y+(self.m-1)*self.d+1e-5)

    def sample(self,x,y):
        """与 Landscape 和 Chaos 一致，按 00 到 11 的对角线在三角面上线性插值。"""
        u=max(0,min(self.n-1,(x-self.x)/self.d))
        v=max(0,min(self.m-1,(y-self.y)/self.d))
        i,j=min(int(u),self.n-2),min(int(v),self.m-2)
        u,v=u-i,v-j
        k=i+j*self.n
        a,b,c,d=self.z[k],self.z[k+1],self.z[k+self.n],self.z[k+self.n+1]
        return (1-v)*a+(v-u)*c+u*d if u<v else (1-u)*a+(u-v)*b+v*d

    def cells(self,ring,margin=0):
        x,y=zip(*ring)
        lo=max(0,math.floor((min(x)-self.x)/self.d)-margin)
        hi=min(self.n-1,math.ceil((max(x)-self.x)/self.d)+margin)
        top=max(0,math.floor((min(y)-self.y)/self.d)-margin)
        bottom=min(self.m-1,math.ceil((max(y)-self.y)/self.d)+margin)
        return lo,hi,top,bottom


@lru_cache(maxsize=1)
def catalog():
    """由 Web/city_catalog.js 的 scan(Examples/RainCrossing.json) 生成，按原楼号整体平移。"""
    groups=json.loads(Path(__file__).with_name('terrain_groups.json').read_text(encoding='utf-8'))
    return {cid:g['key'] for g in groups for cid in g['ids']}


def group_key(c,scope):
    if c.get("generatedBy") or "positionCm" not in c or c.get("kind")=="line":
        return None
    key=c['id']
    sign=c.get("rainSign") or c.get("rainBoard")
    if isinstance(sign,dict) and isinstance(sign.get("hostId"),str):
        key=sign["hostId"]
    if c.get('cityLotId'):
        return key
    if scope=="network":
        return None
    if c.get('kind') in ('city_building','city_kit'):
        return key
    if key in catalog():
        return catalog()[key]
    if scope!='all':
        return None
    if key.startswith('rain/street/') and key.rsplit('/',1)[-1] in ('solid','skin','glass','glow','light'):
        return key.rsplit('/',1)[0]
    return str(c.get('groupId') or key)


def bottom(c):
    return c.get("elevationCm",c["positionCm"][2])


def with_z(c,z,shift=None):
    """以原始底标高为基准，保留显式标高字段，避免每次求解重复加地形高度。"""
    dst=dict(c)
    if 'elevationCm' in c:
        dst['elevationCm']=round(z,5)
    else:
        dst['positionCm']=[*c['positionCm'][:2],round(z,5)]
    if shift is None:
        dst.pop('terrainShiftCm',None)
    else:
        dst['terrainShiftCm']=round(shift,5)
    return dst


def flatten(c):
    if 'terrainShiftCm' in c:
        return with_z(c,bottom(c)-c['terrainShiftCm'])
    return c


def world_ring(c):
    p=c['positionCm']
    a=math.radians(c.get('yawDegrees',0))
    cs,sn=math.cos(a),math.sin(a)
    rings=c.get('planFootprintsCm')
    if not rings:
        w,d=c.get('sizeCm',[100,100])[:2]
        rings=[[(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
    return [(p[0]+x*cs-y*sn,p[1]+x*sn+y*cs) for ring in rings for x,y in ring]


def place(terrain,items,previous,old_lots=()):
    """先还原原始相对高，再按组放置。锁定任意组员会保护整组，地形外的手工件保持原位。"""
    field=Field(terrain) if terrain else None
    groups=defaultdict(list)
    result={}
    lots={l['id']:l for l in old_lots}
    stats=dict(attached=0,groups=0,outside=0,locked=0,graded=0)
    items=tuple(items)
    # 切换「仅路网」或解除地形时，原楼和灯具的组关系也要有效。
    # 先按全范围识别被锁定的组合，再决定当前范围中哪些构件参与升降。
    protected={group_key(c,'all') for c in items if c.get("locked") and not c.get("generatedBy")}
    protected.discard(None)
    for c in items:
        if c.get("generatedBy")=="street":
            continue
        if c.get('locked') or protected and group_key(c,'all') in protected:
            stats["locked"]+=1
            result[c["id"]]=c
            continue
        g=group_key(c,terrain["scope"]) if terrain else None
        if g is None:
            result[c["id"]]=flatten(c)
        else:
            groups[g].append(c)
    pads=[]
    inspected=0
    for key,members in groups.items():
        # 原有雨夜楼栋只按一处标高移动，保留各立面与楼层间的精确高差。
        # 拆开的灯箱随楼升降，不改变原楼的台面采样中心、占地和挡墙。
        supports=[m for m in members if not m.get("rainSign") and not m.get("rainBoard")] or members
        x=sum(c['positionCm'][0] for c in supports)/len(supports)
        y=sum(c['positionCm'][1] for c in supports)/len(supports)
        c=supports[0]
        if not field.contains(x,y):
            if c.get("cityLotId"):
                raise ValueError("建筑超出地形范围，请扩大地形或移动建筑 "+key)
            stats['outside']+=len(members)
            result.update({c['id']:c for c in members})
            continue
        is_building=c.get('kind')=='city_building' or key in catalog().values()
        elevation=field.sample(x,y)
        if is_building and not (terrain.get('terraces') and c.get("cityLotId")):
            ring=[p for part in supports for p in world_ring(part)]
            bounds=field.cells(ring)
            lo,hi,top,bot=bounds
            inspected+=(hi-lo+1)*(bot-top+1)
            if inspected>2_500_000:
                raise ValueError('建筑占地采样量过大，请调大网格间隔')
            if terrain["grade"]:
                pads.append((x,y,bounds,elevation))
            else:
                # 引用手工 Landscape 时绝不改动原高度，最高点决定刚性地基高度。
                elevation=max(elevation,max(field.z[i+field.n*j] for j in range(top,bot+1) for i in range(lo,hi+1)))
        shift=round(elevation+DECK_CM,5)
        for entry in members:
            origin=bottom(flatten(entry))
            lot=lots.get(entry.get('cityLotId'))
            if entry['id'] not in previous and lot and 'terrainShiftCm' not in entry:
                # 新建楼起点已经是下发给网页的地块高程。
                origin-=lot.get('terrainShiftCm',0)
            result[entry['id']]=with_z(entry,origin+shift,shift)
        stats['attached']+=len(members)
        stats['groups']+=1
    if pads:
        # 在设计地形为每栋楼设置水平基坪。以距基坪边界的距离平滑过渡，重叠处按最近的建筑中心取值。
        graded={}
        for x,y,(lo,hi,top,bot),level in pads:
            for j in range(max(0,top-2),min(field.m,bot+3)):
                for i in range(max(0,lo-2),min(field.n,hi+3)):
                    blend=max(lo-i,i-hi,top-j,j-bot,0)
                    index=i+field.n*j
                    order=(blend,(field.x+i*field.d-x)**2+(field.y+j*field.d-y)**2,level)
                    if index not in graded or order<graded[index]:
                        graded[index]=order
        deltas=[]
        for i,(blend,_,level) in sorted(graded.items()):
            z=round(field.z[i]+(level-field.z[i])*(1,.66,.24)[blend],5)
            if abs(z-field.z[i])>.00001:
                deltas.append([i,z])
        terrain["gradedCm"]=deltas
        stats["graded"]=len(deltas)
    return result,stats


def seat(items,lots):
    """按统一台面抬升整栋楼。保留手工增高层及所有构件之间的相对标高。"""
    by_lot={lot['id']:lot for lot in lots if lot.get('terrace')}
    changes={}
    for c in items:
        lot=by_lot.get(c.get('cityLotId'))
        if lot and not c.get('locked'):
            shift=lot['terrainShiftCm']
            changes[c['id']]=with_z(c,bottom(flatten(c))+shift,shift)
    return changes


def solve(rules,items,terrain=None,live=False,*,bake=False,overlay=False):
    """道路布尔和编号始终使用原始标高层，在求解之后统一投放到同一高程场。"""
    import street_rules
    if not terrain:
        return street_rules.generate(rules,list(items),live)
    import terrain_terraces
    items=tuple(items)
    data=street_rules.generate(rules,[flatten(c) for c in items],live)
    field=Field(terrain)
    if terrain.get("terraces") and rules.get("network"):
        if not bake:
            terrain=dict(terrain)
            terrain['gradedCm']=terrain.get("buildingPads",[])
        else:
            terrain['buildingPads']=terrain.get('gradedCm',[])
        field=terrain_terraces.build(rules,data,terrain,items,live)
        if overlay:
            data['terrainOverlay']=dict(gradedCm=terrain.get('gradedCm',[]),
                heights={k:[bottom(c),c["terrainShiftCm"]] for k,c in seat(items,data['lots']).items()})
    missing=set()
    posts={c['id'][:-5]:c['positionCm'][:2] for c in data['components']
           if c.get('role')=='fixture' and c['id'].endswith('/post')}
    def shift(row,shape):
        p=row['positionCm']
        if not field.contains(*p[:2]) or any(not field.contains(*v[:2]) for v in shape):
            missing.add(row['id'])
        support=p[:2]
        if row.get('role')=='fixture':
            # 灯臂、信号箱和各色灯罩共同使用灯杆基座，不能逐片向坡面投影。
            key=row['id'].rsplit('/',1)[0]
            support=posts.get(key) or posts.get(key.rsplit('/',1)[0]) or support
        dz=round(field.sample(*support)+DECK_CM,5)
        row['terrainShiftCm']=dz
        row['positionCm']=[p[0],p[1],round(p[2]+dz,5)]
    for row in data['components']:
        if row.get("role")!="terrace":
            shift(row,world_ring(row) if row['role'] in PAVING else ())
    for row in data['lots']:
        if not row.get("terrace"):
            shift(row,row.get('polygonCm',()))
    if missing:
        data['issues'].append(dict(id=min(missing),reason=f'{len(missing)} 个地块或道路部件超出地形，请扩大范围'))
    return data
