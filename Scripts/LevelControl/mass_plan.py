"""P1 外部体块的可保存格式与纯 Python 校验。UE 读取装配表时无需 Rhino 或几何库。"""
import hashlib
import json
import math


def digest(plan):
    # 浏览器 JSON 往返会把整数值浮点数转为整数，且可能去掉负零。
    def normalize(obj):
        if type(obj) in (int,float):
            if not math.isfinite(obj):
                raise ValueError('体块参数不是有限数值')
            return round(obj*100000)
        if isinstance(obj,list):
            return [normalize(x) for x in obj]
        if isinstance(obj,dict):
            return {key:normalize(value) for key,value in obj.items() if key!='digest'}
        return obj
    raw=json.dumps(normalize(plan),ensure_ascii=True,sort_keys=True,separators=(',',':'))
    return hashlib.sha256(raw.encode('ascii')).hexdigest()[:24]


def validate(c,p,footprints):
    import live_layout as ll
    from city_building import require,num
    m=c.get('cityMassing')
    require(isinstance(m,dict) and m.get('version')==1 and not c.get('cityLotFit') and
            p.get('priority')=='P1' and p['recess']=='none' and p['annex']=='none' and
            p['corner']=='square' and p['parapetCm']==0,'外部体块须使用 P1 及草图给定的轮廓和标高')
    require(isinstance(m.get('siteId'),str) and 1<=len(m['siteId'])<=144 and
            m['siteId']==(c.get('cityLotId') or 'building/'+c['id']),'体块与原用地编号不匹配')
    require(isinstance(m.get('stamp'),str) and len(m['stamp'])==24 and
            isinstance(m.get('offsetCm'),list) and len(m['offsetCm'])==2 and
            all(num(v,-100000,100000) for v in m['offsetCm']) and
            num(m.get('setbackCm'),0,5000) and num(m.get('clearanceCm'),0,5000) and
            num(m.get('widthCm'),500,15000) and num(m.get('depthCm'),500,15000) and
            m['widthCm']==p['widthCm'] and m['depthCm']==p['depthCm'] and
            m.get('footprintsCm')==footprints,'体块基准、尺寸或投影与建筑不一致')
    levels=m.get('levelsCm')
    require(isinstance(levels,list) and len(levels)==p['floors']+1 and levels[0]==0 and
            all(num(z,0,25000) for z in levels) and
            all((259.999 if i==0 else 249.999)<=b-a<=(850.001 if i==0 else 600.001)
                for i,(a,b) in enumerate(zip(levels,levels[1:]))) and
            abs(levels[1]-p['groundCm'])<.002 and abs(levels[-1]-c['sizeCm'][2])<.06,
            '草图楼层标高与建筑不一致')
    tiers=m.get('tiers')
    require(isinstance(tiers,list) and 1<=len(tiers)<=p['floors'],'无效的体块分段')
    cursor=0
    count=0
    walls=[]
    def ring_area(ring):
        require(isinstance(ring,list) and 3<=len(ring)<=128 and
                all(isinstance(q,list) and len(q)==2 and num(q[0],-p['widthCm']/2-.01,p['widthCm']/2+.01)
                    and num(q[1],-p['depthCm']/2-.01,p['depthCm']/2+.01) for q in ring),
                '体块轮廓超出允许范围')
        return sum(ring[i-1][0]*q[1]-ring[i-1][1]*q[0] for i,q in enumerate(ring))/2
    for t in tiers:
        require(isinstance(t,dict) and t.get('fromFloor')==cursor+1 and
                type(t.get('toFloor')) is int and cursor<t['toFloor']<=p['floors'] and
                t.get('baseCm')==levels[cursor] and t.get('topCm')==levels[t['toFloor']],
                '体块分段之间有空隙或重叠')
        fills=t.get('fillsCm')
        require(isinstance(fills,list) and 1<=len(fills)<=80,'无效的楼板分片')
        area=sum(ring_area(r) for r in fills)
        ll.validate_footprints(fills)
        require(isinstance(t.get('regions'),list) and 1<=len(t['regions'])<=80,'缺少封闭的分段轮廓')
        outline=0
        for reg in t['regions']:
            rings=reg.get('ringsCm') if isinstance(reg,dict) else None
            require(isinstance(rings,list) and 1<=len(rings)<=80,'无效的立面轮廓')
            for i,ring in enumerate(rings):
                signed=ring_area(ring)
                require(signed<0 if i else signed>0,'体块外圈或中庭的方向不正确')
                outline+=signed
                count+=len(ring)
                if cursor==0 and not i:
                    walls.extend(zip(ring,ring[1:]+ring[:1]))
        require(count<=1600 and area>0 and abs(outline-area)<max(.2,area*1.e-6),'楼板范围和立面边界不一致')
        cursor=t['toFloor']
    require(cursor==p['floors'] and m.get('digest')==digest(m),'体块已改变，请重新导入并组装')
    if m.get('authored'):
        info=c.get('cityDetail') or {}
        require(info.get('mode')=='complete' and info.get('digest')==m['authored'] and
                m.get('portalCm')==c.get('cityEntranceCm') and not c.get('cityAccess'),
                '完整精模与投影或自有通行标记不一致')
        if 'portalCm' in m:
            ll.vector(m['portalCm'],'精模入口')
        return
    chord=m.get('entryChord')
    if chord:
        require(isinstance(chord,dict) and all(type(chord.get(k)) is int for k in ('region','start','segments')) and
                0<=chord['region']<len(tiers[0]['regions']) and num(chord.get('sagCm'),0,85),
                '弧面入口的区段无效')
        ring=tiers[0]['regions'][chord['region']]['ringsCm'][0]
        n=len(ring)
        require(0<=chord['start']<n and 2<=chord['segments']<=min(40,n-2),'弧面入口的索引无效')
        walls=[(ring[chord['start']],ring[(chord['start']+chord['segments'])%n])]
    door=ll.vector(c.get('cityEntranceCm'),'体块入口')
    def fits(pair):
        (x,y),(a,b)=pair
        length=math.hypot(a-x,b-y)
        if length<1:
            return False
        u,v=(a-x)/length,(b-y)/length
        t=u*(door[0]-x)+v*(door[1]-y)
        return (min(t,length-t)>=p['entryWidthCm']/2-.01 and
                abs(u*(door[1]-y)-v*(door[0]-x))<.02 and
                abs((door[2]-math.degrees(math.atan2(v,u))+180)%360-180)<.01)
    require(any(fits(pair) for pair in walls),'入口未落在首层实际外墙上')
