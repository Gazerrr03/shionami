exec(open('lib.py').read())
meta={};positions={};scale=971*524/120
for k,o,n in fibres():
    me=o.data;v=array(me.vertices,'co')
    p=positions[k]=(v-[0,0,1])*[scale,-scale,-scale]+[263,0,25]
    c=p[:-2].reshape(-1,n,3).mean(axis=1)
    meta[k]=dict(n=n,name=o.name,part=o.get('part'),rings=len(c),keys=[a.name for a in me.shape_keys.key_blocks] if me.shape_keys else [],custom=me.has_custom_normals)
    if me.shape_keys:
        for a in me.shape_keys.key_blocks:
            positions[k+'.'+a.name]=(array(a.data,'co')-v)*[scale,-scale,-scale]
    print(k,n,len(c),o.name,me.has_custom_normals,' '.join(meta[k]['keys']),np.round(c[[0,len(c)//2,-1]]).astype(int).tolist())
np.savez('work/O.npz',**positions)
Path('work/mesh.json').write_text(json.dumps(meta,ensure_ascii=False,indent=1))



uvs={}
for k,o,n in fibres():
 xyz,u,tex=surface(o,n)
 uvs[k]=u
 print(k,'uv',np.round(u.min((0,1))*4096).astype(int),np.round(u.max((0,1))*4096).astype(int), o.active_material.name)
np.savez('work/uv.npz',**uvs)

