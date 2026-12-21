import bpy,numpy as np,json,hashlib,os
from pathlib import Path
sc=bpy.context.scene
base=json.load(open('source/manifest.json'))
def fibres():
    for k,d in base.items():
        o=sc.objects[d['name']]
        if o.active_material.name.startswith('Clay · Fibre '):yield k,o,d['n']
    for o in sc.objects:
        if str(o.get('guide','')).startswith('j'):yield o['guide'],o,o['around']
def array(data,key,dim=3,dt='f'):
    v=np.empty(len(data)*dim,dt)
    data.foreach_get(key,v)
    return v.reshape(-1,dim) if dim!=1 else v
def surface(o,n):
    me=o.data
    xyz=array(me.vertices,'co')[:-2].reshape(-1,n,3)
    loops=array(me.loops,'vertex_index',1,'i')
    uv=np.zeros((len(me.vertices),2),'f')
    uv[loops]=array(me.uv_layers.active.uv,'vector',2)
    u=uv[:-2].reshape(-1,n,2)
    xyz=(xyz-[0,0,1])*[4240,-4240,-4240]+[263,0,25]
    mat=o.active_material;tex=mat.node_tree.nodes['Silk'].image
    return xyz,u,tex

