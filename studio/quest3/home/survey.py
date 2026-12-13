"""Check a disposable copy of the editable source. Units are metres, Blender Z up."""
import json
from pathlib import Path

import bpy


def shells(obj):
    """Connected components keep local UV seams and material islands intact."""
    me = obj.data
    parent = list(range(len(me.vertices)))

    def root(v):
        while parent[v] != v:
            parent[v] = parent[parent[v]]
            v = parent[v]
        return v

    for edge in me.edges:
        i, j = edge.vertices
        parent[root(j)] = root(i)
    polys = {}
    for p in me.polygons:
        polys.setdefault(root(p.vertices[0]), []).append(p)
    for group in polys.values():
        vertices = sorted(set(i for poly in group for i in poly.vertices))
        points = [obj.matrix_world @ me.vertices[i].co for i in vertices]
        box = [tuple(round(f(c), 5) for f in (min, max)) for c in zip(*points)]
        slot = me.materials[group[0].material_index] if me.materials else None
        yield group, vertices, points, box, slot.name.removeprefix("KG_") if slot else "-"


def validate(source):
    qa = Path(source).resolve().parents[1] / "06_QA/几何与通行数据.json"
    expected = json.loads(qa.read_text())['mesh_audit']
    scene = bpy.context.scene
    counts = {}
    rows = {}
    for item in scene.objects:
        if item.type != "MESH":
            continue
        counts[item.name] = sum(len(f.vertices)-2 for f in item.data.polygons)
        rows[item.name] = [[mat, *xyz, len(group)] for group, _, _, xyz, mat in shells(item)]
    assert len(bpy.data.materials)==expected["materials"]
    assert len(counts)==expected['mesh_objects']+expected['collider_objects']
    assert sum(counts.values())==expected['render_triangles']+expected['collision_triangles']
    assert all(counts[k]==v["triangles"] for k,v in expected['by_object'].items())
    files = [{"image":m.name,"size":list(m.size),"packed":bool(m.packed_file)} for m in bpy.data.images if m.type=='IMAGE']
    output = dict(build=bpy.app.version_string,original="5.3.1",source_sha256=__import__("hashlib").sha256(Path(source).read_bytes()).hexdigest(),
                  triangles=counts, materials=len(bpy.data.materials), images=files,
                  status='Per-object triangle totals and material count agree with source. Not a shader or timeline equivalence check.')
    Path("output/quest3/home/source.json").write_text(json.dumps(output,indent=2,ensure_ascii=False))
    Path(".work/quest-v2/qa/shells.json").write_text(json.dumps(rows))
    print(sum(counts.values()),len(counts),len(files),"images",sum(1 for i in files if i["packed"]),"packed")
    for k,v in rows.items():print(k,len(v))


if __name__=="__main__":
    validate(bpy.data.filepath)
