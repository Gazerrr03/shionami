"""按整段临街折线里程划分地界。边界与步道共用同一批断面，不按细分片建楼。"""
import math
from street_curve import add, bounds, meets, normalize, normal
from street_geometry import cross,cut,dot,hull,split,sub
from street_lots import area,build_pad,trim
from street_rules import remaining


def exclusion(p,q,mask):
    lo,hi=0.,1.
    delta=sub(q,p)
    for i,b in enumerate(mask):
        a=mask[i-1]
        axis=sub(b,a)
        d=cross(axis,delta)
        start=cross(axis,sub(p,a))
        if abs(d)<1e-8:
            if start<.0001:
                return
        elif d>0:
            lo=max(lo,-start/d)
        else:
            hi=min(hi,-start/d)
        if hi<=lo:
            return
    return lo,hi


def parcel(r,sign,lo,hi,obstacles):
    path=r["ribbon"]
    y=sign*r["edge"]
    stations=[lo]+[s for s in path.ss if lo<s<hi]+[hi]
    if sign<0:
        stations.reverse()
    line=[path.at_s(s,y) for s in stations]
    origin=line[0]
    if math.dist(origin,line[-1])<500:
        return
    u=normalize(sub(line[-1],origin))
    v=normal(u)
    def local(p):
        d=sub(p,origin)
        return dot(u,d),dot(v,d)
    def world(p):
        return add(add(origin,u,p[0]),v,p[1])
    ends=[path.at_s(s,y+sign*r["depth"]) for s in (stations[0],stations[-1])]
    face=[local(p) for p in line]
    # 内凹临街线不能直接取凸包。将地界直弦退到步道最内点，避免穿过弧中段。
    inset=max(p[1] for p in face)
    rear=[local(p) for p in ends]
    if rear[0][0]>=rear[1][0]:
        factor=.85*face[-1][0]/(face[-1][0]+rear[0][0]-rear[1][0])
        rear=[add(f,sub(p,f),factor) for f,p in zip([face[0],face[-1]],rear)]
    poly=hull(face+rear)
    if inset>.0001:
        poly=split(poly,(0,inset),(1,inset))[0]
    if len(poly)<3:
        return
    # 对低曲率外凸面完整保留步道边界。对 S 弯夹角用各折线边界收紧可建范围。
    local_bounds=bounds([world(p) for p in poly])
    anchor=(face[-1][0]/2,inset+.1)
    for bound,mask in obstacles:
        if not meets(local_bounds,bound):
            continue
        target=[local(p) for p in mask]
        if area(cut(poly,target)[0])>.01:
            poly=trim(poly,target,anchor)
            if len(poly)<3:
                return
    poly=hull(poly)
    if len(poly)<3:
        return
    # 以最靠街的横向可用截面作矩形前界，整块面积优先。
    best=None
    for base in sorted(set([inset]+[max(inset,y) for x,y in poly if y<inset+250])):
        shifted=split([(x,y-base) for x,y in poly],(0,0),(1,0))[0]
        if len(shifted)<3:
            continue
        pad=build_pad(shifted)
        if not pad:
            continue
        a,b,d=pad
        score=(b-a)*d
        if best is None or score>best[0]:
            best=score,a,b,d,base
    if not best:
        return
    _,a,b,d,base=best
    ring=[[round(v,5) for v in world(p)] for p in poly]
    # 在数学正向轮廓上找向右的下边界，逐点匹配实际临街段。
    indices=[]
    for i,(x,y) in enumerate(poly):
        j=(i+1)%len(poly)
        vx,vy=poly[j]
        if vx-x>.001 and max(y,vy)<=base+.05:
            if not indices or indices[-1]!=i:
                indices.append(i)
            indices.append(j)
    if not indices:
        i=max(range(len(poly)),key=lambda k:poly[(k+1)%len(poly)][0]-poly[k][0])
        indices=[i,(i+1)%len(poly)]
    frontage=sum(math.dist(poly[i],poly[j]) for i,j in zip(indices,indices[1:]))
    center=world(((a+b)/2,base+d/2))
    return dict(roadId=r["id"],side="left" if sign>0 else "right",polygonCm=ring,
                areaM2=round(area(poly)/10000,2),frontageCm=round(frontage,5),frontageIndices=indices,
                curved=len(line)>2 or len(poly)>4, sizeCm=[round(b-a,5),round(d,5),1],
                positionCm=[round(center[0],5),round(center[1],5),r["z"]],
                yawDegrees=round(math.degrees(math.atan2(u[1],u[0]))%360,7))


def curve_lots(roads,nodes,occupied,visible=()):
    lots,reserved=[],{}
    linked={owner for *_,owner in occupied if isinstance(owner,str)}.union(visible)
    guards=[(bounds(mask),z0,z1,mask,binding,cid) for z0,z1,mask,cid,binding in occupied]
    for r in sorted(roads,key=lambda x:(-x["half"],-x["length"],x["id"])):
        path=r["ribbon"]
        used=reserved.setdefault(r["z"],[])
        other=[p for q in roads if q is not r and q["z"]==r["z"] for p in q["ribbon"].outer]
        for node in nodes:
            if node["point"][2]!=r["z"]:
                continue
            other.append(node["outer"])
            for c in node["corners"]:
                if c["radiusCm"]>0:
                    other.extend([[c["apexCm"],a,b] for a,b in zip(c["arcCm"],c["arcCm"][1:])])
        other=[(bounds(p),p) for p in other if len(p)>=3]
        own=[(bounds(p),p) for p in path.outer]
        for side,sign in (("left",1),("right",-1)):
            intervals=[]
            y=r["edge"]*sign
            for i,(a,b,u) in enumerate(path.spans):
                p,q=path.at(i,y),path.at(i+1,y)
                footprint=bounds([p,q])
                for bound,mask in other+used:
                    if meets(footprint,bound):
                        blocked=exclusion(p,q,mask)
                        if blocked:
                            intervals.append((a+(b-a)*blocked[0],a+(b-a)*blocked[1]))
            for i,(lo,hi) in enumerate(remaining(r["length"],intervals)):
                spans=list(path.intervals(lo,hi))
                if not spans:
                    continue
                distances=[math.dist(path.at_s(a,y),path.at_s(b,y)) for a,b,u in spans]
                length=sum(distances)
                if length<500:
                    continue
                count=max(1,int((length+.01)//r["front"]))
                ends=[lo]
                for j in range(1,count):
                    gap=length*j/count
                    for (a,b,u),dist in zip(spans,distances):
                        if gap<=dist:
                            ends.append(a+(b-a)*gap/dist)
                            break
                        gap-=dist
                ends.append(hi)
                for j,(left,right) in enumerate(zip(ends,ends[1:])):
                    lot=parcel(r,sign,left,right,own+other+used)
                    if not lot:
                        continue
                    lot["id"]=f'{r["id"]}/{side}/lot/{i}/{j}'
                    ring=lot["polygonCm"]
                    footprint=bounds(ring)
                    used.append((footprint,ring))
                    conflict=next((cid for ext,z0,z1,mask,binding,cid in guards
                                   if binding!=lot["id"] and z0<r["z"]+400 and z1>r["z"]-1 and
                                   meets(footprint,ext) and area(cut(ring,mask)[0])>.01),None)
                    if conflict:
                        if lot["id"] not in linked:
                            continue
                        lot["occupiedBy"]=conflict
                    lots.append(lot)
    return lots
