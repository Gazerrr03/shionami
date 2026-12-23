"""只读入独立 QA 地图的体量数据。文件不接受脚本、资产路径、保存或切图指令。"""
import json
import hashlib
import math
import os
from pathlib import Path
import re
import time
import uuid

from CityPlanning import kernel
import phase1_ue_studio as studio
import phase1_ue_art as art
import phase1_ue_modules as modules

MAP_NAME = "CityPhase1Test"
PACKAGE = "/Game/AI_layout/level/" + MAP_NAME


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def district_input(data):
    """只接收矩形中心线范围和格数，禁止借计算请求投送几何或修改显示。"""
    check(isinstance(data, dict) and set(data) == {"boundsCm","cols","rows"}, "片区字段不符")
    bounds, cols, rows = data["boundsCm"], data["cols"], data["rows"]
    check(isinstance(bounds,list) and len(bounds) == 4 and
          all(type(v) is int and abs(v) <= 1000000 for v in bounds), "片区范围需要整数厘米")
    check(all(type(v) is int and 1 <= v <= 10 for v in (cols,rows)), "片区行列需在 1 至 10 之间")
    x0,y0,x1,y1 = bounds
    check(x1-x0 >= cols and y1-y0 >= rows, "片区范围反向或过小")
    return data


def verify_district(data, task, ends):
    """核验图返回的点对、端线、顺序与分格误差，直接传回图输出，不在此补道路。"""
    x0,y0,x1,y1 = data["boundsCm"]
    cols,rows = data["cols"],data["rows"]
    check(type(task) is int and task >= 0 and len(ends) == 2*(cols+rows+2), "PCG 道路任务号或数量异常")
    lines = []
    for i in range(0,len(ends),2):
        a,b = ends[i:i+2]
        check(all(len(p) == 3 and p[2] == 0 and all(type(v) in (int,float) and abs(v) <= 1000000
                  and int(v) == v for v in p) for p in (a,b)), "PCG 道路坐标越界")
        k = i//2
        if k <= rows:
            check(a[0] == x0 and b[0] == x1 and a[1] == b[1], "PCG 横路范围错误")
            delta, count = (a[1]-y0)*rows-(y1-y0)*k, rows
        else:
            check(a[1] == y0 and b[1] == y1 and a[0] == b[0], "PCG 纵路范围错误")
            delta, count = (a[0]-x0)*cols-(x1-x0)*(k-rows-1), cols
        check(-count < 2*delta <= count, "PCG 均分位置误差超过约定")
        lines.append([list(map(int,a)),list(map(int,b))])
    return dict(districtLines=lines, districtTaskId=task, districtNode="CreatePoints → CityDistrict")


def district_view(low, high):
    """按实际世界包围盒的八个角点反算透视相机距离，保留 16:9 取景余量。"""
    from itertools import product
    direction = (.14,.56,-.82)
    forward = tuple(v/math.hypot(*direction) for v in direction)
    planar = math.hypot(*forward[:2])
    right = (-forward[1]/planar,forward[0]/planar,0)
    up = (-right[1]*forward[2], right[0]*forward[2], planar)
    center = [(a+b)*.5 for a,b in zip(low,high)]
    center[1] -= (high[1]-low[1])*.053
    distance = 3500
    for point in product(*zip(low,high)):
        offset = [p-c for p,c in zip(point,center)]
        def project(axis):
            return sum(a*b for a,b in zip(axis,offset))
        distance = max(distance, max(abs(project(right)),abs(project(up))*16/9)/.88 - project(forward))
    return [c-f*distance for c,f in zip(center,forward)],center


def same(actual, expected):
    if isinstance(expected, (int, float)):
        return type(actual) in (float, int) and math.isclose(actual, expected, rel_tol=0, abs_tol=1e-5)
    if isinstance(expected, list):
        return isinstance(actual, list) and len(actual) == len(expected) and all(map(same, actual, expected))
    if isinstance(expected, dict):
        return isinstance(actual, dict) and all(same(actual.get(k), value) for k, value in expected.items())
    return actual == expected


def validate(results, sample):
    """从协议样例独立复算每组宗地。只使用通过核对的尺寸、稳定编号与入口。"""
    check(isinstance(results, dict) and not results.keys() - {"zone-east", "zone-west"}, "目标区域越界")
    areas = {a["id"]: a for a in sample["project"]["areas"]}
    base = sample["project"]["rules"][0]
    boxes = []
    for key, item in sorted(results.items()):
        check(item["areaId"] == key and not item.get("issues"), "区域不匹配或方案仍有冲突")
        rules = item["rules"]
        check(all(rules[k] == base[k] for k in ("id", "version", "maxCoverage", "maxFar")), "当前规则不匹配")
        check(100 <= rules["minFrontageCm"] <= 4800, "地块面宽超出范围")
        solved = kernel._solve_py(areas[key], rules, item["through"])
        check(not solved["issues"] and same(item["generated"], solved["generated"])
              and same(item["metrics"], solved["metrics"]), "生成结果与规则或可建范围不符")
        if item["through"] == "parcel":
            continue
        height = solved["metrics"]["heightCm"]
        check(height <= 100000, "临时预览高度超过 1000 米")
        for row in solved["generated"]:
            a, _, c, _ = row["footprintCm"]
            boxes.append(dict(id=row["buildingId"], kind="box", positionCm=[(a[0]+c[0])/2, (a[1]+c[1])/2, 0],
                              sizeCm=[c[0]-a[0], c[1]-a[1], height], door=row["doorCm"],
                              levels=int(rules["floors"]), first=rules["groundHeightCm"], upper=rules["upperHeightCm"]))
    return boxes


def road_parts(rows):
    """仅保留原求解器的基本几何与颜色分类。输入的资产、材质路径不参与载入。"""
    check(isinstance(rows, list) and len(rows) <= 8000, "道路构件超过预算或不是数组")
    names = set()
    parts = []
    for row in rows:
        check(isinstance(row, dict) and row.get("generatedBy") == "street", "非道路构件")
        key, role = row["id"], row["role"]
        check(isinstance(key, str) and key.startswith("street/") and len(key) <= 256 and key not in names,
              "道路构件标识错误或重复")
        names.add(key)
        check(role in ("road", "walk", "bike", "curb", "fixture", "marking"), "未知道路类型")
        pos, size, yaw = row["positionCm"], row["sizeCm"], row["yawDegrees"]
        check(isinstance(pos, list) and len(pos) == 3
              and all(type(x) in (int, float) and abs(x) <= 1100000 for x in pos), "道路坐标越界")
        check(isinstance(size, list) and len(size) == 3
              and all(type(x) in (int, float) and .0001 <= x <= 200000 for x in size), "道路尺寸越界")
        check(type(yaw) in (int, float) and abs(yaw) <= 3600, "道路朝向异常")
        wedge = row["kind"] == "asset_mesh"
        if wedge:
            w, h = size[0]/2, size[1]/2
            check(same(row.get("planFootprintsCm"), [[[-w,-h],[w,-h],[-w,h]]]), "道路三角片形状异常")
        else:
            check(row["kind"] == "box" and "planFootprintsCm" not in row, "道路只接受长方体或标准三角片")
        if role == "marking" and row.get("streetPart") == "center":
            role = "center"
        elif role == "fixture" and key.endswith("/lens/2"):
            role = "red"
        parts.append((key, role, wedge, pos, size, yaw))
    return parts


def pcg_options(options):
    check(isinstance(options, dict) and not options.keys() - {"enabled", "spacingCm", "seed"}
          and type(options.get("enabled")) is bool, "行道树开关错误")
    spacing, seed = options.get("spacingCm", 1000), options.get("seed", 19)
    check(type(spacing) in (int, float) and 400 <= spacing <= 5000, "树距需为 400 至 5000 厘米")
    check(type(seed) is int and 0 <= seed <= 2147483647, "行道树种子无效")
    return (spacing, seed) if options["enabled"] else None


FACADES = ("auto", "brick", "stone", "modern")
ROOFS = ("auto", "flat", "equipment", "joined")
INTERIORS = ("none", "shop", "residential", "office")


def _detail(data, row, result):
    """按立面方向换算两门的坐标。主门从 a 到 b，后勤门从 d 到 c，方向相同。"""
    fields = {"facade", "bays", "serviceDoorCm", "roof", "roofGroup", "interior", "p1", "fallback", "corridor", "studio", "author","modules"}
    check(isinstance(data,dict) and not data.keys()-fields, "精修字段错误")
    a,b,c,d = row["footprintCm"]
    w,depth,_ = result["size"]
    tx,ty = result["tangent"]

    def project(p, origin):
        check(isinstance(p,list) and len(p)==3
              and all(type(n) in (int,float) and abs(n) <= 1100000 for n in p), "门坐标无效")
        dx,dy = p[0]-origin[0],p[1]-origin[1]
        t = (tx*dx+ty*dy)/w
        margin = 0 if "author" in data else .1
        check(margin-.000001 <= t <= 1.000001-margin and math.hypot(ty*dx-tx*dy,p[2]-row["zCm"]) <= .2, "门偏离指定墙面")
        return t

    facade,roof,inside = data.get("facade","auto"),data.get("roof","auto"),data.get("interior","none")
    bays = data.get("bays", max(1,min(5,math.floor(w/290+.5))))
    check(facade in FACADES and roof in ROOFS and inside in INTERIORS and type(bays)==int and 1<=bays<=6,
          "立面、屋顶、室内或开间数无效")
    check(all(type(data.get(k,False)) is bool for k in ("p1","fallback","corridor")), "精修开关无效")
    service = data.get("serviceDoorCm")
    front = project(row["doorCm"],a)
    rear = project(service,[a[0]-ty*depth,a[1]+tx*depth]) if service is not None else -1
    passage = data.get("corridor", False)
    check(not passage or abs(front-rear)*w <= .2, "首层穿廊要求前后两门对齐")
    group = data.get("roofGroup")
    check((roof == "joined" and isinstance(group,str) and 0<len(group)<=160 and group.strip())
          or (roof != "joined" and group in (None,"")), "合顶标识无效")
    result.update(style=dict(facade=FACADES.index(facade),bays=bays,roof=ROOFS.index(roof),
                             interior=INTERIORS.index(inside),entry=front,service=rear,
                             priority=data.get("p1",False),fallback=data.get("fallback",False),corridor=passage),
                  serviceDoorCm=service)
    if "modules" in data:
        check(not data.keys() & {"author","studio"},"独立精修与立面模块不能叠加")
        modules.prepare(data["modules"],result)
    elif "author" in data:
        check(not group and not passage and not data.get("fallback") and "studio" not in data,
              "原建筑与工作室、合顶、白模或通廊不能叠加")
        art.prepare(data["author"], result)
    elif "studio" in data:
        studio.prepare(data["studio"],result)


def _join_roof(pair):
    check(len(pair)==2, "手工合顶必须恰好有两栋楼")
    (p,a),(q,b) = pair
    check(not any(item["style"]["priority"] or item["style"]["fallback"] for item in (a,b))
          and p["roadId"] == q["roadId"] and p["blockId"] == q["blockId"] and
          p["floors"] == q["floors"] and abs(p["zCm"]-q["zCm"]) <= .2 and
          math.dist(a["tangent"],b["tangent"]) < 1e-5, "合顶要求同路同街坊、同朝向、同高")
    for first,second in ((a,b),(b,a)):
        x,y,_ = first["center"]
        u,v = first["tangent"]
        w,d,_ = first["size"]
        ww,dd,_ = second["size"]
        dx,dy = second["center"][0]-x,second["center"][1]-y
        offset = dx*u+dy*v
        along = d/2+dy*u-dx*v
        start,end = max(0.,along-dd/2),min(d,along+dd/2)
        check(abs(abs(offset)-(w+ww)/2) <= 2.00001 and end-start > .2, "合顶楼栋没有共用侧墙")
        check(start <= 2.00001 and d-end <= 2.00001, "合顶两栋须在侧墙首尾两端相接")
        first["style"].update(join_side=1 if offset>0 else -1,join_start=start,join_end=end)


def frontages(rows):
    """核对逆时针矩形、朝向、层数、入口和共墙，只传递底面坐标框、种子与局部数值。"""
    fields = {"id", "parcelId", "blockId", "roadId", "footprintCm", "zCm", "doorCm", "streetCm", "heightCm", "floors"}
    check(isinstance(rows, list) and len(rows) <= 240, "临街建筑清单超过预算或不是数组")
    ids, parcels, result, groups = set(), set(), [], {}

    def valid(v):
        return type(v) in (int, float) and abs(v) <= 1100000

    def vector(v, count):
        return isinstance(v, list) and len(v) == count and all(map(valid, v))

    for row in rows:
        check(isinstance(row, dict) and row.keys()-{"detail"} == fields, "临街建筑字段错误")
        check(all(isinstance(row[k], str) and 0 < len(row[k]) <= 160 and row[k].strip()
                  for k in ("id","parcelId","blockId","roadId")), "临街建筑标识错误")
        key = row["id"]
        check(key not in ids and row["parcelId"] not in parcels, "建筑编号或宗地编号重复")
        ids.add(key)
        parcels.add(row["parcelId"])
        ring, z, floors = row["footprintCm"], row["zCm"], row["floors"]
        check(type(floors) is int and 1 <= floors <= 12 and valid(z) and valid(row["heightCm"])
              and row["heightCm"] == floors*330, "临街建筑层数或高度不符")
        check(isinstance(ring, list) and len(ring) == 4 and all(vector(p, 2) for p in ring), "建筑基底无效")
        a,b,c,d = ring
        width, depth = math.dist(a,b), math.dist(a,d)
        check(80 <= width <= 100000 and 80 <= depth <= 100000, "临街建筑面宽或进深越界")
        tx, ty = (b[0]-a[0])/width, (b[1]-a[1])/width
        check(math.dist(c, [b[0]-ty*depth,b[1]+tx*depth]) <= .2 and
              math.dist(d, [a[0]-ty*depth,a[1]+tx*depth]) <= .2, "基底必须为逆时针矩形")
        door, street = row["doorCm"], row["streetCm"]
        check(vector(door, 3) and vector(street, 3) and
              ("detail" in row or math.dist(door, [(a[0]+b[0])/2, (a[1]+b[1])/2, z]) < .2)
              and abs(street[2]-z) < .2,
              "入口偏离临街边或接入高度错误")
        check((street[0]-door[0])*(-ty)+(street[1]-door[1])*tx <= .2 and math.dist(street,door) < 10000,
              "步道方向或距离错误")
        result.append(dict(id=key, parcelId=row["parcelId"], center=[(a[0]+c[0])/2,(a[1]+c[1])/2,z], size=[width,depth,floors],
                           yaw=math.degrees(math.atan2(ty,tx)), tangent=(tx,ty), door=door,
                           seed=1+int(hashlib.sha256(key.encode()).hexdigest()[:7],16)))
        if "detail" in row:
            _detail(row["detail"],row,result[-1])
            if row["detail"].get("roofGroup"):
                groups.setdefault(row["detail"]["roofGroup"],[]).append((row,result[-1]))
    for pair in groups.values():
        _join_roof(pair)
    return sorted(result, key=lambda item: item["id"])


def detail_readback(rows,counts,entries,services,studio_keys=(),studio_frames=(),author_bounds=()):
    """从已与实例逐件对照的 PCG 输出提取样式和数量。角色表对应 CityFrontage::EDetailRole。"""
    check(len(rows)==len(entries)==len(services) and len(counts)==32*len(rows), "精修回读的楼栋数不符")
    details = []
    studio_keys,studio_frames,actual = modules.split(rows,studio_keys,studio_frames)
    slots = studio.collect(rows,studio_keys,studio_frames)
    for i,row in enumerate(rows):
        if "style" not in row:
            continue
        s = row["style"]
        role = list(counts[i*32:(i+1)*32])
        n = sum(role)
        check(n>0 and all(type(t) is int and t>=0 for t in role), "精修实例数无效")
        if "author" in row:
            details.append(art.readback(row,role,author_bounds[i*2:i*2+2]))
            continue
        if role[18]:
            check(s["fallback"] and n==1, "白模混入实际构件")
            details.append(dict(id=row["id"],instances=n,doorCm=None,serviceDoorCm=None,facade="auto",
                                bays=0,roof="auto",interior="none",p1=s["priority"],fallback=True,corridor=False))
            continue
        check(not s["fallback"], "缺件未保留白模")
        facade = [i for i,x in enumerate(role[14:18]) if x]
        roof = [i for i,x in enumerate((role[31],role[24],role[25],role[26])) if x]
        interior = [i+1 for i,x in enumerate(role[27:30]) if x] or [0]
        check(facade==[s["facade"]] and roof==[s["roof"]] and interior==[s["interior"]] and
              role[30]==s["bays"] and role[19]==s["priority"], "精修样式与本次实际实例不符")
        corridor = role[22]==role[23]==1
        check(corridor==s["corridor"] and role[20]+role[22]==1 and role[21]+role[23]==(s["service"]>=0),
              "门或穿廊实例数不符")
        door = list(entries[i])
        service = list(services[i]) if role[21]+role[23] else None
        check(math.dist(door,row["door"])<=.25 and (service is None or math.dist(service,row["serviceDoorCm"])<=.25),
              "实际门位超出 0.25 厘米误差")
        details.append(dict(id=row["id"],instances=n,doorCm=door,serviceDoorCm=service,facade=FACADES[facade[0]],
                            bays=role[30],roof=ROOFS[roof[0]],interior=INTERIORS[interior[0]],p1=bool(role[19]),
                            fallback=False,corridor=corridor))
        if "studio" in row:
            details[-1].update(studio.readback(row,slots.get(i,{})))
        if "modules" in row:
            details[-1].update(modules.readback(row,actual.get(i,{})))
            check(details[-1]["moduleInstances"]<=n, "模块件数超出本栋实际实例")
    regular = [r for r in details if "authorParts" not in r]
    return dict(detailCount=len(details),serviceDoorCount=sum(bool(r["serviceDoorCm"]) for r in regular),
                joinedRoofCount=sum(r["roof"]=="joined" for r in regular),p1Count=sum(r["p1"] for r in regular),
                fallbackCount=sum(r["fallback"] for r in regular),detailReadback=details,authorCount=len(details)-len(regular),
                studioCount=sum("studio" in r for r in details),**modules.summary(details))


def empty_frontage():
    return dict(frontageCount=0, frontageInstances=0, frontageBatches=0, frontageDigest=None,
                frontageNode=None, frontageTaskId=None, frontageBoundsCm=None,**detail_readback([],[],[],[]))


def ground_tiles(rows, buildings):
    """复用原地界凸分片和路面三角拆分。建筑临街边外的地块部分作为退界带。"""
    import parcel_edit as pe
    from street_geometry import pieces, split
    check(isinstance(rows, list) and len(rows) <= 1024, "街坊地面超过预算")
    tiles, names = [], set()
    sides = {b["parcelId"]: b for b in buildings}
    for i,row in enumerate(rows):
        check(isinstance(row,dict) and row.keys() == {"id","kind","polygonCm","zCm"}, "地面字段不符")
        key, kind, z = row["id"], row["kind"], row["zCm"]
        check(isinstance(key,str) and 0 < len(key) <= 160 and key not in names
              and kind in ("block","parcel","lane") and type(z) in (int,float) and abs(z) <= 1100000,
              "地面标识重复、种类或标高不符")
        names.add(key)
        raw = row["polygonCm"]
        check(isinstance(raw,list) and 3 <= len(raw) <= 512, "地界点数越界")
        check(all(isinstance(v,list) and len(v)==2 and all(type(x) in (int,float) and abs(x) <= 1100000 for x in v)
                  for v in raw), "地界坐标无效")
        ring = pe.clean([tuple(v) for v in raw])
        check(len(ring) >= 3 and abs(pe.signed(ring)) >= 1 and pe.simple(ring), "地界无效或自交")
        if pe.signed(ring)<0:
            ring.reverse()
        u = pe.normalize(pe.sub(ring[1],ring[0]))
        role = 1 if kind=="block" else (4 if kind=="lane" else 2+i%2)
        before = len(tiles)
        for poly in pe.parts(ring):
            surfaces = [(role,poly)]
            if kind=="parcel" and key in sides:
                b = sides[key]
                x,y,_ = b["door"]
                tx,ty = b["tangent"]
                band = split(poly,(x,y),(x+tx,y+ty))[1]
                if len(band)>2 and pe.signed(band)>1:
                    surfaces.append((5,band))
            for tone,surface in surfaces:
                for (x,y),w,d,yaw,wedge,_ in pieces(surface,ring[0],u):
                    tiles.append((key,tone,wedge,(x,y,z),w,d,yaw))
        check(len(tiles)>before, "无可用地面")
        if kind=="parcel":
            for a,b in pe.edges(ring):
                yaw = math.degrees(math.atan2(b[1]-a[1],b[0]-a[0]))
                tiles.append((key,6,False,((a[0]+b[0])/2,(a[1]+b[1])/2,z),math.dist(a,b),12,yaw))
        check(len(tiles) <= 24000, "地面分片超出预算")
    return tiles


def courtyard_candidates(rows, tiles, roads):
    """候选点限于街坊内院，绕开宗地、院巷、人行道和穿入街坊的断头路。"""
    from street_lots import contains
    from parcel_edit import parts, signed
    if not any(r["kind"] == "parcel" for r in rows):
        return []
    avoid = []
    def mask(p, w, d, yaw):
        angle = math.radians(yaw)
        avoid.append((*p,math.cos(angle),math.sin(angle),w/2+300,d/2+300))
    for _,kind,_,p,w,d,yaw in tiles:
        if kind in (2,3,4):
            mask(p,w,d,yaw)
    for _,kind,_,p,(w,d,h),yaw in roads:
        if kind in ("walk","road","bike"):
            mask(p,w,d,yaw)

    def blocked(x,y,z):
        return any(abs(z-c) < 550 and abs(x-a) <= w+d and abs(y-b) <= w+d
                   and abs((x-a)*u+(y-b)*v) <= w and abs((y-b)*u-(x-a)*v) <= d
                   for a,b,c,u,v,w,d in avoid)

    result = []
    for row in rows:
        if row["kind"] != "block":
            continue
        ring, z = row["polygonCm"], row["zCm"]
        cells = parts(ring if signed(ring) > 0 else list(reversed(ring)))
        xs,ys = zip(*ring)
        cx,cy = (min(xs)+max(xs))/2,(min(ys)+max(ys))/2
        # 仅取中央一小组作为公用绿地，留出贯穿内院的步行带。
        for dx in (-1650,-825,0,825,1650):
            for dy in (-990,-495,495,990):
                x,y = cx+dx,cy+dy
                if any(contains(cell,(x,y),-1150) for cell in cells) and not blocked(x,y,z):
                    result.append([x,y,z-9.6])
        if len(result) >= 1024:
            break
    return result


def tree_candidates(parts, boxes, frontage=()):
    """沿原求解器已剪去交叉口的路缘采样，避开信号灯、灯杆、出入口和过街标线。"""
    obstructions = {}
    for key, role, _, (x,y,z), _, _ in parts:
        if (role == "fixture" and key.endswith("/post")) or (role == "marking" and "/cross/" in key):
            obstructions.setdefault((x//500, y//500), []).append((x,y,z))
    doors = [b["door"] for b in boxes]
    approaches = {}
    for entry in frontage:
        x,y,z = entry["door"]
        tx,ty = entry["tangent"]
        approaches.setdefault((x//4000,y//4000), []).append((x,y,z,tx,ty))
    points = []
    length = sum(size[0] for _, role, _, _, size, _ in parts if role == "curb")
    step = max(125, length/24000)
    for key, role, _, (x,y,z), (width,_,_), degrees in parts:
        if role != "curb" or not ("/left/" in key or "/right/" in key):
            continue
        yaw = math.radians(degrees)
        dx, dy = math.cos(yaw), math.sin(yaw)
        offset = 104 if "/left/" in key else -104
        count = max(1, int(width/step))
        for i in range(count):
            at = width*((i+.5)/count-.5)
            px, py = x+at*dx-offset*dy, y+at*dy+offset*dx
            if any(abs(px-a)<175 and 0 <= b-py <= 2700 and abs(z-c) < 180 for a,b,c in doors):
                continue
            if approaches and any(abs(z-c) < 180 and abs((px-a)*u+(py-b)*v) < 175
                                  and 0 <= (px-a)*v-(py-b)*u <= 3600
                                  for gx in (-1,0,1) for gy in (-1,0,1)
                                  for a,b,c,u,v in approaches.get((px//4000+gx,py//4000+gy), ())):
                continue
            if any(abs(z-c)<180 and math.hypot(px-a, py-b) < 275
                   for u in (-1,0,1) for v in (-1,0,1)
                   for a,b,c in obstructions.get((px//500+u, py//500+v), ())):
                continue
            points.append([px, py, z+.92])
    check(len(points) <= 32000, "行道树候选点超出预算")
    return points


def survey(data, readback):
    """以距离逐段定位切点，独立复核求解器给定的位置，坐标通过宿主向量回读。"""
    def number(value):
        return type(value) in (float, int) and abs(value) <= 1e8

    def point(value):
        check(isinstance(value, list) and len(value) == 2 and all(map(number, value)), "测线坐标无效")
        return value

    raw, at = data["pointsCm"], data["atCm"]
    check(isinstance(raw, list) and 2 <= len(raw) <= 4096 and number(at), "测线输入无效")
    points = list(map(point, raw))
    lengths = [math.dist(a, b) for a, b in zip(points, points[1:])]
    check(min(lengths) > .01 and .01 < at < sum(lengths)-.01, "测线过短或里程越界")
    for a, b, length in zip(points, points[1:], lengths):
        if at <= length:
            x, y = (start + (end-start)*at/length for start, end in zip(a, b))
            actual = list(readback(x, y))
            error = math.dist(actual, point(data["pointCm"]))
            check(error <= .01, "切点偏差超过 0.01 厘米")
            return dict(pointCm=actual, errorCm=error)
        at -= length
    raise ValueError("测线切点超出范围")


class Display:
    """一个随机会话只服务一张载入中的图。旧请求无效，同一请求不会重复执行。"""

    def __init__(self, directory, sample, render, atomic, vector_readback=None, road_render=None, pcg_start=None,
                 frontage_start=None, district_start=None, author_editing=False):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.sample, self.render, self.atomic = sample, render, atomic
        self.vector_readback = vector_readback or (lambda x, y: (x, y))
        self.session = uuid.uuid4().hex
        self.last_revision = -1
        self.next_beat = self.next_poll = 0
        self.seen = set()
        self.stamp = self.previous = None
        self.measured = []
        self.road_render = road_render
        self.pcg_start = pcg_start
        self.frontage_start = frontage_start
        self.district_start = district_start
        self.author_editing = bool(author_editing and frontage_start)
        self.grid_job = None
        self.job = None
        self.previous_pcg = None
        self.previous_roads = None
        self.road_stats = dict(roadCount=0, roadBatches=0, roadBoundsCm=None, frontageGroundCount=0, **empty_frontage())
        self.pending = None

    def signal(self, ready):
        self.atomic(self.directory / "ready.json", dict(session=self.session, mapName=MAP_NAME, mapPackage=PACKAGE,
                    ready=ready, at=time.time(), pid=os.getpid(), buildingCount=len(self.measured),
                    roadEditing=self.road_render is not None, roadCount=self.road_stats["roadCount"],
                    frontageEditing=self.frontage_start is not None, frontageCount=self.road_stats.get("frontageCount", 0),
                    districtEditing=self.district_start is not None, detailEditing=self.frontage_start is not None,
                    studioEditing=self.frontage_start is not None, authorEditing=self.author_editing,
                    moduleEditing=self.frontage_start is not None,
                    pcgEditing=self.pcg_start is not None, pcgCount=self.road_stats.get("pcgCount", 0)))
        self.next_beat = time.monotonic()+.5

    def apply(self, data):
        request = data.get("requestId")
        if data.get("session") != self.session or not isinstance(request, str) or not re.fullmatch("[a-f0-9]{32}", request):
            return None
        if request in self.seen:
            return None
        self.seen.add(request)
        revision = data.get("revision")
        answer = dict(requestId=request, session=self.session, mapName=MAP_NAME, revision=revision,
                      ok=False, buildingCount=len(self.measured), **self.road_stats)
        try:
            check(data.get("mapName") == MAP_NAME and data.get("mapPackage", PACKAGE) == PACKAGE, "地图不匹配")
            check(type(revision) is int and revision >= max(0, self.last_revision), "过期修订")
            if "expires" in data:
                check(type(data["expires"]) in (int, float) and 0 < data["expires"]-time.time() <= 30, "请求已过期")
            if "district" in data:
                meta = {"requestId","session","mapName","mapPackage","revision","expires","district"}
                check(self.district_start and not data.keys()-meta, "片区中心线必须单独计算")
                params = district_input(data["district"])
                resolve = self.district_start(params, data.get("expires",time.time()+10))
                self.grid_job = resolve, answer
                return None
            check("results" in data or "survey" in data, "未指定结果或测线")
            if "roadComponents" in data:
                check("results" in data and self.road_render is not None, "道路需与完整建筑结果一起投送")
            pcg = pcg_options(data["pcg"]) if "pcg" in data else None
            check(not pcg or ("roadComponents" in data and self.pcg_start), "PCG 需配合道路一起投送")
            if "frontageBuildings" in data:
                check("roadComponents" in data and self.frontage_start, "临街建筑需与路网一起投送")
            check("frontageGround" not in data or "frontageBuildings" in data, "地面需与临街方案一并投送")
            check("focusBuildingId" not in data or ("frontageBuildings" in data and
                  isinstance(data["focusBuildingId"],str)), "近景取景必须指定本批楼栋")
            check(not data.keys() & {"focusView","focusFloor"} or "focusBuildingId" in data,
                  "近景视角必须与楼栋编号一起发送")
            check("focusFloor" not in data or data.get("focusView")=="interior","仅室内视角可以指定楼层")
            if "survey" in data:
                started = time.perf_counter()
                answer["survey"] = survey(data["survey"], self.vector_readback)
                answer["surveyMs"] = round((time.perf_counter()-started)*1000, 4)
            if "results" in data:
                boxes = validate(data["results"], self.sample)
                roads = road_parts(data["roadComponents"]) if "roadComponents" in data else None
                if "frontageBuildings" in data or pcg:
                    expiry = data.get("expires", time.time()+10)
                    if "frontageBuildings" in data:
                        buildings = frontages(data["frontageBuildings"])
                        check(self.author_editing or not any("author" in b for b in buildings),
                              "此地图未加载原建筑工作台材质")
                        check(not buildings or roads, "空路网不能生成临街建筑")
                        if "focusBuildingId" in data:
                            focus = next((b for b in buildings if b["id"] == data["focusBuildingId"]),None)
                            check(focus is not None,"近景楼栋不在当前预览")
                            view=data.get("focusView","facade")
                            floor=data.get("focusFloor",1)
                            focus.update(focus=studio.camera(focus,view,floor),focusView=view)
                            if view=="interior":
                                focus["focusFloor"]=floor
                        extras = []
                        if "frontageGround" in data:
                            raw = data["frontageGround"]
                            extras.append(ground_tiles(raw,buildings))
                            if pcg:
                                extras.append(courtyard_candidates(raw,extras[0],roads))
                        resolve = self.frontage_start(boxes, roads, pcg, expiry, buildings, *extras)
                    else:
                        resolve = self.pcg_start(boxes, roads, pcg, expiry)
                    self.job = (resolve, answer, boxes, roads, pcg)
                    return None
                if roads is None and self.previous_pcg:
                    roads = self.previous_roads
                if roads is not None and (roads != self.previous_roads or self.previous_pcg or self.road_stats.get("frontageCount")):
                    self.measured, self.road_stats = self.road_render(boxes, roads)
                    self.previous_roads = roads
                    self.previous = boxes
                    self.previous_pcg = None
                elif boxes != self.previous:
                    self.measured = self.render(boxes)
                    self.previous = boxes
            self.last_revision = revision
            count = len(self.measured)
            answer.update(ok=True, buildingCount=count, measured=self.measured, **self.road_stats,
                          message=f"测试图已显示 {count} 栋临时体量" if count else "测试图已清空临时体量")
            if "roadComponents" in data:
                answer["message"] += f"，道路 {self.road_stats['roadCount']} 件"
            if "results" not in data:
                answer.update(message="UE 已回读测线切点，场景保持不变")
        except (KeyError, TypeError, OverflowError, IndexError, ArithmeticError):
            answer.update(message="预览请求字段无效")
        except (ValueError, RuntimeError) as exc:
            answer.update(message=str(exc)[:180])
        return answer

    def finish_pcg(self):
        resolve, answer, boxes, roads, options = self.job
        try:
            rendered = resolve()
            if rendered is None:
                return None
            # 旧画面只在本次生成失败时保留。成功后不得混入上次院内树等可选任务。
            for key in self.road_stats:
                answer.pop(key, None)
            self.measured, self.road_stats = rendered
            self.previous, self.previous_roads, self.previous_pcg = boxes, roads, options
            self.last_revision = answer["revision"]
            answer.update(ok=True, buildingCount=len(self.measured), measured=self.measured, **self.road_stats,
                          message=f"测试图已显示 {self.road_stats.get('frontageCount',0)} 栋临街建筑和 {self.road_stats['pcgCount']} 株行道树")
        except (ValueError, RuntimeError) as exc:
            answer.update(message=str(exc)[:180])
        self.job = None
        return answer

    def finish_grid(self):
        resolve, answer = self.grid_job
        try:
            solved = resolve()
            if solved is None:
                return None
            self.last_revision = answer["revision"]
            answer.update(ok=True, **solved, message=f"PCG 返回 {len(solved['districtLines'])} 条片区中心线")
        except (ValueError, RuntimeError) as exc:
            answer.update(message=str(exc)[:180])
        self.grid_job = None
        return answer

    def poll(self, force=False):
        now = time.monotonic()
        if not force and now < self.next_poll:
            return
        self.next_poll = now+.12
        if now >= self.next_beat:
            self.signal(True)
        if self.job or self.grid_job:
            self.pending = self.finish_grid() if self.grid_job else self.finish_pcg()
            if not self.pending:
                return
        elif not self.pending:
            path = self.directory / "preview.json"
            try:
                stat = path.stat()
                stamp = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
                if self.stamp == stamp or not 0 < stat.st_size <= 12*1024*1024:
                    return
                data = json.loads(path.read_text(encoding="utf-8-sig"))
                self.stamp = stamp
                if isinstance(data, dict):
                    self.pending = self.apply(data)
            except (FileNotFoundError, PermissionError, ValueError, RecursionError):
                return
        if self.pending:
            self.pending["at"] = time.time()
            self.atomic(self.directory / "receipt.json", self.pending)
            self.pending = None
