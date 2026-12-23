"""图层与单线选择、坐标转换和道路网络归并。保留三次曲线的控制柄。"""
from collections import Counter,defaultdict
import math

from .readers import UNITS


def num(data,key,default,lo,hi):
    n=data.get(key,default)
    if type(n) not in (int,float) or not lo<=n<=hi:
        raise ValueError(f'{key} 超出允许范围 {lo} 至 {hi}')
    return n


def span(points):
    x,y=zip(*points)
    return [min(x),min(y),max(x),max(y)]


def sample(s,t):
    a,p,q,b=s
    v=1-t
    return tuple(a[k]*v**3+3*p[k]*t*v*v+3*q[k]*v*t*t+b[k]*t**3 for k in range(2))


def points(parts):
    pts=[parts[0][0]]
    for s in parts:
        if len(s)==4:
            pts.extend(sample(s,i/12) for i in range(1,12))
        pts.append(s[-1])
    return pts


def simplify(parts,tolerance):
    """只简化连续直线，任何显著折点与曲线段均保留。"""
    if not tolerance or len(parts)<2:
        return parts
    from shapely import LineString
    out=[]
    pending=[]
    def drain():
        if not pending:return
        coords=LineString(pending).simplify(tolerance,preserve_topology=False).coords[:]
        out.extend(zip(coords,coords[1:]))
        pending.clear()
    for s in parts:
        if len(s)==4:
            drain()
            out.append(s)
        else:
            if pending and pending[-1]!=s[0]:
                drain()
            if not pending:
                pending.append(s[0])
            pending.append(s[-1])
    drain()
    return out


def join(segments,tol,doc):
    # 端点空间散列，去除正反向副本，再按经过同一点的直线方向合并。
    cells=defaultdict(list)
    size=max(.00001,tol)
    def snap(p):
        i,j=math.floor(p[0]/size),math.floor(p[1]/size)
        best=min(((math.dist(p,q),q) for a in range(i-1,i+2) for b in range(j-1,j+2)
                  for q in cells.get((a,b),())),default=(math.inf,None))
        if best[0]<=size:return best[1]
        cells[i,j].append(p)
        return p

    edges={}
    skipped=0
    adjacent=defaultdict(set)
    def add(s):
        key=min(s,s[::-1])
        if key in edges:return False
        edges[key]=s
        if len(s)==2:
            a,b=s
            adjacent[a].add(b)
            adjacent[b].add(a)
        return True
    def remove(a,b):
        edges.pop(min((a,b),(b,a)))
        adjacent[a].remove(b)
        adjacent[b].remove(a)

    for part in segments:
        a,b=snap(part[0]),snap(part[-1])
        if a==b:
            if len(part)==4:
                raise ValueError('单条闭合曲线须在图中切分成至少两条弧线')
            skipped+=1
            continue
        s=(a,*part[1:-1],b)
        skipped+=not add(s)
    if skipped:
        doc.warn(f'已合并 {skipped} 条重复或零长度线。')
    for a,ends in adjacent.items():
        if len(ends)>64:
            raise ValueError('过多线条连接到同一顶点，请确认单位和吸附容差')
        for b in sorted(ends):
            if b not in ends:continue
            u,v=b[0]-a[0],b[1]-a[1]
            for c in sorted(ends):
                x,y=c[0]-a[0],c[1]-a[1]
                if u*x+v*y>=0 or abs(u*y-v*x)>.001*math.dist(b,c):
                    continue
                direction=edges[min((a,b),(b,a))][0]==a
                remove(a,b)
                remove(a,c)
                add((c,b) if direction else (b,c))
                break
    return list(edges.values())


def near_interiors(parts,tolerance):
    """吸附断头路到另一条直线或曲线的内点，避免端点略短漏掉丁字口。"""
    if not tolerance:return parts
    from street_curve import Guide,closest
    guides=[Guide(dict(a=[*s[0],0],b=[*s[-1],0],id='v',**(
        dict(c1=[*s[1],0],c2=[*s[2],0]) if len(s)==4 else {}))) for s in parts]
    result=[]
    for i,s in enumerate(parts):
        pts=list(s)
        for k in (0,-1):
            p=s[k]
            best=tolerance+1e-8
            for j,g in enumerate(guides):
                if i==j or p in (g.a,g.b):continue
                for m,(a,b) in enumerate(zip(g.xy,g.xy[1:])):
                    t,d=closest(p,a,b)
                    if d>best+.4:continue
                    v=g.ts[m]+t*(g.ts[m+1]-g.ts[m])
                    for _ in range(4):
                        x,y=g.point(v)
                        dx,dy=g.derivative(v)
                        v=min(1,max(0,v+((p[0]-x)*dx+(p[1]-y)*dy)/max(1.e-9,dx*dx+dy*dy)))
                    q=g.point(v)
                    dist=math.dist(q,p)
                    if dist<best and 0<v<1:
                        best=dist
                        pts[k]=tuple(round(value,6) for value in q)
        result.append(tuple(pts))
    return result


def convert(doc,data):
    def selection(key):
        v=data.get(key)
        if v is None:return None
        if not isinstance(v,list) or len(v)>20000 or not all(isinstance(i,str) for i in v):
            raise ValueError('图层或选线列表无效')
        return set(v)
    layers,ids=selection('layers'),selection('ids')
    unit=data.get('unit','auto')
    if unit=='auto':
        unit=doc.unit
        factor=doc.factor or UNITS[unit]
    elif unit in UNITS:
        factor=UNITS[unit]
    else:
        raise ValueError('图纸单位无效')
    scale=num(data,'scale',1,.000001,1.e6)*factor
    angle=math.radians(num(data,'yawDegrees',0,-36000,36000))
    ox,oy,z=data.get('anchorCm',[0,0,0])
    if not all(type(n) in (int,float) and abs(n)<=1.e6 for n in (ox,oy,z)):
        raise ValueError('导入锚点超出工作区范围')
    selected=[]
    preview=[]
    counts=Counter()
    budget=0
    for row in doc.features:
        pts=points(row['parts'])
        budget+=len(pts)
        if budget>400000:
            raise ValueError('预览点超过 40 万，请按区域拆分图纸')
        preview.append(dict(id=row['id'],layer=row['layer'],name=row['name'],points=pts,
                            curved=any(len(s)==4 for s in row['parts'])))
        counts[row['layer']]+=1
        if (layers is None or row['layer'] in layers) and (ids is None or row['id'] in ids):
            selected.append((row,pts))
    if not selected:
        raise ValueError('请至少选择一条可导入的中心线')
    raw=span(p for _,pts in selected for p in pts)
    origins={'source':[0,0],'center':[(raw[0]+raw[2])/2,(raw[1]+raw[3])/2],'first':selected[0][1][0]}
    origin=origins.get(data.get('originMode','center'))
    if origin is None:raise ValueError('图纸定位方式无效')
    u,v=scale*math.cos(angle),scale*math.sin(angle)
    def xy(p):
        x,y=p[0]-origin[0],p[1]-origin[1]
        return round(x*u-y*v+ox,6),round(x*v+y*u+oy,6)
    result=dict(kind=doc.kind,unit=unit,nativeUnit=doc.unit,unitCm=factor,sourceBounds=raw,origin=origin,
                boundsCm=span(xy(p) for _,pts in selected for p in pts),selectedCount=len(selected),
                layers=[dict(name=k,count=v) for k,v in counts.items()],features=preview,warnings=doc.warnings)
    if doc.origin:result['geoOrigin']=doc.origin
    if data['action']=='inspect':
        return result
    limit=data.get('limit',16)
    if type(limit) is not int or not 0<=limit<=16:
        raise ValueError('路网可用额度为 0 至 16 段')
    tol=num(data,'toleranceCm',5,0,500)
    simplify_cm=num(data,'simplifyCm',10,0,1000)
    segments=[]
    for row,_ in selected:
        raw=[tuple(xy(p) for p in s) for s in row['parts']]
        segments.extend(simplify(raw,simplify_cm))
    parts=join(segments,tol,doc)
    if not parts:
        raise ValueError('全部线条都短于容差，请核对单位、比例及吸附距离')
    result.update(roads=[],count=len(parts),limit=limit,overLimit=len(parts)>limit)
    if len(parts)>limit:
        doc.warn(f'合并后仍有 {len(parts)} 段，当前可导入 {limit} 段，请缩小选择范围。')
        return result
    if any(math.dist(s[0],s[-1])<400 for s in parts):
        raise ValueError('存在短于 4 米的街段，请核对单位、增大简化容差或取消选择细碎线条')
    options={k:data[k] for k in ('widthCm','walkCm','bikeCm','depthCm','frontCm','radiusCm') if k in data}
    for i,s in enumerate(near_interiors(parts,tol),1):
        if any(abs(c)>1.e6 for p in s for c in p):
            raise ValueError('导入位置超出工作区，请改用中心定位或调整坐标')
        road=dict(widthCm=800,bikeCm=150,walkCm=300,depthCm=1200,frontCm=1200)
        road.update(options,id='vector_'+str(i),a=[*s[0],z],b=[*s[-1],z])
        if len(s)==4:road.update(c1=[*s[1],z],c2=[*s[2],z])
        result['roads'].append(road)
    import street_rules
    check=street_rules.generate(dict(version=1,network=True,roads=result['roads']),[])
    result['junctionCount']=len(check['junctions'])
    return result
