import bpy, numpy as np, json, collections
sc=bpy.context.scene
v=next(v for v in sc.view_layers if v.name.startswith('DRESS'))
bpy.context.window.view_layer=v
print([l.name for l in sc.view_layers])
arr={};d={}
for o in v.objects:
 if o.type!='MESH':continue
 p=o.get('part');m=o.data
 if p in ['bangs','coif','flow']:continue
 a=np.array([tuple(q.co) for q in m.vertices]);arr[o.name]=a
 col=[(l.name,l.domain,l.data_type) for l in m.color_attributes]
 for l in m.color_attributes:arr[o.name+'@'+l.name]=np.array([tuple(q.color) for q in l.data])
 keys=[k.name for k in m.shape_keys.key_blocks] if m.shape_keys else []
 if keys:
    for k in m.shape_keys.key_blocks:arr[o.name+'!'+k.name]=np.array([tuple(q.co) for q in k.data])
 d[o.name]=[p,len(a),o.active_material.name,col,keys,(a.min(0)*971).round(2).tolist(),(a.max(0)*971).round(2).tolist(),np.array(o.matrix_world).round(4).tolist(),[g.name for g in o.vertex_groups if any(x.group==g.index for x in m.vertices[0].groups)]]
 if p=='head':print(o.name,' '.join(map(str,d[o.name][1:7])))
print('transforms',collections.Counter(str(z[7])for z in d.values()).most_common(4))
print('materials',collections.Counter(z[2]for z in d.values()))
np.savez('work/stock.npz',**arr);json.dump(d,open('work/objects.json','w'),ensure_ascii=False)

