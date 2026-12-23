"""Blender 后台批处理。只接收本地装配器生成的固定结构任务，不打开源项目或启用插件。"""
import json
from pathlib import Path
import sys
import bpy
import numpy as np

TMP = Path(sys.argv[-1])
ROOT = TMP.parent


def create(name, row):
    # 库约定 Blender 为米制，局部 Y 与 UE 相反，反转绕序以保持朝外法线。
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([(x/100,-y/100,z/100) for x,y,z in row["verticesCm"]],[],
                     [(a,c,b) for a,b,c in row["faces"]])
    mesh.update()
    if mesh.validate():
        raise ValueError(name+" 网格包含异常拓扑")
    ob=bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.select_set(True)
    return ob


def export(asset):
    row=json.loads((ROOT/asset["geometry"]).read_bytes())
    name=asset["id"]
    model=create(name,row)
    mesh=model.data
    materials=[]
    for s in asset["slots"]:
        mat=bpy.data.materials.new(s["name"])
        assert mat.name==s["name"]
        mesh.materials.append(mat)
        mat.roughness=s["roughness"]
        mat.metallic=s["metallic"]
        materials.append(mat)
    mesh.polygons.foreach_set("material_index",np.asarray(row["materialIndices"],dtype=np.int32))
    uv=mesh.uv_layers.new(name="UVMap")
    pairs=np.asarray(row["uv"],dtype=np.float32)
    pairs[:,1]=1-pairs[:,1]
    corners=np.empty(len(mesh.loops),dtype=np.int32)
    mesh.loops.foreach_get("vertex_index",corners)
    uv.data.foreach_set("uv",pairs[corners].ravel())
    mesh.polygons.foreach_set("use_smooth",np.ones(len(mesh.polygons),dtype=bool))
    mesh.normals_split_custom_set_from_vertices([(x,-y,z) for x,y,z in row["normals"]])
    mesh.update()
    hulls=[create(f"UCX_{name}_{i:02d}",h) for i,h in enumerate(row["hulls"])]
    bpy.context.view_layer.objects.active=model
    result=bpy.ops.export_scene.fbx(filepath=str(ROOT/asset["fbx"]),use_selection=True,object_types={"MESH"},
        apply_unit_scale=True,axis_forward="-Y",axis_up="Z",add_leaf_bones=False,mesh_smooth_type="FACE",
        use_triangles=True,bake_anim=False,path_mode="STRIP",embed_textures=False)
    if result!={"FINISHED"}:
        raise RuntimeError(name+" FBX 导出失败")
    for ob in (model,*hulls):
        mesh=ob.data
        bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.meshes.remove(mesh)
    for mat in materials:
        bpy.data.materials.remove(mat)


def image(key, path, mode):
    channel,*params=mode.split(":")
    im=bpy.data.images.load(str(TMP/path),check_existing=False)
    im.colorspace_settings.name="sRGB" if channel=="baseColor" else "Non-Color"
    if not len(im.pixels):
        raise ValueError("内嵌贴图解码失败")
    if channel in ("normal","mr") or params:
        values=np.empty(len(im.pixels),dtype=np.float32)
        im.pixels.foreach_get(values)
        if channel=="normal":
            values[1::4]=1-values[1::4]
        elif channel=="mr":
            values[::4]=1
        if params:
            # M_BlendMaster 的 Metallic A 是贴图槽，材质没有同名标量可用于相乘。
            metallic,ao=map(float,params)
            values[2::4]*=metallic
            values[::4]=1+ao*(values[::4]-1)
        im.pixels.foreach_set(values)
    im.filepath_raw=str(ROOT/key)
    im.file_format="PNG"
    im.save()
    bpy.data.images.remove(im)


batch=json.loads((TMP/"batch.json").read_bytes())
bpy.ops.wm.read_factory_settings(use_empty=True)
for key,(path,mode) in batch["images"].items():
    image(key,path,mode)
for asset in batch["assets"]:
    if asset["fbx"]:
        export(asset)
