"""用两个交付的 .blend 重新打开每个网格，为资产登记生成等角缩略图。"""
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from corners import CORNERS
from kit import PARTS

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    folder=ROOT/"Views"
    folder.mkdir(exist_ok=True)
    source=json.loads((ROOT/"source.json").read_text(encoding="utf8"))
    sc=bpy.context.scene
    sc.render.engine="CYCLES"
    sc.render.film_transparent=True
    sc.render.image_settings.color_mode="RGBA"
    sc.cycles.samples=5
    sc.cycles.max_bounces=3
    sc.cycles.transparent_max_bounces=8
    sc.cycles.use_denoising=True
    sc.render.resolution_x,sc.render.resolution_y=400,320
    sc.render.resolution_percentage=100
    sc.world=bpy.data.worlds.new("Sky")
    sc.world.use_nodes=True
    bg=sc.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value=(.62,.8,1,1)
    bg.inputs["Strength"].default_value=.9
    sc.view_settings.look="AgX - Medium High Contrast"
    for vec,energy,tint in [((2,4,-5),4,(1,.88,.71)),((-2,-4,-1),2,(.62,.78,1))]:
        light=bpy.data.lights.new("Studio","SUN")
        light.energy=energy
        light.color=tint
        ob=bpy.data.objects.new("Sun",light)
        sc.collection.objects.link(ob)
        ob.rotation_euler=Vector(vec).to_track_quat("-Z","Y").to_euler()
    cam=bpy.data.objects.new("Camera",bpy.data.cameras.new("Review"))
    sc.collection.objects.link(cam)
    sc.camera=cam
    cam.data.type="ORTHO"
    for group in ["City","Corner"]:
        keys=[k for k in PARTS if (k in CORNERS)==(group=="Corner")]
        names=[source[k]["mesh"] for k in keys]
        with bpy.data.libraries.load(str(ROOT/(group+".blend"))) as (src,dst):
            assert set(names)<=set(src.meshes)
            dst.meshes=names
        for k,mesh in zip(keys,dst.meshes):
            item=source[k]
            assert item["mesh"]==mesh.name
            mesh.calc_loop_triangles()
            assert len(mesh.loop_triangles)==item["triangles"]
            assert mesh.uv_layers.active and mesh.color_attributes["City"]
            obj=bpy.data.objects.new(k,mesh)
            sc.collection.objects.link(obj)
            v=Vector((-.58,-1,.45))
            if k.startswith("arc") or k=="round":
                v=Vector((-.9,-1,.55))
            if k in ("road","walk","cross","lane","tactile","sill","stair","seat"):
                v=Vector((-.55,-1,.95))
            if k in ("poster","marker","marquee","blade","sign","hood"):
                v=Vector((-.22,-1,.31))
            rot=(-v).to_track_quat("-Z","Y")
            proj=[rot.inverted()@pt.co for pt in mesh.vertices]
            spans=[(min(s),max(s)) for s in zip(*proj)]
            center=rot@Vector([sum(s)*.5 for s in spans])
            cam.data.ortho_scale=max((hi-lo)*fac for (lo,hi),fac in zip(spans,[1.,1.25]))*1.14
            cam.rotation_euler=rot.to_euler()
            cam.location=center+v.normalized()*35
            sc.render.filepath=str(folder/(k+".png"))
            bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(obj,do_unlink=True)
    print("CATALOG OK",len(source))

if __name__=="__main__":
    main()
