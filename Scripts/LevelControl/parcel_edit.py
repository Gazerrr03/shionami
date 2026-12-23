"""地块编辑按顺序重放。保留真实地界，以凸分区求可建范围、占用和地坪。单位 cm。"""
import math
import re

import live_layout as ll
from street_geometry import cross,cut,dot,hull,split,sub,turn
from street_curve import bounds,meets,normalize,add
from street_lots import area,build_pad

SNAP=.01


def edges(p):
    return zip(p,p[1:]+p[:1])


def signed(p):
    return sum(turn(p[0],a,b) for a,b in edges(p))*.5


def on_segment(p,a,b,tol=SNAP):
    d=sub(b,a)
    length=math.hypot(*d)
    if not length:
        return math.dist(p,a)<=tol
    t=dot(sub(p,a),d)/length
    return -tol<=t<=length+tol and abs(turn(a,b,p))<=tol*length


def simple(p):
    lines=list(edges(p))
    for i,(a,b) in enumerate(lines):
        for j in range(i+2,len(lines)):
            if i==0 and j==len(lines)-1:
                continue
            c,d=lines[j]
            if not meets(bounds([a,b]),bounds([c,d]),SNAP):
                continue
            if (turn(a,b,c)*turn(a,b,d)<0 and turn(c,d,a)*turn(c,d,b)<0
                    or on_segment(c,a,b) or on_segment(d,a,b) or on_segment(a,c,d) or on_segment(b,c,d)):
                return False
    return True


def clean(poly,tolerance=.00005):
    p=[]
    for v in poly:
        if not p or math.dist(v,p[-1])>SNAP:
            p.append(tuple(v))
    if len(p)>1 and math.dist(p[0],p[-1])<=SNAP:
        p.pop()
    while len(p)>2:
        i=next((i for i,v in enumerate(p) if on_segment(v,p[i-1],p[(i+1)%len(p)],tolerance)),None)
        if i is None:
            break
        p.pop(i)
    return p


def read_polygon(raw):
    if not isinstance(raw,list) or not 3<=len(raw)<=129:
        raise ValueError("地界需要 3 至 128 个顶点")
    pts=[]
    for v in raw:
        if not isinstance(v,list) or len(v)!=2:
            raise ValueError("地界顶点需为 [x,y] 厘米坐标")
        pts.append(tuple(ll.number(x,"地界坐标",-1e6,1e6) for x in v))
    p=clean(pts)
    if len(p)<3 or len(p)>128 or not simple(p) or area(p)<1:
        raise ValueError("地界不能自交、折返或退化为线段")
    if signed(p)<0:
        p.reverse()
    return p


def parts(poly):
    """从凹角沿相邻边向内延长至最近交点，选取保留最大凸块的分切方向。"""
    todo=[clean(poly)]
    pieces=[]
    while todo:
        p=todo.pop()
        i=next((i for i,v in enumerate(p) if turn(p[i-1],v,p[(i+1)%len(p)])<-.00001),None)
        if i is None:
            pieces.append(p)
            continue
        p=p[i:]+p[:i]
        a=p[0]
        cuts=[]
        for b in (p[1],p[-1]):
            d=normalize(sub(a,b))
            nearest=math.inf
            for j in range(1,len(p)-1):
                c,e=p[j:j+2]
                edge=sub(e,c)
                det=cross(d,edge)
                if abs(det)<1e-8:
                    continue
                t=cross(sub(c,a),edge)/det
                u=cross(sub(c,a),d)/det
                if t>1e-6 and t<nearest and -1e-8<=u<=1+1e-8:
                    nearest=t
                    hit=add(a,d,t)
                    index=j
            if nearest==math.inf:
                continue
            first=clean(p[:index+1]+[hit])
            second=clean([a,hit]+p[index+1:])
            if min(len(first),len(second))>=3 and min(signed(first),signed(second))>.00001:
                cuts.append((first,second))
        if not cuts:
            raise ValueError("地块凹角过窄，请减少过密顶点")
        todo.extend(max(cuts,key=lambda pair:max(map(area,pair))))
        if len(todo)+len(pieces)>len(poly)*2:
            raise ValueError("地界存在多重折返，请简化地块")
    return pieces


def overlap(p,q):
    """凸片相交。只接触共边或五位小数舍入造成的微差不算侵占。"""
    if not meets(bounds(p),bounds(q)):
        return False
    for ring,other in ((p,q),(q,p)):
        for a,b in edges(ring):
            if max(turn(a,b,x) for x in other)<=SNAP*math.dist(a,b):
                return False
    return True


def inside(mask,ring):
    covered=sum(area(cut(mask,part)[0]) for part in parts(ring))
    return area(mask)-covered<=.02*sum(math.dist(a,b) for a,b in edges(mask))


def union(rings):
    """将端点拆分到每一条共线边，消去方向相反的共边，保留原来的圆弧和凹角。"""
    vertices=[]
    for ring in rings:
        for p in ring:
            if all(math.dist(p,v)>SNAP for v in vertices):
                vertices.append(tuple(p))
    boundary=set()
    for ring in rings:
        for a,b in edges(ring):
            d=sub(b,a)
            line=sorted((p for p in vertices if on_segment(p,a,b)),key=lambda p:dot(p,d))
            for u,v in zip(line,line[1:]):
                if (v,u) in boundary:
                    boundary.remove((v,u))
                elif (u,v) in boundary:
                    return
                else:
                    boundary.add((u,v))
    path=dict(boundary)
    if not path or len(path)!=len(boundary):
        return
    p=[min(path)]
    while p[-1] in path:
        p.append(path.pop(p[-1]))
    if path or p[-1]!=p[0]:
        return
    p=clean(p)
    if len(p)>=3 and signed(p)>0 and simple(p):
        return p


def bridges(p,q):
    """两块间无共边时，用相向边的共同投影补齐缺口，保留两侧原有退台。"""
    options=[]
    for a,b in edges(p):
        u=normalize(sub(b,a))
        for c,d in edges(q):
            v=normalize(sub(d,c))
            if dot(u,v)>-.45:
                continue
            if max(turn(a,b,c),turn(a,b,d))>SNAP*math.dist(a,b):
                continue
            if max(turn(c,d,a),turn(c,d,b))>SNAP*math.dist(c,d):
                continue
            # 优先补齐整条接壤边，若有错位，再按两边实际相对长度补桥。
            patches=[[b,a,d,c]]
            x0,x1=dot(sub(d,a),u),dot(sub(c,a),u)
            lo,hi=max(0.,x0),min(math.dist(a,b),x1)
            if hi-lo>SNAP:
                w=sub(c,d)
                patches.append([add(a,u,hi),add(a,u,lo),add(d,w,(lo-x0)/(x1-x0)),add(d,w,(hi-x0)/(x1-x0))])
            for patch in patches:
                ring=clean(patch)
                if len(ring)<3 or signed(ring)<=.01 or not simple(ring):
                    continue
                if any(turn(ring[k-2],ring[k-1],v)<-.001 for k,v in enumerate(ring)):
                    continue
                options.append((area(ring),ring))
    for _,patch in sorted(options):
        merged=union([p,q,patch])
        if merged:
            yield merged


def combine(polygons):
    pending=list(polygons)
    while len(pending)>1:
        joined=None
        options=[]
        for i,p in enumerate(pending):
            for j in range(i+1,len(pending)):
                q=pending[j]
                together=union([p,q]) if meets(bounds(p),bounds(q),SNAP) else None
                if together:
                    joined=i,j,together
                    break
                options.append((min(math.dist(a,b) for a in p for b in q),i,j))
            if joined:
                break
        if not joined:
            for _,i,j in sorted(options):
                merged=next(bridges(pending[i],pending[j]),None)
                if merged:
                    joined=i,j,merged
                    break
        if not joined:
            raise ValueError("地块无法连成单一边界，请选择邻地或先调整边界")
        i,j,ring=joined
        pending[i]=ring
        pending.pop(j)
    return pending[0]

def pad(piece,u):
    a=piece[0]
    plane=[(dot(sub(p,a),u),cross(u,sub(p,a))) for p in piece]
    lo=min(y for x,y in plane)
    hi=max(y for x,y in plane)
    candidates={lo,hi-500,*[p[1] for p in plane]}
    candidates.update(lo+(hi-lo)*i/8 for i in range(1,8))
    for minimum in (500.,.01):
        best=None
        for base in sorted(candidates):
            if hi-base<minimum-.00001 or base<lo-.00001:
                continue
            clipped=split(plane,(0,base),(1,base))[0]
            if len(clipped)<3:
                continue
            result=build_pad([(x,y-base) for x,y in clipped],minimum)
            if result:
                left,right,depth=result
                score=(right-left)*depth
                if not best or score>best[0]:
                    center=add(add(a,u,(left+right)/2),(-u[1],u[0]),base+depth/2)
                    best=score,center,right-left,depth
        if best:
            return (minimum==500.,*best)


def frontage(p,u,inherited=()):
    # 首选合并前的真实临街边。小缝补片会在两段之间形成新的短街界。
    contact=[]
    for i,(a,b) in enumerate(edges(p)):
        if any(on_segment(c,a,b) and on_segment(d,a,b) for c,d in inherited):
            contact.append(i)
    if contact:
        n=len(p)
        skip=max(range(len(contact)),key=lambda i:sum(math.dist(p[j%n],p[(j+1)%n])
            for j in range(contact[i]+1,contact[(i+1)%len(contact)]+(n if i+1==len(contact) else 0))))
        first=contact[(skip+1)%len(contact)]
        last=contact[skip]
        return [(first+j)%n for j in range((last-first)%n+2)]
    normal=(-u[1],u[0])
    front=min(dot(v,normal) for v in p)
    options=[]
    for i,(a,b) in enumerate(edges(p)):
        d=sub(b,a)
        length=math.hypot(*d)
        direction=dot(d,u)/length
        if direction>0:
            score=length*direction**3/(1+max(0,(dot(a,normal)+dot(b,normal))/2-front)/100)
            options.append((score,i))
    index=max(options)[1]
    return [index,(index+1)%len(p)]


def candidates(p,regions,u):
    """弧形街坊允许楼体跨越地坪的分切线。用凹边切线寻找更宽的连续可建区域。"""
    for region in regions:
        yield region,u
    if len(regions)==1:
        return
    shell=hull(p)
    for a,b in edges(p):
        if math.dist(a,b)<100:
            continue
        direction=normalize(sub(b,a))
        if abs(dot(direction,u))<.5:
            continue
        axis=direction if dot(direction,u)>0 else (-direction[0],-direction[1])
        n=-direction[1],direction[0]
        for inset in (0.,12.):
            ring=clean(split(shell,add(a,n,inset),add(b,n,inset))[0])
            if len(ring)<3 or area(ring)<250000:
                continue
            if area(ring)-sum(area(cut(ring,q)[0]) for q in regions)>.0004*sum(math.dist(x,y) for x,y in edges(ring)):
                continue
            yield ring,axis
            break


def crop(ring,axis):
    # 单栋建筑入口限制 150 m。超大地块仍保留整块外轮廓，只限制可贴合楼体。
    for v in (axis,(-axis[1],axis[0])):
        lo,hi=min(dot(p,v) for p in ring),max(dot(p,v) for p in ring)
        if hi-lo<=15000:
            continue
        a=add((0,0),v,(lo+hi)/2-7500 if v==axis else lo)
        b=add(a,v,15000)
        normal=v[1],-v[0]
        ring=split(ring,a,add(a,normal,1))[0]
        ring=split(ring,b,add(b,normal,1))[1]
    return clean(ring)


def describe(key,p,z,u,old,inherited):
    if len(p)>128:
        raise ValueError("合并后地界超过 128 个顶点，请简化边界")
    regions=parts(p)
    choice=None
    for ring,axis in candidates(p,regions,u):
        ring=crop(ring,axis)
        if len(ring)<3:
            continue
        result=pad(ring,axis)
        if result:
            can,score,center,w,d=result
            if choice is None or (can,score)>choice[:2]:
                choice=can,score,center,w,d,ring,axis
    if not choice:
        raise ValueError("地块过窄，请扩大其范围")
    can,_,center,w,d,build,u=choice
    ids=frontage(p,u,inherited)
    length=sum(math.dist(p[i],p[j]) for i,j in zip(ids,ids[1:]))
    return dict(id=key,roadId=old.get("roadId",""),side=old.get("side","custom"),
                edited=True,concave=len(regions)>1,buildable=can,curved=old.get("curved",False),
                polygonCm=[list(v) for v in p],areaM2=round(area(p)/10000,2),
                buildPolygonCm=[list(v) for v in build],buildFrontageIndices=frontage(build,u,inherited),
                frontageIndices=ids,frontageCm=round(length,5),
                positionCm=[*center,z],sizeCm=[w,d,1],yawDegrees=math.degrees(math.atan2(u[1],u[0]))%360)


def sources(edits):
    if len(edits)>256:
        raise ValueError("地块编辑超过 256 步，请拆分区域")
    visible=set()
    for i,edit in enumerate(edits,1):
        if not isinstance(edit,dict) or edit.get("op") not in ("merge","shape","create"):
            raise ValueError(f"地块编辑第 {i} 步操作无效")
        key=edit.get("id")
        if not isinstance(key,str) or not key or len(key)>96:
            raise ValueError(f"地块编辑第 {i} 步缺少有效编号")
        visible.add(key)
        if edit["op"]=="merge":
            ids=edit.get("ids")
            if (not isinstance(ids,list) or not 2<=len(ids)<=64 or not all(isinstance(v,str) for v in ids)
                    or len(set(ids))!=len(ids) or key not in ids):
                raise ValueError(f"地块合并第 {i} 步须选择 2 至 64 块不同地块并保留其中一个编号")
            visible.update(ids)
    return visible


def barriers(roads,nodes):
    for r in roads:
        for poly in (r["ribbon"].outer if "ribbon" in r else [r["outer"]]):
            yield r["z"],poly,r["id"]
    for node in nodes:
        z=node["point"][2]
        if len(node["outer"])>=3:
            yield z,node["outer"],node["id"]
        for corner in node["corners"]:
            if corner["radiusCm"]>0:
                for a,b in zip(corner["arcCm"],corner["arcCm"][1:]):
                    p=hull([corner["apexCm"],a,b])
                    if len(p)>=3:
                        yield z,p,node["id"]


def apply(lots,edits,roads,nodes,occupied):
    available={lot["id"]:lot for lot in lots}
    used=set(available)
    linked={binding for *_,binding in occupied if isinstance(binding,str)}
    for i,edit in enumerate(edits,1):
        op,key=edit["op"],edit["id"]
        try:
            inherited=[]
            if op=="create":
                if not re.fullmatch(r"parcel_[a-zA-Z0-9_-]{1,48}",key) or key in used:
                    raise ValueError("新建地块须使用未占用的 parcel_ 编号")
                used.add(key)
                z=ll.number(edit.get("zCm",0),"地块高度",-1e6,1e6)
                p=read_polygon(edit.get("polygonCm"))
                raw=edit["polygonCm"]
                d=sub(next(v for v in raw[1:] if math.dist(v,raw[0])>SNAP),raw[0])
                u=normalize(d if signed(raw)>0 else (-d[0],-d[1]))
                old={}
            else:
                ids=edit["ids"] if op=="merge" else [key]
                old=available.get(key)
                missing=next((v for v in ids if v not in available),None)
                if missing is not None:
                    raise ValueError(f"原地块 {missing} 已改变，请撤回路网改动或重新选择地块")
                z=old["positionCm"][2]
                yaw=math.radians(old["yawDegrees"])
                u=math.cos(yaw),math.sin(yaw)
                for source in ids:
                    lot=available[source]
                    front=[lot["polygonCm"][j] for j in lot["frontageIndices"]]
                    inherited.extend(zip(front,front[1:]))
                if op=="merge":
                    if any(available[v]["positionCm"][2]!=z for v in ids):
                        raise ValueError("只能合并同高地块")
                    if any(v!=key and v in linked for v in ids):
                        raise ValueError("请保留已建楼地块的编号，多栋楼所在的地块不能直接合并")
                    old=dict(old,curved=any(available[v].get("curved") for v in ids))
                    p=combine([available[v]["polygonCm"] for v in ids])
                    for v in ids:
                        if v!=key:
                            del available[v]
                else:
                    p=read_polygon(edit.get("polygonCm"))
            available[key]=describe(key,p,z,u,old,inherited)
        except ValueError as exc:
            raise ValueError(f"地块编辑第 {i} 步 {key} 失败，{exc}") from exc

    # 楼可能在合并后才建成，跨越多条原地界。因此在完整重放后统一校验占地。
    shields=[(z,bounds(p),p,key) for z,p,key in barriers(roads,nodes)]
    masks={k:parts(lot["polygonCm"]) if lot.get("concave") else [lot["polygonCm"]] for k,lot in available.items()}
    extents={k:bounds(lot["polygonCm"]) for k,lot in available.items()}
    for key,lot in available.items():
        if not lot.get("edited"):
            continue
        z=lot["positionCm"][2]
        box=extents[key]
        if len({cid for *_,cid,binding in occupied if binding==key})>1:
            raise ValueError(f"地块 {key} 同时关联多栋建筑，请先解除重复关联")
        def hits(p):
            return any(overlap(part,p) for part in masks[key])
        for height,ext,p,name in shields:
            if z==height and meets(box,ext) and hits(p):
                raise ValueError(f"地块 {key} 侵入道路或人行道 {name}，请撤回改动或沿街界缩进")
        for other,row in available.items():
            if other!=key and z==row["positionCm"][2] and meets(box,extents[other]) and any(hits(p) for p in masks[other]):
                raise ValueError(f"地块 {key} 与 {other} 重叠，请调整边界或一并合并")
        for z0,z1,mask,cid,binding in occupied:
            if binding==key:
                if abs(z0-z)>.2 or not inside(mask,lot["polygonCm"]):
                    raise ValueError(f"地块 {key} 未完整包含已有建筑 {cid}，请保留原楼范围")
            elif z0<z+400 and z1>z-1 and meets(box,bounds(mask)) and hits(mask):
                raise ValueError(f"地块 {key} 压占已有建筑或锁定构件 {cid}")
    return list(available.values())
