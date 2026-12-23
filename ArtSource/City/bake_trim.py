"""Blender 4.2 / Cycles。生成 4 米雕刻母版、投影平面及实际 Selected to Active 烘焙。"""
from pathlib import Path
import json
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

HERE=Path(__file__).resolve().parent
CACHE=HERE.parents[1]/"Saved/CityWork"
SIZE=2048
BANDS=[0,384,704,960,1216,1408,1600,1728,1856,2048]


def relief(x,y):
    """像素单位的连续截面。4 m 周期外多建一圈，避免 AO 在左右端变亮。"""
    def bevel(p,r):
        t=np.clip(.5+p/(2*r),0,1)
        return t*t*(3-2*t)
    def plate(a,b,r=4):
        return bevel(y-a,r)*bevel(b-y,r)
    def slot(center,r=5):
        return np.exp(-((y-center)/r)**2)
    def repeat(p,n):
        return (p+n*.5)%n-n*.5
    h=np.zeros_like(x+y)
    X=np.abs(repeat(x-256,512))
    h+=plate(30,354,7)*(10*bevel(246-X,6)+3*bevel(218-X,5))
    # T01 对拉孔与凹圈
    for cy in (78,306):
        r=np.hypot(X-204,y-cy)
        h+=-7*bevel(14-r,4)-2*bevel(24-r,3)+2*np.exp(-((r-21)/3)**2)
    h+=plate(41,343,3)*(-2*bevel(4-np.abs(X-223),2))
    # T02 幕墙竖压条、窗下阴缝
    h+=plate(411,673,8)*(7+6*bevel(8-np.abs(repeat(x,256)),4))
    h+=plate(433,643,5)*3-2*slot(654)+3*plate(666,681,3)
    # T03 两个台阶与下口凹线
    h+=plate(729,935,8)*6+plate(734,865,7)*6+plate(743,805,7)*8-4*slot(891,6)
    # T04 中央折脊。侧边再加两条压缝
    h+=plate(984,1192,8)*(7+17*(1-np.minimum(1,np.hypot(y-1088,6)/105)))
    h-=3*(slot(1001)+slot(1175))
    # T05 滴水、T06 圆边
    h+=10*plate(1240,1383,9)+8*plate(1244,1346,7)-7*slot(1363,7)
    h+=plate(1432,1576,12)*(7+9*bevel(1484-y,28)-5*bevel(5-np.abs(repeat(x,512)),4))
    # T07 双道压条、T08 防滑槽
    h+=11*(plate(1620,1659,6)+plate(1669,1709,6))
    h+=plate(1748,1836,5)*(5+3*np.cos((y-1756)*np.pi/12))
    # T09 四个独立岛。凸角、凹角、矩形端头与圆盖。
    for j in range(4):
        a=repeat(x-256-512*j,2048)
        b=y-1952
        base=bevel(222-np.abs(a),8)*plate(1884,2020,8)
        if j==0:
            profile=12*bevel(38-np.maximum(-a,b),8)
        elif j==1:
            profile=11*bevel(np.maximum(-a,b)-5,8)
        elif j==2:
            profile=11*bevel(40-np.maximum(np.abs(a)*.24,np.abs(b)),6)
        else:
            # 圆盖只占中部。两翼给 UE 色板，必须在高模上留平，避免纯色面出现倒角高光。
            base*=bevel(89-np.abs(a),7)
            radius=np.hypot(a,b)
            profile=13*bevel(50-radius,7)-4*bevel(23-radius,6)
        h+=base*(5+profile)
    return h


def high_mesh():
    # 细分采样间距 2px，四边各外延 64px，Z 由实际截面决定。
    coord=np.arange(-64,2113,2,dtype=np.float32)
    n=len(coord)
    x,y=np.meshgrid(coord,coord)
    height=relief(x,y)
    verts=np.stack([x-1024,1024-y,height],axis=-1).reshape(-1,3)/512
    i=np.arange(n*n,dtype=np.int32).reshape(n,n)[:-1,:-1].ravel()
    faces=np.stack([i,i+n,i+n+1,i+1],axis=1)
    mesh=bpy.data.meshes.new("Trim_High_Surface")
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co",verts.ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index",faces.ravel())
    mesh.polygons.add(len(i))
    mesh.polygons.foreach_set("loop_start",np.arange(0,faces.size,4,dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth",np.ones(len(i),dtype=np.bool_))
    mesh.update(calc_edges=True)
    high=bpy.data.objects.new("HIGH • profiles 01–09",mesh)
    bpy.context.collection.objects.link(high)
    return high,float(height.min()/512),float(height.max()/512)


def save_map(label,pixels):
    img=bpy.data.images.new(label,width=SIZE,height=SIZE,alpha=False)
    img.colorspace_settings.name="Non-Color"
    img.pixels.foreach_set(pixels.astype("f").ravel())
    img.file_format="PNG"
    img.filepath_raw=str(HERE/(label+".png"))
    img.save()
    bpy.data.images.remove(img)


def main():
    start=time.monotonic()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    sc=bpy.context.scene
    sc.render.engine="CYCLES"
    sc.cycles.samples=12
    sc.cycles.bake_type="NORMAL"
    high,low_z,high_z=high_mesh()
    bpy.ops.mesh.primitive_plane_add(size=4)
    low=bpy.context.object
    low.name="LOW • 400 cm receiver"
    mat=bpy.data.materials.new("Receiver")
    mat.use_nodes=True
    low.data.materials.append(mat)
    nodes=mat.node_tree.nodes
    target=nodes.new("ShaderNodeTexImage")
    target.location=(-540,220)
    nodes.active=target
    target.select=True
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active=low
    extrusion=high_z+.008
    ray=extrusion-low_z+.012
    sc.render.bake.use_selected_to_active=True
    sc.render.bake.cage_extrusion=extrusion
    sc.render.bake.max_ray_distance=ray
    sc.render.bake.normal_g="NEG_Y"
    stats=dict(blender=bpy.app.version_string,triangles=2*len(high.data.polygons),size=SIZE,
               heightCm=[low_z*100,high_z*100],extrusionCm=extrusion*100,rayCm=ray*100)
    print("HIGH",json.dumps(stats),flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(CACHE/"TrimHigh.blend"),copy=True,compress=True)
    def bake(kind):
        img=bpy.data.images.new("Bake"+kind,width=SIZE,height=SIZE,alpha=False)
        img.colorspace_settings.name="Non-Color"
        target.image=img
        assert bpy.ops.object.bake.poll()
        result=bpy.ops.object.bake(type=kind,use_selected_to_active=True,cage_extrusion=extrusion,
                max_ray_distance=ray,margin=0,use_clear=True,normal_space="TANGENT",normal_g="NEG_Y")
        assert "FINISHED" in result
        a=np.empty(SIZE*SIZE*4,dtype=np.float32)
        img.pixels.foreach_get(a)
        target.image=None
        bpy.data.images.remove(img)
        print("BAKED",kind,round(time.monotonic()-start,1),flush=True)
        return a.reshape(SIZE,SIZE,4)
    normal=bake("NORMAL")
    ao=bake("AO")
    # AO 按 4 m 环绕轻滤波。投影面无拼岛缝；锁定边距到条带内部。
    for axis in (0,1):
        ao=(np.roll(ao,-1,axis)+2*ao+np.roll(ao,1,axis))*.25
    for p in (normal,ao):
        p=p[::-1]
        for a,b in zip(BANDS,BANDS[1:]):
            pad=12 if a==1856 else 8
            p[a:a+pad]=p[a+pad]
            p[b-pad:b]=p[b-pad-1]
        for edge in range(0,2048,512):
            p[1856:,edge:edge+12]=p[1856:,edge+12:edge+13]
            p[1856:,edge+500:edge+512]=p[1856:,edge+499:edge+500]
    stats.update(inverted=int((normal[:,:,2]<.5).sum()),aoMin=float(ao[:,:,0].min()),
                 aoMean=float(ao[:,:,0].mean()),seamMean=float(np.abs(normal[:,0,:3]-normal[:,-1,:3]).mean()),
                 bandDetail=[round(float((normal[::-1][a:b,:,:2]-.5).std()),5) for a,b in zip(BANDS,BANDS[1:])])
    print("CHECK",json.dumps(stats),flush=True)
    assert not stats["inverted"] and min(stats["bandDetail"])>.01 and .25<stats["aoMean"]<.999
    save_map("Trim_Normal_DX",normal)
    save_map("Trim_AO",ao)
    packed=normal.copy()
    packed[:,:,2]=ao[:,:,0]
    save_map("T_City_Trim",packed)
    target.image=bpy.data.images.load(str(HERE/"Trim_Normal_DX.png"))
    target.image.colorspace_settings.name="Non-Color"
    target.image.pack()
    low.hide_render=True
    low.hide_set(True)
    for scr in bpy.data.screens:
        for ar in scr.areas:
            if ar.type=="VIEW_3D":
                ar.spaces.active.region_3d.view_distance=6
                ar.spaces.active.overlay.show_overlays=False
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/"TrimHigh.blend"),compress=True)
    sc.render.engine="BLENDER_WORKBENCH"
    sc.display.shading.show_cavity=True
    sc.display.shading.cavity_type="BOTH"
    sc.display.shading.show_shadows=True
    sc.display.shading.light="STUDIO"
    sc.render.resolution_x=sc.render.resolution_y=1024
    sc.render.resolution_percentage=100
    cam=bpy.data.cameras.new("Review")
    sc.camera=bpy.data.objects.new("Review",cam)
    sc.collection.objects.link(sc.camera)
    cam.type="ORTHO"
    cam.ortho_scale=4.35
    sc.camera.location=(0,-3,10)
    sc.camera.rotation_euler=Vector((0,3,-10)).to_track_quat("-Z","Y").to_euler()
    sc.render.filepath=str(CACHE/"high.png")
    bpy.ops.render.render(write_still=True)
    stats["seconds"]=round(time.monotonic()-start,1)
    (HERE/"bake.json").write_text(json.dumps(stats,indent=2),encoding="utf-8")
    print("RESULT",json.dumps(stats))


if __name__=="__main__":
    main()
