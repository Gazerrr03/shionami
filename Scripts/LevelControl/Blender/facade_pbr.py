"""Metro Facade 的可编辑 PBR 节点及磁盘重开复核。保持 UE 口径、原槽和几何不变。"""
from collections import Counter
from pathlib import Path
import hashlib
import math
import struct

import bpy

ROOT = Path(__file__).resolve().parents[3]
SURFACES = ROOT / "ArtSource/RainCrossing/Surfaces"
SLOTS = {"solid": "LL_Facade_AB", "glass": "LL_Glazing", "light": "LL_Lumina"}
PARENT = "/Game/SenseiMaterials/Materials/M_BlendMaster"
SPACES = {"BC": "sRGB", "ORM": "Non-Color", "N": "Non-Color"}
STRIPS = {"trim":"ar_bronze", "frame":"ar_steel", "door":"ar_carbon", "rail":"ar_steel",
          "base":"ar_slate", "accent":"ar_gold", "sign":"ar_bronze"}
UV = "UVMap"
GLASS_JOIN = "LL_GlassContact"


def shader(name, tint, roughness):
    """创建一个带明确主输出的材质，节点名固定，中文标注可直接在着色器编辑器里阅读。"""
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*tint, 1.)
    mat.use_backface_culling = True
    tree = mat.node_tree
    tree.nodes.clear()
    def node(kind, key, label, x, y, **props):
        n = tree.nodes.new("ShaderNode"+kind)
        n.name, n.label, n.location = key, label, (x, y)
        for k, v in props.items():
            setattr(n, k, v)
        return n
    def link(src, out, dst, inp):
        tree.links.new(src.outputs[out], dst.inputs[inp])
    bsdf = node("BsdfPrincipled", "PBR", name+" · 物理表面", 380, 360, width=255)
    bsdf.inputs["Base Color"].default_value = (*tint, 1.)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.
    output = node("OutputMaterial", "Output", "材质输出", 750, 360)
    return mat, node, link, bsdf, output


def opaque():
    mat, node, link, bsdf, output = shader(SLOTS["solid"], (.49,.53,.55), .43)
    mat["ue_parent"] = PARENT
    uv = node("UVMap", "UV", "同一套 UV0 · 米制比例", -1870, 240, uv_map=UV, width=206)
    channel = node("VertexColor", "Channel", "顶点色 · 面角", -1870, 720, layer_name="Channel")
    red = node("SeparateColor", "Selector", "R 选平铺或分带", -1590, 720, mode="RGB")
    link(channel, "Color", red, "Color")
    # 两套图共用同一坐标和同一个二值面角选择器，颜色/数据图分别解码。
    mixed = {}
    for code, y, label in (("BC", 740, "基础色"), ("ORM", 20, "遮蔽 / 粗糙 / 金属"),
                           ("N", -700, "切线法线 · DirectX")):
        mix = node("MixRGB", "Mix_"+code, label, -940, y-105, width=200, blend_type='MIX')
        link(red, "Red", mix, 0)
        for index, family in enumerate(("Tile", "Trim")):
            key = family+"_"+code
            path = SURFACES/("T_Rain_"+key+".png")
            image = bpy.data.images.load(str(path), check_existing=True)
            image.colorspace_settings.name = SPACES[code]
            image["ll_source"] = path.relative_to(ROOT).as_posix()
            image.pack()
            tex = node("TexImage", key, family+" · "+label, -1330, y-index*348,
                       width=238, image=image, extension="REPEAT", interpolation="Linear")
            link(uv, "UV", tex, "Vector")
            link(tex, "Color", mix, index+1)
        mixed[code] = mix

    # 遮蔽只影响漫反射间接路径，主相机与直射光保留原始反照率。
    orm = node("SeparateColor", "Channels", "R 遮蔽  G 粗糙  B 金属", -650, -40, mode="RGB", width=208)
    link(mixed["ORM"], 0, orm, "Color")
    link(orm, "Green", bsdf, "Roughness")
    link(orm, "Blue", bsdf, "Metallic")
    path = node("LightPath", "Bounce", "漫反射间接路径", -650, 810, width=205)
    weight = node("Math", "AO_Weight", "间接遮蔽权重", -356, 810, operation="MULTIPLY")
    link(path, "Is Diffuse Ray", weight, 0)
    weight.inputs[1].default_value = .5
    indirect = node("MixRGB", "Indirect", "漫反射间接光 × AO", 15, 570, width=216, blend_type="MULTIPLY")
    link(weight, 0, indirect, 0)
    link(mixed["BC"], 0, indirect, 1)
    link(orm, "Red", indirect, 2)
    link(indirect, 0, bsdf, "Base Color")
    # Blender 自带 glTF 导出器识别的 AO 输入。手动导出时可从此处烘出实际选择后的遮蔽图。
    export = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    export.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    export.nodes.new("NodeGroupInput").location = (-210, 0)
    export.nodes.new("NodeGroupOutput")
    port = node("Group", "Occlusion", "导出 · Occlusion", -305, 240, node_tree=export)
    link(orm, "Red", port, "Occlusion")

    # Normal Map 需要 OpenGL 切线空间，源文件始终保留 UE 所需的 DirectX 编码。
    split = node("SeparateColor", "DirectX", "读取 +X / −Y / +Z", -650, -780, mode="RGB")
    flip = node("Math", "Invert_G", "仅翻转绿色通道", -400, -944, operation="SUBTRACT")
    combine = node("CombineColor", "OpenGL", "R / 1−G / B", -144, -780, mode="RGB")
    flip.inputs[0].default_value = 1.
    link(mixed["N"], 0, split, "Color")
    link(split, "Green", flip, 1)
    link(flip, 0, combine, "Green")
    for name in ("Red","Blue"):
        link(split, name, combine, name)
    normal = node("NormalMap", "Tangent", "切线空间 · UVMap", 100, -775, space="TANGENT", uv_map=UV)
    normal.inputs["Strength"].default_value = 1.
    link(combine, "Color", normal, "Color")
    link(normal, "Normal", bsdf, "Normal")
    link(bsdf, "BSDF", output, "Surface")
    return mat


def glass():
    mat, node, link, bsdf, output = shader(SLOTS["glass"], (.965,.99,1.), .077)
    # 闭合玻璃的入射和出射两侧均需要折射。视口纯色仅用于辨认材质分区。
    mat.use_backface_culling = False
    mat["two_sided"] = True
    mat.diffuse_color = (.09,.24,.31,1.)
    bsdf.inputs["Transmission Weight"].default_value = 1.
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.location = (-320, 310)
    volume = node("VolumeAbsorption", "Absorption", "按玻璃厚度吸收", 215, -185, width=205)
    volume.inputs["Color"].default_value = (.18,.62,.8,1.)
    volume.inputs["Density"].default_value = 13.
    link(volume, "Volume", output, "Volume")
    # 只对阴影射线放行，保留镜头、反射与透射路径上的真实菲涅耳和折射。
    path = node("LightPath", "Path", "光路选择", -320, 790, width=210)
    shadow = node("BsdfTransparent", "Shadow", "阴影透射", 0, 595)
    shadow.inputs["Color"].default_value = (.91,.965,.99,1.)
    mix = node("MixShader", "ShadowSplit", "仅阴影射线", 304, 415)
    link(path, "Is Shadow Ray", mix, 0)
    link(bsdf, "BSDF", mix, 1)
    link(shadow, "BSDF", mix, 2)
    # 邻接玻璃之间没有折射率跳变，保留实体分块，但光线在内部接触面上直通。
    output.location = (1100, 360)
    contact = node("Attribute", "Contact", "玻璃内部接触面", 297, 828, attribute_name=GLASS_JOIN)
    clear = node("BsdfTransparent", "Interface", "同一介质 · 直通", 543, 638)
    clear.inputs["Color"].default_value = (1.,1.,1.,1.)
    boundary = node("MixShader", "Boundary", "仅外表面折射", 811, 461)
    link(contact, "Fac", boundary, 0)
    link(mix, "Shader", boundary, 1)
    link(clear, "BSDF", boundary, 2)
    link(boundary, "Shader", output, "Surface")
    return mat


def luminaire():
    mat, node, link, bsdf, output = shader(SLOTS["light"], (1.,.57,.25), .32)
    # 保留灯体原有的闭合六面和槽位。街面与底面为乳白扩散罩，其余四面是金属壳。
    geom = node("NewGeometry", "Fixture", "实体灯体", -1090, 335)
    local = node("VectorTransform", "Local", "物体局部法向", -830, 335,
                 vector_type="NORMAL", convert_from="WORLD", convert_to="OBJECT")
    aim = node("VectorMath", "Direction", "街面 +Y 和底面 −Z", -570, 335, operation="DOT_PRODUCT")
    aim.inputs[1].default_value = (0.,1.,-1.)
    lens = node("Math", "Lens", "扩散罩遮罩", -342, 335, operation="GREATER_THAN")
    lens.inputs[1].default_value = .9
    link(geom, "True Normal", local, "Vector")
    link(local, "Vector", aim, 0)
    link(aim, "Value", lens, 0)
    surface = node("MixRGB", "Body", "铝壳和扩散罩", -30, 585, blend_type="MIX")
    surface.inputs[1].default_value = (.32,.355,.38,1.)
    surface.inputs[2].default_value = (.86,.79,.65,1.)
    metal = node("Math", "Housing", "仅外壳为金属", -30, 310, operation="SUBTRACT")
    metal.inputs[0].default_value = 1.
    power = node("Math", "Power", "扩散罩发光强度", -30, 50, operation="MULTIPLY")
    power.inputs[1].default_value = 3.2
    link(lens, 0, metal, 1)
    link(lens, 0, surface, 0)
    link(lens, 0, power, 0)
    link(surface, 0, bsdf, "Base Color")
    link(metal, 0, bsdf, "Metallic")
    bsdf.inputs["Emission Color"].default_value = (1.,.57,.25,1.)
    link(power, 0, bsdf, "Emission Strength")
    link(bsdf, "BSDF", output, "Surface")
    return mat


def palette():
    return {"solid":opaque(), "glass":glass(), "light":luminaire()}


def glass_contact_faces(mesh):
    """同一玻璃相邻棱柱的重合内壁不是空气界面。只匹配几何重合、法向相反的整张面。"""
    groups = {}
    for f in mesh.polygons:
        if mesh.materials[f.material_index].name!=SLOTS["glass"]:
            continue
        key = tuple(sorted(tuple(round(x,5) for x in mesh.vertices[i].co) for i in f.vertices))
        groups.setdefault(key,[]).append(f)
    paired = set()
    for pair in groups.values():
        if len(pair)==1:
            continue
        assert len(pair)==2 and pair[0].normal.dot(pair[1].normal)<-.99999
        paired.update(f.index for f in pair)
    return paired


def mark_glass_contacts(mesh):
    paired = glass_contact_faces(mesh)
    if paired:
        mask = mesh.attributes.new(GLASS_JOIN, type="FLOAT", domain="FACE")
        mask.data.foreach_set("value", [float(f.index in paired) for f in mesh.polygons])


def geometry_digest(objects):
    """比对母件顶点、面绕序、UV、属性、槽顺序和接头，不受贴图或节点编辑影响。"""
    digest = hashlib.sha256()
    def pack(fmt,*values):
        digest.update(struct.pack("<"+fmt, *values))
    for obj in sorted(objects, key=lambda o:o.name):
        mesh = obj.data
        digest.update((obj.name+"\0"+mesh.name+"\0").encode())
        for mat in mesh.materials:
            digest.update((mat.name+"\0").encode())
        for v in mesh.vertices:
            pack("3f", *v.co)
        for f in mesh.polygons:
            pack("2i", len(f.vertices), f.material_index)
            pack(str(len(f.vertices))+"i", *f.vertices)
        for loop, attr in zip(mesh.uv_layers[UV].data, mesh.color_attributes["Channel"].data, strict=True):
            pack("6f", *loop.uv, *attr.color)
        for child in sorted(obj.children, key=lambda c:c.name):
            digest.update((child.name+"\0").encode())
            for row in child.matrix_local:
                pack("4f", *row)
    return digest.hexdigest()


def check_graph(materials):
    """从活动输出沿真实连接逐个复核，节点仅同名、被静音、接错通道或贴图未打包都失败。"""
    def node(name, kind):
        n = nodes[name]
        assert n.bl_idname == "ShaderNode"+kind and not n.mute, (mat.name, name, kind)
        return n

    def linked(src, out, dest, inp):
        target = nodes[dest].inputs[inp]
        links = target.links
        assert (len(links)==1 and links[0].is_valid and not links[0].is_muted and
                links[0].from_socket==nodes[src].outputs[out]), (mat.name, src, out, dest, inp)

    def number(name, inp, value):
        s = nodes[name].inputs[inp]
        assert not s.is_linked and abs(s.default_value-value)<1e-5, (mat.name, name, inp)

    def operation(key, op, index, expected):
        assert node(key,"Math").operation==op
        number(key,index,expected)

    for mat in materials.values():
        nodes = mat.node_tree.nodes
        assert node("Output","OutputMaterial").is_active_output and node("Output","OutputMaterial").target=='ALL'
        node("PBR", "BsdfPrincipled")
        assert sum(n.type=='BSDF_PRINCIPLED' for n in nodes)==1
        if mat!=materials["glass"]:
            linked("PBR","BSDF","Output","Surface")
            number("PBR","Transmission Weight",0.)

    mat = materials["solid"]
    nodes = mat.node_tree.nodes
    assert mat["ue_parent"]==PARENT
    assert node("UV","UVMap").uv_map==UV
    assert node("Channel","VertexColor").layer_name=="Channel"
    linked("Channel","Color","Selector","Color")
    for key in ("Selector","Channels","DirectX"):
        assert node(key,"SeparateColor").mode=="RGB"
    images = {}
    for code,space in SPACES.items():
        mix = "Mix_"+code
        assert node(mix,"MixRGB").blend_type=="MIX"
        linked("Selector","Red",mix,0)
        for i,family in enumerate(("Tile","Trim")):
            key = family+"_"+code
            tex = node(key,"TexImage")
            img = tex.image
            path = SURFACES/("T_Rain_"+key+".png")
            assert tex.extension=="REPEAT" and tex.interpolation=="Linear"
            assert img.name==path.name and img["ll_source"]==path.relative_to(ROOT).as_posix()
            assert tuple(img.size)==(1024,4096 if i else 1024)
            assert img.colorspace_settings.name==space and img.packed_file, key
            digest = hashlib.sha256(img.packed_file.data).hexdigest()
            assert digest==hashlib.sha256(path.read_bytes()).hexdigest(), ("贴图原件不匹配",key)
            linked("UV","UV",key,"Vector")
            linked(key,"Color",mix,i+1)
            images[key] = dict(size=list(img.size),space=space,sha256=digest,bytes=img.packed_file.size)
    assert sum(n.type=='TEX_IMAGE' for n in nodes)==len(images)==6
    linked("Mix_ORM",0,"Channels","Color")
    linked("Channels","Green","PBR","Roughness")
    linked("Channels","Blue","PBR","Metallic")
    assert node("Occlusion","Group").node_tree.name=="glTF Material Output"
    linked("Channels","Red","Occlusion","Occlusion")
    node("Bounce","LightPath")
    operation("AO_Weight","MULTIPLY",1,.5)
    linked("Bounce","Is Diffuse Ray","AO_Weight",0)
    assert node("Indirect","MixRGB").blend_type=="MULTIPLY"
    linked("AO_Weight",0,"Indirect",0)
    linked("Mix_BC",0,"Indirect",1)
    linked("Channels","Red","Indirect",2)
    linked("Indirect",0,"PBR","Base Color")
    linked("Mix_N",0,"DirectX","Color")
    operation("Invert_G","SUBTRACT",0,1.)
    linked("DirectX","Green","Invert_G",1)
    assert node("OpenGL","CombineColor").mode=="RGB"
    linked("Invert_G",0,"OpenGL","Green")
    for c in ("Red","Blue"):
        linked("DirectX",c,"OpenGL",c)
    normal = node("Tangent","NormalMap")
    assert normal.space=='TANGENT' and normal.uv_map==UV
    number("Tangent","Strength",1.)
    linked("OpenGL","Color","Tangent","Color")
    linked("Tangent","Normal","PBR","Normal")

    mat = materials["glass"]
    nodes = mat.node_tree.nodes
    number("PBR","Metallic",0.)
    number("PBR","IOR",1.5)
    number("PBR","Transmission Weight",1.)
    number("PBR","Roughness",.077)
    node("ShadowSplit","MixShader")
    node("Shadow","BsdfTransparent")
    node("Path","LightPath")
    linked("Path","Is Shadow Ray","ShadowSplit",0)
    linked("PBR","BSDF","ShadowSplit",1)
    linked("Shadow","BSDF","ShadowSplit",2)
    assert node("Contact","Attribute").attribute_name==GLASS_JOIN
    node("Boundary","MixShader")
    node("Interface","BsdfTransparent")
    linked("Contact","Fac","Boundary",0)
    linked("ShadowSplit","Shader","Boundary",1)
    linked("Interface","BSDF","Boundary",2)
    linked("Boundary","Shader","Output","Surface")
    node("Absorption","VolumeAbsorption")
    linked("Absorption","Volume","Output","Volume")
    number("Absorption","Density",13.)
    assert not mat.use_backface_culling and mat.get("two_sided")

    mat = materials["light"]
    nodes = mat.node_tree.nodes
    node("Fixture","NewGeometry")
    transform = node("Local","VectorTransform")
    assert (transform.vector_type,transform.convert_from,transform.convert_to)==("NORMAL","WORLD","OBJECT")
    linked("Fixture","True Normal","Local","Vector")
    direction = node("Direction","VectorMath")
    assert direction.operation=="DOT_PRODUCT" and tuple(direction.inputs[1].default_value)==(0.,1.,-1.)
    linked("Local","Vector","Direction",0)
    operation("Lens","GREATER_THAN",1,.9)
    linked("Direction","Value","Lens",0)
    operation("Housing","SUBTRACT",0,1.)
    linked("Lens",0,"Housing",1)
    linked("Housing",0,"PBR","Metallic")
    assert node("Body","MixRGB").blend_type=="MIX"
    linked("Lens",0,"Body",0)
    linked("Body",0,"PBR","Base Color")
    operation("Power","MULTIPLY",1,3.2)
    linked("Lens",0,"Power",0)
    linked("Power",0,"PBR","Emission Strength")
    assert min(nodes["PBR"].inputs["Emission Color"].default_value[:3])>0.
    number("PBR","Roughness",.32)
    return dict(images=images, graphs={m.name:dict(nodes=len(m.node_tree.nodes),links=len(m.node_tree.links))
                                     for m in materials.values()},
                selector="Channel.R: 0 Tile, 1 Trim", normal="DirectX RGB -> R,1-G,B -> tangent UVMap",
                orm="R: indirect diffuse + glTF Occlusion; G: Roughness; B: Metallic",
                glass=dict(ior=1.5, transmission=1., metal=0., roughness=.077, densityPerMeter=13.),
                light=dict(emission=3.2,lensNormals=["+Y","-Z"],bodyMetallic=1.))


def audit_faces(obj, part):
    """核对每一个实际面、材质槽、Channel.R 和每个三角的 Mikk 切线朝向。"""
    mesh = obj.data
    assert mesh.uv_layers.active.name==UV and mesh.uv_layers[UV].active_render
    assert mesh.color_attributes["Channel"].domain=="CORNER"
    colors = mesh.color_attributes["Channel"].data
    layers = Counter()
    paired = glass_contact_faces(mesh)
    contacts = mesh.attributes.get(GLASS_JOIN)
    if paired or contacts:
        assert contacts and contacts.domain=="FACE" and contacts.data_type=="FLOAT"
        assert all(contacts.data[f.index].value==float(f.index in paired) for f in mesh.polygons)
        layers["glassJoins"] = len(paired)//2
    slots = []
    offset = 0
    for key,role,shape,*_ in part["modules"]:
        category = role if role in ("glass","light") else "solid"
        name = SLOTS[category]
        if name not in slots:
            slots.append(name)
        count = {"box":6,"wedge":5}[shape]
        segment = mesh.polygons[offset:offset+count]
        assert len(segment)==count
        expected = float(role in STRIPS)
        for face in segment:
            assert mesh.materials[face.material_index].name==name, (obj.name,key,face.index)
            assert all(colors[i].color[0]==expected for i in face.loop_indices), (obj.name,key,face.index)
            layer = ("trim" if expected else "tile") if category=="solid" else category
            layers[layer]+=1
        if role=="light":
            # 同一闭合棱柱中的出光面和实体壳面均须存在。
            luminous = sum(f.normal.y-f.normal.z>.9 for f in segment)
            assert shape=="box" and luminous==2
            layers["diffusers"]+=luminous
            layers["housing"]+=count-luminous
        offset+=count
    assert offset==len(mesh.polygons)
    assert slots==[s.material.name for s in obj.material_slots]
    uv = mesh.uv_layers[UV].data
    mesh.calc_tangents(uvmap=UV)
    minimum = 1.
    try:
        for tri in mesh.loop_triangles:
            a,b,c = [mesh.vertices[i].co for i in tri.vertices]
            p,q,r = [uv[i].uv for i in tri.loops]
            du,dv = q-p,r-p
            determinant = du.x*dv.y-du.y*dv.x
            assert abs(determinant)>1e-14
            t = (((b-a)*dv.y-(c-a)*du.y)/determinant).normalized()
            bvec = (((c-a)*du.x-(b-a)*dv.x)/determinant).normalized()
            for i in tri.loops:
                loop = mesh.loops[i]
                n = loop.normal
                u = loop.tangent
                v = n.cross(u)*loop.bitangent_sign
                align = min(u.dot(t),v.dot(bvec),n.dot(tri.normal))
                assert math.isfinite(align) and align>.999, (obj.name,tri.index,align)
                minimum = min(minimum,align)
            layers["tangentTriangles"]+=1
    finally:
        mesh.free_tangents()
    return dict(slots=slots,counts=dict(layers),minTangentDot=round(minimum,6))


def verify(data, masters, copies):
    """库、装配和二次重开共用同一套材质检查，不依赖预览图或源脚本声明。"""
    import material_class_check
    materials = {k:bpy.data.materials[v] for k,v in SLOTS.items()}
    for obj in [*masters,*copies]:
        for index,slot in enumerate(obj.material_slots):
            assert slot.link=="DATA" and slot.material==obj.data.materials[index]
            assert slot.material.name in SLOTS.values()
    result = check_graph(materials)
    items = {p["id"]:audit_faces(obj,p) for p,obj in zip(data["parts"],masters,strict=True)}
    counts = sum((Counter(item["counts"]) for item in items.values()),Counter())
    result.update(geometrySHA256=geometry_digest(masters),masters=len(masters),
                  instances=len(copies),parts=items,counts=dict(counts),
                  minTangentDot=min(item["minTangentDot"] for item in items.values()))
    # Sensei 原版检查额外复核颜色空间、缺图和玻璃阴影分支。照明建议随结果保留。
    checks = material_class_check.gate()
    result["sensei"] = dict(checked=checks["checked"],fail=checks["fail"],warn=checks["warn"])
    return result
