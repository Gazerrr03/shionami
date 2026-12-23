"""用 Blender 生成两个可伸缩截面。坐标以 UE 厘米表示，原点在包围盒中心。"""
from pathlib import Path
from math import pi, cos, sin, dist, isclose
import hashlib
import json
import bpy
import bmesh
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE/'FBX'
WORK = HERE.parents[1]/'Saved/CityEditor/Finishes'
SEGMENTS = 16
RING = [(-50., -50.), (50., -50.), (-50., 50.)]
ARC = [RING[0]] + [(100*cos(i*pi/32)-50, 100*sin(i*pi/32)-50) for i in range(SEGMENTS+1)]
NAMES = {'SM_CityEditor_Wedge': RING, 'SM_CityEditor_Quarter': ARC}


def make(name, ring):
    """厘米反射 Y 映射到 Blender 米，再反转面序，直边硬切，外圆沿弧长连续展开。"""
    n = len(ring)
    vertices = [(x*.01, -y*.01, z) for z in (-.5,.5) for x,y in ring]
    faces, uvs = [], []

    def add(indices, coords):
        faces.append(indices[::-1])
        uvs.extend(coords[::-1])

    # 两个端盖沿扇形分割，UV0 为每 4 米一周期，岛之间保留独立间隔。
    for top in [0,1]:
        for i in range(1,n-1):
            ids = [0,i,i+1] if top else [0,i+1,i]
            add([j+n*top for j in ids],
                [(.08+top*.38+(ring[j][0]+50)/400, .48+(ring[j][1]+50)/400) for j in ids])

    offset = .05
    for i,a in enumerate(ring):
        j = (i+1)%n
        end = offset+dist(a,ring[j])/400
        add([i,j,n+j,n+i], [(offset,.05),(end,.05),(end,.30),(offset,.30)])
        offset = end

    geo = bpy.data.meshes.new(name)
    geo.from_pydata(vertices, [], faces)
    uv = geo.uv_layers.new(name='UVMap', do_init=False)
    uv.data.foreach_set('uv',np.asarray(uvs,dtype='f').ravel())
    if n>3:
        for face in geo.polygons[2*(n-2)+1:-1]:
            face.use_smooth = True
        for edge in geo.edges:
            a,b = edge.vertices
            edge.use_edge_sharp = abs(a-b)!=n or a%n in (0,1,n-1)
    geo.materials.append(bpy.data.materials.get('MI_Rain_Wall') or bpy.data.materials.new('MI_Rain_Wall'))
    geo.update()
    assert not geo.validate()
    obj = bpy.data.objects.new(name,geo)
    bpy.context.collection.objects.link(obj)
    ucx = bpy.data.objects.new('UCX_'+name+'_00',geo.copy())
    ucx.data.name = ucx.name
    ucx.data.materials.clear()
    ucx.display_type = 'WIRE'
    ucx.hide_render = True
    bpy.context.collection.objects.link(ucx)
    return obj,ucx


def validate(obj, ring):
    """实际导出的 FBX 再导回。核对闭合、方向、顶点、单位、像素密度和 UV 退化。"""
    mesh = obj.data
    mesh.calc_loop_triangles()
    points = np.array([(obj.matrix_world@v.co).to_tuple() for v in mesh.vertices],dtype='d')*[100,-100,100]
    expected = np.array([(x,y,z) for x,y in ring for z in [-50,50]],dtype='d')
    distance = np.linalg.norm(points[None,:,:]-expected[:,None,:],axis=2)
    error = max(float(distance.min(0).max()), float(distance.min(1).max()))
    assert error<.002 and len(mesh.loop_triangles)==4*len(ring)-4, (obj.name,error)
    # FBX 导回时可能因法线拆点。焊接只发生在测量用的副本。
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=1e-6)
    try:
        assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
        assert all(v.is_manifold for v in bm.verts)
        volume=bm.calc_volume(signed=True)
        area=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:]+ring[:1]))/20000
        assert isclose(volume,area,rel_tol=1e-5), (obj.name, volume, area)
    finally:
        bm.free()
    result = dict(triangles=len(mesh.loop_triangles),volumeM3=volume,maxErrorCm=error)
    if not obj.name.startswith('UCX_'):
        uv=np.array([v.uv[:] for v in mesh.uv_layers.active.data],dtype='d')
        assert np.all((uv>0)&(uv<1))
        peak=0.
        for tri in mesh.loop_triangles:
            p=points[list(tri.vertices)]
            q=uv[list(tri.loops)]
            e=p[1:]-p[0]
            j=np.linalg.pinv(e)@((q[1:]-q[0])*400)
            hi,lo=np.linalg.svd(j,compute_uv=False)
            peak=max(peak,hi/lo)
            assert .99998<=lo<=hi<=1.00002,(obj.name,lo,hi)
        result['maxUVRatio']=float(peak)
    return result


def main():
    assert bpy.app.background and bpy.app.version>=(4,2,0)
    assert OUT.drive.upper()=='E:'
    OUT.mkdir(exist_ok=True)
    WORK.mkdir(exist_ok=True,parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    output = {}
    for name,ring in NAMES.items():
        obj,ucx=make(name,ring)
        bpy.context.view_layer.objects.active=obj
        obj.select_set(True)
        ucx.select_set(True)
        dest=OUT/(name+'.fbx')
        result=bpy.ops.export_scene.fbx(filepath=str(dest), use_selection=True, object_types={'MESH'},
            apply_unit_scale=True, axis_forward='-Y', axis_up='Z', add_leaf_bones=False, mesh_smooth_type='FACE',
            use_triangles=True, bake_anim=False, path_mode='STRIP')
        assert result=={'FINISHED'}
        output[name] = dict(sha256=hashlib.sha256(dest.read_bytes()).hexdigest())
        obj.select_set(False)
        ucx.select_set(False)
        ucx.hide_set(True)
    # 使用同一原点便于更换网格。保留一个可见，便于打开文件检查。
    bpy.data.objects['SM_CityEditor_Wedge'].hide_set(True)
    bpy.context.view_layer.update()
    assert bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Units.blend'),compress=True)=={'FINISHED'}
    for name,ring in NAMES.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        result=bpy.ops.import_scene.fbx(filepath=str(OUT/(name+'.fbx')),use_custom_normals=True,use_image_search=False)
        assert result=={'FINISHED'}
        objects={o.name:o for o in bpy.context.scene.objects if o.type=='MESH'}
        assert set(objects)=={name,'UCX_'+name+'_00'},list(objects)
        output[name].update(validate(objects[name],ring))
        output[name]['collision']=validate(objects['UCX_'+name+'_00'],ring)
    data=dict(blender=bpy.app.version_string, assets=output)
    (WORK/'UnitCheck.json').write_text(json.dumps(data,indent=2),encoding='utf-8')
    print("CITY_UNITS_OK",json.dumps(data,ensure_ascii=False))


if __name__=='__main__':
    main()
