"""城市街廊的厘米尺寸、接口与装配。Blender 试拼和 UE 发布共用此文件。"""
import json
from pathlib import Path
from district import EXTRA
from blocks import district
from corners import CORNERS, arc_sockets, repeat_corner

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parents[1]
DEST = "/Game/AI_layout/City"
# 中文用途、实际尺寸、碰撞、预留 Trim 区。固定轮廓一律不挤压。
PARTS = {
    **CORNERS,
    **EXTRA,
    "core": ("预制墙芯", (400, 30, 400), True, "-"),
    "portal": ("双层门套", (240, 24, 260), False, "T04"),
    "window": ("通透窗框", (300, 16, 220), False, "T04/T07"),
    "sill": ("滴水窗台", (320, 32, 14), False, "T05/T09"),
    "hood": ("条纹雨棚", (320, 144, 46), False, "RGBA"),
    "sign": ("咖啡店牌", (220, 12, 54), False, "RGBA"),
    "band": ("层间腰线", (400, 20, 30), False, "T03"),
    "coping": ("女儿墙压顶", (400, 50, 24), False, "T03"),
    "fin": ("竖向遮阳板", (12, 52, 220), False, "T07"),
    "screen": ("透空花格", (100, 20, 100), False, "T07"),
    "corner": ("阳角护边", (48, 48, 400), False, "T04/T09"),
    "walk": ("分缝铺装", (400, 300, 16), True, "T08"),
    "kerb": ("圆边路缘", (200, 30, 20), True, "T02"),
    "seat": ("桥式长凳", (200, 56, 46), True, "T06"),
    "pot": ("空种植池", (100, 100, 74), True, "T02/T06"),
    "post": ("车止石", (32, 32, 82), True, "T09"),
    "stair": ("单跑直梯", (660, 200, 400), True, "T08"),
}


def name(key):
    return "SM_City_" + key.title()


def sockets(key):
    if key in CORNERS:
        return arc_sockets(key)
    w, d, h = PARTS[key][1]
    if key == "round":
        return {"side": ([-180,200,0],[0,1,0]), "front": ([200,-180,0],[1,0,0])}
    if key in ("road","cross"):
        return {"east": ([200,0,0],[1,0,0]),"west": ([-200,0,0],[-1,0,0]),
                "north": ([0,200,0],[0,1,0]),"south": ([0,-200,0],[0,-1,0])}
    if key == "stair":
        return {"start": ([-w/2, 0, 0], [-1, 0, 0]), "end": ([w/2, 0, h], [1, 0, 0])}
    if key == "corner":
        return {"west": ([-24, -18, 0], [-1, 0, 0]), "north": ([18, 24, 0], [0, 1, 0])}
    if key in ("core","screen","walk","kerb","band","coping","gold","ribbon","retail",
               "shutter","wire","rail","tactile"):
        return {"left": ([-w/2, 0, 0], [-1, 0, 0]), "right": ([w/2, 0, 0], [1, 0, 0]),
                "top": ([0, 0, h], [0, 0, 1]), "base": ([0, 0, 0], [0, 0, -1])}
    if key in ("pot", "post", "seat","tree","pole","light","lane","far","bush","lantern"):
        return {"base": ([0, 0, 0], [0, 0, -1])}
    return {"mount": ([0, d/2, 0], [0, 1, 0])}


def kit():
    recipes = {}

    def recipe(key, title):
        pieces = []
        recipes[key] = (title, pieces)
        return pieces

    def add(items, tag, key, x=0, y=0, z=0, yaw=0, size=None):
        assert not size or key in ("core","road")
        items.append(dict(tag=tag, key=key, pos=[x, y, z], yaw=yaw, size=list(size or PARTS[key][1])))

    def place(items, tag, key, x=0, y=0, z=0):
        for p in recipes[key][1]:
            a, b, c = p["pos"]
            items.append(dict(p, tag=tag+"/"+p["tag"], pos=[a+x, b+y, c+z]))

    def wall(items, tag, x, y, z, width, depth, height, yaw=0):
        add(items, tag, "core", x, y, z, yaw, (width, depth, height))

    for k, (title, _, _, _) in PARTS.items():
        add(recipe(k, title), k, k)
    for k, title in [("entry", "住宅入口"), ("display", "商铺橱窗"), ("office", "办公遮阳窗")]:
        row = recipe(k, title+" · 4 m")
        door = k == "entry"
        gap = 200 if door else 300
        for side in (-1, 1):
            wall(row, "west" if side < 0 else "east", side*(400+gap)/4, 0, 0, (400-gap)/2, 30, 400)
        head = 240 if door else 310
        wall(row, "lintel", 0, 0, head, gap, 30, 400-head)
        if door:
            add(row, "surround", "portal", 0, -27)
            add(row, "awning", "hood", 0, -87, 264)
            add(row, "fascia", "sign", 0, -21, 314)
        else:
            wall(row, "apron", 0, 0, 0, 300, 30, 90)
            add(row, "reveal", "window", 0, 0, 90)
            add(row, "ledge", "sill", 0, -31, 76)
            if k == "office":
                for i in range(-3, 4):
                    add(row, f"blade{i+3}", "fin", i*48, -34, 90)
        add(row, "belt", "band", 0, -25, 370)

    turn = recipe("return", "右转外墙 · 90°")
    add(turn, "front", "core", -200)
    wall(turn, "return", -15, 215, 0, 400, 30, 400, 90)
    add(turn, "edge", "corner", -12, -3)
    shop = recipe("shop", "临街商铺 · 12 m")
    office = recipe("upper", "办公标准层 · 12 m")
    for i in range(3):
        x = 400*(i-1)
        place(shop, f"bay{i}", "entry" if i == 1 else "display", x)
        place(office, f"bay{i}", "office", x)
    street = recipe("street", "铺装与街具 · 12 m")
    for i in range(3):
        add(street, f"paving{i}", "walk", (i-1)*400, -165, -16)
    for i in range(6):
        add(street, f"kerb{i}", "kerb", i*200-500, -330, -20)
    add(street, "bench", "seat", -340, -230)
    add(street, "planter", "pot", 455, -245)
    for i, x in enumerate((-540, -155, 155, 310)):
        add(street, f"post{i}", "post", x, -285)

    block = recipe("arcade", "街廊 · 两层商铺与街具")
    place(block, "retail", "shop")
    place(block, "work", "upper", z=400)
    place(block, "street", "street")
    add(block, "shrub", "bush", 455,-245,74)
    # 内净 1140 × 970。前后墙贯通，左右墙各扣两端的半墙厚。
    for f in range(2):
        tail = f"floor{f}/"
        z = f*400
        for i in range(3):
            add(block, tail+f"back{i}", "core", 400*(i-1), 1000, z)
        for side, label in [(-1, "left"), (1, "right")]:
            x = 585*side
            wall(block, tail+label+"-rear", x, 700, z, 570, 30, 400, 90)
            wall(block, tail+label+"-low", x, 215, z, 400, 30, 90, 90)
            wall(block, tail+label+"-high", x, 215, z+290, 400, 30, 110, 90)
            for i in range(4):
                for j in range(2):
                    add(block, tail+label+f"-lattice{i}{j}", "screen", x, 65+100*i, z+90+100*j, 90)
    wall(block, "base", 0, 500, -20, 1200, 1030, 20)
    wall(block, "deck/body", -120, 500, 375, 900, 970, 25)
    wall(block, "deck/front", 450, 97.5, 375, 240, 165, 25)
    wall(block, "deck/landing", 450, 912.5, 375, 240, 145, 25)
    add(block, "flight", "stair", 450, 510, 0, 90)
    wall(block, "rail", 320, 510, 400, 660, 20, 105, 90)
    wall(block, "roof", 0, 500, 800, 1200, 1030, 24)
    for i in range(3):
        add(block, f"cap{i}", "coping", 400*(i-1), 0, 824)
    district(recipe,add,wall)
    repeat_corner(recipe,add)
    return recipes


def publish():
    ue = json.loads((ROOT/"ue.json").read_text(encoding="utf-8"))
    folder = PROJECT/"Content/LevelControl/BuildLibrary/city"
    folder.mkdir(parents=True, exist_ok=True)
    for key, (title, parts) in kit().items():
        design = dict(schemaVersion=1, entryType="module" if key in PARTS else "assembly",
                      title="城市 · "+title, components=[])
        if key in PARTS:
            design["sockets"] = {k: dict(positionCm=p, normal=n) for k, (p, n) in sockets(key).items()}
        for p in parts:
            ref = ue[p["key"]]
            pos = p["pos"]
            component = dict(id=f"library/city/{key}/"+p["tag"], kind="asset_mesh",
                             assetPath=ref["assetPath"], sourceSizeCm=ref["sourceSizeCm"],
                             sourceOriginCm=ref["sourceOriginCm"], sizeCm=p["size"], positionCm=pos,
                             yawDegrees=p["yaw"], collision=PARTS[p["key"]][2])
            design["components"].append(component)
        (folder/(key+".json")).write_text(json.dumps(design, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")


if __name__ == "__main__":
    publish()
