"""在隔离 UE 5.9 离屏编辑器导入，保存 City 下的资源，用完退出测试编辑器。"""
import json
from pathlib import Path
import unreal as u

ROOT = Path(__file__).resolve().parent
DEST = "/Game/AI_layout/City"
tools = u.AssetToolsHelpers.get_asset_tools()
edit = u.MaterialEditingLibrary
source = json.loads((ROOT/"source.json").read_text(encoding="utf-8"))


def import_task(path):
    task=u.AssetImportTask()
    task.filename=str(path)
    task.destination_path=DEST
    task.automated=True
    task.replace_existing=True
    task.replace_existing_settings=True
    task.save=False
    return task


PARENT="/Game/SenseiMaterials/Materials/M_BlendMaster"


def material():
    """A 给大面世界投影，B 在 UV0 上读取高模烘焙和色块。只创建一个实例。"""
    parent=u.load_asset(PARENT)
    assert isinstance(parent,u.Material)
    names=["T_City_Concrete","T_City_Trim_Color","Trim_Normal_DX","Trim_AO"]
    tools.import_asset_tasks([import_task(ROOT/(key+".png")) for key in names])
    base,trim,norm,ao=[u.load_asset(DEST+"/"+key) for key in names]
    base.set_editor_property("srgb",True)
    trim.set_editor_property("srgb",True)
    norm.set_editor_property("compression_settings",u.TextureCompressionSettings.TC_NORMALMAP)
    norm.set_editor_property("srgb",False)
    norm.set_editor_property("flip_green_channel",False)
    ao.set_editor_property("compression_settings",u.TextureCompressionSettings.TC_MASKS)
    ao.set_editor_property("srgb",False)
    name="MI_City_Surface"
    if u.EditorAssetLibrary.does_asset_exist(DEST+"/"+name):
        mi=u.load_asset(DEST+"/"+name)
        edit.clear_all_material_instance_parameters(mi)
    else:
        mi=tools.create_asset(name,DEST,u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew())
    edit.set_material_instance_parent(mi,parent)
    values={
        "static_switch":{"UseOldVertexBlending?":True,"Second Material Layer?":True,
                         "Third Material Layer?":False,"Triplanar? A":True,"Triplanar? B":False,
                         "Use Height Texture? A":False,"Use Height Texture? B":False,"Use AO? B":False},
        # 原父材质独立 AO 参数没有默认纹理。遮蔽已烘入 Trim 色图，避免重复压暗。
        "texture":{"Albedo Color A":base,"Albedo Color B":trim,"Normal B":norm},
        "vector":{"Size Triplanar A":u.LinearColor(.25,.25,.25,0)},
        "scalar":{"Size A":.25,"Normal Strength B":.64}
    }
    for kind,params in values.items():
        setter=getattr(edit,"set_material_instance_"+kind+"_parameter_value")
        for param,value in params.items():
            if not setter(mi,param,value):
                raise RuntimeError("实例参数设置失败 "+param)
    edit.update_material_instance(mi)
    assert mi.get_editor_property("parent")==parent
    for key,value in values["texture"].items():
        assert edit.get_material_instance_texture_parameter_value(mi,key)==value
    return mi,base,trim,norm,ao


def signage():
    task=import_task(ROOT/"T_City_Signs.png")
    tools.import_asset_tasks([task])
    tex=u.load_asset(DEST+"/T_City_Signs")
    assert isinstance(tex,u.Texture2D)
    tex.set_editor_property("srgb",True)
    if u.EditorAssetLibrary.does_asset_exist(DEST+"/M_City_Signs"):
        mat=u.load_asset(DEST+"/M_City_Signs")
        edit.delete_all_material_expressions(mat)
    else:
        mat=tools.create_asset("M_City_Signs",DEST,u.Material,u.MaterialFactoryNew())
    mat.set_editor_property("blend_mode",u.BlendMode.BLEND_MASKED)
    sample=edit.create_material_expression(mat,u.MaterialExpressionTextureSample,-550,-110)
    sample.set_editor_property("texture",tex)
    assert edit.connect_material_property(sample,"",u.MaterialProperty.MP_BASE_COLOR)
    assert edit.connect_material_property(sample,"A",u.MaterialProperty.MP_OPACITY_MASK)
    light=edit.create_material_expression(mat,u.MaterialExpressionMultiply,-220,120)
    light.set_editor_property("const_b",1.45)
    assert edit.connect_material_expressions(sample,"",light,"A")
    assert edit.connect_material_property(light,"",u.MaterialProperty.MP_EMISSIVE_COLOR)
    edit.recompile_material(mat)
    return mat,tex


def glazing():
    """曲面与切线直段使用同一透明玻璃。"""
    import architectural_glass
    name="M_City_Glass"
    if u.EditorAssetLibrary.does_asset_exist(DEST+"/"+name):
        mat=u.load_asset(DEST+"/"+name)
    else:
        mat=tools.create_asset(name,DEST,u.Material,u.MaterialFactoryNew())
    return architectural_glass.build(mat)


def main():
    mat,tex,trim,norm,ao=material()
    signs,rgba=signage()
    glass=glazing()
    tasks=[]
    for row in source.values():
        task=import_task(ROOT/"FBX"/(row["mesh"]+".fbx"))
        options=u.FbxImportUI()
        options.import_as_skeletal=False
        options.import_materials=False
        options.import_textures=False
        data=options.static_mesh_import_data
        data.combine_meshes=True
        data.auto_generate_collision=False
        data.vertex_color_import_option=u.VertexColorImportOption.REPLACE
        task.options=options
        tasks.append(task)
    tools.import_asset_tasks(tasks)
    sub=u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
    packages=[a.get_outer() for a in (mat,tex,trim,norm,ao,signs,rgba,glass)]
    report={}
    for k,row in source.items():
        obj=u.load_asset(DEST+"/"+row["mesh"])
        assert isinstance(obj,u.StaticMesh),k
        slots=obj.get_editor_property("static_materials")
        assert len(slots)==len(row["slots"]),(k,len(slots))
        obj.set_material(0,signs if row["trimPlan"]=="RGBA" else mat)
        if len(slots)==2:
            assert "Glass" in str(slots[1].get_editor_property("imported_material_slot_name")),k
            obj.set_material(1,glass)
        if k in ("stair","light","round","ac") and hasattr(u,"ProceduralMeshLibrary"):
            vertices, *_ = u.ProceduralMeshLibrary.get_section_from_static_mesh(obj,0,0)
            if k=="round":
                assert min(v.x+v.y for v in vertices)>-166, "圆角导入朝向错误"
            if k=="stair":
                assert min(v.x for v in vertices if v.z>399)>299, "梯顶方向错误"
            if k=="ac":
                assert min(v.y for v in vertices if v.x>47)>-17, "外机方向错误"
        bounds=obj.get_bounding_box()
        size=list((bounds.max-bounds.min).to_tuple())
        origin=list(((bounds.min+bounds.max)/2).to_tuple())
        err=max(abs(x-y) for x,y in zip(size+origin,row["sizeCm"]+[0,0,row["sizeCm"][2]/2]))
        assert err < .1,(k,err,size,origin)
        collision="off"
        if k in ("core","road","walk","kerb","retail","shutter","ribbon","gold","far"):
            sub.remove_collisions(obj)
            sub.add_simple_collisions(obj,u.ScriptingCollisionShapeType.BOX)
            assert sub.get_simple_collision_count(obj)==1
            collision="box"
        elif row["collision"]:
            obj.get_editor_property("body_setup").set_editor_property(
                "collision_trace_flag",u.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
            collision="complex"
        report[k]=dict(assetPath=obj.get_path_name(),sourceSizeCm=size,sourceOriginCm=origin,
                       material=obj.get_material(0).get_path_name(),errorCm=err,collision=collision,
                       slots=[obj.get_material(i).get_path_name() for i in range(len(slots))])
        packages.append(obj.get_outer())
    if not u.EditorLoadingAndSavingUtils.save_packages(packages,False):
        raise RuntimeError("未能写入城市资源")
    (ROOT/"ue.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    u.log("CITY_IMPORTED "+str(len(report)))


if __name__=="__main__":
    try:
        main()
    finally:
        u.SystemLibrary.quit_editor()
