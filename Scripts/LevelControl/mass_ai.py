"""P1 回传只接收本项目收件箱中的普通文件。求解与提交复用网页和建筑 MCP。"""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import stat

import city_mcp as city
from city_building import INTERIORS
import live_layout as ll
from mass_exchange import MAX_FILE
import whitebox_server as web


_OPTIONS = city._object({
    "unit": city._choice(("auto", "m", "cm", "mm")), "axis": city._choice(("auto", "z", "y")),
    "ground": {"type": "boolean"}, "xCm": city._number(-100000, 100000),
    "yCm": city._number(-100000, 100000), "yawDegrees": city._number(-360, 360),
    "scale": city._number(.0001, 10000), "groundCm": city._number(260, 850),
    "floorCm": city._number(250, 600),
    "mode":city._choice(("auto","complete","overlay")), "uvMode":city._choice(("repair","retile","keep"))
})
TOOLS = {
    "layout_massing": (
        "P1 用地与外部体块交接。list 查看本项目 P1/Inbox 模型、空地与 P1 楼号。"
        "仅传 id 指定已有 P1 楼，同时传稳定新 id 和 lotId 在空地创建。"
        "export 导出用地至 P1/Outbox，默认 3dm。trial（默认）用 file 纯文件名试算，不写草案。"
        "pipeline 默认 mass。detail 本地拆件并缓存 3DM、OBJ 或 GLB，options.mode 可选 auto、complete 或 overlay，"
        "options.uvMode 可选 repair、retile 或 keep。完整精模沿用作者通行结构；叠加模式需 MASS 与 DETAIL 组件。"
        "可选 options 使用厘米与角度，3DM 直接读取文件单位。"
        "确认结果后将返回的 apply 对象原样传回此工具，仅写白盒草案，仍须在工作台预览确认。",
        city._object({
            "action": dict(city._choice(("list", "export", "trial", "apply")), default="trial"),
            "id": city._text(), "lotId": city._text(128), "format": city._choice(("3dm", "obj")),
            "file": city._text(180), "interior": city._choice(INTERIORS), "options": _OPTIONS,
            "pipeline":dict(city._choice(("mass","detail")),default="mass"),
            "detailDigest":dict(city._text(64),pattern=r"^[a-f0-9]{64}$"),
            "draftId": city._text(), "revision": city._VERSION, "opId": city._text(),
            "sha256": dict(city._text(64), pattern=r"^[a-f0-9]{64}$"),
            "digest": dict(city._text(24), pattern=r"^[a-f0-9]{24}$"),
        })),
}
_RECEIPT = {"draftId", "revision", "opId", "sha256", "digest"}
_EXTENSIONS = {".3dm", ".obj", ".glb", ".stl"}


def _filename(name):
    if (name != name.strip() or name.startswith(".") or not name.isprintable()
            or re.search(r'[<>:"/\\|?*~]', name) or len(name) > 180
            or re.fullmatch(r"CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]",
                            name.split(".", 1)[0].rstrip(), flags=re.I)
            or Path(name).suffix.lower() not in _EXTENSIONS):
        raise ValueError("请使用 Inbox 内单个模型的纯文件名（3DM、OBJ、GLB 或 STL）")
    return name


def _attached(st):
    return stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT


def _folder(name, create=False):
    """逐级拒绝符号链接、目录联接和其他重解析点，不解析用户提供的路径。"""
    folder = ll.PROJECT
    for part in (*ll.ROOT.relative_to(ll.PROJECT).parts, "P1", name):
        folder /= part
        try:
            st = folder.lstat()
        except FileNotFoundError:
            if not create:
                return None
            folder.mkdir(exist_ok=True)
            st = folder.lstat()
        if not stat.S_ISDIR(st.st_mode) or _attached(st):
            raise ValueError("P1 的目录链必须是本项目内的真实目录，不能使用链接")
    return folder


def _ordinary(st):
    if _attached(st) or not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
        raise ValueError("仅可读取 Inbox 中的普通文件，不可使用链接")
    if not 0 < st.st_size <= MAX_FILE:
        raise ValueError("收件模型为空或超过 32 MiB")
    return st


def _read(name):
    folder = _folder("Inbox")
    if not folder:
        raise ValueError("请先把模型放入项目 P1/Inbox")
    path = folder / _filename(name)
    try:
        before = _ordinary(path.lstat())
        with path.open("rb") as src:
            fd = src.fileno()
            if not os.path.samestat(before, _ordinary(os.fstat(fd))):
                raise ValueError("文件在读取前发生变化，请重新试算")
            data = src.read(MAX_FILE+1)
            after = _ordinary(os.fstat(fd))
        if (len(data) != before.st_size or after.st_mtime_ns != before.st_mtime_ns
                or not os.path.samestat(before, _ordinary(path.lstat()))):
            raise ValueError("文件在读取期间发生变化，请重新试算")
    except OSError as exc:
        raise ValueError("无法读取收件模型，请检查文件名和权限") from exc
    return data, hashlib.sha256(data).hexdigest()


def _inventory(snap):
    inbox = _folder("Inbox", create=True)
    files = []
    for path in inbox.iterdir():
        try:
            name = _filename(path.name)
            size = _ordinary(path.lstat()).st_size
        except (OSError, ValueError):
            continue
        files.append(dict(file=name, bytes=size))
    buildings = city._solve(snap["components"], {"query": "P1"})["buildings"]
    rows = [dict(id=b["id"], name=b["name"], locked=b["locked"]) for b in buildings if b["priority"] == "P1"]
    occupied = {c.get("cityLotId") for c in snap["components"]}
    lots = [{k: lot[k] for k in ("id", "areaM2", "sizeCm", "positionCm") if k in lot}
            for lot in (snap.get("streetReview") or {}).get("lots", [])
            if lot["id"] not in occupied and lot.get("buildable") is not False]
    return dict(inbox=str(inbox), outbox=str(ll.ROOT/"P1"/"Outbox"),
                files=sorted(files, key=lambda r:r["file"]), lots=lots, buildings=rows)


def _export(info, fmt):
    result = web.call("massing", dict(info, action="export", format=fmt))
    raw = base64.b64decode(result.pop("data"), validate=True)
    if not 0 < len(raw) <= MAX_FILE:
        raise ValueError("导出文件大小异常，请简化参考楼体")
    folder = _folder("Outbox", create=True)
    key = re.sub(r"[^\w-]", "_", info["anchorId"])[:36]
    stamp = re.sub(r"[^0-9a-f]", "", result["stamp"])[:10]
    for i in range(1000):
        name = f"P1_{key}_{stamp}" + (f"_{i}" if i else "") + "." + fmt
        try:
            with (folder/name).open("xb") as out:
                out.write(raw)
        except FileExistsError:
            continue
        return dict(result, file=name, outbox=str(folder), bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
    raise ValueError("同一地块已导出 1000 次，请整理 Outbox")


def _validate(name, args):
    if name not in TOOLS:
        raise ValueError("未知体块工具")
    city._check(args, TOOLS[name][1], name)
    action = args.get("action", "trial")
    allowed = {"action"}
    required = set()
    if action != "list":
        required.add("id")
        allowed.update(("id", "lotId", "draftId", "revision"))
    if action == "export":
        allowed.add("format")
    if action in ("apply", "trial"):
        allowed.update(("file", "options", "interior", "pipeline"))
        required.add("file")
    if action == "apply":
        allowed.update(_RECEIPT)
        required.update(_RECEIPT)
        if args.get("pipeline")=="detail":
            allowed.add("detailDigest")
            required.add("detailDigest")
    if required - args.keys():
        raise ValueError(action + " 缺少 " + "、".join(sorted(required - args.keys())))
    if args.keys() - allowed:
        raise ValueError(action + " 不接受 " + "、".join(sorted(args.keys() - allowed)))
    if "lotId" in args:
        city._arguments("layout_building", {"action": "create", "id": args["id"]})
    if "file" in args:
        _filename(args["file"])
        if args.get("pipeline")=="detail":
            if Path(args["file"]).suffix.lower()==".stl":
                raise ValueError("精模导入需要 3DM、GLB 或 OBJ，STL 仅支持体块")
        elif {"mode","uvMode"} & args.get("options",{}).keys():
            raise ValueError("只有 pipeline=detail 接受精模模式与 UV 策略")
    return action


def call(name, args):
    action = _validate(name, args)
    snap = web.call("snapshot", {})
    ref = {k: snap[k] for k in ("draftId", "revision")}
    stale = snap["base"] != snap["current"] or any(
        item.get("kind") == "placementConflict" for item in snap.get("issues", []))
    if action == "list":
        return dict(_inventory(snap), **ref, stale=stale, written=False)
    if stale or any(k in args and args[k] != v for k, v in ref.items()):
        raise ValueError("场景或草案版本已变化，请重新读取并试算")
    target = {k: args[k] for k in ("id", "lotId", "interior") if k in args}
    params = dict(target, action="massing", lots=(snap.get("streetReview") or {}).get("lots", []))
    components = snap["components"]
    context = city._solve(components, params)
    info = dict(context["info"], **ref)
    if action == "export":
        return dict(_export(info, args.get("format", "3dm")), **ref, written=False)

    file = args["file"]
    data, sha = _read(file)
    if action == "apply" and sha != args["sha256"]:
        raise ValueError("文件内容已变化，请重新试算")
    options = dict(unit="auto", axis="auto", ground=True, scale=1, xCm=0, yCm=0, yawDegrees=0,
                   groundCm=context["groundCm"], floorCm=context["floorCm"])
    options.update(args.get("options", {}))
    fine=args.get("pipeline")=="detail"
    if fine:
        options.setdefault("mode","auto")
        options.setdefault("uvMode","repair")
    request=dict(info,action="read",format=Path(file).suffix[1:].lower(),
                 data=base64.b64encode(data).decode("ascii"),options=options)
    result=web.call("p1-detail",request,timeout=255) if fine else web.call("massing",request)
    if fine:
        # 页面用三角面只在服务和网页之间传递。MCP 不把模型顶点传给 Node 或调用者。
        preview=result.pop("preview")
        key=result["detail"]["digest"]
        if preview["digest"]!=key or action=="apply" and key!=args["detailDigest"]:
            raise ValueError("精模包与试算摘要不一致，请重新试算")
        import city_detail
        if city_detail.read(key)["sourceSha256"]!=sha:
            raise ValueError("精模原件与本次收件文件不符")
    digest = result["mass"]["digest"]
    if action == "apply" and args["digest"] != digest:
        raise ValueError("模型摘要与试算不一致，请重新试算")
    solved = city._solve(components, dict(params, result=result))
    # 绑定楼号、对齐参数、地块、原文件和最终装配表，避免把试算确认串用到其他楼栋。
    token = dict(target, action="apply", file=file, options=options, sha256=sha, digest=digest, **ref)
    if "pipeline" in args:
        token["pipeline"]=args["pipeline"]
    if fine:
        token["detailDigest"]=key
    raw = json.dumps([token, solved["patch"]], sort_keys=True, allow_nan=False, separators=(",", ":"))
    token["opId"] = "p1-" + hashlib.sha256(raw.encode("ascii")).hexdigest()
    if action == "apply":
        if args["opId"] != token["opId"]:
            raise ValueError("试算目标、参数或操作 ID 不匹配，请重新试算")
        if solved["conflicts"]:
            raise ValueError("与邻楼轮廓相交，请调整体块位置或尺寸再试算")
        if _read(file)[1] != sha:
            raise ValueError("模型文件在解析期间变化，请重新试算")
    solved.update(ref, written=False, file=file, sha256=sha, digest=digest, opId=token["opId"])
    if fine:
        city._detail_info(solved)
        solved.update(detailDigest=key,detail=result["detail"],proxies=preview["proxies"],pipeline="detail")
    report = city._apply_patch(snap, dict(params, write=action == "apply", opId=token["opId"]), solved)
    report.update({k: result[k] for k in ("objects", "unit", "areaM2", "floorAreaM2", "warnings")})
    mass = report["building"]["cityMassing"]
    for tier in mass["tiers"]:
        regions = tier.pop("regions")
        tier.update(regions=len(regions), courtyards=sum(len(r["ringsCm"])-1 for r in regions))
    if action == "trial" and not report["conflicts"]:
        report["apply"] = token
    return report
