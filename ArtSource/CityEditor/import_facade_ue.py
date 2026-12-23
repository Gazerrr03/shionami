"""在 LL_CITY_QA 指定的 UE 5.9 隔离工程导入并验收 14 件 Metro Facade 母件。

在已有三份正式材质的编辑器中使用 -EnablePlugins=GeometryScripting -ExecutePythonScript=...
只有全部实际渲染、材质与 UCX 校验通过才保存网格，材质与纹理不参与保存。
"""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_facade_ue as qa


def task(u,row):
    job = u.AssetImportTask()
    job.filename = str(qa.SOURCE/(row["name"]+".fbx"))
    job.destination_path = qa.DEST+"/Modules"
    job.automated = True
    job.replace_existing = True
    job.replace_existing_settings = True
    job.save = False
    options = u.FbxImportUI()
    options.import_as_skeletal = False
    options.import_materials = False
    options.import_textures = False
    data = options.static_mesh_import_data
    data.combine_meshes = True
    # 5.9 Interchange 同时用此开关控制自带 UCX 的读入。后续逐个检查没有额外自动碰撞。
    data.auto_generate_collision = row["convexCount"] > 0
    data.vertex_color_import_option = u.VertexColorImportOption.REPLACE
    data.normal_import_method = u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
    for key in dir(data):
        if key.startswith("one_convex_hull_per_") or key.startswith("reorder_material_to_fbx"):
            data.set_editor_property(key, True)
        elif key.startswith("generate_lightmap_") or key=="build_nanite":
            data.set_editor_property(key, False)
    job.options = options
    return job


def install(u,sub,assets):
    linked = {k:u.load_asset(path) for k,path in qa.PATHS.items()}
    for key,mat in linked.items():
        qa.require(isinstance(mat,u.MaterialInterface), ("请先生成材质",qa.PATHS[key]))
    qa.require(linked["LL_Facade_AB"].get_editor_property("parent").get_path_name()==qa.PARENT,
               "立面不透明材质须为 M_BlendMaster 的实例")
    def inventory():
        return set(u.EditorAssetLibrary.list_assets(qa.DEST, recursive=True, include_folder=False))
    before = inventory()
    jobs = [task(u,row) for row in assets.values()]
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(jobs)
    for row,job in zip(assets.values(),jobs):
        paths = list(job.get_editor_property("imported_object_paths"))
        qa.require(paths==[row["assetPath"]], (row["name"],"导入路径或多余资源",paths))
        mesh = u.load_asset(row["assetPath"])
        qa.require(isinstance(mesh,u.StaticMesh), row["assetPath"])
        slots = mesh.get_editor_property("static_materials")
        labels = [str(s.get_editor_property("imported_material_slot_name")) for s in slots]
        qa.require(labels==row["slots"], (row["name"],"材质排序",labels,row["slots"]))
        for i,label in enumerate(labels):
            mesh.set_material(i,linked[label])
        settings = sub.get_lod_build_settings(mesh,0)
        field = qa.reflected(settings,"UseFullPrecisionUVs")
        if not settings.get_editor_property(field):
            settings.set_editor_property(field,True)
            sub.set_lod_build_settings(mesh,0,settings)
    allowed = {row["assetPath"].split(".")[0] for row in assets.values()}
    extra = {a.split(".")[0] for a in inventory()-before} - allowed
    qa.require(not extra, ("发生额外材质、纹理或网格导入",extra))


if __name__=="__main__":
    qa.run(install)
