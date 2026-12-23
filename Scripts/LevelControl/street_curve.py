"""三次 Bézier 道路。参数 t 用于绘制，累计里程 s 用于断面、设施、地块和路口。"""
from bisect import bisect_right
from itertools import combinations
import math

import live_layout as ll
from street_geometry import cross, cut, dot, hull, pieces, sub, turn
from street_rules import location, remaining


def add(p, v, t):
    return p[0]+v[0]*t, p[1]+v[1]*t


def lerp(p, q, t):
    return add(p,sub(q,p),t)


def normalize(v):
    n = math.hypot(*v)
    if n < .00001:
        raise ValueError("控制柄形成折返点，请向前拉出道路")
    return v[0]/n,v[1]/n


def normal(v):
    return -v[1],v[0]


def bounds(poly):
    xs,ys=zip(*poly)
    return min(xs),min(ys),max(xs),max(ys)


def meets(a,b,margin=0):
    return a[0]<=b[2]+margin and a[2]>=b[0]-margin and a[1]<=b[3]+margin and a[3]>=b[1]-margin


class Guide:
    """用细采样求弧长及交点，最终铺装再按偏移误差选取更稀疏的共用断面。"""
    def __init__(self,src):
        self.road_id=src["id"]
        self.a,self.b=tuple(src["a"][:2]),tuple(src["b"][:2])
        self.curved="c1" in src or "c2" in src
        if self.curved:
            p,q=(ll.vector(src.get(k),"曲线控制点 "+k) for k in ("c1","c2"))
            if p[2]!=src["a"][2] or q[2]!=src["a"][2]:
                raise ValueError("曲线控制点与端点必须同高")
            self.p,self.q=tuple(p[:2]),tuple(q[:2])
        else:
            self.p,self.q=lerp(self.a,self.b,1/3),lerp(self.a,self.b,2/3)
        self.ts=[0.]
        self.xy=[self.a]
        self.ss=[0.]
        def refine(a,p,q,b,lo,hi,depth):
            chord=sub(b,a)
            length=math.hypot(*chord)
            err=max(abs(cross(chord,sub(pt,a))) for pt in (p,q))
            if self.curved and depth<11 and (err>.3*length or length>320 or depth<3):
                m,n,o=lerp(a,p,.5),lerp(p,q,.5),lerp(q,b,.5)
                u,v=lerp(m,n,.5),lerp(n,o,.5)
                center=lerp(u,v,.5)
                refine(a,m,u,center,lo,(lo+hi)/2,depth+1)
                refine(center,v,o,b,(lo+hi)/2,hi,depth+1)
                return
            if length<.0001:
                raise ValueError("曲线路径自折，请重新放置控制点")
            self.ts.append(hi)
            self.xy.append(b)
            self.ss.append(self.ss[-1]+length)
        refine(self.a,self.p,self.q,self.b,0.,1.,0)
        self.length=ll.number(self.ss[-1],"曲线总长",400,100000)
        self.segments=[(i,bounds([p,q])) for i,(p,q) in enumerate(zip(self.xy,self.xy[1:]))]
        self.extent=bounds(self.xy)

    def point(self,t):
        a,p,q,b=self.a,self.p,self.q,self.b
        d,e,f=lerp(a,p,t),lerp(p,q,t),lerp(q,b,t)
        return lerp(lerp(d,e,t),lerp(e,f,t),t)

    def derivative(self,t):
        d,e,f=sub(self.p,self.a),sub(self.q,self.p),sub(self.b,self.q)
        v=lerp(lerp(d,e,t),lerp(e,f,t),t)
        return v[0]*3,v[1]*3

    def tangent(self,t):
        d=self.derivative(t)
        if math.hypot(*d)<.0001:
            d=sub(self.point(min(1,t+.0001)),self.point(max(0,t-.0001)))
        return normalize(d)

    def station(self,t):
        i=max(0,min(len(self.ts)-2,bisect_right(self.ts,t)-1))
        return self.ss[i]+math.dist(self.xy[i],self.point(t))

    def frame(self,s):
        i=max(0,min(len(self.ss)-2,bisect_right(self.ss,s)-1))
        f=(s-self.ss[i])/(self.ss[i+1]-self.ss[i])
        t=self.ts[i]+f*(self.ts[i+1]-self.ts[i])
        return lerp(self.xy[i],self.xy[i+1],f),self.tangent(t)


def closest(p,a,b):
    d=sub(b,a)
    t=max(0,min(1,dot(sub(p,a),d)/max(.00001,dot(d,d))))
    return t,math.dist(p,lerp(a,b,t))


def intersections(g,h):
    """细折线筛选候选，再联立两条曲线修正交点。端点投影允许 2 cm 输入舍入。"""
    if not meets(g.extent,h.extent,2):
        return
    roots=[]
    def record(t,v):
        if not (-1e-6<=t<=1+1e-6 and -1e-6<=v<=1+1e-6):
            return
        t,v=max(0,min(1,t)),max(0,min(1,v))
        if math.dist(g.point(t),h.point(v))>2.01:
            return
        s1,s2=g.station(t),h.station(v)
        s1=0 if s1<2.01 else g.length if g.length-s1<2.01 else s1
        s2=0 if s2<2.01 else h.length if h.length-s2<2.01 else s2
        if not any(abs(s1-a)<2.1 and abs(s2-b)<2.1 for a,b in roots):
            roots.append((s1,s2))
    for src,dst,rev in ((g,h,False),(h,g,True)):
        for t,p in ((0,src.a),(1,src.b)):
            best=(math.inf,0)
            for i,box in dst.segments:
                if not meets(box,(*p,*p),2.4):
                    continue
                f,d=closest(p,dst.xy[i],dst.xy[i+1])
                if d<best[0]:
                    best=d,dst.ts[i]+f*(dst.ts[i+1]-dst.ts[i])
            if best[0]>2.4:
                continue
            v=best[1]
            for _ in range(4):
                tangent=dst.derivative(v)
                v=min(1,max(0,v+dot(sub(p,dst.point(v)),tangent)/max(.00001,dot(tangent,tangent))))
            record(v,t) if rev else record(t,v)
    for i,gbox in g.segments:
        if not meets(gbox,h.extent,.6):
            continue
        a,b=g.xy[i:i+2]
        u=sub(b,a)
        for j,hbox in h.segments:
            if not meets(gbox,hbox,.6):
                continue
            p,q=h.xy[j:j+2]
            v=sub(q,p)
            det=cross(u,v)
            if abs(det)<1e-7:
                continue
            d=sub(p,a)
            x,y=cross(d,v)/det,cross(d,u)/det
            if min(x,y)<-.02 or max(x,y)>1.02:
                continue
            t=g.ts[i]+(g.ts[i+1]-g.ts[i])*x
            w=h.ts[j]+(h.ts[j+1]-h.ts[j])*y
            for _ in range(5):
                u,v=g.derivative(t),h.derivative(w)
                det=cross(u,v)
                if abs(det)<.0001 or min(t,w)<-.1 or max(t,w)>1.1:
                    break
                d=sub(h.point(w),g.point(t))
                t+=cross(d,v)/det
                w+=cross(d,u)/det
            record(t,w)
    yield from sorted(roots)


class Ribbon:
    """每个断面共用横向向量。任意相邻区带及其地块可以复用同一个边界点。"""
    def __init__(self,r,anchors):
        g=r["guide"]
        self.length=g.length
        self.points=[]
        self.normals=[]
        self.ss=[]
        # 路口按切线留直段，确保斑马线、圆角和支路在同一切点相接。
        locks=[]
        for s,point,unit,left,right in sorted(anchors):
            locks.extend([(s-left,add(point,unit,-left),unit),(s+right,add(point,unit,right),unit)])
        def push(s,p,u):
            if self.ss and s-self.ss[-1]<.01:
                return
            self.ss.append(s)
            self.points.append(p)
            self.normals.append(normal(u))
        def sample(a,b):
            lo,p,u=a
            hi,q,v=b
            if hi-lo<1 or not g.curved:
                push(hi,q,v)
                return
            length=hi-lo
            if length<2200 and ((lo==0 and dot(normalize(sub(q,p)),v)>.99999)
                                or (hi==g.length and dot(normalize(sub(q,p)),u)>.99999)):
                if lo==0:
                    self.normals[-1]=normal(v)
                push(hi,q,v if lo==0 else u)
                return
            reach=min(length,max(2400.,r["edge"]*2.5))
            corrections=[]
            for (s,pt,axis),sign in ((a,1),(b,-1)):
                base,tangent=g.frame(s)
                corrections.append((s,sub(pt,base),sub(axis,tangent),sign))
            # 路口直段与贝塞尔曲线有位置、导数差。用三次 Hermite 权重逐渐消除两种误差，
            # 使左右偏移面在切点附近仍向前延伸，避免曲线突然接回原线时形成折叠。
            candidates=[a]
            count=max(2,math.ceil(length/80))
            for j in range(1,count):
                s=lo+length*j/count
                pt,axis=g.frame(s)
                for anchor,dp,du,sign in corrections:
                    t=(s-anchor)*sign/reach
                    if t>=1:
                        continue
                    pt=add(add(pt,dp,(1+2*t)*(1-t)**2),du,sign*reach*t*(1-t)**2)
                    axis=add(add(axis,dp,sign*6*t*(t-1)/reach),du,(1-3*t)*(1-t))
                candidates.append((s,pt,normalize(axis)))
            candidates.append(b)
            start=0
            while start<count:
                stop=start+1
                s0,p0,u0=candidates[start]
                while stop<count:
                    s1,p1,u1=candidates[stop+1]
                    if dot(u0,u1)<.983 or s1-s0>2500:
                        break
                    mid=candidates[(start+stop+1)//2]
                    if (math.dist(mid[1],lerp(p0,p1,(mid[0]-s0)/(s1-s0)))>8
                            or min(dot(mid[2],u0),dot(mid[2],u1))<.989):
                        break
                    stop+=1
                if count-stop==1 and stop-start>1:
                    stop-=1
                push(*candidates[stop])
                start=stop
        head=(0.,g.a,g.tangent(0))
        tail=(g.length,g.b,g.tangent(1))
        if not locks or locks[0][0]>.01:
            push(*head)
        for i,row in enumerate(locks):
            if i%2==0 and row[0]-head[0]>.01:
                sample(head,row)
            else:
                push(*row)
            head=row
        if g.length-head[0]>.01:
            sample(head,tail)
        self.spans=[]
        for i in range(len(self.ss)-1):
            a,b=self.points[i:i+2]
            delta=sub(b,a)
            if math.hypot(*delta)<1:
                raise ValueError("街段过短或形成尖角，请调整控制点")
            for y in (-r["edge"],r["edge"]):
                rail=sub(self.at(i+1,y),self.at(i,y))
                if dot(rail,delta)<.03*dot(delta,delta):
                    raise ValueError(r["id"]+" 弯曲半径小于道路半宽，请拉长控制柄或减小断面")
            self.spans.append((self.ss[i],self.ss[i+1],normalize(delta)))
        self.road=self.strips(-r["half"],r["half"])
        self.outer=self.strips(-r["edge"],r["edge"])
        # 同一条曲线内部没有独立路口，拒绝反向断面和不相邻路幅的自交。
        previous=[]
        for poly in self.outer:
            if any(turn(poly[i-2],poly[i-1],poly[i])<=0 for i in range(4)):
                raise ValueError(r["id"]+" 道路边缘形成折返，请拉开控制柄或缩减路宽")
            box=bounds(poly)
            for prior,mask in previous[:-1]:
                if meets(prior,box):
                    common=cut(poly,mask)[0]
                    if abs(sum(cross(common[i-1],p) for i,p in enumerate(common)))>.02:
                        raise ValueError(r["id"]+" 街段自身重叠，请分段绘制交叉道路或拉开两侧间距")
            previous.append((box,poly))

    def at(self,i,y):
        return add(self.points[i],self.normals[i],y)

    def index(self,s):
        return max(0,min(len(self.ss)-2,bisect_right(self.ss,s)-1))

    def at_s(self,s,y=0):
        i=self.index(s)
        t=(s-self.ss[i])/(self.ss[i+1]-self.ss[i])
        return lerp(self.at(i,y),self.at(i+1,y),t)

    def intervals(self,a,b):
        for i in range(self.index(a),self.index(b)+1):
            lo,hi,u=self.spans[i]
            if min(hi,b)-max(lo,a)>.001:
                yield max(a,lo),min(b,hi),u

    def strips(self,y0,y1):
        return [[self.at(i,y0),self.at(i+1,y0),self.at(i+1,y1),self.at(i,y1)]
                for i in range(len(self.spans))]

    def project(self,point):
        distance,s,y,unit=math.inf,0,0,None
        for i,(a,b,u) in enumerate(self.spans):
            t,d=closest(point,self.points[i],self.points[i+1])
            if d<distance:
                distance,s,y,unit=d,a+t*(b-a),cross(u,sub(point,self.points[i])),u
        return s,y,unit

def connect(roads,rules,turn_scale=1.):
    from street_network import round_turns
    source={row["id"]:row for row in rules["roads"]}
    for r in roads:
        r["turns"]=[]
        r["junctions"]=[]
        g=r["guide"]=Guide(source[r["id"]])
        r["length"]=g.length
        r["anchors"]=[]
    nodes=[]
    for r,q in combinations(roads,2):
        if r["z"]!=q["z"]:
            continue
        g,h=r["guide"],q["guide"]
        for s,t in intersections(g,h):
            p,u=g.frame(s)
            z,v=h.frame(t)
            end1=s==0 or s==g.length
            end2=t==0 or t==h.length
            if end1 and end2:
                facing=dot(u,v)*(1 if s==0 else -1)*(1 if t==0 else -1)
                if facing>.99999:
                    raise ValueError("相接街段沿同一方向重叠，请调整端点或控制柄")
            anchor=p if end1 and not end2 else z if end2 and not end1 else lerp(p,z,.5)
            xy=tuple(round(x,6) for x in anchor)
            node=next((n for n in nodes if n["point"][2]==r["z"] and math.dist(n["point"][:2],xy)<2.1),None)
            if not node:
                node={"point":[*xy,r["z"]],"members":{}}
                nodes.append(node)
            for route,at,axis in ((r,s,u),(q,t,v)):
                base=add(node["point"],axis,-at)
                node["members"][route["id"]]=(dict(route,a=[*base,route["z"]],unit=axis,
                                                   radius=route["radius"]*turn_scale),at)
    tags={}
    actual=[]
    for n in nodes:
        members=list(n["members"].values())
        n["arms"]=sum((s>.01)+(s<r["length"]-.01) for r,s in members)
        if n["arms"]==2:
            # 连续笔画共享切线。平顺延续处没有信号、斑马线或车道断口。
            (r,s),(q,t)=members
            u,v=r["unit"],q["unit"]
            if dot(u,v)*(1 if s==0 else -1)*(1 if t==0 else -1)<-.93:
                axis=normalize(sub(u,v) if dot(u,v)<0 else add(u,v,1))
                for route,at in members:
                    d=1 if dot(axis,route["unit"])>0 else -1
                    route["anchors"].append((at,n["point"][:2],(d*axis[0],d*axis[1]),0,0))
                continue
        stem="/".join(sorted(n["members"]))
        serial=tags.get(stem,0)
        n["id"]=stem if not serial else stem+"/"+str(serial)
        tags[stem]=serial+1
        n["type"]={2:"bend",3:"branch",4:"cross"}.get(n["arms"],"multi")
        for route,s in members:
            route["junctions"].append(s)
        for key,distance in (("road","half"),("outer","edge")):
            n[key]=hull(tuple(location(r,s,sign*r[distance])[:2]) for r,s in members for sign in (-1,1))
        actual.append(n)
    for n in actual:
        # 保存全部路口里程后再限半径，避免相邻节点争用过渡区。
        n["corners"]=round_turns(n)
        for r,s in n["members"].values():
            reaches=[s]+[v for lo,hi in r["turns"] if abs(s-lo)<.01 or abs(s-hi)<.01 for v in (lo,hi)]
            limit=max((q["half"] for q,t in n["members"].values() if q["id"]!=r["id"]),default=0)
            lo=max([0]+[(s+x)/2 for x in r["junctions"] if x<s-.01])
            hi=min([r["length"]]+[(s+x)/2 for x in r["junctions"] if x>s+.01])
            left=min(s-lo,max(limit,s-min(reaches)))
            right=min(hi-s,max(limit,max(reaches)-s))
            if turn_scale==0:
                left=right=0
            r["anchors"].append((s,n["point"][:2],r["unit"],left,right))
    for r in roads:
        try:
            r["ribbon"]=Ribbon(r,r["anchors"])
        except ValueError:
            if r["anchors"] and turn_scale>0:
                # 过渡段挤占道路半宽时逐步减小路口内弧，直至可保持连续偏移。
                return connect(roads,rules,{1.:.5,.5:.2,.2:0.}[turn_scale])
            raise
    return actual


def centerlines(roads):
    return [dict(id=r["id"],pointsCm=[[*p,r["z"]] for p in r["ribbon"].points],
                 lengthCm=round(r["length"],4)) for r in roads]


def coverage(r,group,nodes):
    """对区带投影，三岔口两侧留出标线空间；相切的笔画共端点无额外退让。"""
    path=r["ribbon"]
    masks=[poly for other in group if other is not r for poly in other["ribbon"].outer]
    masks.extend(n["outer"] for n in nodes)
    obstacles=[(bounds(p),p) for p in masks if len(p)>=3]
    result=list(r["turns"])
    for i,segment in enumerate(path.outer):
        box=bounds(segment)
        a,b,u=path.spans[i]
        for bound,mask in obstacles:
            if not meets(bound,box):
                continue
            overlap,_=cut(segment,mask)
            if overlap:
                station=[dot(sub(p,path.points[i]),u)+a for p in overlap]
                lo=max(a,min(station))
                hi=min(b,max(station))
                if hi-lo>.05:
                    result.append((lo,hi))
    return result


def render_strip(emit,r,key,role,x,y,z,w,d,h,color,name,preview):
    path=r["ribbon"]
    if role=="fixture" or name=="stop":
        center=path.at_s(x,y)
        i=path.index(x)
        n=lerp(path.normals[i],path.normals[i+1],(x-path.ss[i])/(path.ss[i+1]-path.ss[i]))
        yaw=math.degrees(math.atan2(-n[0],n[1]))
        emit(key,role,[*center,z+r["z"]],[w,d,h],yaw,color,subrole=name)
        return
    for j,(a,b,u) in enumerate(path.intervals(x-w/2,x+w/2)):
        tag=key+"/"+str(j)
        p,q=path.at_s(a,y),path.at_s(b,y)
        if math.dist(p,q)<1:
            continue
        if role=="bike" and not preview:
            poly=[path.at_s(a,y-d/2),path.at_s(b,y-d/2),path.at_s(b,y+d/2),path.at_s(a,y+d/2)]
            for k,(pt,sx,sy,angle,wedge,narrow) in enumerate(pieces(poly,p,u)):
                emit(tag+"/"+str(k),role,[*pt,z+r["z"]],[sx,sy,h],angle,color,wedge,subrole=name)
        else:
            axis=sub(q,p)
            yaw=math.degrees(math.atan2(axis[1],axis[0]))
            emit(tag,role,[*lerp(p,q,.5),z+r["z"]],[math.hypot(*axis),d,h],yaw,color,subrole=name)
