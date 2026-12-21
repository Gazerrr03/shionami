"""Re-open the saved portrait and verify its packed textures and protected objects."""
exec(open('lib.py').read())
def meshes():return [o for o in sc.objects if o.type=='MESH']
exec(open('frozen.py').read())
meta=json.load(open('review/build.json'))
print('Read back',sc.name,bpy.data.filepath)
assert meta['hair']==fingerprint({'flow','coif','bangs'})
assert meta['head']==fingerprint()
assert meta['protected']==fingerprint({'foot','hands','base','tails','cut','head','wear','cape','core'})
atlas=bpy.data.images['M · Silver strokes 4K']
assert tuple(atlas.size)==(4096,4096)
assert atlas.packed_file and atlas.packed_file.data==Path('source/Silver-M.png').read_bytes()
assert len(sc.objects['Silver | FK'].data.bones)==22
items=list(fibres())
assert len(items)==86
assert all(o.active_material.node_tree.nodes['Silk'].image==atlas for k,o,n in items)
print('Packed 4K verified on all 86 locks, P geometry, face and rig verified')






for k,o,n in items:
 if k in meta['uvProof']:
    coords=array(o.data.uv_layers.active.uv,'vector',2)
    assert hashlib.sha256(coords.tobytes()).hexdigest()==meta['uvProof'][k]
print('UV panels read back:',len(meta['uvProof']))

