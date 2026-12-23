"""P1 楼层、楼梯和电梯的回放校验。仅标准库，UE 重开时不依赖 Node 或原始图纸。"""
from __future__ import annotations
from functools import lru_cache
import json
import math
import re


def _require(ok,message):
    if not ok:
        raise ValueError(message)


_STAIRS = dict(flights=2,widthCm=155,treadCm=28,riseCm=17,landingCm=165,
               doorSide='front',doorWidthCm=200,doorOffsetCm=0)
_SHARED = dict(vestibuleCm=0,vestibuleSide='front',vestibuleDoorCm=120,vestibuleOffsetCm=0)
_LIMITS = dict(flights=(1,3),widthCm=(105,220),treadCm=(24,38),riseCm=(14,19),landingCm=(125,280),
               doorWidthCm=(90,220),doorOffsetCm=(-600,600),vestibuleCm=(0,500),vestibuleDoorCm=(90,220),
               vestibuleOffsetCm=(-600,600))
_SIDES = ('front','left','right')


def spec_schema():
    """可选的通行细部。旧工程和 UE 活动电梯的井道、轿门尺寸继续沿用原值。"""
    fields={k:dict(type='integer',minimum=a,maximum=b) for k,(a,b) in _LIMITS.items()}
    fields.update({k:dict(type='string',enum=list(_SIDES)) for k in ('doorSide','vestibuleSide')})
    fields['skipFloors']=dict(type='array',minItems=0,maxItems=40,items=dict(type='integer',minimum=1,maximum=40))
    return dict(type='object',properties=fields,required=[],additionalProperties=False)


def _options(c):
    opts=dict(_SHARED,skipFloors=[])
    if c['kind']=='stairs':
        opts.update(_STAIRS)
    spec=c.get('spec',{})
    _require(isinstance(spec,dict) and spec.keys()<=opts.keys(),'楼梯或电梯的细部字段无效')
    for key,value in spec.items():
        if key=='skipFloors':
            _require(isinstance(value,list) and len(value)<=40 and
                     all(type(i) is int and c['fromFloor']<=i<=c['toFloor'] for i in value)
                     and sorted(set(value))==value,'跳过的站点不合法')
        elif key.endswith('Side'):
            _require(value in _SIDES,'门应开在正面、左侧或右侧')
        else:
            lo,hi=_LIMITS[key]
            _require(type(value) is int and lo<=value<=hi,'楼梯或前室尺寸不合法 '+key)
    opts.update(spec)
    if opts.get('doorSide','front')!='front' and 'doorWidthCm' not in spec:
        opts['doorWidthCm']=min(120,opts['landingCm']-20)
    if opts['vestibuleCm']:
        _require(opts['vestibuleCm']>=160 and opts.get('doorSide','front')=='front',
                 '带前室的内门须朝向正面，前室进深至少 160 cm')
    return opts


def _stops(c,floors):
    options=_options(c)
    return [n for n in floors if c['fromFloor']<=n<=c['toFloor'] and n not in options['skipFloors']]


def signature(c,p):
    plan=c.get('cityAccess')
    if plan is None:
        return ''
    _require(isinstance(plan,dict) and set(plan)=={'version','openFloors','cores'} and
             type(plan['version']) is int and plan['version']==1 and p.get('priority')=='P1'
             and c.get('cityMassing'),'楼层通行计划需要 P1 体块')
    floors,items=plan['openFloors'],plan['cores']
    _require(isinstance(floors,list) and all(type(f) is int and 1<=f<=p['floors'] for f in floors)
             and sorted(set(floors))==floors and (not floors or floors[0]==1)
             and (p.get('interior') in ('lobby','shop'))==bool(floors)
             and isinstance(items,list) and len(items)<=12,'请检查开放楼层和临街入口')
    keys=('id','kind','xCm','yCm','yawDegrees','fromFloor','toFloor')
    text=[]
    ids=set()
    served={1}
    for s in items:
        _require(isinstance(s,dict) and set(s)-{'spec'}==set(keys)
                 and isinstance(s['id'],str) and re.fullmatch(r'[a-z][a-z0-9_-]{0,23}',s['id'])
                 and s['id'] not in ids and s['kind'] in ('stairs','lift')
                 and all(type(s[k]) is int and abs(s[k])<=15000 for k in keys[2:])
                 and abs(s['yawDegrees'])<=180 and 1<=s['fromFloor']<s['toFloor']<=p['floors'],
                 '楼梯或电梯的编号、位置、旋转或服务范围无效')
        stops=_stops(s,floors)
        _require(len(stops)>=2,'每处楼梯或电梯至少要连接两个开放楼层')
        served.update(stops)
        ids.add(s['id'])
        suffix=','+json.dumps(s['spec'],sort_keys=True,separators=(',',':')) if 'spec' in s else ''
        text.append(','.join(str(s[k]) for k in keys)+suffix)
    _require(set(floors)<=served,'存在未连通的开放楼层')
    if any('spec' in s for s in items):
        reachable={1}
        for _ in items:
            for core in items:
                stops=_stops(core,floors)
                if reachable.intersection(stops):
                    reachable.update(stops)
        _require(set(floors)<=reachable,'开放楼层没有可换乘的首层通路')
    return '|access=1:'+','.join(map(str,floors))+':'+';'.join(text)


def _covers(rows,x,y):
    for r in rows:
        a=math.radians(r[9])
        co,si=math.cos(a),math.sin(a)
        dx,dy=x-r[3],y-r[4]
        u,v=(co*dx+si*dy)/r[6],(co*dy-si*dx)/r[7]
        if abs(u)<=.50001 and abs(v)<=.50001 and (r[2]=='box' or u+v<=.00001):
            return True
    return False


def _core_dimensions(c,s,stops,z):
    """新旧井道按同一套踏步输入计算外接尺寸，旧楼梯最少七级。"""
    count=s.get('flights',2)
    rise,b,land=s.get('riseCm',17),s.get('widthCm',155),s.get('landingCm',165)
    steps=max(5 if 'spec' in c else 7,max(math.ceil((z(n+1)-z(n))/(rise*count)-1e-7)
                                        for n in range(stops[0],stops[-1])))
    run=(steps-1)*s.get('treadCm',28)
    if c['kind']=='lift':
        return steps,run,130,130
    return steps,run,b+10+(run/2 if count==3 else 5),10+(land+run+(b if count==3 else land))/2


def core_clearances(building):
    """灰空间铺地需避开井道和前室。与 CityAccess.dimensions 一致，沿四边保留 12 cm。"""
    plan=building.get('cityAccess') or {}
    for c in plan.get('cores',[]):
        levels=building['cityMassing']['levelsCm']
        def z(n):
            return math.floor((levels[n-1]+(3 if n==1 else 18))*1000+.5)/1000
        s=_options(c)
        stops=_stops(c,plan['openFloors'])
        _require(len(stops)>=2,'每处通行设施至少需要两个停靠站')
        _,_,w,d=_core_dimensions(c,s,stops,z)
        a=math.radians(c['yawDegrees'])
        u,v=math.cos(a),math.sin(a)
        left,right,front,back=-w-12,w+12,-d-s['vestibuleCm']-12,d+12
        yield stops[0],stops[-1],[(c['xCm']+u*x-v*y,c['yCm']+v*x+u*y)
            for x,y in ((left,front),(right,front),(right,back),(left,back))]


def _detail_geometry(c,stops,levels,caps,z):
    """独立验算通行净宽、前室与各级碰撞。尺寸或门位变更不能继续使用旧装配表。"""
    s=_options(c)
    low,high=stops[0],stops[-1]
    lift=c['kind']=='lift'
    count=s.get('flights',2)
    b=s.get('widthCm',155)
    unit=s.get('treadCm',28)
    land=s.get('landingCm',165)
    v=s['vestibuleCm']
    steps,run,w,d=_core_dimensions(c,s,stops,z)
    left,right=-w+10,w-10
    mid=right-b
    start=-d+10+land
    end=start+run
    side=s.get('doorSide','front')
    portal=(side,s.get('doorWidthCm',140),s.get('doorOffsetCm',0)+(0 if side=='front' else -d+10+land/2))
    outer=(s['vestibuleSide'],s['vestibuleDoorCm'],
           s['vestibuleOffsetCm']+(0 if s['vestibuleSide']=='front' else -d-(v-10)/2))
    _require(abs(s.get('doorOffsetCm',0))+portal[1]/2<=(w-20 if side=='front' else land/2-10),
             '楼梯门超出本层平台')
    _require(not v or abs(s['vestibuleOffsetCm'])+outer[1]/2<=(w-20 if outer[0]=='front' else (v-10)/2-10),
             '前室门超出可用墙段')
    for n in range(low,high+1):
        opened=n in stops
        ceiling=levels[n]-(16 if n in caps else 0)-z(n)
        h=ceiling if n==high else z(n+1)-z(n)
        _require(h>215 and ceiling>215,'楼层高度不足以布置通行门洞')
        boxes={}
        def put(name,role,x0,x1,y0,y1,z0,z1):
            boxes[name]=(role,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,x1-x0,y1-y0,z1-z0)
        def wall(name,which,y,a,b,door):
            vest=name.startswith('vest')
            top=ceiling if vest else h
            def panel(k,role,l,r,z0,z1):
                if which=='front':
                    put(k,role,l,r,y,y+10,z0,z1)
                elif which=='left':
                    put(k,role,-w,-w+10,l,r,z0,z1)
                else:
                    put(k,role,w-10,w,l,r,z0,z1)
            if not opened or door[0]!=which:
                panel(name,'wall',a,b,0,top)
            else:
                key='vest' if vest else ''
                panel(key+'frontL','base',a,door[2]-door[1]/2,0,215)
                panel(key+'frontR','base',door[2]+door[1]/2,b,0,215)
                panel(key+'lintel','wall',a,b,215,top)
        wall('left','left',0,-d,d,portal)
        wall('right','right',0,-d,d,portal)
        wall('front' if opened else 'closed','front',-d,left,right,portal)
        put('back','wall',left,right,d-10,d,0,h)
        if v and opened:
            wall('vestLeft','left',0,-d-v+10,-d,outer)
            wall('vestRight','right',0,-d-v+10,-d,outer)
            wall('vestFront','front',-d-v,-w,w,outer)
        if not lift:
            if n!=low:
                put('landing','floor',left,right,-d+10,start,-18,0)
                if count==1:
                    put('landingBack','floor',left,right,end,d-10,-18,0)
                    put('passage','floor',mid,right,start,end,-18,0)
            if n==high:
                put('guard','rail',left,-mid,start,start+9,0,115)
                put('rail','rail',-mid,mid,start,end,0,115)
                if count==3:
                    put('railBack','rail',-mid,mid,end,end+8,0,115)
            else:
                span=h/count
                step=span/steps
                if n==low:
                    if count==1:
                        put('under','base',left,-mid,end-8,end,0,h-2*step-8)
                    else:
                        put('under','base',mid,right,start,start+8,0,h-2*step-8)
                put('spine','wall',-mid,mid,start,end,0,h)
                if count==3:
                    put('landingBack','floor',left,-mid,end,d-10,span-18,span)
                    put('landingRight','floor',mid,right,end,d-10,2*span-18,2*span)
                elif count==2:
                    put('landingBack','floor',left,right,end,d-10,span-18,span)
                for i in range(steps-1):
                    top=(i+1)*step
                    ay,by,ax=start+i*unit,end-i*unit,-mid+i*unit
                    put('up'+str(i),'floor',left,-mid,ay,ay+unit,top-step-8,top)
                    if count==3:
                        put('cross'+str(i),'floor',ax,ax+unit,end,d-10,span+top-step-8,span+top)
                    if count!=1:
                        put('return'+str(i),'floor',mid,right,by-unit,by,h-span+top-step-8,h-span+top)
        yield n,w,d,boxes


@lru_cache(maxsize=8)
def _verify(raw,encoded,levels,caps=()):
    a=json.loads(encoded)
    rows=json.loads(raw)
    byid={row[0]:row for row in rows}
    floor_rows={}
    for r in rows:
        if r[0].startswith('main/f%d/'%r[10]) and ('/slab/' in r[0] or '/roof/' in r[0]):
            floor_rows.setdefault((r[10],'/roof/' in r[0]),[]).append(r)
        if '/real/' in r[0]:
            _require(r[10] in a['openFloors'],'封闭楼层错误使用了室内透窗')
    def z(n):
        return math.floor((levels[n-1]+(3 if n==1 else 18))*1000+.5)/1000
    lifts=[]
    visited=set()
    checked=set()
    detailed={s['id'] for s in a['cores'] if 'spec' in s}
    for s in a['cores']:
        stop=_stops(s,a['openFloors'])
        _require(len(stop)>=2,'每处通行设施至少需要两个停靠站')
        lift=s['kind']=='lift'
        x,y,angle=s['xCm'],s['yCm'],s['yawDegrees']
        co,si=math.cos(math.radians(angle)),math.sin(math.radians(angle))
        solved={n:(w,d,boxes) for n,w,d,boxes in _detail_geometry(s,stop,levels,caps,z)} if 'spec' in s else {}
        for n in range(stop[0],stop[-1]+1):
            tag='main/f%d/access/%s/'%(n,s['id'])
            def panel(k):
                row=byid.get(tag+k)
                _require(row is not None and row[10]==n and row[11] and row[2]=='box',
                         '第 %d 层缺少有效的通行构件 %s'%(n,tag+k))
                return row
            if solved:
                w,d,boxes=solved[n]
                for key,(role,u,v,t,dx,dy,dz) in boxes.items():
                    r=panel(key)
                    wanted=(x+co*u-si*v,y+si*u+co*v,z(n)+t,dx,dy,dz)
                    _require(r[1]==role and abs(math.remainder(r[9]-angle,360))<.01 and
                             all(abs(i-j)<.01 for i,j in zip(r[3:9],wanted)),
                             '楼梯、电梯或前室尺寸与参数不符 '+tag+key)
                    checked.add(tag+key)
            else:
                wall=panel('left')
                width=260 if lift else 340
                _require(abs(wall[3]-(x-co*(width-10)/2))<.01 and abs(wall[4]-(y-si*(width-10)/2))<.01
                         and abs(math.remainder(wall[9]-angle,360))<.01 and abs(wall[5]-wall[8]/2-z(n))<.01
                         and (not lift or abs(wall[7]-260)<.01),'井道装配表与楼层或位置不一致')
                panel('right')
                panel('back')
                if n in stop:
                    panel('frontL')
                    panel('frontR')
                    panel('lintel')
                    _require(tag+'closed' not in byid,'开放层出口被封住')
                else:
                    panel('closed')
                    _require(tag+'frontL' not in byid,'跳过的楼层不应留门')
                if not lift:
                    if n>stop[0]:
                        panel('landing')
                    if n<stop[-1]:
                        panel('up0')
                        panel('return0')
                        panel('landingBack')
                    else:
                        panel('guard')
            visited.add((n,s['id']))
            # 按井内净空检查本层板及上一段可能存在的封顶板，防止旧楼板复写到井道中。
            spots=[(x+co*u-si*v,y+si*u+co*v) for u in (-74,0,74) for v in (-72,0,72)]
            slab=floor_rows.get((n,False),[])
            if solved:
                spots.extend((x+co*u-si*v,y+si*u+co*v) for u in (25-w,w-25) for v in (25-d,d-25))
                length=s['spec'].get('vestibuleCm')
                if n in stop and length:
                    _require(all(_covers(slab,x+co*u-si*v,y+si*u+co*v)
                                 for u in (20-w,0,w-20) for v in (-d-20,-d-length+20)),
                             '前室缺少楼板或与别处的井道重叠')
            if n==stop[0]:
                _require(all(_covers(slab,*q) for q in spots),'通行起始层缺少支撑楼板')
            else:
                prior=floor_rows.get((n-1,True),[])
                _require(not any(_covers(slab,*q) or _covers(prior,*q) for q in spots),'楼板或退台封堵了井道')
        if lift:
            lifts.append(dict(id=s['id'],xCm=x,yCm=y,yawDegrees=angle,
                              stops=[dict(floor=n,zCm=z(n)) for n in stop]))
    for key in byid:
        if '/access/' in key:
            found=re.fullmatch(r'main/f(\d+)/access/([^/]+)/[^/]+',key)
            _require(found and (int(found.group(1)),found.group(2)) in visited,'装配表有多余的楼梯或电梯')
            if found.group(2) in detailed and byid[key][11]:
                _require(key in checked,'井道内出现额外的碰撞构件 '+key)
    return json.dumps(lifts,separators=(',',':'))


def lifts(c):
    return json.loads(_verify(c['cityModules'],json.dumps(c['cityAccess'],sort_keys=True,separators=(',',':')),
                              tuple(c['cityMassing']['levelsCm']),
                              tuple(t['toFloor'] for t in c['cityMassing']['tiers'])))
