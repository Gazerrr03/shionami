"""Blender 5.3 将母件的平铺与 Trim 色彩重采样到独占图块。只处理内存副本。"""
import bpy, numpy as np, json, math, hashlib, struct
from pathlib import Path
from bl_ext.user_default.marso.core import mesh_export
ROOT=Path(__file__).resolve().parents[2]
kit=ROOT/'library/kits/metro_facade'
dest=ROOT/'Saved/CityV2/Upload'
dest.mkdir(parents=True,exist_ok=True)
N=2048
pad=6
catalog=json.loads((kit/'catalog.json').read_text(encoding='utf-8'))
bpy.ops.wm.open_mainfile(filepath=str(kit/'metro_facade.blend'),load_ui=False)
sources={}
for im in bpy.data.images:
    if im.name.startswith('T_Rain_') and '_BC' in im.name:
        width,height=im.size
        pixels=np.empty(width*height*4,dtype=np.float32)
        im.pixels.foreach_get(pixels)
        sources[int('Trim' in im.name)]=pixels.reshape(height,width,4)
assert len(sources)==2
def pack(faces,scale):
    shelf=[]; out={};z=0
    for i,f in sorted(faces.items(),key=lambda x:-x[1]['dims'][1]):
        w,h=[math.ceil(a*scale)+pad*2 for a in f['dims']]
        for row in shelf:
            if row[2]>=h and row[0]+w<=N:break
        else:
            if z+h>N or w>N:return None
            row=[0,z,h];shelf.append(row);z+=h
        out[i]=(row[0],row[1],w,h)
        row[0]+=w
    return out

def make(p):
    obj=bpy.data.objects[p['master']]
    mesh=obj.data
    uv=mesh.uv_layers.active
    faces={}
    for poly in mesh.polygons:
        idx=poly.loop_start
        src=np.array([uv.data[l].uv[:] for l in poly.loop_indices])
        slot=mesh.materials[poly.material_index].name
        red=int(mesh.color_attributes['Channel'].data[idx].color[0]>.5)
        family=red if 'Facade' in slot else 2 if 'Glazing' in slot else 3
        span=np.ptp(src,axis=0)
        if np.min(span)<1e-8:
            assert family>1
            pts=np.array([mesh.vertices[j].co[:] for j in poly.vertices])
            a=pts[1]-pts[0];a/=np.linalg.norm(a)
            src=pts@np.array([a,np.cross(poly.normal[:],a)]).T
            span=np.ptp(src,axis=0)
        dims=span*np.array([1,4 if red and family==1 else 1])
        pts=np.array([mesh.vertices[j].co[:] for j in poly.vertices])
        perimeter=np.linalg.norm(pts-np.roll(pts,1,axis=0),axis=1).sum()
        dims*=perimeter/(2*dims.sum())
        faces[poly.index]=dict(dims=dims,src=src,family=family,pts=pts)
    lo,hi=1.,2000.
    for _ in range(18):
        mid=(lo+hi)/2
        if pack(faces,mid):lo=mid
        else:hi=mid
    layout=pack(faces,lo);assert layout
    bake=np.zeros((N,N,4),dtype=np.float32);bake[:,:,3]=1.
    coords=[]
    for i,(x,y,width,height) in layout.items():
        f=faces[i];src=f['src'];family=f['family']
        span=np.ptp(src,axis=0);size=f['dims']*lo
        start=src.min(axis=0)
        local=(src-start)/span
        result=(local*size+[x+pad,y+pad])/N
        for l,xy in zip(mesh.polygons[i].loop_indices,result):uv.data[l].uv=xy
        coords.append(dict(face=i,xyz=f['pts'].tolist(),uv=src.tolist(),marso=result.tolist(),role=family))
        if family<2:
            source=sources[family];h,w,_=source.shape
            xx=(np.clip((np.arange(width)+.5-pad)/size[0],0,1)*span[0]+start[0])*w
            yy=(np.clip((np.arange(height)+.5-pad)/size[1],0,1)*span[1]+start[1])*h
            block=source[np.floor(yy).astype(int)[:,None]%h,np.floor(xx).astype(int)[None,:]%w,:3]
            bake[y:y+height,x:x+width,:3]=block
        else:bake[y:y+height,x:x+width,:3]=[.052,.103,.139] if family==2 else [1.,.83,.56]
    key=p['id']
    while len(mesh.uv_layers)>1:mesh.uv_layers.remove(mesh.uv_layers[-1])
    for attr in list(mesh.color_attributes):mesh.color_attributes.remove(attr)
    mesh.materials.clear()
    mat=bpy.data.materials.new('Facade_'+key)
    mat.use_nodes=True
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
    image=bpy.data.images.new('Surface_'+key,width=N,height=N,alpha=False)
    image.pixels.foreach_set(bake.ravel());image.update();image.pack()
    tex.image=image
    mat.node_tree.links.new(tex.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    assert mesh_export.has_base_color_texture(obj)
    glb=mesh_export.export_object_to_glb_bytes(bpy.context,obj)
    spec=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]])
    assert len(spec['meshes'])==1 and len(spec['images'])==1 and len(spec['materials'])==1
    (dest/(key+'.glb')).write_bytes(glb)
    (dest/(key+'.json')).write_text(json.dumps(coords,separators=(',',':')),encoding='utf-8')
    print('READY',key,len(glb),round(lo,2),len(layout),flush=True)
    return hashlib.sha256(glb).hexdigest()
records={p['id']:make(p) for p in catalog['parts']}
assert len(records)==14
(dest/'ready.json').write_text(json.dumps(records,indent=2),encoding='utf-8')
