"""用 LiveLayout 的实际立面数据生成母件、四组链接实例、预览及 Sensei 构件库。"""
from pathlib import Path
import json
import math
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from facade_common import (ROOT, SENSEI, CHECK, KIT, read, local, connector, pose, fresh, verify, sha, SOURCE)
from facade_common import FAMILIES, asset_catalogs
import library_publish
from facade_pbr import SURFACES, STRIPS, palette, mark_glass_contacts

ENV = CHECK/"example"
BANDS = read(SURFACES/"bands.json")
PALETTE = {}


def map_face(points,role):
    """以实际厘米为基准，平铺 4 m。Trim 按有效条带取等比例像素密度。"""
    edges=[b-a for a,b in zip(points,points[1:]+points[:1])]
    normal=edges[0].cross(edges[1]).normalized()
    u=max(edges,key=lambda e:e.length).normalized()
    v=normal.cross(u)
    def orient(t):
        return t if max(t,key=abs)>0 else -t
    u,v=orient(u),orient(v)
    coords=[(p.dot(u),p.dot(v)) for p in points]
    if role not in STRIPS:
        if abs(normal.z)<.97:
            u=orient(Vector((0,0,1)).cross(normal).normalized())
            v=Vector((0,0,1))
        else:
            u,v=Vector((1,0,0)),Vector((0,1,0))
        return [(p.dot(u)/400,p.dot(v)/400) for p in points],False
    bottom,top=BANDS[STRIPS[role]]
    ys=[q for _,q in coords]
    mid=(max(ys)+min(ys))*.5
    factor=min(2.56,(top-bottom)*4096/(max(ys)-min(ys)))
    return [(x*factor/1024, 1-((top+bottom)*.5+(y-mid)*factor/4096)) for x,y in coords],True


def make_master(part,group):
    vertices,faces,uvs,channels,roles=[],[],[],[],[]
    for key,role,shape,x,y,z,w,d,h,yaw,level,collision in part["modules"]:
        assert shape in ("box","wedge")
        a=math.radians(yaw)
        co,si=math.cos(a),math.sin(a)
        ring=[(-w/2,-d/2),(w/2,-d/2),(-w/2,d/2)]
        if shape=="box":ring.insert(2,(w/2,d/2))
        n=len(ring)
        origin=len(vertices)
        raw=[Vector((x+u*co-v*si,y+u*si+v*co,z+zz)) for zz in (-h/2,h/2) for u,v in ring]
        vertices.extend([local(q) for q in raw])
        allfaces=[list(reversed(range(n))),list(range(n,n*2))]
        for i in range(n):
            j=(i+1)%n
            allfaces.append([i,j,j+n,i+n])
        for indices in allfaces:
            # UE 到 Blender 反转 Y 轴，同时反转绕序，保留面朝向。
            indices=indices[::-1]
            faces.append([origin+i for i in indices])
            uv,trim=map_face([raw[i] for i in indices],role)
            uvs.extend(uv)
            channels.extend([(float(trim),0.,0.,1.)]*len(indices))
            roles.append(role if role in ("glass","light") else "solid")
    mesh=bpy.data.meshes.new("SM_"+part["id"])
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    assert not mesh.validate()
    slots=list(dict.fromkeys(roles))
    for key in slots:mesh.materials.append(PALETTE[key])
    for face,role in zip(mesh.polygons,roles):face.material_index=slots.index(role)
    uv=mesh.uv_layers.new(name="UVMap",do_init=False)
    uv.data.foreach_set("uv",[x for pair in uvs for x in pair])
    channel=mesh.color_attributes.new(name="Channel",type='FLOAT_COLOR',domain='CORNER')
    channel.data.foreach_set("color",[x for pair in channels for x in pair])
    mesh.color_attributes.active_color_index=0
    mark_glass_contacts(mesh)
    obj=bpy.data.objects.new(part["master"],mesh)
    group.objects.link(obj)
    obj["ll_part"]=part["id"]
    obj["ll_title"]=part["label"]
    obj["ll_kit"]=KIT
    for port in part["ports"]:
        e=bpy.data.objects.new(obj.name+"."+port["id"],None)
        group.objects.link(e)
        e.empty_display_type="ARROWS"
        e.empty_display_size=.24
        e["ll_port"]=port["id"]
        e["ll_type"]=port["type"]
        e.parent=obj
        e.matrix_local=connector(port)
    return obj


def collection(name,parent):
    group=bpy.data.collections.new(name)
    parent.children.link(group)
    return group


def contract(data):
    rows=["# Metro Facade · 现代临街立面","",
          "`10_Kit_Masters` 是母件集合。`40_Assembly` 中每个实例链接到母件网格。修改母件会同步示例。",
          "网页与 UE 使用厘米，坐标为 (X, Y, Z)，Blender 使用米，坐标为 (X, −Y, Z) / 100。"
          "母件原点在入端墙厚轴线与基底交点，沿 +X 推进。Blender 的街面朝 +Y。",
          "端口为 `wall_360`，20 cm 厚，360 cm 高。局部 +Z 朝外，+Y 向上。"
          "相接端口原点误差不超过 0.1 mm，法向置反，上向一致，允许角误差 0.1°。禁止镜像和缩放。",
          "UV0 使用真实面内厘米坐标。Channel.R 为 0 时使用 4 m 平铺，1 时使用纵向分带的 Trim，"
          "两套贴图按像素校正。玻璃与灯片单独成槽。UE 使用关卡的实时材质。",
          "", "## 可编辑 PBR",
          "不透明构件使用 LL_Facade_AB，内嵌 Tile 和 Trim 两套基础色、法线与 ORM 共 6 张原图。"
          "基础色为 sRGB，法线与 ORM 按线性数据读取。Blender 将 DirectX 法线的绿色分量取反，"
          "经 UVMap 切线空间送入 Principled。UE 继续读取原始 DirectX 法线。",
          "ORM 红通道仅参与漫反射间接光衰减，保留 glTF Occlusion 输入。绿通道为粗糙度，蓝通道为金属度。",
          "LL_Glazing 使用非金属透射、1.5 折射率与随厚度变化的体吸收。"
          "LL_GlassContact 标记同一块玻璃内的重合接触面，光线直通，避免产生额外折射。"
          "LL_Lumina 在灯体局部朝街面和底面发光，其余四面为金属壳。",
          "", "## Kit `metro_facade`", "",
          "| 母件和用途 | 端口 | 位置 cm | 外法线 |","| --- | --- | --- | --- |"]
    for p in data["parts"]:
        for port in p["ports"]:
            rows.append("| `"+p["master"]+"` "+p["label"]+" | `"+p["master"]+"."+port["id"]+
                        "` | "+str(port["xyz"])+" | "+str(port["normal"])+" |")
    rows+=["","## 链接实例",""]
    for ex in data["examples"]:
        rows.append("- "+ex["label"]+"　"+" → ".join(ex["sequence"]))
    rows+=["","套件适用于单层街道界面，楼板、屋顶、遮雨与室内通行须另行布置。"
           "拼接时应检查首层门洞、内角和雨棚。商铺门洞净宽 1.8 m，净高 2.5 m。单元门净宽 1.2 m，净高 2.38 m。"]
    return "\n".join(rows)+"\n"


def assemble(data,objects,group):
    for ex,(x,y) in zip(data["examples"],[(-7,-32),(0,0),(-25,0),(14,-5)]):
        collection_group=collection("Assembly_"+ex["id"],group)
        offset=Matrix.Translation(Vector((x,y,0.)))
        for i,place in enumerate(ex["placements"],1):
            master=objects[place["id"]]
            instance=master.copy()
            instance.name="LL_"+ex["id"]+"_"+str(i).zfill(2)
            collection_group.objects.link(instance)
            instance.matrix_world=offset@pose(place)
            for port in master.children:
                marker=port.copy()
                marker.name=instance.name+"."+port["ll_port"]
                collection_group.objects.link(marker)
                marker.parent=instance
                marker.matrix_local=port.matrix_local.copy()
                marker.empty_display_size=.085


def studio(scene,assembly):
    """首屏以可复用的街角组为主，其余组合保留在同一文件中供检查。"""
    stage=collection("90_Studio",scene.collection)
    def add(name,asset,pos,aim=None):
        o=bpy.data.objects.new(name,asset)
        stage.objects.link(o)
        o.location=pos
        if aim:o.rotation_euler=(Vector(aim)-o.location).to_track_quat('-Z','Y').to_euler()
        return o
    center=(4.45,-3.35,1.56)
    lens=bpy.data.cameras.new("Facade 54 mm")
    lens.type="ORTHO"
    lens.ortho_scale=15.8
    scene.camera=add("Pilot",lens,(19.7,12.2,9.3),center)
    for name,coord,watts,size,col in [
        ("West",(1.,6.,11.),2250,8,(1.,.85,.65)),("East",(12.,-6.,8.),1670,7,(.7,.86,1.)),
        ("Sky",(-3.,-5.,12.),1800,9,(.81,.9,1.))]:
        light=bpy.data.lights.new(name,"AREA")
        light.energy=watts
        light.shape="DISK"
        light.size=size
        light.color=col
        add(name,light,coord,center)
    geo=bpy.data.meshes.new("Floor")
    geo.from_pydata([(-70,-70,0),(70,-70,0),(70,70,0),(-70,70,0)],[],[(0,1,2,3)])
    desk=bpy.data.materials.new("Desk")
    desk.diffuse_color=(.16,.20,.24,1.)
    desk.use_backface_culling=True
    floor=next(n for n in desk.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    floor.inputs["Base Color"].default_value=desk.diffuse_color
    floor.inputs["Roughness"].default_value=.65
    geo.materials.append(desk)
    add("Desk",geo,(0.,0.,-.003))
    scene.world=bpy.data.worlds.new("Studio")
    scene.world.color=(.28,.34,.41)
    scene.render.engine='CYCLES'
    scene.cycles.samples=12
    scene.cycles.max_bounces=4
    scene.cycles.use_denoising=True
    scene.render.resolution_x=1440
    scene.render.resolution_y=960
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.render.filepath="//corner_shop.png"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                space=area.spaces.active
                space.overlay.show_overlays=False
                space.region_3d.view_perspective="CAMERA"
                space.shading.color_type="MATERIAL"
                space.shading.show_cavity=True
    stage.hide_select=True
    for group in assembly.children:
        if group.name!="Assembly_corner_shop":group.hide_render=True


def asset_previews(scene, data, objects, assembly):
    """用同一摄影棚按实际轮廓逐件渲染。缩略图写入资产本身，库可以移动。"""
    cats=asset_catalogs()
    previews=CHECK/"previews"
    previews.mkdir(exist_ok=True)
    assembly.hide_render=True
    for obj in objects.values():obj.hide_render=True
    lens=scene.camera.data
    old=(scene.render.resolution_x,scene.render.resolution_y,scene.render.filepath,scene.cycles.samples,
         scene.camera.matrix_world.copy(),lens.ortho_scale)
    scene.render.resolution_x=scene.render.resolution_y=256
    scene.cycles.samples=5
    focus=Vector((4.45,-3.35,1.8))
    try:
        for part in data["parts"]:
            obj=objects[part["id"]]
            bounds=[Vector(v) for v in obj.bound_box]
            position=obj.location.copy()
            center=sum(bounds,Vector())/8
            obj.location=focus-center
            obj.hide_render=False
            offset=Vector((.75 if part["family"]=="corner" else .46,1.,.39))
            rotation=(-offset).to_track_quat('-Z','Y')
            scene.camera.location=focus+offset*14
            scene.camera.rotation_euler=rotation.to_euler()
            screen=[rotation.inverted() @ (q-center) for q in bounds]
            lens.ortho_scale=2.30*max(max(abs(v.x),abs(v.y)) for v in screen)
            image=previews/(part["id"]+".png")
            scene.render.filepath=str(image)
            bpy.context.view_layer.update()
            assert bpy.ops.render.render(write_still=True)=={'FINISHED'}
            obj.location=position
            obj.hide_render=True
            obj.asset_mark()
            category=FAMILIES[part["family"]]
            obj.asset_data.description=part["label"]+" · 层高 3.6 m · 墙厚 20 cm · 端口 wall_360"
            obj.asset_data.catalog_id=cats[category]
            for tag in ("LiveLayout",category,part["family"],part["label"],part["id"]):
                obj.asset_data.tags.new(tag)
            with bpy.context.temp_override(id=obj):
                assert bpy.ops.ed.lib_id_load_custom_preview(filepath=str(image))=={'FINISHED'}
    finally:
        assembly.hide_render=False
        for obj in objects.values():obj.hide_render=False
        (scene.render.resolution_x,scene.render.resolution_y,scene.render.filepath,scene.cycles.samples,
         scene.camera.matrix_world,lens.ortho_scale)=old
        bpy.context.view_layer.update()


def run():
    fresh()
    scene=bpy.context.scene
    data=read(CHECK/"catalog.json")
    assert data["id"]==KIT and data["version"]==1 and len(data["examples"])==4
    masters=collection("10_Kit_Masters",scene.collection)
    assembly=collection("40_Assembly",scene.collection)
    PALETTE.update(palette())
    objects={}
    for i,part in enumerate(data["parts"]):
        master=make_master(part,masters)
        master.location=((i%5)*6.,6.+(i//5)*6.,0.)
        objects[part["id"]]=master
    bpy.data.texts.new("Marso Kit").write(contract(data))
    bpy.context.view_layer.update()
    assemble(data,objects,assembly)
    bpy.context.view_layer.update()
    report=verify(data,True)
    studio(scene,assembly)
    bpy.context.view_layer.update()
    asset_previews(scene,data,objects,assembly)
    ENV.mkdir(parents=True,exist_ok=True)
    masters.hide_render=True
    bpy.ops.wm.save_as_mainfile(filepath=str(ENV/"MetroFacade.blend"),compress=True)
    bpy.ops.render.render(write_still=True)
    masters.hide_render=False
    entry=dict(name="Modern crossing / Metro Facade",tags=["modular","shop","facade","city"],
               stage="technical-pilot",source="environments/modern_crossing/MetroFacade.blend",
               source_sha256=sha(SOURCE),description="360 cm storefront modules, real doorways and mitred turns")
    staged=CHECK/"library"
    result=library_publish.publish_kit(KIT,entry,str(ROOT),thumb_src=str(ENV/"corner_shop.png"),
                                       library_root=str(staged))
    report.update(published=result["components"],ueRows=sum(len(p["modules"]) for p in data["parts"]))
    assert report["published"]==len(data["parts"])
    (CHECK/"publish.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print("LL59_PUBLISHED",report["published"],report["triangles"],report["maxUVRatio"])


if __name__=="__main__":
    run()
