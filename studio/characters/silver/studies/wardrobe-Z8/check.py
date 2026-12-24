"""Reopen the saved Z8 copy, measure the waist and check two evaluated poses."""
import bpy as b, numpy as np
s=b.context.scene
assert 'Z7 Lift' in b.data.objects['Silver | FK'].keys()
o=b.data.objects['Jacket | tailored shell']
assert len(o.data.vertices)==147438 and o.data.shape_keys
assert o.active_material.node_tree.nodes.get('Principled BSDF').inputs['Normal'].is_linked
assert b.data.objects['Head | integrated nose and lips'].data.color_attributes.get('09B1 complexion')
def vertices(me):
    v=np.zeros((len(me.vertices),3),'f')
    me.vertices.foreach_get('co',v.ravel())
    assert np.isfinite(v).all()
    return v*1.86
for name in ['A | Continuous fitting body','Jacket | fitted ribcage','Jacket | tailored shell']:
    pts=vertices(b.data.objects[name].data)
    band=pts[(np.abs(pts[:,2]-1.2)<.008)&(np.abs(pts[:,0])<.14)]
    if len(band):print('band',name,len(band),np.ptp(band,axis=0)*1000)
for f in (1501,1575):
    s.frame_set(f)
    ev=o.evaluated_get(b.context.evaluated_depsgraph_get())
    pts=vertices(ev.data)
    assert len(pts)==147438
    print('pose',f,'finite',len(pts))
