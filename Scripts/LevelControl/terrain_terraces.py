"""城市台地按实测地界生成。以临街面为标高基准，建筑、地基及场地铺装共用水平顶面。"""
import math

import parcel_edit
import street_geometry as geo
import site_terrain as st


def frontage(lot):
    ring=lot["polygonCm"]
    ids=lot.get("frontageIndices") or [0,1]
    a,b=ring[ids[0]],ring[ids[-1]]
    return [(a[0]+b[0])*.5,(a[1]+b[1])*.5]


def intervals(poly,axis,zero,spacing,count):
    least=min(v[axis] for v in poly)
    most=max(v[axis] for v in poly)
    lo=max(0,math.floor((least-zero)/spacing))
    hi=min(count-1,math.ceil((most-zero)/spacing))
    # 仅处理轮廓接触的网格行列，沿边恰好接触的相邻地块不重复计算面积。
    for i in range(lo,hi):
        a=zero+i*spacing
        if axis==1:
            strip=geo.split(poly,(0,a),(1,a))[0]
            if strip:
                strip=geo.split(strip,(1,a+spacing),(0,a+spacing))[0]
        else:
            strip=geo.split(poly,(a,1),(a,0))[0]
            if strip:
                strip=geo.split(strip,(a+spacing,0),(a+spacing,1))[0]
        if len(strip)>=3:
            yield i,a,strip


def contact(field,parts):
    """按与原生 Landscape 同向的两个三角面裁剪，返回接触高程点和分片积分所需的数据。"""
    g=field
    support=set()
    samples=[]
    for part in parts:
        for j,b,strip in intervals(part,1,g.y,g.d,g.m):
            for i,a,cell in intervals(strip,0,g.x,g.d,g.n):
                root=i+j*g.n
                for side,p in enumerate(geo.split(cell,(a,b),(a+g.d,b+g.d))):
                    if len(p)<3:
                        continue
                    area=sum(geo.turn(p[0],p[k-1],p[k]) for k in range(2,len(p)))*.5
                    if area<1e-6:
                        continue
                    support.update((root,root+1+g.n,root+(1 if side else g.n)))
                    samples.append([(x,y,g.sample(x,y)) for x,y in p])
    return support,samples


def volume(samples,target):
    """逐片切到零高差线，分别对正、负线性高度积分。输出仅供关卡调整参考，单位 m³。"""
    fill=cut=0.
    for poly in samples:
        lower=[];higher=[]
        a=poly[-1]
        for b in poly:
            if (a[2]-target)*(b[2]-target)<0:
                t=(target-a[2])/(b[2]-a[2])
                p=(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,target)
                lower.append(p)
                higher.append(p)
            if b[2]<=target:
                lower.append(b)
            if b[2]>=target:
                higher.append(b)
            a=b
        for sign,part in ((1,lower),(-1,higher)):
            for i in range(2,len(part)):
                a,b,c=part[0],part[i-1],part[i]
                v=geo.turn(a,b,c)*(target*3-a[2]-b[2]-c[2])/6
                if sign>0:
                    fill+=v
                else:
                    cut-=v
    return round(max(0,cut)/1e6,2),round(max(0,fill)/1e6,2)


def surface(lot,parts,depth):
    """每个不规则台地拆为现有方块和楔形共享实例。侧面延伸至相邻台地下方，避免出现悬空挡墙。"""
    from city_building import UNITS
    from street_network import FINISH,ROOT
    x,y,z=lot['positionCm']
    a=math.radians(lot['yawDegrees'])
    u=math.cos(a),math.sin(a)
    mat=ROOT+FINISH["walk"]
    number=0
    for part in parts:
        for center,w,d,yaw,wedge,narrow in geo.pieces(part,(x,y),u):
            key='street/'+lot['id']+'/terrace/'+str(number)
            if len(key)>96:
                raise ValueError("台地标识过长，请缩短自定义地块 ID")
            number+=1
            c=dict(id=key,kind='box',generatedBy='street',role='terrace',streetPart='platform',
                   positionCm=[*map(lambda h:round(h,5),center),round(z-depth,5)],
                   sizeCm=[round(w,5),round(d,5),round(depth-(.5 if narrow else 0),5)],
                   collision=True,yawDegrees=yaw,materialPath=mat+'.'+mat.rsplit('/',1)[-1])
            if wedge:
                wx,wy=[v*.5 for v in c['sizeCm'][:2]]
                c.update(kind='asset_mesh',assetPath=UNITS['wedge'],sourceSizeCm=[100]*3,sourceOriginCm=[0]*3,
                         planFootprintsCm=[[[-wx,-wy],[wx,-wy],[-wx,wy]]])
            yield c


def build(rules,data,terrain,items,live=False):
    """写入前和预览使用同一算法。手工原生地形只能垫高，设计地形将局部挖填合成到副本。"""
    from live_layout import STREET_LIMIT
    overrides=rules.get('terraceLevels',{})
    if (not isinstance(overrides,dict) or len(overrides)>2048 or any(
            not isinstance(k,str) or not 1<=len(k)<=128 or not st.finite(v,900000) for k,v in overrides.items())):
        raise ValueError('台地标高表无效，请使用地块 ID 和世界标高厘米值')
    g=st.Field(terrain)
    raw=st.Field({**terrain,'gradedCm':[]}) if terrain.get('gradedCm') else g
    design=terrain['source']=='design'
    step=terrain['terraceStepCm']
    levels={}
    pending=[]
    budget=0
    by_lot={c['cityLotId']:c for c in items if c.get('cityLotId')}
    data["components"]=[c for c in data["components"] if c.get('streetPart')!='forecourt']
    for lot in data['lots']:
        key=lot['id']
        ring=lot.get('polygonCm')
        if not ring or not all(g.contains(*p[:2]) for p in ring):
            continue
        box=g.cells(ring)
        budget+=(box[1]-box[0]+1)*(box[3]-box[2]+1)
        if budget>700000:
            raise ValueError('台地范围超出当前采样预算，请提高地形网格间距或分区制作')
        regions=parcel_edit.parts(ring) if lot.get('concave') else [ring]
        support,samples=contact(raw,regions)
        if not support:
            continue
        anchor=frontage(lot)
        layer=lot['positionCm'][2]
        street=raw.sample(*anchor)+st.DECK_CM+layer
        automatic=round(street/step)*step if step else street
        floor=max(p[2] for poly in samples for p in poly)+st.DECK_CM+layer
        if not design:
            automatic=max(automatic,math.ceil(floor/max(step,1))*max(step,1))
        level=round(overrides.get(key,automatic),4)
        building=by_lot.get(key,{})
        locked=bool(building.get('locked'))
        if locked:
            current=st.bottom(building)-st.bottom(st.flatten(building))+layer
            if key in overrides and abs(level-current)>.05:
                raise ValueError('台地含锁定楼栋，无法调整标高 '+key)
            level=current
        if not design and level<floor-.01:
            raise ValueError(f'手工 Landscape 不可开挖，此地块标高最低 {math.ceil(floor)/100:.2f} m')
        if abs(level-street)>5000:
            raise ValueError('单块台面与临街高差不可超过 50 米，请分级处理')
        datum=level-st.DECK_CM-layer
        # 在共享边处选择较低的一侧，较高台地由竖向侧壁封边。场地范围外的原始采样不变。
        if design:
            for index in support:
                levels[index]=min(datum,levels.get(index,datum))
        lot['positionCm']=[*lot['positionCm'][:2],level]
        lot['terrainShiftCm']=round(level-layer,5)
        cut,fill=(0.,0.) if live else volume(samples,datum)
        lot['terrace']=dict(levelCm=level,autoCm=round(automatic,4),cutM3=cut,fillM3=fill,
                            manual=key in overrides,locked=locked,accessRiseCm=0,wallCm=0)
        pending.append((lot,regions,support,anchor,layer,samples))
    # 保留平台轮廓外的楼栋整平点。地形原始高度随草案保留，可撤销或重新计算。
    if levels:
        edits=dict(terrain.get('gradedCm',()))
        for i,z in levels.items():
            if abs(raw.z[i]-z)>.00001:
                edits[i]=round(z,5)
            else:
                edits.pop(i,None)
        terrain['gradedCm']=[[i,v] for i,v in sorted(edits.items())]
    ground=st.Field(terrain)
    cut=fill=wall=0
    for lot,regions,support,anchor,layer,samples in pending:
        h=lot['terrace']
        top=h['levelCm']
        low=min(min(ground.z[i] for i in support),min(v[2] for s in samples for v in s))
        h['wallCm']=round(max(0,top-low-st.DECK_CM-layer),2)
        h['accessRiseCm']=round(top-ground.sample(*anchor)-st.DECK_CM-layer,2)
        wall=max(wall,h['wallCm'])
        cut+=h['cutM3'];fill+=h['fillM3']
        depth=max(25.,top-low+20.)
        if depth>100000:
            raise ValueError("台地挡墙过高，请减小高差")
        data['components'].extend(surface(lot,regions,depth))
        if len(data['components'])>STREET_LIMIT:
            raise ValueError("铺装和台地超出实例预算，请分区制作")
    data['terraces']=dict(count=len(pending),cutM3=round(cut,2),fillM3=round(fill,2),maxWallCm=wall)
    return ground
