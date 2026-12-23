"""仅在 Hudson 测试副本装配砖墙视差材质。保留原母件和共享材质的值。"""
import hashlib
from pathlib import Path
import unreal as u
from road_projection import build_roads

DEST="/Game/AI_layout/Hudson/StreetMaterials"
ME=u.MaterialEditingLibrary
EA=u.EditorAssetLibrary
TOOLS=u.AssetToolsHelpers.get_asset_tools()

# 约 4 × 3.6 m 一周期。白色为砖顶，0.5 位于原网格面。依观察夹角沿切线空间光线求交。
POM="""
float3 viewTS = normalize(mul(Parameters.TangentToWorld, Parameters.CameraVector));
float cosA = saturate(viewTS.z);
float2 gradX = ddx(UV0), gradY = ddy(UV0);
float fade = (1.0 - smoothstep(650.0, 1900.0, DistanceCm)) * smoothstep(0.075,0.20,cosA);
float rayLength = max(0.0, HeightCm) * fade;
[branch] if (rayLength < 0.001 || cosA > 0.99998) return UV0;
float2 ray = viewTS.xy * (rayLength / max(0.18,cosA)) / float2(400.0,360.0);
int count = int(lerp(28.0, 10.0, cosA));
float ds = 1.0 / count;
float2 top = UV0 + 0.5 * ray;
float prev = 1.0 - Texture2DSampleGrad(HeightTex, HeightTexSampler, top, gradX, gradY).r;
[loop] for (int i = 1; i <= count; ++i)
{
    float t = float(i) * ds;
    float2 p = top - t * ray;
    float gap = 1.0 - t - Texture2DSampleGrad(HeightTex, HeightTexSampler, p, gradX, gradY).r;
    if (gap <= 0.0)
        return p + ray * (ds * saturate(-gap / max(0.00001, prev - gap)));
    prev = gap;
}
return top - ray;
"""


def build(root):
    if (root.parts[-2:]!=("CityHudsonStreetUE","LL59_ExportQA_River")
            or "-renderoffscreen" not in u.SystemLibrary.get_command_line().lower()):
        raise ValueError("仅在离屏 QA 副本中制作材质")
    src=Path(__file__).resolve().parent/"Textures/Brick_H.png"
    if hashlib.sha256(src.read_bytes()).hexdigest()!="875e773bf63086d10791c0aa445015cf0baa954b244c5a799bc6c41bad86a272":
        raise ValueError("高度源发生变化，请先确认与法线、砖缝的对应关系")
    if not EA.does_asset_exist(DEST+"/Brick_H"):
        task=u.AssetImportTask()
        task.set_editor_properties(dict(filename=str(src),destination_path=DEST,automated=True,save=False))
        TOOLS.import_asset_tasks([task])
    height=u.load_asset(DEST+"/Brick_H")
    height.set_editor_properties(dict(srgb=False,compression_settings=u.TextureCompressionSettings.TC_GRAYSCALE,
                                        virtual_texture_streaming=False,never_stream=False))
    name="M_HD_BrickParallax"
    if EA.does_asset_exist(DEST+"/"+name):
        mat=u.load_asset(DEST+"/"+name)
        ME.delete_all_material_expressions(mat)
    else:
        mat=TOOLS.create_asset(name,DEST,u.Material,u.MaterialFactoryNew())
    mat.set_editor_properties(dict(used_with_instanced_static_meshes=True, two_sided=False,
                                    tangent_space_normal=True, shading_model=u.MaterialShadingModel.MSM_DEFAULT_LIT))
    def node(kind,**props):
        n=ME.create_material_expression(mat,getattr(u,"MaterialExpression"+kind))
        n.set_editor_properties(props)
        return n
    def wire(out,dest,pin,channel=""):
        if not ME.connect_material_expressions(out,channel,dest,pin):
            raise ValueError((out,dest,pin))
    def bind(out,pin,channel=""):
        if not ME.connect_material_property(out,channel,getattr(u.MaterialProperty,"MP_"+pin)):
            raise ValueError(pin)
    def custom(code,label,count,**inputs):
        pins=[]
        for key in inputs:
            pin=u.CustomInput()
            pin.set_editor_property("input_name",key)
            pins.append(pin)
        n=node("Custom",code=code,description=label,inputs=pins,
               output_type=getattr(u.CustomMaterialOutputType,"CMOT_FLOAT"+str(count)))
        for key,source in inputs.items():
            wire(source,n,key)
        return n
    def knob(name,value):
        return node("ScalarParameter",parameter_name=name,default_value=float(value))
    uv=node("TextureCoordinate",coordinate_index=0)
    height_obj=node("TextureObject",texture=height,sampler_type=u.MaterialSamplerType.SAMPLERTYPE_LINEAR_GRAYSCALE)
    pos=custom(POM,"砖缝视差 · 10–28 步",2,UV0=uv,HeightTex=height_obj,DistanceCm=node("PixelDepth"),
               HeightCm=knob("HeightCm",2.6))
    def sample(tag,kind):
        tex=u.load_asset("/Game/AI_layout/Hudson/Textures/T_HD_Brick_"+tag)
        n=node("TextureSample",texture=tex,sampler_type=getattr(u.MaterialSamplerType,"SAMPLERTYPE_"+kind))
        wire(pos,n,"UVs")
        return n
    bc=sample("BC","COLOR")
    norm=sample("N","NORMAL")
    mask=sample("ORM","MASKS")
    color=custom("return C * lerp(1.0, saturate(Packed.r), saturate(Cavity));","灰缝遮蔽",3,
                 C=bc,Packed=mask,Cavity=knob("Cavity",0.72))
    normal=custom("return normalize(float3(Nrm.xy * Strength,max(0.02,Nrm.z)));","切线法线",3,
                  Nrm=norm,Strength=knob("NormalGain",1.15))
    bind(color,"BASE_COLOR")
    bind(normal,"NORMAL")
    bind(mask,"AMBIENT_OCCLUSION","R")
    bind(mask,"ROUGHNESS","G")
    bind(mask,"METALLIC","B")
    bind(knob("Specular",.36),"SPECULAR")
    ME.layout_material_expressions(mat)
    ME.recompile_material(mat)
    roads=build_roads(u,DEST,rebuild=True)
    for item in (height,mat,*roads.values()):
        if not EA.save_loaded_asset(item,False):
            raise ValueError("未能保存测试资产 "+item.get_name())
    return dict(roads,brick=mat)
