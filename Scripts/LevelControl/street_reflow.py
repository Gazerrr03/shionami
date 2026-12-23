"""道路工具的只读重算。提交仍走常规地块校验，不在生成或载入时静默删除编辑。"""
import math

import parcel_edit as pe
import site_terrain
import street_network as net


def _groups(edits):
    """按最终地块分组，保留原操作顺序。混合地块含手画边界，不随道路重排。"""
    groups={}
    for i,e in enumerate(edits):
        key=e["id"]
        steps={i}
        manual=e["op"]=="create"
        for k in (e["ids"] if e["op"]=="merge" else [key]):
            if k in groups:
                earlier,hand=groups.pop(k)
                steps.update(earlier)
                manual|=hand
        groups[key]=steps,manual
    return groups


def _landmarks(ring):
    # 路角圆弧以不同分段数重采样。以两侧直线和急转点为锚，不按采样索引拉扯整条圆弧。
    out=[]
    for i,b in enumerate(ring):
        a,c=ring[i-1],ring[(i+1)%len(ring)]
        u,v=pe.sub(a,b),pe.sub(c,b)
        s,t=math.hypot(*u),math.hypot(*v)
        if pe.dot(u,v)>-.94*s*t or max(s,t)>5*min(s,t):
            out.append(i)
    return out


def _span(ring,i,j):
    return ring[i:j] if i<j else ring[i:]+ring[:j]


def _reshape(old,new,edited):
    if old==new:
        return edited
    a,b=_landmarks(old),_landmarks(new)
    if len(a)!=len(b) or len(a)<3:
        raise ValueError("弯道切点数量已改变")
    def relative(r,indices):
        x,y=(sum(r[i][axis] for i in indices)/len(indices) for axis in (0,1))
        return [(r[i][0]-x,r[i][1]-y) for i in indices]
    u,v=relative(old,a),relative(new,b)
    k=min(range(len(b)),key=lambda k:sum(math.dist(x,v[(i+k)%len(v)]) for i,x in enumerate(u)))
    b=b[k:]+b[:k]
    anchors=[]
    for x,y in zip(a,b):
        i=next((i for i,p in enumerate(edited) if math.dist(p,old[x])<.015),None)
        if i is not None:
            anchors.append((x,y,i))
    if len(anchors)<2:
        raise ValueError("手调轮廓不含可辨识的沿街锚点")
    ring=[]
    for (x,y,i),(x2,y2,j) in zip(anchors,anchors[1:]+anchors[:1]):
        seg=_span(edited,i,j)
        raw=_span(old,x,x2)
        if len(seg)==len(raw) and all(math.dist(p,q)<.015 for p,q in zip(seg,raw)):
            ring.extend(_span(new,y,y2))
            continue
        # 只转换手调过的部分，保留自定义边界相对于两端切点的比例与偏转。
        d=pe.sub(old[x2],old[x])
        e=pe.sub(new[y2],new[y])
        den=pe.dot(d,d)
        if den<1.e-6:
            raise ValueError("地界锚点重合")
        for p in seg:
            w=pe.sub(p,old[x])
            s,t=pe.dot(w,d)/den,pe.cross(d,w)/den
            ring.append([new[y][0]+e[0]*s-e[1]*t,new[y][1]+e[1]*s+e[0]*t])
    return [[round(x,5),round(y,5)] for x,y in pe.read_polygon([list(p) for p in ring])]


def _adapt(steps,original,current,claimed,linked):
    # 同号优先。新增路口造成分段重编号时，仅允许匹配同路同侧且足够近的未占用地块。
    ids={key for row in steps for key in row.get('ids',[row['id']])}
    rename={k:k for k in ids if k in current}
    for k in sorted(ids-rename.keys()):
        src=original[k]
        if k in linked:
            raise ValueError("不可更改已建楼地块编号")
        choices=[x for x in current.values() if x['roadId']==src['roadId'] and x['side']==src['side']
                 and x['id'] not in claimed and x['id'] not in rename.values()]
        if not choices:
            raise ValueError("原临街段已不存在")
        dist,key=min((math.dist(x['positionCm'],src['positionCm']),x['id']) for x in choices)
        if dist>max(src['sizeCm'][:2])*1.8:
            raise ValueError("原临街位置已无相邻地块")
        rename[k]=key
    a={k:pe.clean(original[k]['polygonCm']) for k in ids}
    b={k:pe.clean(current[rename[k]]['polygonCm']) for k in ids}
    result=[]
    for step in steps:
        k=step['id']
        if step['op']=='merge':
            keys=step['ids']
            for rings in (a,b):
                rings[k]=pe.combine([rings[q] for q in keys])
            result.append(dict(step,id=rename[k],ids=[rename[q] for q in keys]))
        else:
            p=pe.read_polygon(step['polygonCm'])
            q=_reshape(a[k],b[k],p)
            a[k],b[k]=p,q
            result.append(dict(step,id=rename[k],polygonCm=[list(x) for x in q]))
    return result


def reflow(saved,rules,items):
    edits=rules['parcelEdits']
    visible=pe.sources(edits)
    occupied=list(net.occupied_masks(items))
    linked={c['cityLotId'] for c in items if c.get('cityLotId')}
    claimed=visible|linked|set(rules.get('terraceLevels',{}))
    previous=net.raw_lots(*net.layout(saved),occupied,visible)
    layout=net.layout(rules)
    lots=net.raw_lots(*layout,occupied,visible)
    old={l['id']:l for l in previous}
    new={l['id']:l for l in lots}
    groups=_groups(edits)
    changes={}
    fallback={}
    for key,(indices,manual) in groups.items():
        if manual:
            continue
        indices=sorted(indices)
        steps=[edits[i] for i in indices]
        try:
            shifted=_adapt(steps,old,new,claimed,linked)
        except (KeyError,ValueError):
            shifted=steps
        if shifted!=steps:
            changes[key]=dict(zip(indices,shifted))
            claimed.update(k for row in shifted for k in row.get('ids',[row['id']]))
        if not any(k in linked for e in steps for k in e.get('ids',[e['id']])):
            fallback[key]=indices
    def trial():
        merged={i:e for delta in changes.values() for i,e in delta.items()}
        candidate=[merged.get(i,e) for i,e in enumerate(edits) if merged.get(i,e) is not None]
        pe.apply(lots,candidate,*layout[:2],occupied)
        return candidate
    # 先验证整批。仅尝试修复真正报错的组，独立地块、楼栋与手工构件的约束始终生效。
    dropped=[]
    for _ in range(1+min(12,len(fallback))):
        try:
            candidate=trial()
            break
        except ValueError as exc:
            failed=str(exc)
            key=next((k for k,idx in fallback.items() if any(
                ' '+v+' ' in failed for i in idx for row in [changes.get(k,{}).get(i,edits[i])]
                for v in row.get('ids',[row['id']]))),None)
            if key is None:
                raise
        indices=fallback.pop(key)
        adjusted=changes.pop(key,{})
        if adjusted:
            try:
                trial()
                continue
            except ValueError:
                pass
        removed={i:None for i in indices}
        changes[key]={i:(adjusted.get(i,edits[i]) if edits[i]['op']=='merge' else None) for i in indices}
        try:
            trial()
        except ValueError:
            changes[key]=removed
        dropped.append(key)
    else:
        raise ValueError("多处临街地块需复核，请分段调整路网")
    levels=dict(rules.get('terraceLevels',{}))
    moved=[]
    for key,delta in changes.items():
        last=next((e for e in reversed(list(delta.values())) if e),None)
        target=last['id'] if last else key
        if target!=key:
            moved.append([key,target])
            if key in levels:
                levels[target]=levels.pop(key)
        if not last and key not in new:
            levels.pop(key,None)
    proposed=dict(rules,parcelEdits=candidate)
    if 'terraceLevels' in rules:
        proposed['terraceLevels']=levels
    return proposed,dict(adjusted=list(changes),dropped=dropped,moved=moved)


def preview(saved,rules,items,terrain,live=False):
    report=None
    if (isinstance(saved,dict) and isinstance(rules,dict) and saved.get('parcelEdits')
            and saved['parcelEdits']==rules.get('parcelEdits') and saved!=rules
            and isinstance(rules.get('roads'),list) and all(isinstance(r,dict) for r in rules['roads'])):
        raw=[site_terrain.flatten(c) for c in items] if terrain else items
        rules,report=reflow(saved,rules,raw)
    result=site_terrain.solve(rules,items,terrain,live,overlay=True)
    if report and report['adjusted']:
        result['parcelReflow']=dict(report,rules=rules)
    return result
