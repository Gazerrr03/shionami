"""仅在独立城市试排中绑定砖墙及三向路面。离屏验收使用固定机位和实际街区同款网格。"""
import os
import sys
import unreal as u

DEST="/Game/AI_layout/Hudson/StreetMaterials/"
BRICK="/Game/AI_layout/Hudson/Materials/MI_HD_Brick"
ME=u.MaterialEditingLibrary
probe=None


def require(value,label):
    if not value:
        raise ValueError(label)
    return value


def prepare(root,report):
    if os.getenv("HUDSON_SURFACES")=="build":
        sys.path.insert(0,str(root/"ArtSource/Hudson"))
        import street_materials
        table=street_materials.build(root)
    else:
        table={name:u.load_asset(DEST+path) for name,path in (
            ("brick","M_HD_BrickParallax"),("road","M_HD_StreetAsphalt"),("walk","M_HD_StreetPaving"))}
    for name,mat in table.items():
        require(mat and mat.get_editor_property("used_with_instanced_static_meshes"),name)
        for prop in ("BASE_COLOR","NORMAL","AMBIENT_OCCLUSION","ROUGHNESS","METALLIC","SPECULAR"):
            require(ME.get_material_property_input_node(mat,getattr(u.MaterialProperty,"MP_"+prop)),(name,prop))
    height=require(u.load_asset(DEST+"Brick_H"),"砖墙高度图")
    while u.CityFrontagePcg.pending_preview_assets()>0:yield
    dimensions=[height.blueprint_get_size_x(),height.blueprint_get_size_y()]
    srgb=height.get_editor_property("srgb")
    compression=height.get_editor_property("compression_settings")
    u.log(f"Hudson Brick G16 check {dimensions} {srgb} {compression}")
    require(not srgb and dimensions==[2048,2048] and compression==u.TextureCompressionSettings.TC_GRAYSCALE,
            f"高度图格式 {dimensions} {srgb} {compression}")
    report["streetMaterials"]=dict(height=height.get_path_name(),encoding=str(height.get_editor_property("compression_settings")),
                                   dimensions=[height.blueprint_get_size_x(),height.blueprint_get_size_y()],
                                   surfaces={k:m.get_path_name() for k,m in table.items()})
    return table


def assign(batches,material):
    count=0
    source=u.load_asset(BRICK)
    for batch in batches:
        for i in range(batch.get_num_materials()):
            if batch.get_material(i)==source:
                batch.set_material(i,material)
                require(batch.get_material(i)==material,"砖墙槽位未替换")
                count+=batch.get_instance_count()
    return count


def audit_camera(ctx):
    cams=ctx["geometry"]["cameras"]
    cams["brick"]=dict(eyeCm=[-14000-28,8100,168],aimCm=[-14000+189,8000,168])
    cams["road"]=dict(eyeCm=[4470,-12610,152],aimCm=[5150,-12520,-120])


def baseline(ctx,plan,catalog):
    global probe
    mat=u.load_asset(BRICK)
    norm=ME.get_material_instance_texture_parameter_value(mat,"Normal A")
    ctx["report"]["sourceBrick"]=dict(normal=norm.get_path_name(),srgb=norm.get_editor_property("srgb"),
          flipGreen=norm.get_editor_property("flip_green_channel"),compression=str(norm.get_editor_property("compression_settings")),
          gain=ME.get_material_instance_scalar_parameter_value(mat,"Normal Strength A"),
          heightEnabled=ME.get_material_instance_static_switch_parameter_value(mat,"Use Height Texture? A"))
    yield from ctx["generate"](plan,plan["initialSeed"],catalog)
    ctx["report"]["referenceRun"]=ctx["report"]["runs"].pop()
    audit_camera(ctx)
    wall=u.load_asset("/Game/AI_layout/Hudson/Meshes/SM_HD_cafe_party")
    probe=ctx["actors"].spawn_actor_from_object(wall,u.Vector(-14000,8000,0),u.Rotator(),True)
    ctx["actors"].set_selected_level_actors([])
    mesh=probe.get_component_by_class(u.StaticMeshComponent)
    require(mesh.get_material(0)==mat,"未定位砖墙")
    while u.CityFrontagePcg.pending_preview_assets()>0:yield
    yield from ctx["capture"]("Warmup","road")
    yield from ctx["capture"]("RoadBefore","road")
    yield from ctx["capture"]("BrickBefore","brick")
    inst=mesh.create_dynamic_material_instance(0,mat)
    inst.set_scalar_parameter_value("Normal Strength A",0.0)
    yield from ctx["capture"]("BrickNormalZero","brick")


def compare(ctx):
    audit_camera(ctx)
    mesh=probe.get_component_by_class(u.StaticMeshComponent)
    inst=mesh.create_dynamic_material_instance(0,ctx["surfaces"]["brick"])
    inst.set_scalar_parameter_value("HeightCm",0.0)
    while u.CityFrontagePcg.pending_preview_assets()>0:yield
    yield from ctx["capture"]("BrickWithoutPOM","brick")
    mesh.set_material(0,ctx["surfaces"]["brick"])
    yield from ctx["capture"]("BrickPOM","brick")
    ctx["actors"].destroy_actor(probe)
    yield from ctx["capture"]("RoadAfter","road")
    for key in ("brickView","escapeView"):
        if key in ctx["geometry"]["cameras"]:
            yield from ctx["capture"](key,key)
