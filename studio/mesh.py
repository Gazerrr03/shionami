"""A metre-based modelling kit for the house and character. Right-handed, Z up.
Mesh sections are editable objects in Blender, split only at moving pivots.
"""

import math
import random
from contextlib import contextmanager
from functools import lru_cache
from math import copysign, cos, pi, sin, tau

import bpy
from mathutils import Euler, Matrix, Vector

V = Vector
rng = random.Random(24)
choice, rr = rng.choice, rng.uniform
ORIGIN = V((0, 0, 0))
Z = V((0, 0, 1))
X = V((1, 0, 0))
Y = V((0, 1, 0))
# vertex tint / material flags are stored independently of face normals
FLAT, OAK, TEXTILE, CERAMIC, LIT, LEAF, IRON, PAPER, WALNUT = range(9)
# Surface 9 is sand. Values 10..25 are the sixteen record sleeves.
CANOPY, PAVING, WARM_WINDOW = 26, 27, 28


@lru_cache(None)
def rgb(s):
    s = s.lstrip("#")

    def linear(n):
        return ((n + 0.055) / 1.055) ** 2.4 if n > 0.04045 else n / 12.92

    return tuple(linear(int(s[i : i + 2], 16) / 255.0) for i in (0, 2, 4))


def col(c):
    return rgb(c) if isinstance(c, str) else c


def tint(c, f):
    return tuple(min(v * f, 1) for v in col(c))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(col(a), col(b)))


def signed(x, p):
    return copysign(abs(x) ** p, x)


def norm(v):
    return V(v).normalized()


def lerp(a, b, t):
    return V(a).lerp(V(b), t)


class Part:
    def __init__(self, name, collection, pivot, parent):
        self.name, self.collection = name, collection
        self.pivot, self.parent = V(pivot), parent
        self.rotation = None
        self.verts, self.faces, self.smooth = [], [], []
        self.colors, self.flags, self.weights = [], [], []
        self.keys = {}
        self.obj = None

    def emit(self, vs, fs, c, flag, smooth=False):
        base = len(self.verts)
        self.verts.extend(matrix @ V(v) for v in vs)
        self.faces.extend(tuple(base + i for i in f) for f in fs)
        self.smooth.extend([smooth] * len(fs))
        self.colors.extend([col(c)] * len(vs) if not isinstance(c, list) else [col(k) for k in c])
        self.flags.extend([flag] * len(vs))
        return base

    def create(self, mat):
        group = bpy.data.collections.get(self.collection)
        if group is None:
            group = bpy.data.collections.new(self.collection)
            bpy.context.scene.collection.children.link(group)
        me = None
        if self.verts:
            me = bpy.data.meshes.new(self.name)
            me.from_pydata([v - self.pivot for v in self.verts], [], self.faces)
            me.polygons.foreach_set("use_smooth", self.smooth)
            me.materials.append(mat)
            me.update()
            color = me.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="POINT")
            color.data.foreach_set("color", [ch for c in self.colors for ch in (*c, 1.0)])
            uv = me.uv_layers.new(name="Surface")
            uv.data.foreach_set("uv", [n for loop in me.loops for n in (self.flags[loop.vertex_index] / 32, 0.0)])
        ob = bpy.data.objects.new(self.name, me)
        group.objects.link(ob)
        if self.parent:
            ob.parent = parts[self.parent].obj
            ob.location = self.pivot - parts[self.parent].pivot
        else:
            ob.location = self.pivot
        if self.rotation:
            ob.rotation_euler = self.rotation
        if self.keys:
            ob.shape_key_add(name="Basis")
            for name, changes in self.keys.items():
                key = ob.shape_key_add(name=name, from_mix=False)
                key.value = 0.0
                for index, co in changes.items():
                    key.data[index].co = V(co) - self.pivot
        self.obj = ob
        return ob


parts = {}
current = None
matrix = Matrix.Identity(4)


def section(name, collection="Interior", pivot=(0, 0, 0), parent=None):
    global current
    if name not in parts:
        parts[name] = Part(name, collection, pivot, parent)
    current = parts[name]
    return current


@contextmanager
def at(x=0, y=0, z=0, yaw=0, pitch=0, roll=0, scale=1):
    global matrix
    prev = matrix
    rotation = Euler((pitch, roll, yaw)).to_matrix().to_4x4()
    matrix = prev @ Matrix.Translation((x, y, z)) @ rotation @ Matrix.Scale(scale, 4)
    try:
        yield
    finally:
        matrix = prev


def mesh(vs, fs, c, flag=0, smooth=False):
    return current.emit(vs, fs, c, flag, smooth)


def grid(rows, c, flag=0, smooth=True, wrap=False, flip=False):
    w, h = len(rows[0]), len(rows)
    fs = []
    for j in range(h - 1):
        for i in range(w if wrap else w - 1):
            a = j * w + i
            b = j * w + (i + 1) % w
            f = (a, b, b + w, a + w)
            fs.append(f[::-1] if flip else f)
    return mesh([v for row in rows for v in row], fs, c, flag, smooth)


def quad(a, b, c, d, color, flag=0, step=None):
    if not step:
        return mesh((a, b, c, d), [(0, 1, 2, 3)], color, flag)
    n = max(1, math.ceil((V(a) - V(b)).length / step))
    m = max(1, math.ceil((V(a) - V(d)).length / step))
    return grid(
        [[lerp(lerp(a, b, i / n), lerp(d, c, i / n), j / m) for i in range(n + 1)] for j in range(m + 1)],
        color,
        flag,
        False,
    )


def box(x, y, z, w, d, h, c, flag=0, step=None):
    a, b, e = w / 2, d / 2, h / 2
    vs = [(x + i * a, y + j * b, z + k * e) for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
    fs = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (0, 4, 6, 2)]
    if step:
        for f in fs:
            quad(*(vs[i] for i in f), c, flag, step)
    else:
        return mesh(vs, fs, c, flag)


def beam(a, b, width, c, flag=0, depth=None):
    a, b = V(a), V(b)
    q = (b - a).to_track_quat("Z", "Y")
    center = (a + b) / 2
    with at(*center):
        global matrix
        matrix = matrix @ q.to_matrix().to_4x4()
        return box(0, 0, 0, width, depth or width, (b - a).length, c, flag)


def tube(a, b, r, c, flag=0, r2=None, n=10, cap=True):
    a, b = V(a), V(b)
    d = (b - a).normalized()
    if not d.length:
        return
    u = d.orthogonal().normalized()
    v = d.cross(u)
    ring = [u * cos(tau * i / n) + v * sin(tau * i / n) for i in range(n)]
    p = [a + k * r for k in ring]
    q = [b + k * (r if r2 is None else r2) for k in ring]
    start = grid([p, q], c, flag, True, True)
    if cap:
        mesh(p, [tuple(reversed(range(n)))], c, flag)
        mesh(q, [tuple(range(n))], c, flag)
    return start


def cyl(x, y, z, r, h, c, flag=0, **kwargs):
    return tube((x, y, z - h / 2), (x, y, z + h / 2), r, c, flag, **kwargs)


def stroke(path, r, c, flag=0, n=6):
    for a, b in zip(path, path[1:]):
        tube(a, b, r, c, flag, n=n, cap=False)


def profile(x, y, levels, c, flag=0, n=16, power=1, cap=True, phase=0):
    rows = []
    for row in levels:
        z, w, d, *off = row
        dx, dy = (off + [0, 0])[:2]
        rows.append(
            [
                (
                    x + dx + w * signed(cos(tau * i / n + phase), power),
                    y + dy + d * signed(sin(tau * i / n + phase), power),
                    z,
                )
                for i in range(n)
            ]
        )
    base = grid(rows, c, flag, True, True)
    if cap:
        mesh(rows[0], [tuple(reversed(range(n)))], c[:n] if isinstance(c, list) else c, flag)
        mesh(rows[-1], [tuple(range(n))], c[-n:] if isinstance(c, list) else c, flag)
    return base


def ball(x, y, z, a, b, h, c, flag=0, n=12, m=8, power=1):
    levels = []
    for i in range(m + 1):
        u = pi * (i / m - 0.5) * 0.99
        levels.append((z + h * signed(sin(u), power), a * cos(u) ** power, b * cos(u) ** power))
    return profile(x, y, levels, c, flag, n, power)


def pillow(x, y, z, w, d, h, c, flag=TEXTILE, n=12):
    return ball(x, y, z, w / 2, d / 2, h / 2, c, flag, n=n, m=6, power=0.32)


def arc(center, a, b, r, c, flag=0, start=0, end=tau, steps=16, n=5):
    stroke(
        [
            V(center)
            + V(a) * cos(start + (end - start) * i / steps)
            + V(b) * sin(start + (end - start) * i / steps)
            for i in range(steps + 1)
        ],
        r,
        c,
        flag,
        n,
    )


def smooth_points(points, steps=5):
    p = [V(points[0])] + [V(x) for x in points] + [V(points[-1])]
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(steps):
            t = i / steps
            yield (
                2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t
            ) * 0.5
    yield p[-1]


def solid_paint():
    m = bpy.data.materials.new("Pigment + enamel")
    nt = m.node_tree
    shader = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tint = nt.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Tint"
    tint.location = (-720, 320)
    nt.links.new(tint.outputs[0], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.73
    shader.inputs["Specular IOR Level"].default_value = 0.21
    return m


def reset():
    global matrix, current
    bpy.ops.wm.read_factory_settings(use_empty=True)
    matrix = Matrix.Identity(4)
    parts.clear()
    current = None
    rng.seed(24)


def assemble(mat=None):
    mat = mat or solid_paint()
    for p in parts.values():
        p.create(mat)


def studio_view():
    """Open in the saved camera, in a fast vertex colour preview. F12 renders Cycles."""
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            v = area.spaces.active
            v.region_3d.view_perspective = "CAMERA"
            v.region_3d.view_camera_zoom = 10
            v.shading.type = "SOLID"
            v.shading.color_type = "VERTEX"
            v.overlay.show_overlays = False
            v.clip_start = 0.01
            v.clip_end = 500
            v.camera = bpy.context.scene.camera
    bpy.context.scene.render.filepath = "//../output/renders/"


def export(path, **options):
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_yup=True,
        export_animations=False,
        export_normals=True,
        export_extras=True,
        export_materials="EXPORT",
        **options,
    )
