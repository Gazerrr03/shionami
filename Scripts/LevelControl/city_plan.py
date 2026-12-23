"""可编辑室内隔墙与灰空间。用厘米参数核对实际门洞和无碰撞铺地，不依赖 Node。"""
import json
import math
import re
import city_access

ID=re.compile(r'[a-z][a-z0-9_]{0,19}')
FINISHES={'plaster':('DFD9CC',240),'oak':('B78255',180),'walnut':('785139',180),'stone':('B2A695',240),
          'concrete':('B5BABF',300),'brick':('996D57',320),'metal':('7B8890',240)}
PANEL=re.compile(r'ip_(plaster|oak|walnut|stone|concrete|brick|metal)_[A-F0-9]{6}')
ZONE_ROLES=frozenset(('zone_stone','zone_wood','zone_soft'))


def panel_role(role):
    return role=='ip_trim' or bool(PANEL.fullmatch(role))


def compile_panels(c,text):
    """把已核对的墙板表转成两种母件加四个逐实例 UV 参数。尺寸、颜色不会派生静态网格。"""
    if not c.get('cityPlan'):
        return text
    rows=json.loads(text)
    walls={(s['floor'],w['id']):w for s in c['cityPlan']['levels'] for w in s['walls']}
    p=c['cityForm']
    for row in rows:
        if not row[1].startswith('ip_'):
            continue
        k,role,_,x,y,z,width,depth,height,yaw,n,_=row
        wall=walls[n,k.split('/')[3]]
        term=k.split('/')[-1]
        u,v=math.cos(math.radians(yaw)),math.sin(math.radians(yaw))
        # 同一直线即使反向续画，也按同一坐标取样。跨门洞、门头使用同一张高度连续的图。
        sign=1 if u>1e-6 or (abs(u)<=1e-6 and v>0) else -1
        left=(x*u+y*v-width*.5)*sign
        row[2]='panel'
        if role=='ip_trim':
            band=0 if term.startswith('base') else 1 if term.startswith('crown') else 3 if term.startswith('end') else 2
            sx,ox=sign*width/100,left/100
            if band==3:
                row[2]='cap'
                if term=='endA':row[9]+=180
                sx,ox=height/100,0.
            elif term in ('left','right'):
                row[2]='jamb'
                sx,ox=height/100,0.
            # 每条上下各留 16px 扩边。只沿 U 重复。
            sy,oy=224/1024,(band*256+16)/1024
        else:
            base,top=floor_z(c,p,n)
            period=max(FINISHES[wall.get('finish','plaster')][1],top-base)
            sx,sy=sign*width/period,height/period
            ox,oy=left/period,(top-z-height*.5+(period-(top-base))*.5)/period
        row.extend([round(sx,8),round(sy,8),round(ox%1,8),round(oy,8)])
    return json.dumps(rows,separators=(',',':'),allow_nan=False)


def expect(ok,msg='室内平面参数无效'):
    if not ok:
        raise ValueError(msg)


def integer(n,lo,hi):
    return type(n) is int and lo<=n<=hi


def point(p):
    return isinstance(p,list) and len(p)==2 and all(integer(x,-30000,30000) for x in p)


def valid_id(s):
    return isinstance(s,str) and ID.fullmatch(s)


def signature(c,p):
    if 'cityPlan' not in c:
        return ''
    a=c['cityPlan']
    expect(isinstance(a,dict) and set(a)=={'version','levels'} and type(a['version']) is int and a['version']==1
           and isinstance(a['levels'],list) and 1<=len(a['levels'])<=40 and p.get('priority')=='P1'
           and p.get('interior') in ('lobby','shop') and (c.get('cityDetail') or {}).get('mode')!='complete',
           '室内平面需要可进入的 P1 建筑')
    raw=json.dumps(a,sort_keys=True,separators=(',',':'),allow_nan=False,ensure_ascii=False).encode()
    expect(len(raw)<850000,'室内平面数据过长')
    h=2166136261
    for v in raw:
        h=((h^v)*16777619)&0xffffffff
    return '|plan=%08x'%h


def floor_z(c,p,n):
    m=c.get('cityMassing')
    if m:
        z,top=m['levelsCm'][n-1:n+1]
        cap=any(t['toFloor']==n for t in m['tiers'])
    else:
        z,top=0,p['groundCm']
        cap=p['floors']==1
    return z+(3 if n==1 else 18),top-(16 if cap else 0)


def inside(x,y,ring):
    hit=False
    for i,(a,b) in enumerate(ring):
        u,v=ring[i-1]
        if (v>y)!=(b>y) and x<u+(a-u)*(y-v)/(b-v):
            hit=not hit
    return hit


def _fits_slab(region,x,y,u,v,left,right,low,high):
    """在构件局部坐标内裁剪楼板边线，拦住四角均在室内、仍跨过凹口或天井的情况。"""
    rings=region['ringsCm']
    for along in (left,(left+right)/2,right):
        for depth in (low,high):
            pt=x+along*u-depth*v,y+along*v+depth*u
            if not inside(*pt,rings[0]) or any(inside(*pt,k) for k in rings[1:]):
                return False
    for ring in rings:
        for i,(px,py) in enumerate(ring):
            ex,ey=ring[i-1]
            dx,dy=ex-px,ey-py
            a,b=(px-x)*u+(py-y)*v,(py-y)*u-(px-x)*v
            lo,hi=0.,1.
            for origin,step,start,end in ((a,dx*u+dy*v,left,right),(b,dy*u-dx*v,low,high)):
                if abs(step)<1e-8:
                    if not start<=origin<=end:lo,hi=1,0
                else:
                    s,t=(start-origin)/step,(end-origin)/step
                    lo,hi=max(lo,min(s,t)),min(hi,max(s,t))
            if lo<=hi:return False
    return True


def _overlaps(a,b):
    """与 CityPlan.overlaps 同一分离轴判定，允许两块铺地共边。"""
    for ring in (a,b):
        for i,(x,y) in enumerate(ring):
            dx,dy=x-ring[i-1][0],y-ring[i-1][1]
            if math.hypot(dx,dy)<1e-6:continue
            p=[dx*t-dy*s for s,t in a]
            q=[dx*t-dy*s for s,t in b]
            if max(p)<=min(q)+.01 or max(q)<=min(p)+.01:
                return False
    return True


def _check_zone(room,n,base,regions,rooms,cores,byid):
    """灰空间只允许图纸虚线或一张 3 mm 铺面。额外的门、围墙和碰撞均不能作为铺地交付。"""
    ring,kind=room['ring'],room['zone']
    expect(isinstance(kind,str) and (kind=='outline' or 'zone_'+kind in ZONE_ROLES),'未知灰空间铺地')
    expect(len(ring)==4,'灰空间须为四角矩形')
    a,b,c,d=ring
    w,h=math.dist(a,b),math.dist(b,c)
    expect(w>=50,'灰空间短边至少 50 cm')
    u,v=(b[0]-a[0])/w,(b[1]-a[1])/w
    depth=(c[1]-a[1])*u-(c[0]-a[0])*v
    expect(abs(depth)>=50 and abs((c[0]-a[0])*u+(c[1]-a[1])*v-w)<=3
           and math.dist(d,(a[0]-v*depth,a[1]+u*depth))<=3,
           '灰空间四角与矩形不符')
    x,y=(a[0]+c[0])/2,(a[1]+c[1])/2
    expect(any(_fits_slab(g,x,y,u,v,-w/2,w/2,-h/2,h/2) for g in regions),'灰空间穿过楼板边缘或天井')
    expect(not any(_overlaps(ring,poly) for lo,hi,poly in cores if lo<=n<=hi),'灰空间占用井道或前室')
    expect(not any(_overlaps(ring,r['ring']) for r in rooms if r is not room),'灰空间与其他房间或区域重叠')
    if kind=='outline':
        return
    key='main/f%d/plan/%s/finish'%(n,room['id'])
    row=byid.pop(key,None)
    expect(row and row[1:3]==['zone_'+kind,'box'] and row[10:]==[n,False],'灰空间铺地缺失、材质不符或含碰撞 '+key)
    values=(x,y,base+.15,w,h,.3,math.degrees(math.atan2(v,u)))
    expect(all(abs(i-j)<.002 for i,j in zip(row[3:10],values)),'灰空间铺地与平面尺寸不符 '+key)


def check(c,p,raw):
    if 'cityPlan' not in c:
        expect('/plan/' not in raw,'缺少室内平面数据')
        return
    levels=c['cityPlan']['levels']
    opened=(c.get('cityAccess') or {}).get('openFloors',[1])
    byid={r[0]:r for r in json.loads(raw) if '/plan/' in r[0]}
    cores=None
    last=0
    for level in levels:
        expect(isinstance(level,dict) and set(level)=={'floor','walls','rooms'})
        n,walls,rooms=level['floor'],level['walls'],level['rooms']
        expect(integer(n,last+1,p['floors']) and n in opened and isinstance(walls,list) and len(walls)<=128
               and isinstance(rooms,list) and len(rooms)<=24,'室内楼层关闭、重复或构件过多')
        last=n
        base,top=floor_z(c,p,n)
        h=top-base
        regions=next((t['regions'] for t in (c.get('cityMassing') or {}).get('tiers',[])
                      if t['fromFloor']<=n<=t['toFloor']),[{'ringsCm':c['planFootprintsCm'][:1]}])
        ids=set()
        for room in rooms:
            expect(isinstance(room,dict) and set(room)-{'zone'}=={'id','name','ring'} and valid_id(room['id'])
                   and room['id'] not in ids and isinstance(room['name'],str) and 1<=len(room['name'])<=28
                   and room['name'].strip() and not re.search(r'[<>\x00-\x1f]',room['name'])
                   and isinstance(room['ring'],list) and 3<=len(room['ring'])<=16 and all(map(point,room['ring'])),
                   '房间名称或边界错误')
            ids.add(room['id'])
        zones=[r for r in rooms if 'zone' in r]
        expect(walls or zones,'室内楼层至少有一段隔墙或一个灰空间')
        if zones:
            if cores is None:
                cores=list(city_access.core_clearances(c))
            for room in zones:
                _check_zone(room,n,base,regions,rooms,cores,byid)
                if n==1 and p.get('recess') in ('arcade','both'):
                    x,y,yaw=c.get('cityEntranceCm') or (p['entryOffsetCm'],-p['depthCm']/2+p['recessCm'],0)
                    u,v=math.cos(math.radians(yaw)),math.sin(math.radians(yaw))
                    expect(all((b-y)*u-(a-x)*v>=-.002 for a,b in room['ring']),'灰空间穿出内收店面')
        for w in walls:
            expect(isinstance(w,dict) and set(w)-{'glazed','finish','tint'}=={'id','a','b','thicknessCm','doors'}
                   and valid_id(w['id']) and w['id'] not in ids and point(w['a']) and point(w['b'])
                   and integer(w['thicknessCm'],8,40) and type(w.get('glazed',False)) is bool
                   and isinstance(w['doors'],list) and len(w['doors'])<=8,'隔墙编号或尺寸错误')
            ids.add(w['id'])
            kind=w.get('finish','plaster')
            expect(isinstance(kind,str) and kind in FINISHES and ('tint' not in w or
                   isinstance(w['tint'],str) and re.fullmatch('#[A-F0-9]{6}',w['tint'])),'未知室内墙材或颜色')
            material='ip_'+kind+'_'+(w['tint'][1:] if 'tint' in w else FINISHES[kind][0])
            x,y=w['a']
            x1,y1=w['b']
            length=math.hypot(x1-x,y1-y)
            expect(length>=40,'隔墙太短')
            u,v=(x1-x)/length,(y1-y)/length
            ang=math.degrees(math.atan2(v,u))
            tag='main/f%d/plan/%s/'%(n,w['id'])
            q=w['thicknessCm']/2
            def xy(l,d):
                return x+l*u-d*v,y+l*v+d*u
            def box(key,role,l,r,a,b,z0,z1,hit=False):
                if r-l<.1 or z1-z0<.1:
                    return
                row=byid.pop(tag+key,None)
                expect(row and row[1:3]==[role,'box'] and row[10:]==[n,hit],'室内装配缺少或替换了 '+tag+key)
                values=(*xy((l+r)/2,(a+b)/2),base+(z0+z1)/2,r-l,b-a,z1-z0,ang)
                expect(all(abs(i-j)<.002 for i,j in zip(row[3:10],values)),'室内几何与平面尺寸不符 '+tag+key)
            expect(any(_fits_slab(g,x,y,u,v,0,length,-q,q) for g in regions),'隔墙穿过楼板边缘或天井')
            if zones:
                panel=[xy(0,-q),xy(length,-q),xy(length,q),xy(0,q)]
                expect(not any(_overlaps(r['ring'],panel) for r in zones),'隔墙横穿灰空间')
            if w.get('glazed'):
                expect(not w['doors'],'玻璃隔断上不能直接开门')
                box('sill','base',0,length,-q,q,0,70,True)
                box('head',material,0,length,-q,q,h-26,h,True)
                box('real/partition' if c.get('cityAccess') else 'partition','glass',0,length,-2,2,70,h-26,True)
                bays=math.ceil(length/165)
                for j in range(bays+1):
                    pos=2+(length-4)*j/bays
                    box('post'+str(j),'frame',pos-2,pos+2,-q,q,70,h-26)
                continue
            box('crownA','ip_trim',.15,length-.15,-q-.9,-q,h-6,h-.1)
            box('crownB','ip_trim',.15,length-.15,q,q+.9,h-6,h-.1)
            for end_at,key in [(0,'endA'),(length,'endB')]:
                if tag+key not in byid:
                    continue
                row=byid[tag+key]
                corner=row[6]>q/3+.05
                span=row[6] if corner else q/3
                width=row[7] if corner else 2*q+1
                expect(not corner or 2*q+.89<=span<=40.91 and abs(width-span-.1)<.003,'内墙包角尺寸异常')
                t=end_at if corner else end_at+(1 if end_at else -1)*(span/2-.15)
                box(key,'ip_trim',t-span/2,t+span/2,-width/2,width/2,.1,h-.1)
            def solid(i,l,r):
                box('wall'+str(i),material,l,r,-q,q,0,h,True)
                box('base%da'%i,'ip_trim',l+.15,r-.15,-q-1.3,-q,0,10)
                box('base%db'%i,'ip_trim',l+.15,r-.15,q,q+1.3,0,10)
            keys=set()
            for d in w['doors']:
                expect(isinstance(d,dict) and set(d)=={'id','widthCm','heightCm','offsetCm','hinge','swing'}
                       and valid_id(d['id']) and d['id'] not in keys and d['hinge'] in ('left','right')
                       and type(d['swing']) is int and d['swing'] in (-1,1) and integer(d['widthCm'],85,260)
                       and integer(d['heightCm'],190,min(320,h-7.999)) and integer(d['offsetCm'],0,40000),
                       '门的尺寸、位置或开启方向错误')
                keys.add(d['id'])
            end=l=0
            for i,d in enumerate(sorted(w['doors'],key=lambda x:x['offsetCm'])):
                a=d['offsetCm']-d['widthCm']/2
                b=a+d['widthCm']
                expect(a-end>=11.99 and b<=length-11.99,'门洞重叠或过于靠近墙端')
                k=d['id']+'/'
                high=d['heightCm']
                solid(i,l,a-4)
                end,l=b,b+4
                box(k+'over',material,a-4,b+4,-q,q,high+4,h,True)
                box(k+'left','ip_trim',a-4,a,-q-1,q+1,0,high,True)
                box(k+'right','ip_trim',b,b+4,-q-1,q+1,0,high,True)
                box(k+'cap','ip_trim',a-4,b+4,-q-1,q+1,high,high+4,True)
                tx=a-2 if d['hinge']=='left' else b+2
                side=d['swing']
                start=side*(q+2)
                tip=side*(q+d['widthCm'])
                box(k+'leaf','door',tx-2,tx+2,min(start,tip),max(start,tip),1,high-1,True)
                box(k+'handle','trim',tx-5,tx+5,tip-side*10-2,tip-side*10+2,96,108)
                if p.get('facadeFinish')=='street':
                    box(k+'lamp','light',a+6,b-6,-q-1.3,q+1.3,high+2,high+3.4)
                    box(k+'plate','frame',tx-2.6,tx+2.6,tip-side*10-3,tip-side*10+3,91,113)
                    start,end_y=sorted((tip-side*10,tip-side*23))
                    box(k+'lever','trim',tx-5.2,tx+5.2,start,end_y,100,103)
            solid(len(keys),l,length)
    expect(not byid,'存在平面外的室内构件')
