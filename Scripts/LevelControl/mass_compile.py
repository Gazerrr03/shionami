"""把本地文件里的真实截面合并为层组、可复用的楼板片与幕墙轮廓。坐标为本地厘米。"""
import math

from shapely import Polygon, LineString, constrained_delaunay_triangles, get_num_coordinates
from shapely.affinity import translate, rotate, scale
from shapely.ops import unary_union

import mass_plan
from mass_sections import outlines, parts, TOL


def number(value,name,lo,hi):
    if type(value) not in (float,int) or not math.isfinite(value) or not lo<=value<=hi:
        raise ValueError(f'{name}需要是 {lo} 到 {hi} 范围内的数值')
    return float(value)


def simplify(p):
    # 优先保留原顶点，仅去除毫米以下的共线点。过密圆弧按 5 mm 最大弦高二次取样。
    p=p.simplify(.003,preserve_topology=True)
    if any(len(r.coords)>129 for r in (p.exterior,*p.interiors)):
        p=p.simplify(.5,preserve_topology=True)
    if any(len(r.coords)>129 for r in (p.exterior,*p.interiors)):
        raise ValueError('一个体块轮廓超过 128 个顶点，请简化边线或分段建模')
    if not p.is_valid or p.is_empty or p.area<100:
        raise ValueError('截面有自交或不足 100 平方厘米的碎片，请清理重叠边和极小体块')
    return p


def convex(poly):
    """约束三角剖分保留中庭，按共享边从长到短合并凸片，减少模块数。"""
    if not poly.interiors and poly.equals(poly.convex_hull):
        return [poly]
    active={i:p for i,p in enumerate(parts(constrained_delaunay_triangles(poly)))}
    edges={}
    for i,t in active.items():
        coords=list(t.exterior.coords)
        for a,b in zip(coords,coords[1:]):
            edges.setdefault(tuple(sorted((a,b))),[]).append(i)
    parent=list(active)
    def root(i):
        while i!=parent[i]:
            parent[i]=parent[parent[i]]
            i=parent[i]
        return i
    for edge,ids in sorted(edges.items(),key=lambda e:-math.dist(*e[0])):
        if len(ids)!=2:
            continue
        a,b=map(root,ids)
        if a==b:
            continue
        hull=active[a].union(active[b]).convex_hull
        if len(hull.exterior.coords)>129 or abs(hull.area-active[a].area-active[b].area)>.00005:
            continue
        active[a]=hull
        del active[b]
        parent[b]=a
    if not active or abs(sum(t.area for t in active.values())-poly.area)>.1:
        raise ValueError('中庭或外轮廓无法拆分成完整的模块化楼板')
    return active.values()


def fills(shape):
    rows=[outlines(cell)[0] for p in parts(shape) for cell in convex(p)]
    if not 1<=len(rows)<=80:
        raise ValueError('一个截面需要超过 80 个凸分片，请减少碎小转角')
    return rows


def extract(model,options,warnings):
    dx,dy=(number(options.get(k,0),k,-100000,100000) for k in ('xCm','yCm'))
    yaw=number(options.get('yawDegrees',0),'旋转角',-360,360)
    factor=number(options.get('scale',1),'缩放',.0001,10000)
    objects=model['objects']
    if not 1<=len(objects)<=256:
        raise ValueError('请添加 1 至 256 个独立的封闭实体。用地图层仅用于参照')
    bands=[]
    vertices=0
    for o in objects:
        name=str(o['name'])[:70]
        if not o['bands']:
            raise ValueError(f'「{name}」中没有闭合的体块')
        for b in o['bands']:
            vertices+=sum(len(r) for r in b['ringsCm'])
            if vertices>40000 or len(bands)>=512:
                raise ValueError('截面过密，请在建模软件中先合并同高、同轮廓的体块')
            lower=number(b['baseCm'],'体块底部',-1.e8,1.e8)*factor
            upper=number(b['topCm'],'体块顶部',-1.e8,1.e8)*factor
            if upper-lower<=TOL:
                raise ValueError(f'「{name}」没有有效高度')
            p=Polygon(b['ringsCm'][0],b['ringsCm'][1:])
            p=translate(rotate(scale(p,factor,factor,origin=(0,0)),yaw,origin=(0,0)),dx,dy)
            if not p.is_valid or p.is_empty or any(abs(v)>1.e6 for v in p.bounds):
                raise ValueError(f'「{name}」的截面无效或距离本地原点太远，请检查单位与轴向')
            bands.append((lower,upper,p,name))
    bottom=min(b[0] for b in bands)
    if abs(bottom)>.1:
        if not options.get('ground'):
            raise ValueError(f'最低面位于 Z={bottom/100:.3f} m，请落到 Z=0 或启用「底部落地」')
        warnings.append(f'体块整体沿 Z 轴移动 {-bottom/100:+.3f} m，最低面已对齐台地。')
    return [(round(lo-bottom,4),round(hi-bottom,4),geom,name) for lo,hi,geom,name in bands]


def merge_sections(bands,site,warnings):
    boundary=Polygon(site['boundaryCm'])
    safe=boundary.buffer(.1)
    z=[]
    for v in sorted(x for b in bands for x in b[:2]):
        if not z or v-z[-1]>.05:
            z.append(v)
        else:
            z[-1]=max(z[-1],v)
    z[0]=0
    if len(z)>65 or z[-1]>24250.01:
        raise ValueError('体块高度或标高分段太多。请检查单位，最多支持 40 层、64 个初始截面')
    for _,_,poly,name in bands:
        if not safe.covers(poly):
            overshoot=poly.difference(boundary).area/10000
            if site.get('inferred'):
                warnings.append('体块大于原楼投影。该建筑没有真实用地，请在平面图检查与相邻建筑的间距。')
            else:
                raise ValueError(f'「{name}」有 {overshoot:.3f} m² 投影越过用地边界，请检查原点、比例或偏移')
    tiers=[]
    for low,high in zip(z,z[1:]):
        mid=(low+high)*.5
        section=unary_union([p for a,b,p,_ in bands if a<=mid<b])
        if section.is_empty:
            raise ValueError(f'{low/100:g} 到 {high/100:g} m 标高之间没有支撑体量，请检查悬空的体块')
        if get_num_coordinates(section)>10000:
            raise ValueError('合并后的轮廓过于复杂，请减少相互交叠的构件')
        regions=[simplify(p) for p in parts(section)]
        section=unary_union(regions)
        if not section.is_valid or section.is_empty:
            raise ValueError('实体交叠后出现无法拆分的截面，请先在建模软件中做布尔并集')
        if tiers:
            below=tiers[-1][2]
            if section.symmetric_difference(below).area<.01:
                tiers[-1][1]=high
                continue
            if any(p.intersection(below).area<1 for p in regions):
                raise ValueError(f'{low/100:g} m 标高有独立悬空体块，请让上层与下层投影相交')
        tiers.append([low,high,section])
    projection=unary_union([x[2] for x in tiers])
    if not site.get('inferred') and not safe.covers(projection):
        raise ValueError('轮廓简化后超出用地。请沿地块边界留少量余量')
    clearance=min(5000,projection.distance(boundary.boundary)) if boundary.covers(projection) else 0
    if clearance+.1<site['setbackCm']:
        warnings.append(f'最近边界 {clearance/100:.2f} m，小于参考退距 {site["setbackCm"]/100:.2f} m，已保留草图尺寸。')
    return tiers,projection,round(clearance,3)


def heights(low,high,preferred,typical):
    delta=high-low
    first=low==0
    valid=[]
    for n in range(1,41):
        if (260 if first else 250)+(n-1)*250-.0001<=delta<=(850 if first else 600)+(n-1)*600+.0001:
            valid.append(n)
    if not valid:
        raise ValueError(f'{low/100:g} 到 {high/100:g} m 分段无法容纳楼层。首层需 2.60–8.50 m，标准层需 2.50–6.00 m')
    ideal=(preferred if first else typical)
    n=min(valid,key=lambda i:abs(delta-ideal-(i-1)*typical))
    ground=max(260,delta-(n-1)*600,min(850,delta-(n-1)*250,preferred)) if first else delta/n
    step=(delta-ground)/(n-1) if n>1 else 0
    return [round(low+ground+i*step,5) for i in range(n-1)]+[high]


def entry_chord(regions):
    """全弧外立面仅在首层门口用一条短弦内收，楼板、楼上墙面和顶面仍保留原曲线。"""
    best=None
    for group,region in enumerate(regions):
        ring=region['ringsCm'][0]
        n=len(ring)
        poly=Polygon(ring,region['ringsCm'][1:])
        def unit(a,b):
            d=math.dist(a,b)
            return ((b[0]-a[0])/d,(b[1]-a[1])/d) if d else (0,0)
        tangents=[unit(p,ring[(i+1)%n]) for i,p in enumerate(ring)]
        turns=[]
        for i,(u,v) in enumerate(tangents):
            a,b=tangents[i-1]
            turns.append(math.atan2(a*v-b*u,a*u+b*v))
        for i,p in enumerate(ring):
            q=ring[(i+1)%n]
            reach=math.dist(p,q)-20*(max(0,math.tan(turns[i]/2))+max(0,math.tan(turns[(i+1)%n]/2)))
            if tangents[i][0]>.15 and reach>=173:
                return None
        for start,a in enumerate(ring):
            for count in range(2,min(40,n-2)+1):
                if not -.00001<=turns[(start+count-1)%n]<=math.pi/4+.0001:
                    break
                end=(start+count)%n
                b=ring[end]
                length=math.dist(a,b)
                if length>520:
                    break
                if length<215:
                    continue
                u,v=unit(a,b)
                if u<.60:
                    continue
                sag=max((ring[(start+i)%n][0]-a[0])*v-(ring[(start+i)%n][1]-a[1])*u
                        for i in range(1,count))
                if sag<0 or sag>min(85,length*.28):
                    continue
                # 优先约 3.4 m 的门面，其次临街朝向与弧高。直线不能穿过天井或外轮廓。
                score=abs(length-340)+360*(1-u)+.2*sag+.1*(a[1]+b[1])
                if best and score>=best[0] or not poly.covers(LineString([a,b])):
                    continue
                new=[a]+[ring[(end+i)%n] for i in range(n-count)]
                if not Polygon(new,region['ringsCm'][1:]).is_valid:
                    continue
                best=score,dict(region=group,start=start,segments=count,sagCm=round(sag,3))
    return best[1] if best else None


def compile_plan(site,model,options):
    warnings=list(model.get('warnings',[]))
    if model.get('siteId') and model['siteId']!=site['id']:
        raise ValueError('文件来自另一个地块，请切换到对应的 P1 建筑后重试')
    if model.get('stamp') and model['stamp']!=site['stamp']:
        raise ValueError('导出后地块位置、朝向或边界已变化，请重新导出用地并核对草图')
    if not model.get('stamp'):
        warnings.append('文件未保留用地标记，按当前地块本地坐标放置。请核对位置、朝向和尺寸。')
    preferred=number(options.get('groundCm',440),'首层高',260,850)
    typical=number(options.get('floorCm',340),'标准层高',250,600)
    bands=extract(model,options,warnings)
    sections,projection,clearance=merge_sections(bands,site,warnings)
    x0,y0,x1,y1=projection.bounds
    width,depth=round(x1-x0,3),round(y1-y0,3)
    if min(width,depth)<500 or max(width,depth)>15000:
        raise ValueError(f'整体尺寸为 {width/100:.3f} × {depth/100:.3f} m，建筑宽深应在 5–150 m 内。请检查单位及缩放')
    x,y=round((x0+x1)/2,5),round((y0+y1)/2,5)
    def local(p):
        return translate(p,-x,-y)
    levels=[0]
    tiers=[]
    for low,high,poly in sections:
        start=len(levels)
        levels.extend(heights(low,high,preferred,typical))
        if len(levels)>41:
            raise ValueError('超过 40 层。请增加标准层高或拆分体块')
        geom=local(poly)
        regions=[dict(ringsCm=outlines(p)) for p in parts(geom)]
        tiers.append(dict(baseCm=low,topCm=high,fromFloor=start,toFloor=len(levels)-1,
                          regions=regions,fillsCm=fills(geom)))
    if sum(len(r) for t in tiers for p in t['regions'] for r in p['ringsCm'])>1600:
        raise ValueError('楼体轮廓超过 1600 条边，请合并细小转角')
    plan=dict(version=1,siteId=site['id'],stamp=site['stamp'],offsetCm=[x,y],
              widthCm=width,depthCm=depth,levelsCm=levels,tiers=tiers,
              footprintsCm=fills(local(projection)),setbackCm=site['setbackCm'],clearanceCm=clearance)
    chord=entry_chord(tiers[0]['regions'])
    if chord:
        plan['entryChord']=chord
        warnings.append(f'连续弧面在首层入口内收 {chord["sagCm"]/100:.2f} m，其余楼层与楼板保留原弧线。')
    plan['digest']=mass_plan.digest(plan)
    angle=math.radians(site['yawDegrees'])
    ox,oy,oz=site['originCm']
    position=[round(ox+x*math.cos(angle)-y*math.sin(angle),3),
              round(oy+x*math.sin(angle)+y*math.cos(angle),3),oz]
    return dict(mass=plan,positionCm=position,yawDegrees=site['yawDegrees'],unit=model['unit'],
                objects=len(model['objects']),areaM2=round(projection.area/10000,2),
                floorAreaM2=round(sum(s[2].area*(t['toFloor']-t['fromFloor']+1)
                                       for s,t in zip(sections,tiers))/10000,2),
                warnings=list(dict.fromkeys(warnings)))
