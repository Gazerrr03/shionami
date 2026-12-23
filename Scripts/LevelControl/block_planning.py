"""普通路网的街坊。边界由同层有向边环推导，排布与地块跟随道路规则保存。"""
import hashlib
import json
import math
import re
from collections import defaultdict
from pathlib import Path
import parcel_edit as pe
from street_geometry import cross, sub, dot, rect, pieces
from street_rules import location
from street_curve import bounds, meets


def point(p):
    return tuple(round(v, 4) for v in p[:2])


def direction(a, b):
    n = math.dist(a, b)
    return ((b[0]-a[0])/n, (b[1]-a[1])/n)


def ring_key(sequence):
    # 片区的支巷或对外出口可能切分边路。合并环上同路同向的连续标签，
    # 保留原有道路系统的历史编号和实际分段几何。
    if sequence and all(re.fullmatch(r"d_[a-z0-9]{8}_[hv][0-9]+[+-]", s) for s in sequence):
        merged = [s for i, s in enumerate(sequence) if sequence[i-1] != s]
        if len(merged) >= 3:
            sequence = merged
    text = min('/'.join(sequence[i:]+sequence[:i]) for i in range(len(sequence)))
    return 'b'+hashlib.sha256(text.encode()).hexdigest()[:12]


def faces(roads, nodes):
    """在路口分段。按逆向射线顺时针取下一边，排除外环、悬枝和跨层相交。"""
    graph = defaultdict(dict)
    for r in roads:
        if 'ribbon' in r:
            continue
        cuts = sorted(set([0, *r['junctions'], r['length']]))
        for s, t in zip(cuts, cuts[1:]):
            if t-s < .03:
                continue
            a, b = [(*point(location(r, x, 0)), r['z']) for x in (s,t)]
            graph[a][b] = (r, '+')
            graph[b][a] = (r, '-')
    tips = [a for a in graph if len(graph[a]) == 1]
    while tips:
        a = tips.pop()
        for b in graph.pop(a, {}):
            graph[b].pop(a)
            if len(graph[b]) == 1:
                tips.append(b)
    ordered = {v:sorted(adj, key=lambda w: math.atan2(w[1]-v[1],w[0]-v[0])) for v,adj in graph.items()}
    visited = set()
    found = []
    for start in sorted(graph):
        for first in ordered[start]:
            a, b = start, first
            loop, labels, widths = [], [], []
            while (a,b) not in visited:
                visited.add((a,b))
                road, sign = graph[a][b]
                labels.append(road['id']+sign)
                widths.append(road['edge'])
                loop.append(a[:2])
                a,b = b,ordered[b][ordered[b].index(a)-1]
            if len(loop)<3 or pe.signed(loop)<=0 or len(set(loop))!=len(loop):
                continue
            # 路边平行线相交。用真实路口圆角替换尖角，保留其余直边作为临街线。
            offsets = []
            for (v,w),width in zip(pe.edges(loop),widths):
                u = direction(v,w)
                offsets.append(((v[0]-width*u[1],v[1]+width*u[0]),u))
            net, spans = [], []
            for i,(p,u) in enumerate(offsets):
                q,v = offsets[i-1]
                det = cross(u,v)
                t = cross(sub(q,p),v)/det if abs(det)>1e-7 else 0
                x = point((p[0]+u[0]*t,p[1]+u[1]*t))
                arc = next((c['arcCm'] for n in nodes if n['point'][2]==start[2]
                            for c in n['corners'] if c['radiusCm']>0 and math.dist(c['apexCm'][:2],x)<.02), None)
                row = [point(k) for k in reversed(arc)] if arc else [x]
                net.extend(row)
                spans.append((row[0],row[-1]))
            edges = [[v[1],spans[(i+1)%len(spans)][0]] for i,v in enumerate(spans)]
            # 端点来自不同路口的四位小数投影，归并旋转后同一直线上的微小误差。
            net = pe.clean(net,.0005)
            if len(net)<3 or pe.signed(net)<1 or not pe.simple(net):
                continue
            if any(dot(sub(b,a),u)<-.02 for (a,b),(_,u) in zip(edges,offsets)):
                continue
            found.append(dict(id=ring_key(labels),polygonCm=net,fronts=edges,zCm=start[2],
                roadIds=[s[:-1] for s in labels],areaM2=round(pe.signed(net)/10000,2)))
    return sorted(found,key=lambda b:b['id'])


def poly(lot):
    if lot.get('polygonCm'):
        return lot['polygonCm']
    a=math.radians(lot['yawDegrees'])
    w,d=lot['sizeCm'][:2]
    return rect(lot['positionCm'],(math.cos(a),math.sin(a)),-w/2,w/2,-d/2,d/2)


def hit(a,b):
    return meets(bounds(a),bounds(b)) and any(pe.overlap(p,q) for p in pe.parts(a) for q in pe.parts(b))


def lot_row(key,slot,z):
    parcel=slot['polygonCm']
    ring=slot.get('padCm',parcel)
    if 'padCm' in slot and (len(ring)!=4 or not pe.inside(ring,parcel)):
        raise ValueError('转角建筑底板超出地界')
    a,b,_,d=ring
    u=direction(a,b)
    w,t=math.dist(a,b),math.dist(a,d)
    x,y=[(i+j)/2 for i,j in zip(a,ring[2])]
    gap=slot.get('sideCm',0)
    front=slot.get('frontCm',100)
    back=slot.get('backCm',100)
    return dict(id=slot['id'],blockId=key,blockUse=slot['use'],buildable=True,
        positionCm=[x,y,z],sizeCm=[w,t,1],yawDegrees=math.degrees(math.atan2(u[1],u[0])),
        roadId=slot['roadId'],side='block',polygonCm=parcel,frontageIndices=[0,1],frontageCm=math.dist(*parcel[:2]),
        areaM2=round(pe.signed(parcel)/10000,2),buildFrontageIndices=[0,1],
        buildPolygonCm=[point(v) for v in rect(a,u,gap,w-gap,front,t-back)])


def park_trees(name,ring,z):
    """复用构件库原尺寸的行道树和树池。沿最长边排布，两条中轴留给人行。"""
    root=Path(__file__).resolve().parents[2]
    entry=root/'Content/LevelControl/BuildLibrary/city/tree.json'
    if not entry.is_file() or not (root/'Content/AI_layout/City/SM_City_Tree.uasset').is_file():
        return
    tree=json.loads(entry.read_text(encoding='utf-8-sig'))['components'][0]
    a,b=max(pe.edges(ring),key=lambda e:math.dist(*e))
    u=direction(a,b)
    v=(-u[1],u[0])
    def positions(axis):
        xs=[dot(sub(p,a),axis) for p in ring]
        mid=(max(xs)+min(xs))/2
        count=min(8,int((max(xs)-min(xs))/520))
        return [mid+520*(i-(count-1)/2) for i in range(count) if abs(i-(count-1)/2)>.4]
    for i,x in enumerate(positions(u)):
        for j,y in enumerate(positions(v)):
            if not pe.inside(rect(a,u,x-165,x+165,y-165,y+165),ring):
                continue
            pos=[round(a[k]+u[k]*x+v[k]*y,4) for k in (0,1)]
            yield dict(tree,id=f'street/block/{name}/tree/{i}/{j}',positionCm=[*pos,z],
                       generatedBy='street',role='fixture',streetPart='parkTree',
                       yawDegrees=round(math.degrees(math.atan2(u[1],u[0])),4))


def building_gaps(rules,blocks,lots,occupied,spaces,roads,nodes,emit):
    """建楼后从相邻楼的实际占地求通路。它没有地块，也不参与楼栋选址。"""
    found=[]
    for block in blocks:
        key,z,net=block['id'],block['zCm'],block['polygonCm']
        plan=rules.get('blockPlans',{}).get(key)
        if not plan:
            continue
        owned={p['id'] for p in plan['plots'] if not p.get('inner') and p['use'] in ('shop','home','library')}
        masks=[s['polygonCm'] for s in spaces if s['zCm']==z]
        masks.extend(poly(l) for l in lots if l.get('edited') and l['positionCm'][2]==z)
        masks.extend(plan.get('vacant',{}).values())
        masks.extend(m for h,m,_ in pe.barriers(roads,nodes) if h==z and meets(bounds(m),bounds(net)))
        buildings=defaultdict(list)
        for lo,hi,shape,cid,owner in occupied:
            if lo>=z+300 or hi<=z-1 or not meets(bounds(shape),bounds(net)):
                continue
            masks.append(shape)
            if owner in owned:
                buildings[owner].extend(shape)
        if len(buildings)<2:
            continue
        for index,(a,b) in enumerate(block['fronts']):
            length=math.dist(a,b)
            if length<180:
                continue
            u=direction(a,b)
            # 每条街边分别沿面宽和进深投影。围合转角另一侧的楼也可构成巷壁。
            projected=[]
            for owner,shape in buildings.items():
                xx=[dot(u,sub(v,a)) for v in shape]
                yy=[cross(u,sub(v,a)) for v in shape]
                if min(yy)<-.1 or max(xx)<0 or min(xx)>length:
                    continue
                projected.append((min(xx),max(xx),min(yy),max(yy),owner))
            # 以连续外墙作为巷壁。同一面墙背后从两栋变一栋，巷道仍在原处。
            projected.sort(key=lambda r:r[2])
            def wall_end(base,side):
                reach=base[3]
                for wall in projected:
                    if wall[2]>reach+.02:
                        break
                    if abs(wall[side]-base[side])<.02:
                        reach=max(reach,wall[3])
                return reach
            row=sorted(q for q in projected if q[2]<=650)
            for left,right in zip(row,row[1:]):
                lo,hi=left[1],right[0]
                clear=hi-lo
                end=min(wall_end(left,1),wall_end(right,0))
                overlap=end-max(left[2],right[2])
                # 狭缝、大片空地和仅在角点相遇的两栋不构成巷道。
                if lo<-.02 or hi>length+.02 or clear<180-.02 or overlap<max(280,clear*1.2):
                    continue
                ring=[list(point(v)) for v in rect(a,u,lo,hi,0,end)]
                if not pe.inside(ring,net) or any(hit(ring,m) for m in masks):
                    continue
                signature=','.join(str(round(k)) for p in ring[:2] for k in p)
                name=key+'/gap_'+hashlib.sha256(signature.encode()).hexdigest()[:10]
                masks.append(ring)
                center=[(x+y)/2 for x,y in zip(ring[0],ring[2])]
                # 比地坪高 1.5 cm，沿街入口与楼后开敞空间相通。
                emit('block/'+name,'walk',[*center,z-10],[clear,end,11.5],
                     math.degrees(math.atan2(u[1],u[0])),finish='Patch',subrole='lane')
                found.append(dict(id=name,blockId=key,roadId=block['roadIds'][index],use='lane',
                                  name='内巷',polygonCm=ring,zCm=z,widthCm=round(clear,2),
                                  lengthCm=round(end,2),between=[left[4],right[4]]))
    return found


def resolve(rules,blocks,lots,occupied,roads,nodes,emit,output):
    """只接管选中的街坊。手工地、已有楼及公共空间都是保留区。"""
    plans=rules.get('blockPlans',{})
    if not isinstance(plans,dict) or len(plans)>48:
        raise ValueError('街坊排楼无效')
    spaces=[]
    existing={b['id']:b for b in blocks}
    bound={k for *_,k in occupied if k}
    for key,plan in plans.items():
        if key not in existing:
            raise ValueError('改路影响已规划街坊，请保留原围合边界或先撤销排楼 '+key)
        block=existing[key]
        net,z=block['polygonCm'],block['zCm']
        if not isinstance(plan,dict) or plan.get('version')!=1 or not isinstance(plan.get('plots'),list) or len(plan['plots'])>160:
            raise ValueError('街坊排楼版本或地块数量无效')
        lots=[l for l in lots if l.get('edited') or l.get('id') in bound or
              l['positionCm'][2]!=z or not hit(poly(l),net)]
        masks=[(poly(l),l['id']) for l in lots if l['positionCm'][2]==z and meets(bounds(net),bounds(poly(l)))]
        masks.extend((mask,'道路 '+name) for h,mask,name in pe.barriers(roads,nodes)
                     if h==z and meets(bounds(net),bounds(mask)))
        for s in rules.get('spaces',[]):
            import urban_spaces
            row=urban_spaces.describe(s)
            if row['zCm']==z:
                masks.append((row['polygonCm'],row['name']))
        ids=set()
        for slot in plan['plots']:
            name=slot['id']
            if not isinstance(name,str) or not name.startswith(key+'/') or name in ids or len(name)>60:
                raise ValueError('街坊地块编号无效')
            ids.add(name)
            ring=pe.read_polygon(slot['polygonCm'])
            if (len(ring)!=4 and slot["use"]!="park" and "padCm" not in slot or not pe.simple(ring) or pe.signed(ring)<1 or
                    not all(pe.inside(part,net) for part in pe.parts(ring))):
                raise ValueError(name+' 超出街坊净用地')
            for shape,source in masks:
                if hit(shape,ring):
                    raise ValueError(name+' 与 '+source+' 冲突')
            for lo,hi,mask,cid,owner in occupied:
                if owner!=name and lo<z+400 and hi>z-1 and hit(ring,mask):
                    raise ValueError(name+' 压占已有建筑 '+cid)
            masks.append((ring,name))
            if slot['use'] in ('lane','park','court'):
                spaces.append(dict(id=name,kind=slot['use'],name=slot['name'],polygonCm=ring,zCm=z,
                                  areaM2=round(pe.signed(ring)/10000,2),neighbors=[],frontLotIds=[]))
                a,b=max(pe.edges(ring),key=lambda e:math.dist(*e))
                if slot['use']=='park':
                    output.extend(park_trees(name,ring,z))
                for n,part in enumerate(pe.parts(ring)):
                    for j,(center,w,d,yaw,wedge,narrow) in enumerate(pieces(part,a,direction(a,b))):
                        emit(f'block/{name}/{n}/{j}','walk',[*center,z-20],[w,d,19.4 if narrow else 20],yaw,
                             wedge=wedge,subrole=slot['use'])
            elif slot['use'] in ('shop','home','library'):
                lot=lot_row(key,slot,z)
                if not pe.inside(lot['buildPolygonCm'],ring) or min(map(lambda e:math.dist(*e),pe.edges(lot['buildPolygonCm'])))<499.99:
                    raise ValueError(name+' 退距后无法建楼')
                lots.append(lot)
            else:
                raise ValueError('未知街坊用途')
    return lots,spaces


def corner_lot(net,masks,a,u,start,end,depth,first,last):
    """与单地块共用避让和内接底板算法。外侧保留道路圆角，内侧按构件模数收口。"""
    from street_geometry import cut
    from street_lots import trim,build_pad,area
    base=rect(a,u,start-depth if first else start,end+depth if last else end,0,depth)
    anchor=(a[0]+u[0]*(start+end)/2-30*u[1],a[1]+u[1]*(start+end)/2+30*u[0])
    for piece in sorted((cut(base,p)[0] for p in pe.parts(net)),key=area,reverse=True):
        if len(piece)<3:
            continue
        for mask in masks:
            if not piece:
                break
            if not meets(bounds(piece),bounds(mask)):
                continue
            for q in pe.parts(mask):
                piece=trim(piece,q,anchor)
                if not piece:
                    break
        if len(piece)<3:
            continue
        piece=pe.clean(piece)
        local=[(dot(sub(p,a),u),cross(u,sub(p,a))) for p in piece]
        local=[(x,0 if abs(y)<.02 else y) for x,y in local]
        edge=next((i for i,(p,q) in enumerate(pe.edges(local)) if p[1]==q[1]==0 and q[0]-p[0]>590),None)
        if edge is None:
            continue
        pad=build_pad(local,600)
        if not pad:
            continue
        left,right,d=pad
        span=math.floor((right-left+.01)/200)*200
        if d<880 or span<600:
            continue
        x=max(left,min((start+end-span)/2,right-span))
        body=[list(point(p)) for p in rect(a,u,x,x+span,0,d)]
        parcel=piece[edge:]+piece[:edge]
        if pe.inside(body,parcel) and pe.inside(parcel,net) and not any(hit(parcel,m) for m in masks):
            return parcel,body


def suggest(draft, rules, key, o):
    """先标定手工范围和通路，再比选重要用地。重排只替换本街坊尚未手改的房屋。"""
    import street_network as sn
    import urban_spaces
    import live_layout as ll
    import site_terrain
    roads,nodes,_=sn.layout(rules)
    block=next((b for b in faces(roads,nodes) if b['id']==key),None)
    if not block:
        raise ValueError('请选择当前道路围出的街坊。断头路与高架不会围出新地块。')
    plans=rules.setdefault('blockPlans',{})
    before=draft.get('street') or {}
    previous=before.get('blockPlans',{}).get(key,{})
    items=draft['objects']
    z,net=block['zCm'],block['polygonCm']
    if o.get('layout') not in ('mixed','row','loose','stagger','park','library'):
        raise ValueError('请选择排布')
    depth=ll.number(o.get('depth',1400),'进深',900,3000)
    width=ll.number(o.get('width',1200),'面宽',800,2400)
    width=round(width/200)*200
    rhythm=o.get('rhythm','stagger')
    if rhythm not in ('regular','stagger','varied'):
        raise ValueError('请选择统一、错落或宽窄交替')
    loose=o['layout']=='loose'
    plots,pending=[],[]
    protected=set()
    released=set()
    oldslots={s['id']:s for s in previous.get('plots',[])}
    # 删除的是一片地界。分合地或改变开间之后，新楼可能换了编号。
    vacant=dict(previous.get('vacant',{}))
    for name,s in oldslots.items():
        if s['use'] in ('shop','home','library') and 'house/'+name not in items:
            vacant[name]=s['polygonCm']
    gone=set(previous.get('removed',[]))|set(vacant)
    # 已写入的公园、前场、内巷和手调楼保持地界；用户直接改动用途时才允许重选址。
    locked={i for c in items.values() if (c.get('locked') or c.get('blockHouse',{}).get('manualRoof'))
            for i in c.get('roofMesh',{}).get('members',[])}
    for name,s in oldslots.items():
        if name in gone:
            continue
        cid='house/'+name
        c=items.get(cid)
        fixed=cid in locked or s.get('manual') or (c and (c.get('locked') or c.get('blockHouse',{}).get('manual') or c.get('cityPlan')
                  or len(c.get('roofGroup',[]))>1))
        if s['use']=='lane':
            fixed=True  # 已保存的旧版巷道仍按原地界保护。
        elif s['use'] in ('park','library'):
            use=s['use']
            last=previous.get('options',{})
            fixed = fixed or o.get(use+'Lock') and last.get(use+'Lock')
        if fixed:
            plots.append(s)
            protected.add(name)
        elif c and c.get('blockHouse',{}).get('block')==key:
            released.add(cid)
    fixed_items=[c for c in items.values() if c['id'] not in released and not c.get('generatedBy')]
    masks=[m for lo,hi,m,_,_ in sn.occupied_masks(fixed_items,urban_spaces.EXTRA_SOLIDS) if lo<z+400 and hi>z-1 and meets(bounds(m),bounds(net))]
    masks.extend(m for h,m,_ in pe.barriers(roads,nodes) if h==z and meets(bounds(m),bounds(net)))
    for sp in rules.get('spaces',[]):
        row=urban_spaces.describe(sp)
        if row['zCm']==z:
            masks.extend(pe.parts(row['polygonCm']))
    for l in draft.get('streetReview',{}).get('lots',[]):
        if l.get('edited') and l['positionCm'][2]==z:
            masks.extend(pe.parts(poly(l)))
    masks.extend(s['polygonCm'] for s in plots)
    masks.extend(vacant.values())
    sides=[]
    for i,(a,b) in enumerate(block['fronts']):
        if math.dist(a,b)>=700:
            sides.append((i,a,direction(a,b),math.dist(a,b)))
    sides.sort(key=lambda row:-row[-1])
    def valid(r):
        return pe.inside(r,net) and not any(pe.overlap(r,m) for m in masks)
    def reserve(name,use,caption,side,r,**kwargs):
        slot=dict(id=key+'/'+name,use=use,name=caption,roadId=block['roadIds'][side],
                  polygonCm=[list(point(v)) for v in r],**kwargs)
        plots.append(slot)
        masks.append(r)
        return slot
    # 可手动点取临街位置。入口与前场共用净地，避免沿街分地切断通路。
    uses=[('library','图书馆',2200,2200),('park','公园',2000,2000)]
    uses.sort(key=lambda row:not o.get(row[0]+'Lock'))
    for use,caption,w,d in uses:
        if any(s['use']==use for s in plots):
            continue
        whole=o['layout']==use
        if not (whole or o.get(use+'Lock') or (o['layout']=='mixed' and o.get(use,True))):
            continue
        if whole and use=='park':
            conflicts=[m for m in masks if hit(net,m)]
            if conflicts:
                pending.append('公园 · 净地内存在受保护的地界或占用')
            else:
                reserve('park','park','公园',0,net,reason='保留完整街坊边界，沿步道开放')
            continue
        candidates=[]
        target=o.get(use+'Move')
        if target is not None:
            if not isinstance(target,list) or len(target)!=2:
                raise ValueError('选址坐标无效')
            target=[ll.number(k,'选址',-1e6,1e6) for k in target]
        for i,a,u,length in sides:
            if whole:
                reach=max(cross(u,sub(v,a)) for v in net)
                w0=length-20
                d0=reach-20
                if use=='library':
                    w0=min(5000,math.floor(w0*.72/200)*200)
                    d0=min(d0*.64,4200)
            else:
                w0,d0=w,d
            if w0<min(w,800) or d0<min(d,900) or length<w0:
                continue
            span=length-w0
            positions=[span/2,span*.25,span*.75] if whole else [0,span,span/2,span*.25,span*.75]
            if target:
                positions.insert(0,max(0,min(span,dot(sub(target,a),u)-w0/2)))
            for at in positions:
                r=rect(a,u,at,at+w0,0,d0)
                if not valid(r):
                    continue
                center=[(x+y)/2 for x,y in zip(r[0],r[2])]
                score=-math.dist(center,target) if target else (
                    length*.25+abs(at-span/2)+(100 if use=='park' and plots and i!=sides[0][0] else 0))
                candidates.append((score,i,r))
        if not candidates:
            pending.append(caption+' · 临街净地或入口空间不足')
            continue
        score,i,r=max(candidates,key=lambda v:v[0])
        if key+'/'+use in gone:
            pending.append(caption+' · 原建筑已手动移除')
            continue
        reserve(use,use,caption,i,r,frontCm=600 if use=='library' else 0,backCm=100,
                sideCm=90 if use=='library' and math.dist(r[0],r[1])>=1199.99 else 0,
                reason='已指定位置，入口朝向公共步道' if target else
                {'library':'临街面充足，预留 6 米入口前场','park':'连续绿地，直接连接步道'}[use])
    if o['layout'] not in ('park','library'):
        gap=100 if loose and width<1200 else 200 if loose else 0
        stagger=o['layout']=='stagger'
        for order,(i,a,u,length) in enumerate(sides):
            n=int((length+.01)//width)
            if n==0:
                continue
            varied=rhythm=='varied' and 800<width<2400 and o['layout']!='row'
            widths=[width+(200 if j%2 else -200) if varied and j<n-n%2 else width for j in range(n)]
            start=(length-sum(widths))/2
            for j in range(n):
                if len(plots)>=72:
                    break
                name=f's{i}_{j}'
                at=start+sum(widths[:j])
                front=widths[j]
                reach=max(900,min(3000,depth+(j%3-1)*100)) if stagger or (rhythm!='regular' and o['layout']=='mixed') else depth
                if key+'/'+name in protected|gone:
                    continue
                r=rect(a,u,at,at+front,0,reach)
                extra={}
                if stagger:
                    # 转角顺着路缘、邻街后界和已有地块收边，直段才保持目标开间。
                    if j in (0,n-1) or not valid(r):
                        corner=corner_lot(net,masks,a,u,at,at+front,reach,j==0,j==n-1)
                        if not corner:
                            continue
                        r,pad=corner
                        extra=dict(adaptive=True,padCm=pad)
                elif not valid(r):
                    continue
                use='shop' if order%2==0 else 'home'
                title='商铺' if use=='shop' else '住宅'
                reserve(name,use,title+' '+str(i+1)+'-'+str(j+1),i,r,
                        sideCm=90 if extra and len(r)>6 and math.dist(*extra['padCm'][:2])>=1199.9 else min(gap,(front-600)/2),
                        frontCm=(60,185,110,260)[(j+i)%4] if stagger else 100,
                        backCm=100, floors=2,**extra)
        import block_infill
        block_infill.grow(block,o,plots,masks,protected,gone)
    if not plots and not pending:
        pending.append('未找到可建位置，请减小面宽或进深')
    # 由一个草案版本派生，不叠加先前拖动的中间帧。
    options={k:v for k,v in o.items() if k not in ('evolving','phase') and not k.startswith('lane')}
    plans[key]=dict(version=1,options=options,plots=plots,removed=sorted(gone),vacant=vacant,pending=pending)
    trial=site_terrain.solve(rules,fixed_items,draft.get('terrain'),overlay=True)
    targets=[l for l in trial['lots'] if l.get('blockId')==key and l['id'] not in protected]
    return dict(street=rules,block=block,targets=targets,protected=sorted(protected),
                replace=sorted(released),pending=pending)


def preview(draft,request):
    """试算与落草案使用同一事务，不写文件，不向关卡发送命令。"""
    import draft_workspace
    if request.get('draftId')!=draft['draftId'] or request.get('revision')!=draft['revision']:
        raise ValueError('草案版本已变，请重新选择街坊')
    key=request['blockId']
    if request.get('action')=='plan':
        return suggest(draft,request['street'],key,request['options'])
    rules=request['street']
    ids={'house/'+s['id'] for s in rules['blockPlans'][key]['plots'] if s['use'] in ('shop','library','home')}
    if any(c['id'] not in ids or c['id']!='house/'+c.get('cityLotId','') or c.get('blockHouse',{}).get('block')!=key
           for c in request['put']) or any(draft['objects'][i].get('blockHouse',{}).get('block')!=key for i in request['remove']):
        raise ValueError('试排越出当前街坊')
    changes,skipped,notes=hold_groups(draft,request,key)
    delta=draft_workspace.edit(draft,dict(changes,action='patch',opId='trial-block-'+str(draft['revision'])))
    for w in draft['streetReview'].get('lotWarnings',[]):
        if w['id'] in ids:
            raise ValueError(w['reason']+' · '+w['id'])
    return dict(put=delta['put'],remove=delta['remove'],review=draft['streetReview'],
                accepted=changes['put'],deletes=changes['remove'],street=changes['street'],
                skipped=sorted(skipped),missing=notes)


def hold_groups(draft,request,key):
    """按新旧共顶与新旧用地的交集扩展依赖；缺件、锁定与越界只挡住相关分组。"""
    import block_roof
    import kit_facade
    import copy
    before=draft['objects']
    incoming={c['id']:c for c in request['put']}
    after={k:v for k,v in before.items() if k not in request['remove']}
    after.update(incoming)
    plan=request['street']['blockPlans'][key]
    old=(draft.get('street') or {}).get('blockPlans',{}).get(key,{}).get('plots',[])
    original={s['id']:s for s in old}
    proposed={s['id']:s for s in plan['plots']}
    avoid=set()
    warnings=[]
    links=defaultdict(set)
    def link(a,b):
        links[a].add(b)
        links[b].add(a)
    for cid,c in incoming.items():
        try:
            _,missing=kit_facade.street_front(c)
        except (OSError,ValueError) as exc:
            missing=[str(exc)]
        if missing:
            avoid.add(c['cityLotId'])
            warnings.append(c['editorLabel']+' 缺件 · '+missing[0])
    for c in before.values():
        if c.get('blockHouse',{}).get('block')==key:
            for v in c.get('roofMesh',{}).get('members',[]):
                if v in before:
                    link(c['cityLotId'],before[v].get('cityLotId'))
    pitched=[c for c in after.values() if c.get('pitchRoof')]
    locked_group={k for c in before.values() if c.get('locked') or c.get('blockHouse',{}).get('manualRoof')
                  for k in c.get('roofMesh',{}).get('members',[])}
    for i,c in enumerate(pitched):
        members=block_roof.membership(c)
        if not members:
            continue
        for v in pitched[:i]:
            if members!=block_roof.membership(v):
                continue
            if key not in (c.get('blockHouse',{}).get('block'),v.get('blockHouse',{}).get('block')):
                continue
            if abs(block_roof.eave(c)-block_roof.eave(v))>=.01:
                continue
            a,b=c.get('cityLotId'),v.get('cityLotId')
            if not any(block_roof.connected([block_roof.transform(k,c) for k in r[0]],
                    [block_roof.transform(k,v) for k in s[0]]) for r in block_roof.roof_rings(c) for s in block_roof.roof_rings(v)):
                continue
            link(a,b)
            if c['pitchRoof']!=v['pitchRoof'] and (c['id'] in incoming or v['id'] in incoming):
                avoid.update(k for k in (a,b) if k in proposed)
                warnings.append(c['editorLabel']+' 与 '+v['editorLabel']+' 共顶参数不一致，保留原组')
            for frozen,other in ((c,v),(v,c)):
                if (frozen['id'] in locked_group or frozen.get('locked') or frozen.get('blockHouse',{}).get('manualRoof')
                        or frozen.get('blockHouse',{}).get('block')!=key):
                    if other['id'] not in before.get(frozen['id'],{}).get('roofMesh',{}).get('members',[]):
                        avoid.add(other['cityLotId'])
                        warnings.append(other['editorLabel']+' 的共顶会影响锁定或范围外楼栋')
    if not avoid:
        return request,avoid,warnings
    for a,x in original.items():
        for b,y in proposed.items():
            if hit(x['polygonCm'],y['polygonCm']):
                link(a,b)
    todo=list(avoid)
    while todo:
        for linked in links[todo.pop()]-avoid:
            avoid.add(linked)
            todo.append(linked)
    avoid.discard(None)
    rules=copy.deepcopy(request['street'])
    p=rules['blockPlans'][key]
    p['plots']=[s for s in plan['plots'] if s['id'] not in avoid]+[s for s in old if s['id'] in avoid]
    changes=dict(request,street=rules,put=[c for c in incoming.values() if c['cityLotId'] not in avoid],
                 remove=[i for i in request['remove'] if before[i].get('cityLotId') not in avoid])
    return changes,avoid,warnings
