"""按 UE 包保存路线与选区。仅在宿主完全处于区域范围且碰撞片段一致时返回可用装配。"""
import math
import re
import layout_state
import live_layout as ll
import level_finish


def crosses(a,b,c,d):
    def side(p,q,r):
        return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
    def on(p,q,r):
        return abs(side(p,q,r))<1e-6 and all(min(p[i],q[i])-1e-7<=r[i]<=max(p[i],q[i])+1e-7 for i in (0,1))
    return (on(a,b,c) or on(a,b,d) or on(c,d,a) or on(c,d,b)
            or side(a,b,c)*side(a,b,d)<0 and side(c,d,a)*side(c,d,b)<0)


def edges(poly):
    return list(zip(poly,poly[1:]+poly[:1]))


def marks(root,body):
    file=root/'level-marks.json'
    with layout_state.write_lock('level-marks',root):
        saved=ll.read_json(file,{'version':0,'items':[]})
        if not body:
            return saved
        rows=body['items']
        if saved['version']!=body.get('version') or not isinstance(rows,list) or len(rows)>128:
            raise ValueError('标注已变化或超过 128 条，请刷新。')
        checked=[]
        for row in rows:
            name=row['name']
            region=row['type']=='area'
            if (not isinstance(name,str) or not 0<len(name)<=48 or row['type'] not in ('area','route')
                or not re.fullmatch(r'[a-zA-Z0-9_-]{1,72}',row['id']) or any(r['id']==row['id'] for r in checked)):
                raise ValueError('标注类型、名称或编号无效。')
            pts=row['points']
            if not isinstance(pts,list) or not (3 if region else 2)<=len(pts)<=128:
                raise ValueError('路线至少两点，区域至少三点。')
            pts=[ll.vector(p,'标注坐标') for p in pts]
            if region:
                if len(set(tuple(p[:2]) for p in pts))!=len(pts) or abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in edges(pts)))<2:
                    raise ValueError('区域边界重合或面积不足。')
                if any(crosses(a,b,c,d) for a,b in edges(pts) for c,d in edges(pts) if a not in (c,d) and b not in (c,d)):
                    raise ValueError('区域边界不能自交。')
            low=ll.number(row['low'],'底标高',-1e6,1e6)
            high=ll.number(row['high'],'顶标高',low+1,1e6)
            checked.append(dict(id=row['id'],type=row['type'],name=name,points=pts,low=low,high=high))
        result=dict(version=saved['version']+1,items=checked)
        ll.atomic(file,result)
        return result


def inside(p,poly):
    x,y=p[:2]
    return sum((a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]
               for a,b in edges(poly))%2==1


def in_region(c,region):
    if c.get('kind') not in level_finish.KINDS:
        return False
    x,y,z=c.get('positionCm',[0,0,0])
    z=c.get('elevationCm',z)
    l,w,h=ll.component_size(c)
    if z<region['low'] or z+h>region['high']:
        return False
    if c['kind']=='arc_wall':
        w=l=c['radiusCm']*2
    a=math.radians(c.get('yawDegrees',0))
    cs,sn=math.cos(a),math.sin(a)
    poly=region['points']
    # 预留饰面出挑，四角都在区域内也要检查凹角穿越。
    box=[(x+u*cs-v*sn,y+u*sn+v*cs) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))
         for u,v in [(i*(l/2+2),j*(w/2+2))]]
    return all(inside(p,poly) for p in box) and not any(crosses(p,q,r,s) for p,q in edges(box) for r,s in edges(poly))


def proposal(workspace,body):
    draft=workspace.load()
    if (draft['draftId'],draft['revision'])!=(body['draftId'],body['revision']):
        raise ValueError('草案已变化，请重新选取。')
    ids=body.get('ids',[])
    style=body['style']
    if style!='default' and style not in level_finish.STYLES:
        raise ValueError('请选择可用场景风格。')
    if body.get('area'):
        data=marks(workspace.root,{})
        region=next((r for r in data['items'] if r['id']==body['area'] and r['type']=='area'),None)
        if not region or data['version']!=body['marksVersion']:
            raise ValueError('请重新读取标注。')
        ids=[k for k,c in draft['objects'].items() if in_region(c,region)]
    if not 0<len(ids)<=128 or len(set(ids))!=len(ids):
        raise ValueError('请选择 1 至 128 个完整白盒，检查区域边界和上下标高。')
    put,missing=[],[]
    count=0
    for key in ids:
        c=draft['objects'][key]
        if (c.get('kind') not in level_finish.KINDS or any(c.get(k) for k in
                ('kit','locked','editorHidden','generatedBy','refinement','excludedPartIds','planFootprintsCm','blockHouse'))):
            missing.append([key,'锁定、手工处理或专用构件'])
            continue
        new=dict(c)
        if style=='default':
            new.pop('levelFinish',None)
        else:
            new.update(levelFinish={'style':style,'version':1})
        if new==c:
            continue
        try:
            old=ll._expand_core(c)
            parts=ll.expand(new)
            if old!=parts[:len(old)] or any(p['collidable'] for p in parts[len(old):]):
                raise ValueError('装配改变了原有几何或碰撞')
            count+=len(parts)-len(old)
            put.append(new)
        except (KeyError,FileNotFoundError,ValueError) as exc:
            missing.append([key,str(exc)[:150]])
    if count>5000:
        raise ValueError('单次装配超过 5000 件，请缩小区域。')
    return dict(put=put,missing=missing,count=count,ids=ids,protected=len(missing))
