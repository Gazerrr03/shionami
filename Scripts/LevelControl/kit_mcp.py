"""只读检索 Sensei 套件，按端口串联母件，在现有工作台提案。"""
import re
import math

import city_mcp as city
from kit_facade import KIT, catalog, FOLDER
import live_layout as ll
import whitebox_server
from sensei_bridge import node, read

TOOLS = {
    "layout_kit_catalog": (
        "查看现代城市立面库的母件、拼装接口、示例、Blender 文件和几何复验结果。按 id 查看其中一个母件。",
        city._object({"id":city._text()})),
    "layout_kit_assemble": (
        "按 sequence 或 example 生成单层立面组，自动对接入口和出口。positionCm 为整体外包底面中心，"
        "角度单位度，外侧初始朝 -Y。默认只试算。写入只可新建或替换未锁定的同名套件，"
        "需 write=true、draftId、revision、opId、version，仍需工作台预览并确认。",
        city._object({
            "id":city._text(),"name":city._text(42),"sequence":dict(type="array",minItems=1,maxItems=80,items=city._text()),
            "example":city._text(),"positionCm":dict(type="array",minItems=3,maxItems=3,
                items=city._number(-1000000,1000000)),"yawDegrees":city._number(-360,360),
            "style":city._object({"material":city._choice(('marso','concrete','metal','stone','brick')),
                                  "color":city._HEX,"accent":city._HEX}),"nightPercent":city._number(0,100,True),
            "write":dict(type="boolean",default=False), "draftId":city._text(),
            "opId":city._text(),"revision":city._VERSION,"version":city._VERSION
        },"id"))
}


def call(name,args):
    city._check(args,TOOLS[name][1],name)
    data,parts=catalog()
    if name=="layout_kit_catalog":
        result={k:data[k] for k in ("id","version","unit","heightCm","thicknessCm")}
        if "id" in args and args["id"] not in parts:
            raise ValueError("没有这个母件")
        report=read(FOLDER/"reopen.json")
        result.update(parts=[{k:v for k,v in p.items() if k not in ("modules","rings")} for k0,p in parts.items()
                             if "id" not in args or k0==args["id"]],
                      examples=[{k:v for k,v in e.items() if k!="placements"} for e in data["examples"]],
                      library=str(FOLDER/(KIT+".blend")),contract=str(FOLDER/"kit.md"),
                      checks={k:report[k] for k in ("masters","compatiblePairs","maxOffsetMm","maxAngleDeg","maxUVRatio")})
        return result
    if ("sequence" in args)==("example" in args):
        raise ValueError("请指定 sequence 或 example 其中一项")
    key=args["id"]
    if (not re.fullmatch(r"[\w][\w./-]*",key)
        or any(s in ("", ".", "..", "__proto__", "prototype", "constructor") for s in key.split("/"))):
        raise ValueError("请指定有效的装配组 ID")
    if args.get("style",{}).get("material")=="original":
        raise ValueError("新立面请选择金属、石板、混凝土或砖材质")
    write=args.get("write",False)
    if write and not all(k in args for k in ("draftId","revision","opId","version")):
        raise ValueError("写入须提供 draftId、revision、opId 和 version")
    try:
        snap=whitebox_server.call("snapshot",{})
    except (OSError,RuntimeError,FileNotFoundError) as exc:
        if write:raise RuntimeError("请先启动工作台") from exc
        snap=None
    old=None
    proposal={k:args[k] for k in ("id","sequence","example","positionCm","name","style","yawDegrees","nightPercent") if k in args}
    if snap:
        old=next((c for c in snap["components"] if c["id"]==key),None)
        if old:
            if old.get("kind")!="city_kit" or old.get("locked") or old.get("generatedBy"):
                raise ValueError("请使用新 ID 或选择未锁定的立面装配组")
            proposal.update(prior=old)
            proposal.setdefault("name",old.get("editorLabel",key))
            proposal.setdefault("positionCm",[*old["positionCm"][:2],old.get("elevationCm",old["positionCm"][2])])
            proposal.setdefault("yawDegrees",old.get("yawDegrees",0))
            proposal["style"]={**old["cityStyle"],**proposal.get("style",{})}
    solution=node(proposal)
    c=solution["component"]
    if "cityKit" not in c:raise ValueError("未生成装配序列")
    spec=ll.city_building.validate(c,ll.component_size(c))
    # 对外返回世界端口，避免按包围盒推算下一个件的坐标。
    h=math.radians(c["yawDegrees"])
    co,si=math.cos(h),math.sin(h)
    ox,oy,oz=c["positionCm"]
    def rotate(x,y,z):
        return [round(x*co-y*si,6),round(x*si+y*co,6),z]
    def world(p):
        x,y,z=p["xyz"]
        dx,dy=solution["offsetCm"]
        a,b,d=rotate(x-dx,y-dy,z)
        return dict(p,xyz=[ox+a,oy+b,oz+d],normal=rotate(*p["normal"]))
    result=dict(id=key,kit=KIT,sequence=c["cityKit"]["sequence"],positionCm=c["positionCm"],sizeCm=c["sizeCm"],
                closed=solution["closed"],portsWorld=[world(p) for p in solution["ports"]],
                yawDegrees=c["yawDegrees"],style=c["cityStyle"],nightPercent=c["cityNight"],instances=spec["count"],rooms=spec["rooms"],written=False)
    if snap is None:
        return dict(result,service="offline",message="离线试算，未核对草稿占用")
    versions={key:snap["versions"].get(key,0)}
    ref=dict(draftId=snap["draftId"],revision=snap["revision"],version=versions[key])
    if any(k in args and args[k]!=v for k,v in ref.items()):
        raise ValueError("装配草稿已变化，请重新试算")
    request=dict(action="patch",strictRevision=True,versions=versions,put=[c],remove=[],opId=args.get("opId","trial"),
                 draftId=ref["draftId"],revision=ref["revision"])
    city._preflight(snap,request)
    result.update(ref)
    if write:
        if snap["base"]!=snap["current"] or any(i.get("kind")=="placementConflict" for i in snap.get("issues",[])):
            raise ValueError("工作台需要重新加载草稿")
        receipt=whitebox_server.call("edit",request)
        result.update(written=True,revision=receipt["revision"],version=receipt["versions"][key],
                      message="已写入草稿，请预览空间占用并确认，等待 UE 回执")
    return result
