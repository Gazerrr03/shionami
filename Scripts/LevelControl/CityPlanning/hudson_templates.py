"""Hudson 原尺装配。母件局部 +X 向右、+Y 朝街、+Z 向上，单位厘米。
这里只求可拼接的开间/层/进深组合，按地块选型与世界变换留给原生 PCG。
"""
from functools import lru_cache
import json
import math
from pathlib import Path


BAY = 400
LEVEL = 360
AXES = ("bookshop", "cafe", "limestone")


@lru_cache(maxsize=512)
def _turn(yaw):
    angle = math.radians(yaw)
    return math.cos(angle), math.sin(angle)


class _Assembly:
    """按网格真实枢轴装件。额外楼板和压顶单列，不能拉伸替代任何母件。"""

    def __init__(self, parts, style, floors, bays, depth, variant):
        self.parts = parts
        self.style = style
        self.floors, self.bays, self.depth = floors, bays, depth
        self.variant = variant
        self.components, self.caps = [], []
        self.boxes = []
        self.low = [math.inf] * 3
        self.high = [-math.inf] * 3
        self.width = bays * BAY
        self.span = depth * BAY
        self.top = floors * LEVEL

    def _include(self, center, size):
        lo = [v-d/2 for v, d in zip(center, size)]
        hi = [v+d/2 for v, d in zip(center, size)]
        self.boxes.append((lo, hi))
        for i, (v, d) in enumerate(zip(center, size)):
            self.low[i] = min(self.low[i], lo[i])
            self.high[i] = max(self.high[i], hi[i])

    def add(self, key, x, y=0, z=0, yaw=0):
        part = self.parts[key]
        c, s = _turn(yaw)
        u, v, w = part["sourceOriginCm"]
        dx, dy, dz = part["sourceSizeCm"]
        self._include([x+c*u-s*v, y+s*u+c*v, z+w],
                      [abs(c)*dx+abs(s)*dy, abs(s)*dx+abs(c)*dy, dz])
        self.components.append(dict(key=key, pivotCm=[x, y, z], yawDegrees=yaw))

    def slab(self, kind, x, y, z, width, depth, height):
        pivot = [x, y, z]
        size = [width, depth, height]
        self._include(pivot, size)
        self.caps.append(dict(kind=kind, pivotCm=pivot, sizeCm=size))

    def pack(self):
        name = f"{self.style}_{self.floors}f_{self.bays}x{self.depth}_{self.variant}"
        return dict(id=name, style=self.style, floors=self.floors, bays=self.bays, depthBays=self.depth,
                    boundsCm=[self.low, self.high], components=self.components, caps=self.caps)


def _escape(b):
    """只挂侧墙后两个开间。先避开侧墙字牌，再选需要外挑较小的一侧。"""
    if b.depth < 2:
        return
    back, front = -b.span, -b.span+2*BAY
    # 侧墙贴面相对主开间的距离。两开间书店为独立山墙，其他为砖墙或石墙。
    wall = b.width/2 + (36 if b.style == "bookshop" and b.depth == 2 else
                        30 if b.style == "limestone" else 20)
    # 下托臂最低点离地 303 cm，顶层栏杆距屋顶 207 cm，实测腰线、窗台及雨落管。
    obstacles = [(lo, hi) for lo, hi in b.boxes if lo[1] < front-.01 and hi[1] > back+.01
                 and lo[2] < b.top-200 and hi[2] > 300]
    lettering = [m for m in b.components if m["key"].startswith(("bookshop_letter_", "cafe_letter_"))
                 and back < m["pivotCm"][1] < front]
    preferred = 1 if (b.floors+b.bays+b.depth)%2 else -1
    def clearance(side):
        signed = any(m["pivotCm"][0]*side > 0 for m in lettering)
        outer = max([wall]+[hi[0] if side > 0 else -lo[0] for lo, hi in obstacles])
        return signed, round(outer, 3), side != preferred
    side = min((-1, 1), key=clearance)
    # 预留 2 cm，不把平台埋进外挑线脚。铁梯背面的壁座位于每个开间 40、360 cm 处。
    seat = clearance(side)[1]+2
    for tier in range(1, b.floors):
        for station in (40, 360, 440, 760):
            b.slab("trim", side*(seat+wall-1)/2, back+station, tier*LEVEL-22,
                   seat-wall+1, 14, 134)
    def hang(key, run, z):
        y = front-run if side > 0 else back+run
        b.add(key, side*seat, y, z, -90*side)
    hang("escape_landing_open_r_base", 0, 405)
    hang("escape_landing_open_l_base", BAY, 405)
    for level in range(1, b.floors-1):
        z = level*LEVEL + 45
        hang("escape_rise", BAY, z)
        hang("escape_landing_open_r", 0, z+LEVEL)


def _shop(b, x0, entrance, alt):
    """书店、餐馆和公寓门厅均使用带橱窗的完整首层单元。"""
    for i in range(b.bays):
        x = x0 + i*BAY
        door = i == entrance
        if b.style == "bookshop":
            if door:
                b.add("shop_portal", x)
                b.add("retail_door_leaf", x+106, -22, 0, -108)
                b.add("retail_door_inside", x+294, -22, 0, -72)
                if 0 < i < b.bays-1:
                    b.add("set_stacks", x)
                if not alt:
                    b.add("orn_urn", x+52, 76, 0, 5)
                    b.add("orn_urn", x+348, 76, 0, -4)
            else:
                key = ("shop_books_display1", "shop_books", "shop_books_display2")[(i+b.floors+alt)%3]
                b.add(key, x)
        elif b.style == "limestone":
            b.add(("spring_hall" if alt else "spring_atelier") if door else "spring_window", x)
        else:
            b.add("cafe_door" if door else "cafe_brasserie", x)
            b.add("cafe_buffet", x, -147 if door else 0)
            if door:
                for px in (42, 358):
                    b.add("cafe_herb", x+px, 62, 0, 19)
            else:
                b.add("cafe_terrace", x+200, 75)
                b.add("cafe_letter_003" if i < entrance else "cafe_letter_004", x+200, 4.63, 309)
    if b.style == "cafe":
        # 原件枢轴距雨篷双开间左端 400 cm，字牌也以同一组局部坐标定位。
        offset = x0 + (min(entrance,b.bays-2)-1)*BAY
        b.add("cafe_canopy", offset)
        b.add("cafe_letter_001", offset+622, 172.78, 233.2)
        b.add("cafe_letter_002", offset+1103, 172.78, 235.45)


def _street_props(b, x0, variant):
    if variant == 0:
        x = -x0-218
        b.add("orn_lampbase", x, 263)
        if b.style == "cafe":
            b.add("cafe_gooseneck", x, 263)
            b.add("cafe_letter_000", x+69, 266.6, 253.6)
        else:
            b.add("hd_standard", x, 263)
    elif variant == 1:
        b.add("orn_hydrant", x0+117, 249, 0, 72)


def _windows(b, x0, z, tier, trim, alt):
    """窗芯、玻璃与窗后衬板来自同一套接口，按高度替换拱券、山花和百叶。"""
    cafe = b.style == "cafe"
    stone = b.style == "limestone"
    if stone:
        name = ("tall", "temple", "arch")[(tier-1+alt)%3]
    for i in range(b.bays):
        x = x0+i*BAY
        variant = (i+tier+b.variant)%3
        if cafe:
            b.add("cafe_lift_core", x, 0, z)
            b.add("cafe_lift_fit", x, 0, z)
            b.add(f"cafe_shade_{(i+tier+b.variant)%4}", x, 0, z)
            if (i == 0 and tier == 1) or (i == b.bays-1 and tier == 2):
                b.add("cafe_fan", x+202, 0, z+58)
            continue
        base = ("spring_"+name) if stone else "hud_segment"
        b.add(base+"_core", x, 0, z)
        b.add(base+"_fit", x, 0, z)
        b.add((base+"_lining" if stone else "hud_lining_")+str(variant), x, 0, z)
        b.add("hd_apron" if tier == 1 else "hd_string", x, 0, z)
        if (not stone or name != "temple") and (variant == 1 or tier == b.floors-1):
            b.add("orn_keystone", x+200, 5.5, z+289)
    if not cafe:
        for axis in range(b.bays+1):
            if not trim and axis in (0, b.bays):
                continue
            x = x0+axis*BAY
            b.add("spring_drum" if stone and tier%2 else "hd_order", x, 0, z)
            b.add("orn_capital", x, 0, z+295)
            if tier > 1:
                b.add("hd_impost", x, 0, z)


def _back(b, x0, z):
    """后墙水平方向与临街面相反。"""
    for i in range(b.bays):
        x = x0+(i+1)*BAY
        if b.style == "cafe":
            keys = ("cafe_lift_core", "cafe_lift_fit", "cafe_shade_1") if z else ("cafe_party",)
        elif b.style == "limestone":
            keys = ("spring_flank_upper_core", "spring_rear_upper_fit") if z else (
                "spring_flank_base_core", "spring_rear_base_fit", "hd_yard_skirting")
        else:
            keys = ("hd_yard_window_core", "hd_yard_window_fit") if z else (
                "hd_yard_ground_core", "hd_yard_ground_fit", "hd_yard_skirting")
        for key in keys:
            b.add(key, x, -b.span, z, 180)


def _sides(b, x0, z, tier, trim):
    for side in (-1, 1):
        x = -x0*side
        if b.style=="bookshop" and b.depth==2 and trim:
            b.add(("set_gable_" if tier else "set_gable_base_")+("l" if side==-1 else "r"), x, 0, z)
            continue
        # 窄地块把侧墙内收，保留相邻端头的接触面。窗台外挑 21.6 cm，仍在预留范围内。
        outward = (30 if b.style == "limestone" else 20) if trim else -10
        for j in range(b.depth):
            y = -(j+(side == -1))*BAY
            if trim and b.style=="limestone":
                keys = ("spring_flank_upper_core", "spring_flank_upper_fit") if z else (
                    "spring_flank_base_core", "spring_flank_base_fit", "hd_yard_skirting")
            elif not z:
                keys = ("cafe_brasserie",) if trim and b.style=="cafe" and not j else ("cafe_party",)
            elif side == -1 and j > 0 and b.style == "cafe":
                keys = ("cafe_party",)
            else:
                keys = ("cafe_lift_core", "cafe_lift_fit", "cafe_shade_2")
            for key in keys:
                b.add(key, x+side*outward, y, z, -90*side)

def _finish(b, x0, trim):
    cafe = b.style == "cafe"
    stone = b.style == "limestone"
    suffix = [("l", x0), ("r", -x0)]
    if trim:
        for label, x in suffix:
            turn = 90 if label=="l" else -90
            if cafe:
                if b.floors==3:
                    b.add("cafe_corner" if label=="l" else "cafe_corner_r", x)
                    b.add("cafe_rainpipe", x-20 if turn>0 else x+20, 84-b.span, 0, turn)
            else:
                b.add("hd_jamb_"+label, x)
                if b.depth==2:
                    b.add("hd_drip_"+label,x,0,LEVEL)
                    b.add("stone_return_"+label,x,0,b.top)
                    for i in range(2,b.floors):
                        b.add("hd_return_"+label,x,0,LEVEL*i)
                    if not stone and b.floors==4:
                        for y in (-94,-714):
                            b.add("set_rainpipe_"+label, x, y)
                if stone and b.floors==5:
                    b.add("spring_rwp", x-30 if turn>0 else x+30, -88, 0, turn)
    # 外墙文字仅落在完整实墙段上。
    if not stone and not cafe and b.depth == 2 and trim and b.floors >= 4:
        for k,z in enumerate((1248,1116.5,881.5,776.5)):
            b.add(f"bookshop_letter_00{k}",x0-29.4,-400,z)
    if cafe and b.depth >= 3 and trim:
        for k,z in enumerate((753,616,479,385)):
            b.add(f"cafe_letter_00{k+5}",x0-19.5,-782,z)


def _roof(b, x0, trim, alt):
    """横向母件重复收檐，沿墙厚围合屋顶。16 米整楼板不进入小地块。"""
    cafe = b.style=="cafe"
    stone = b.style=="limestone"
    overhang = (30 if stone or not cafe else 20) if trim else 0
    edge = -x0+overhang
    for i in range(b.bays):
        x = x0+BAY*i
        b.add("stone_attic" if stone else "hd_attic",x,0,b.top)
        if cafe:
            b.add("cafe_frieze",x,0,b.top)
        if not alt:
            for offset in (18,382):
                b.add("orn_corbel",x+offset,9.95,b.top+15.9)
    # 楼板咬入两侧墙和后墙，临街面为落地窗留出退让。
    for floor in range(1, b.floors):
        b.slab("floor", 0,-b.span/2-27, floor*LEVEL-8, b.width+(4 if trim else -32), b.span-78,12)
    b.slab("roof", 0,-b.span/2,b.top+3,edge*2,b.span,10)
    b.slab("trim",0,14-b.span,b.top+56,edge*2,28,102)
    for side in (-1,1):
        b.slab("trim", side*(edge-13), -b.span/2+4, b.top+56,26,b.span-48,102)
    if cafe or alt:
        b.add("cafe_chimney",x0+100,-b.span+165,b.top+8)
    if cafe and not alt:
        b.add("cafe_chimney",-x0-272,-295,b.top+8)


def _commercial(parts,style,floors,bays,depth,variant):
    b = _Assembly(parts,style,floors,bays,depth,variant)
    alt, trim = variant%2, variant < 2
    x0 = -b.width/2
    entry = 1 if not alt else (0 if bays == 2 or style != "bookshop" else 1)
    _shop(b,x0,entry,alt)
    for tier in range(floors):
        z = tier*LEVEL
        _back(b,x0,z)
        _sides(b,x0,z,tier,trim)
        if tier:
            _windows(b,x0,z,tier,trim,alt)
    _finish(b,x0,trim)
    _roof(b,x0,trim,alt)
    # 窄边款和另一套门面不带外梯。PCG 按含梯组的完整包围选型，侧院不足时仍有同层数选择。
    if trim and not alt:
        _escape(b)
    _street_props(b, x0, variant)
    return b.pack()


def _civic(parts, width, depth, variant):
    """小型公共建筑。门券与入口整体落到地面，按 300 或 330 厘米进深连续拼接。"""
    b = _Assembly(parts, "library", 3, 3 if width == 1200 else 4, depth, variant+(2 if width==1544 else 0))
    side = 330 if width == 1200 and variant else 300
    half, d = width/2, depth*side
    rear = 330 if width == 1320 else 300
    # 门券、读书窗、桂冠翼和拱廊为三个独立的首层组合。
    if width==1544:
        b.add("hd_lib_wreath_w", -474,0,-80)
        b.add("hd_lib_wreath",474,0,-80)
        door, axes = 0, [-274,274]
    elif variant%2:
        b.add("hd_lib_portal",-274,0,-80)
        b.add("hd_lib_reading",-274,0,-80)
        door, axes = 274, [-548,0,548]
        for s in (-1,1):
            b.slab("trim",s*(548+half)/2,-40,359.35,half-548,80,718.7)
    else:
        door, axes = 0, [-274,274]
        for start in (-274-rear,274):
            b.add(f"hd_lib_arcade_{rear}",start)
            b.add(f"hd_lib_study_{rear}",start,0,496)
        for s in (-1,1):
            b.slab("trim",s*(274+rear+half)/2,-40,359.35,half-274-rear,80,718.7)
    b.add("hd_lib_portal",door,0,-80)
    b.add("hd_civic_fan",door,0,-80)
    b.add("hd_lib_pediment",door,0,250)
    b.add("hd_lib_eaglet",door,0,522)
    b.add("orn_eagle",door,5.5,570.7)
    for x in axes:
        b.add("hd_civic_shaft",x,88)
        b.add("orn_civiccapital",x,88,600.8)
    if not door and not variant%2:
        for s,key in ((-1,"orn_lion"),(1,"orn_lion_r")):
            b.add("hd_civic_plinth",s*(half-120),315)
            b.add(key,s*(half-120),315,119)
    for i in range(width//rear):
        x = (width//rear/2-i)*rear
        b.add(f"hd_lib_arcade_{rear}",x,-d,0,180)
        b.add(f"hd_lib_study_{rear}",x,-d,496,180)
    for s in (-1,1):
        for j in range(depth):
            y = -(j+(s==-1))*side
            b.add(f"hd_lib_arcade_{side}",s*half,y,0,-s*90)
            b.add(f"hd_lib_study_{side}",s*half,y,496,-s*90)
    # 内檐填至 8.7 米，退台布置顶层明窗及平顶。铭牌压入本层檐带。
    b.slab("trim",0,81-d/2,794.35,width+36,d+176,151.3)
    b.add("hd_lib_inscription",0,0,-80)
    for i in range(-3,4):
        b.add("hd_lib_dentil",160*i-11.625,178,-80)
    if width>1200:
        for sign in (-1,1):
            b.add("hd_lib_dentil_end", sign*(half-1270-36),169 if sign>0 else 183,-80,0 if sign>0 else 180)
    top_width = 960 if width==1200 else 1280
    length = (depth-1)*330
    for i in range(top_width//320):
        x=-top_width/2+i*320
        b.add("hd_lib_attic_320",x,68,870)
        b.add("hd_lib_attic_320",-x,68-length,870,180)
    for s in (-1,1):
        for j in range(depth-1):
            b.add("hd_lib_attic_330",s*top_width/2,68-330*(j+(s==-1)),870,-s*90)
    b.slab("roof",0,68-length/2,1062,top_width+42,length+42,36)
    return b.pack()


def _original(parts, example):
    """宽地块保留原尺寸街沿、整楼板与屋檐。仅 PCG 候选的梯组改挂侧墙。"""
    style = example["key"]
    floors, bays, depth, center = {
        "bookshop": (4, 4, 2, 800),
        "cafe": (3, 4, 3, 800),
        "limestone": (5, 4, 2, 800),
        "library": (3, 5, 4, 0),
    }[style]
    b = _Assembly(parts, style, floors, bays, depth, 0)
    for item in example["items"]:
        if item["key"].startswith("escape_"):
            continue
        # 图录向后为 +Y，转到 UE 的局部临街坐标时同步反转绕 Z 的角度。
        x, y, z = item["p"]
        b.add(item["key"], x-center, -y, z, -item["angle"])
    if any(item["key"].startswith("escape_") for item in example["items"]):
        _escape(b)
    return dict(b.pack(), id=f"{style}_original")


def templates(root):
    """编译局部变体，输出稳定顺序，地块重排不改变某个模板的拼接结果。"""
    catalog = json.loads((Path(root)/"library/kits/hudson/catalog.json").read_bytes())
    parts = catalog["parts"]
    variants = [_commercial(parts,style,floors,bays,depth,variant)
                for style in AXES for floors in (3,4,5) for bays in (2,3) for depth in (2,3)
                for variant in range(4 if bays == 3 else 2)]
    variants.extend(_civic(parts,width,depth,variant)
                    for width in (1200,1320,1544) for depth in (3,4) for variant in range(2))
    variants.extend(_original(parts, example) for example in catalog["examples"])
    return variants
