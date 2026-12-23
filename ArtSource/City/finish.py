"""生成平铺细骨料混凝土，读取高模烘焙的 Trim，渲染街景日夜样片。"""
from math import radians
import json

import bpy
from mathutils import Vector
import numpy as np


def surface(root):
    size = 2048
    rng = np.random.default_rng(120659)

    def field(count):
        # 在环面格点插值。右/上边界共享零列/零行的格点和导数。
        grid = rng.standard_normal((count,count), dtype=np.float32)
        x = np.arange(size,dtype=np.float32)*count/size
        i = x.astype(int)
        j = (i+1) % count
        a = x-i
        a = (a*a*(3-2*a)).astype(np.float32)
        bands = grid[:,i]*(1-a)+grid[:,j]*a
        return bands[i]*(1-a[:,None])+bands[j]*a[:,None]

    value = sum(field(n)*v for n,v in [(5,.026),(12,.021),(32,.018),(100,.022),(360,.026),(900,.032)])
    grain = rng.standard_normal((size,size),dtype=np.float32)
    value += grain*.034
    # 稀疏气孔的边缘跨过图像边界时通过 roll 循环到另一侧。
    pits = np.maximum(field(670)-1.95,0).clip(0,1)
    value -= pits*.38+np.roll(pits,1,axis=0)*.08
    value -= np.maximum(grain-2.5,0)*.22
    pixels = np.ones((size,size,4),dtype=np.float32)
    pixels[:,:,:3] = ((1+value[:,:,None])*[.47,.496,.53]).clip(.08,.91)
    seam = {}
    for axis in (0,1):
        diff = np.abs(value-np.roll(value,1,axis))
        ratio = float(np.mean(diff.take(0,axis=axis))/np.mean(diff))
        assert .75 < ratio < 1.25
        seam["xy"[axis]] = round(ratio,4)
    (root/"tile-test.json").write_text(json.dumps(dict(resolution=size, repeatCm=400,
                                                       seamToMeanDelta=seam),indent=2),encoding="utf-8")
    img = bpy.data.images.new("T_City_Concrete", width=size, height=size, alpha=False)
    # 字节图像按 sRGB 写出，直接用于 UE 的颜色采样。
    pixels[:,:,:3] = 1.055*np.power(pixels[:,:,:3],1/2.4)-.055
    img.pixels.foreach_set(pixels.ravel())
    img.filepath_raw = str(root/"T_City_Concrete.png")
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    img = bpy.data.images.load(str(root/"T_City_Concrete.png"))
    img.pack()
    return img


def concrete(root):
    mat = bpy.data.materials.new("M_City_Concrete")
    mat.use_nodes = True
    mat.diffuse_color = (.47,.496,.53,1)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    principled = nodes.get("Principled BSDF")
    principled.inputs["Roughness"].default_value = .77
    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-570,260)
    tex.image = surface(root)
    tex.extension = "REPEAT"
    mapping = nodes.new("ShaderNodeVectorMath")
    mapping.location = (-840,260)
    mapping.operation = "SCALE"
    mapping.inputs["Scale"].default_value = .25
    geom = nodes.new("ShaderNodeNewGeometry")
    geom.location = (-1100,260)
    def axis(node, index):
        split = nodes.new("ShaderNodeSeparateXYZ")
        split.location = (-1650, index*220)
        links.new(node,split.inputs[0])
        return split.outputs
    def op(mode,a,b,x,y):
        fn = nodes.new("ShaderNodeMath")
        fn.operation = mode
        fn.location = (x,y)
        links.new(a,fn.inputs[0])
        links.new(b,fn.inputs[1])
        return fn.outputs[0]
    geom.location = (-2090,380)
    normal = nodes.new("ShaderNodeVectorMath")
    normal.location = (-1870,470)
    normal.operation = "ABSOLUTE"
    links.new(geom.outputs["True Normal"],normal.inputs[0])
    nx,ny,nz = axis(normal.outputs[0],2)
    x,y,z = axis(geom.outputs["Position"],0)
    side = op("GREATER_THAN",nx,op("MAXIMUM",ny,nz,-1460,610),-1260,610)
    top = op("GREATER_THAN",nz,op("MAXIMUM",nx,ny,-1460,410),-1260,410)
    def choose(cond,a,b,offset):
        fn = nodes.new("ShaderNodeMix")
        fn.location=(-1240,offset)
        for idx,src in [(0,cond),(2,a),(3,b)]:
            links.new(src,fn.inputs[idx])
        return fn.outputs[0]
    project = nodes.new("ShaderNodeCombineXYZ")
    project.location=(-1030,210)
    links.new(choose(side,x,y,170),project.inputs[0])
    links.new(choose(top,z,y,-60),project.inputs[1])
    links.new(project.outputs[0],mapping.inputs[0])
    links.new(mapping.outputs[0],tex.inputs[0])
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "City"
    tint.location = (-540,-230)
    mul = nodes.new("ShaderNodeVectorMath")
    mul.operation="MULTIPLY"
    mul.location=(-254,280)
    links.new(tex.outputs["Color"],mul.inputs[0])
    links.new(tint.outputs["Color"],mul.inputs[1])
    # 高模烘焙的 RG 是 DirectX 法线 XY，B 是 AO。Blender 显示时转换为 OpenGL。
    trim = nodes.new("ShaderNodeTexImage")
    trim.location=(-1140,-500)
    trim.image=bpy.data.images.load(str(root/"T_City_Trim.png"))
    trim.image.colorspace_settings.name="Non-Color"
    trim.image.pack()
    split=nodes.new("ShaderNodeSeparateColor")
    split.location=(-820,-500)
    links.new(trim.outputs[0],split.inputs[0])
    def scalar(mode,a,b,x,y):
        n=nodes.new("ShaderNodeMath")
        n.operation=mode
        n.location=(x,y)
        for idx,arg in enumerate([a,b]):
            if isinstance(arg,(float,int)):
                n.inputs[idx].default_value=arg
            else:
                links.new(arg,n.inputs[idx])
        return n.outputs[0]
    mask=scalar("GREATER_THAN",tint.outputs["Alpha"],.98,-530,-490)
    base=scalar("SUBTRACT",1,mask,-340,-530)
    ao=scalar("MULTIPLY",split.outputs[2],mask,-340,-690)
    mix=nodes.new("ShaderNodeVectorMath")
    mix.location=(0,420)
    mix.operation="SCALE"
    links.new(mul.outputs[0],mix.inputs[0])
    links.new(scalar("ADD",ao,base,-100,-600),mix.inputs["Scale"])
    links.new(mix.outputs[0],principled.inputs["Base Color"])
    glow = nodes.new("ShaderNodeMath")
    glow.location=(-240,-380)
    glow.operation="MULTIPLY"
    glow.inputs[1].default_value=3.0
    links.new(scalar("MULTIPLY",tint.outputs["Alpha"],base,-95,-810),glow.inputs[0])
    links.new(glow.outputs[0],principled.inputs["Emission Strength"])
    links.new(tint.outputs["Color"],principled.inputs["Emission Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.location = (-240,-120)
    bump.inputs["Strength"].default_value = .29
    bump.inputs["Distance"].default_value = .0018
    links.new(tex.outputs["Color"], bump.inputs["Height"])
    conv=nodes.new("ShaderNodeCombineXYZ")
    conv.location=(30,-1260)
    r=scalar("SUBTRACT",split.outputs[0],.5,-1110,-1020)
    g=scalar("SUBTRACT",split.outputs[1],.5,-1110,-1190)
    length=scalar("ADD",scalar("MULTIPLY",r,r,-920,-1020),scalar("MULTIPLY",g,g,-920,-1190),-740,-1100)
    z=scalar("SQRT",scalar("SUBTRACT",.25,length,-550,-1100),0,-370,-1100)
    links.new(split.outputs[0],conv.inputs[0])
    links.new(scalar("SUBTRACT",1,split.outputs[1],-170,-1260),conv.inputs[1])
    links.new(scalar("ADD",.5,z,-170,-1100),conv.inputs[2])
    normalmap=nodes.new("ShaderNodeNormalMap")
    normalmap.location=(250,-990)
    links.new(conv.outputs[0],normalmap.inputs["Color"])
    links.new(scalar("MULTIPLY",mask,.65,-800,-790),normalmap.inputs["Strength"])
    links.new(normalmap.outputs[0],bump.inputs["Normal"])
    links.new(bump.outputs["Normal"],principled.inputs["Normal"])
    principled.location=(290,250)
    nodes.get("Material Output").location=(660,250)
    return mat


def signage(root):
    mat = bpy.data.materials.new("M_City_Signs")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-540,180)
    tex.image = bpy.data.images.load(str(root/"T_City_Signs.png"))
    tex.image.pack()
    for key in ("Base Color","Emission Color"):
        links.new(tex.outputs["Color"],bsdf.inputs[key])
    bsdf.inputs["Emission Strength"].default_value = 1.45
    links.new(tex.outputs["Alpha"],bsdf.inputs["Alpha"])
    return mat


def beauty(scene,camera,cache,groups):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 10
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world = bpy.data.worlds.new("Daylight")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (.61,.78,1,1)
    bg.inputs["Strength"].default_value = .74
    light = bpy.data.lights.new("Afternoon","SUN")
    light.energy = 4.5
    light.angle = radians(5)
    light.color = (1,.89,.75)
    sun = bpy.data.objects.new("Afternoon",light)
    scene.collection.objects.link(sun)
    sun.location = (-10,-8,14)
    sun.rotation_euler = Vector((8,7,-11)).to_track_quat("-Z","Y").to_euler()
    scene.render.resolution_x,scene.render.resolution_y = 1440,900
    scene.use_nodes = True
    nodes = scene.node_tree.nodes
    glow = nodes.new("CompositorNodeGlare")
    glow.glare_type = "FOG_GLOW"
    glow.quality = "HIGH"
    glow.size = 7
    glow.threshold=1.2
    glow.mix=-.55
    scene.node_tree.links.new(nodes["Render Layers"].outputs[0],glow.inputs[0])
    scene.node_tree.links.new(glow.outputs[0],nodes["Composite"].inputs[0])
    for label,group,eye,target,lens in [
            ("arcade","arcade",(-14.3,-22.5,8.6),(0,3.4,3.8),48),
            ("alley","alley",(-10.8,-.7,1.72),(3.6,0,4.55),22),
            ("junction","junction",(-.7,-14,1.7),(4,14,7),23),
            ("night","junction",(-3,-13,7.5),(2,15,8.5),23)]:
        for k,g in groups.items():
            g.hide_viewport = g.hide_render = k!=group
        if label in ("alley","junction"):
            bg.inputs["Color"].default_value=(.28,.58,1,1)
        if label=="night":
            light.energy = .26
            light.color = (.47,.65,1)
            bg.inputs["Color"].default_value=(.038,.075,.19,1)
            glow.mix=-.17
            scene.cycles.samples = 18
        scene.camera.data.lens = lens
        camera(scene,eye,target)
        scene.render.filepath = str(cache/f"{label}.png")
        bpy.ops.render.render(write_still=True)
    scene.render.filepath = "//Arcade.png"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.overlay.show_overlays = False
