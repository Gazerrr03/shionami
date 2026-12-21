def portable(path):
    # The packed texture is already a colour rendering of the pearly highlight.
    # Portrait pigments and luminous hair use KHR_materials_unlit. No camera, light or head data is changed.
    p=Path(path);buf=p.read_bytes();off=20+struct.unpack_from('<I',buf,12)[0]
    doc=json.loads(buf[20:off])
    assert doc['images'] and all('bufferView' in im for im in doc['images'])
    textured=set()
    for i,mat in enumerate(doc['materials']):
        if mat.get('extras',{}).get('finishU'):
            m=bpy.data.materials[mat['name']].node_tree.nodes['Principled BSDF']
            mat['emissiveFactor']=[float(a*m.inputs['Emission Strength'].default_value) for a in m.inputs['Emission Color'].default_value[:3]]
        if mat['name'].startswith(('C · ','E · Threads','F · Lining')):
            mat['pbrMetallicRoughness']={}
            mat['extensions']={'KHR_materials_unlit':{}}
        if not mat['name'].startswith('Clay · Fibre '):continue
        pbr=mat['pbrMetallicRoughness']
        assert 'baseColorTexture' in pbr,mat
        mat['pbrMetallicRoughness']={'baseColorTexture':pbr['baseColorTexture'],'baseColorFactor':silver_tint}
        mat['extensions']={'KHR_materials_unlit':{}}
        mat.setdefault('extras',{}).update(silverK=True,silverL=True)
        textured.add(i)
    count=0
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            if doc['materials'][prim['material']]['name'].startswith(('C · ','E · Threads','F · Lining')):
                assert 'COLOR_0' in prim['attributes'],mesh['name']
            if doc['materials'][prim['material']]['name']=='F · Lining':
                # The exporter reserves a constant white primary colour for
                # an unconnected base. Use the actual backing pigment.
                attr=prim['attributes']
                if 'COLOR_1' in attr:attr['COLOR_0']=attr.pop('COLOR_1')
                assert doc['accessors'][attr['COLOR_0']]['componentType']==5123
            if prim['material'] not in textured:continue
            attr=prim['attributes']
            assert 'COLOR_0' in attr and 'COLOR_1' in attr
            assert 'TEXCOORD_0' in attr
            attr['_FLOW']=attr.pop('COLOR_1')
            if 'COLOR_2' in attr:
                attr['COLOR_0']=attr.pop('COLOR_2')
            a=doc['accessors'][attr['_FLOW']]
            assert a['normalized'] and a['componentType']==5123 and a['type']=='VEC4'
            count+=1
    assert count==expected,count
    used=doc.setdefault('extensionsUsed',[])
    if 'KHR_materials_unlit' not in used:used.append('KHR_materials_unlit')
    raw=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf8')
    raw+=b' '*(-len(raw)%4)
    pack=struct.pack('<II',len(raw),0x4e4f534a)+raw+buf[off:]
    p.write_bytes(buf[:8]+struct.pack('<I',len(pack)+12)+pack)
    print('Pearl GLB',count,len(textured),flush=True)










