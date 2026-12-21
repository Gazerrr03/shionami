from pathlib import Path
import struct,hashlib,json,numpy as np
check={}
for tag in ('Z','Z1'):
    path=Path(f'review/Silver-DRESS-{tag}.glb')
    payload=path.read_bytes()
    magic,ver,n,l,_=struct.unpack_from('<4s4I',payload)
    assert magic==b'glTF' and ver==2 and n==len(payload)
    doc=json.loads(payload[20:20+l])
    buf=memoryview(payload)[28+l:]
    assert len(doc["skins"])==1 and len(doc["skins"][0]['joints'])==22
    def data(index):
        a=doc['accessors'][index]
        dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        m={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]
        def take(ref,dtype,sz,count):
            b=doc['bufferViews'][ref['bufferView']];x=b.get('byteOffset',0)+ref.get('byteOffset',0)
            assert 'byteStride' not in b
            return np.frombuffer(buf,dtype,count*sz,x).reshape(-1,sz)
        result=take(a,dtype,m,a['count']) if 'bufferView' in a else np.zeros((a['count'],m),dtype)
        if 'sparse' in a:
            s=a['sparse'];ind=s['indices']
            idx=take(ind,{5121:'u1',5123:'<u2',5125:'<u4'}[ind['componentType']],1,s['count']).ravel()
            result=result.copy();result[idx]=take(s['values'],dtype,m,s['count'])
        return result
    preserved={};hair={};verts=count=targets=with_keys=0;names=set()
    for node in doc['nodes']:
        if 'mesh' not in node:continue
        count+=1
        assert node['skin']==0
        part=node.get('extras',{}).get('part')
        mesh=doc['meshes'][node['mesh']]
        h=hashlib.sha256()
        for p in mesh['primitives']:
            items=p['attributes']; c=data(items['POSITION'])
            assert np.isfinite(c).all() and data(p['indices']).max()<len(c)
            verts+=len(c)
            w=data(items['WEIGHTS_0']);j=data(items['JOINTS_0'])
            assert j.max()<22 and w.min()>=0 and np.max(np.abs(w.sum(1)-1))<.00003
            if 'targets' in p:
                names.update(mesh['extras']['targetNames'])
                with_keys+=1;targets+=len(p['targets'])
                for t in p['targets']:assert np.isfinite(data(t['POSITION'])).all()
            if part!='cape':
                for k,i in sorted(dict(items,indices=p['indices']).items()):
                    h.update(k.encode());h.update(data(i))
                for target in p.get('targets',[]):
                    for i in target.values():h.update(data(i))
                preserved[node['name']]=h.hexdigest()
                if part in {'coif','bangs','flow'}:hair[node['name']]=h.hexdigest()
    assert len(hair)==87
    if tag=='Z':base=hair;other=preserved
    if preserved!=other:print('DIFF',list(set(other.items())-set(preserved.items()))[:6])
    assert preserved==other
    assert hair==base
    if tag=='Z1':assert set('BlinkL BlinkR Smile Concern LookLeft LookRight LookUp LookDown'.split())<=names
    check[tag]=dict(preservedNodes=len(preserved),hairMeshCount=len(hair),hairBuffersIdenticalToZ=True,skinnedNodes=count,glbVertices=verts,primitivesWithMorphs=with_keys,morphs=targets,materials=len(doc['materials']),keys=sorted(names),sha256=hashlib.sha256(payload).hexdigest())
    print(tag,count,len(hair),with_keys,targets,verts)
Path('review/validation.json').write_text(json.dumps(check,indent=2))



