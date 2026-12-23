"""建筑 MCP。读取工作台快照，调用网页同款求解器，写入仅通过带版本校验的草案补丁。"""
import json
import os
from pathlib import Path
import re
import subprocess

import city_building as city
import draft_workspace
import kit_registry
import live_layout as ll
import site_terrain
import street_rules
import whitebox_server
import city_envelope as env

HERE = Path(__file__).resolve().parent


def _object(fields, *required):
    return dict(type="object", properties=fields, required=list(required), additionalProperties=False)


def _text(limit=96):
    return dict(type="string", minLength=1, maxLength=limit)


def _number(lo, hi, integer=False):
    return dict(type="integer" if integer else "number", minimum=lo, maximum=hi)


def _choice(items):
    return dict(type="string", enum=list(items))


# 基础范围与 UE 协议共用。开间、内收及附楼剩余空间由 Web/city_form.js 进一步校验。
_MINIMA = {"radiusCm": 40, "recessCm": 120, "annexWidthCm": 180, "annexDepthCm": 250, "annexFloors": 1}
_PARAMS = _object({
    **{k: _number(_MINIMA.get(k, lo), hi, k in {"floors", "bays", "annexFloors"})
       for k, (lo, hi) in city.LIMITS.items()},
    **{k: _choice(v) for k, v in city.ENUMS.items()}, "canopy": {"type": "boolean"},
    "priority": _choice(city.PRIORITIES), "interior": _choice(city.INTERIORS),
    "facadeFinish": _choice(("standard","street")),
    "signType": _choice(city.SIGN_TYPES), "signWidthCm": _number(80,2400),
    "signText": dict(_text(10),pattern=city.SIGN_TEXT.pattern),
})
_HEX = {"type": "string", "pattern": r"^#[a-fA-F0-9]{6}$"}
_STYLE = _object({"material": _choice(city.FINISHES), "color": _HEX, "accent": _HEX})
_VERSION = _number(0, 2**53-1, True)
_CORE = _object({
    "id":dict(_text(24),pattern="^[a-z][a-z0-9_-]{0,23}$"), "kind":_choice(("stairs","lift")),
    "xCm":_number(-15000,15000,True), "yCm":_number(-15000,15000,True), "yawDegrees":_number(-180,180,True),
    "fromFloor":_number(1,40,True), "toFloor":_number(1,40,True), "spec":city.city_access.spec_schema()
}, "id","kind","fromFloor","toFloor")
_ACCESS = _object({
    "version":_number(1,1,True),
    "openFloors":dict(type="array",minItems=0,maxItems=40,items=_number(1,40,True)),
    "cores":dict(type="array",minItems=0,maxItems=12,items=_CORE)
}, "version","openFloors","cores")
_PLAN_RULES = _object({
    "direction": _choice(("auto","long","cross")), "minWidthCm": _number(90,600,True),
    "wallCm": _number(8,25,True), "requireFacade":{"type":"boolean"},
    "units": _number(0,8,True), "mirror":{"type":"boolean"},
    **{k:_number(0,100,True) for k in ("areaWeight","lightWeight","shapeWeight","areaTolerance")}
})
def _limits(pairs):
    return {k:_number(lo,hi,True) for k,(lo,hi) in pairs.items()}


_FACE = _object({
    "id":dict(_text(32),pattern=env.FACE_ID.pattern), "color":_HEX,
    "fromFloor":_number(1,40,True),"toFloor":_number(1,40,True),
    **{k:_choice(opts) for k,opts in env.FACE_VALUES.items()}, **_limits(env.FACE_LIMITS)
}, "id")
_UID = dict(_text(12), pattern="^"+env.PIECE_UID.pattern+"$")
_PIECE = _object({
    **_FACE["properties"], "uid":_UID, "name":_text(24), "enabled":{"type":"boolean"},
    **{k:_choice(opts) for k,opts in env.PIECE_VALUES.items()}, **_limits(env.PIECE_LIMITS)
})
_ZONE = _object({
    "id":_choice(env.ZONE_IDS), "material":_choice(env.MATERIALS), "color":_HEX,
    "fromFloor":_number(1,40,True), "toFloor":_number(1,40,True)
}, "id","fromFloor","toFloor","material","color")
_ROOF = _object({
    **{k:_choice(opts) for k,opts in env.ROOF_VALUES.items()}, **_limits(env.ROOF_LIMITS),
    **{k:{"type":"boolean"} for k in sorted(env.ROOF_FLAGS)}, "color":_HEX, "heightCm":_number(35,300,True),
    "mode":_choice(("none","garden","equipment"))
})
_OPENINGS = _object({
    "style":_choice(("none",*env.OPENING_STYLES)), "fromFloor":_number(2,40,True),
    **_limits(env.OPENING_LIMITS)
})
_ENVELOPE_FIELDS = {
    "face":_FACE, "faces":dict(type="array",minItems=0,maxItems=128,items=_FACE),
    "piece":_PIECE, "removePiece":_UID,
    "pieces":dict(type="array",minItems=0,maxItems=128,items=dict(_PIECE,required=["uid","id","kind"])),
    "zones":dict(type="array",minItems=0,maxItems=2,items=_ZONE),
    "roof":_ROOF, "openings":_OPENINGS,
}
TOOLS = {
    "layout_buildings": (
        "读取白盒草稿中的建筑。query 按等级、招牌、楼名、街区、ID 筛选，id 按楼号或任一成员查详情。"
        "坐标与尺寸单位为厘米，原楼参数是改建估算。",
        _object({"query": {"type": "string", "maxLength": 96}, "id": _text()})),
    "layout_building": (
        "单栋试算，默认不写入。style 保留几何换色，form 参数改建并保留原件，create 用新 ID 建楼，"
        "grade 仅设置 params.priority，原楼保留网格。P1 重点楼用 form 配置 interior 为 lobby、shop 或 facade，"
        "P2 定制楼支持 signText、signType、signWidthCm，P3 通用。"
        "access 为已有 P1 体块或叠加外皮设置完整 cityAccess 通行计划。openFloors 从 1 层递增，"
        "cores 使用楼体局部厘米和度，试算省略成对的 xCm、yCm 可推荐位置；提交用返回的 apply 对象。"
        "plan 按 brief 在 P1 开放楼层 floor 排房间和门，variant 0 至 7，覆盖已有分隔需 replacePlan=true。"
        "planMode=floor 按整层范式补入共享空间或住宅套型，planMode=brief 仅排清单（默认）。"
        "planLayout 默认为 auto，零售展览自动使用灰空间，gray 开放铺地，rooms 实体围合。"
        "planRules 可设房间最小净宽、墙厚、临墙、面积容差和面积/临墙/方正权重。户数与轴向仅适用于整层。"
        "envelope 编辑 P1/P2 参数楼。按 layout_buildings 详情 faceOptions 选面。face 按 id 和起层修改单段，"
        "faces 数组完整替换所有立面分段。piece 按 uid 改一行，自动迁移该面旧内收和装饰。新增传 id 和 kind，省略 uid 自动分配，返回 pieceUid。"
        "同面同层的启用构件沿面 startPct 至 endPct 不得重叠。project 外挑 80–300、bay 凸窗 30–180、其他进深 120–450 厘米。"
        "removePiece 传 uid 删除一行。pieces 完整替换全楼构件表。zones 完整替换裙房 podium 和顶部 crown 色区，分别从首层起、到顶层止。"
        "染色依次取构件、立面、色区、整栋。roof.mode 选 garden、equipment 或 none。"
        "openings.style 选 single、double、transom 或 none 控制高层视差窗。未指定项保留。"
        "form 的 params.facadeFinish 可选 street 临街精修或 standard 常规。"
        "restore 恢复原件。params 和 style 只传改动项。totalCm 含女儿墙，不与层数或层高同传。"
        "write=true 须带 draftId、revision、opId，versions 可用试算值，省略时取同一版本快照。"
        "仅写草稿，仍需在工作台预览并确认。",
        _object({
            "action": _choice(("style", "form", "create", "restore", "grade","access","plan","envelope")), "id": _text(), "name": _text(42),
            "floor":_number(1,40,True),"brief":_text(400),"variant":_number(0,7,True),"replacePlan":{"type":"boolean"},
            "planLayout":_choice(("auto","gray","rooms")), "planMode":_choice(("floor","brief")), "planRules":_PLAN_RULES,
            "cityAccess": _ACCESS,
            **_ENVELOPE_FIELDS,
            "style": _STYLE, "params": _PARAMS, "totalCm": _number(260, 24410),
            "nightPercent": _number(0,100,True),
            "positionCm": dict(type="array", minItems=3, maxItems=3, items=_number(-1000000, 1000000)),
            "yawDegrees": _number(-360, 360), "allowOverlap": {"type": "boolean"},
            "write": {"type": "boolean", "default": False}, "draftId": _text(), "opId": _text(),
            "revision": _VERSION, "versions": dict(type="object", additionalProperties=_VERSION)
        }, "action", "id")),
}


def _check(value, rule, label):
    """MCP 客户端可能不验证 schema。拒绝未知键、非有限数和被 Python 当作整数的布尔值。"""
    kind = rule["type"]
    if kind == "object":
        if not isinstance(value, dict):
            raise ValueError(label + " 应为对象")
        missing = [k for k in rule.get("required", ()) if k not in value]
        if missing:
            raise ValueError(label + " 缺少 " + "、".join(missing))
        for k, v in value.items():
            sub = rule.get("properties", {}).get(k, rule["additionalProperties"])
            if not isinstance(k, str) or not sub:
                raise ValueError(f"{label} 未知字段 {k}")
            _check(v, sub, label+"."+k)
        return
    if kind == "array":
        if not isinstance(value, list) or not rule["minItems"] <= len(value) <= rule["maxItems"]:
            raise ValueError(label + (" 应为三个坐标" if rule["maxItems"]==3 else " 序列长度错误"))
        for v in value:
            _check(v, rule["items"], label)
        return
    if kind in ("integer", "number"):
        if ((kind == "integer" and type(value) is not int)
                or not city.num(value, rule["minimum"], rule["maximum"])):
            raise ValueError(f"{label} 应为 {rule['minimum']} 到 {rule['maximum']} 之间的"
                             + ("整数" if kind == "integer" else "数值"))
    elif kind == "boolean":
        if type(value) is not bool:
            raise ValueError(label + " 应为布尔值")
    elif kind == "string":
        if (not isinstance(value, str) or len(value.strip()) < rule.get("minLength", 0)
                or len(value) > rule.get("maxLength", 96) or not value.isprintable()
                or ("enum" in rule and value not in rule["enum"])
                or ("pattern" in rule and not re.fullmatch(rule["pattern"], value))):
            raise ValueError(label + " 字段值无效")


def _arguments(name, args):
    if name not in TOOLS:
        raise ValueError("未知建筑工具")
    _check(args, TOOLS[name][1], name)
    if name == "layout_buildings":
        if "id" in args and "query" in args:
            raise ValueError("请使用 id 查单栋，或用 query 搜索")
        return
    action = args["action"]
    if args.get("write") and not all(k in args for k in ("draftId", "revision", "opId")):
        raise ValueError("写入须提供 draftId、revision 和唯一 opId")
    fields=_ENVELOPE_FIELDS.keys()
    if action=="envelope":
        if not fields & args.keys() or {"face","faces"}<=args.keys() or set(args)-fields-{
                "action","id","write","draftId","revision","versions","opId","allowOverlap"}:
            raise ValueError("请选择 face 或 faces，也可单独传 piece、removePiece、pieces、zones、roof、openings")
        if len({"piece","removePiece","pieces"} & args.keys())>1:
            raise ValueError("piece、removePiece 和 pieces 请只选一种构件表操作")
        if "piece" in args:
            part=args["piece"]
            if not part.keys()-{"uid"} or ("uid" not in part and not {"id","kind"}<=part.keys()):
                raise ValueError("新增构件请指定立面 id 和 kind，修改请传 uid 和改动项")
        for key,mode in [("roof","mode"),("openings","style")]:
            if key in args and (not args[key] or args[key].get(mode)=="none" and len(args[key])>1):
                raise ValueError("关闭屋顶或开窗请只传 none，不接受空对象")
    elif fields & args.keys():
        raise ValueError("立面、构件表、色区、屋顶和视差开窗请使用 envelope")
    if action == "create":
        key = args["id"]
        if (not re.fullmatch(r"[\w][\w./-]*", key)
                or any(p in ("", ".", "..", "__proto__", "prototype", "constructor") for p in key.split("/"))):
            raise ValueError("新建筑 ID 无效，请使用稳定的字母、数字、下划线或分组路径")
    plan_fields={"floor","brief","variant","replacePlan","planMode","planRules","planLayout"}
    if action == "plan":
        rules=args.get("planRules",{})
        if args.get("planMode")!="floor" and (rules.get("units") or rules.get("direction","auto")!="auto"):
            raise ValueError("指定户数或走廊方向请用 planMode=floor")
        if set(args)-plan_fields-{"action","id","write","draftId","revision","versions","opId"} or not args.get("brief","").strip() or "floor" not in args:
            raise ValueError("plan 需要楼层 floor 和功能条件 brief，不能同时更改楼体或通行计划")
    elif plan_fields.intersection(args):
        raise ValueError("请通过 plan 设置楼层分隔")
    if action == "access":
        if set(args)-{"action","id","cityAccess","write","draftId","revision","versions","opId"} or "cityAccess" not in args:
            raise ValueError("access 只接受完整的 cityAccess 通行计划和草案版本")
        access=args["cityAccess"]
        levels=access["openFloors"]
        if levels and (levels[0]!=1 or levels!=sorted(set(levels))):
            raise ValueError("开放层必须从首层开始并严格递增")
        for core in access["cores"]:
            if ("xCm" in core)!=("yCm" in core):
                raise ValueError("请同时给出 xCm 与 yCm，或全部省略以试算推荐位置")
            if args.get("write") and not {"xCm","yCm","yawDegrees"}<=core.keys():
                raise ValueError("写入前先试算井道位置，使用返回的完整坐标和朝向")
    elif "cityAccess" in args:
        raise ValueError("楼梯、电梯和开放楼层须通过 access 调整")
    if action in ("style", "restore") and set(args) & {"params", "name", "positionCm", "yawDegrees", "totalCm", "nightPercent"}:
        raise ValueError(action + " 不能同时改动楼体参数")
    if action == "style" and not args.get("style"):
        raise ValueError("换色须提供 style.material 或 style.color 等饰面字段")
    if action == "restore" and "style" in args:
        raise ValueError("恢复原楼时不接受新样式")
    if action == "grade" and (set(args.get("params", {})) != {"priority"} or
                              set(args) & {"style","name","positionCm","yawDegrees","totalCm","nightPercent"}):
        raise ValueError("分级操作只接受 params.priority，设置室内或招牌请用 form")
    if "totalCm" in args and set(args.get("params", {})) & {"floors", "groundCm", "floorCm"}:
        raise ValueError("总高和层数、层高请分开试算")


def _node():
    """只执行本机 node.exe。路径由启动环境指定，不接受来自 MCP 的可执行文件名。"""
    override = os.environ.get("LIVE_LAYOUT_NODE")
    paths = [Path(override)] if override else [
        Path.home()/".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))/"nodejs/node.exe",
        *(Path(p.strip('"'))/"node.exe" for p in os.get_exec_path() if p),
    ]
    for path in paths:
        if path.is_absolute() and path.name.lower() == "node.exe" and path.is_file():
            return path.resolve()
    raise RuntimeError("找不到 Node.js，请将 LIVE_LAYOUT_NODE 设为本机 node.exe 的绝对路径")


def _solve(components, args):
    glyphs = {}
    if args.get("action") in ("form","create","grade","massing","access","plan","envelope"):
        text = args.get("params", {}).get("signText")
        if not text:
            text = next((c["cityForm"].get("signText","") for c in components if c.get("cityForm")
                         and args["id"] in (c["id"], c.get("cityKey"))), "")
        for ch in sorted(set(re.findall(r"[\u4e00-\u9fff]",text))):
            from city_letters import han
            glyphs[ch]=han(ch)
    packet = json.dumps({"components": components, "args": args, "glyphs": glyphs}, ensure_ascii=False,
                        allow_nan=False, separators=(",", ":")).encode("utf-8")
    node = _node()
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("NODE_")}
    try:
        task = subprocess.run([str(node), str(HERE/"city_mcp.cjs")], cwd=HERE, env=env, input=packet,
                              capture_output=True, shell=False, timeout=15)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("建筑试算超时，请检查 Node 环境和建筑规模") from exc
    except OSError as exc:
        raise RuntimeError("无法启动本地 Node.js 建筑求解器") from exc
    if task.returncode:
        raise ValueError("建筑试算失败 " + task.stderr.decode("utf-8", errors="replace").strip()[:480])
    try:
        return json.loads(task.stdout)
    except ValueError as exc:
        raise RuntimeError("建筑求解器返回的数据无效") from exc


def _preflight(snapshot, request):
    """只展开本栋检查参数。试算不调用 compile_scene，避免触发相机配置落盘。"""
    before = draft_workspace.by_id(snapshot["components"])
    after = dict(before)
    packages = kit_registry.registry()
    for k in request["versions"]:
        prior = before.get(k, {})
        if prior.get("locked") or prior.get("generatedBy"):
            raise ValueError("不能覆盖锁定或派生构件 " + k)
    for k in request["remove"]:
        del after[k]
    for c in request["put"]:
        k = c["id"]
        kit_registry.validate_change(before.get(k), c, packages)
        if "cityPaint" in c:
            city.style(c["cityPaint"], original=True)
        ll.expand(c)
        after[k] = c
    city.check_ownership(after.values())
    ll.check_component_count(after.values())
    if snapshot.get("street") and any(street_rules.affects_street(c)
                                      for k in request["versions"] for c in (before.get(k, {}), after.get(k, {}))):
        streets = site_terrain.solve(snapshot["street"], after.values(), snapshot.get("terrain"))
        old = {k: c for k, c in before.items() if c.get("generatedBy") == "street"}
        current = draft_workspace.by_id(streets["components"])
        # 门前灯位与退距地坪由本次建筑变化派生，草案会在同一事务内更新它们。
        if streets["issues"] or any(old.get(k) != current.get(k) and
                                   (old.get(k) or current[k]).get("streetPart") not in ("lamp", "forecourt")
                                   for k in old.keys() | current.keys()):
            raise ValueError("此次改动会连带重建街道派生件，请先在工作台核对街段规则")
    return before


def call(name, arguments):
    _arguments(name, arguments)
    args = arguments
    try:
        snap = whitebox_server.call("snapshot", {})
    except OSError as exc:
        raise RuntimeError("无法读取白盒工作台，请检查 Start-Whitebox.cmd 是否已启动") from exc
    ref = {k: snap[k] for k in ("draftId", "revision")}
    if any(k in args and args[k] != v for k, v in ref.items()):
        raise ValueError("草案或版本已变化，请重新读取单栋详情")
    stale = snap["base"] != snap["current"] or any(i.get("kind") == "placementConflict"
                                                 for i in snap.get("issues", []))
    if args.get("write") and stale:
        raise ValueError("场景、手工位移或构件库已变化，请先在工作台重载草案")
    result = _solve(snap["components"], args)
    _detail_info(result)
    result.update(ref, stale=stale, written=False)
    versions = snap["versions"]
    if name == "layout_buildings":
        if "building" in result:
            b = result["building"]
            result["versions"] = {k: versions.get(k, 0) for k in b["ids"]}
            if b["restoreIds"]:
                result["restoreVersions"] = {k: versions.get(k, 0) for k in b["restoreIds"]}
        return result

    response=_apply_patch(snap, args, result)
    if args["action"] in ("access","plan","envelope") and not args.get("write") and not stale and not response["conflicts"]:
        import hashlib
        apply=dict(**ref,versions=response["versions"],id=args["id"],action=args["action"],write=True)
        if args["action"]=="access":
            apply["cityAccess"]=response["building"]["cityAccess"]
        elif args["action"]=="envelope":
            apply.update({k:args[k] for k in _ENVELOPE_FIELDS if k in args})
            if "piece" in args:
                apply["piece"]=dict(args["piece"],uid=response["pieceUid"])
        else:
            apply.update({k:args[k] for k in ("floor","brief","variant","replacePlan","planMode","planRules","planLayout") if k in args})
        apply["opId"]=args["action"]+"-"+hashlib.sha256(json.dumps(apply,sort_keys=True).encode("ascii")).hexdigest()
        response["apply"]=apply
    return response


def _detail_info(result):
    """单栋详情只传资产摘要与计数。完整模型的定位行不计入可见模块数量。"""
    building=result.get("building",{})
    ref=building.get("cityDetail")
    if ref:
        import city_detail
        d=city_detail.read(ref["digest"])
        try:
            city_detail.published(d)
            imported=True
        except ValueError:
            imported=False
        building["detailStats"]=dict(d["stats"],imported=imported,portals=len(d["portals"]))
        building["moduleCount"]=d["stats"]["instances"]+(
            building.get("moduleCount",0) if ref["mode"]=="overlay" else 0)


def _apply_patch(snap, args, result):
    """共用同一份受影响构件清单，试算与提交都校验原件、锁定、路网及版本。"""
    ref = {k: snap[k] for k in ("draftId", "revision")}
    versions = snap["versions"]
    patch = result.pop("patch")
    affected = [c["id"] for c in patch["put"]] + patch["remove"]
    expected = {k: versions.get(k, 0) for k in affected}
    if "versions" in args and args["versions"] != expected:
        raise ValueError("请传入全部受影响构件的当前版本，包括恢复时的墓碑版本")
    result.update(versions=expected, putIds=[c["id"] for c in patch["put"]], removeIds=patch["remove"])
    request = dict(ref, action="patch", strictRevision=True, opId=args.get("opId", "trial"),
                   versions=expected, **patch)
    before = _preflight(snap, request)
    if not args.get("write"):
        return result
    if args["action"] != "style" and result["conflicts"] and not args.get("allowOverlap"):
        raise ValueError("与邻楼轮廓相交，请先调整位置或明确传入 allowOverlap=true 留在草稿复核")
    if not patch["remove"] and all(before.get(c["id"]) == c for c in patch["put"]):
        result["message"] = "本栋已经是该状态，草案未改动"
        return result
    try:
        receipt = whitebox_server.call("edit", request)
    except OSError as exc:
        raise RuntimeError("未收到草案写入结果，请先重新读取草案版本再决定是否重试") from exc
    result.update(written=True, revision=receipt["revision"], versions=receipt["versions"],
                  opId=receipt["opId"], message="已写入草稿，请在工作台预览并确认后等待 UE 回执")
    return result
