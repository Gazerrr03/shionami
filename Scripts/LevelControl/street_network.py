"""生成可编辑的直线与曲线道路网络。一次计算同时服务 SVG、白盒、草案和 UE。"""
import hashlib
import math
import re

import live_layout as ll
import street_original
import street_markings
from street_geometry import sub, cross, dot, hull, rect, cut, difference, pieces
from street_rules import local, location, remaining

ROOT = "/Game/AI_layout/RainCrossing/Materials/MI_Rain_"
FINISH = dict(road="Asphalt", walk="Sidewalk", curb="Patch", bike="Red",
              marking="White", fixture="Tile_ar_carbon")
SIDES = (("left", 1), ("right", -1))


def records(rules):
    data = rules.get("roads")
    district = ll.DISTRICT and rules.get('district')
    limit=2400 if district else 48
    if rules.get("version") != 1 or not isinstance(data, list) or len(data) > limit or (not data and not rules.get("network")):
        raise ValueError(f"街段规则需 version 1，最多 {limit} 条道路，独立地块使用 network:true")
    result = {}
    for src in data:
        key = src.get("id")
        if not isinstance(key, str) or not re.fullmatch(r"[a-z0-9_-]{1,24}", key) or key in result:
            raise ValueError("道路 ID 无效或重复")
        a, b = (ll.vector(src[p], p) for p in ("a", "b"))
        if a[2] != b[2]:
            raise ValueError("端点高度需要一致")
        length = ll.number(math.dist(a, b), "直路长度", 1 if district else 400, 100000)
        width = ll.number(src.get("widthCm", 800), "车行道宽", 100 if district else 300, 6000)
        bike = ll.number(src.get("bikeCm", 0), "单侧非机动车道宽", 0, 1200)
        if 0 < bike < 50:
            raise ValueError("非机动车道宽至少 0.5 米，关闭时填 0")
        walk = ll.number(src.get("walkCm", 350), "人行道宽", 0 if district else 200, 2000)
        radius = ll.number(src.get("radiusCm", rules.get("radiusCm", 600 if rules.get("network") or "bikeCm" in src else 0)),
                           "路口转弯半径", 0, 3000)
        front = ll.number(src.get("frontCm", 1200), "地块面宽", 400, 8000)
        depth = ll.number(src.get("depthCm", 1200), "地块进深", 400, 8000)
        u = tuple(v/length for v in sub(b, a))
        half = width/2 + bike
        result[key] = dict(id=key, a=a, b=b, z=a[2], length=length, unit=u, rain=street_original.original(src),
                           yaw=math.degrees(math.atan2(u[1], u[0])), half=half, bike=bike, walk=walk,
                           edge=half+walk, front=front, depth=depth, junctions=[], radius=radius, turns=[],
                           road=rect(a, u, 0, length, -half, half),
                           outer=rect(a, u, 0, length, -half-walk, half+walk))
    return [result[k] for k in sorted(result)]


def junctions(roads):
    """按空间位置合并多路共点。两条直线穿行形成四臂，终止于路口则只计一臂。"""
    nodes = []
    for i, r in enumerate(roads):
        for q in roads[i+1:]:
            if r["z"] != q["z"]:
                continue
            det = cross(r["unit"], q["unit"])
            d = sub(q["a"], r["a"])
            if abs(det) < 1e-8:
                if abs(cross(d, r["unit"])) < .01:
                    lo, hi = sorted(local(r, q[p])[0] for p in ("a", "b"))
                    if min(r["length"], hi)-max(0, lo) > .01:
                        raise ValueError(f'街段 {r["id"]} 和 {q["id"]} 在同一中线上重叠，请合并或移开')
                continue
            t = cross(d, q["unit"])/det
            s = cross(d, r["unit"])/det
            if not (-.01 <= t <= r["length"]+.01 and -.01 <= s <= q["length"]+.01):
                continue
            pt = location(r, t, 0)
            node = next((n for n in nodes if math.dist(n["point"], pt) < .02), None)
            if not node:
                node = dict(point=pt, members={})
                nodes.append(node)
            for x, at in ((r, t), (q, s)):
                node["members"][x["id"]] = (x, max(0, min(x["length"], at)))
    for node in nodes:
        node["id"] = "/".join(sorted(node["members"]))
        arms = 0
        for r, at in node["members"].values():
            r["junctions"].append(at)
            arms += int(at > .01)+int(at < r["length"]-.01)
        node["arms"] = arms
        node["type"] = {2:"bend", 3:"branch", 4:"cross"}.get(arms, "multi")
        for key, distance in (("road", "half"), ("outer", "edge")):
            node[key] = hull(tuple(location(r, s, side*r[distance])[:2])
                             for r, s in node["members"].values() for side in (1, -1))
    for node in nodes:
        node["corners"] = round_turns(node)
    return nodes


def step(a, u, distance):
    return a[0]+u[0]*distance, a[1]+u[1]*distance


def round_turns(node):
    """按外向射线的极角配对。两条偏移线的交点沿角平分线内退，两个切点与直道相切。"""
    arms, corners = [], []
    origin = node["point"]
    for r, at in node["members"].values():
        for direction in (1, -1):
            available = r["length"]-at if direction > 0 else at
            if available < .01:
                continue
            u = tuple(direction*v for v in r["unit"])
            for other in r["junctions"]:
                gap = (other-at)*direction
                if gap > .01:
                    available = min(available, gap/2)
            arms.append((math.atan2(u[1],u[0]),r,u,at,direction,available))
    arms.sort(key=lambda arm:arm[0])
    for first, second in zip(arms, arms[1:]+arms[:1]):
        a, r, u, s, sign, avail = first
        b, q, v, t, sign2, limit = second
        theta = (b-a) % math.tau
        if not .02 < theta < math.pi-.02:
            continue
        sine, cosine = math.sin(theta), math.cos(theta)
        tangent = math.tan(theta/2)
        # 在同一角域中分别求车行边缘交点与地块侧边缘交点。
        def apex(dist):
            d1 = (q[dist]+r[dist]*cosine)/sine
            d2 = (r[dist]+q[dist]*cosine)/sine
            return step(step(origin,u,d1),(-u[1],u[0]),r[dist]), d1,d2
        corner, d1, d2 = apex("half")
        outer, e1, e2 = apex("edge")
        # 斜向支路在较宽的贯通道上，钝角一侧的尖点可能落在中点后面。
        # 只要仍在同一直段内，应按真实边界求弧，不能简单丢掉负里程。
        back1 = s if sign>0 else r["length"]-s
        back2 = t if sign2>0 else q["length"]-t
        if min(d1+back1,e1+back1,d2+back2,e2+back2)<-.01:
            continue
        radius = min(r["radius"], q["radius"], (min(avail-d1,limit-d2)-10)*tangent)
        walk_radius = min(radius-(r["walk"]+q["walk"])/2,(min(avail-e1,limit-e2)-10)*tangent)
        if radius < 5 or min(avail-e1,limit-e2)<1:
            continue
        walk_radius = max(0, walk_radius)
        n = max(2, math.ceil((math.pi-theta)/math.radians(10)))
        def arc(vertex, size):
            center = step(step(vertex,u,size/tangent),(-u[1],u[0]),size)
            points = []
            for i in range(n+1):
                angle = a-math.pi/2-(math.pi-theta)*i/n
                points.append(step(center,(math.cos(angle),math.sin(angle)),size))
            return center,points
        cc, road_arc = arc(corner,radius)
        wc, walk_arc = arc(outer,walk_radius)
        # 以两条切线更远的切点为截面。不同人行道宽度产生的两片小三角仍保持接缝对齐。
        reach = max(d1+radius/tangent,e1+walk_radius/tangent)
        reach2 = max(d2+radius/tangent,e2+walk_radius/tangent)
        inner = [step(corner,u,reach-d1),step(corner,v,reach2-d2)]
        far = [step(outer,u,reach-e1),step(outer,v,reach2-e2)]
        mask = hull([corner,outer,*inner,*far])
        if len(mask)<3:
            continue
        r["turns"].append(tuple(sorted([s,s+sign*reach])))
        q["turns"].append(tuple(sorted([t,t+sign2*reach2])))
        corners.append(dict(centerCm=wc, radiusCm=walk_radius, startCm=walk_arc[0], endCm=walk_arc[-1],
                            arcCm=walk_arc, apexCm=outer, roadCenterCm=cc, roadRadiusCm=radius,
                            roadArcCm=road_arc, roadApexCm=corner,roadIds=[r["id"],q["id"]],
                            innerEndsCm=inner,outerEndsCm=far,cutCm=mask))
    return corners


def blocked(r, band, masks):
    """将与横向区带相交的占用多边形投影到里程，保留斜交近角和远角的净空。"""
    for mask in masks:
        overlap, _ = cut(band, mask)
        if overlap:
            ss = [local(r, p)[0] for p in overlap]
            yield max(0, min(ss)), min(r["length"], max(ss))


from street_lots import lot_candidates, lot_status


def occupied_masks(components, extra_kinds=()):
    for c in components:
        if c.get("generatedBy") or c.get("kind") == "line":
            continue
        if not (c.get("locked") or c.get("kind") in ll.city_building.KINDS or c.get("kind") in extra_kinds or
                c["id"].startswith(("rain/architecture/", "rain/street/road/", "rain/street/walk/"))):
            continue
        a = c.get("positionCm", [0, 0, 0])
        w, d, h = ll.component_size(c)
        yaw = math.radians(c.get("yawDegrees", 0))
        axis = math.cos(yaw), math.sin(yaw)
        z = c.get("elevationCm", a[2])
        if c.get("kind") in ll.city_building.KINDS and c.get("planFootprintsCm"):
            for ring in c["planFootprintsCm"]:
                poly = hull((a[0]+x*axis[0]-y*axis[1], a[1]+x*axis[1]+y*axis[0]) for x, y in ring)
                if len(poly) >= 3:
                    yield z, z+h, poly, c["id"], c.get("cityLotId")
        else:
            yield z, z+h, rect(a, axis, -w/2, w/2, -d/2, d/2), c["id"], c.get("cityLotId")


def layout(rules):
    roads = records(rules)
    curved=any("c1" in c or "c2" in c for c in rules["roads"])
    if curved:
        import street_curve
        nodes=street_curve.connect(roads,rules)
    else:
        nodes = junctions(roads)
    return roads,nodes,curved


def raw_lots(roads,nodes,curved,occupied,visible):
    if curved:
        from street_curve_lots import curve_lots
        return curve_lots(roads,nodes,occupied,visible)
    return lot_candidates(roads,nodes,occupied,visible)


def solve(rules, components, preview_curve=False):
    if ll.DISTRICT and rules.get("district"):
        from District import network
        if rules.get("fixtures",True):
            result=_generate(rules,components,preview_curve)
        else:
            result=network.paved(network.json.dumps(rules,separators=(',',':'),allow_nan=False),preview_curve)
        return network.bind(rules,components,result)
    return _generate(rules,components,preview_curve)


def _generate(rules, components, preview_curve=False):
    roads,nodes,curved=layout(rules)
    if ll.DISTRICT and rules.get('district'):
        simple={row['id'] for row in rules['roads'] if row.get('simple')}
        for r in roads:r['simple']=r['id'] in simple
        for r in roads:r['crossings']=[]
        for n in nodes:
            if n['arms']>=3:
                for r,station in n['members'].values():r['crossings'].append(station)
    scales=street_markings.scales(rules)
    if curved:
        import street_curve
    output, issues = [], []
    district=ll.DISTRICT and rules.get("district")
    if district:
        from District import network
    occupied = [] if district else list(occupied_masks(components))
    occupied_bounds={id(row[2]):street_curve.bounds(row[2]) for row in occupied} if curved else {}
    available = ll.STREET_LIMIT
    rain_keys = {r["id"] for r in roads if r["rain"]}

    def emit(key, role, pos, size, yaw, finish=None, wedge=False, subrole=None):
        material = ROOT+(finish or FINISH[role])
        # 雨夜路面为 0，步道及店铺为 +15。普通路段仍用 5 cm 路肩。
        if rain_keys and role in ("road", "bike", "marking") and (
                key.split("/", 1)[0] in rain_keys
                or (key.startswith("join/") and "/".join(key.split("/")[:2]) in rain_keys)):
            pos = [*pos[:2], pos[2]-10]
        c = dict(id="street/"+key, kind="box", generatedBy="street", role=role,
                 positionCm=[round(v, 5) for v in pos], sizeCm=[round(v, 5) for v in size],
                 yawDegrees=yaw, collision=role in ("road", "walk", "fixture"),
                 materialPath=material+"."+material.rsplit("/", 1)[-1])
        if subrole:
            c["streetPart"] = subrole
        if wedge:
            w, h = (v/2 for v in c["sizeCm"][:2])
            c.update(kind="asset_mesh", assetPath=ll.city_building.UNITS["wedge"],
                     planFootprintsCm=[[[-w,-h],[w,-h],[-w,h]]],
                     sourceSizeCm=[100,100,100], sourceOriginCm=[0,0,0])
        output.append(c)
        if len(output) > available:
            raise ValueError(f"道路超出 {available} 个构件的预算，请减少街段或关闭设施、标线")

    for z in sorted(set(r["z"] for r in roads)):
        group = [r for r in roads if r["z"] == z]
        crossings = [n for n in nodes if n["point"][2] == z]
        for r in group:
            envelopes=r["ribbon"].outer if curved else [r["outer"]]
            vehicles=r["ribbon"].road if curved else [r["road"]]
            if curved:
                bounds=[street_curve.bounds(p) for p in envelopes]
            for z0, z1, mask, cid, _ in occupied:
                if z0 < z+300 and z1 > z-25 and any(
                        (not curved or street_curve.meets(bounds[i],occupied_bounds[id(mask)]))
                        and (overlap := cut(p,mask)[0])
                        and not street_original.historic_pavement(r, overlap, vehicles, mask, cid)
                        for i,p in enumerate(envelopes)):
                    issues.append(dict(id=cid, road=r["id"], reason="道路占用既有建筑或手工铺装"))
                    break
        road_masks, walk_masks = (network.Index(),network.Index()) if district else ([],[])

        def pave(key, role, r, polygon, masks, curve=False):
            if len(polygon)<3:
                return
            num = 0
            base, height = {"road": (-25, 20), "walk": (-20, 20)}[role]
            if district:
                if isinstance(masks,tuple):
                    masks=masks[0].near(polygon)+masks[1].near(polygon)
                elif isinstance(masks,network.Index):
                    masks=masks.near(polygon)
            elif curved:
                ext=street_curve.bounds(polygon)
                masks=[p for p in masks if len(p)>2 and street_curve.meets(ext,street_curve.bounds(p))]
            for polygon_piece in difference(polygon, masks):
                for pt, w, h, yaw, wedge, narrow in pieces(polygon_piece, r["a"], r["unit"]):
                    emit(key+"/"+str(num), role, [*pt, z+base], [w, h, height-(.6 if narrow else 0)],
                         yaw, wedge=wedge, subrole="infill" if narrow else ("arc" if curve else None))
                    num += 1

        # 先求车行面的并集，再从所有步道中扣除它。端点共用的锐角缺口由偏移点凸包补齐。
        for r in group:
            if curved:
                for i,strip in enumerate(r["ribbon"].road):
                    pave(r["id"]+f"/road/{i}", "road", r, strip, road_masks)
                road_masks.extend(r["ribbon"].road)
            else:
                pave(r["id"]+"/road", "road", r, r["road"], road_masks)
                road_masks.append(r["road"])
        for n in crossings:
            tag = hashlib.sha256(n["id"].encode()).hexdigest()[:12]
            n["prefix"] = "join/"+tag
            if rain_keys.intersection(n["members"]):
                rain_keys.add(n["prefix"])
            pave(n["prefix"]+"/road", "road", group[0], n["road"], road_masks)
            road_masks.append(n["road"])
        for n in crossings:
            for index, corner in enumerate(n["corners"]):
                prefix = n["prefix"]+f"/turn/{index}/"
                street = corner["roadArcCm"]
                walk = corner["arcCm"]
                apron = corner["cutCm"]
                if curved:
                    apron_bounds=street_curve.bounds(apron)
                for z0, z1, mask, cid, _ in occupied:
                    if curved and not street_curve.meets(apron_bounds,occupied_bounds[id(mask)]):
                        continue
                    if z0 < z+300 and z1 > z-25 and cut(apron, mask)[0]:
                        # 切口多边形也含弧外空地；仅对真实弧段三角片检查压占。
                        if n["prefix"] in rain_keys and any(
                                cut(hull([corner["roadApexCm"],a,b]),mask)[0] for a,b in zip(street,street[1:])):
                            issues.append(dict(id=cid,road=n["id"],reason="车行道转弯圆弧占用既有建筑"))
                            break
                        if any(cut(hull([corner["apexCm"],a,b]),mask)[0] for a,b in zip(walk,walk[1:])
                               if corner["radiusCm"]>.001):
                            issues.append(dict(id=cid,road=n["id"],reason="路口圆弧占用既有建筑"))
                            break
                for j in range(len(street)-1):
                    pave(prefix+f"surface/{j}", "road", group[0],
                         hull([corner["roadApexCm"],street[j],street[j+1]]), road_masks, True)
                    pave(prefix+f"walk/{j}", "walk", group[0],
                         hull([walk[j],walk[j+1],street[j+1],street[j]]), road_masks, True)
                for j in (0,-1):
                    pave(prefix+f"cap/{j}", "walk",group[0],
                         hull([street[j],walk[j],corner["innerEndsCm"][j],corner["outerEndsCm"][j]]), road_masks, True)
                # 不等宽步道的两个末端可交错。沿原尖角对角线分两段切除，
                # 避免用整块凸包多裁掉对侧步道的细长三角。
                for j in (0,1):
                    mask = hull([corner["roadApexCm"],corner["apexCm"],
                                 corner["innerEndsCm"][j],corner["outerEndsCm"][j]])
                    if len(mask)>=3:
                        walk_masks.append(mask)
        for r in group:
            if district and not r["walk"]:
                continue
            for side, sign in SIDES:
                start = r["id"]+"/"+side+"/"
                y0, y1 = sorted((sign*r["half"], sign*r["edge"]))
                if curved:
                    strips=r["ribbon"].strips(y0,y1)
                    for i,strip in enumerate(strips):
                        nearby=road_masks.near(strip) if district else road_masks
                        others=[p for p in nearby if p not in r["ribbon"].road]
                        pave(start+f"walk/{i}", "walk", r, strip, others+(walk_masks.near(strip) if district else walk_masks))
                    walk_masks.extend(strips)
                    continue
                strip = rect(r["a"], r["unit"], 0, r["length"], y0, y1)
                pave(start+"walk", "walk", r, strip, (road_masks,walk_masks) if district else road_masks+walk_masks)
                walk_masks.append(strip)
        for n in crossings:
            if district and not any(r["walk"] for r,_ in n['members'].values()):continue
            pave(n["prefix"]+"/walk", "walk", group[0], n["outer"], (road_masks,walk_masks) if district else road_masks+walk_masks)
            walk_masks.append(n["outer"])

        if district:
            lanes,intersections=network.Index(),network.Index()
            for r in group:lanes.append(r["outer"],r)
            for n in crossings:intersections.append(n["outer"],n)
        for r in group:
            if district and not r['walk'] and not r['bike'] and r['half']<160:continue
            if district and not curved:
                decorate(r,lanes.near(r['outer']),intersections.near(r['outer']),rules,emit,components,preview_curve,scales)
            else:
                decorate(r, group, crossings, rules, emit, components, preview_curve, scales)
    if district:
        return network.validate(rules,output,[{k:n[k] for k in ("id","arms","type","point","corners")} for n in nodes],
            street_curve.centerlines(roads) if curved else [dict(id=r['id'],pointsCm=[r['a'],r['b']]) for r in roads])
    edits=rules.get("parcelEdits",[])
    if not isinstance(edits,list):
        raise ValueError("地块编辑 parcelEdits 须为数组")
    visible=set()
    if edits:
        import parcel_edit
        visible=parcel_edit.sources(edits)
    lots=raw_lots(roads,nodes,curved,occupied,visible)
    if edits:
        lots=parcel_edit.apply(lots,edits,roads,nodes,occupied)
    import block_planning
    blocks=block_planning.faces(roads,nodes)
    lots,reservations=block_planning.resolve(rules,blocks,lots,occupied,roads,nodes,emit,output)
    spaces = []
    if "spaces" in rules:
        import urban_spaces
        solids = list(occupied_masks(components, urban_spaces.EXTRA_SOLIDS))
        lots, spaces = urban_spaces.solve(rules, lots, roads, nodes, solids, emit)
    spaces.extend(reservations)
    warnings = lot_status(lots, occupied)
    # 街道与首层之间的退距需要可行走地坪。仅在地块建楼后生成，与人行道顶面齐平。
    for lot in lots:
        if not lot.get('buildingId'):
            continue
        a=lot['positionCm']
        angle=math.radians(lot['yawDegrees'])
        axis=math.cos(angle),math.sin(angle)
        w,d,_=lot['sizeCm']
        pad=rect(a,axis,-w/2,w/2,-d/2,d/2)
        def floor_part(suffix,pt,w,h,yaw,wedge,narrow=False):
            emit(lot['id']+'/floor/'+suffix,'walk',[*pt,a[2]-20],[w,h,20-(.6 if narrow else 0)],
                 yaw,wedge=wedge,subrole='forecourt')
        floor_part('main',a[:2],w,d,lot['yawDegrees'],False)
        # 门前主路径用单块，边界余量独立拆片，避免入口跨越多个三角碰撞面。
        rings=parcel_edit.parts(lot['polygonCm']) if lot.get('concave') else [lot['polygonCm']]
        for i,piece in enumerate(piece for ring in rings for piece in difference(ring,[pad])):
            for j,args in enumerate(pieces(piece,a,axis)):
                floor_part(f'{i}/{j}',*args)
    lanes=block_planning.building_gaps(rules,blocks,lots,occupied,spaces,roads,nodes,emit)
    networks={}
    if rules.get("blockPlans"):
        import block_infill
        networks=block_infill.connect(rules,blocks,lots,occupied,spaces,roads,nodes,components,lanes,emit)
    return dict(components=output, lots=lots, trees=[], rejected=[], issues=issues, lotWarnings=warnings,
                **({"blockNetworks":networks} if networks else {}),
                **({"blockLanes":lanes} if lanes else {}),
                **({"blocks":blocks} if blocks else {}),
                **({"spaces": spaces} if spaces else {}),
                **({"centerlines":street_curve.centerlines(roads)} if curved else {}),
                junctions=[{k:n[k] for k in ("id","arms","type","point","corners")} for n in nodes])


def entrances(r, components):
    """建筑的 -Y 立面投向街段，门洞两侧各增 150 cm 通行余量和 8 cm 杆半宽。"""
    blocked = {1:[], -1:[]}
    for c in components:
        if c.get("kind") != ll.city_building.KIND or not c.get("cityLotId"):
            continue
        p = c["positionCm"]
        if abs(c.get("elevationCm",p[2])-r["z"])>100:
            continue
        form = c["cityForm"]
        angle = math.radians(c.get("yawDegrees",0))
        axis = math.cos(angle),math.sin(angle)
        facing = axis[1],-axis[0]
        if "cityEntranceCm" in c:
            x,y,heading=ll.vector(c["cityEntranceCm"],"沿街入口局部坐标及角度")
            middle=step(step(p,axis,x),facing,-y)
            direction=angle+math.radians(heading)
            facing=math.sin(direction),-math.cos(direction)
        else:
            middle = step(step(p,axis,form["entryOffsetCm"]),facing,form["depthCm"]/2)
        if "ribbon" in r:
            station,across,u=r["ribbon"].project(middle)
        else:
            station, across = local(r,middle)
            u=r["unit"]
        side = 1 if across>0 else -1
        if side*cross(u,facing)>-.7 or abs(abs(across)-r["edge"])>700:
            continue
        keep = form["entryWidthCm"]/2+158
        blocked[side].append((station-keep,station+keep))
    return blocked


def light_position(x, lo, hi, cuts):
    """选择距离目标灯位最近的可用直线区间，冲突位置不布灯。"""
    if hi<lo:
        return None
    candidates = [x,lo,hi]+[v for pair in cuts for v in pair]
    valid = [v for v in candidates if lo<=v<=hi and not any(a<v<b for a,b in cuts)]
    return min(valid,key=lambda y:(abs(y-x),y)) if valid else None


def decorate(r, group, nodes, rules, emit, components, preview_curve=False, scales=None):
    """按交叉区的投影端点留出斑马线。每条接入臂仅布置一套设施。"""
    scales = scales or street_markings.scales(rules)
    traffic = rules.get("trafficSide", "inherit")
    # UE 右向轴是局部 +Y。向较小里程行驶的车辆在右行制道路上占据 -Y。
    right_hand = traffic == "right" or (traffic == "inherit" and r.get("rain"))
    # 简化段沿用同一车道、路缘和中心线。仅省略路口细部，避免在红线处出现一段裸铺装。
    simple = r.get('simple',False)
    facilities = not simple and rules.get("fixtures", True) and (not rules.get('district') or r['walk']>=110)
    adjacent = [q["outer"] for q in group if q is not r]
    adjacent.extend(n["outer"] for n in nodes)
    length, bike, half = r["length"], r["bike"], r["half"]
    car = half-bike
    lanes = max(1, min(8, round(car/340)))
    limits = entrances(r,components) if facilities else {}
    if "ribbon" in r:
        import street_curve
    def put(suffix, role, x, y, z, w, d, h, color=None, name=None):
        if "ribbon" in r:
            street_curve.render_strip(emit,r,r["id"]+"/"+suffix,role,x,y,z,w,d,h,color,name,preview_curve)
            return
        emit(r["id"]+"/"+suffix, role, location(r, x, y, z), [w, d, h], r["yaw"], color, subrole=name)

    swept = (street_curve.coverage(r,group,nodes) if "ribbon" in r else
             list(blocked(r, r["outer"], adjacent))+r["turns"])
    for i, (lo, hi) in enumerate(remaining(length, swept)):
        if hi-lo < 10:
            continue
        start = f"section/{i}/"
        ends = [(lo, 1), (hi, -1)]
        junction_distances=r.get("crossings",r["junctions"])
        crossing = [lo > .01 and any(s <= lo for s in junction_distances),
                    hi < length-.01 and any(s >= hi for s in junction_distances)]
        if rules.get('district'):
            crossing=[not simple and flag and car>=260 and any(abs(s-at)<4000 for s in junction_distances)
                      for flag,at in zip(crossing,(lo,hi))]
        usable = (hi-lo-80*sum(crossing))/max(1, sum(crossing))
        if usable < 110:
            crossing = [False, False]
        fixed = min(300, usable)+65
        lamp_a = lo+(fixed if crossing[0] else 0)
        lamp_b = hi-(fixed if crossing[1] else 0)
        width = min(300*(scales["zebra"] or 1), usable)
        a = lo+((width+65) if crossing[0] else 0)
        b = hi-((width+65) if crossing[1] else 0)
        for side, sign in SIDES:
            prefix = start+side+"/"
            if bike:
                put(prefix+"bike", "bike", (lo+hi)/2, sign*(half-bike/2), -5.65, hi-lo, bike, 1)
            if scales["edge"] and b-a >= 10:
                put(prefix+"edge", "marking", (a+b)/2, sign*(car-12), -5.46, b-a, 10*scales["edge"], 1, name="edge")
            if not simple and scales["lane"] and b-a >= 10:
                for lane in range(1, lanes):
                    for j in range(int((b-a+300)//600)):
                        put(prefix+f"lane/{lane}/{j}", "marking", a+150+j*600, sign*car*lane/lanes,
                            -5.46, 300, 12*scales["lane"], 1, name="lane")
            if facilities and hi-lo >= 1000:
                count = max(1, round((hi-lo)/2400))
                for j in range(count):
                    x = lo+(j+.5)*(hi-lo)/count
                    x = light_position(x, max(lamp_a+150,lo+j*(hi-lo)/count+150),
                                       min(lamp_b-150,lo+(j+1)*(hi-lo)/count-150),limits[sign])
                    if x is None:
                        continue
                    y = sign*(half+65)
                    base = prefix+f"light/{j}/"
                    put(base+"post", "fixture", x, y, 0, 16, 16, 580, name="lamp")
                    put(base+"arm", "fixture", x, y-sign*92, 570, 21, 204, 12, name="lamp")
                    put(base+"lens", "fixture", x, y-sign*160, 565, 20, 55, 5, "White", "lamp")
        if scales["center"] and b-a >= 10 and car >= 295:
            put(start+"center", "marking", (a+b)/2, 0, -5.46, b-a, 13*scales["center"], 1, "Yellow", "center")
        for k, (s, direction) in enumerate(ends):
            if not crossing[k]:
                continue
            base = start+f"cross/{k}/"
            incoming = -direction if right_hand else direction
            stripes = max(2, int((half*2-24)//92))
            pitch = (half*2-24)/stripes
            if scales["zebra"]:
                for j in range(stripes):
                    put(base+str(j), "marking", s+direction*(10+width/2), (j+.5-stripes/2)*pitch,
                        -5.30, width, pitch*.54, 1, name="zebra")
            if scales["stop"]:
                put(base+"stop", "marking", s+direction*(width+36), incoming*car/2, -5.46,
                    24*scales["stop"], car-26, 1, name="stop")
            arrow = min(scales["arrow"], (car/lanes-32)/104)
            if arrow and b-a >= 300*arrow+90:
                x = s+direction*(width+135+108*arrow)
                for lane in range(lanes):
                    street_markings.arrow(emit,r,base+f"arrow/{lane}/",x,direction,incoming*(lane+.5)*car/lanes,arrow)
            if facilities:
                x, y = s+direction*25, incoming*(half+52)
                put(base+"post", "fixture", x, y, 0, 15, 15, 328, name="signal")
                put(base+"signal", "fixture", x, y, 324, 34, 43, 105, name="signal")
                for j, color in enumerate(("Tile_ar_steel", "Tile_ar_steel", "Red")):
                    put(base+"lens/"+str(j), "fixture", x+direction*18, y, 346+31*j, 3, 24, 22,
                        color, "signal")
    if rules.get('district') and not r["walk"]:return
    for side, sign in SIDES:
        y0, y1 = sorted((sign*half, sign*(half+16)))
        strip = rect(r["a"], r["unit"], 0, length, y0, y1)
        cuts = list(swept) if "ribbon" in r else list(blocked(r, strip, adjacent))+r["turns"]
        # 在过街位置断开路缘。
        for lo, hi in remaining(length, swept):
            if lo > .01:
                cuts.append((lo, min(hi, lo+320)))
            if hi < length-.01:
                cuts.append((max(lo, hi-320), hi))
        for i, (lo, hi) in enumerate(remaining(length, cuts)):
            put(f"{side}/curb/{i}", "curb", (lo+hi)/2, sign*(half+8), -.92, hi-lo, 16, 1)
