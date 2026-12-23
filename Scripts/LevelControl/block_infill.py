"""街坊内部的可编辑住宅与楼后通路。建筑排定之后才计算可以接入外街的空间。"""
import math
from collections import defaultdict, deque

import parcel_edit as pe
from street_geometry import sub, cross, dot, rect, hull


def frame(block):
    """在最长街边的局部坐标里排楼，旋转路网不改变面宽和进深。"""
    a,b=max(block['fronts'],key=lambda e:math.dist(*e))
    n=math.dist(a,b)
    u=tuple((v-s)/n for s,v in zip(a,b))
    def local(p):
        return dot(sub(p,a),u),cross(u,sub(p,a))
    def world(x,y):
        return [round(a[0]+x*u[0]-y*u[1],4),round(a[1]+x*u[1]+y*u[0],4)]
    return a,u,local,world


def grow(block, options, plots, masks, protected, gone):
    """按可用纵深逐层向内补楼。采用建筑净距约束，不把小巷当成占地模板。"""
    import live_layout as ll
    key=block['id']
    style=options['layout']
    if style not in ('mixed','loose','stagger','row'):
        return
    density=ll.number(options.get('infill',0 if style=='row' else 2),'内部密度',0,3)
    if not density:
        return
    width=200*round(ll.number(options.get('innerWidth',1000),'内部面宽',600,2000)/200)
    depth=ll.number(options.get('innerDepth',1000),'内部进深',700,2400)
    regular=options.get('rhythm','stagger')=='regular'
    spacing={1:720,2:420,3:315}[int(density)]
    if style=='loose':
        spacing+=170
    a,u,local,world=frame(block)
    net=block['polygonCm']
    local_net=[local(p) for p in net]
    xs,ys=zip(*local_net)
    outer=options.get('depth',1400)
    def spans(values,d):
        size=max(values)-min(values)-2*outer
        n=math.floor((size-160)/(d+spacing))
        if n<1:
            return []
        return [(min(values)+outer+size*(i+.5)/n,size/n) for i in range(n)]
    rows=spans(ys,depth)
    columns=spans(xs,width)
    if not rows or not columns:
        return
    # 优先填补内部深处。大街坊达到单次试排上限时，仍保留连续的核心区域。
    def middle(order):
        return sorted(enumerate(order),key=lambda p:abs(p[0]-(len(order)-1)/2))
    side=block['fronts'].index(max(block['fronts'],key=lambda e:math.dist(*e)))
    convex=pe.parts(net)
    # 先按投影包围盒过滤道路、旧楼与保护区，精确测试仍使用地界。
    from street_curve import bounds,meets
    barriers=[(bounds(m),m) for m in masks if meets(bounds(net),bounds(m))]
    for iy,(cy,sy) in middle(rows):
        for ix,(cx,sx) in middle(columns):
            if len(plots)>=152:
                return
            name=f'{key}/in_{iy}_{ix}'
            if name in protected or name in gone:
                continue
            v=(ix*23+iy*17+(ix+3)*(iy+7)*13)%97
            w=width
            d=depth
            if not regular:
                if v%4==0 and width>600:
                    w-=200
                if v%4==1 and width<2000 and sx-width>=560:
                    w+=200
                d=max(700,min(2400,d+100*((v%5)-2)))
            # 相邻住宅的进深和退距错开，入口靠近实际剩余空间。
            offx=0 if regular else (-1 if iy%2 else 1)*min(215,(sx-w)*.29)+(v%3-1)*45
            offy=0 if regular else ((ix+iy)%3-1)*min(175,(sy-d)*.27)
            options_xy=[(offx,offy),(offx/2,offy/2),(0,0)]
            if not regular:
                options_xy.extend([(210,0),(-210,0),(0,180),(0,-180)])
            for dx,dy in options_xy:
                x,y=cx+dx,cy+dy
                margin=230 if style!='loose' else 335
                padded=rect(a,u,x-w/2-margin,x+w/2+margin,y-d/2-margin,y+d/2+margin)
                box=bounds(padded)
                if any(meets(box,b) and pe.overlap(padded,m) for b,m in barriers):
                    continue
                if not any(pe.inside(padded,c) for c in convex) and not pe.inside(padded,net):
                    continue
                ring=rect(a,u,x-w/2,x+w/2,y-d/2,y+d/2)
                if (iy+ix//2)%2:
                    ring=ring[2:]+ring[:2]
                ring=[[round(t,4) for t in p] for p in ring]
                slot=dict(id=name,use='home',name=f'里宅 {iy+1}-{ix+1}',inner=True,
                          roadId=block['roadIds'][side],polygonCm=ring,frontCm=0,backCm=0,
                          floors=2 if regular else (1,2,2,2,3)[v%5])
                plots.append(slot)
                barriers.append((bounds(ring),ring))
                masks.append(ring)
                break


def entrance(c):
    """从真实入口和朝向取门外落脚点，精修后随建筑移动。"""
    x,y=c['positionCm'][:2]
    theta=math.radians(c['yawDegrees'])
    form=c['cityForm']
    dx,dy,angle=c.get('cityEntranceCm',[form['entryOffsetCm'],-form['depthCm']/2,0])
    s,t=math.sin(theta),math.cos(theta)
    facing=theta+math.radians(angle)
    return (x+dx*t-dy*s+110*math.sin(facing),y+dx*s+dy*t-110*math.cos(facing))


class Clearance:
    """用扫描线计算通行区域。墙体和地界按半巷宽膨胀，拐点也留有足够的空间。"""
    def __init__(self,net,masks,half):
        xs,ys=zip(*net)
        self.step=step=max(40,math.ceil(max(max(xs)-min(xs),max(ys)-min(ys))/700))
        self.x0,self.y0=min(xs)-2*step,min(ys)-2*step
        self.w=math.ceil((max(xs)-self.x0)/step)+3
        self.h=math.ceil((max(ys)-self.y0)/step)+3
        self.free=bytearray(self.w*self.h)
        self.moves=(1,-1,self.w,-self.w)
        self.paint(net,1)
        # 地界是凹多边形时只收缩边线，不取整块的凸包。
        r=half+1
        for shape in [*pe.edges(net),*masks]:
            self.paint(hull((x+i,y+j) for x,y in shape for i in (-r,r) for j in (-r,r)),0)

    def paint(self,poly,value):
        rows=defaultdict(list)
        for (x,y),(u,v) in pe.edges(poly):
            if abs(y-v)<1e-6:
                continue
            start,end=sorted((math.ceil((p-self.y0)/self.step) for p in (y,v)))
            for j in range(max(0,start),min(self.h,end)):
                rows[j].append(x+(u-x)*(self.y0+j*self.step-y)/(v-y))
        for j,xs in rows.items():
            xs.sort()
            for a,b in zip(xs[::2],xs[1::2]):
                lo=max(0,math.ceil((a-self.x0)/self.step))
                hi=min(self.w,math.floor((b-self.x0)/self.step)+1)
                if hi>lo:
                    self.free[j*self.w+lo:j*self.w+hi]=bytes([value])*(hi-lo)

    def xy(self,k):
        return self.x0+(k%self.w)*self.step,self.y0+(k//self.w)*self.step

    def near(self,p):
        x,y=p
        i,j=round((x-self.x0)/self.step),round((y-self.y0)/self.step)
        cells=(v*self.w+u for u in range(max(i-2,1),min(i+3,self.w-1))
               for v in range(max(j-2,1),min(j+3,self.h-1)))
        k=min((k for k in cells if self.free[k]),key=lambda k:math.dist(self.xy(k),p),default=None)
        return k if k is not None and math.dist(self.xy(k),p)<=min(85,1.65*self.step) else None

    def region(self,doors):
        # 完整保护手绘用地，即使其阻断了通道也不穿楼补线。
        seen=bytearray(len(self.free))
        best=set()
        for k in doors:
            if k is None or seen[k]:
                continue
            q=deque([k])
            seen[k]=1
            cells={k}
            while q:
                t=q.popleft()
                for d in self.moves:
                    n=t+d
                    if self.free[n] and not seen[n]:
                        cells.add(n)
                        seen[n]=1
                        q.append(n)
            if sum(c in cells for c in doors)>sum(c in best for c in doors):
                best=cells
        return best

    def join(self,terminals):
        """从外街接入，逐个将入口接到最近已有巷段，优先少转弯的走法。"""
        tree={terminals[0]}
        segments=[]
        for start in terminals[1:]:
            if start in tree:
                continue
            parent={start:None}
            q=deque([start])
            while q:
                t=q.popleft()
                if t in tree:
                    break
                delta=t-parent[t] if parent[t] is not None else 0
                for d in ((delta,)+self.moves if delta else self.moves):
                    n=t+d
                    if self.free[n] and n not in parent:
                        parent[n]=t
                        q.append(n)
            else:
                continue
            first=t
            delta=parent[t]-t
            while parent[t] is not None:
                n=parent[t]
                if n-t!=delta:
                    segments.append((self.xy(first),self.xy(t)))
                    first,delta=t,n-t
                tree.add(n)
                t=n
            segments.append((self.xy(first),self.xy(t)))
        return segments


def paving(lines,half):
    """按横带合并交叉口，同一片地面只装配一次。"""
    boxes=[(min(a,c)-half,max(a,c)+half,min(b,d)-half,max(b,d)+half) for (a,b),(c,d) in lines]
    ys=sorted({y for box in boxes for y in box[2:]})
    spans={}
    for lo,hi in zip(ys,ys[1:]):
        intervals=[]
        for x,v in sorted((x,v) for x,v,a,b in boxes if a<=lo and b>=hi):
            if intervals and intervals[-1][1]>=x:
                intervals[-1]=(intervals[-1][0],max(v,intervals[-1][1]))
            else:
                intervals.append((x,v))
        for k in list(spans):
            if k not in intervals:
                yield *k,spans.pop(k),lo
        for k in intervals:
            spans.setdefault(k,lo)
    for k,y in spans.items():
        yield *k,y,ys[-1]


def connect(rules,blocks,lots,occupied,spaces,roads,nodes,components,lanes,emit):
    from street_curve import bounds,meets
    from block_planning import direction,hit,poly
    houses={c['cityLotId']:c for c in components if c.get('cityLotId') and c.get('cityForm')}
    networks={}
    for block in blocks:
        key,z,net=block['id'],block['zCm'],block['polygonCm']
        plan=rules.get('blockPlans',{}).get(key,{})
        inner=[s['id'] for s in plan.get('plots',[]) if s.get('inner') and s['id'] in houses]
        if not inner:
            continue
        a,u,local,world=frame(block)
        half=90
        masks=[m for lo,hi,m,_,_ in occupied if lo<z+300 and hi>z-1]
        masks.extend(s['polygonCm'] for s in spaces if s['zCm']==z)
        masks.extend(poly(l) for l in lots if l.get('edited') and l['positionCm'][2]==z)
        masks.extend(plan.get('vacant',{}).values())
        masks.extend(m for h,m,_ in pe.barriers(roads,nodes) if h==z)
        box=bounds(net)
        masks=[m for m in masks if meets(bounds(m),box)]
        grid=Clearance(list(map(local,net)),[list(map(local,m)) for m in masks],half)
        doors={k:grid.near(local(entrance(houses[k]))) for k in inner}
        cells=grid.region(list(doors.values()))
        exits={}
        mouths=[l for l in lanes if l['blockId']==key]
        for lane in mouths:
            p,q=lane['polygonCm'][2:]
            k=grid.near(local([(x+y)/2 for x,y in zip(p,q)]))
            if k in cells:
                exits[lane['id']]=k
        # 连续外墙之间有宽空地或错位缝隙时，按实际可达的临街净空补出入口。
        if cells and len(exits)<3:
            for i,(p,q) in enumerate(block['fronts']):
                if len(exits)>=3:
                    break
                length=math.dist(p,q)
                if length<320:
                    continue
                v=direction(p,q)
                for x in sorted(range(150,int(length-150),80),key=lambda x:abs(x-length/2)):
                    pt=rect(p,v,x,x,190,190)[0]
                    k=grid.near(local(pt))
                    if k not in cells or any(math.dist(grid.xy(k),grid.xy(t))<2000 for t in exits.values()):
                        continue
                    r=rect(p,v,x-120,x+120,0,300)
                    if (not pe.inside(r,net) or any(hit(r,m) for m in masks)
                            or any(hit(r,l['polygonCm']) for l in mouths)):
                        continue
                    name=key+'/opening_'+str(i)
                    center=rect(p,v,x,x,150,150)[0]
                    emit('block/'+name,'walk',[*center,z-10],[240,300,11.5],
                         math.degrees(math.atan2(v[1],v[0])),finish='Patch',subrole='lane')
                    lane=dict(id=name,blockId=key,roadId=block['roadIds'][i],use='lane',name='巷口',
                              polygonCm=[list(t) for t in r],zCm=z,widthCm=240,lengthCm=300,between=[])
                    lanes.append(lane)
                    mouths.append(lane)
                    exits[name]=k
                    break
        served=[k for k,t in doors.items() if exits and t in cells]
        lines=grid.join([*exits.values(),*(doors[k] for k in served)]) if exits else []
        runs=[]
        yaw=math.degrees(math.atan2(u[1],u[0]))
        for i,(x,v,y,t) in enumerate(paving(lines,half)):
            ring=rect(a,u,x,v,y,t)
            runs.append([[round(s,4) for s in p] for p in ring])
            # 与外街巷口衔接处错开半厘米，消除重叠面闪烁。
            emit(f'block/{key}/walk/{i}','walk',[*world((x+v)/2,(y+t)/2),z-10],[v-x,t-y,11],
                 yaw,finish='Patch',subrole='laneLink')
        networks[key]=dict(served=served,unserved=[k for k in inner if k not in served],exits=list(exits),
                           runs=runs,widthCm=half*2,lengthCm=round(sum(math.dist(*s) for s in lines),2))
    return networks