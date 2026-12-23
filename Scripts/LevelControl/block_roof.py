"""同高楼顶的共边分组、等坡内偏和三角坡面。输入及输出均以厘米计。"""
import math
import json
from collections import defaultdict
import parcel_edit as pe
from street_geometry import sub, cross, dot, turn, split

EPS = .01


def transform(p, c, inverse=False):
    x,y = c['positionCm'][:2]
    a=math.radians(c.get('yawDegrees',0))
    u,v=math.cos(a),math.sin(a)
    if inverse:
        i,j=p[0]-x,p[1]-y
        return [round(u*i+v*j,4),round(u*j-v*i,4)]
    return [round(x+p[0]*u-p[1]*v,4),round(y+p[1]*u+p[0]*v,4)]


def plane(k,p):
    return k[0]*p[0]+k[1]*p[1]+k[2]


def clip(poly,a,b):
    """凸多边形在 a <= b 的部分。"""
    d=tuple(x-y for x,y in zip(a,b))
    out=[]
    for p,q in pe.edges(poly):
        x,y=plane(d,p),plane(d,q)
        if x<=1e-7:
            out.append(p)
        if min(x,y) < -1e-7 and max(x,y)>1e-7:
            out.append(tuple(i+(j-i)*x/(x-y) for i,j in zip(p,q)))
    return out if len(out)>2 and pe.signed(out)>.001 else []


def surface(rings, limit, slope):
    """凸面取各条檐边坡面的下包络。直角凹角和天井用矩形分区的平行内偏。"""
    cap=(0,0,limit)
    def lowest(poly,planes):
        options=list(dict.fromkeys([*planes,cap]))
        for p in options:
            face=poly
            for q in options:
                if p!=q:
                    face=clip(face,p,q)
                    if not face:
                        break
            if face:
                pts=[[*v,max(0,plane(p,v))*slope] for v in pe.clean(face)]
                for i in range(1,len(pts)-1):
                    if turn(pts[0],pts[i],pts[i+1])>.02:
                        yield [pts[0],pts[i],pts[i+1]]
    ring=rings[0]
    if len(rings)==1 and all(turn(ring[i-1],v,ring[(i+1)%len(ring)])>=-EPS for i,v in enumerate(ring)):
        planes=[]
        for a,b in pe.edges(ring):
            x,y=sub(b,a)
            n=math.hypot(x,y)
            planes.append((-y/n,x/n,(a[0]*y-a[1]*x)/n))
        yield from lowest(ring,planes)
        return
    edges=[e for r in rings for e in pe.edges(r)]
    if any(min(abs(a[0]-b[0]),abs(a[1]-b[1]))>EPS for a,b in edges):
        raise ValueError('非直角凹形屋面需要划分屋面分区，已保留目标造型')
    xs,ys=[sorted({round(p[k],2) for r in rings for p in r}) for k in (0,1)]
    if len(xs)*len(ys)>1024:
        raise ValueError('屋面边线过密，请分区')
    for x,X in zip(xs,xs[1:]):
        for y,Y in zip(ys,ys[1:]):
            mid=((x+X)/2,(y+Y)/2)
            if sum(1 for a,b in edges if (a[1]>mid[1])!=(b[1]>mid[1]) and a[0]>mid[0])%2==0:
                continue
            cells=[([(x,y),(X,y),(X,Y),(x,Y)],[])]
            # 每条轴向边的等距线在端部折转为 45 度屋谷。每个小区内距离是线性函数。
            for a,b in edges:
                axes=[]
                for k,coord in enumerate(mid):
                    low,high=sorted((a[k],b[k]))
                    if coord<low or coord>high:
                        sign=-1 if coord<low else 1
                        axes.append((sign if not k else 0,sign if k else 0,low if sign<0 else -high))
                next_cells=[]
                for cell,values in cells:
                    for h in axes:
                        part=clip(cell,axes[1-axes.index(h)],h) if len(axes)==2 else cell
                        if part:
                            next_cells.append((part,values+[h]))
                cells=next_cells
            for cell,values in cells:
                yield from lowest(cell,values)


def connected(r,s):
    for a,b in pe.edges(r):
        v=sub(b,a)
        w=math.hypot(*v)
        if w<EPS:
            continue
        for c,d in pe.edges(s):
            if dot(v,sub(d,c))>=0 or max(abs(turn(a,b,c)),abs(turn(a,b,d)))>w*EPS:
                continue
            low,high=sorted(dot(v,sub(p,a))/w for p in (c,d))
            if min(w,high)-max(0,low)>EPS:
                return True
    return False


def roof_rings(c):
    if c.get('cityMassing'):
        for region in c['cityMassing']['tiers'][-1]['regions']:
            yield region['ringsCm']
    elif c.get('cityLotFit',{}).get('survey'):
        yield [c['cityLotFit']['survey']['ring']]
    else:
        yield [c['planFootprintsCm'][0]]


def eave(c):
    return c.get('elevationCm',c['positionCm'][2])+c['sizeCm'][2]-c['cityForm']['parapetCm']


def membership(c):
    """只合并显式选中的楼栋。旧存档已有共顶按原成员读取，复制出来的新楼不继承。"""
    ids=c.get('roofGroup',c.get('roofMesh',{}).get('members',[]))
    if not isinstance(ids,list) or not all(isinstance(k,str) for k in ids):
        raise ValueError('合并屋顶的成员编号无效')
    return tuple(sorted(set(ids))) if len(ids)>1 and c['id'] in ids else ()


def generate(items):
    active=[c for c in items if c.get('pitchRoof') and c['kind']=='city_building'
            and not c.get('cityEnvelope',{}).get('roof') and not c.get('cityDetail',{}).get('mode')=='complete']
    active.sort(key=lambda c:c['id'])
    meshes={}
    for c in active:
        p=c['pitchRoof']
        if not isinstance(p,dict) or not all(type(p.get(k)) in (float,int) and lo<=p[k]<=hi
               for k,lo,hi in [('angle',5,65),('insetCm',10,15000)]):
            raise ValueError('屋面坡度或内偏距离无效')
        cids=c['id']
        meshes[cids]=dict(members=[cids],triangles=[])
    groups=[]
    for c in active:
        for rings in roof_rings(c):
            world=[transform(v,c) for v in rings[0]]
            chosen=membership(c)
            hits=[g for g in groups if chosen and membership(g[0][0])==chosen and abs(eave(g[0][0])-eave(c))<EPS and
                  any(connected(world,v[1]) for v in g)]
            group=[(c,world,rings[1:])]
            for g in hits:
                groups.remove(g)
                group.extend(g)
            groups.append(sorted(group,key=lambda x:x[0]['id']))
    for g in groups:
        owner=g[0][0]
        ids=sorted(set(c['id'] for c,_,_ in g))
        for key in ids:
            meshes[key]['members']=sorted(set(meshes[key]['members']+ids))
        outer=pe.union([r for _,r,_ in g]) if len(g)>1 else g[0][1]
        if not outer:
            raise ValueError('共顶外圈存在重叠或封闭内院，请确认共边和天井边界')
        local=[pe.clean([transform(v,owner,True) for v in outer])]
        # 工作台以毫米/毫度保存楼栋，长排转回局部时，吸收端点的亚毫米误差。
        if len(g)>1:
            ring=local[0]
            for axis in (0,1):
                levels=[]
                for v in sorted(ring,key=lambda p:p[axis]):
                    if not levels or abs(v[axis]-levels[-1])>.12:
                        levels.append(v[axis])
                ring=[tuple(min(levels,key=lambda h:abs(h-x)) if k==axis else x for k,x in enumerate(v)) for v in ring]
            local[0]=pe.clean(ring)
        local += [[transform(transform(v,c),owner,True) for v in ring] for c,_,holes in g for ring in holes]
        if pe.signed(local[0])<0:
            local[0].reverse()
        p=owner['pitchRoof']
        if any(c['pitchRoof']!=p for c,_,_ in g):
            raise ValueError('共顶的坡度和内偏须一致，请在共顶参数中同步调整')
        tris=list(surface(local,p['insetCm'],math.tan(math.radians(p['angle']))))
        area=abs(pe.signed(local[0]))-sum(abs(pe.signed(v)) for v in local[1:])
        if not tris or abs(sum(turn(*t)/2 for t in tris)-area)>max(.3,.0001*area):
            raise ValueError('屋面分区未覆盖完整楼板，请核对角点')
        z=eave(owner)-owner.get('elevationCm',owner['positionCm'][2])
        meshes[owner['id']]['triangles'].extend([[[round(x,4),round(y,4),round(h+z,4)] for x,y,h in t] for t in tris])
    return meshes


def refresh(before,after,changed):
    """独立屋面或手动合并组同一次撤销，手工锁定优先。"""
    if not any(v and (v.get('pitchRoof') or v.get('roofMesh')) for k in changed for v in (before.get(k),after.get(k))):
        return False
    meshes=generate(after.values())
    for key,c in list(after.items()):
        mesh=meshes.get(key)
        if c.get('roofMesh')==mesh:
            continue
        if c.get('locked') or (key not in changed and before.get(key,{}).get('blockHouse',{}).get('manualRoof')):
            raise ValueError('共顶联动影响锁定或手修的楼栋 '+key)
        result=after[key]=dict(c)
        if mesh:
            result['roofMesh']=mesh
            if membership(c) and set(membership(c))!=set(mesh['members']):
                result['roofGroup']=mesh['members'] if len(mesh['members'])>1 else []
        else:
            result.pop('roofMesh',None)
            result.pop('roofGroup',None)
    return True


def slopes(mesh):
    """沿最长边作垂线，得到两个可直接装配的斜置直角三棱柱。"""
    tris=mesh.get('triangles')
    if not isinstance(tris,list) or len(tris)>6000:
        raise ValueError('屋面三角面数量无效')
    for i,t in enumerate(tris):
        if (not isinstance(t,list) or len(t)!=3 or any(not isinstance(p,list) or len(p)!=3 or
                any(type(x) not in (int,float) or not -99990<x<99990 for x in p) for p in t) or turn(*t)<=0):
            raise ValueError('屋面顶点或绕序无效')
        a,b,q=max(((t[j-1],t[j],t[j-2]) for j in range(3)),key=lambda row:math.dist(row[0],row[1]))
        ab=[y-x for x,y in zip(a,b)]
        d=sum((y-x)*v for x,y,v in zip(a,q,ab))/sum(v*v for v in ab)
        foot=[x+v*d for x,v in zip(a,ab)]
        for j,(end,side) in enumerate(((q,a),(b,q))):
            u,v=[[p[k]-foot[k] for k in range(3)] for p in (end,side)]
            w,l=math.hypot(*u),math.hypot(*v)
            if min(w,l)<.1:
                continue
            pitch=math.asin(max(-1,min(1,u[2]/w)))
            yaw=math.atan2(u[1],u[0])
            roll=-math.asin(max(-1,min(1,v[2]/(l*math.cos(pitch)))))
            normal=[(u[(k+1)%3]*v[(k+2)%3]-u[(k+2)%3]*v[(k+1)%3])/(w*l) for k in range(3)]
            center=[foot[k]+(u[k]+v[k])/2-normal[k]*4 for k in range(3)]
            yield [f'pitch/{i}/{j}','roof','wedge',*center,w,l,8,math.degrees(yaw),0,True,math.degrees(pitch),math.degrees(roll)]
