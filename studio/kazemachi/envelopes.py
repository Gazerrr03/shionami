"""Resolve eaves in parcel coordinates before writing either game or Blender data."""
from collections import defaultdict
from math import cos, sin
from shapely import STRtree
from shapely.geometry import Polygon
import numpy as np
from kit import rnd, rotpt, VERT


def blocks(raw):
    zones={h['id'] for h in raw['houses']}
    parts=defaultdict(list)
    for r in raw['instances']:
        if r[9] in zones and r[8] in ('covers','ridge','far') and r[0].startswith('house/'):
            parts[r[9]].append(r)
    return parts


def box(raw,records,extent=(1.,1.)):
    low=np.full(3,np.inf)
    high=-low
    for r in records:
        if r[8]=='far':continue
        bounds=np.array(raw['meshes'][r[0]][4]).reshape(2,3)
        low=np.minimum(low,bounds[0])
        high=np.maximum(high,bounds[1])
    x,y,z,a=r[1:5]
    scale=np.array(r[5:8])
    for j,limit in enumerate((4.32,4.68)):
        low[j]=max(low[j],-limit)+(min(low[j]+limit,0))*extent[j]
        high[j]=min(high[j],limit)+max(high[j]-limit,0)*extent[j]
    points=[rotpt((u,v,0),a,(x,y,z),scale)[:2] for u,v in
      ((low[0],low[1]),(high[0],low[1]),(high[0],high[1]),(low[0],high[1]))]
    return Polygon(points),z+low[2],z+high[2]


def conflicts(raw,parts,gap=.003):
    ids=list(parts)
    volumes=[box(raw,parts[k]) for k in ids]
    tree=STRtree([p for p,_,_ in volumes])
    for i,(p,base,top) in enumerate(volumes):
        for j in tree.query(p.buffer(gap)):
            if j<=i:continue
            q,lo,hi=volumes[j]
            if lo>top or base>hi or p.distance(q)>gap:continue
            yield ids[i],ids[j]


def fit(folder,raw):
    # The moving panel, including both handles, clears the head jamb and
    # the glass reveal at every point of its stroke. Keep the centre of the
    # entrance and all guide coordinates unchanged.
    zones={h['id'] for h in raw['houses']}
    for r in raw['instances']:
        if r[9] not in zones or r[8]!='doors' or not r[10].startswith('slide'):continue
        offset=.295*r[6]
        r[1:3]=rnd((r[1]-sin(r[4])*offset,r[2]+cos(r[4])*offset))
    parts=blocks(raw)
    scales={k:[1.,1.] for k in parts}
    pairs=list(conflicts(raw,parts,.063))
    for a,b in pairs:
        # The gap belongs equally to the two neighbours. Compress only
        # the portion projecting outside the wall. No floor plan is scaled.
        for step in range(95):
            p,q=[box(raw,parts[k],scales[k])[0] for k in (a,b)]
            if p.distance(q)>.063:break
            for k,other in ((a,b),(b,a)):
                u,v,_,yaw=parts[k][0][1:5]
                x,y=parts[other][0][1:3]
                dx,dy=x-u,y-v
                axis=int(abs(dx*cos(yaw)+dy*sin(yaw))<abs(dy*cos(yaw)-dx*sin(yaw)))
                scales[k][axis]=max(.04,round(scales[k][axis]-.025,3))
        else:raise ValueError(('roof fits',a,b))
    new={}
    with (folder/'eaves.kz').open('wb') as f:
        for k,(sx,sy) in scales.items():
            if sx==sy==1:continue
            for r in parts[k]:
                name=r[0]+'-eave-%d-%d'%(sx*1000,sy*1000)
                if name not in new:
                    src,offset,n,faces,_=raw['meshes'][r[0]]
                    with (folder/(src+'.kz')).open('rb') as old:
                        old.seek(offset)
                        v=np.fromfile(old,VERT,n)
                        idx=np.fromfile(old,'<u4',faces*3)
                    p=v['p']
                    for i,(edge,ratio) in enumerate(((4.32,sx),(4.68,sy))):
                        delta=p[:,i]-np.clip(p[:,i],-edge,edge)
                        p[:,i]-=delta*(1.-ratio)
                    new[name]=['eaves',f.tell(),n,faces,rnd([*p.min(axis=0),*p.max(axis=0)],3)]
                    v.tofile(f)
                    idx.tofile(f)
                r[0]=name
    raw['meshes'].update(new)
    raw['stats']['parts']+=len(new)
    raw['stats']['unique_triangles']+=sum(v[3] for v in new.values())
    raw['eaves']={'adjusted':{k:v for k,v in scales.items() if min(v)<1},'pairs':pairs}
    print('Roof margins',len(pairs),'pairs',len(new),'new fittings')
    assert not list(conflicts(raw,parts))
