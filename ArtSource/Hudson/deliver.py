"""隔离导出 UE 用 FBX，UCX 不封门、不封楼梯洞口。材质在项目端按槽位绑定。"""
import bpy,hashlib
from hudson import OUT

def colliders(p):
    hulls=[]
    def block(a,b,c,d,e,f,rise=0):
        assert d>a and e>b and f>c
        hulls.append([(a,b,c),(d,b,c+rise),(d,e,c+rise),(a,e,c),
                      (a,b,f),(d,b,f+rise),(d,e,f+rise),(a,e,f)])
    if p.key=='shop_portal':
        block(0,0,0,110,20,360)
        block(290,0,0,400,20,360)
        block(110,0,250,290,20,360)
    elif p.kind=='bay':
        block(0,0,0,400,20,360)
    elif p.kind=='leaf':
        block(.2,-2.4,.7,89.8,3.3,249.4)
    elif p.key.startswith('escape_'):
        rise=p.key=='escape_rise'
        level=360 if rise else 0
        if rise:
            block(0,-95,346,400,-31,360)
            block(315,-164,346,400,-95,360)
            block(.2,-154,3,315,-101,20,340)
        else:block(0,-164,-14,400,-31,0)
        block(0,-165,level,400,-160,level+103)
        left='open_r' in p.key
        a=0 if left else 396
        block(a,-160,level,a+4,-31,level+103)
    return hulls

def export(obj,p,row):
    sc=bpy.context.scene
    for o in bpy.context.selected_objects:o.select_set(False)
    tmp=[]
    hulls=colliders(p)
    for j,v in enumerate(hulls):
        m=bpy.data.meshes.new('UCX')
        m.from_pydata([[c*.01 for c in pt] for pt in v],[],[(3,2,1,0),(4,5,6,7),
                      (0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
        m.update()
        h=bpy.data.objects.new(f'UCX_{obj.name}_{j:02}',m)
        sc.collection.objects.link(h)
        tmp.append(h)
    bpy.context.view_layer.update()
    for o in tmp+[obj]:o.select_set(True)
    path=OUT/'FBX'/(obj.name+'.fbx')
    path.parent.mkdir(exist_ok=True)
    assert bpy.ops.export_scene.fbx(filepath=str(path),use_selection=True,object_types={'MESH'},
                 mesh_smooth_type='FACE',use_triangles=True,colors_type='LINEAR',
                 apply_unit_scale=True,axis_forward='-Y',axis_up='Z',add_leaf_bones=False,
                 use_mesh_modifiers=True,bake_anim=False,path_mode='STRIP',embed_textures=False)=={'FINISHED'}
    for o in tmp:
        m=o.data
        bpy.data.objects.remove(o,do_unlink=True)
        bpy.data.meshes.remove(m)
    obj.select_set(False)
    return dict(model=path.relative_to(OUT).as_posix(),sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                simpleCollision=len(hulls),lod='LOD0',collisionPolicy='UCX' if hulls else 'NoCollision')
