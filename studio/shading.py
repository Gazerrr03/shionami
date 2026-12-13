"""Studio lighting materials. The WebXR build shares pigment, print UVs and flags."""

from math import cos, pi, sin, sqrt, tau
from pathlib import Path

import bpy
from mesh import CANOPY, LIT, OAK, PAVING, WALNUT, WARM_WINDOW, V, parts, rgb


def print_uvs():
    for p in parts.values():
        if not p.verts or not any(n >= 10 for n in p.flags):
            continue
        me = p.obj.data
        uv = me.uv_layers.active.data
        for f in me.polygons:
            slot = p.flags[f.vertices[0]] - 10
            if not 0 <= slot < 16:
                continue
            for (u, v), i in zip(
                [(0.009, 0.009), (0.991, 0.009), (0.991, 0.991), (0.009, 0.991)], f.loop_indices
            ):
                uv[i].uv = (1 + (slot % 4 + u) * 0.25, (3 - slot // 4 + v) * 0.25)


def node(nt, kind, x, y, *sockets, **attrs):
    n = nt.nodes.new("ShaderNode" + kind)
    n.location = (x, y)
    for a, v in attrs.items():
        setattr(n, a, v)
    for i, v in enumerate(sockets):
        if v is None:
            continue
        if isinstance(v, bpy.types.NodeSocket):
            nt.links.new(v, n.inputs[i])
        else:
            n.inputs[i].default_value = v
    return n


def paint():
    mat = next(iter(parts.values())).obj.data.materials[0]
    nt = mat.node_tree
    shader = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tint = next(n for n in nt.nodes if n.type == "VERTEX_COLOR")
    tint.location = (-960, 640)
    uv = node(nt, "TexCoord", -1950, 400).outputs["UV"]
    flags = node(nt, "SeparateXYZ", -1720, 420, uv).outputs[0]
    poster = node(nt, "Math", -1460, 730, flags, 0.999, operation="GREATER_THAN").outputs[0]
    image = bpy.data.images.load(str(Path("studio/art/sleeves.png").resolve()))
    art = node(nt, "TexImage", -1450, 1040, uv, image=image).outputs[0]
    base = node(nt, "MixRGB", -601, 853, poster, tint.outputs[0], art).outputs[0]

    def ismat(i, y):
        return node(nt, "Math", -1460, y, flags, i / 32, 0.005, operation="COMPARE").outputs[0]

    wood = node(nt, "Math", -1010, 326, ismat(OAK, 430), ismat(WALNUT, 190), operation="MAXIMUM").outputs[0]
    pos = node(nt, "NewGeometry", -1910, -371).outputs["Position"]
    scaled = node(nt, "VectorMath", -1674, -382, pos, (1.07, 15, 16), operation="MULTIPLY").outputs[0]
    noise = node(nt, "TexNoise", -1442, -313, scaled, noise_dimensions="3D")
    noise.inputs["Scale"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 1.57
    grain = node(nt, "ValToRGB", -1173, -273, noise.outputs[0])
    grain.color_ramp.elements[0].position = 0.254
    grain.color_ramp.elements[0].color = (0.527, 0.405, 0.402, 1.0)
    grain.color_ramp.elements[1].position = 0.68
    grain.color_ramp.elements[1].color = (1.21, 1.14, 1.05, 1.0)
    result = node(nt, "MixRGB", -273, 493, wood, base, grain.outputs[0], blend_type="MULTIPLY")
    nt.links.new(result.outputs[0], shader.inputs["Base Color"])
    strength = node(nt, "Math", -532, -126, ismat(LIT, -629), 3.8, operation="MULTIPLY").outputs[0]
    window = node(nt, "Math", -867, -974, ismat(WARM_WINDOW, -924), 0.655, operation="MULTIPLY")
    glow = node(nt, "Math", -228, -918, strength, window.outputs[0], operation="ADD")
    nt.links.new(glow.outputs[0], shader.inputs["Emission Strength"])
    nt.links.new(tint.outputs[0], shader.inputs["Emission Color"])
    shader.location = (10, 470)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    out.location = (784, 480)
    # Give the distant mountains painted haze instead of specular highlights.
    dist = node(nt, "VectorMath", -458, -364, pos, operation="LENGTH").outputs["Value"]
    mist = node(nt, "MapRange", -218, -523, dist, 59.0, 137.0, 0.06, 0.83)
    pigment = node(nt, "MixRGB", 53, -489, mist.outputs[0], base, (0.576, 0.663, 0.954, 1))
    mountain = node(nt, "Emission", 262, -128, pigment.outputs[0], 0.916)
    switch = node(nt, "Math", 46, -733, dist, 58.8, operation="GREATER_THAN")
    mix = node(nt, "MixShader", 506, 537, switch.outputs[0], shader.outputs[0], mountain.outputs[0])
    nt.links.new(mix.outputs[0], out.inputs[0])
    outdoors()


def outdoors():
    # Keep the two expensive shaders off the skin, plaster and timber. They
    # are assigned after glTF export, where the game uses surface codes.
    def mottled(label, scale, ramp):
        mat = bpy.data.materials.new(label)
        nt = mat.node_tree
        nt.nodes.clear()
        out = node(nt, "OutputMaterial", 414, 226)
        shader = node(nt, "BsdfPrincipled", 68, 279)
        shader.inputs["Roughness"].default_value = 0.844
        tint = node(nt, "VertexColor", -537, 456, layer_name="Tint").outputs[0]
        pos = node(nt, "NewGeometry", -1630, 168).outputs["Position"]
        coords = node(nt, "VectorMath", -1410, 189, pos, scale, operation="MULTIPLY")
        noise = node(nt, "TexNoise", -1186, 141, coords.outputs[0], noise_dimensions="3D")
        noise.inputs["Scale"].default_value = 1.0
        noise.inputs["Detail"].default_value = 2.15
        noise.inputs["Distortion"].default_value = 0.241
        value = node(nt, "ValToRGB", -820, 145, noise.outputs[0]).color_ramp
        value.interpolation = "EASE"
        for i, (where, color) in enumerate(ramp):
            e = value.elements[i] if i < 2 else value.elements.new(where)
            e.position = where
            e.color = (*color, 1.0)
        pigment = next(n for n in nt.nodes if n.type == "VALTORGB")
        mixed = node(nt, "MixRGB", -225, 266, 1.0, tint, pigment.outputs[0], blend_type="MULTIPLY")
        nt.links.new(mixed.outputs[0], shader.inputs["Base Color"])
        nt.links.new(shader.outputs[0], out.inputs[0])
        return mat

    treatments = {
        CANOPY: mottled(
            "Coast | painted leaves",
            (9.0, 9.0, 17.0),
            [
                (0.38, (0.39, 0.58, 0.71)),
                (0.44, (0.69, 0.74, 0.83)),
                (0.49, (0.78, 0.89, 0.92)),
                (0.518, (1.16, 1.17, 1.04)),
                (0.606, (1.17, 1.24, 1.03)),
                (0.644, (1.93, 1.55, 1.13)),
            ],
        ),
        PAVING: mottled(
            "Coast | asphalt", (31.0, 31.0, 23.0), [(0.286, (0.64, 0.68, 0.78)), (0.727, (1.18, 1.14, 1.13))]
        ),
    }
    for p in parts.values():
        for surface, material in treatments.items():
            if surface not in p.flags:
                continue
            me = p.obj.data
            slot = len(me.materials)
            me.materials.append(material)
            for f in me.polygons:
                if p.flags[f.vertices[0]] == surface:
                    f.material_index = slot


def panorama():
    # Non-shadowing sky hemisphere. The ocean extends to meet the horizon.
    m = bpy.data.materials.new("Summer sky | camera background")
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, "OutputMaterial", 240, 220)
    art = bpy.data.images.load(str(Path("studio/art/komorebi.png").resolve()))
    image = node(nt, "TexImage", -550, 340, image=art, extension="EXTEND").outputs[0]
    sky = node(nt, "Emission", -43, 260, image, 2.06)
    nt.links.new(sky.outputs[0], out.inputs[0])
    pts = []
    uv = []
    for j in range(18):
        t = j / 17
        el = -0.05 + t * (pi / 2 + 0.047)
        for i in range(129):
            a = (i / 128 - 0.5) * tau
            pts.append((-sin(a) * 164 * cos(el), -cos(a) * 164 * cos(el), 164 * sin(el) - 0.3))
            u = 0.5 + a / pi
            if u > 1:
                u = 2 - u
            if u < 0:
                u = -u
            uv.append((u, min(max(0, (el + 0.018) / 1.126), 1)))
    faces = []
    for i in range(128):
        for j in range(17):
            a = 129 * j + i
            faces.append((a, a + 1, a + 130, a + 129))
    me = bpy.data.meshes.new("Sky")
    me.from_pydata(pts, [], faces)
    layer = me.uv_layers.new(name="Horizon")
    for f in me.loops:
        layer.data[f.index].uv = uv[f.vertex_index]
    me.materials.append(m)
    ob = bpy.data.objects.new("Sky | camera only", me)
    ob.visible_shadow = ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = False
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.mesh.primitive_plane_add(size=350, location=(0, 0, -2.28))
    sea = bpy.context.object
    sea.name = "Water | Cycles"
    sea_mat = bpy.data.materials.new("Water | swell")
    nt = sea_mat.node_tree
    bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bs.inputs["Metallic"].default_value = 0.33
    bs.inputs["Roughness"].default_value = 0.17
    bs.inputs["Base Color"].default_value = (*rgb("417b98"), 1)
    p = node(nt, "NewGeometry", -1290, 400).outputs["Position"]
    q = node(nt, "VectorMath", -1040, 410, p, (0.44, 3.0, 1.0), operation="MULTIPLY").outputs[0]
    n = node(nt, "TexNoise", -820, 410, q)
    n.inputs["Scale"].default_value = 3.0
    bump = node(nt, "Bump", -486, 214)
    bump.inputs["Strength"].default_value = 0.37
    bump.inputs["Distance"].default_value = 0.033
    nt.links.new(n.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], bs.inputs["Normal"])
    sea.data.materials.append(sea_mat)
    bpy.ops.file.pack_all()


def bake_occlusion():
    """Pack a short-range contact term in V. No per-eye screen effects in VR."""

    from mathutils.bvhtree import BVHTree

    bpy.context.view_layer.update()
    vs, fs = [], []
    # The bicycle is also seen from arm's length in video calls. Keep the
    # rest of the vegetation and the far shore out of the indoor bake.
    nearby = [
        p
        for p in parts.values()
        if p.verts and (p.collection[:2] not in ("06", "07") or p.name == "Garden | Bicycle")
    ]
    for part in nearby:
        fs.extend([tuple(i + len(vs) for i in f) for f in part.faces])
        vs.extend(part.obj.matrix_world @ vertex.co for vertex in part.obj.data.vertices)
    tree = BVHTree.FromPolygons(vs, fs)
    samples = []
    for i in range(19):
        z = (i + 0.5) / 19
        r = sqrt(1 - z * z)
        samples.append(V((r * cos(2.4 * i), r * sin(2.4 * i), z)))
    for p in nearby:
        me = p.obj.data
        world = p.obj.matrix_world
        rotation = world.to_3x3()
        values = {}
        for face in me.polygons:
            if p.flags[face.vertices[0]] >= 10:
                continue
            if face.area < 0.000015:
                continue
            normal = face.normal
            for i in face.loop_indices:
                l = me.loops[i]
                vertex = me.vertices[l.vertex_index]
                n = rotation @ (vertex.normal if face.use_smooth else normal)
                a = world @ vertex.co + n * 0.012
                a = a.lerp(world @ face.center, 0.066)
                key = tuple(round(v * 23) for v in a) + tuple(round(t * 2) for t in n)
                if key not in values:
                    hits = 0
                    for d in samples:
                        direction = d if d.dot(n) > 0 else -d
                        dist = tree.ray_cast(a, direction, 0.52)[3]
                        if dist is not None:
                            hits += 1 - dist / 0.52
                    values[key] = min(0.71, hits / len(samples) * 0.94)
                me.uv_layers.active.data[i].uv.y = values[key]
