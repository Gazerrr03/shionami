"""回读复审样段。要求 FBX 保留尺寸、UV、切线方向、材质槽次序和 UCX。"""
import bpy,sys,numpy as np,json,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from hudson import *
from meshwork import data

def normals(mesh):
    import bmesh
    mesh=mesh.copy()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4],ngon_method='BEAUTY')
    bm.to_mesh(mesh);bm.free();mesh.update()
    mesh.calc_tangents(uvmap=mesh.uv_layers[0].name)
    tan=data(mesh.loops,'tangent',3)
    normal=data(mesh.loops,'normal',3)
    sign=data(mesh.loops,'bitangent_sign')
    co=data(mesh.vertices,'co',3)[data(mesh.loops,'vertex_index',dtype='i')]
    color=mesh.color_attributes[0]
    a=data(color.data,'color',4)
    if color.domain=='POINT':a=a[data(mesh.loops,'vertex_index',dtype='i')]
    brick=(a[:,0]<.1)&(a[:,1]<.1)
    f=(np.abs(co[:,1])<.0001)&(normal[:,1]<-.99)&brick
    assert np.sum(f)>10
    v=np.cross(normal[f],tan[f])*sign[f,None]
    uv=data(mesh.uv_layers[0].data,'uv',2)[f]
    err=np.abs(uv-co[f][:,[0,2]]/[4,3.6]).max()
    assert err<.00001,err
    assert np.min(tan[f,0])>.99 and np.min(v[:,2])>.99
    result=dict(u=float(np.min(tan[f,0])),v=float(np.min(v[:,2])),texelOffset=float(err*2048))
    mesh.free_tangents()
    return result
def qa():
    cat=json.loads((OUT/'catalog.json').read_text(encoding='utf8'))
    scene=json.loads((OUT/'assembly.json').read_text(encoding='utf8'))
    assert not cat['approved'] and not scene['approved']
    bpy.ops.wm.open_mainfile(filepath=str(OUT/'Hudson_Study.blend'),load_ui=False)
    assert len([i for i in bpy.data.images if i.packed_file])==9
    for row in scene['instances']:
        ob=bpy.data.objects[row['uid']]
        assert ob.data==bpy.data.objects[cat['parts'][row['key']]['master']].data
        assert all(abs(i-1)<1e-6 for i in ob.scale)
        assert max(abs(a-b) for a,b in zip(row['xyz'],[ob.location.x*100,-ob.location.y*100,ob.location.z*100]))<.01
    report={'instances':len(scene['instances']),'fbx':{},'wall':{}}
    report['wall']['blender']=normals(bpy.data.objects['SM_HD_hud_segment'].data)
    for key,p in cat['parts'].items():
        assert p['degenerateUV']==p['nonmanifoldEdges']==0
        f=OUT/p['model']
        assert hashlib.sha256(f.read_bytes()).hexdigest()==p['sha256']
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=str(f),colors_type='LINEAR',use_image_search=False)
        o=bpy.data.objects[p['master']];m=o.data
        dims=np.array(o.dimensions)*100
        assert np.max(np.abs(dims-p['sourceSizeCm']))<.012,(dims,p['sourceSizeCm'])
        m.calc_loop_triangles()
        uv=data(m.uv_layers.active.data,'uv',2)
        assert np.isfinite(uv).all()
        tri=uv[data(m.loop_triangles,'loops',3,'i')].astype('d')
        a,b=tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]
        bad=int((np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])<1e-15).sum())
        assert len(m.loop_triangles)==p['triangles'],(key,len(m.loop_triangles),p['triangles'])
        assert len(m.color_attributes)==1
        assert [x.name for x in m.materials]==p['materials'],key
        hulls=[i for i in bpy.data.objects if i.name.startswith('UCX_')]
        assert len(hulls)==p['simpleCollision']
        if key=='shop_portal':
            for h in hulls:
                pts=np.array([(h.matrix_world@v.co)[:] for v in h.data.vertices])*100
                assert pts[:,0].max()<=110.01 or pts[:,0].min()>=289.99 or pts[:,2].min()>=249.99
        if key=='hud_segment':report['wall']['fbx']=normals(m)
        print('READBACK',key,len(m.loop_triangles),bad,len(hulls),flush=True)
        report['fbx'][key]=dict(triangles=p['triangles'],badUV=bad,ucx=len(hulls))
    print(report['wall'])
    (TEMP/'readback.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    assert not any(i['badUV'] for i in report['fbx'].values())
    print('PASS')
if __name__=='__main__':qa()
