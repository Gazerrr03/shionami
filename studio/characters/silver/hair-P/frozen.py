def fingerprint(parts={'head'}):
    import array,struct
    h=hashlib.sha256()
    for o in sorted((ob for ob in meshes() if ob['part'] in parts),key=lambda o:o.name):
        h.update(o.name.encode())
        h.update(repr(o.matrix_world).encode())
        a=o.data
        for seq,what,t,n in [(a.vertices,'co','f',3),(a.loops,'vertex_index','i',1),(a.polygons,'loop_total','i',1)]:
            buf=array.array(t,[0])*(len(seq)*n);seq.foreach_get(what,buf);h.update(buf.tobytes())
        if a.shape_keys:
            for key in a.shape_keys.key_blocks:
                h.update(key.name.encode())
                buf=array.array('f',[0])*(len(key.data)*3)
                key.data.foreach_get('co',buf);h.update(buf.tobytes())
    return h.hexdigest()
