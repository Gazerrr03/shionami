"""生成可重放的街角样板和两个只读配方包。不会写入工作存档。"""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo

EXAMPLES = Path(__file__).resolve().parents[2]/"Examples"


def shop():
    parts = []

    def add(name, kind, pos, size, level=1, yaw=0, **props):
        parts.append(dict(id="shop/"+name, kind=kind, positionCm=pos, sizeCm=size, level=level, yawDegrees=yaw, **props))
    door = dict(id="entry", kind="door", centerCm=700, widthCm=200, heightCm=240, sillCm=0)
    window = dict(id="display", kind="window", centerCm=250, widthCm=300, heightCm=220, sillCm=90)
    add("front", "wall", [0, 0, 0], [1200, 30, 400], openings=[door, window])
    add("floor", "floor", [0, 600, -25], [1200, 1230, 25])
    add("stairs", "stairs", [365, 620, 0], [720, 220, 400], yaw=90, stepCount=22)
    for level in (1, 2):
        z = 400*(level-1)
        add(f"west-{level}", "wall", [-585, 600, z], [1170, 30, 400], level, 90,
            openings=[dict(window, centerCm=440, widthCm=580)])
        add(f"east-{level}", "wall", [585, 600, z], [1170, 30, 400], level, 90)
        add(f"back-{level}", "wall", [0, 1200, z], [1200, 30, 400], level)
    add("upper-front", "wall", [0, 0, 400], [1200, 30, 400], 2,
        openings=[dict(window, centerCm=330, widthCm=400), dict(window, id="office", centerCm=870, widthCm=400)])
    for name, x1, x2, y1, y2 in [("west", -570, 240, 15, 1185), ("east", 490, 570, 15, 1185),
                                 ("front", 240, 490, 15, 260), ("landing", 240, 490, 980, 1185)]:
        add("deck-"+name, "floor", [(x1+x2)/2, (y1+y2)/2, 375], [x2-x1, y2-y1, 25], 2)
    add("rail", "low_wall", [230, 620, 400], [720, 10, 100], 2, 90)
    add("roof", "floor", [0, 600, 800], [1200, 1230, 25], 3)
    return {"components": parts}


def package(key, title, entries, requires):
    manifest = dict(id=key, title=title, version="1.0.0", engine="5.9", protocol=1, requires=requires, files={})
    with ZipFile(EXAMPLES/(key+".zip"), "w") as archive:
        for name, label, components in entries:
            recipe = json.dumps(dict(title=label, components=[dict(c, id=f"library/{key}/{name}/{i}")
                                for i, c in enumerate(components)]), ensure_ascii=False).encode()
            path = "entries/"+name+".json"
            manifest["files"][path] = hashlib.sha256(recipe).hexdigest()
            archive.writestr(ZipInfo(path), recipe)
        archive.writestr(ZipInfo("manifest.json"), json.dumps(manifest, ensure_ascii=False).encode())


if __name__ == "__main__":
    design = shop()
    (EXAMPLES/"corner-shop.json").write_text(json.dumps(design, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    html = EXAMPLES.parent/"LiveLayout.html"
    source = html.read_text(encoding="utf-8")
    start = source.index(">", source.index('id="shop-data"'))+1
    end = source.index("</script>", start)
    if json.loads(source[start:end]) != design:
        html.write_text(source[:start]+json.dumps(design, ensure_ascii=False, indent=2)+source[end:], encoding="utf-8")
    package("modern-core", "现代城市基础库", [
        ("wall", "平直墙芯 · 4 m", [dict(kind="wall", positionCm=[0, 0, 0], sizeCm=[400, 30, 400])]),
        ("deck", "标准楼板", [dict(kind="floor", positionCm=[0, 0, -25], sizeCm=[400, 400, 25])]),
        ("stair", "直跑楼梯", [dict(design["components"][2], positionCm=[0, 0, 0])])], {})
    front = design["components"][0]
    package("modern-frontage", "现代临街立面", [
        ("shop", "街角商铺 · 门与橱窗", [front]),
        ("office", "办公立面 · 双窗", [dict(design["components"][9], positionCm=[0, 0, 0])]),
        ("home", "住宅入口", [dict(front, openings=[dict(front["openings"][0], widthCm=120, centerCm=600)])])],
        {"modern-core": "1.0.0"})
