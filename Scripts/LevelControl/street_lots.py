"""按临街线和路口圆弧分地。地界 polygonCm 与可建楼内接矩形分别存储。"""
import math
from street_geometry import rect, cut, hull, split, turn
from street_rules import local, location, remaining

SIDES = (("left", 1), ("right", -1))


def area(poly):
    return abs(sum(turn(poly[0], poly[i-1], poly[i]) for i in range(2, len(poly))))*.5


def contains(poly, p, tol=.2):
    return all(turn(poly[i-1], b, p) >= -tol*math.dist(poly[i-1], b) for i, b in enumerate(poly))


def section(poly, depth):
    """给定进深处的面宽范围，单位 cm。"""
    hits = []
    for i, (x, y) in enumerate(poly):
        a, b = poly[i-1]
        if abs(y-depth) < 1e-5:
            hits.append(x)
        elif (b < depth < y or y < depth < b):
            hits.append(x+(a-x)*(depth-y)/(b-y))
    if hits:
        return min(hits), max(hits)


def build_pad(poly,minimum=500.):
    """凸地块内求沿街矩形。截面左右界分段线性，分段内面积是二次函数。"""
    front = section(poly, 0)
    if not front:
        return
    left, right = front
    best = None
    depths = sorted(set([0., minimum]+[max(0.,p[1]) for p in poly]))
    for y0, y1 in zip(depths, depths[1:]):
        if y1 < minimum-.00001 or y1-y0 < .00001:
            continue
        a, b = section(poly,y0), section(poly,y1)
        if not a or not b:
            continue
        ts = [0., 1.]
        for begin,end,edge in zip(a,b,front):
            if min(begin,end)<edge<max(begin,end):
                ts.append((edge-begin)/(end-begin))
        def bounds(t):
            return max(left,a[0]+(b[0]-a[0])*t), min(right,a[1]+(b[1]-a[1])*t)
        ts.sort()
        for t,u in zip(ts,ts[1:]):
            x0,x1 = bounds(t)
            x2,x3 = bounds(u)
            w0,w1 = x1-x0,x3-x2
            h0,h1 = y0+t*(y1-y0),y0+u*(y1-y0)
            candidates = [0.,1.]
            if w1 < w0 and h1 > h0:
                candidates.extend([(w0/(w0-w1)-h0/(h1-h0))*.5,(w0-minimum)/(w0-w1)])
            for f in candidates:
                if not 0<=f<=1:
                    continue
                lo,hi = bounds(t+f*(u-t))
                d = h0+f*(h1-h0)
                if hi-lo>=minimum-.00001 and d>=minimum-.00001:
                    item = ((hi-lo)*d,lo,hi,d)
                    best = max(best,item) if best else item
    return best[1:] if best else None


def trim(parcel, obstacle, anchor):
    """选择面向该段临街线的分界，保留最大连续凸地块，避免夹出狭长碎地。"""
    common,_ = cut(parcel,obstacle)
    if not common or area(common)<.001:
        return parcel
    best,score = [],0
    for i,q in enumerate(obstacle):
        p=obstacle[i-1]
        if turn(p,q,anchor)>.001:
            continue
        fragment=split(parcel,p,q)[1]
        value=area(fragment)
        if value>score:
            best,score=fragment,value
    return best


def lot_candidates(roads, nodes, occupied, visible=()):
    lots, reserved = [], {}
    linked={owner for *_,owner in occupied if isinstance(owner,str)}.union(visible)
    # 主街先认领路口两侧的转角面，支路以主街后界作为起始界。
    for r in sorted(roads,key=lambda x:(-x['half'],-x['length'],x['id'])):
        other=[q['outer'] for q in roads if q is not r and q['z']==r['z']]
        junctions=[n for n in nodes if n['point'][2]==r['z']]
        other.extend(n['outer'] for n in junctions)
        corners=[c for n in junctions for c in n.get('corners',[]) if c['radiusCm']>0]
        used=reserved.setdefault(r['z'],[])
        for side, sign in SIDES:
            depth,length=r['depth'],r['length']
            def street_xy(p):
                x,y=local(r,p)
                return x,sign*y-r['edge']
            def world(x,y):
                return tuple(location(r,x,sign*(r['edge']+y))[:2])
            bends=[]
            for corner in corners:
                apex=street_xy(corner['apexCm'])
                arc=[street_xy(p) for p in corner['arcCm']]
                box=[apex,*arc]
                if max(p[1] for p in box)<0 or min(p[1] for p in box)>depth:
                    continue
                bends.append((min(p[0] for p in box),max(p[0] for p in box),apex,arc,street_xy(corner['centerCm'])))
            masks=[]
            blocked=[]
            for mask in other+used:
                m=hull(street_xy(p) for p in mask)
                if len(m)<3 or max(p[1] for p in m)<.0001 or min(p[1] for p in m)>=depth-.0001:
                    continue
                x0,x1=min(p[0] for p in m),max(p[0] for p in m)
                if x1<=0 or x0>=length:
                    continue
                masks.append((x0,x1,m))
                extent=section(m,.0001)
                if extent:
                    blocked.append((max(0,extent[0]),min(length,extent[1])))
            spans=list(remaining(length,blocked))
            for i,(lo,hi) in enumerate(spans):
                if hi-lo<499.99999:
                    continue
                # 只在完整临街段内均分，尾数被本段吸收。首末地块允许沿侧街向后展宽。
                count=max(1,int((hi-lo+.01)//r['front']))
                span=(hi-lo)/count
                for j in range(count):
                    left=lo+j*span if j else max(0.,lo-depth,(spans[i-1][1]+lo)/2 if i else 0.)
                    right=lo+(j+1)*span if j<count-1 else min(length,hi+depth,(hi+spans[i+1][0])/2 if i+1<len(spans) else length)
                    poly=[(left,0.),(right,0.),(right,depth),(left,depth)]
                    anchor=(lo+(j+.5)*span,.0001)
                    for x0,x1,mask in masks:
                        if x1<=left or x0>=right:
                            continue
                        poly=trim(poly,mask,anchor)
                        if len(poly)<3:
                            break
                    if len(poly)<3:
                        continue
                    curved=False
                    for x0,x1,apex,arc,center in bends:
                        if len(poly)<3:
                            break
                        if x1<left or x0>right:
                            continue
                        # 多路共点时，第三条路可能先裁掉尖角，仍须扣除伸入本地块的圆弧。
                        if not contains(poly,apex):
                            if not any(area(cut(poly,hull([apex,a,b]))[0])>.001 for a,b in zip(arc,arc[1:])):
                                continue
                        for a,b in zip(arc,arc[1:]):
                            if len(poly)<3:
                                break
                            poly=split(poly,a,b)[0 if turn(a,b,center)>0 else 1]
                        curved=True
                    poly=hull(tuple(p) for p in poly)
                    pad=build_pad(poly)
                    if not pad:
                        continue
                    a,b,d=pad
                    ring=hull(world(*p) for p in poly)
                    used.append(ring)
                    lot_id=f'{r["id"]}/{side}/lot/{i}/{j}'
                    conflict=next((cid for z0,z1,mask,cid,binding in occupied
                                   if binding!=lot_id and z0<r['z']+400 and z1>r['z']-1 and
                                   area(cut(ring,mask)[0])>.01),None)
                    if conflict and lot_id not in linked:
                        continue
                    face=section(poly,0)
                    ends=[world(x,0) for x in face[::sign]]
                    front=[min(range(len(ring)),key=lambda i:math.dist(ring[i],p)) for p in ends]
                    lots.append(dict(id=lot_id,roadId=r['id'],side=side,polygonCm=[list(p) for p in ring],
                                     areaM2=round(area(ring)/10000,2),frontageCm=round(face[1]-face[0],5),
                                     frontageIndices=front,
                                     curved=curved,sizeCm=[round(b-a,5),round(d,5),1],
                                     positionCm=location(r,(a+b)/2,sign*(r['edge']+d/2)),
                                     yawDegrees=(r['yaw']+(180 if sign<0 else 0))%360))
                    if conflict:
                        lots[-1]["occupiedBy"]=conflict
    return lots


def lot_status(lots, occupied):
    """地块只建立关联，编辑路网不能隐式移动、删除沿街建筑。"""
    by_id = {lot["id"]:lot for lot in lots}
    warnings = {}
    for z0, z1, poly, cid, binding in occupied:
        if not binding or not isinstance(binding, str):
            continue
        lot = by_id.get(binding)
        if not lot:
            warnings[cid] = dict(id=cid, lotId=binding, reason="原地块已移除或被占用")
            continue
        lot["buildingId"] = cid
        if lot.get("occupiedBy"):
            warnings[cid] = dict(id=cid, lotId=binding, reason="地块与其他建筑重叠，请重新贴合",
                                 occupiedBy=lot["occupiedBy"])
            lot["outOfBounds"] = True
        rad = math.radians(lot["yawDegrees"])
        u = math.cos(rad), math.sin(rad)
        a, (w, d, _) = lot["positionCm"], lot["sizeCm"]
        boundary=lot.get('polygonCm') or rect(a,u,-w/2,w/2,-d/2,d/2)
        if lot.get("concave"):
            from parcel_edit import inside
            enclosed=inside(poly,boundary)
        else:
            enclosed=all(contains(boundary,p) for p in poly)
        if abs(z0-a[2]) > .2 or not enclosed:
            warnings[cid] = dict(id=cid, lotId=binding, reason="建筑已超出调整后的地块")
            lot["outOfBounds"] = True
    return list(warnings.values())


