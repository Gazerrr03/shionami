"""Pack evaluated Blender meshes into a standalone viewer. No remote scripts, no network access."""
import bpy, numpy as np, base64, zlib, json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
P = ROOT.parents[2] / '.work' / 'silver-rebuild'
P.mkdir(parents=True, exist_ok=True)
def pack(x):return base64.b64encode(zlib.compress(x.tobytes(),6)).decode()
def read(seq,att,k,dtype=np.float32):
    a=np.empty(k*len(seq),dtype=dtype)
    seq.foreach_get(att,a)
    return a.reshape(-1,k)
def collect(name):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'source'/(name+'.blend')), load_ui=False, use_scripts=False)
    sc=bpy.context.scene
    rig=next((o for o in sc.objects if o.type=='ARMATURE'),None)
    out=[]
    for flag,active in ([(None,False)]+[(k,v) for k in ('Smile','Blink') for v in (False,True)]+[('HideHair',False),('HideCape',False)] if rig else [(None,False)]):
        if flag in ('Smile','Blink'):
            rig[flag]=float(active);rig.update_tag();sc.frame_set(1)
        graph=bpy.context.evaluated_depsgraph_get()
        vertices=[];faces=[];offset=0
        for obj in sc.objects:
            if obj.type!='MESH':continue
            key=obj.data.shape_keys
            which=key.key_blocks[1].name if key and len(key.key_blocks)>1 else None
            if obj.users_collection[0].name.startswith('03  流银'):which='HideHair'
            if obj.users_collection[0].name.startswith('12  单肩披风'):which='HideCape'
            if which!=flag:continue
            ob=obj.evaluated_get(graph);me=ob.to_mesh()
            me.calc_loop_triangles()
            f=read(me.loop_triangles,'vertices',3,np.int32)
            a=read(me.vertices,'co',3)
            n=read(me.vertices,'normal',3)
            col=me.color_attributes.get('Pigment')
            if col:
                c=read(col.data,'color',4)[:,:3]
            else:c=np.tile(obj.data.materials[0].diffuse_color[:3],(len(a),1))
            color=(np.clip(c,0,1)**(1/2.2)*255).round().astype('uint8')
            normals=(np.clip(n,-1,1)*127).round().astype('int8').view('uint8')
            xyz=(a*14000).round().astype('<i2').view('uint8')
            vs=np.hstack([xyz,normals,color])
            vertices.append(vs);faces.append(f+offset);offset+=len(a)
            ob.to_mesh_clear()
        out.append([flag,pack(np.vstack(vertices)),pack(np.vstack(faces).astype('<u4')),active])
        print('view',name,flag,offset,flush=True)
        if flag in ('Smile','Blink'):
            rig[flag]=0.;rig.update_tag();sc.frame_set(1)
    return out
data=[collect('YeXuan')]
(P/'Preview.html').write_text((ROOT/'tools/viewer.html.in').read_text().replace('/*GEOMETRY*/',json.dumps(data,separators=(',',':'))))
