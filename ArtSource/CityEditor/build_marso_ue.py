"""仅限 LL_CITY_QA 隔离副本。使用 -EnablePlugins=GeometryScripting -asynctexturecompilation=0。
LL59_MARSO_STAGE 可选 meshes、pilot（单件不保存）、materials、check（重开复核）。
"""
import json
import os
import shutil
from pathlib import Path
import sys
import traceback
import unreal as u

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import check_facade_ue as qa
from check_facade_ue import require
import import_facade_ue

ME = u.MaterialEditingLibrary
EA = u.EditorAssetLibrary
DEST = qa.DEST + "/Marso/"
SWITCH = "UseMarsoUV1"
PROJECT = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()


def verify_root():
    target = os.environ.get("LL_CITY_QA")
    require(target and Path(target).resolve()==PROJECT and PROJECT.drive.upper()=="E:"
            and PROJECT.name.startswith("LL59_ExportQA_") and HERE.parents[1]==PROJECT
            and not (PROJECT/"Content").is_junction(), "仅限隔离 QA 工程")


def save(objects):
    packages = [obj.get_outer() for obj in objects]
    require(u.EditorLoadingAndSavingUtils.save_packages(packages,False), "保存失败")


def mesh_stage(assets, report, write):
    sub = u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
    api = qa.geometry_api(u)
    if write:
        import_facade_ue.install(u,sub,assets)
    models = []
    report["meshes"] = {}
    for key,row in assets.items():
        mesh = u.load_asset(row["assetPath"])
        result = qa.verify_mesh(u,api,sub,mesh,row)
        require("marso" in result and result["uvChannels"]==2, key)
        report["meshes"][key] = result
        models.append(mesh)
    if write:
        save(models)


def inspect(master,report):
    graph = report["graph"] = {}
    report["attributes"] = master.get_editor_property("use_material_attributes")
    for node in ME.get_material_expressions(master):
        pins = ME.get_material_expression_input_names(node)
        wires = ME.get_inputs_for_material_expression(master,node)
        item = graph[node.get_name()] = dict(inputs={str(pin) or str(i): src.get_name()
                    for i,(pin,src) in enumerate(zip(pins,wires)) if src})
        if isinstance(node,u.MaterialExpressionTextureCoordinate):
            item["index"] = node.get_editor_property("coordinate_index")
        if isinstance(node,u.MaterialExpressionMaterialFunctionCall):
            func = node.get_editor_property("material_function")
            item["func"] = func.get_name() if func else None
        if isinstance(node,u.MaterialExpressionTextureSampleParameter2D):
            item["param"] = str(node.get_editor_property("parameter_name"))


def set_uv_switch(master, write):
    """母材质由属性链输出，利用末端顶点着色器的 CustomizedUV0 转接，不替换任何采样器。"""
    output = u.MaterialProperty.MP_MATERIAL_ATTRIBUTES
    require(master.get_editor_property("use_material_attributes"),"M_BlendMaster 属性链有变")
    node = ME.get_material_property_input_node(master,output)
    # UE 5.9 MaterialAttributeDefinitionMap.cpp 中 CustomizedUV0 的固定 GUID。
    guid = u.Guid()
    guid.import_text("D30EC284E13A416087BB52302ED115DC")
    def pins(n):
        return list(map(str,ME.get_material_expression_input_names(n)))
    def wire(src,pin,target,name):
        require(ME.connect_material_expressions(src,pin,target,name), (src,name))
    if write and not isinstance(node,u.MaterialExpressionSetMaterialAttributes):
        require(isinstance(node,u.MaterialExpressionStaticSwitchParameter), "原属性链出口有变")
        require(SWITCH not in map(str,ME.get_static_switch_parameter_names(master)), "发现同名静态开关")
        port = ME.get_material_property_input_node_output_name(master,output)
        previous = node
        node = ME.create_material_expression(master,u.MaterialExpressionSetMaterialAttributes,-310,710)
        node.set_editor_property("attribute_set_types",[guid])
        switch = ME.create_material_expression(master,u.MaterialExpressionStaticSwitchParameter,-690,900)
        switch.set_editor_properties(dict(parameter_name=SWITCH,default_value=False,group="LiveLayout"))
        require(pins(switch)==["True","False"] and len(pins(node))==2,"静态开关输入有变")
        for i,name in zip((1,0),pins(switch)):
            uv = ME.create_material_expression(master,u.MaterialExpressionTextureCoordinate,-990,1100-i*190)
            uv.set_editor_property("coordinate_index",i)
            wire(uv,"",switch,name)
        wire(previous,str(port),node,pins(node)[0])
        wire(switch,"",node,pins(node)[1])
        require(ME.connect_material_property(node,"",output),"写入属性链失败")
        ME.recompile_material(master)
    require(isinstance(node,u.MaterialExpressionSetMaterialAttributes),"缺少属性链顶点转接")
    require(list(node.get_editor_property("attribute_set_types"))==[guid],"转接通道有变")
    previous,switch = ME.get_inputs_for_material_expression(master,node)
    if str(switch.get_editor_property("parameter_name"))=="UseInteriorPanelUV":
        require(not switch.get_editor_property("default_value"),"室内坐标不能默认开启")
        _,switch=ME.get_inputs_for_material_expression(master,switch)
    require(isinstance(previous,u.MaterialExpressionStaticSwitchParameter) and
            str(switch.get_editor_property("parameter_name"))==SWITCH and
            not switch.get_editor_property("default_value"),"原材质默认 UV0 未保持")
    sources = ME.get_inputs_for_material_expression(master,switch)
    require([src.get_editor_property("coordinate_index") for src in sources]==[1,0],"UV 开关输入反向")
    original = u.load_asset(qa.PATHS["LL_Facade_AB"])
    require(not ME.get_material_instance_static_switch_parameter_value(original,SWITCH),"原平铺材质开关变更")
    return dict(property="CustomizedUV0",source=previous.get_name(),parameter=SWITCH,defaultUV=0,marsoUV=1)


def textures(key,tools,write):
    folder = HERE/"Marso"/key
    spec = json.loads((folder/"maps.json").read_text("utf-8-sig"))
    require(spec["id"]==key and spec["normal"]=="DirectX" and spec["size"]==[4096,4096]
            and spec["orm"][1:]==["roughness","metallic"],key)
    stage = PROJECT/"Saved/CityV2/Marso/Import"
    jobs,paths = [],{}
    for suffix in ("BC","N","ORM"):
        source = folder/(suffix+".png")
        require(qa.sha(source)==spec["sha256"][suffix], (key,suffix,"PNG 摘要不符"))
        name = "T_CE_"+key+"_"+suffix
        paths[suffix] = DEST+name
        if write:
            stage.mkdir(exist_ok=True)
            target = stage/(name+".png")
            shutil.copyfile(source,target)
            job = u.AssetImportTask()
            job.set_editor_properties(dict(filename=str(target),destination_path=DEST.rstrip("/"),
                automated=True,replace_existing=True,replace_existing_settings=True,save=False))
            jobs.append(job)
    if write:
        tools.import_asset_tasks(jobs)
        for job,path in zip(jobs,paths.values()):
            require(list(job.get_editor_property("imported_object_paths"))==[path+"."+path.split("/")[-1]],path)
    result = {}
    for suffix,path in paths.items():
        img = u.load_asset(path)
        require(isinstance(img,u.Texture2D),path)
        properties = dict(srgb=suffix=="BC",virtual_texture_streaming=False,flip_green_channel=False,
            compression_settings=(u.TextureCompressionSettings.TC_NORMALMAP if suffix=="N"
                                  else u.TextureCompressionSettings.TC_BC7))
        if write:
            img.set_editor_properties(properties)
            # 重新导入时使用正式源文件，不依赖 QA 临时复制目录。
            img.get_editor_property("asset_import_data").scripted_add_filename(str(folder/(suffix+".png")),0,"")
        require(all(img.get_editor_property(k)==v for k,v in properties.items()),(path,"色彩空间或压缩错误"))
        size = [img.blueprint_get_size_x(),img.blueprint_get_size_y()]
        require(size==spec["size"],(path,"导入尺寸不符，请确认关闭后台纹理编译",size))
        result[suffix] = img
    return result,spec


def instance(key,images,master,tools,write):
    name = "MI_CE_Marso_"+key
    path = DEST+name
    mi = (tools.create_asset(name,DEST.rstrip("/"),u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew())
          if write and not EA.does_asset_exist(path) else u.load_asset(path))
    require(isinstance(mi,u.MaterialInstanceConstant),path)
    if write:
        ME.clear_all_material_instance_parameters(mi)
        ME.set_material_instance_parent(mi,master)
    require(mi.get_editor_property("parent")==master, path)
    params = dict(
        static_switch={SWITCH:True,"UseOldVertexBlending?":True,"Second Material Layer?":False,
            "Third Material Layer?":False,"Triplanar? A":False,"Use Height Texture? A":False,
            "Puddle Layer?":False,"Use Mask? A":True,"Use Metallic? A":True,
            "Use AO? A":True,"Use Specular? A":True,"Use Character Hair Card Alpha":False,
            "CH01 Brick FourWay Mode":False,"Extra Size & Offset Options? A":False,"Rotation? A":False},
        texture={"Albedo Color A":images["BC"],"Normal A":images["N"],"MaskORM A":images["ORM"]},
        vector={"Tiling A":u.LinearColor(1,1,0,0),"Albedo Tint A":u.LinearColor(1,1,1,1)},
        scalar={"Normal Strength A":1.,"AO Intensity A":1.,"AO Power A":1.,
                "Roughness Strength A":1.,"Specular Strength A":.5})
    if write:
        for kind,values in params.items():
            put = getattr(ME,"set_material_instance_"+kind+"_parameter_value")
            args = (u.MaterialParameterAssociation.GLOBAL_PARAMETER,False) if kind=="static_switch" else ()
            for param,value in values.items():
                require(put(mi,param,value,*args),(path,param))
        ME.update_material_instance(mi)
    for kind,values in params.items():
        get = getattr(ME,"get_material_instance_"+kind+"_parameter_value")
        for param,value in values.items():
            require(get(mi,param)==value,(path,param,"实例参数回读不符"))
    return mi


def material_stage(assets,master,report,write):
    tools = u.AssetToolsHelpers.get_asset_tools()
    report["switch"] = set_uv_switch(master,write)
    dirty = [master]
    reports = report["instances"] = {}
    for key in assets:
        images,spec = textures(key,tools,write)
        mi = instance(key,images,master,tools,write)
        used = [t.get_path_name() for t in ME.get_material_used_textures(mi) if t]
        require(set(used)=={t.get_path_name() for t in images.values()},(key,"采样器未使用本件三张贴图",used))
        reports[key] = dict(path=mi.get_path_name(),source=spec,used=used)
        if not write:
            info = ME.get_statistics(mi)
            reports[key]["stats"] = {k:int(info.get_editor_property(k)) for k in
                ("num_pixel_shader_instructions","num_vertex_shader_instructions","num_samplers")}
        dirty.extend([*images.values(),mi])
        u.log("MARSO "+key+" OK")
    if write and report["stage"]=="materials":
        save(dirty)


def run():
    verify_root()
    stage = os.environ["LL59_MARSO_STAGE"]
    require(stage in ("meshes","materials","check","pilot"),stage)
    path = PROJECT/"Saved/CityV2/Marso"/(stage+".json")
    path.parent.mkdir(parents=True,exist_ok=True)
    report = dict(ok=False,engine=u.SystemLibrary.get_engine_version(),stage=stage)
    try:
        require(report["engine"].startswith("5.9."), report["engine"])
        u.AssetRegistryHelpers.get_asset_registry().wait_for_completion()
        assets = qa.manifest()
        master = u.load_asset(qa.PARENT)
        inspect(master,report)
        if stage in ("meshes","check"):
            mesh_stage(assets,report,stage=="meshes")
        if stage in ("materials","check","pilot"):
            material_stage(["wall_400"] if stage=="pilot" else assets,master,report,stage!="check")
        report["ok"] = True
        u.log("MARSO "+stage+" OK")
    except Exception:
        report["error"] = traceback.format_exc()
        raise
    finally:
        path.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf-8")


if __name__=="__main__":
    run()
