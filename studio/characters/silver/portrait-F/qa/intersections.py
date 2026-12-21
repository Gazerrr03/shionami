def shape(o,w,tag):
 k=o.data.shape_keys
 if k and tag in k.key_blocks:
    pts=[o.matrix_world@v.co.lerp(dst.co,w) for v,dst in zip(k.key_blocks[0].data,k.key_blocks[tag].data)]
 else:pts=[o.matrix_world@v.co for v in o.data.vertices]
 return BVHTree.FromPolygons(pts,[list(p.vertices) for p in o.data.polygons])
face=next(o for o in meshes() if o.name.startswith('Head |'))
for tag in ['YawPlus','YawMinus','Profile']:
 for w in [0.,.5,1.]:
    h=shape(face,w,tag)
    for ob in meshes():
        if ob['part']!='bangs' or not ob.data.shape_keys:continue
        hits=h.overlap(shape(ob,w,tag))
        if hits:
            y=[25+(1-ob.data.polygons[i].center.z)*971*524/120 for _,i in hits]
            print(tag,w,ob.name,len(hits),round(min(y)),round(max(y)))

