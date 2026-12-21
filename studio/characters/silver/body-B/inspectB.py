import bpy
s=bpy.context.scene
for o in s.objects:
 if o.type!='MESH':continue
 if o.name.startswith(('B | Taper 04','08 · Veil 01','08 · Lining')):
    print(o.name,o.data.color_attributes.keys(),[(e.name,e.domain,e.data_type,tuple(e.data[0].color) if e.data else 'NONE') for e in o.data.color_attributes],o.active_material)
    print([(n.name,[(i.name,i.links[0].from_node.name) for i in n.inputs if i.links]) for n in o.active_material.node_tree.nodes])
 if o.name.startswith(('Belt |','Buckle |','Jabot |','Brooch','Clasp','Insignia | pendant','Aiguillette | crest')):
    print(o.name,[round(971*p,1) for p in o.bound_box[0]],[round(971*p,1)for p in o.bound_box[6]])
