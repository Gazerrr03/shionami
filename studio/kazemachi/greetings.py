"""Find the eye and neck seams in the installed clothing, before indexing.

No extra copy of the people, no changes to the theatre negative. The head
generator supplies the eyelid loops. Match the actual fitted positions,
including the bend of a reading passenger, on every individual variant.
"""
import re
from collections import Counter

import numpy as np

from residents import Mesh, VERT, outfit, head, turned, sin


def costume(name):
    _,label,activity=name.split('/')
    match=re.fullmatch(r'([a-z]+)(\d+)',label)
    if not match:return
    group,k=match[1],int(match[2])
    rig=outfit(group,k)
    if name.startswith('person/') and group=='market' and 74<=k<=79:
        rig['hat']='wrap' if k-74 in (0,3,4,5) else ''
    if activity=='seated' and k>=100:rig['hat']=''
    return rig


def measurements(v,c,activity):
    k=c['k']
    read=activity=='seated' and c['style']=='reader'
    free=activity=='head'
    pitch=0 if free else .417 if read else .057*sin(k+.173)
    yaw=0 if free or c['style']=='driver' else .266*sin(k*.927)
    pivot=0 if free else .614 if activity=='seated' else 1.392
    m=Mesh()
    marks=[]
    turned(m,(0,0,pivot),pitch,head,c,marks,yaw=yaw)
    p=np.asarray([t[0] for t in m.verts],dtype=np.float32)
    starts,=np.where(np.max(np.abs(v-p[0]),axis=1)<.00001)
    for i in starts.tolist():
        j=i+len(p)
        if j>len(v) or np.max(np.abs(v[i:j]-p))>.00002:continue
        result=dict(neck=[i,j],rest=[round(float(a),7) for a in (pivot,yaw,pitch)],
                    lids=[[i+y for y in row] for row in marks])
        if c['style']=='yukata' and k>=211:
            # A flower and a festival mask are pinned to the hair after
            # the kimono is fitted. Keep both on the turning head.
            extra=np.flatnonzero(v[j:,2]>1.407)
            if len(extra):
                result['pin']=[j+int(extra[0]),j+int(extra[-1])+1]
        return result


def measure(raw,key):
    if not (key.startswith('person/') or key.startswith('walk/') and key.endswith('/head')):return
    if key=='person/bibliophile/seated':return
    v=raw['p']
    if key=='person/reader-head/seated':
        # The reader and her cat already have a paired eye-line animation.
        for k in range(4):
            rig=measurements(v,outfit('reader',k),'head')
            if rig:
                rig['fixed']=True
                return rig
    else:
        c=costume(key)
        if c:
            rig=measurements(v,c,key.split('/')[-1])
            if rig:return rig
    raise ValueError('No reproducible neck seam in '+key)


def boundaries(rig):
    for keys in ('neck','pin'):
        if keys in rig:yield rig[keys]
    yield from rig['lids']


def seams(rig,n):
    gates=np.zeros(n,dtype=np.uint8)
    for region in boundaries(rig):
        for lo,hi in zip(region,region[1:]):
            gates[lo:hi]+=1 if region is rig['neck'] else (2 if lo==region[0] else 4)
    return gates


def index_rig(rig,order):
    offset=np.cumsum(order,dtype=np.int32)
    for region in boundaries(rig):
        region[:]=[int(offset[j-1]) if j else 0 for j in region]


if __name__=='__main__':
    import sys,json
    from pathlib import Path
    folder=Path(sys.argv[1])
    town=json.loads((folder/'world.json').read_text())
    res={}
    errors=[]
    for key,(pack,offset,n,*_) in town['meshes'].items():
        if not key.startswith(('person/','walk/')):continue
        try:
            rig=measure(np.memmap(folder/(pack+'.kz'),mode='r',offset=offset,shape=(n,),dtype=VERT),key)
        except ValueError as e:
            errors.append(str(e))
            continue
        if rig:res[key]=rig
    print(len(res),'marked, with',Counter(len(d['lids']) for d in res.values()),
          sum(r[0] in res for r in town['instances']),'residents')
    if errors:raise ValueError(errors)
