import bpy,numpy as np
s=bpy.context.scene
def pts(o):
 m=o.data;n=len(m.vertices);a=np.zeros((n,3),'f');m.vertices.foreach_get('co',a.ravel())
 return a*np.array((971,971,-971))+(0,0,985)
obs=[o for o in s.objects if o.type=='MESH' and o['part'] not in ('cut','base')]
for o in obs:
 if o['part']=='head' or o['part']=='flow' and o.name.startswith('08 · Veil') or o.name.startswith(('Cape | shoulder','Coattail | split')):
    p=pts(o)
    print(o.name,o.active_material.name,len(p),np.round(p.min(0),1),np.round(p.max(0),1))
for k in ['flow','cape','tails']:
 ob=[o for o in obs if o['part']==k];ps=np.vstack([pts(o) for o in ob])
 for t in range(150,801,25):
    p=ps[np.abs(ps[:,2]-t)<5]
    if len(p):print(k,t,p.min(0)[:2].round(1),p.max(0)[:2].round(1))
print('mats',[(m.name, [n.name for n in m.node_tree.nodes if n.type=='VERTEX_COLOR']) for m in bpy.data.materials if m.users and m.name.startswith('Clay')][:40])
