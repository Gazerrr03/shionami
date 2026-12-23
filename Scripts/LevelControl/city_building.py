"""单栋建筑协议。以同一份厘米模块表驱动网页与 UE，UE 重开时无需浏览器或 Node。"""
import json
import math
import re
import zlib
import city_access
import city_envelope
import city_plan
from functools import lru_cache

KIND = 'city_building'
KIT = 'city_kit'
KINDS = (KIND, KIT)
ROLES = frozenset(('wall','base','trim','frame','glass','roof','floor','rail','accent','light','door','sign','inner'))
SHAPES = ('box','wedge','quarter')
FINISHES = ('original','concrete','metal','stone','brick')
UNITS = {'box':'/Engine/BasicShapes/Cube.Cube',
         'wedge':'/Game/AI_layout/CityEditor/SM_CityEditor_Wedge.SM_CityEditor_Wedge',
         'quarter':'/Game/AI_layout/CityEditor/SM_CityEditor_Quarter.SM_CityEditor_Quarter'}
LIMIT = 12000
ENUMS = dict(use=('mixed','shop','office','home'), corner=('square','chamfer','round'),
             corners=('all','front','left','right'),window=('grid','ribbon','curtain','tall','solid'),
             annex=('none','left','right','back'), recess=('none','balcony','arcade','both'))
LIMITS = dict(widthCm=(500,15000),depthCm=(500,15000),floors=(1,40),groundCm=(260,850),floorCm=(250,600),
              radiusCm=(0,4000),bays=(1,24),windowRatio=(.3,.95),sillCm=(0,200),windowHeightCm=(50,800),
              entryWidthCm=(100,800),entryOffsetCm=(-7500,7500),recessCm=(0,1200),annexWidthCm=(0,10000),
              annexDepthCm=(0,6000),annexFloors=(0,40),parapetCm=(0,160))
NAME = re.compile(r'[A-Za-z0-9_./-]{1,80}')
PRIORITIES = ('P1', 'P2', 'P3')
INTERIORS = ('lobby', 'shop', 'facade')
SIGN_TYPES = ('none', 'fascia', 'blade', 'billboard')
SIGN_TEXT = re.compile(r'[A-Za-z0-9\u4e00-\u9fff ]{1,10}')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def style(value,original=False,kit=False):
    require(isinstance(value,dict) and set(value)=={'material','color','accent'}, '建筑缺少材质或颜色')
    require((value['material'] in FINISHES and (original or value['material']!='original')) or (kit and value['material']=='marso'), '建筑墙面材料不支持')
    for k in ('color','accent'):
        require(isinstance(value[k],str) and re.fullmatch(r'#[a-fA-F0-9]{6}',value[k]), '颜色格式须为 #RRGGBB')
    return dict(value)


def num(value,lo,hi):
    return type(value) in (float,int) and lo<=value<=hi and math.isfinite(value)


def signature(fields):
    """记录出图参数。颜色、位置、朝向可独立改动，层高等变动需重新求解模块，避免旧表误用。"""
    def encode(v):
        if isinstance(v,bool):
            return 'true' if v else 'false'
        return str(math.floor(v*1000+.5)) if isinstance(v,(int,float)) else str(v)
    return '|'.join(k+'='+encode(fields[k]) for k in sorted(fields))


@lru_cache(maxsize=12)
def checked_table(raw):
    rows=json.loads(raw)
    require(isinstance(rows,list) and 1<=len(rows)<=LIMIT,'每栋建筑须有 1–12000 个模块')
    seen=set()
    roles=set()
    mass=[]
    for row in rows:
        require(isinstance(row,list) and len(row)==12,'建筑模块列数不正确')
        key,role,shape,x,y,z,w,d,h,yaw,level,collide=row
        require(isinstance(key,str) and NAME.fullmatch(key) and key not in seen,'建筑子件键无效或重复')
        require(isinstance(role,str) and (role in ROLES or city_envelope.ROLE.fullmatch(role) or '/plan/' in key and
                (city_plan.panel_role(role) or role in city_plan.ZONE_ROLES)) and shape in SHAPES,'无法识别建筑材质角色或形体')
        require(all(num(v,-40000,40000) for v in (x,y,z)) and all(num(v,.1,40000) for v in (w,d,h)) and
                num(yaw,-720,720) and type(level) is int and 0<=level<=40 and type(collide) is bool,
                '建筑模块尺寸、位置、楼层或碰撞无效 '+key)
        seen.add(key)
        roles.add(role)
        mass.append((x,y,z,w,d,h,yaw,level,collide))
    # 保留分段的几何界限供规划检查，避免把成百上千个装饰件变成蓝图组件。
    return len(seen),tuple(sorted(roles)),tuple(mass)


def apertures(rows):
    """沿已生成的竖梃分出实际净宽。旧版草案仍保留连续玻璃与完整碰撞。"""
    posts={}
    for row in rows:
        if row[0].endswith('/post') and row[1]=='frame':
            posts.setdefault(row[0].rsplit('/',2)[0],[]).append(row)
    for row in rows:
        key,role,shape,x,y,z,w,d,h,yaw,level,hit=row
        if (role!='glass' or shape!='box' or w<20 or h<75 or d>6 or not hit
                or '/balcony/' in key or '/real/' in key or city_envelope.PART.match(key)):
            continue
        root=key.rsplit('/',1)[0]
        angle=math.radians(yaw)
        co,si=math.cos(angle),math.sin(angle)
        cuts=[]
        for bar in posts.get(root,()):
            mid=(bar[3]-x)*co+(bar[4]-y)*si
            cuts.append((mid-bar[6]/2,mid+bar[6]/2))
        left=-w/2
        for i,(right,end) in enumerate(sorted(cuts)+[(w/2,w/2)]):
            offset=(left+right)*.5
            if right-left>=20:
                yield (root+'/b%d/glass'%i if cuts else key, x+co*offset,y+si*offset,z,right-left,h,yaw,level)
            left=end


@lru_cache(maxsize=6)
def window_plan(raw,identity,use):
    windows=[]
    entries={}
    rows=json.loads(raw)
    # 入口可能随局部构件内收。主门独有的门头灯用于识别其两侧窗，不混入阳台门或附楼。
    entry=next((r[0].removesuffix('downlight') for r in rows
                if r[0].startswith('main/f1/part/u-') and r[0].endswith('/downlight')),'main/f1/front/')
    sides=entry+'l/',entry+'r/'
    for key,x,y,z,w,h,yaw,level in apertures(rows):
        seed=zlib.crc32((identity+'#'+key).encode('utf-8'))
        retail=(level==1 and use in ('mixed','shop')) or key.startswith('shop_400_')
        variant=(6 if seed&128 else 2) if retail else ((4 if seed&128 else 0) if use in ('home','mixed') else (3 if seed&256 else 1))
        row=[seed,key,x,y,z,w,h,yaw,level,variant]
        windows.append(row)
        # 中庭放在门框侧窗，保持门洞与通行净宽。
        if level==1 and key.startswith(sides):
            side=key[len(entry)]
            if side not in entries or ((x>entries[side][2])==(side=='l')):entries[side]=row
    lobby=entries.get('l',entries.get('r'))
    if lobby is not None:
        lobby[9]=5
        lobby[0]-=2**32
    if len(entries)==2 and use in ('office','home'):
        entries['r'][9]=7
    return sorted(windows,key=lambda a:(a[0],a[1]))


@lru_cache(maxsize=10)
def night_windows(raw,identity,use,coverage,open_ground=False,mask_from=None):
    if not coverage or '"glass"' not in raw:
        return raw,0
    rows=json.loads(raw)
    plan=window_plan(raw,identity,use)
    if open_ground:
        # 可进的首层必须看见真实室内。只对余下的竖向窗格按比例取整。
        plan=[row for row in plan if row[8]!=1]
    films=[]
    for seed,key,x,y,z,w,h,yaw,level,variant in plan[:(len(plan)*coverage+50)//100]:
        phase=(((seed&0xffffffff)>>11)%1000)/1000.
        brightness=(.76+.27*phase) if variant in (2,5,6,7) else (.32+.36*phase)
        # 首层中庭或商铺亮度最高 1.03。楼上普通亮窗只占 0.32–0.68，额外的 1
        # 供专用材质以 1.1 为界解码，不改原亮度、房型、分布或 ISM 数据列数。
        if mask_from is not None and level>=mask_from:
            brightness+=1.
        angle=math.radians(yaw)
        films.append(['room/'+str(len(films)),'room','box',round(x-7.75*math.sin(angle),5),
                      round(y+7.75*math.cos(angle),5),z,round(w,5),.5,h,yaw,level,False,
                      variant,round(brightness,3),phase])
    if not films:return raw,0
    require(len(rows)+len(films)<=24000,'亮窗片和建筑合计超过 24000 件')
    return json.dumps(rows+films,separators=(',',':'),allow_nan=False),len(films)


@lru_cache(maxsize=4)
def unreal_lettering(raw):
    """网页与 UE 坐标系手性相反。按每个灯箱的局部阅读轴反射笔画，保留门面、安装件和招牌位置。"""
    if '/priority/sign/' not in raw:
        return raw
    rows=json.loads(raw)
    frames={}
    for row in rows:
        key=row[0]
        if '/priority/sign/' not in key or not key.endswith(('/case','/blade')):
            continue
        angle=math.radians(row[9]+(90 if key.endswith('/blade') else 0))
        frames[key.rsplit('/',1)[0]]=(row[3],row[4],math.cos(angle),math.sin(angle))
    for row in rows:
        root,sep,_=row[0].partition('/letter')
        if sep and root in frames:
            x,y,u,v=frames[root]
            delta=2*((row[3]-x)*u+(row[4]-y)*v)
            row[3]=round(row[3]-delta*u,5)
            row[4]=round(row[4]-delta*v,5)
    return json.dumps(rows,separators=(',',':'),allow_nan=False)


def assembled(c,raw,usage,units=None):
    count,roles,_=checked_table(raw)
    coverage=c.get('cityNight',52)
    require(type(coverage) is int and 0<=coverage<=100,'夜间亮窗比例须为 0–100 的整数')
    p=c.get('cityForm') or {}
    open_ground=not c.get('cityAccess') and p.get('priority')=='P1' and p.get('interior') in ('lobby','shop')
    openings=c.get('cityEnvelope',{}).get('openings')
    text,rooms=night_windows(raw,c['id'],usage,coverage,open_ground,openings['fromFloor'] if openings else None)
    if units is None:
        text=unreal_lettering(text)
        text=city_plan.compile_panels(c,text)
    if units is not None:
        films=json.loads(text)[count:] if rooms else []
        text=json.dumps([*units,*films],separators=(',',':'),allow_nan=False)
        count=len(units)
        roles=('facade',)+tuple(r for r in ('glass','light') if r in roles)
    finish=style(c.get('cityStyle'),kit=units is not None)
    if finish['material']=='marso':
        roles=tuple(dict.fromkeys(row[2] for row in units))+roles[1:]
    result=dict(style=finish,count=count+rooms,rooms=rooms,
                roles=list(roles)+(['room'] if rooms else []),modules=text,
                origin=[*c['positionCm'][:2],c.get('elevationCm',c['positionCm'][2])],
                yaw=c.get('yawDegrees',0),collision=c.get('collision',True))
    if openings:
        result['openings']=dict(openings)
    return result


def validate_lot_fit(c,p,footprints):
    """校验楼体轮廓与真实门线。不能把倾斜街面的入口当作矩形中心线。"""
    import live_layout as ll
    fit=c.get('cityLotFit')
    if c.get('cityMassing') is not None:
        import mass_plan
        mass_plan.validate(c,p,footprints)
        return
    if fit is None:
        require('cityEntranceCm' not in c,'自由体量须移除旧地块的门线')
        return
    survey=fit.get('survey') if isinstance(fit,dict) else None
    require(isinstance(c.get('cityLotId'),str) and 0<len(c['cityLotId'])<=128 and
            isinstance(fit,dict) and fit.get('version')==1 and num(fit.get('setbackCm'),0,5000)
            and (survey or len(footprints)==1) and p['annex']=='none' and p['corner']=='square',
            '地块关联、轮廓或退距无效')
    source=fit.get('sourceCm')
    require(isinstance(source,list) and 3<=len(source)<=128,'缺少原始地块边界')
    if survey:
        import parcel_edit
        require(isinstance(survey,dict) and survey.get('sections')==footprints and fit['setbackCm']==0,
                '原体块的平面与凸片不符')
        ring=survey.get('ring')
        parcel_edit.read_polygon(source)
        parcel_edit.read_polygon(ring)
        require(abs(parcel_edit.signed(ring)-sum(parcel_edit.signed(t) for t in footprints))<1,
                '体块分片面积不符')
    else:
        ll.validate_footprints([source])
        ring=footprints[0]
    for points in (source,ring):
        require(all(math.dist(a,points[i-1])>.0001 for i,a in enumerate(points)) and
                sum(x*points[(i+1)%len(points)][1]-y*points[(i+1)%len(points)][0]
                    for i,(x,y) in enumerate(points))>0,'沿地界轮廓须为逆时针且没有重复点')
    for axis,field in enumerate(('widthCm','depthCm')):
        xs=[pt[axis] for pt in ring]
        require(abs(max(xs)-p[field]/2)<.02 and abs(min(xs)+p[field]/2)<.02,
                '地块实际轮廓与楼体宽深不符')
    door=c.get('cityEntranceCm')
    require(isinstance(door,list) and len(door)==3 and all(num(v,-15000,15000) for v in door[:2])
            and num(door[2],-180,180),'地块建筑缺少有效入口')
    x,y,yaw=door
    clear=p['entryWidthCm']/2
    inset=p['recessCm'] if p['recess'] in ('arcade','both') else 0
    for i,(u,v) in enumerate(ring):
        a,b=ring[(i+1)%len(ring)]
        w=math.hypot(a-u,b-v)
        dx,dy=(a-u)/w,(b-v)/w
        along=(x-u)*dx+(y-v)*dy
        if (abs((y-v)*dx-(x-u)*dy-inset)<.04 and clear-.04<=along<=w-clear+.04
                and abs(math.remainder(yaw-math.degrees(math.atan2(dy,dx)),360))<.01):
            return
    raise ValueError('入口位置与临街面不符，请重新贴合地块')


def grade_fields(p):
    """仅显式分级的建筑具有分级字段，旧楼维持原有签名和模块。"""
    extra=set()
    if 'periodRoof' in p:
        require(p['periodRoof'] in ('gable','spire','shed','mansard','lantern'),'屋顶轮廓类型无效')
        extra.add('periodRoof')
    if 'facadeFinish' in p:
        require(p['facadeFinish']=='street','临街精修参数不支持')
        extra.add('facadeFinish')
    if 'priority' not in p:
        return extra
    grade=p['priority']
    require(grade in PRIORITIES,'建筑分级须为 P1、P2 或 P3')
    fields={'priority'}|extra
    if grade=='P1':
        require(p.get('interior') in INTERIORS,'重点楼首层空间选项无效')
        fields.add('interior')
    if grade in ('P1','P2'):
        text=p.get('signText')
        require(isinstance(text,str) and text==text.strip() and SIGN_TEXT.fullmatch(text),
                '招牌文字仅支持汉字、英文字母、数字及空格，最多 10 字')
        require(p.get('signType') in SIGN_TYPES and num(p.get('signWidthCm'),80,2400),
                '招牌类型或尺寸无效')
        fields.update(('signText','signType','signWidthCm'))
    return fields


@lru_cache(maxsize=4608)
def _district_table(fields,raw,size):
    c=json.loads(fields)
    c['cityModules']=raw
    return _validate(c,size)


def validate(c,size):
    import live_layout as ll
    if ll.DISTRICT and (c.get('cityLotFit') or {}).get('survey') and isinstance(c.get('cityModules'),str) and not c.get('cityDetail'):
        fields=json.dumps({k:v for k,v in c.items() if k!='cityModules'},separators=(',',':'),ensure_ascii=False,allow_nan=False)
        return dict(_district_table(fields,c['cityModules'],tuple(size)))
    return _validate(c,size)


def _validate(c,size):
    require(c.get('cityVersion')==1,'建筑装配协议须为 1')
    require(not set(c).intersection(('moduleCm','excludedPartIds','materialPath','openings','refinement','cityPaint')),
            '建筑模块通过单栋详情编辑')
    if c.get('kind')==KIT:
        require('cityPlan' not in c,'独立套件不支持楼层隔墙')
        require('cityEnvelope' not in c,'独立套件不支持逐面立面或屋顶')
        require('cityDetail' not in c,'精模只能附加在 P1 重点建筑上')
        from kit_facade import validate_kit
        units=validate_kit(c,size)
        return assembled(c,c['cityModules'],'office',units)
    p=c.get('cityForm')
    require(isinstance(p,dict) and set(p)==set(ENUMS)|set(LIMITS)|{'canopy'}|grade_fields(p),
            '建筑参数缺失或字段未知')
    for k,values in ENUMS.items():
        require(p[k] in values,'建筑选项无效 '+k)
    for k,(a,b) in LIMITS.items():
        if k in ('widthCm','depthCm') and (c.get('cityLotFit') or {}).get('survey'):
            a=1
        require(num(p[k],a,b),'建筑参数超限 '+k)
    for k in ('floors','bays','annexFloors'):
        require(type(p[k]) is int,'建筑整数参数无效 '+k)
    require(type(p['canopy']) is bool and p['annexFloors']<=p['floors'],'附楼层数超过主楼或雨棚设置无效')
    mass=c.get('cityMassing')
    key=signature(p)+('|mass='+str(mass.get('digest','')) if isinstance(mass,dict) else '')+city_access.signature(c,p)
    if 'cityDetail' in c:
        import city_detail
        key+=city_detail.signature(c,p)
    key+=city_plan.signature(c,p)+city_envelope.signature(c,p)
    require(c.get('cityShapeKey')==key,'建筑参数和装配表不一致，请在建筑编辑中重新生成')
    height=p['groundCm']+(p['floors']-1)*p['floorCm']+p['parapetCm']
    require(all(abs(a-b)<.06 for a,b in zip(size,(p['widthCm'],p['depthCm'],height))),
            '请在建筑详情调整尺寸和层高，以同步更新门窗、附楼和转角')
    raw=c.get('cityModules')
    require(isinstance(raw,str) and len(raw)<=3000000,'单栋装配表缺失或过大')
    count,roles,parts=checked_table(raw)
    require(all(f<=p['floors'] and -200<=z-h*.5 and z+h*.5<=height+500 for x,y,z,w,d,h,r,f,col in parts),
            '子件超出楼层或屋顶范围')
    footprints=c.get('planFootprintsCm',[])
    require(isinstance(footprints,list) and 1<=len(footprints)<=80 and
            all(isinstance(ring,list) and 3<=len(ring)<=128 for ring in footprints),'无效建筑轮廓')
    import live_layout as ll
    ll.validate_footprints(footprints)
    validate_lot_fit(c,p,footprints)
    city_plan.check(c,p,raw)
    city_envelope.check(c,p,raw)
    source=c.get('citySource',[])
    require(isinstance(source,list) and len(source)<=256 and
            all(isinstance(s,dict) and s.get('kind')!=KIND and 'citySource' not in s
                and isinstance(s.get('id'),str) and 1<=len(s['id'])<=96 for s in source),
            '原建筑备份无效')
    ids={s['id'] for s in source}
    require(len(ids)==len(source) and (not ids or c['id'] in ids), '原建筑定位件不一致或重复')
    result=assembled(c,raw,p['use'])
    if c.get('cityAccess') is not None:
        lifts=city_access.lifts(c)
        if c['cityAccess']['cores'] and result['collision']:
            result['cityAccessEnabled']=True
        if lifts and result['collision']:
            result['lifts']=lifts
    elif '/access/' in raw or '/real/' in raw:
        raise ValueError('建筑缺少楼层通行计划')
    if 'cityDetail' in c:
        result=city_detail.assemble(c,result)
    if c.get('blockHouse') or c.get('roofMesh'):
        import kit_facade
        result=kit_facade.attach_block(c,result)
    return result


def check_ownership(components):
    """改建后不允许原件在同一草案中重复出现。非建筑场景保持原规则。"""
    active={c['id'] for c in components}
    claimed=set()
    for c in components:
        require('cityPlan' not in c or c.get('kind')==KIND,'楼层平面只能关联参数建筑')
        require('cityEnvelope' not in c or c.get('kind')==KIND,'逐面立面或屋顶只能关联参数建筑')
        require('cityDetail' not in c or c.get('kind')==KIND,'精模只允许附加在 P1 建筑上')
        if c.get('kind')!=KIND:
            continue
        ids={s['id'] for s in c.get('citySource',[])}-{c['id']}
        conflict=(active|claimed)&ids
        if conflict:
            raise ValueError('原楼构件与参数建筑重复，请检查 '+sorted(conflict)[0])
        claimed.update(ids)


def replaces(incoming, existing):
    """从文件合入时，仅接管源数据完全相同的旧楼。已被手工修改或锁定的成员不自动移除。"""
    ids=set()
    for c in incoming:
        if c.get('kind')!=KIND:
            continue
        for original in c.get('citySource',[]):
            key=original['id']
            old=existing.get(key)
            if not old or (key==c['id'] and old.get('kind')==KIND):
                continue
            require(not old.get('locked') and old==original,'原建筑构件已有修改或锁定 '+key)
            ids.add(key)
    return ids


def emit(c,size,box,detail):
    """输出稳定定位框，详细预览按各凸轮廓边生成楼层线和竖线。实体装配另走实例通道。"""
    p=c.get('cityForm') or dict(floors=1,groundCm=size[2],floorCm=size[2],annex='none',parapetCm=0)
    if not detail:
        box('',[0,0,size[2]/2],size)
        return
    if c.get('cityMassing'):
        # 每段沿自己真实的外墙和中庭画线，省去内部凸分片接缝与悬空的上层边界。
        m=c['cityMassing']
        for j,t in enumerate(m['tiers']):
            low,high=t['baseCm'],t['topCm']
            levels=m['levelsCm'][t['fromFloor']-1:t['toFloor']+1]
            for a,zone in enumerate(t['regions']):
                for b,ring in enumerate(zone['ringsCm']):
                    shown=levels if len(ring)*len(levels)<=250 else [low,high]
                    for k,(x,y) in enumerate(ring):
                        u,v=ring[(k+1)%len(ring)]
                        tag=f'/mass-{j}-{a}-{b}-{k}'
                        box(tag+'-v',[x,y,(low+high)/2],[4,4,high-low])
                        for i,z in enumerate(shown):
                            box(tag+'-'+str(i),[(x+u)/2,(y+v)/2,z],[math.hypot(x-u,y-v),4,4],
                                heading=math.degrees(math.atan2(v-y,u-x)))
        return
    # 原点为建筑底部。直接输出线段，避免每条边再展开为 12 根预览杆。
    for j,ring in enumerate(c['planFootprintsCm']):
        if ring[-1]==ring[0]:
            ring=ring[:-1]
        n=p['annexFloors'] if j and p['annex']!='none' else p['floors']
        high=p['groundCm']+(n-1)*p['floorCm']+p['parapetCm']
        levels=[0]+[p['groundCm']+i*p['floorCm'] for i in range(max(0,n-1))]+[high]
        if len(ring)*len(levels)>250:
            levels=[0,p['groundCm'],high] if n>1 else [0,high]
        for k,(x,y) in enumerate(ring):
            a,b=ring[(k+1)%len(ring)]
            tag=f'/outline-{j}-{k}'
            box(tag+'-v',[x,y,high/2],[4,4,high])
            for i,z in enumerate(levels):
                box(tag+'-'+str(i),[(a+x)/2,(b+y)/2,z],[math.hypot(a-x,b-y),4,4],
                    heading=math.degrees(math.atan2(b-y,a-x)))
