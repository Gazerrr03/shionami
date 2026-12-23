"""通用蓝图执行器MCP：文件数据通道，没有项目C++或控制台Actor绑定。"""
import base64
import json
import sys
import layout_state
import kit_registry
import unified_layout
import whitebox_server
import city_mcp
import mass_ai
import blender_workflow
import kit_mcp
from live_layout import KINDS, MODULES_CM, SNAP_CM, PROJECT, RECEIPT, read_scene, submit

OBJECT = {"type":"object"}


def schema(fields, required):
    return {"type":"object","properties":fields,"required":required,"additionalProperties":False}


TOOLS = {
    **city_mcp.TOOLS,
    **mass_ai.TOOLS,
    **blender_workflow.TOOLS,
    **kit_mcp.TOOLS,
    "layout_room": (
        "在用户显式连接 MCP 的室内平面上协作。list 查会话，read 传 view 读眼前楼层与当前版本，"
        "preview 传 view、version 和 proposal 生成可撤销候选，之后 read 核对 receipt。只预览，无写入权限。"
        "出图 proposal={layout:'gray'或'rooms',rooms:[{name,count,areaM2,window}],corridorCm,doorWidthCm}，"
        "展厅、展销、体验用 gray。局部精修 proposal={edits:[{op,id,text,cm}]}，"
        "op=zone 改灰空间铺地 text=wood/stone/soft/outline，name 改名，swap 与 text 中 id 对换用途，"
        "moveX/moveY 平移灰空间，east/west/north/south 外扩，inset 收边，shiftWall 沿正轴平移正交墙，单位 cm。"
        "door 移门增量，width 门宽绝对值，hinge/swing 翻转门。门 id 为 墙id/门id。finish 设置墙材质 text。",
        schema({"action":{"type":"string","enum":["list","read","preview"]},"view":{"type":"string"},
                "version":{"type":"integer"},"proposal":OBJECT},["action"])),
    "layout_capabilities": ("查看参数构件、单位和高度支持。",schema({},[])),
    "layout_status": ("读取最近一次蓝图完成回执的摘要。",schema({},[])),
    "layout_scene": ("读取保存的参数场景。",schema({},[])),
    "layout_planning": ("读取场景、吸附尺度、草图和手工移动的连带检查，缺省读取 NewMap。",
                        schema({"map":{"type":"string","enum":["NewMap"]}},[])),
    "layout_sketch": ("读取用户在 P 键平面图中绘制的世界厘米矢量参考，缺省读取 NewMap。",
                      schema({"map":{"type":"string","enum":["NewMap"]}},[])),
    "layout_preview": ("在游戏里叠加青色空间框架，detail 为 true 时逐件显示模数、楼梯和裁切件。",schema({"scene":OBJECT,"detail":{"type":"boolean"}},["scene"])),
    "layout_apply": ("原子提交整个参数场景并等待蓝图完成；位置尺寸单位为厘米。",schema({"scene":OBJECT},["scene"])),
    "layout_upsert": ("按稳定id增加、替换或调整参数构件。",schema({"component":OBJECT},["component"])),
    "layout_delete": ("按稳定id删除构件。",schema({"id":{"type":"string"}},["id"])),
    "layout_observe": ("只读截取当前播放视口，保留草案和预览。",schema({},[])),
    "layout_draft": ("读取白盒草案及对象版本，可限定构件 ID。", schema({"ids":{"type":"array","items":{"type":"string"}}},[])),
    "layout_patch": ("向白盒逐笔发送线或构件。versions 必须包含本笔所有 ID，新建填 0，删除后使用墓碑版本。",
                     schema({"draftId":{"type":"string"},"opId":{"type":"string"},"versions":OBJECT,
                             "put":{"type":"array","items":OBJECT},"remove":{"type":"array","items":{"type":"string"}}},
                            ["draftId","opId","versions"])),
    "layout_proposal": ("预览或取消草案，正式确认在网页完成。",schema({"action":{"enum":["preview","cancel"]},
                         "draftId":{"type":"string"},"revision":{"type":"integer"}},["action","draftId","revision"])),
    "layout_catalog": ("按系列、名称或用途查当前可用库。", schema({"query":{"type":"string"}},[])),
    "layout_audit": ("检查构件分组、缺件、覆盖项与楼梯中心线净空。",schema({"components":{"type":"array","items":OBJECT}},["components"])),
    "layout_dependencies": ("列出指定包的在用引用。",schema({"name":{"type":"string"}},["name"])),
    "layout_library": ("解析库件供草案提案使用。",schema({"key":{"type":"string"},"instance":{"type":"string"},
                         "originCm":{"type":"array","items":{"type":"number"}}},["key","instance"])),
}


def handle(name,args):
    if name in mass_ai.TOOLS:
        return mass_ai.call(name, args)
    if name in city_mcp.TOOLS:
        return city_mcp.call(name, args)
    if name in blender_workflow.TOOLS:
        return blender_workflow.status(args)
    if name in kit_mcp.TOOLS:
        return kit_mcp.call(name,args)
    if name == "layout_room":
        if args.get("action") not in ("list", "read", "preview"):
            raise ValueError("室内协作仅允许读取或预览。")
        return whitebox_server.call("plan-ai",args)
    if name == "layout_audit":
        from layout_audit import inspect
        return inspect(args["components"])
    if name == "layout_draft":
        return whitebox_server.call("snapshot",args)
    if name in ("layout_patch","layout_proposal"):
        if name == "layout_proposal" and args.get("action") not in ("preview","cancel"):
            raise ValueError("需在工作台确认")
        return whitebox_server.call("edit", {**args,"action":"patch"} if name=="layout_patch" else args)
    if name == "layout_catalog":
        return {"packages":kit_registry.packages(),"entries":unified_layout.library_catalog(args.get("query","")),
                "revision":layout_state.revisions()["catalog"]}
    if name == "layout_dependencies":
        return {"references":kit_registry.references(args["name"])}
    if name == "layout_library":
        return unified_layout.library_design(args["key"],args.get("originCm"),args["instance"])
    if name == "layout_observe":
        return {"content":[{"type":"image","mimeType":"image/png","data":base64.b64encode(layout_state.observe().read_bytes()).decode("ascii")}]}
    if name in ("layout_preview","layout_apply","layout_upsert","layout_delete"):
        with layout_state.write_lock():
            return dispatch(name,args)
    return dispatch(name,args)


def dispatch(name,args):
    if name == "layout_capabilities":
        return {"kinds":KINDS,"moduleSizesCm":MODULES_CM,"snapChoicesCm":SNAP_CM,"units":"cm","positionReference":"底面中心","independentHeight":True,"previewKeepsSolids":True,"cppCompileRequired":False}
    if name in ("layout_sketch", "layout_planning"):
        map_name = args.get("map", "NewMap")
        if map_name != "NewMap":
            raise ValueError("未知工作台地图")
        root = PROJECT / "Saved/LiveLayout/NewMap"
        if name == "layout_planning":
            from placement_review import planning_context
            return {"map": map_name, **planning_context(root)}
        path = root / "sketch.json"
        data = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {"version":1,"units":"cm","shapes":[]}
        return {"map":map_name, **data}
    scene = read_scene()
    if name == "layout_scene": return scene
    if name == "layout_status":
        r=json.loads(RECEIPT.read_text(encoding="utf-8-sig"));return {"requestId":r["requestId"],"sequence":r["sequence"],"preview":r["preview"],"partCount":len(r["parts"])}
    if name in ("layout_preview","layout_apply"): return submit(args["scene"],preview=name=="layout_preview",detail=args.get("detail",False))
    if name=="layout_upsert":
        item=args["component"];scene["components"]=[c for c in scene["components"] if c["id"]!=item["id"]]+[item]
    elif name=="layout_delete": scene["components"]=[c for c in scene["components"] if c["id"]!=args["id"]]
    else: raise ValueError("未知工具")
    return submit(scene)


def main():
    for line in sys.stdin.buffer:
        message=json.loads(line)
        if "id" not in message: continue
        method=message["method"]
        if method=="initialize": result={"protocolVersion":"2025-11-25","capabilities":{"tools":{}},"serverInfo":{"name":"live-layout-59","version":"2.0.0"}}
        elif method=="tools/list": result={"tools":[{"name":n,"description":d,"inputSchema":s} for n,(d,s) in TOOLS.items()]}
        elif method=="ping": result={}
        elif method=="tools/call":
            try:
                data=handle(message["params"]["name"],message["params"].get("arguments",{}))
                result=data if "content" in data else {"content":[{"type":"text","text":json.dumps(data,ensure_ascii=False)}]}
            except Exception as error: result={"isError":True,"content":[{"type":"text","text":str(error)}]}
        else: result={}
        sys.stdout.buffer.write((json.dumps({"jsonrpc":"2.0","id":message["id"],"result":result},ensure_ascii=False)+"\n").encode("utf-8"));sys.stdout.buffer.flush()


if __name__=="__main__":main()
