"""离线检查拼装端口、楼板与通道、共享网格和单材质。--block 仅检查素模。"""
import itertools
import json
import math
from pathlib import Path
import sys

project = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(project/"ArtSource/City"), str(project/"Scripts/LevelControl")]
import kit
import live_layout as ll
import unified_layout as layout


def close(a, b):
    assert math.isclose(a, b, abs_tol=.1), (a,b)


def bounds(p):
    a,b,c = p["size"]
    if p["yaw"] % 180:
        a,b = b,a
    x,y,z = p["pos"]
    return (x-a/2, y-b/2, z), (x+a/2, y+b/2, z+c)


def test_fit():
    items = kit.kit()["arcade"][1]
    parts = {p["tag"]:p for p in items}
    assert len(parts) == len(items)
    for a,b in itertools.combinations(items, 2):
        (la, ha), (lb, hb) = bounds(a), bounds(b)
        overlap = [min(v,w)-max(s,t) for v,w,s,t in zip(ha,hb,la,lb)]
        assert min(overlap) <= .1, (a["tag"], b["tag"], overlap)
    for left, right in [("walk",400),("kerb",200),("band",400),("coping",400),("screen",100)]:
        sockets = kit.sockets(left)
        a, na = sockets["right"]
        b, nb = sockets["left"]
        assert na == [-v for v in nb]
        close(a[0]-b[0],right)
    for a, b in [("retail/bay0/east","retail/bay1/west"), ("retail/bay1/east","retail/bay2/west"),
                 ("street/paving0","street/paving1"), ("street/paving1","street/paving2")]:
        close(bounds(parts[a])[1][0],bounds(parts[b])[0][0])
    door = "retail/bay1/"
    close(bounds(parts[door+"east"])[0][0]-bounds(parts[door+"west"])[1][0],200)
    close(bounds(parts[door+"lintel"])[0][2],240)
    for tag in ("retail/bay0", "retail/bay2", "work/bay1"):
        lo,hi = bounds(parts[tag+"/reveal"])
        close(lo[2], bounds(parts[tag+"/apron"])[1][2])
        close(hi[2], bounds(parts[tag+"/lintel"])[0][2])
        close(hi[0], bounds(parts[tag+"/east"])[0][0])
        close(lo[0], bounds(parts[tag+"/west"])[1][0])
    flight = parts["flight"]
    lo, hi = bounds(flight)
    close(lo[1], bounds(parts["deck/front"])[1][1])
    close(hi[1], bounds(parts["deck/landing"])[0][1])
    close(hi[2], bounds(parts["deck/landing"])[1][2])
    assert lo[0] >= bounds(parts["deck/body"])[1][0] and hi[0] <= 570
    a,b,edge = kit.kit()["return"][1]
    close(bounds(a)[1][1], bounds(b)[0][1])
    close(bounds(a)[1][0], bounds(b)[1][0])
    close(edge["pos"][0]+12,bounds(a)[1][0])
    close(edge["pos"][1]-12,bounds(a)[0][1])
    return len(items)


def test_release():
    ue = json.loads((kit.ROOT/"ue.json").read_text(encoding="utf-8"))
    assert set(ue) == set(kit.PARTS)
    from signs import SPLIT
    source = json.loads((kit.ROOT/"source.json").read_text(encoding="utf-8"))
    assert {n for row in source.values() for n in row["trimBands"]} == set(range(1,10))
    assert set(source)==set(ue)
    assert all(r["invalidEdges"]==0 and r["boundsErrorCm"]<.1 for r in source.values())
    render=json.loads((kit.ROOT/"Validation/lod0.json").read_text(encoding="utf-8"))
    assert render["status"]=="PASS" and set(render["assets"])==set(ue)
    for key,sections in render["assets"].items():
        assert sum(s["triangles"] for s in sections)==source[key]["triangles"]
        assert len(sections)==len(ue[key]["slots"])
        assert all(s["minAreaUV"]>=1e-12 and not any(s[c] for c in
                   ("nonFinite","zeroAreaUV","degenerate")) for s in sections)
    assert all(x["maxErrorCm"] < .1 for x in json.loads((kit.ROOT/"joins.json").read_text()).values())
    assert json.loads((kit.ROOT/"bake.json").read_text())["inverted"] == 0
    for key,row in ue.items():
        for a,b in zip(row["sourceSizeCm"], kit.PARTS[key][1]):
            close(a,b)
        assert row["material"].endswith(".M_City_Signs" if key in SPLIT else ".MI_City_Surface")
        if key in ("arcshop","arcupper","flatshop","flatupper"):
            assert row["slots"][1].endswith(".M_City_Glass")
        assert row["errorCm"]<.1
        for path in [row["assetPath"], *row["slots"]]:
            assert (project/"Content"/(path[6:].split(".")[0]+".uasset")).is_file()
    entries = [e["key"] for e in layout.library_catalog() if e["key"].startswith("city/")]
    assert set(entries) == {"city/"+key for key in kit.kit()}
    for key in entries:
        d = layout.library_design(key, [123,456,30], "unit")
        scene, _ = layout.merge_design({"components":[]}, d)
        assert layout.merge_design(scene, d)[0] == scene
        assert not any(p["collidable"] for p in ll.compile_scene(d,preview=True,detail=True)["parts"])
        full = ll.compile_scene(d)["parts"]
        assert len(full) == len(d["components"])
        for p,c in zip(full,d["components"]):
            for axis, v in zip("xyz",c["positionCm"]):
                close(p["position"][axis],v)
            if not p["meshPath"].endswith((".SM_City_Core",".SM_City_Road")):
                for x in p["scale"].values():
                    close(x,1)
    base = layout.library_design("city/core")["components"][0]
    for n in (100, 500, 1000):
        data = [dict(base,id=f"load/{i}",positionCm=[400*i,0,0]) for i in range(n)]
        solid = ll.compile_scene({"components":data})["parts"]
        assert len(solid)==n and len({p["meshPath"] for p in solid})==1
    return len(entries)


if __name__ == "__main__":
    result = dict(placements=test_fit(), modules=len(kit.PARTS))
    if "--block" not in sys.argv:
        result["entries"] = test_release()
    print(json.dumps(dict(status="PASS", **result)))
