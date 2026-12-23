"""既有城市试排 → 原尺地块输入。只有 UE PCG 完成选型、生成并回读后，才发布到工作台。"""
import argparse
from collections import Counter
from contextlib import closing
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import tempfile


def check(value, message):
    if not value:
        raise ValueError(message)


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                                    separators=(",", ":")).encode()).hexdigest()[:20]


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, encoding="utf-8", delete=False) as f:
        json.dump(data, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    Path(f.name).replace(path)


def original(root):
    """只读第七阶段已有项目与暂存。由稳定操作号定位，不把河岸样例当成该街区。"""
    path = Path(root) / "Saved/CityPlanning/Projects"

    def connect(file):
        return closing(sqlite3.connect((path/file).resolve().as_uri()+"?mode=ro", uri=True))

    with connect("index.sqlite3") as db:
        row = db.execute("SELECT p.key,w.version,w.work FROM projects p LEFT JOIN workspaces w ON p.key=w.key "
                         "WHERE p.op=?", ("city-facade-modules-v1",)).fetchone()
        check(row and re.fullmatch("city_[0-9a-f]{12}", row[0]), "未找到立面模块演示工程。")
        key, version, raw = row
        work = json.loads(raw) if raw else {}
    with connect(key+".sqlite3") as db:
        project = json.loads(db.execute("SELECT snapshot FROM revisions ORDER BY revision DESC LIMIT 1").fetchone()[0])["project"]
    check(project["projectId"] == key and project["mapName"] == "CityPhase1Test", "原试排工程或地图不匹配。")
    check(not work.get("draft") or work["revision"] == project["revision"], "暂存与工程版本不同，请先在原工程核对。")
    draft = work.get("draft") or dict(rules=project["street"])
    return project, draft, version


def seed_for(key, seed):
    return int(digest([key, seed])[:8],16) % 2147483646 + 1


def parcel_input(p, building):
    """沿街边在本地 -Y 方向取净矩形。遇到弧线或斜边时逐段内收，禁止越过真实界线。"""
    a,b = p["frontageCm"]
    width = math.dist(a,b)
    check(width > 1, "地块正面宽度不足。")
    x,y = [(a[k]-b[k])/width for k in range(2)]
    mid = [(a[k]+b[k])/2 for k in range(2)]
    poly = p["polygonCm"]
    local = [((px-mid[0])*x+(py-mid[1])*y, (px-mid[0])*y-(py-mid[1])*x) for px,py in poly]
    depth = min(max(d for u,d in local), p["depthCm"])
    # 对不规则地块使用贯穿深度的内接矩形；无法完整容纳时不下发。
    check(depth>0 and len(local)>=3, "地块几何无效。")
    limits = {-1: -width/2, 1: width/2}
    cuts = sorted({0., depth, *(v for _,v in local if 0 < v < depth)})
    for lo, hi in zip(cuts, cuts[1:]):
        if hi-lo < .00001:
            continue
        edges = [(u,v,w,s) for (u,v),(w,s) in zip(local, local[1:]+local[:1])
                 if min(v,s)<(lo+hi)*.5<max(v,s)]
        check(len(edges)==2, "当前地块凹折，不能安全装入整栋。")
        for cut in (lo,hi):
            left,right = sorted(u+(w-u)*(cut-v)/(s-v) for u,v,w,s in edges)
            limits[-1] = max(limits[-1],left)
            limits[1] = min(limits[1],right)
    offset = (limits[1]+limits[-1])*.5
    width = limits[1]-limits[-1]
    check(width>0, "地块内没有可用的沿街面。")
    return dict(id=building["id"], parcelId=p["id"], blockId=p["blockId"], roadId=p["roadId"],
                parcelCm=poly, originCm=[mid[0]+offset*x,mid[1]+offset*y,building["zCm"]],
                yawDegrees=math.degrees(math.atan2(y,x)), frontCm=width, depthCm=depth, floors=building["floors"])


def prepare(project, draft, version=None):
    from . import road_editor
    trial = road_editor.review(project, dict(rules=draft["rules"], releaseIds=draft.get("releaseIds", []),
                                             linkBuildings=bool(draft.get("linked", draft.get("linkBuildings")))))
    check(not trial["issues"], "原街区存在阻断项，请先核对。")
    g = trial["geometry"]
    front = g.get("frontage") or {}
    by_id = {p["id"]: p for p in front.get("parcels", [])}
    lots = [parcel_input(by_id[b["parcelId"]], b) for b in front.get("buildings", [])]
    check(0 < len(lots) <= 240 and len({l["parcelId"] for l in lots})==len(lots), "请先生成 1–240 栋临街建筑。")
    roads = [{k:r[k] for k in ("id","role","positionCm","sizeCm","yawDegrees","streetPart","kind") if k in r}
             for r in g["components"]]
    blocks = [dict(id=b["id"], polygonCm=b["polygonCm"], zCm=b["zCm"]) for b in g["blocks"]]
    check(all(r["kind"] in ("box","asset_mesh") and r.get("assetPath","").split(".")[0] in
              ("","/Game/AI_layout/CityEditor/SM_CityEditor_Wedge") for r in g["components"]), "路面包含暂未支持的形体。")
    rules=draft["rules"]
    seed = int(rules.get("seed",19))
    seed = seed if 0 < seed < 2147483647 else 19
    return dict(lots=lots, roads=roads, blocks=blocks, lanes=front.get("lanes", []), initialSeed=seed,
                projectId=project["projectId"], revision=project["revision"], workVersion=version,
                sourceName=project["name"], roadCount=len(rules["roads"]), parcelCount=len(by_id),
                sourceDigest=digest(rules), layoutDigest=digest([lots,roads,blocks]),
                networkSource=[d.get("source") for d in rules.get("districts",[])],
                replacedEdits=sorted(rules.get("refine",{}).get("edits",{})))


def world_frame(lot, x,y,z):
    a = math.radians(lot["yawDegrees"])
    co,si = math.cos(a), math.sin(a)
    u,v,w = lot["originCm"]
    return [u+co*x-si*y, v+si*x+co*y, w+z]


def offset(lot, row):
    low,high = row["boundsCm"]
    check(high[0]-low[0] <= lot["frontCm"]+.001 and high[1]-low[1] <= lot["depthCm"]+.001,
          "PCG 回读的建筑尺寸超出地块 "+lot["id"])
    return -(low[0]+high[0])/2, -high[1]-min(150., (lot["depthCm"]-(high[1]-low[1]))*.5)


def parts(t):
    yield from t["components"]
    for c in t.get("caps", []):
        yield dict(key="__slab", pivotCm=c["pivotCm"], sizeCm=c["sizeCm"], yawDegrees=c.get("yawDegrees",0))


def interchangeable(t, index, part):
    """按接口列出可换件。石材墙板、窗框和窗衬按层联动，柜窗和百叶逐扇独立选型。"""
    key=part["key"]
    if not t["id"].endswith("_original"):
        for group in (("shop_books", "shop_books_display1", "shop_books_display2"),
                      ("spring_hall", "spring_atelier"),
                      ("cafe_shade_0","cafe_shade_1","cafe_shade_2","cafe_shade_3"),
                      ("hud_lining_0","hud_lining_1","hud_lining_2"),
                      ("spring_temple_lining0","spring_temple_lining1","spring_temple_lining2")):
            if key in group:
                return index+1, group
        match=re.fullmatch(r"spring_(arch|tall)_(core|fit|lining[012])",key)
        if match:
            return 1000000+round(part["pivotCm"][2]), tuple("spring_"+n+"_"+match[2] for n in ("arch","tall"))
    return 0, (key,)


def catalog(root):
    from . import hudson, hudson_templates
    kit = hudson.build(root)
    units = {c["key"]:{k:c[k] for k in ("assetPath","slots","sourceOriginCm","sizeCm")} 
             for b in kit["buildings"] for c in b["components"]}
    candidates = hudson_templates.templates(root)
    check(len({t["id"] for t in candidates}) == len(candidates) > 0,"装配组合编号重复。")
    for t in candidates:
        check(all(c["key"] in units for c in t["components"]), "存在未审核的构件。")
    return dict(units=units, templates=candidates, version=kit["version"], textureCount=kit["textureCount"],
                materialCount=kit["materialCount"], excludedCount=kit["excludedCount"])


def cameras(buildings, bounds):
    lo,hi=bounds
    x,y=[(lo[k]+hi[k])/2 for k in (0,1)]
    span=max(hi[0]-lo[0],hi[1]-lo[1])
    focus = min(buildings, key=lambda r: (abs(math.remainder(r["yawDegrees"],360))>1,
                                         abs(r["originCm"][1]-y)+.4*abs(r["originCm"][0]-x)))
    # 沿街望向地块，不从建筑内部看出去。
    street = dict(eyeCm=world_frame(focus,-830,680,160),aimCm=world_frame(focus,880,-600,640))
    views=dict(all=dict(eyeCm=[x-span*.19,y-span*.72,span*.67+950],
                         aimCm=[x-span*.015,y-span*.06,-span*.097]),street=street,
               roadView=dict(eyeCm=world_frame(focus,-780,690,152),aimCm=world_frame(focus,-100,780,-120)))
    # 在外围优先寻找朝外且有光照的墙面，换种时由本轮实际构件重新算镜头。
    for view,key in (("brickView","cafe_party"),("escapeView","escape_landing_open_r_base")):
        options=[]
        for b in buildings:
            for c in b["components"]:
                if c["key"]!=key or (view=="brickView" and abs(c["pivotCm"][2]-b["originCm"][2])>1):
                    continue
                frame=dict(originCm=c["pivotCm"],yawDegrees=c["yawDegrees"])
                a=math.radians(c["yawDegrees"])
                u,v,_=c["pivotCm"]
                outer=-(u-x)*math.sin(a)+(v-y)*math.cos(a)
                if view=="brickView":
                    eye=world_frame(frame,395,97,163)
                    aim=world_frame(frame,183,0,163)
                else:
                    # 镜头略偏向正门，使正面和侧面同时入画。
                    side=1 if math.sin(math.radians(c["yawDegrees"]-b["yawDegrees"]))>0 else -1
                    eye=world_frame(frame,400+side*1180,1390,320)
                    aim=world_frame(frame,400+side*255,-136,400)
                options.append((outer+span*.72*math.sin(a),dict(eyeCm=eye,aimCm=aim)))
        if options:
            views[view]=max(options,key=lambda pair:pair[0])[1]
    return views,focus["id"]


def readback(plan, kit, seed, indices, measured):
    """逐件对照实际 PCG 变换和母件，记录实际位置，工作台不单独重选模板。"""
    lots=plan["lots"]
    check(len(indices)==len(lots), "地块选择数量不符")
    records, used, variants, forms = [], set(), Counter(), Counter()
    pos_error = angle_error = 0.
    iterator=iter(measured)
    for i,(lot,ix) in enumerate(zip(lots,indices)):
        check(0 <= ix < len(kit["templates"]), "回读组合索引无效")
        t=kit["templates"][ix]
        dx,dy=offset(lot,t)
        obj=[]
        choices={}
        swaps=0
        for j,part in enumerate(parts(t)):
            m=next(iterator,None)
            group,keys=interchangeable(t,j,part)
            check(m and m["key"] in keys,"PCG 实例网格或顺序与选型不同")
            if group:
                ix_key=keys.index(m["key"])
                check(choices.setdefault(group,ix_key)==ix_key,"同一层的窗洞、窗框或窗衬选型不匹配")
                swaps+=m["key"]!=part["key"]
            x,y,z=part["pivotCm"]
            pos_error=max(pos_error,math.dist(world_frame(lot,x+dx,y+dy,z),m["pivotCm"]))
            angle_error=max(angle_error,abs(math.remainder(lot["yawDegrees"]+part["yawDegrees"]-m["yawDegrees"],360)))
            check(pos_error<.05 and angle_error<.01,"PCG 实例变换不符 "+lot["id"])
            slab=part["key"]=="__slab"
            scale=[s/100 for s in part["sizeCm"]] if slab else [1,1,1]
            check(math.dist(m["scale"],scale)<.0001, "PCG 母件缩放不符")
            row=dict(key=m["key"],pivotCm=[round(v,5) for v in m["pivotCm"]],yawDegrees=round(m["yawDegrees"],5),
                     id=lot["id"]+"/hd/"+str(j))
            if slab:
                row["sizeCm"]=part["sizeCm"]
            obj.append(row)
        low,high=t["boundsCm"]
        pts=[world_frame(lot,x+dx,y+dy,z) for x in (low[0],high[0]) for y in (low[1],high[1]) for z in (low[2],high[2])]
        bounds=[[round(limit(p[k] for p in pts),4) for k in range(3)] for limit in (min,max)]
        keys={c["key"] for c in obj if c["key"]!="__slab"}
        used.update(keys)
        forms[t["id"]]+=1
        variant=t["id"]+"-"+digest([c["key"] for c in obj])
        variants[variant]+=1
        name={"bookshop":"街角书店","cafe":"红砖咖啡馆","limestone":"石灰岩老楼","library":"公共图书馆"}[t["style"]]
        rec=dict(lot, title=f'{i+1:02d} · {name}',style=t["style"],templateId=t["id"],targetFloors=lot["floors"],
                 variantId=variant,swapCount=swaps,choiceGroups=len(choices),
                 floors=t["floors"], bays=t["bays"],depthBays=t["depthBays"], boundsCm=bounds,
                 slabCount=len(obj)-len(t["components"]),meshCount=len(keys),instanceCount=len(t["components"]),
                 components=obj)
        records.append(rec)
    check(next(iterator,None) is None, "PCG 生成额外实例")
    bounds=[[limit(b["boundsCm"][i][k] for b in records) for k in range(3)] for i,limit in enumerate((min,max))]
    views,focus=cameras(records,bounds)
    stairs=Counter()
    for b in records:
        yaws={round((c["yawDegrees"]-b["yawDegrees"])%360)%360 for c in b["components"] if c["key"].startswith("escape_")}
        check(not yaws or yaws in ({90},{270}),"外梯必须位于单侧墙面")
        b["stairSide"]="left" if yaws=={90} else "right" if yaws else "none"
        stairs[b["stairSide"]]+=1
    return dict({k:v for k,v in plan.items() if k!="lots"},kit="hudson",version=kit["version"],meshCount=len(kit["units"]),
                materialCount=kit["materialCount"],textureCount=kit["textureCount"],excludedCount=kit["excludedCount"],
                buildings=records,buildingCount=len(records),boundsCm=bounds,usedMeshCount=len(used),
                usedKeys=sorted(used),unusedKeys=sorted(set(kit["units"])-used),
                instanceCount=sum(r["instanceCount"] for r in records),slabCount=sum(r["slabCount"] for r in records),
                variantCount=len(variants),candidateCount=len(kit["templates"]),variants=dict(variants),
                formCount=len(forms),swapCount=sum(r["swapCount"] for r in records),
                stairs=dict(stairs),
                byStyle=dict(Counter(r["style"] for r in records)),byBays=dict(Counter(r["bays"] for r in records)),
                byDepth=dict(Counter(r["depthBays"] for r in records)),byFloors=dict(Counter(r["floors"] for r in records)),
                seed=seed,cameras=views,streetCamera=views["street"],focusId=focus, maxPositionErrorCm=pos_error,
                maxYawErrorDegrees=angle_error,geometryDigest=digest([r["components"] for r in records]))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[3]
    dest=args.out.resolve()
    check(dest.is_relative_to((root/"Saved/Temp").resolve()) and dest.suffix==".json","需要独立测试目录。")
    data=prepare(*original(root))
    kit=catalog(root)
    write_json(dest,data)
    write_json(dest.with_name("candidates.json"),kit)
    print("Hudson",len(data["lots"]),"lots",len(kit["templates"]),"assemblies",data["layoutDigest"])


if __name__=="__main__":
    main()
