"""Blender 后台运行。-- block 试拼，-- final 发布细化几何与场景。"""
import json
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import PARTS, PROJECT, ROOT, kit, name, sockets
from district import COLORS, BASE, EXTRA, sculpt
from signs import SPLIT, face_uv
from trim_uv import strip
from corners import CORNERS

CACHE = PROJECT/"Saved/CityWork"
FINAL = "final" in sys.argv
OUT = ROOT if FINAL else CACHE
STAGE = "detail" if FINAL else "block"


class Shape:
    """按厘米绘制闭合截面。轮廓逐点对应，空心截面不填孔。"""
    def __init__(self):
        self.points = []
        self.faces = []
        self.colors = []
        self.tint = BASE

    def loft(self, axis, rows, loop=False):
        n = len(rows[0][1])
        start = len(self.points)
        for offset, ring in rows:
            assert len(ring) == n
            for a, b in ring:
                p = [a, b]
                p.insert(axis, offset)
                self.points.append(tuple(c/100 for c in p))
        for j in range(len(rows) if loop else len(rows)-1):
            s, t = start+j*n, start+((j+1) % len(rows))*n
            for i in range(n):
                k = (i+1) % n
                self.faces.append((s+i, s+k, t+k, t+i))
        if not loop:
            self.faces.extend([tuple(reversed(range(start, start+n))),
                               tuple(range(len(self.points)-n, len(self.points)))])
        self.colors.extend([self.tint]*(len(self.faces)-len(self.colors)))

    def prism(self, axis, a, b, coords):
        self.loft(axis, [(a, coords), (b, coords)])

    def box(self, x, y, z, w, d, h):
        self.prism(2, z, z+h, rect(x, y, w, d))


def rect(x, y, w, d):
    return [(x+i*w/2, y+j*d/2) for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))]


def structure(k, m):
    w, d, h = PARTS[k][1]
    if k == "portal":
        m.prism(1, -12, 12, [(-120,0), (-100,0), (-100,240), (100,240),
                             (100,0), (120,0), (120,260), (-120,260)])
    elif k == "window":
        frame = rect(0,110,300,220)
        hole = rect(0,110,284,204)
        m.loft(1, [(-8,frame), (8,frame), (8,hole), (-8,hole)], True)
        for x in (-48, 48):
            m.box(x, 0, 8, 6, 14, 204)
    elif k == "screen":
        outer = rect(0,50,100,100)
        inner = rect(0,50,70,70)
        m.loft(1, [(-10,outer), (10,outer), (10,inner), (-10,inner)], True)
    elif k == "stair":
        points = [(-330,0), (330,0), (330,400)]
        for i in reversed(range(22)):
            points.append((-330+i*30,(i+1)*400/22))
            if i:
                points.append((-330+i*30,i*400/22))
        m.prism(1, -100, 100, points)
    elif k == "corner":
        m.prism(2, 0, 400, [(-24,-24),(24,-24),(24,24),(12,24),(12,-12),(-24,-12)])
    elif k == "seat":
        m.prism(1,-28,28,[(-100,46),(100,46),(100,0),(80,0),(80,32),(-80,32),(-80,0),(-100,0)])
    elif k == "pot":
        outer, inner = rect(0,0,100,100), rect(0,0,80,80)
        m.loft(2, [(0,outer),(74,outer),(74,inner),(14,inner)])
    else:
        m.box(0, 0, 0, w, d, h)


def create(key, material):
    print("MESH",key,flush=True)
    s = Shape()
    s.tint = COLORS.get(key, BASE)
    if key == "hood":
        m = s
        m.prism(0,-160,160,[(-72,41),(-72,46),(72,46),(72,41)])
        m.box(0,-71,22,320,2,19)
        for x in (-110,110):
            m.prism(0,x-4,x+4,[(72,0),(62,0),(-46,36),(-51,41),(72,41)])
    elif key in SPLIT:
        s.box(0,0,0,*PARTS[key][1])
    elif key in EXTRA:
        sculpt(key,s)
    elif FINAL:
        from detail import refine
        if not refine(key, s, rect):
            structure(key, s)
    else:
        structure(key, s)
    mesh = bpy.data.meshes.new(name(key))
    mesh.from_pydata(s.points, [], s.faces)
    assert not mesh.validate(), key
    palette = list(dict.fromkeys(s.colors))
    for f, tint in zip(mesh.polygons, s.colors):
        f.material_index = palette.index(tint)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if FINAL and key not in EXTRA and key not in SPLIT and key not in ("core", "screen", "window"):
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle() > 0.55],
                        offset=0.0025 if key not in ("seat", "pot") else 0.006, segments=2,
                        affect="EDGES", clamp_overlap=True)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=list(bm.edges))
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()
    bad = sum(not e.is_manifold or not e.is_contiguous for e in bm.edges)
    assert not bad and bm.calc_volume(signed=True)>0, (key, bad)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.uv_layers.new(name="Surface")
    mesh.color_attributes.new(name="City", type="BYTE_COLOR", domain="CORNER")
    colors = mesh.color_attributes["City"]
    uv = mesh.uv_layers["Surface"]
    bands = set()
    for face in mesh.polygons:
        axis = max(range(3), key=lambda a: abs(face.normal[a]))
        verts = [mesh.vertices[v].co for v in face.vertices]
        trim = strip(key, face.normal, verts) if key not in SPLIT else None
        sign_uv=face_uv(key,verts,face.normal,*PARTS[key][1]) if key in SPLIT else None
        if trim:
            bands.add(trim[0])
        for j,loop in enumerate(face.loop_indices):
            x,y,z = mesh.vertices[mesh.loops[loop].vertex_index].co
            if key in SPLIT:
                uv.data[loop].uv = sign_uv[j]
            elif trim:
                uv.data[loop].uv = trim[1][j]
            else:
                uv.data[loop].uv = ((y if axis == 0 else x)/4, (y if axis == 2 else z)/4)
            tint = palette[face.material_index]
            colors.data[loop].color = (*tint[:3],1) if trim else tint
        face.material_index = 0
    mesh.materials.append(material)
    mesh.calc_loop_triangles()
    assert len(mesh.loop_triangles) <= 5000, key
    for t in mesh.loop_triangles:
        assert t.area > 1e-11, (key, t.area, [tuple(mesh.vertices[v].co) for v in t.vertices])
    mesh.calc_tangents()
    obj = bpy.data.objects.new(name(key), mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    w,d,h = PARTS[key][1]
    error = max(abs(p[i]*100-target) for p, targets in [(obj.bound_box[0], (-w/2,-d/2,0)),
                                                       (obj.bound_box[6], (w/2,d/2,h))]
                for i,target in enumerate(targets))
    assert error < .1, (key, error)
    obj.asset_mark()
    return obj, dict(mesh=obj.name, sizeCm=[w,d,h], triangles=len(mesh.loop_triangles), invalidEdges=bad,
                     boundsErrorCm=round(error, 6), slots=[material.name], collision=PARTS[key][2],
                     palette=palette, trimBands=sorted(bands),
                     trimPlan="RGBA" if key in SPLIT else PARTS[key][3], sockets=sockets(key))


def camera(scene, eye, target, ortho=0):
    c = scene.camera
    c.data.type = "ORTHO" if ortho else "PERSP"
    c.data.ortho_scale = ortho or 1
    c.location = eye
    c.rotation_euler = (Vector(target)-c.location).to_track_quat("-Z","Y").to_euler()
    bpy.context.view_layer.update()


def review(scene):
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "SINGLE"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.display.shading.show_shadows = True
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = 760, 512
    for label, eye, target, span in [
            ("front",(0,-20,4.2),(0,0,4.2),14.5),
            ("side",(20,3.5,4.2),(0,3.5,4.2),15.5),
            ("angle",(-15,-22,10),(0,3,3.8),0),
            ("low",(6,-14,1.6),(0,0,3.6),0)]:
        camera(scene, eye, target, span)
        scene.render.filepath = str(CACHE/f"{STAGE}-{label}.png")
        bpy.ops.render.render(write_still=True)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    if FINAL:
        (ROOT/"FBX").mkdir(exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    if FINAL:
        from finish import concrete, signage
        mat = concrete(ROOT)
        signs = signage(ROOT)
    else:
        mat = bpy.data.materials.new("Block")
    library = bpy.data.collections.new("01 · Components")
    scene.collection.children.link(library)
    rows = {}
    meshes = {}
    for i,key in enumerate(k for k in PARTS if k not in CORNERS):
        obj, rows[key] = create(key, signs if FINAL and key in SPLIT else mat)
        meshes[key] = obj.data
        library.objects.link(obj)
        scene.collection.objects.unlink(obj)
        obj.location = ((i%4-1.5)*7, 22+(i//4)*6, 0)
    library.hide_render = True
    library.hide_viewport = True
    groups = {}
    for title in ("arcade","junction","alley"):
        assembly = bpy.data.collections.new(title)
        groups[title] = assembly
        scene.collection.children.link(assembly)
        pieces = kit()[title][1]
        for p in pieces:
            obj = bpy.data.objects.new(title+"/"+p["tag"], meshes[p["key"]])
            obj.location = [c/100 for c in p["pos"]]
            obj.rotation_euler.z = math.radians(p["yaw"])
            obj.scale = [v/n for v,n in zip(p["size"], PARTS[p["key"]][1])]
            assembly.objects.link(obj)
        assembly.hide_render = assembly.hide_viewport = title!="arcade"
    data = bpy.data.cameras.new("Review")
    scene.camera = bpy.data.objects.new("Review", data)
    scene.collection.objects.link(scene.camera)
    scene.camera.data.lens = 44
    bpy.context.view_layer.update()
    (OUT/"source.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
    review(scene)
    if FINAL:
        from finish import beauty
        beauty(scene, camera, CACHE, groups)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/("City.blend" if FINAL else "Block.blend")))
    print("RESULT", json.dumps(dict(modules=len(rows), placements={k:len(g.objects) for k,g in groups.items()},
                                    triangles=sum(r["triangles"] for r in rows.values()))))


if __name__ == "__main__":
    main()
