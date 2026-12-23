"""专用导出副本。原 .blend 保留线性显示色，FBX 红通道交给 M_BlendMaster 分层。"""
from pathlib import Path
import sys
import json
import bpy
from mathutils import Matrix
import numpy as np

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from signs import SPLIT,ATLAS,patch
from district import BASE
from corners import CORNERS

palette={}


def chip(index):
    # T09 圆盖左右留白各 4 × 5 格，避开圆边和各格接缝。
    return 1544+360*(index//20)+36*(index%4),1862+36*((index%20)//4)


def encode(key,mesh):
    colors=mesh.color_attributes["City"]
    uv=mesh.uv_layers.active.data
    tile_faces=set()
    for face in mesh.polygons:
        if key in SPLIT:
            if key!="hood" and abs(face.normal.y)>.8:
                x0,_,x1,_=ATLAS[key]
                for loop in face.loop_indices:
                    uv[loop].uv.x=(x0+x1)/2048-uv[loop].uv.x
            continue
        rgba=tuple(colors.data[face.loop_start].color)
        trim=rgba[3]>.98
        tint=tuple(round(channel,3) for channel in rgba)
        tile=not trim and (key in ("core","walk","screen","stair") or
                           max(abs(a-b) for a,b in zip(rgba,BASE))<.01)
        if not tile and not trim:
            index=palette.setdefault(tint,len(palette))
            assert index<40
            x,y=chip(index)
            swatch=patch(face.loop_total,x+18,y+18,7)
        if tile:
            tile_faces.add(face.index)
        for j,loop in enumerate(face.loop_indices):
            colors.data[loop].color=(0 if tile else 1,0,0,1)
            coord=uv[loop].uv
            if not tile and not trim:
                coord.xy=swatch[j]
    # 局部三平面投影用世界坐标，极小倒角也须保有 UV0 切线基。
    # UE 导入先翻 V 再做半精度量化，在导出前模拟该步。
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        pts=np.array([(uv[i].uv.x,1-uv[i].uv.y) for i in tri.loops])
        half=pts.astype(np.float16).astype(float)
        a,b,c=half
        if abs(np.linalg.det([b-a,c-a]))<1e-11:
            face=mesh.polygons[tri.polygon_index]
            assert face.index in tile_faces,(key,face.index,pts)
            for i,p in zip(face.loop_indices,patch(face.loop_total,1024,1024,16)):
                uv[i].uv=p
    mesh.transform(Matrix.Diagonal((1,-1,1,1)))
    mesh.flip_normals()
    mesh.update()


def make_color():
    # Trim 的色层来自高模 AO。最后一格的侧边空白供金属、玻璃和街具取色。
    ao=bpy.data.images.load(str(ROOT/"Trim_AO.png"))
    ao.colorspace_settings.name="Non-Color"
    data=np.empty(2048*2048*4,dtype="f")
    ao.pixels.foreach_get(data)
    rgb=data.reshape(2048,2048,4)[::-1]
    vals=[(.71,.50,.23),(.12,.17,.24),(.15,.23,.32),(.26,.35,.46),(.34,.42,.5),
          (.4,.44,.48),(.13,.19,.26),(.37,.4,.46),(.27,.34,.4)]
    edges=[0,384,704,960,1216,1408,1600,1728,1856,2048]
    for a,b,c in zip(edges,edges[1:],vals):
        rgb[a:b,:,:3]=rgb[a:b,:,:3]**.45*c
    for color,index in palette.items():
        x,y=chip(index)
        rgb[y:y+36,x:x+36,:3]=np.clip(np.array(color[:3])*(.51+color[3]),0,1)
    rgb[:,:,:3]=1.055*rgb[:,:,:3]**(1/2.4)-.055
    img=bpy.data.images.new("T_City_Trim_Color",2048,2048,alpha=False)
    img.pixels.foreach_set(data)
    img.file_format="PNG"
    img.filepath_raw=str(ROOT/"T_City_Trim_Color.png")
    img.save()


def main():
    source=json.loads((ROOT/"source.json").read_text(encoding="utf-8"))
    # 合并清单中还含 Corner.blend 的八个构件，单独由 build_corner.py 导出。
    source={k:row for k,row in source.items() if k not in CORNERS}
    (ROOT/"FBX").mkdir(exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(ROOT/"City.blend")) as (src,dst):
        dst.meshes=[v["mesh"] for v in source.values()]
    for key,row in source.items():
        mesh=bpy.data.meshes[row["mesh"]]
        encode(key,mesh)
        obj=bpy.data.objects.new(row["mesh"],mesh)
        bpy.context.collection.objects.link(obj)
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.export_scene.fbx(filepath=str(ROOT/"FBX"/(obj.name+".fbx")),use_selection=True,
                                 object_types={"MESH"},apply_unit_scale=True,axis_forward="-Y",axis_up="Z",
                                 add_leaf_bones=False,mesh_smooth_type="FACE",use_triangles=True,
                                 bake_anim=False,path_mode="STRIP",colors_type="SRGB")
        obj.select_set(False)
    make_color()
    print("RESULT",json.dumps(dict(exports=len(source),swatches=len(palette))))


if __name__=="__main__":
    main()
