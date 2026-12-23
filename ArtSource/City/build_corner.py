"""构建可独立复用的圆弧与直段，实测拼接端点，导出 UE，渲染掠射和顺光证据。"""
import json
from pathlib import Path
from math import pi,cos,sin,hypot,radians
import sys
import bpy
import bmesh
from mathutils import Vector,Matrix

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from corners import CORNERS,PROFILES,sweep,arc_sockets
from kit import kit,name
from build import camera,CACHE


def materials():
    metal=bpy.data.materials.new("MI_City_Surface")
    metal.use_nodes=True
    bsdf=metal.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value=(.14,.21,.28,1)
    bsdf.inputs["Metallic"].default_value=.62
    bsdf.inputs["Roughness"].default_value=.31
    normal=metal.node_tree.nodes.new("ShaderNodeNormalMap")
    normal.location=(-300,90)
    normal.inputs["Strength"].default_value=.38
    tex=metal.node_tree.nodes.new("ShaderNodeTexImage")
    tex.location=(-920,60)
    tex.image=bpy.data.images.load(str(ROOT/"Trim_Normal_DX.png"))
    tex.image.colorspace_settings.name="Non-Color"
    tex.image.pack()
    conv=metal.node_tree.nodes.new("ShaderNodeVectorMath")
    conv.operation="MULTIPLY_ADD"
    conv.location=(-585,90)
    conv.inputs[1].default_value=(1,-1,1)
    conv.inputs[2].default_value=(0,1,0)
    metal.node_tree.links.new(tex.outputs[0],conv.inputs[0])
    metal.node_tree.links.new(conv.outputs[0],normal.inputs[1])
    metal.node_tree.links.new(normal.outputs[0],bsdf.inputs["Normal"])
    glass=bpy.data.materials.new("M_City_Glass")
    glass.use_nodes=True
    n=glass.node_tree.nodes
    bsdf=n["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value=(.038,.18,.29,1)
    bsdf.inputs["Metallic"].default_value=.3
    bsdf.inputs["Roughness"].default_value=.11
    bsdf.inputs["Alpha"].default_value=.46
    glass.diffuse_color=(.07,.27,.42,.46)
    metal.diffuse_color=(.16,.23,.29,1)
    return metal,glass


def create(k,mats):
    v,f,uvs,slots,smooth,seams=sweep(k)
    mesh=bpy.data.meshes.new(name(k))
    mesh.from_pydata(v,[],f)
    assert not mesh.validate(),k
    mesh.update()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    assert bm.calc_volume(signed=True)>0 and all(e.is_manifold and e.is_contiguous for e in bm.edges)
    bm.free()
    for i in sorted(set(slots)):
        mesh.materials.append(mats[i])
    mesh.uv_layers.new(name="Surface")
    mesh.color_attributes.new(name="City",type="BYTE_COLOR",domain="CORNER")
    uv=mesh.uv_layers[0]
    colors=mesh.color_attributes["City"]
    for face,coords,index,curve in zip(mesh.polygons,uvs,slots,smooth):
        face.material_index=index
        face.use_smooth=curve
        for loop,coord in zip(face.loop_indices,coords):
            colors.data[loop].color=(1,0,0,1)
            uv.data[loop].uv=coord
    # 曲面连续的径向法线延伸到弧端，确保与直段切线一致。
    mesh.update()
    if k.startswith("arc"):
        normals=[]
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                p=mesh.vertices[mesh.loops[li].vertex_index].co
                n=Vector((p.x-3.75,p.y-3.75,0)).normalized()
                normals.append(tuple(n if n.dot(poly.normal)>0 else -n) if poly.use_smooth else tuple(poly.normal))
        mesh.normals_split_custom_set(normals)
    mesh.calc_loop_triangles()
    mesh.calc_tangents()
    assert all(t.area>1e-10 for t in mesh.loop_triangles)
    obj=bpy.data.objects.new(name(k),mesh)
    bpy.context.collection.objects.link(obj)
    obj.asset_mark()
    bpy.context.view_layer.update()
    err=max(abs(d*100-b) for d,b in zip(obj.dimensions,CORNERS[k][1]))
    assert err<.1,(k,err)
    exp=mesh.copy()
    exp.transform(Matrix.Diagonal((1,-1,1,1)))
    exp.flip_normals()
    exp.update()
    if k.startswith("arc"):
        ns=[]
        for face in exp.polygons:
            for li in face.loop_indices:
                p=exp.vertices[exp.loops[li].vertex_index].co
                n=Vector((p.x-3.75,p.y+3.75,0)).normalized()
                ns.append(tuple(n if n.dot(face.normal)>0 else -n) if face.use_smooth else tuple(face.normal))
        exp.normals_split_custom_set(ns)
    obj.data=exp
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    bpy.ops.export_scene.fbx(filepath=str(ROOT/"FBX"/(name(k)+".fbx")),use_selection=True,
                             object_types={"MESH"},apply_unit_scale=True,axis_forward="-Y",axis_up="Z",
                             add_leaf_bones=False,mesh_smooth_type="FACE",use_triangles=True,
                             bake_anim=False,path_mode="STRIP",colors_type="SRGB")
    obj.select_set(False)
    obj.data=mesh
    bpy.data.meshes.remove(exp)
    bpy.context.collection.objects.unlink(obj)
    obj.use_fake_user=True
    return mesh,dict(mesh=name(k),sizeCm=CORNERS[k][1],triangles=len(mesh.loop_triangles),invalidEdges=0,
            boundsErrorCm=err,slots=[m.name for m in mesh.materials],collision=CORNERS[k][2],
            trimBands=[3,7] if max(slots) else [3],trimPlan=CORNERS[k][3],sockets=arc_sockets(k)),seams


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    mats=materials()
    data=json.loads((ROOT/"source.json").read_text(encoding="utf8"))
    meshes={}
    seams={}
    for k in CORNERS:
        meshes[k],data[k],seams[k]=create(k,mats)
    checks={}
    for profile in PROFILES:
        a,b="arc"+profile,"flat"+profile
        assert seams[a]==seams[b]
        # 实际成型顶点分别转换到汇合处的 (半径,高程)，检查两个方向的直段。
        pts=[(v.co.x*100-375,v.co.y*100-375,v.co.z*100) for v in meshes[a].vertices]
        ends=[(-y,z) for x,y,z in pts if abs(x)<.001]
        side=[(-x,z) for x,y,z in pts if abs(y)<.001]
        straight=[(730-v.co.y*100,v.co.z*100) for v in meshes[b].vertices if abs(v.co.x+2)<.001]
        drift=max(min(hypot(r-s,h-z) for s,z in group) for group in [side,ends] for r,h in straight)
        assert drift<.1
        checks[profile]=dict(samples=len(straight)*2,maxErrorCm=round(drift,6))
    (ROOT/"source.json").write_text(json.dumps(data,indent=2),encoding="utf8")
    (ROOT/"joins.json").write_text(json.dumps(checks,indent=2),encoding="utf8")
    sc=bpy.context.scene
    for p in kit()["rotunda"][1]:
        ob=bpy.data.objects.new(p["tag"],meshes[p["key"]])
        sc.collection.objects.link(ob)
        ob.location=[n/100 for n in p["pos"]]
        ob.rotation_euler.z=radians(p["yaw"])
    sc.world=bpy.data.worlds.new("Sky")
    sc.world.use_nodes=True
    bg=sc.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value=(.48,.66,.91,1)
    bg.inputs["Strength"].default_value=.85
    sun=bpy.data.lights.new("Sun","SUN")
    sun.energy=4
    sun.angle=radians(5)
    lamp=bpy.data.objects.new("Sun",sun)
    sc.collection.objects.link(lamp)
    sc.camera=bpy.data.objects.new("Camera",bpy.data.cameras.new("Camera"))
    sc.collection.objects.link(sc.camera)
    sc.render.engine="CYCLES"
    sc.cycles.samples=8
    sc.cycles.max_bounces=5
    sc.cycles.transparent_max_bounces=8
    sc.cycles.use_denoising=True
    sc.render.resolution_x,sc.render.resolution_y=1280,900
    sc.render.resolution_percentage=100
    sc.view_settings.look="AgX - Medium High Contrast"
    # 内部楼板仅用于玻璃透视与层间高程核对，独立显示集合。
    demo=bpy.data.collections.new("Review only")
    sc.collection.children.link(demo)
    for z in [0,4.2,8.2,12.2,16.2]:
        bpy.ops.mesh.primitive_cube_add(size=1,location=(1,1,z-.12))
        obj=bpy.context.object
        obj.dimensions=(9.8,9.8,.24)
        demo.objects.link(obj)
        sc.collection.objects.unlink(obj)
    for label,eye,focus,lens,ray in [
            ("close",(-11,-11,1.72),(-5,-5,2.28),44,(5,4,-6)),
            ("seam",(4,-12,2.5),(0,-7.5,3.4),48,(8,1,-3)),
            ("angle",(-22,-17,7.8),(-1,-1,7.7),34,(4,8,-6))]:
        lamp.rotation_euler=Vector(ray).to_track_quat("-Z","Y").to_euler()
        sc.camera.data.lens=lens
        camera(sc,eye,focus)
        sc.render.filepath=str(CACHE/("round-"+label+".png"))
        bpy.ops.render.render(write_still=True)
    sc.render.filepath="//Corner.png"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                area.spaces.active.region_3d.view_perspective="CAMERA"
                area.spaces.active.overlay.show_overlays=False
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"Corner.blend"))
    print("RESULT",json.dumps(checks))


if __name__=="__main__":
    main()
