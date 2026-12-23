"""在 Blender 工厂环境逐件重读 FBX，交叉检查顶点位置、材质槽、UV、简单碰撞和贴图。"""
import json
import math
from pathlib import Path
import sys
import bpy


def check(valid, detail):
    if not valid:
        raise ValueError(str(detail))


def verify(folder):
    rows=json.loads((folder/"recipe.json").read_bytes())
    images={}
    tris=hulls=0
    for row in rows["assets"]:
        name=row["id"]
        path=folder/row["fbx"]
        geom=json.loads((folder/row["geometry"]).read_bytes())
        bpy.ops.wm.read_factory_settings(use_empty=True)
        status=bpy.ops.import_scene.fbx(filepath=str(path),colors_type="LINEAR",use_image_search=False,
                                        use_anim=False,use_custom_normals=True)
        check(status=={"FINISHED"},name)
        bpy.context.view_layer.update()
        objects={o.name:o for o in bpy.context.scene.objects if o.type=="MESH"}
        ob=objects.pop(name)
        m=ob.data
        m.calc_loop_triangles()
        check(len(m.uv_layers)==1,(name,"UV0"))
        check(len(m.loop_triangles)==len(geom["faces"]),(name,"Triangle count"))
        check([s.name for s in m.materials]==[s["name"] for s in row["slots"]],(name,"Material slots"))
        check(len(objects)==len(geom["hulls"]),(name,"UCX count"))
        def point(obj,i):
            p=obj.matrix_world@obj.data.vertices[i].co
            return [p.x*100,-p.y*100,p.z*100]
        for i,t in enumerate(m.loop_triangles):
            check(t.material_index==geom["materialIndices"][i],(name,"material",i))
            for loop in t.loops:
                p=point(ob,m.loops[loop].vertex_index)
                uv=m.uv_layers[0].data[loop].uv
                check(any(math.dist(p,geom["verticesCm"][j])<.002 and
                          math.dist((uv.x,1-uv.y),geom["uv"][j])<.0001 for j in geom["faces"][i]),
                      (name,"coordinates / UV0",i,p))
        for i,h in enumerate(geom["hulls"]):
            hull=objects[f"UCX_{name}_{i:02d}"]
            pts=[point(hull,j) for j in range(len(hull.data.vertices))]
            check(all(min(math.dist(q,p) for p in pts)<.002 for q in h["verticesCm"]),(name,"hull",i))
        tris+=len(m.loop_triangles)
        hulls+=len(objects)
        for s in row["slots"]:
            for channel,file in s["textures"].items():
                im=bpy.data.images.load(str(folder/file),check_existing=False)
                im.colorspace_settings.name="Non-Color"
                images[channel]=[round(255*v) for v in im.pixels[:3]]
                bpy.data.images.remove(im)
    return dict(assets=len(rows["assets"]),triangles=tris,hulls=hulls,images=images)


results=[verify(Path(folder)) for folder in sys.argv[sys.argv.index("--")+1:]]
print("P1DETAIL_VERIFY "+json.dumps(results))
