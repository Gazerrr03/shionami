"""Close-up grade for the character under the low west light.

The colour comes from Tint on the original mesh. A two-step key keeps a
readable shadow at anime scale, and a weaker diffuse base lets the warm
parquet and blue sofa light the character. Each band is an editable ramp.
"""

from shading import node


def ramp(nt, name, source, x, y, stops):
    control = node(nt, "ValToRGB", x, y, source, label=name)
    colours = control.color_ramp
    colours.interpolation = "EASE"
    colours.elements.remove(colours.elements[1])
    for i, (pos, value) in enumerate(stops):
        entry = colours.elements.new(pos) if i else colours.elements[0]
        entry.position = pos
        entry.color = (*value, 1)
    return control.outputs[0]


def material(template, name, colours, edge):
    mat = template.copy()
    mat.name = "DeepSeek | " + name
    nt = mat.node_tree
    nt.nodes.clear()
    output = node(nt, "OutputMaterial", 710, 351)
    base = node(nt, "BsdfPrincipled", 351, 351)
    base.inputs["Roughness"].default_value = 0.79
    base.inputs["Specular IOR Level"].default_value = 0.071
    geo = node(nt, "NewGeometry", -1480, 290)
    pigment = node(nt, "VertexColor", -724, 629, layer_name="Tint")
    normal = geo.outputs["Normal"]
    dot = node(
        nt, "VectorMath", -1239, 351, normal, (0.282, -0.808, 0.517), operation="DOT_PRODUCT", label="Window key"
    )
    step = node(nt, "Math", -1007, 354, dot.outputs["Value"], 0.5, 0.5, operation="MULTIPLY_ADD")
    palette = ramp(nt, "Light and shade", step.outputs[0], -726, 362, colours)
    facing = node(nt, "VectorMath", -1237, 66, normal, geo.outputs["Incoming"], operation="DOT_PRODUCT")
    cosine = node(nt, "Math", -1007, 46, facing.outputs["Value"], operation="ABSOLUTE")
    ink = ramp(nt, "Edge weight", cosine.outputs[0], -726, 33, edge)
    first = node(nt, "MixRGB", -387, 352, 1.0, pigment.outputs[0], palette, blend_type="MULTIPLY")
    finish = node(nt, "MixRGB", -167, 354, 1.0, first.outputs[0], ink, blend_type="MULTIPLY")
    bounce = node(
        nt,
        "VectorMath",
        52,
        349,
        finish.outputs[0],
        (0.47, 0.47, 0.47),
        operation="MULTIPLY",
        label="Indirect colour",
    )
    nt.links.new(bounce.outputs[0], base.inputs["Base Color"])
    nt.links.new(finish.outputs[0], base.inputs["Emission Color"])
    light = node(nt, "LightPath", 49, 39)
    nt.links.new(light.outputs["Is Camera Ray"], base.inputs["Emission Strength"])
    nt.links.new(base.outputs[0], output.inputs[0])
    return mat


def grade(cast):
    original = cast.all_objects["Crown"].data.materials[0]
    edge = [(0.041, (0.215, 0.161, 0.247)), (0.126, (0.707, 0.594, 0.698)), (0.291, (1, 1, 1))]
    knit = material(
        original,
        "Knit and accessories",
        [
            (0.3, (0.532, 0.46, 0.647)),
            (0.416, (0.695, 0.635, 0.797)),
            (0.52, (0.91, 0.834, 0.847)),
            (0.863, (1.09, 1.016, 0.998)),
        ],
        edge,
    )
    skin = material(
        original,
        "Apricot",
        [
            (0.173, (0.888, 0.538, 0.557)),
            (0.275, (0.953, 0.627, 0.672)),
            (0.43, (1.04, 0.84, 0.787)),
            (0.879, (1.086, 0.946, 0.928)),
        ],
        [(0.021, (0.542, 0.372, 0.426)), (0.122, (0.917, 0.76, 0.783)), (0.239, (1, 1, 1))],
    )
    hand = material(
        original,
        "Fingertips",
        [
            (0.18, (0.808, 0.38, 0.46)),
            (0.377, (0.927, 0.562, 0.61)),
            (0.449, (1.02, 0.822, 0.841)),
            (0.93, (1.068, 0.974, 0.928)),
        ],
        [(0.04, (0.505, 0.225, 0.256)), (0.199, (0.877, 0.634, 0.735)), (0.43, (1, 1, 1))],
    )
    hair = material(
        original,
        "Indigo",
        [
            (0.206, (0.415, 0.348, 0.549)),
            (0.439, (0.628, 0.556, 0.719)),
            (0.509, (1.217, 1.163, 1.182)),
            (0.873, (1.374, 1.39, 1.464)),
        ],
        edge,
    )
    for obj in cast.all_objects:
        if obj.type != "MESH":
            continue
        if obj.name.startswith(("Brow", "Liner", "Iris", "Lids", "Voice")):
            continue
        if obj.name in ("Contour", "Neck"):
            paint = skin
        elif obj.name.startswith("Hand"):
            paint = hand
        elif obj.name.startswith(("Crown", "Fringe", "Tress")):
            paint = hair
        else:
            paint = knit
        obj.data.materials[0] = paint
