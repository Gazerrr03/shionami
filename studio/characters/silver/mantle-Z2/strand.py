"""Export only. The original .blend retains its authored vertex colour.
Transfer the curve tangent in a normalized channel, independent of strip seams."""
for o in hair:
    if not o.active_material.name.startswith('Clay · Fibre '):continue
    me=o.data
    n=strips[o.name]
    xyz=np.empty((len(me.vertices),3),'f')
    me.vertices.foreach_get('co',xyz.ravel())
    rings=xyz[:-2].reshape(-1,n,3)
    path=rings.mean(axis=1)
    t=np.gradient(path,axis=0)
    # Smooth the centreline tangent before expanding it over the cross section.
    for step in range(3):
        t[1:-1]=.25*(t[:-2]+2*t[1:-1]+t[2:])
    t/=np.maximum(np.linalg.norm(t,axis=-1,keepdims=True),1.e-9)
    assert np.min(np.linalg.norm(t,axis=-1))>.99,o.name
    arr=np.ones((len(xyz),4),'f')
    arr[:-2,:3]=np.repeat(t[:,[0,2,1]]*[.5,.5,-.5]+.5,n,axis=0)
    arr[-2:]=arr[[0,-3]]
    me.color_attributes['Fibre'].data.foreach_set('color',arr.ravel())
    me.update()


