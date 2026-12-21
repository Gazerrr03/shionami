"""Verify the exported buffers, not only shape and topology in the authoring file."""
import json,struct,collections,hashlib
from pathlib import Path
def model(path):
    buf=Path(path).read_bytes(); end=20+struct.unpack_from('<I',buf,12)[0]
    glb=json.loads(buf[20:end]); binary=memoryview(buf)[end+8:]
    counts=collections.Counter()
    def data(i):
        a=glb['accessors'][i]
        def view(v):
            desc=glb['bufferViews'][v]
            b=desc.get('byteOffset',0)
            return [desc.get('byteStride'),hashlib.sha256(binary[b:b+desc['byteLength']]).hexdigest()]
        def expand(x):
            return {k:view(v) if k=='bufferView' else expand(v) if isinstance(v,dict) else v for k,v in x.items()}
        return [a['type'],a['componentType'],a['count'],expand(a)]
    table={};targetNames={}
    for mesh in glb['meshes']:
        for index,p in enumerate(mesh['primitives']):
            key=(mesh['name'],index)
            assert key not in table
            targetNames[key]=mesh.get('extras',{}).get('targetNames',[])
            attrs=p['attributes']
            table[key]={k:data(i) for k,i in attrs.items()}
            table[key]['indices']=data(p['indices'])
            table[key]['targets']=[{k:data(i) for k,i in m.items()} for m in p.get('targets',[])]
            table[key]['material']=glb['materials'][p['material']]['name']
            counts['primitives']+=1; counts['targets']+=len(table[key]['targets'])
            counts['vertices']+=table[key]['POSITION'][2]
            counts['triangles']+=table[key]['indices'][2]//3
            counts['bindings']+=int('JOINTS_0' in attrs)
    skin=[(s['joints'],data(s['inverseBindMatrices'])) for s in glb['skins']]
    nodes=[{k:o[k] for k in ['name','translation','rotation','scale','matrix','children','skin'] if k in o} for o in glb['nodes']]
    return table,skin,nodes,counts,targetNames
a,s,n,c,n1=model('source/Silver-DRESS-O.glb')
b,t,m,d,n2=model('review/Silver-DRESS-P.glb')
print(c,d,'same names',a.keys()==b.keys(),'same inverse binds',s==t,'same nodes',n==m)
diffs=collections.Counter()
for key in a:
    for prop in a[key].keys()|b[key].keys():
        if a[key].get(prop)!=b[key].get(prop):
            diffs[prop]+=1
            print(key,prop) if prop not in ('POSITION','NORMAL','_FLOW','targets','TANGENT','indices') else None
            assert '_FLOW' in a[key]
print('Changes in mesh buffers',diffs)
assert d==c
changed=[k for k in n1 if n1[k]!=n2[k]]
assert not changed
assert s==t and n==m and a.keys()==b.keys()
assert set(diffs)<={'POSITION','NORMAL','TANGENT','_FLOW','targets','indices','TEXCOORD_0'}
meta=json.loads(Path('review/build.json').read_text())
assert diffs['TEXCOORD_0']==len(meta['uvProof'])
assert diffs['POSITION']==len(meta['edited'])
for (name,idx),item in a.items():
    if any(s in name for s in ['Cross fringe','Under sweep','Second sweep']):
        assert item==b[(name,idx)]
        print('Protected',name)
Path('review/mesh.json').write_text(json.dumps(dict(counts=d,previousCounts=c,targetNamesChanged=changed,sameNodes=len(n),sameBindings=len(s),changes=diffs),indent=2))







