"""雨街街具验收。默认只从源数据计算基准和机位，--check 检查交付包，--run 或 --profile 启动独立 UE。"""
from collections import Counter
from copy import deepcopy
from datetime import datetime
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

PROJECT = Path(__file__).resolve().parents[2]
QA = Path("E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213")
DATA = PROJECT/"ArtSource/StreetPropsV4"
KITS = PROJECT/"library/kits/street_props_v4"
OUTPUT = QA/"Saved/StreetQA/StreetReview"
DEFAULT = QA/"Saved/StreetQA/RoadReview/Final/RestoredScene.json"
PREFIX = "/Game/AI_layout/StreetPropsV4/"


def read(file):
    return json.loads(file.read_text("utf-8-sig"))


def write(file, value):
    assert file.resolve().is_relative_to(OUTPUT)
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=1), encoding="utf-8")
    tmp.replace(file)


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()


def offset(point, yaw, x, y, z=0):
    a = math.radians(yaw)
    return [point[0]+x*math.cos(a)-y*math.sin(a),point[1]+x*math.sin(a)+y*math.cos(a),point[2]+z]


def anchors(raw):
    """从原摆位独立重算每个网格的枢轴和缩放，不能将待验收组件本身当成目标。"""
    expected = []
    for key, group in raw["placements"].items():
        for i, c in enumerate(group):
            p, yaw = c["anchorCm"], c["yawDegrees"]

            def add(mesh, point=p, angle=yaw, scale=1):
                expected.append(dict(asset=mesh,origin=point,yaw=angle,scale=[scale]*3,
                                     family=key,placement=i,sourcePart=c["sourcePart"]))

            if key=="KerbRail":
                for j in range(c["count"]+1):
                    add("KerbPost",offset(p,yaw,j*c["pitchCm"],0))
                    if j<c["count"]:
                        add("KerbBeam",offset(p,yaw,(j+.5)*c["pitchCm"]-93,0))
            elif key=="WalkHead":
                add(key)
                # 红色图标绕面板中心翻转，FBX 枢轴仍为灯头安装点。
                if c["state"]=="stop":
                    add("WalkIcon",offset(p,yaw,0,-64.6),yaw+180)
                else:
                    add("WalkIcon")
            elif key=="UtilityLid":
                add(key, scale=(c["radiusCm"]+4)/42)
            else:
                add(key)
                if key=="AvenueLamp" and c["dual"]:
                    add("WalkArm")
    return expected


def cameras(raw):
    """按原件局部坐标指定摄影机。位置、俯仰、偏航、水平视场，单位厘米与度。"""
    result={"Crossing":[0,-70,5400,-89,90,86],"Approach":[4590,0,1220,-26,180,77],
            "Night":[-2480,-1960,1000,0,46,59.84]}

    def look(label,family,index,eye,target,fov):
        item=raw["placements"][family][index]
        p=item["anchorCm"]; a=item["yawDegrees"]
        start=offset(p,a,*eye); end=offset(p,a,*target)
        x,y,z=[b-c for b,c in zip(end,start)]
        pose=[*start,math.degrees(math.atan2(z,math.hypot(x,y))),math.degrees(math.atan2(y,x)),fov]
        result[label]=[round(v,5) for v in pose]

    look("LampStreet","AvenueLamp",0,(600,-620,138),(80,0,515),72)
    look("LampHood","AvenueLamp",0,(590,275,790),(310,0,960),54)
    look("LampBack","AvenueLamp",0,(140,-560,1070),(80,0,854),75)
    look("RailFront","KerbRail",0,(262,-400,106),(262,0,53),66)
    look("RailJoint","KerbRail",0,(252,-98,89),(186,0,60),54)
    look("RailAlong","KerbRail",0,(-185,-100,70),(245,0,48),67)
    look("SignalFront","TrafficHead",0,(0,-392,-56),(0,-26,0),55)
    look("SignalVisor","TrafficHead",0,(208,-240,72),(5,-31,0),59)
    look("SignalBack","TrafficHead",0,(-192,233,58),(0,-7,0),61)
    look("WalkGreen","WalkHead",0,(85,-223,-33),(0,-27,0),48)
    look("WalkRed","WalkHead",3,(-38,-180,-12),(0,-27,0),46)
    look("Button","CrossButton",0,(28,-87,8),(0,-5,0),46)
    look("Bench","SlatBench",0,(-48,-248,86),(0,0,38),64)
    look("Cabinet","Cabinet",0,(-146,-232,153),(0,0,86),57)
    look("Hydrant","Hydrant",0,(-112,-142,71),(0,0,39),57)
    look("PostBox","PostBox",0,(89,-242,133),(0,0,78),58)
    look("Bollard","Bollard",0,(117,-134,82),(0,0,44),56)
    look("Sign","SignPost",0,(166,-345,258),(0,0,262),65)
    look("Flag","StreetFlag",0,(426,-329,370),(0,0,338),68)
    look("Grate","DrainGrate",0,(50,62,102),(0,0,0),45)
    look("Lid","UtilityLid",0,(15,-58,129),(0,0,0),53)
    return result


def by_id(scene):
    rows={c["id"]:c for c in scene["components"]}
    assert len(rows)==len(scene["components"]), "构件 ID 重复"
    return rows


def preflight(scene, out):
    raw=read(DATA/"instances.json")
    tables=list(read(DATA/"meshes.json").values())
    meshes={r["group"]:r for r in tables if r["key"]!="OriginalSignal"}
    supports={r["sourceId"]:r for r in tables if r["key"]=="OriginalSignal"}
    assert len(supports)==4,"需要四份保留支架的数据"
    expected=anchors(raw)
    count=Counter(r["asset"] for r in expected)
    assert set(count)==set(meshes) and len(meshes)==17, "缺少模型导出记录"
    assert len(raw["source"])==298 and sum(map(len,raw["placements"].values()))==217
    base=by_id(scene)
    assert all(c["id"].startswith("rain/street/") for k,c in base.items() if k in raw["source"])
    for k, item in raw["source"].items():
        c=base[k]
        assert item["assetPath"]==c["assetPath"] and math.dist(c["positionCm"],item["positionCm"])<.02,k
        assert math.dist(c["sizeCm"],item["sizeCm"])<.02 and abs(c.get("yawDegrees",0)-item["yawDegrees"])<.01,k
    env,=[c["liveEnvironment"] for c in base.values() if "liveEnvironment" in c]
    assert len(env["localLights"])==63
    assert all("cityDetail" not in c for c in base.values()),"验收样本不可触发建筑入库"
    lights={l["id"]:l for l in env["localLights"]}
    for r in raw["placements"]["AvenueLamp"]:
        key=r["sourcePart"]+"main/wash"
        assert r["hasLight"]==(key in lights),key
        if r["hasLight"]:
            assert math.dist(offset(r["anchorCm"],r["yawDegrees"],343,0,939),lights[key]["positionCm"])<.05,key
    cameras_by_id=cameras(raw)
    summary=dict(stage="plan",sourcePieces=len(raw["source"]),placements=sum(map(len,raw["placements"].values())),
        convexHulls=sum(m["ucx"] for m in tables),metadataSha256=digest(DATA/"meshes.json"),
        placementsSha256=digest(DATA/"instances.json"),
        sourceItems=len(base),families=len(raw["placements"]),meshCount=len(meshes),expected=len(expected),
        byMesh=count,supports=len(supports),poses=len(cameras_by_id),lights=len(lights),buildings=sum(c["kind"]=="city_building" for c in base.values()))
    write(out/"Supports.json",supports)
    write(out/"Plan.json",summary)
    write(out/"Shots.json",cameras_by_id)
    write(out/"Expected.json",expected)
    write(out/"FBX.json",meshes)
    write(out/"Original.json",scene)
    return raw,expected,meshes,summary


def validate(scene, raw, expected, meshes, out, *, index_only=False):
    sys.path[:0]=[str(DATA),str(PROJECT/"Scripts/LevelControl")]
    import live_layout as ll
    import street_rules
    index=read(KITS/"index.json")
    before=by_id(scene)
    assert {k for r in index["replace"] for k in r["sourceIds"]}==set(raw["source"])
    assert len(index["replace"])==179 and sum(len(r["components"]) for r in index["replace"])==359
    import apply_props
    updated=apply_props.patch_scene(deepcopy(scene),index)
    assert apply_props.patch_scene(deepcopy(updated),index)==updated, "重复替换产生额外组件"
    assert apply_props.restore_scene(deepcopy(updated),index)==scene, "替换器未完整还原旧件"
    # 再核对工作台实际发送的逐组恢复快照。后续阶段包含这些快照，验证路网封存也能保留它们。
    import street_props
    patch=street_props.calculate(scene['components'],index,'upgrade')
    assert patch['groups']==179 and not patch['skipped']
    live={**before,**{c['id']:c for c in patch['put']}}
    for key in patch['remove']: del live[key]
    assert by_id(updated)=={k:{t:v for t,v in c.items() if t!=street_props.BACKUP} for k,c in live.items()}
    updated={**scene,'components':list(live.values())}
    after=by_id(updated)
    assert all(after.get(k)==v for k,v in before.items() if k not in raw["source"]), "非街具资产被改写"
    assert updated.get("street")==scene.get("street")
    assert not street_rules.generate(updated["street"],updated["components"])["issues"]
    parts={p["componentId"]:p for p in ll.compile_scene(updated)["parts"]}
    new={k for k,c in after.items() if c!=before.get(k)}
    assert all(k.startswith("rain/street/") for k in new)
    inventory={k for k in new if after[k].get("assetPath","").startswith(PREFIX)}
    errors=[]
    maxima=[0.,0.,0.,0.]
    def xyz(key,field):
        return [parts[key][field][a] for a in "xyz"]
    for target in expected:
        spec=meshes[target["asset"]]
        options=[k for k in inventory if parts[k]["meshPath"]==spec["assetPath"]]
        def dist(k):
            return math.dist(xyz(k,"position"),target["origin"])
        if not options:
            errors.append([target["sourcePart"],target["asset"],"missing"])
            continue
        key=min(options,key=dist)
        inventory.remove(key)
        target["id"]=key
        rot=abs((parts[key]["rotation"]["yaw"]-target["yaw"]+180)%360-180)
        scale=math.dist(xyz(key,"scale"),target["scale"])
        mismatch=max(math.dist(after[key][a],spec[a]) for a in ("sourceOriginCm","sourceSizeCm"))
        maxima=[max(a,b) for a,b in zip(maxima,[dist(key),rot,scale,mismatch])]
        if dist(key)>.06 or rot>.02 or scale>.001 or mismatch>.03:
            errors.append([key,dist(key),rot,scale,mismatch])
    support=sorted(new-{r.get("id") for r in expected})
    targets=read(out/"Supports.json")
    write(out/"Coverage.json",dict(errors=errors,support=support,extra=sorted(inventory-set(targets)),
        groups=len(index["replace"]),source=len(raw["source"]),new=len(new),
        indexSha256=digest(KITS/"index.json"),primaryMaxErrors=dict(zip(
            ["positionCm","yawDegrees","scale","sourceBoundsCm"],maxima))))
    assert not errors, f"摆位、网格、缩放或角度偏差 {len(errors)} 处，详见 Coverage.json"
    assert set(support)==set(targets),support
    for k,row in targets.items():
        assert parts[k]["meshPath"]==row["assetPath"] and math.dist(xyz(k,"position"),row["anchorCm"])<.06,k
        assert abs(parts[k]["rotation"]["yaw"])<.02 and math.dist(xyz(k,"scale"),[1,1,1])<.001,k
    for k in new:
        mesh=after[k]["assetPath"].split(".")[0]
        assert mesh.startswith("/Game/AI_layout/") and ".." not in mesh
        if not index_only:assert (PROJECT/"Content"/(mesh[6:]+".uasset")).is_file(),mesh
    write(out/"Expected.json",expected)
    write(out/"Upgraded.json",updated)
    put=[after[k] for k in sorted(new)]
    remove=sorted(set(before)-set(after))
    write(out/"Patch.json",dict(put=put,remove=remove))
    return dict(updated=len(after),put=len(put),remove=len(remove),support=len(support))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    action=p.add_mutually_exclusive_group()
    action.add_argument("--prepare",action="store_true")
    action.add_argument("--rehearse",action="store_true",help="用已发布索引在临时浏览器工作区走四阶段，不启动 UE")
    action.add_argument("--check",action="store_true")
    action.add_argument("--run",action="store_true")
    action.add_argument("--profile",action="store_true",help="只在隔离副本中交替测量原件与重建版的帧耗和纹理驻留")
    p.add_argument("--scene",type=Path,default=DEFAULT,help="仅支持 E 盘隔离副本中带原街家具的场景")
    p.add_argument("--full",action="store_true",help="恢复后也拍全套机位")
    p.add_argument("--walk",action="store_true",help="在隔离副本恢复新街具后使用第三人称模板走测 11 条路线")
    p.add_argument("--candidate-lod",action="store_true",help="仅在独立副本临时加载已审核的分级网格，结束后复核恢复哈希")
    args=p.parse_args()
    if args.candidate_lod and not (args.run or args.profile):
        p.error("--candidate-lod 需要 --run 或 --profile")
    assert __debug__ and QA.resolve()==QA and OUTPUT.resolve().is_relative_to(QA)
    assert args.scene.resolve().is_relative_to(QA) and args.scene.suffix==".json"
    out=OUTPUT/datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    out.mkdir(exist_ok=False,parents=True)
    print(out,flush=True)
    scene=read(args.scene)
    raw,expected,meshes,summary=preflight(scene,out)
    print(summary,flush=True)
    if args.check or args.run or args.profile:
        print(validate(scene,raw,expected,meshes,out),flush=True)
    if args.rehearse:
        import verify_street_v4_runner as runner
        print(validate(scene,raw,expected,meshes,out,index_only=True),flush=True)
        runner.rehearsal(PROJECT,out)
    if args.run or args.profile:
        import verify_street_v4_runner as runner
        runner.run(PROJECT,QA,out,args.full,args.walk,profile=args.profile,candidate_lod=args.candidate_lod)


if __name__=="__main__":
    main()
