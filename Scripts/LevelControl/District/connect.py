"""从武昌原生路网生成一次可编辑的修订，端点与验算均限在红线内。"""
import json,sys,math,time,collections
from pathlib import Path
from copy import deepcopy
root=Path(__file__).resolve().parents[3]
folder=root/'Saved/Wuchang/native'
sys.path.insert(0,str(root/'Scripts/LevelControl'))
sys.path.insert(0,str(root/'Saved/Wuchang/Editor/Saved/DistrictLib'))
import live_layout as ll
import shapely as sh


def segments(rows):
    return {r['id']:sh.LineString([r['a'][:2],r['b'][:2]]) for r in rows if not r.get('simple')}


def snap(net,original):
    out=deepcopy(net)
    rows=out['roads']
    inner=[r for r in rows if not r.get('simple')]
    byid={r['id']:r for r in inner}
    zone=sh.Polygon(net['district']['redCm'])
    # 横向街段接入实际中线。原构件底边常只抵达人行道，工作台不会把这种接触视为路口。
    pairs=[('wc006_001','a','wc010_025'),('wc036_016','b','wc039_007'),('wc038_009','b','wc076_012'),
           ('wc039_010','b','wc040_004'),('wc041_008','b','wc043_009'),('wc081_001','a','wc044_005')]
    lines=segments(inner)
    for key,side,target in pairs:
        pt=sh.Point(byid[key][side][:2])
        line=lines[target]
        q=line.interpolate(line.project(pt))
        assert pt.distance(q)<270 and zone.contains(q)
        byid[key][side]=[q.x,q.y,0]
    side=byid['wc079_001']
    line=lines['wc040_003']
    q=line.interpolate(line.project(sh.Point(-50500,-21300)))
    path=[side['a'][:2],[-50500,-26000],[-51080,-25580],[-51080,-22672],[-50500,-22022],list(q.coords[0])]
    assert zone.contains(sh.LineString(path))
    for i,(a,b) in enumerate(zip(path,path[1:])):
        r=dict(side,id=f'wc079_link{i+1}',name='西里巷西接段',a=[*a,0],b=[*b,0],widthCm=264.,walkCm=0.,radiusCm=0)
        rows.append(r);inner.append(r)
    # 按同一条原始中线的路权统一生成，跨红线分段不改变断面。简化路保留基本路缘，关闭灯具及交叉口标志。
    original={r['id']:r for r in original['roads']}
    for r in rows:
        if r.get('simple'):
            src=original['_'.join(r['id'].split('_')[:2])]
            span=src['widthCm']+src['walkCm']*2
            walk=min(295,span*.16) if span>=595 else 0
            r.update(widthCm=round(span-2*walk,2),walkCm=round(walk,2),radiusCm=0)
    # 分段沿用内侧断面，接驳处两边路缘和标线落在同一位置。
    seam={}
    for r in inner:
        if r['walkCm']==0 and r['widthCm']>=380:
            walk=round(min(85,(r['widthCm']-275)/2),2)
            r.update(widthCm=round(r['widthCm']-2*walk,2),walkCm=walk)
        for end in ('a','b'):
            if zone.boundary.distance(sh.Point(r[end][:2]))<1:
                seam[(r['id'].split('_')[0],*r[end][:2])]=(r['widthCm'],r['walkCm'])
    for r in rows:
        if not r.get('simple'):continue
        for end in ('a','b'):
            section=seam.get((r['id'].split('_')[0],*r[end][:2]))
            if section:
                r['widthCm'],r['walkCm']=section
    return out


def inspect(net,items):
    zone=sh.Polygon(net['district']['redCm'])
    lines=segments(net['roads'])
    ends=[];on_edge=0
    for k,l in lines.items():
        for pos in l.coords:
            pt=sh.Point(pos)
            if zone.boundary.distance(pt)<1:
                on_edge+=1
                continue
            dst,other=min((pt.distance(g),j) for j,g in lines.items() if j!=k)
            if dst>.01:ends.append((k,round(dst,3),other))
    from District.network import polygon
    masks=[]
    sh.prepare(zone)
    for c in items:
        if c.get('role')!='road':continue
        p=polygon(c)
        if zone.intersects(p):masks.append(p.intersection(zone))
    union=sh.union_all(masks,grid_size=.0001).buffer(.4)
    lost={k:round(v.intersection(zone).difference(union).length,3) for k,v in lines.items() if v.intersection(zone).difference(union).length>1}
    graph=sh.STRtree(list(lines.values()))
    remain=set(range(len(lines)));sizes=[]
    while remain:
        todo=[remain.pop()];n=0
        while todo:
            i=todo.pop();n+=1
            add=remain.intersection(graph.query(graph.geometries[i],predicate='dwithin',distance=.01))
            remain.difference_update(add);todo.extend(add)
        sizes.append(n)
        if n==1:print('仅跨越红线的孤段',list(lines)[i])
    return dict(redSegments=len(lines),boundaryEnds=on_edge,unconnected=ends,gapsCm=lost,groups=sorted(sizes,reverse=True),
                redLengthKm=round(sum(v.intersection(zone).length for v in lines.values())/1e5,4))


def main():
    import street_rules
    # 离线沙盒仅生成参数和诊断信息，不写任一活动草案或触发 UE。
    ll.DISTRICT=True
    ll.ROOT=folder/'TestOnly'
    ll.COMPONENT_LIMIT,ll.STREET_LIMIT,ll.PART_LIMIT=6000,65000,72000
    net=snap(json.loads((folder/'rules.json').read_bytes()),json.loads((folder.parent/'work/network.json').read_bytes()))
    t=time.monotonic()
    result=street_rules.generate(net,[])
    print('生成',round(time.monotonic()-t,2),len(result['components']),len(result['issues']),result['issues'][:5],flush=True)
    check=inspect(net,result['components'])
    print('红线内',json.dumps(check,ensure_ascii=False)[:800],flush=True)
    assert not check['unconnected'] and not check['gapsCm'] and not result['issues']
    for name,value in [('connected',net),('red-check',check),('connected-pieces',result['components'])]:
        (folder/(name+'.json')).write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf8')


if __name__=='__main__':main()
