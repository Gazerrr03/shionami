"""Collision tests in world space after the actual app skinning and wind."""
from pathlib import Path
import numpy as np,sys,json
from mathutils.bvhtree import BVHTree
tag=sys.argv[-1];folder=Path('work/coverage-'+tag)
obs=json.loads((folder/'objects.json').read_text())
for o in obs:o.setdefault('unit','')
def compute(o,time):
    if time and not o['moving']:return
    prefix='s'+str(time)+'_' if time else 'p'
    p=np.fromfile(folder/(prefix+str(o['id'])),dtype='<f4').reshape(-1,3)*971.
    o['p']=p;o['lo']=p.min(0);o['hi']=p.max(0);o['tree']=None
def tree(o):
    if not o['tree']:o['tree']=BVHTree.FromPolygons(o['p'].tolist(),o['f'],all_triangles=True)
    return o['tree']
for o in obs:o['f']=np.fromfile(folder/('f'+str(o['id'])),dtype='<u4').reshape(-1,3).tolist()
def inspect(time):
    for o in obs:compute(o,time)
    tests={'hair':{},'waist':{},'cape':{},'trimmings':{}}
    checked=set()
    for src in obs:
        body=src['part']
        k='hair' if src['main'] else 'cape' if body=='cape' else 'waist' if src['unit'] in ('belt','harness','tassels','metal','chain') or src['name'].startswith(('Belt_','Buckle_')) else 'trimmings' if src['unit'] in ('lapel','badge','epaulet') else None
        if not k:continue
        for target in obs:
            if target['main'] or src==target:continue
            if k=='cape' and target['part']=='cape':continue
            if k=='waist' and (target['unit'] in ('belt','harness','tassels','metal','chain') or target['name'].startswith(('Belt_','Buckle_'))):continue
            if k=='trimmings' and ((target['unit']or'').startswith(('lapel','epaulet','badge'))or 'side_panel' in target['name']):continue
            if time and not(src['moving']or target['moving']):continue
            if (target['id'],src['id'])in checked:continue
            if (src['hi']<target['lo']).any() or (src['lo']>target['hi']).any():continue
            checked.add((src['id'],target['id']))
            hits=tree(src).overlap(tree(target))
            if hits:tests[k][src['name']+' / '+target['name']]=len(hits)
    print(time,{k:len(v) for k,v in tests.items()},flush=True)
    return tests
times=[0]+[v*s for s in (1,-1)for v in [6,12,16,19,22,25,30,37,46,65,90,130]]+[v+1000 for v in [18,48,66,96,149,218,260]]
result={}
for v in times:
    result[v]=inspect(v)
    Path("review/coverage-"+tag+".json").write_text(json.dumps(result,indent=2,ensure_ascii=False))
print('complete',len(result),flush=True)
