"""检查建筑色带、逐面分段、立面构件表和屋顶。离线按厘米级装配表复核，无需浏览器。"""
import json
import math
import re
from functools import lru_cache

import city_access
import city_plan


MATERIALS=('stone','concrete','metal','brick','oak')
ROLE=re.compile(r'env_('+'|'.join(MATERIALS)+r')_([0-9A-F]{6})')
COLOR=re.compile(r'#[0-9A-Fa-f]{6}')
FACE_ID=re.compile(r'[A-Za-z0-9_]{1,32}')
PART=re.compile(r'(main|annex)/f[0-9]+/(env|crown)/')
# 只有这些路径属于独立构件。允许房间墙体等旧对象重用 part 作为自定义名称。
PIECE=re.compile(r'(main|annex)/f([0-9]+)/(?:real/|finish/)?part/')
PIECE_UID=re.compile(r'[a-z][a-z0-9_]{0,11}')
FACADE_TAG=re.compile(r'(?:front|left|right|back|corner\d+|edge\d+|sideL|sideR)')
FACE_VALUES={
    'kind':('plain','balcony','walk'), 'rail':('glass','metal','solid'),
    'feature':('none','fins','shade','band','frame'), 'material':('inherit',*MATERIALS),
    'window':('inherit','grid','ribbon','curtain','tall','solid'),
}
FACE_LIMITS={
    'startPct':(0,99), 'endPct':(1,100), 'depthCm':(120,450), 'railCm':(90,150),
    'spacingCm':(50,600), 'projectionCm':(8,120),
}
ZONE_IDS=('podium','crown')
PIECE_DEPTHS={'window':(120,450),'balcony':(120,450),'walk':(120,450),
              'project':(80,300),'bay':(30,180),'plain':(120,450)}
PIECE_VALUES={**FACE_VALUES,'kind':tuple(PIECE_DEPTHS)}
PIECE_LIMITS={**FACE_LIMITS,'depthCm':(30,450)}
ROOF_VALUES={'mode':('garden','equipment'),'direction':('auto','x','y'),'material':MATERIALS}
ROOF_LIMITS={'setbackCm':(60,600),'aisleCm':(90,360),'count':(1,24),'coverage':(35,100),
             'offsetX':(-100,100),'offsetY':(-100,100)}
ROOF_FLAGS={'canopy','seats','screen','pipes'}
ROOF_PALETTE=frozenset(('env_metal_39454A','env_metal_87928F','env_oak_A57950','env_stone_B3AFA2',
                       'env_concrete_777F80','env_concrete_49765C','env_concrete_74956B','accent','light'))
OPENING_STYLES=('single','double','transom')
OPENING_LIMITS={'widthPct':(10,100),'heightPct':(10,100),'offsetX':(-100,100),'offsetY':(-100,100)}


def require(ok,msg):
    if not ok:
        raise ValueError(msg)


def _fields(obj,fields,values,limits,label):
    require(isinstance(obj,dict) and set(obj)==fields|values.keys()|limits.keys()|{'color'},
            label+'参数缺失或字段未知')
    require(isinstance(obj['color'],str) and COLOR.fullmatch(obj['color']),label+'颜色须为 #RRGGBB')
    for k,allowed in values.items():
        require(obj[k] in allowed,label+'选项无效 '+k)
    for k,(lo,hi) in limits.items():
        require(city_plan.integer(obj[k],lo,hi),label+'参数须为 %d–%d 的整数 '%(lo,hi)+k)


def _floors(item,p):
    """主附楼的楼层上限分别取值。退台、院墙的实际可选楼层将在读取楼板后复核。"""
    ident=item['id']
    require(isinstance(ident,str) and FACE_ID.fullmatch(ident),'立面编号无效')
    lo,hi=item['fromFloor'],item['toFloor']
    limit=p['annexFloors'] if ident.startswith('annex_') else p['floors']
    require(city_plan.integer(lo,1,limit) and city_plan.integer(hi,lo,limit)
            and item['startPct']<item['endPct'],'立面楼层或起止位置无效 '+ident)
    return range(lo,hi+1)


def _check_zones(zones,floors):
    require(isinstance(zones,list) and len(zones)<=2,'最多设置裙房和顶部两个色带')
    occupied=set()
    for zone in zones:
        _fields(zone,{'fromFloor','toFloor'},{'id':ZONE_IDS,'material':MATERIALS},{},'建筑色带')
        lo,hi=zone['fromFloor'],zone['toFloor']
        require(city_plan.integer(lo,1,floors) and city_plan.integer(hi,lo,floors)
                and (lo==1 if zone['id']=='podium' else hi==floors),'裙房应从首层开始，顶部应截止顶层')
        levels=range(lo,hi+1)
        require(occupied.isdisjoint(levels),'建筑色带重叠')
        occupied.update(levels)


def _check_piece_table(data,p):
    """同一面允许多条记录。只有楼层及沿墙区间均相交时才冲突，相邻端点可以共用。"""
    pieces=data.get('pieces',[])
    require(isinstance(pieces,list) and len(pieces)<=128,'每栋建筑最多 128 条立面构件')
    occupied={}
    for face in data['faces']:
        _fields(face,{'id','fromFloor','toFloor'},FACE_VALUES,FACE_LIMITS,'立面')
        for level in _floors(face,p):
            key=face['id'],level
            require(key not in occupied,'同一立面的楼层区间重叠 '+face['id'])
            occupied[key]=face
    intervals={}
    uids=set()
    for part in pieces:
        _fields(part,{'id','fromFloor','toFloor','uid','name','enabled'},PIECE_VALUES,PIECE_LIMITS,'立面构件')
        uid,name=part['uid'],part['name']
        require(isinstance(uid,str) and PIECE_UID.fullmatch(uid) and uid not in uids,'立面构件 ID 无效或重复')
        uids.add(uid)
        require(isinstance(name,str) and name.strip() and len(name)<=24 and
                not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]',name),'立面构件名称须为 1–24 个可见字符')
        require(type(part['enabled']) is bool,'立面构件启用选项须为开或关 '+name)
        require(city_plan.integer(part['depthCm'],*PIECE_DEPTHS[part['kind']]),'立面构件进深或外挑尺寸无效 '+name)
        levels=_floors(part,p)
        if not part['enabled']:continue
        require(part['kind'] not in ('window','bay') or part['window']!='solid','窗段和凸窗须选择有玻璃的窗式 '+name)
        for level in levels:
            key=part['id'],level
            face=occupied.get(key)
            require(not face or (face['kind']=='plain' and face['feature']=='none'),
                    '请先将旧立面阳台、走廊或装饰移入构件表 '+name)
            intervals.setdefault(key,[]).append((part['startPct'],part['endPct'],name))
    for (side,level),segments in intervals.items():
        segments.sort()
        for a,b in zip(segments,segments[1:]):
            require(a[1]<=b[0],f'{side} 第 {level} 层构件「{a[2]}」与「{b[2]}」重叠')


def signature(c,p):
    """按 CityPlan.signature 的排序和 UTF-8 哈希追加签名。未启用时保留旧楼原签名。"""
    if 'cityEnvelope' not in c:
        return ''
    data=c['cityEnvelope']
    mass=c.get('cityMassing') or {}
    require(p.get('priority') in ('P1','P2') and (c.get('cityDetail') or {}).get('mode')!='complete'
            and isinstance(mass,dict) and not mass.get('authored'),'逐面立面和屋顶仅支持 P1、P2 参数建筑')
    require(isinstance(data,dict) and set(data)-{'roof','openings','zones','pieces'}=={'version','faces'}
            and city_plan.integer(data['version'],1,1) and isinstance(data['faces'],list)
            and len(data['faces'])<=128 and (data['faces'] or 'roof' in data or 'openings' in data
                                             or data.get('zones') or data.get('pieces')),
            '立面与屋顶数据无效')
    if 'openings' in data:
        openings=data['openings']
        require(isinstance(openings,dict) and set(openings)=={'style','fromFloor'}|OPENING_LIMITS.keys()
                and openings['style'] in OPENING_STYLES and city_plan.integer(openings['fromFloor'],2,p['floors'])
                and all(city_plan.integer(openings[k],lo,hi) for k,(lo,hi) in OPENING_LIMITS.items()),
                '视差窗遮罩的起始楼层、样式、大小或偏移无效')
    if 'roof' in data:
        roof=data['roof']
        _fields(roof,ROOF_FLAGS|{'heightCm'},ROOF_VALUES,ROOF_LIMITS,'屋顶')
        require(all(type(roof[k]) is bool for k in ROOF_FLAGS),'屋顶选项须为布尔值')
        limits=(35,100) if roof['mode']=='garden' else (110,300)
        require(city_plan.integer(roof['heightCm'],*limits),'种植池或机组高度超限')
    _check_zones(data.get('zones',[]),p['floors'])
    _check_piece_table(data,p)
    raw=json.dumps(data,sort_keys=True,separators=(',',':'),allow_nan=False,ensure_ascii=False).encode()
    h=2166136261
    for octet in raw:
        h=((h^octet)*16777619)&0xffffffff
    return '|env=%08x'%h


def _role(item):
    return 'env_'+item['material']+'_'+item['color'][1:].upper()


@lru_cache(maxsize=8)
def _rows(raw):
    # 室内墙可以合法命名为 env 或 crown。只在楼层后的专用段识别外立面与屋顶。
    edited,plain=[],[]
    for row in json.loads(raw):
        if row[1].startswith('env_') or PART.match(row[0]) or PIECE.match(row[0]):
            edited.append(row)
        elif row[1] in ('wall','base'):
            plain.append(row[0])
    return edited,plain


def _sections(c,p):
    """按楼层定位真实轮廓。退台、不同楼翼及内院均延续前端的边序，首层直弦只替换入口层。"""
    mass=c.get('cityMassing')
    if not mass:
        yield 1,p['floors'],c['planFootprintsCm'][:1]
        return
    chord=mass.get('entryChord')
    for tier in mass['tiers']:
        lo,hi=tier['fromFloor'],tier['toFloor']
        loops=[loop for region in tier['regions'] for loop in region['ringsCm']]
        if chord and lo==1:
            split=list(loops)
            i=sum(len(k['ringsCm']) for k in tier['regions'][:chord['region']])
            start=chord['start']
            ring=loops[i][start:]+loops[i][:start]
            split[i]=ring[:1]+ring[chord['segments']:]
            yield 1,1,split
            lo=2
        if lo<=hi:
            yield lo,hi,loops


def _catalog(c,p,axes=None):
    """(面编号, 楼层) 映射到实体模块使用的墙段键。"""
    catalog={}
    def register(name,lo,hi,*keys,line=None):
        if axes is not None and line:
            (x,y),(a,b)=line
            length=math.hypot(a-x,b-y)
            require(length>0,'立面轮廓含重复点')
            axes[name]=x,y,(a-x)/length,(b-y)/length,length,math.degrees(math.atan2(b-y,a-x))
        for n in range(lo,hi+1):
            catalog[name,n]=keys
    if not (c.get('cityMassing') or c.get('cityLotFit')):
        a,b=p['widthCm']/2,p['depthCm']/2
        corners=((-a,-b),(a,-b),(a,b),(-a,b))
        for i,side in enumerate(('front','right','back','left')):
            register(side,1,p['floors'],side,line=(corners[i],corners[(i+1)%4]))
        if p['corner']!='square' and p['radiusCm']>0:
            for index in {'left':(0,),'right':(1,),'front':(0,1),'all':range(4)}[p['corners']]:
                name='corner%d'%index
                register(name,1,p['floors'],name)
        if p['annex']!='none':
            if axes is not None:
                require(len(c['planFootprintsCm'])>=2 and len(c['planFootprintsCm'][1])==4,'附楼轮廓缺失')
                wing=c['planFootprintsCm'][1]
            for i,side in ((0,'front'),(3,'sideL'),(1,'sideR')):
                line=(wing[i],wing[(i+1)%4]) if axes is not None else None
                register('annex_'+side,1,p['annexFloors'],side,line=line)
        return catalog
    # 入口以既有门线和朝向为准，不用 AABB 推测临街边。
    ex,ey,angle=c['cityEntranceCm']
    inset=p['recessCm'] if p['recess'] in ('arcade','both') else 0
    for section,(lo,hi,loops) in enumerate(_sections(c,p)):
        edge=0
        for loop in loops:
            for i,(x,y) in enumerate(loop):
                a,b=loop[(i+1)%len(loop)]
                length=math.hypot(a-x,b-y)
                require(length>0,'立面轮廓含重复点')
                u,v=(a-x)/length,(b-y)/length
                along=u*(ex-x)+v*(ey-y)
                label='edge%d'%edge
                if (section==0 and -.02<=along<=length+.02 and
                        abs((ey-y)*u-(ex-x)*v-inset)<.05 and
                        abs(math.remainder(angle-math.degrees(math.atan2(v,u)),360))<.01):
                    register('front',lo,hi,'front',label,line=((x,y),(a,b)))
                else:
                    register('e%d_%d'%(section,edge),lo,hi,label,line=((x,y),(a,b)))
                edge+=1
    return catalog


def _paint(*selection):
    """局部构件、分层立面、建筑色带依次回退，空值表示沿用整栋墙材。"""
    return next((_role(item) for item in selection if item and item['material']!='inherit'),None)


def _check_paint(key,role,expected):
    if role.startswith('env_'):
        require(role==expected,'立面饰面与配色层级不一致 '+key)
    elif role in ('wall','base'):
        require(not expected,'立面未应用指定饰面 '+key)


def _check_pieces(c,p,parts,rows,catalog,rules,zones,levels,axes):
    """按稳定编号核对实际输出。真实窗、退台墙及附楼连接带两侧仍属于同一条记录。"""
    expected={}
    setback=(c.get('cityMassing') or {}).get('clearanceCm',(c.get('cityLotFit') or {}).get('setbackCm',math.inf))
    for item in parts:
        name=item['id']
        owner='annex' if name.startswith('annex_') else 'main'
        for n in _floors(item,p):
            require((name,n) in catalog and not name.startswith('corner'),'构件所在立面不存在或只能换材质 '+name)
            if not item['enabled']:continue
            if item['kind'] in ('project','bay'):
                require(item['depthCm']<=setback,'外挑深度超过地块退距 '+item['name'])
            face=rules.get((owner,n,catalog[name,n][0]))
            expected[owner,n,'u-'+item['uid']]=item,_paint(item,face,zones.get(n))
    observed=set()
    segments={}
    for row in rows:
        key,role,shape,x,y,z,w,d,h,yaw,n,hit=row
        match=PIECE.match(key)
        uid,_,tail=key[match.end():].partition('/')
        group=match[1],n,uid
        require(group in expected and shape=='box' and tail,'立面构件与启用的楼层、编号或主附楼不符 '+key)
        item,material=expected[group]
        _check_paint(key,role,material)
        require(z-h/2>=levels[n-1]-.01 and z+h/2<=levels[n]+.01,'立面构件超出所在楼层 '+key)
        # 门套自带 l、r 两侧墙段，不要将其与附楼切开的同名片段混淆。
        split=item['id']==p['annex'] and n<=p['annexFloors'] and tail.startswith(('l/','r/'))
        suffix=tail[0] if split else ''
        tag=tail[2:] if split else tail
        observed.add(group)
        segments.setdefault((group,suffix),[]).append((tag,row))
    # 连接带可能遮挡一部分楼层；其余楼层必须实际装配，每条启用记录至少出现一次。
    for owner,n,uid in expected.keys()-observed:
        item=expected[owner,n,uid][0]
        require(owner=='main' and item['id']==p['annex'] and n<=p['annexFloors'] and
                any(k[2]==uid for k in observed),'立面构件在指定楼层没有对应装配 '+item['name'])
    caps={tier['toFloor'] for tier in (c.get('cityMassing') or {}).get('tiers',[])} or {p['floors']}
    for (group,_),segment in segments.items():
        owner,n,uid=group
        cap=n==p['annexFloors'] if owner=='annex' else n in caps
        lo=levels[n-1]+(3 if n==1 else 18)
        hi=levels[n]-(16 if cap else 0)
        item=expected[group][0]
        _check_segment(item,segment,n,lo,hi,axes[item['id']])


def _check_segment(item,segment,n,lo,hi,axis):
    """分别复核每段的底板、回墙、门窗及栏杆。"""
    kind=item['kind']
    depth=item['depthCm']
    inset=kind in ('balcony','walk')
    gallery=inset or kind=='project'
    x0,y0,u,v,length,angle=axis
    required={'beam','jambL','jambR'} if gallery else set()
    if inset:required.update(('returnL','returnR'))
    if kind=='project':required.add('project/deck')
    if kind=='bay':required.update(('bay/sill','bay/head','bay/returnL','bay/returnR'))
    has_window=False
    if kind=='walk':required.add('walk/beam')
    if kind=='project' or inset and n>1:
        # 外挑阳台三面防护，内收段左右已有回墙。
        rails=('','sideL/','sideR/') if kind=='project' else ('',)
        panels={'glass':['infill'],'solid':['panel'],'metal':['bar1','bar2','bar3','bar4']}
        for prefix in rails:
            required.update('balcony/'+prefix+tag for tag in ('foot','cap',*panels[item['rail']]))
    if item['feature']!='none':required.add(item['feature'])
    for tag,row in segment:
        key,role,shape,x,y,z,w,d,h,yaw,level,hit=row
        if '/finish/' in key:
            require(not hit,'临街饰条不得添加碰撞 '+key)
            continue
        along=(x-x0)*u+(y-y0)*v
        normal=(y-y0)*u-(x-x0)*v
        require(abs(math.remainder(yaw-angle,360))<.01 and along>=w/2-.02 and along<=length-w/2+.02,
                '立面构件朝向或位置超出对应墙段 '+key)
        family=tag.split('/',1)[0]
        wall=role in ('wall','base') or role.startswith('env_')
        if family in FACE_VALUES['feature']:
            require(family==item['feature'] and d<=item['projectionCm']+.01,'立面构件装饰或出挑深度不符 '+key)
            required.discard(family)
        elif family=='project':
            require(kind=='project' and tag=='project/deck' and role=='floor' and hit and w>=180 and
                    h==(3 if n==1 else 16) and abs(z+h/2-lo)<.01 and abs(d-depth)<.01 and abs(normal+d/2)<.02,
                    '外挑阳台底板进深、标高或碰撞不符 '+key)
        elif family=='bay':
            require(kind=='bay' and hit and wall and tag in ('bay/sill','bay/head','bay/returnL','bay/returnR'),
                    '凸窗构件类型或碰撞不符 '+key)
            if tag in ('bay/sill','bay/head'):
                require(h==16 and w>=140 and abs(d-depth)<.01 and abs(normal+d/2)<.02 and
                        abs(z-(lo+8 if tag=='bay/sill' else hi-8))<.01,'凸窗上下收口尺寸不符 '+key)
            else:
                require(w==20 and d==depth+20 and abs(normal+d/2-20)<.02 and
                        abs(h-(hi-lo-32))<.01 and abs(z-(hi+lo)/2)<.01,
                        '凸窗回墙尺寸或标高不符 '+key)
        elif tag in ('returnL','returnR'):
            require(inset and hit and wall and w==20 and d==depth+20 and abs(normal-d/2)<.02 and abs(h-(hi-lo))<.01,
                    '内收回墙深度、高度或碰撞不符 '+key)
        elif tag in ('jambL','jambR','beam','door/leaf'):
            require(hit and (wall if tag=='beam' else role=='door'),'门洞围护材质或碰撞不符 '+key)
        elif family=='walk':
            require(kind=='walk','走廊与构件类型不符 '+key)
        elif family=='balcony':
            require(gallery,'护栏与构件类型不符 '+key)
            end=tag.rsplit('/',1)[-1]
            if end!='edge':require(hit,'护栏缺少碰撞 '+key)
            if end=='cap':
                require(role=='rail' and h==6 and abs(z+3-lo-item['railCm'])<.01,'扶手材质或高度不符 '+key)
            if end in ('infill','panel'):
                require(h==item['railCm']-14 and (item['rail']=='glass' and role=='glass' if end=='infill'
                        else item['rail']=='solid' and wall),'护栏材质或高度不符 '+key)
            if end.startswith('bar'):
                require(item['rail']=='metal' and role=='rail','金属栏杆材质不符 '+key)
        elif role=='glass':
            require(hit and tag.endswith('glass'),'窗玻璃碰撞或键不符 '+key)
            has_window=True
        required.discard(tag)
    require(has_window or kind not in ('bay','window'),'窗段或凸窗没有有效玻璃 '+item['name'])
    require(not required,'立面构件缺少必要部件 '+item['name']+' / '+', '.join(sorted(required)))


def _check_faces(c,p,data,rows,plain):
    axes={} if data.get('pieces') else None
    catalog=_catalog(c,p,axes)
    levels=(c.get('cityMassing') or {}).get('levelsCm') or [0]+[
        p['groundCm']+i*p['floorCm'] for i in range(p['floors'])]
    zones={n:zone for zone in data.get('zones',[]) for n in range(zone['fromFloor'],zone['toFloor']+1)}
    rules={}
    expected=set()
    for face in data['faces']:
        name=face['id']
        if name.startswith('corner'):
            require(face['kind']=='plain' and face['feature']=='none' and face['window']=='inherit',
                    '转角仅支持调整饰面')
        if face['kind']!='plain':expected.add((name,face['fromFloor'],'returnL'))
        if face['feature']!='none':expected.add((name,face['fromFloor'],face['feature']))
        owner='annex' if name.startswith('annex_') else 'main'
        for n in range(face['fromFloor'],face['toFloor']+1):
            require((name,n) in catalog,'此楼层没有对应立面 '+name)
            for tag in catalog[name,n]:
                rules[owner,n,tag]=face
            rules[owner,n,'env/'+name]=face
    # 已改色的墙不应悄悄落回整栋默认材质。未命中选区的构件保持原样。
    for key in plain:
        fields=key.split('/')
        if len(fields)<4 or not re.fullmatch(r'f[0-9]{1,2}',fields[1]):continue
        tag=fields[3] if fields[2] in ('real','finish') else fields[2]
        item=rules.get((fields[0],int(fields[1][1:]),tag))
        if item or zones and FACADE_TAG.fullmatch(tag):
            _check_paint(key,'wall',_paint(item,zones.get(int(fields[1][1:]))))
    returns={}
    pieces=[]
    for row in rows:
        key,role,shape=row[:3]
        n=row[10]
        fields=key.split('/')
        require(len(fields)>=4 and fields[1]=='f%d'%n,'立面子件楼层无效 '+key)
        if PIECE.match(key):
            pieces.append(row)
            continue
        if fields[2]=='env':
            require(len(fields)>=6 and shape=='box','立面增设构件无效 '+key)
            tag='env/'+fields[3]
        else:
            require(role.startswith('env_') and '/env/' not in key,'立面子件键无效 '+key)
            tag=fields[3] if fields[2] in ('real','finish') else fields[2]
        item=rules.get((fields[0],n,tag))
        require(item or (n in zones and FACADE_TAG.fullmatch(tag) and fields[0] in ('main','annex')),
                '立面子件缺少对应设置 '+key)
        _check_paint(key,role,_paint(item,zones.get(n)))
        if fields[2]!='env':continue
        name=item['id']
        require(fields[4] in catalog[name,n],'外饰与对应立面不匹配 '+key)
        require(row[5]-row[8]/2>=levels[n-1]-.01 and row[5]+row[8]/2<=levels[n]+.01,
                '立面增设构件超出指定楼层 '+key)
        part=fields[6] if fields[5] in ('l','r','court') and len(fields)>6 else fields[5]
        if part==item['feature'] and part!='none':
            require(row[7]<=item['projectionCm']+.01,'立面构件超过设置的出挑深度 '+key)
            expected.discard((name,item['fromFloor'],part))
            continue
        require(item['kind']!='plain' and part in ('balcony','walk','door','returnL','returnR')
                and (part!='walk' or item['kind']=='walk'),'内收构件与立面模式不匹配 '+key)
        if part in ('returnL','returnR'):
            require(row[11] and row[6]==20 and row[7]==item['depthCm']+20,'内收回墙深度或碰撞不符 '+key)
            returns.setdefault(key.rsplit('/',1)[0],set()).add(part)
            expected.discard((name,item['fromFloor'],part))
        if part=='balcony' and fields[-1] in ('infill','panel','cap'):
            rail={'infill':'glass','panel':'solid'}.get(fields[-1],item['rail'])
            height=6 if fields[-1]=='cap' else item['railCm']-14
            require(row[11] and item['rail']==rail and row[8]==height and
                    (fields[-1]!='infill' or role=='glass'),'栏杆材质、高度或碰撞不符 '+key)
    require(not expected and all(len(pair)==2 for pair in returns.values()),'立面装饰、走廊或阳台缺少对应构件')
    if pieces or data.get('pieces'):
        _check_pieces(c,p,data.get('pieces',[]),pieces,catalog,rules,zones,levels,axes)


def check(c,p,raw):
    if 'cityEnvelope' not in c:
        if any(token in raw for token in ('/env/','/crown/','/part/','"env_','\\')):
            require(not _rows(raw)[0],'缺少逐面立面或屋顶编辑数据')
        return
    data=c['cityEnvelope']
    roof=data.get('roof')
    rows,plain=_rows(raw)
    crown=[r for r in rows if '/crown/' in r[0]]
    facade=[r for r in rows if '/crown/' not in r[0]]
    if data['faces'] or facade or data.get('zones') or data.get('pieces'):
        _check_faces(c,p,data,facade,plain)
    require(bool(roof)==bool(crown),'屋顶设置与装配表不一致')
    if roof:
        _check_roof(c,p,roof,crown)


def _check_roof(c,p,roof,rows):
    """先确认整块平台的退距，再按平台局部坐标验算各实例。逐件遍历复杂屋面会拖慢实时预览。"""
    n=p['floors']
    mass=c.get('cityMassing')
    top=mass['levelsCm'][-1] if mass else p['groundCm']+(n-1)*p['floorCm']
    regions=mass['tiers'][-1]['regions'] if mass else [{'ringsCm':c['planFootprintsCm'][:1]}]
    cores=[poly for lo,hi,poly in city_access.core_clearances(c) if lo<=n<=hi]
    tag='main/f%d/crown/'%n
    garden=roof['mode']=='garden'
    family='bed' if garden else 'unit'
    deck=next((r for r in rows if r[0]==tag+'deck'),None)
    require(deck and abs(deck[5]-top-1)<.01 and deck[8]==2 and not deck[11],'缺少有效的屋顶平台')
    require(roof['direction']=='auto' or deck[9]==(0 if roof['direction']=='x' else 90),
            '屋顶平台轴向与设置不符')
    cx,cy=deck[3:5]
    a=math.radians(deck[9])
    u,v=math.cos(a),math.sin(a)
    dx,dy=deck[6]/2,deck[7]/2
    margin=roof['setbackCm']-.02
    require(any(city_plan._fits_slab(reg,cx,cy,u,v,-dx-margin,dx+margin,-dy-margin,dy+margin)
                for reg in regions),'屋顶平台越过退距、楼板或天井')
    poly=[(cx+i*dx*u-j*dy*v,cy+i*dx*v+j*dy*u) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    require(not any(city_plan._overlaps(poly,core) for core in cores),'屋顶平台占用井道或前室')
    body=_role(roof)
    bodies=set()
    options=set()
    for key,role,shape,x,y,z,w,d,h,yaw,level,hit in rows:
        require(level==n and key.startswith(tag) and shape=='box'
                and z-h/2>=top-.01 and z+h/2<=top+480.01,'屋顶部件的楼层或高度无效 '+key)
        require(role==body or role in ROOF_PALETTE,'屋顶部件饰面不符 '+key)
        angle=math.radians(yaw-deck[9])
        co,si=abs(math.cos(angle)),abs(math.sin(angle))
        require(abs((x-cx)*u+(y-cy)*v)+(w*co+d*si)/2<=dx+.02 and
                abs((y-cy)*u-(x-cx)*v)+(d*co+w*si)/2<=dy+.02,'屋顶部件越出平台 '+key)
        path=key[len(tag):]
        if key.endswith('/body'):
            require(role==body and hit and abs(h-roof['heightCm']+(12 if garden else 26))<.01
                    and abs(z-h/2-top-(8 if garden else 20))<.01,'屋顶主体饰面、高度或碰撞不符 '+key)
            bodies.add(key)
        if path.endswith('/walk'):
            require(d==roof['aisleCm'] and not hit,'屋顶通道净宽或碰撞不符')
            options.add('walk')
        if '/shade' in path:options.add('canopy')
        if '/seat' in path:options.add('seats')
        if path.startswith(('north/','south/','end')):options.add('screen')
        if path.startswith('service'):options.add('pipes')
    expected={'canopy','seats'} if garden else {'screen','pipes'}
    require(options=={'walk'}|{k for k in expected if roof[k]},'屋顶通道或附件不符')
    require(1<=len(bodies)<=roof['count'] and
            bodies=={tag+family+str(i+1)+'/body' for i in range(len(bodies))},'屋顶种植池或机组编号与数量不符')
