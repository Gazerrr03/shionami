"""离屏验证专用。复用当前街坊规划求解器，固定协议输入，不访问正在使用的工程与服务。"""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import frontage, road_editor, district_network, roads
from CityPlanning.project import SAMPLE


def refined(geometry,studio=False):
    """取实际南园街首排做精修测试，包含缺件、合顶、错位门、穿廊和回传体量。"""
    from CityPlanning import refinement
    from copy import deepcopy
    config = deepcopy(refinement.DEFAULT)
    refinement.decorate(geometry,config)
    line = sorted((b for b in geometry["frontage"]["buildings"] if b["roadId"]=="garden-south"),
                  key=lambda b:b["doorCm"][0])[:6]
    tests = [dict(floors=3,facade="stone",interior="office",bays=3,doorPct=25,servicePct=73,
                  p1=dict(digest="6"*24,format="obj",widthCm=1030,depthCm=960,heightCm=990)),
             dict(floors=4,facade="brick",bays=4,interior="residential",partner=line[2]["id"]),
             dict(floors=4,facade="brick",bays=5,interior="shop",partner=line[1]["id"]),
             dict(floors=5,facade="modern",roof="equipment",bays=4,interior="shop",corridor="both",
                  doorPct=35,servicePct=35),
             dict(floors=3,facade="stone",roof="flat",bays=3,interior="office",doorPct=72,servicePct=20),
             dict(floors=2,part="missing/test-panel")]
    if studio:
        # 道具编号只用于将图内实测结果对应回已有对象，坐标为楼栋局部的宽深百分比。
        def prop(n,floor,kind,x,y,turn):
            return dict(id=f"p_{n:08x}",floor=floor,kind=kind,x=x,y=y,turn=turn)
        tests[2]["studio"] = dict(sign="blade",windows=[dict(floor=2,bay=2,kind="wide")],
                                  levels=[dict(floor=3,use="office")],props=[])
        tests[3]["studio"] = dict(sign="awning",
            windows=[dict(floor=z,bay=i+1,kind=k) for z,types in (
                (2,("wide","wide","wide","wide")),
                (3,("balcony","narrow","narrow","balcony")),
                (4,("solid","wide","balcony","narrow")),
                (5,("balcony","wide","wide","balcony"))) for i,k in enumerate(types)],
            levels=[dict(floor=i,use=k) for i,k in enumerate(("shop","residential","office","none"),2)],
            props=[prop(1,0,"ac",20,24,0),prop(2,0,"vent",54,69,1),prop(3,0,"tank",80,35,2),
                   prop(4,1,"table",63,24,0),prop(5,2,"bed",17,16,1),prop(6,2,"sofa",65,20,3),
                   prop(7,1,"shelf",13,15,2)])
        tests[4]["studio"] = dict(sign="board",windows=[dict(floor=2,bay=2,kind="balcony")],
                                  levels=[],props=[prop(8,1,"table",44,22,1)])
        # 沿西园街朝向与南园街垂直，核验转向后的实际世界包围盒。
        side = next(b for b in geometry["frontage"]["buildings"] if b["roadId"]=="garden-west")
        config["edits"][side["id"]] = dict(anchor=side["anchor"],studio=dict(
            sign="none",windows=[],levels=[],props=[prop(9,0,"vent",50,28,3),prop(10,1,"sofa",30,56,1)]))
    for row,values in zip(line,tests):
        config["edits"][row["id"]] = dict(values,anchor=row["anchor"])
    refinement.validate(config)
    issues = refinement.decorate(geometry,config)
    if [i["code"] for i in issues] != ["MISSING_PART"]:
        raise ValueError(issues)


def packet(district_lines=None, *, detail=False,studio=False):
    detail = detail or studio
    project = json.loads(SAMPLE.read_text(encoding="utf-8-sig"))["project"]
    project["results"] = {}
    rules = frontage.example()
    if detail:
        rules["frontage"]["gapCm"] = 0
    if district_lines is not None:
        options = dict(id="d_1234abcd",boundsCm=[-9800,-21800,20600,-3000],blockWidthCm=9600,blockDepthCm=8200,
                       pattern="grid",branches=True,exit="north",seed=19)
        original = roads.initial_rules(project)["roads"]
        grid = district_network.prepare(options)
        rules["roads"] = original + district_network.generate(options,grid,district_lines,original)
    solved = road_editor.review(project, {"rules":rules})
    if solved["issues"]:
        raise ValueError(solved["issues"])
    geometry = solved["geometry"]
    road_fields = ("id","generatedBy","role","kind","streetPart","positionCm","sizeCm","yawDegrees","planFootprintsCm")
    building_fields = ("id","parcelId","blockId","roadId","footprintCm","zCm","doorCm","streetCm","heightCm","floors")
    if detail:
        refined(geometry,studio)
        building_fields += ("detail",)
    return dict(roadComponents=[{k:p[k] for k in road_fields if k in p} for p in geometry["components"]],
                frontageBuildings=[{k:b[k] for k in building_fields} for b in geometry["frontage"]["buildings"]],
                frontageGround=frontage.ground(geometry, rules["frontage"]), pcg=rules["pcg"])


def module_packet():
    """共用真实模型，覆盖穿廊、合顶、重点体块、白模保留以及四面换型。"""
    from CityPlanning import facade_modules
    source = packet(detail=True)
    buildings = source["frontageBuildings"]
    strip = sorted((b for b in buildings if b["roadId"]=="garden-south" and 8000<b["doorCm"][0]<13000),
                   key=lambda b:b["doorCm"][0])
    selected = strip[0]
    for b,material in zip(strip,("brick","stone","modern","auto"),strict=True):
        b["detail"]["facade"]=material
    for row in buildings:
        changes = {"front/f2/b1":"balcony","front/f2/b3":"solid","front/f3/b3":"balcony",
                   "right/f2/b1":"solid","rear/f1/b1":"shop","left/f2/b1":"balcony"} if row is selected else {}
        facade_modules.configure(row,changes)
    return source


if __name__ == "__main__":
    host = Path(sys.argv[1]).resolve()
    if host not in [ROOT / "Saved/Temp" / area / "LL59_ExportQA_River" for area in ("CityPhase1UE","CityPhase7UE","CityPhase7ArtUE")]:
        raise ValueError("样例必须写入独立 QA 工程")
    output = host / "Saved/Temp/phase3-packet.json"
    output.write_text(json.dumps(packet(), allow_nan=False, separators=(",",":")), encoding="utf-8")
    output.with_name("phase5-packet.json").write_text(json.dumps(packet(detail=True),allow_nan=False,
                                                                separators=(",",":")),encoding="utf-8")
    if host.parent.name in ("CityPhase7UE","CityPhase7ArtUE"):
        output.with_name("phase7-packet.json").write_text(json.dumps(packet(studio=True),allow_nan=False,
                                                                    separators=(",",":")),encoding="utf-8")
    if host.parent.name=="CityPhase7ArtUE":
        output.with_name("phase7-modules.json").write_text(json.dumps(module_packet(),allow_nan=False,
                                                                         separators=(",",":")),encoding="utf-8")
