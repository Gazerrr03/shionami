"""参数化构件与蓝图文件通道；单位厘米，positionCm 表示底面中心，圆弧墙使用底部圆心。"""
import argparse
import copy
import json
import math
import os
from pathlib import Path
import time
import uuid
from itertools import product
from historic_parts import SIZES, expand_historic
import layout_state
import street_original
import wall_system
import city_building

PROJECT = Path(__file__).resolve().parents[2]
# 本工程只运行一个工作台。忽略从旧 FPS 会话继承的参数路径，避免跨工程写入。
ROOT = PROJECT / "Saved/LiveLayout/NewMap"
SCENE = ROOT / "scene.json"
COMMAND = ROOT / "command.json"
RECEIPT = ROOT / "receipt.json"
EXPOSURE_COMMAND = f'exec "{(ROOT / "CameraExposure11.txt").as_posix()}"'
KINDS = ("box", "floor", "wall", "low_wall", "pillar", "round_pillar", "platform", "stairs", "ramp", "door_wall", "window_wall", "asset_mesh", "arc_wall", *city_building.KINDS, *SIZES)
MODULES_CM = (100, 200, 400, 1200)
SNAP_CM = (10, 20, 50, 100, 200, 400, 1200)
PART_LIMIT = 12000
COMPONENT_LIMIT = 2304
# 道路由规则派生，按网格、材质和碰撞实例化，独立于可手工编辑的构件预算。
STREET_LIMIT = 8000
# 隔离的新关卡使用独立的构件预算，不改变旧工程的限制和命令目录。
DISTRICT = (PROJECT/'Wuchang.level').is_file()
if DISTRICT:
    COMPONENT_LIMIT,STREET_LIMIT,PART_LIMIT=6000,65000,72000


def street_piece(c):
    """只为路网生成的单一方块、楔块提供独立实例预算。"""
    return (c.get("generatedBy") == "street" and isinstance(c.get("id"), str)
            and c["id"].startswith("street/") and "moduleCm" not in c
            and (c.get("kind") == "box" or
                 c.get("kind") == "asset_mesh" and c.get("assetPath") == city_building.UNITS["wedge"]))


def check_component_count(components):
    roads = sum(street_piece(c) for c in components)
    if roads > STREET_LIMIT or len(components)-roads > COMPONENT_LIMIT:
        raise ValueError(f"草案构件超限，普通构件最多{COMPONENT_LIMIT}件，派生道路最多{STREET_LIMIT}件")
    return roads


def module_axes(kind):
    if kind == "arc_wall" or kind in city_building.KINDS:
        return ()
    if kind in ("pillar", "round_pillar"):
        return (2,)
    if kind in ("floor", "platform", "dome", "oculus_dome"):
        return (0, 1)
    if kind == "box":
        return (0, 1, 2)
    return (0,)


def module_spans(center, length, origin, module):
    """沿同一构件的局部网格切分，门窗处保留精确的裁切件。"""
    start, end = center - length / 2, center + length / 2
    cuts = [start]
    for index in range(math.floor((start - origin) / module) + 1, math.ceil((end - origin) / module)):
        cut = origin + index * module
        if start + 1e-6 < cut < end - 1e-6:
            cuts.append(cut)
    cuts.append(end)
    return [((a + b) / 2, b - a) for a, b in zip(cuts, cuts[1:])]


def ensure_camera_profile():
    """从持久配置生成统一相机设置；启动和数据提交时重放，避免继承组件模板恢复旧值。"""
    profile = json.loads((PROJECT / "Config/LiveLayoutCamera.json").read_text(encoding="utf-8"))
    if not profile.get("replayOnSubmit", False):
        return False
    bias = number(profile["exposureCompensation"], "曝光补偿", -15, 15)
    if profile["meteringMode"] != "Manual":
        raise ValueError("当前相机配置要求Manual测光")
    settings = f"(bOverride_AutoExposureMethod=True,AutoExposureMethod=AEM_Manual,bOverride_AutoExposureBias=True,AutoExposureBias={bias})"
    lines = [f"set CameraComponent PostProcessSettings {settings}", f"set SceneCaptureComponent2D PostProcessSettings {settings}",
             "set CameraComponent PostProcessBlendWeight 1.0", "set SceneCaptureComponent2D PostProcessBlendWeight 1.0",
             f"set PostProcessVolume Settings {settings}", "set PostProcessVolume bUnbound True", "set PostProcessVolume Priority 100"]
    ROOT.mkdir(parents=True, exist_ok=True)
    for filename, content in (("CameraExposure11.txt", "\n".join(lines) + "\n"),
                              ("CameraExposureInit.txt", "summon PostProcessVolume\n" + "\n".join(lines) + "\n")):
        path = ROOT / filename
        if not path.exists() or path.read_text(encoding="ascii") != content:
            path.write_text(content, encoding="ascii")
    return True


def number(value, label, low, high):
    if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"{label}须在{low}到{high}之间")
    return value


def vector(values, label, low=-1000000, high=1000000):
    if not isinstance(values, list) or len(values) != 3:
        raise ValueError(label + "须为三个数")
    return [number(v, label, low, high) for v in values]


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        if DISTRICT and path.name in ('draft.json','scene.json','preview-scene.json','batch-history.json','material-source.json','NewMap-components.json','part-index.json'):
            # 大街区不额外创建一整份双字节缩进文本。
            with temp.open('w',encoding='utf-8') as out:
                json.dump(data,out,ensure_ascii=False,separators=(',',':'),allow_nan=False)
        else:
            temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        for attempt in range(8):
            try:
                os.replace(temp, path)
                break
            except PermissionError:
                if attempt == 7:
                    raise
                time.sleep(.04)
    finally:
        temp.unlink(missing_ok=True)


def read_json(path, fallback):
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else fallback


def apply_placement_edits(scene, root=None):
    """合入地图的手工移动，保留标高。识别已合入、删除和后续改位，避免重放两次。"""
    root = root or ROOT
    document = read_json(root / "placement-edits.json", {"version": 1, "moves": {}})
    if document.get("version") != 1 or not isinstance(document.get("moves"), dict):
        raise ValueError("placement-edits.json 格式无效")
    effective = {**scene, "components": list(scene.get("components", []))}
    indices = {item["id"]: index for index, item in enumerate(effective["components"])}
    moves = []
    for identity, edit in document["moves"].items():
        points = [edit.get(name) for name in ("fromCm", "toCm")]
        if any(not isinstance(point, list) or len(point) != 2 for point in points):
            raise ValueError(f"{identity} 手工移动坐标格式无效")
        before, after = ([number(axis, "手工移动位置", -1000000, 1000000) for axis in point] for point in points)
        if edit.get("editedAt") and scene.get("layoutMoveResolved", {}).get(identity) == edit["editedAt"]:
            status = "reverted"
        elif identity not in indices:
            status = "removed"
        else:
            index = indices[identity]
            item = effective["components"][index]
            position = item.get("positionCm", [0, 0, 0])
            if position[:2] == after:
                status = "applied"
            elif position[:2] == before:
                effective["components"][index] = {**item, "positionCm": [*after, position[2]]}
                status = "pending"
            else:
                status = "conflict"
        moves.append({"id": identity, **edit, "status": status})
    return effective, moves


def read_scene(root=None):
    root = root or ROOT
    return apply_placement_edits(read_json(root / "scene.json", {"components": []}), root)[0]


def arc_segments(component):
    """按有向扫角等分。外弧长由半径和扫角决定，可接受四舍五入的输入长度。"""
    sweep = number(component.get("sweepDegrees"), "圆弧扫角", -360, 360)
    if not sweep:
        raise ValueError("圆弧扫角不能为零")
    count = component.get("segments", math.ceil(abs(sweep) / 5))
    if type(count) is not int or not 1 <= count <= 512 or abs(sweep) / count >= 180:
        raise ValueError("圆弧 segments 须为 1–512 的整数，每段小于 180°")
    return count


def validate_footprints(polygons):
    """相邻边始终同向转弯且总转角一圈，排除凹角、折返、自交星形和零长度边。"""
    if not isinstance(polygons, list) or not polygons:
        raise ValueError("planFootprintsCm 须为非空凸多边形数组")
    for ring in polygons:
        if not isinstance(ring, list) or len(ring) < 3:
            raise ValueError("每片轮廓至少需要三个顶点")
        for p in ring:
            if not isinstance(p, list) or len(p) != 2:
                raise ValueError("轮廓顶点须为 [x,y]")
            for v in p:
                number(v, "轮廓坐标", -1000000, 1000000)
        if ring[-1] == ring[0]:
            ring = ring[:-1]
        turn = 0
        for i, (x, y) in enumerate(ring):
            a, b = ring[i - 1], ring[(i + 1) % len(ring)]
            u, v = x - a[0], y - a[1]
            s, t = b[0] - x, b[1] - y
            cross, dot = u * t - v * s, u * s + v * t
            if dot > 0 and abs(cross) <= 1e-12 * dot:
                continue  # 等比或非等比缩放后，允许共线点存在微小舍入误差。
            if (cross == 0 and dot <= 0) or cross * turn < 0:
                raise ValueError("轮廓顶点须依序组成简单凸多边形")
            turn += math.atan2(cross, dot)
        if not math.isclose(abs(turn), math.tau):
            raise ValueError("轮廓须闭合成单个简单凸多边形")


def component_size(component):
    identity = component.get("id")
    if not isinstance(identity, str) or not identity or len(identity) > 96:
        raise ValueError("构件需要1至96字符的稳定id")
    kind = component.get("kind", "box")
    if kind not in KINDS:
        raise ValueError("不支持的构件类型：" + str(kind))
    defaults = {"floor": [1000, 1000, 30], "platform": [1000, 1000, 30], "wall": [1000, 30, 400],
                "arc_wall": [1000, 30, 400],
                "low_wall": [600, 30, 95], "pillar": [80, 80, 400], "round_pillar": [80, 80, 400], "stairs": [1800, 240, 400],
                "ramp": [400, 200, 100],
                "door_wall": [1000, 30, 400], "window_wall": [1000, 30, 400], **SIZES}
    size = vector(component.get("sizeCm", defaults.get(kind, [100, 100, 100])), "尺寸", 1, 100000)
    for index, field in enumerate(("lengthCm", "widthCm", "heightCm")):
        if field in component:
            size[index] = number(component[field], field, 1, 100000)
    if "thicknessCm" in component and kind != "ramp":
        size[2 if kind in ("floor", "platform") else 1] = number(component["thicknessCm"], "厚度", 1, 100000)
    module = component.get("moduleCm")
    axes = module_axes(kind)
    if kind == "arc_wall":
        radius = number(component.get("radiusCm"), "外半径", 1, 100000)
        if radius <= size[1]:
            raise ValueError("圆弧外半径须大于墙厚")
        arc_segments(component)
        size[0] = number(radius * math.radians(abs(component["sweepDegrees"])), "外弧长", 1, 100000)
        if module is not None:
            raise ValueError("圆弧请使用 segments 分段")
    if module is not None:
        if type(module) is not int or module not in MODULES_CM:
            raise ValueError(f"{identity} 的 moduleCm 须为 100、200、400 或 1200")
        fields = ("lengthCm", "widthCm", "heightCm")
        thickness_axis = 2 if kind in ("floor", "platform") else 1
        for axis in axes:
            if "sizeCm" not in component and fields[axis] not in component and not (
                    kind != "ramp" and "thicknessCm" in component and axis == thickness_axis):
                size[axis] = module
            if abs(size[axis] / module - round(size[axis] / module)) > 1e-6:
                raise ValueError(f"{identity} 的 {'XYZ'[axis]} 向尺寸须为 {module}cm 的整数倍")
    if kind == "asset_mesh" and module is not None and "sizeCm" not in component:
        native = vector(component.get("sourceSizeCm"), "网格源尺寸", 1, 100000)
        if "widthCm" not in component and "thicknessCm" not in component:
            size[1] = native[1] * size[0] / native[0]
        if "heightCm" not in component:
            size[2] = native[2] * size[0] / native[0]
    return size


def expand(component, tile_modules=True, envelope=False, mesh_bounds=False):
    pieces = _expand_core(component, tile_modules, envelope, mesh_bounds)
    if component.get("levelFinish") and not envelope:
        import level_finish
        for skin in level_finish.meshes(component, pieces):
            layer = _expand_core(skin, False, False, mesh_bounds)
            for part in layer:
                level_finish.tilt(skin, part)
            pieces.extend(layer)
    return pieces


def _expand_core(component, tile_modules=True, envelope=False, mesh_bounds=False):
    size = component_size(component)
    identity, kind = component["id"], component.get("kind", "box")
    if "cityPriority" in component and (kind != "asset_mesh" or component["cityPriority"] not in city_building.PRIORITIES):
        raise ValueError(f"{identity} 的原楼分级只接受静态资产上的 P1、P2 或 P3")
    pos = vector(component.get("positionCm", [0, 0, 0]), "位置")
    module, axes = component.get("moduleCm"), module_axes(kind)
    if "elevationCm" in component:
        pos[2] = number(component["elevationCm"], "底面标高", -1000000, 1000000)
    if type(component.get("collision", True)) is not bool:
        raise ValueError("collision须为布尔值")
    yaw = number(component.get("yawDegrees", 0), "水平角", -360, 360)
    result = []

    def append_box(suffix, offset, dimensions, pitch, heading):
        angle = math.radians(yaw)
        x = pos[0] + offset[0] * math.cos(angle) - offset[1] * math.sin(angle)
        y = pos[1] + offset[0] * math.sin(angle) + offset[1] * math.cos(angle)
        result.append({"id": identity + suffix,
                       "position": dict(zip(("x", "y", "z"), [x, y, pos[2] + offset[2]])),
                       "rotation": {"pitch": pitch, "yaw": (yaw + heading) % 360 if heading else yaw, "roll": 0},
                       "scale": dict(zip(("x", "y", "z"), [v / 100 for v in dimensions])),
                       "collidable": component.get("collision", True)})

    def box(suffix, offset, dimensions, pitch=0, heading=0):
        tiled_kinds = ("box", "floor", "platform", "wall", "low_wall", "pillar", "door_wall", "window_wall")
        if not tile_modules or module is None or kind not in tiled_kinds:
            append_box(suffix, offset, dimensions, pitch, heading)
            return
        spans = [module_spans(offset[i], dimensions[i], -size[i] / 2 if i < 2 else 0, module)
                 if i in axes else [(offset[i], dimensions[i])] for i in range(3)]
        count = math.prod(len(items) for items in spans)
        if len(result) + count > PART_LIMIT:
            raise ValueError(f"{identity} 展开的模数件超过 {PART_LIMIT} 件")
        for index, tile in enumerate(product(*spans), 1):
            tile_suffix = f"{suffix}/module-{index}" if count > 1 else suffix
            append_box(tile_suffix, [item[0] for item in tile], [item[1] for item in tile], pitch, heading)

    if kind in city_building.KINDS:
        city_building.validate(component, size)
        city_building.emit(component, size, box, mesh_bounds)
        for part in result:
            part["collidable"] = False  # 实际碰撞在分组实例上，定位框不挡入口与通道。
        return result
    if "openings" in component or component.get("refinement"):
        if kind not in wall_system.WALLS:
            raise ValueError("洞口和墙面细化仅用于墙体")
        solution = wall_system.solve(component, size, tile_modules)
        for piece in solution["pieces"]:
            append_box("/"+piece["key"], piece["offset"], piece["size"], 0, 0)
            if piece.get("material"):
                path = piece["material"]
                if not isinstance(path, str) or not path.startswith("/Game/AI_layout/") or ".." in path:
                    raise ValueError("无效的细化材质")
                result[-1].update(materialPath=path, uvTile=piece["uv"])
            if piece["role"] == "trim":
                result[-1]["collidable"] = False
        return result
    if kind == "asset_mesh":
        if "planFootprintsCm" in component:
            validate_footprints(component["planFootprintsCm"])
        asset = component.get("assetPath")
        if not isinstance(asset, str) or not asset.startswith("/Game/AI_layout/") or ".." in asset:
            raise ValueError("asset_mesh 须使用 AI_layout 下的网格资产路径")
        native_size = vector(component.get("sourceSizeCm"), "网格源尺寸", 1, 100000)
        native_origin = vector(component.get("sourceOriginCm"), "网格源包围盒中心")
        mirror_x = component.get("mirrorX", False)
        if type(mirror_x) is not bool:
            raise ValueError("mirrorX须为布尔值")
        if envelope:
            append_box("", [0, 0, size[2] / 2], size, 0, 0)
            return result
        scale = [size[i] / native_size[i] for i in range(3)]
        if mirror_x:
            scale[0] = -scale[0]
        offset = [native_origin[0] * scale[0], native_origin[1] * scale[1],
                  (native_origin[2] - native_size[2] / 2) * scale[2]]
        angle = math.radians(yaw)
        position = [pos[0] - offset[0] * math.cos(angle) + offset[1] * math.sin(angle),
                    pos[1] - offset[0] * math.sin(angle) - offset[1] * math.cos(angle),
                    pos[2] - offset[2]]
        result.append({"id": identity, "meshPath": asset,
                       "position": dict(zip(("x", "y", "z"), position)),
                       "rotation": {"pitch": 0, "yaw": yaw, "roll": 0},
                       "scale": dict(zip(("x", "y", "z"), scale)),
                       "collidable": component.get("collision", True)})
    elif kind == "arc_wall":
        count = arc_segments(component)
        step = math.radians(component["sweepDegrees"]) / count
        radius, thickness, height = component["radiusCm"], size[1], size[2]
        # 外侧两角落在外圆上，相邻弦在内侧自然交叠。两端各延长 0.01 cm 抵消浮点接缝。
        distance = radius * math.cos(step / 2) - thickness / 2
        length = 2 * radius * math.sin(abs(step) / 2) + .02
        for i in range(count):
            angle = (i + .5) * step
            box(f"/arc-{i + 1}", [distance * math.cos(angle), distance * math.sin(angle), height / 2],
                [length, thickness, height], heading=math.degrees(angle) + 90)
    elif envelope:
        append_box("", [0, 0, size[2] / 2], size, 0, 0)
        return result
    elif kind in SIZES:
        expand_historic(kind, component, size, box, number)
    elif kind == "round_pillar":
        faces = component.get("faces", 16)
        if type(faces) is not int or not 8 <= faces <= 24 or faces % 2:
            raise ValueError("圆柱 faces 须为 8 至 24 的偶数")
        if size[0] != size[1]:
            raise ValueError("圆柱底面长宽须相等")
        angle = math.pi / faces
        for index in range(faces // 2):
            box(f"/band-{index + 1}", [0, 0, size[2] / 2],
                [size[0] * math.cos(angle), size[0] * math.sin(angle), size[2]],
                heading=index * 360 / faces)
    elif kind == "ramp":
        length, width, rise = size
        thickness = number(component.get("thicknessCm", 20), "斜坡板厚", 1, 1000)
        angle = math.atan2(rise, length)
        box("/slope", [math.sin(angle) * thickness / 2, 0, rise / 2 - math.cos(angle) * thickness / 2],
            [math.hypot(length, rise), width, thickness], math.degrees(angle))
    elif kind == "stairs":
        count = component.get("stepCount", math.ceil(size[2] / 18))
        if type(count) is not int or not 1 <= count <= 128:
            raise ValueError("楼梯stepCount须为1至128的整数")
        for index in range(count):
            height = (index + 1) * size[2] / count
            box(f"/step-{index + 1}", [-size[0] / 2 + (index + .5) * size[0] / count, 0, height / 2],
                [size[0] / count, size[1], height])
    elif kind in ("door_wall", "window_wall"):
        opening = number(component.get("openingWidthCm", 320 if kind == "door_wall" else 200), "洞口宽度", 1, size[0] - 2)
        sill = 0 if kind == "door_wall" else number(component.get("sillHeightCm", 95), "窗台高度", 1, size[2] - 2)
        opening_height = number(component.get("openingHeightCm", 300 if kind == "door_wall" else 180), "洞口高度", 1, size[2] - sill)
        wing = (size[0] - opening) / 2
        for side in (-1, 1):
            box(f"/wing-{side}", [side * (opening + wing) / 2, 0, sill + opening_height / 2], [wing, size[1], opening_height])
        if sill:
            box("/sill", [0, 0, sill / 2], [size[0], size[1], sill])
        head = size[2] - sill - opening_height
        if head > 0:
            box("/header", [0, 0, sill + opening_height + head / 2], [size[0], size[1], head])
    else:
        box("", [0, 0, size[2] / 2], size)
    if component.get("meshVersion") == 1 and kind in ("pediment", "triangle_gable", "arch", "dome", "oculus_dome"):
        if kind in ("dome", "oculus_dome"):
            if kind == "oculus_dome" and abs(component.get("oculusDiameterCm", size[0] * .2) / size[0] - .2066667) > .001:
                raise ValueError("当前圆孔网格要求孔径与跨度之比为 0.206667；其他孔径请使用参数白盒")
            result = []
            asset = "SM_OculusDome" if kind == "oculus_dome" else "SM_Hemisphere"
            location = pos
            scale = [size[0] / 100, size[1] / 100, size[2] / 50]
            native_bounds = [110, 110, 55 * (math.sqrt(1 - .2066667 ** 2) if kind == "oculus_dome" else 1)]
        elif kind == "arch":
            opening = component.get("openingWidthCm", size[0] * .65)
            spring = component.get("springHeightCm", size[2] * .55)
            result = [part for part in result if "/voussoir-" not in part["id"]]
            asset = "SM_SemicircularArch"
            location = [pos[0], pos[1], pos[2] + spring]
            scale = [opening / 160, size[1] / 20, (size[2] - spring) / 100]
            native_bounds = [200, 20, 100]
        else:
            result = [part for part in result if "/tier-" not in part["id"]]
            asset = "SM_TriangularPediment"
            location = pos
            scale = [size[0] / 200, size[1] / 20, size[2] / 40]
            native_bounds = [200, 20, 40]
        if mesh_bounds:
            dimensions = [bound * factor for bound, factor in zip(native_bounds, scale)]
            append_box("/mesh", [0, 0, location[2] - pos[2] + dimensions[2] / 2], dimensions, 0, 0)
        else:
            result.append({"id": identity + "/mesh", "meshPath": f"/Game/ST/LiveLayout/Architecture/{asset}.{asset}",
                           "position": dict(zip(("x", "y", "z"), location)),
                           "rotation": {"pitch": 0, "yaw": yaw, "roll": 0},
                           "scale": dict(zip(("x", "y", "z"), scale)), "collidable": component.get("collision", True)})
    return result


def wireframe(part):
    """将包围盒变成12根无碰撞的发光细杆，避免依赖短暂调试绘制。"""
    dimensions = [part["scale"][axis] * 100 for axis in ("x", "y", "z")]
    center = [part["position"][axis] for axis in ("x", "y", "z")]
    yaw = math.radians(part["rotation"]["yaw"])
    pitch = math.radians(part["rotation"]["pitch"])
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    rods = []
    for axis in range(3):
        others = [i for i in range(3) if i != axis]
        for a in (-1, 1):
            for b in (-1, 1):
                offset = [0, 0, 0]
                offset[others[0]] = a * dimensions[others[0]] / 2
                offset[others[1]] = b * dimensions[others[1]] / 2
                x, y, z = offset
                horizontal = x * cp - z * sp
                location = [center[0] + horizontal * cy - y * sy,
                            center[1] + horizontal * sy + y * cy, center[2] + x * sp + z * cp]
                size = [3, 3, 3]
                size[axis] = dimensions[axis]
                rods.append({"id": part["id"] + f"/edge-{axis}-{a}-{b}", "position": dict(zip(("x", "y", "z"), location)),
                             "rotation": part["rotation"], "scale": dict(zip(("x", "y", "z"), [v / 100 for v in size])), "collidable": False})
    return rods


def compile_scene(scene, preview=False, *, detail=False):
    from layout_environment import environment_for, previously_active
    components = scene.get("components", [])
    if not isinstance(components, list) or not all(isinstance(c,dict) for c in components):
        raise ValueError("components 须为构件数组")
    roads = check_component_count(components)
    district = DISTRICT and (scene.get("street") or {}).get("district") and not scene.get("terrain")
    compact_roads = preview and district and roads > 3000 and not detail
    if district:
        from District import runtime
        if not preview:
            components = [*components, *runtime.ground(components)]
    environment, lights = environment_for(scene, components, number, vector)
    use_exposure = environment is None and ensure_camera_profile()
    if preview and use_exposure and previously_active(ROOT):
        use_exposure = False
    ids = [c.get("id") for c in components]
    if len(ids) != len(set(ids)):
        raise ValueError("构件id重复")
    city_building.check_ownership(components)
    buildings, paint = {}, {}
    parts = list(runtime.road_preview(scene["street"])) if compact_roads else []
    origins, dimensions = {}, {}
    for component in components:
        if compact_roads and street_piece(component):
            continue
        kind = component.get("kind")
        if kind in city_building.KINDS and not preview:
            buildings[component["id"]] = city_building.validate(component, component_size(component))
        if "cityPaint" in component:
            if kind != "asset_mesh":
                raise ValueError("原楼饰面只支持已有的静态网格")
            paint[component["id"]] = city_building.style(component["cityPaint"], original=True)
        material = component.get("materialPath")
        if material is not None and (not isinstance(material, str) or not material.startswith("/Game/AI_layout/") or ".." in material):
            raise ValueError("materialPath 须使用 AI_layout 下的材质资产路径")
        road = bool(roads) and street_piece(component)
        envelope = preview and not road and (kind == "asset_mesh" or not detail and (kind == "stairs" or component.get("meshVersion") == 1))
        compact = preview and DISTRICT and not detail and kind == city_building.KIND
        outline = preview and not compact and (detail or bool(component.get("cityLotFit")) or bool(component.get("cityMassing")))
        for part in expand(component, tile_modules=not preview or detail, envelope=envelope, mesh_bounds=outline):
            if (part['id'] in component.get('excludedPartIds', ()) or
                    part['id'] == street_original.GLINTS and street_original.archived_glints(component, components)):
                continue
            if compact:
                part["collidable"]=False
                parts.append(part)
            elif preview and road:
                # 直接显示路面的方块和三角楔块。保留稳定 ID 和实际弯道宽度，
                # 不再为每段铺装画出 12 条重叠的包围框线。
                part["collidable"] = False
                parts.append(part)
            elif outline and kind in city_building.KINDS:
                parts.append(part)
            elif preview:
                parts.extend(wireframe(part))
            else:
                part["componentId"] = component["id"]
                if material is not None:
                    part.setdefault("materialPath", material)
                parts.append(part)
        if not preview:
            origins[component["id"]] = component.get("positionCm", [0, 0, 0])[:2]
            dimensions[component["id"]] = component_size(component)[:2]
        if len(parts) > PART_LIMIT:
            raise ValueError(f"展开后超过{PART_LIMIT}件，请分区制作或使用较大的模数")
    # 蓝图直接读取 meshPath，基础块也显式给出默认网格，避免每个施工件产生缺字段警告。
    for part in parts:
        part.setdefault("meshPath", "/Engine/BasicShapes/Cube.Cube")
    payload = {"protocol": 1, "sequence": (time.time_ns() // 1000000) % 2000000000, "requestId": uuid.uuid4().hex,
               "preview": preview, "parts": parts, "screenshotCommand": EXPOSURE_COMMAND if use_exposure else ""}
    if environment and not preview:
        host = next(c["id"] for c in components if "liveEnvironment" in c)
        if not any(part["componentId"] == host for part in parts):
            raise ValueError("liveEnvironment 须附在有实体的宿主上")
        payload["liveEnvironment"] = environment
    if not preview:
        if buildings:
            payload["cityBuildings"] = buildings
            payload["cityInstances"] = sum(b["count"] for b in buildings.values())
        if paint:
            payload["cityPaint"] = paint
        payload["placementOriginsCm"] = origins
        payload["placementSizesCm"] = dimensions
        remaps = scene.get("materialRemaps", {})
        if not isinstance(remaps, dict) or len(remaps) > 32 or any(
            not isinstance(path, str) or not path.startswith("/Game/AI_layout/") or ".." in path
            for pair in remaps.items() for path in pair
        ):
            raise ValueError("materialRemaps 须由 AI_layout 材质路径组成")
        payload["materialRemaps"] = remaps
    if not preview or environment:
        if not isinstance(lights, list) or len(lights) > 64:
            raise ValueError("localLights 须为最多64项的数组")
        light_ids = set()
        normalized = []
        for light in lights:
            identity = light.get("id") if isinstance(light, dict) else None
            if not isinstance(identity, str) or not identity or len(identity) > 96 or identity in light_ids:
                raise ValueError("局部灯光需要唯一且不超过96字符的id")
            light_ids.add(identity)
            normalized.append({
                "id": identity,
                "positionCm": vector(light.get("positionCm"), "灯光位置"),
                "color": vector(light.get("color", [1, 1, 1]), "灯光颜色", 0, 1),
                "intensity": number(light.get("intensity", 1200), "灯光强度", 0, 100000),
                "radiusCm": number(light.get("radiusCm", 700), "灯光半径", 10, 8000),
            })
    if not preview:
        payload["localLights"] = normalized
        platforms = scene.get("movingPlatforms", [])
        if not isinstance(platforms, list) or len(platforms) > 8:
            raise ValueError("movingPlatforms 须为最多8项的数组")
        payload["movingPlatforms"] = []
        platform_ids = set()
        for platform in platforms:
            identity = platform.get("componentId") if isinstance(platform, dict) else None
            if not isinstance(identity, str) or not identity or identity in platform_ids:
                raise ValueError("升降平台须绑定唯一的场景构件ID")
            platform_ids.add(identity)
            if identity not in origins:
                continue  # Layout 删除承载构件时，同步停用其升降配置。
            deck = [part for part in parts if part["componentId"] == identity]
            if len(deck) != 1 or not deck[0]["collidable"]:
                raise ValueError("升降平台需要一个可碰撞的实体")
            payload["movingPlatforms"].append({
                "componentId": identity,
                "riseCm": number(platform.get("riseCm"), "平台升程", 20, 4000),
                "speedCmPerSecond": number(platform.get("speedCmPerSecond", 160), "平台速度", 20, 500),
                "lowerCallCm": vector(platform.get("lowerCallCm"), "下站呼叫位置"),
                "upperCallCm": vector(platform.get("upperCallCm"), "上站呼叫位置"),
            })
        doors = scene.get("shortcutDoors", [])
        if not isinstance(doors, list) or len(doors) > 16:
            raise ValueError("shortcutDoors 须为最多16项的数组")
        door_ids = set()
        payload["shortcutDoors"] = []
        for door in doors:
            identity = door.get("componentId") if isinstance(door, dict) else None
            if not isinstance(identity, str) or not identity or identity in door_ids:
                raise ValueError("捷径门须绑定唯一的场景构件ID")
            door_ids.add(identity)
            if identity not in origins:
                continue
            panels = [part for part in parts if part["componentId"] == identity]
            if len(panels) != 1 or not panels[0]["collidable"]:
                raise ValueError("捷径门须使用单个可碰撞的实体")
            locked = vector(door.get("lockedSideCm"), "门的锁闭侧位置")
            unlock = vector(door.get("unlockSideCm"), "门的解锁侧位置")
            if math.dist(locked[:2], unlock[:2]) < 100:
                raise ValueError("捷径门的两侧交互位置须分开至少100厘米")
            payload["shortcutDoors"].append({
                "componentId": identity, "lockedSideCm": locked, "unlockSideCm": unlock,
                "radiusCm": number(door.get("radiusCm", 200), "门的交互距离", 50, 500),
                "travelCm": number(door.get("travelCm", 400), "门的开启行程", 20, 1000),
            })
        stations = scene.get('interactionStations', [])
        if not isinstance(stations, list) or len(stations) > 16:
            raise ValueError('补给点须为最多16项的数组')
        payload['interactionStations'] = []
        for station in stations:
            if not isinstance(station, dict) or not isinstance(station.get('id'), str) or not station['id']:
                raise ValueError('补给点需要稳定ID')
            payload['interactionStations'].append({
                'id':station['id'],
                'positionCm':vector(station.get('positionCm'), '补给点位置'),
                'radiusCm':number(station.get('radiusCm'), '补给交互距离', 50, 500),
                'amount':number(station.get('amount'), '补给法力量', 1, 100),
            })
    return payload


def stage_scene_restore(payload, scene):
    """导出、命令行预备和编辑器重开共用贴坡、合批与材质回放数据。"""
    items=scene.get('components',())
    if DISTRICT and payload.get('cityBuildings') and not payload.get('preview'):
        from District import runtime
        runtime.stage_lods(payload,items)
    roads={c['id']:c.get('role') for c in items if street_piece(c)}
    shifts={c['id']:c['terrainShiftCm'] for c in items if 'terrainShiftCm' in c}
    return stage_material_restore(payload,roads,scene.get("terrain"),shifts)


def stage_material_restore(payload, roads=None, terrain=None, shifts=None):
    from layout_environment import previously_active
    if payload["preview"]:
        return False
    # 即使新场景只剩无材质的基础块，也需执行一次回放以撤下前场环境。
    if "liveEnvironment" not in payload and previously_active(ROOT):
        payload["clearLiveEnvironment"] = True
    if roads:
        import street_batch
        street_batch.pack(payload,roads,terrain,shifts)
    previous = read_json(ROOT / "asset-material-result.json", {})
    # 日景地形也要让负标高街区脱离 NewMap 的零标高模板。只动 PIE 的模板地板。
    if terrain or (DISTRICT and any(p['id'].startswith('wc/underlay/') for p in payload['parts'])):
        payload["terrainFloor"] = True
    elif previous.get("terrainFloor"):
        payload["clearTerrainFloor"] = True
    if not (payload.get("cityBuildings") or payload.get("streetAssemblies")) and (
            previous.get("cityInstances") or previous.get("streetMeshCount")):
        payload["clearCityBuildings"] = True
    features = ("cityBuildings", "cityPaint", "streetAssemblies", "clearCityBuildings", "liveEnvironment", "clearLiveEnvironment", "localLights", "movingPlatforms",
                 "shortcutDoors", "materialRemaps", "interactionStations", "terrainFloor", "clearTerrainFloor")
    needs_restore = any(payload.get(key) for key in features) or any(
        part.get("meshPath", "").startswith("/Game/AI_layout/") or part.get("materialPath") for part in payload["parts"]
    )
    if needs_restore:
        if ROOT != PROJECT / "Saved/LiveLayout/NewMap":
            raise ValueError("AI_layout 原材质恢复目前仅支持 NewMap 编辑器播放模式")
        atomic(ROOT / "material-source.json", payload)
        # 蓝图只处理定位件。装配表由 PIE 在回放材质时加载，避免蓝图重复解析整栋数据。
        payload.pop("cityBuildings", None)
        payload.pop("cityPaint", None)
        payload.pop("streetAssemblies", None)
        payload.pop("streetMaterials", None)
        payload.pop("surfaceGrid", None)
        payload["screenshotCommand"] = f'py "{(PROJECT / "Content/Python/apply_ai_layout_materials.py").as_posix()}"'
    return needs_restore


def submit(scene, preview=False, timeout=10, capture=False, *, expected_base=None, **options):
    """所有在线写入共用同一把锁，失败时仅回滚仍归本次请求的实体。"""
    with layout_state.write_lock():
        base = layout_state.revisions()
        layout_state.verify(expected_base)
        request = options.pop("request_id", None) or uuid.uuid4().hex
        try:
            return _submit(scene, preview, timeout, capture, request_id=request, base=base, **options)
        except Exception as error:
            if (not preview and options.get("persist", True)
                    and read_json(COMMAND, {}).get("requestId") == request):
                try:
                    _submit(read_scene(), timeout=min(5, timeout), persist=False, honor_placement_edits=False,
                            restore_materials=options.get("restore_materials", True))
                except Exception as rollback:
                    raise type(error)(f"{error}；恢复旧场景未确认：{rollback}") from error
            raise


def _receipt_stamp():
    """UE 直接写回同一文件。轮询只看文件属性，避开读取上一份大回执时与蓝图独占写入冲突。"""
    try:
        info = RECEIPT.stat()
        return info.st_mtime_ns, info.st_size, info.st_ino
    except OSError:
        return None


def _submit(scene, preview=False, timeout=10, capture=False, *, detail=False, persist=True, persist_after_receipt=True,
            honor_placement_edits=True, request_id=None, restore_materials=True, expected_scene_bytes=None, base=None):
    ROOT.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    try:
        if not preview and honor_placement_edits:
            scene, _ = apply_placement_edits(scene)
        payload = compile_scene(scene, preview, detail=detail)
        if request_id is not None:
            payload["requestId"] = request_id
    except Exception as error:
        with (ROOT / "timings.jsonl").open("a", encoding="utf-8") as log:
            log.write(json.dumps({"ok": False, "phase": "compile_parameters", "error": str(error), "at": time.time(),
                                  "totalSeconds": round(time.perf_counter() - started, 4)}) + "\n")
        raise
    if not preview:
        from layout_audit import InstanceIndex
        index = InstanceIndex(payload["parts"])
    screenshot = ROOT / "Observations" / (payload["requestId"] + ".png")
    if not restore_materials and (payload.get("cityBuildings") or payload.get("cityPaint")):
        raise ValueError("参数建筑必须在 NewMap 播放中装配")
    # 材质通道会将装配表移至 material-source.json。保留本次期望值，避免用精简命令校验实体。
    expected_buildings=payload.get("cityBuildings",{})
    restore_asset_materials = restore_materials and stage_scene_restore(payload,scene)
    if capture and not restore_asset_materials:
        screenshot.parent.mkdir(parents=True, exist_ok=True)
        payload["screenshotCommand"] = f'HighResShot 1 filename="{screenshot.as_posix()}"'
    compiled = time.perf_counter()
    layout_state.verify(base)
    previous = _receipt_stamp()
    atomic(COMMAND, payload)
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        stamp = _receipt_stamp()
        if stamp is None or stamp == previous or not stamp[1]:
            time.sleep(.025)
            continue
        try:
            response = json.loads(RECEIPT.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            # 尚在写入或短暂被占用。同一时间戳仍需重试。
            time.sleep(.025)
            continue
        previous = stamp
        if response.get("requestId") == payload["requestId"]:
            if (response.get("preview") is not preview or len(response.get("parts", [])) != len(payload["parts"])
                    or any(a.get("id") != b["id"] for a, b in zip(response["parts"], payload["parts"]))):
                raise RuntimeError("蓝图回执模式、件数或子件顺序不一致")
            received = time.perf_counter()
            result = {"ok": True, "requestId": payload["requestId"], "parts": len(payload["parts"]),
                      "compileMs": round((compiled-started)*1000, 2), "receiptMs": round((received-compiled)*1000, 2),
                      "preview": preview, "elapsedSeconds": round(time.perf_counter() - started, 4)}
            if restore_asset_materials:
                material_file = ROOT / "asset-material-result.json"
                material_result = json.loads(material_file.read_text(encoding="utf-8")) if material_file.exists() else {}
                if material_result.get("requestId") != payload["requestId"]:
                    raise RuntimeError("场景已应用，但 AI_layout 材质恢复失败；请检查编辑器 Python 日志")
                result["assetMaterials"] = material_result["assigned"]
                if material_result.get("cityInstances", 0) != payload.get("cityInstances", 0):
                    raise RuntimeError("建筑实例回执与装配表不一致")
                for reported,field in (('cityKitParts','kitParts'),('cityRoofParts','roofParts'),('cityRoofGroups','sharedRoof')):
                    if material_result.get(reported,0)!=sum(b.get(field,0) for b in expected_buildings.values()):
                        raise RuntimeError("街坊构件或坡面回执不一致 "+reported)
                if material_result.get('surfaceCount',0)!=payload.get('surfaceCount',0):
                    raise RuntimeError("地形铺装贴合回执不一致")
                if material_result.get("streetMeshCount", 0) != payload.get("streetMeshCount", 0):
                    raise RuntimeError("道路实例回执与装配表不一致")
                expected_lifts = [l for b in expected_buildings.values() for l in b.get("lifts",())]
                details=[b["cityDetail"] for b in expected_buildings.values() if "cityDetail" in b]
                if details and (material_result.get("cityDetailBuildings")!=len(details)
                        or material_result.get("cityDetailInstances")!=sum(d["count"] for d in details)
                        or not material_result.get("cityDetailBatches")):
                    raise RuntimeError("P1 精模、装配实例与实际回执不一致")
                if expected_lifts and (material_result.get("cityLifts") != len(expected_lifts)
                        or material_result.get("cityLiftStops") != sum(len(l["stops"]) for l in expected_lifts)):
                    raise RuntimeError("电梯数量或停靠层与通行计划不一致")
                for key in ("cityBuildings", "cityInstances", "cityPaintSlots", "cityBatches", "cityLifts", "cityLiftStops", "cityWalkEnabled",
                            "cityDetailBuildings","cityDetailInstances","cityDetailBatches","cityKitParts","cityRoofParts","cityRoofGroups",
                            "streetMeshCount", "streetBatches", "streetAnchors", "surfaceCount", "surfaceBatches"):
                    if key in material_result:
                        result[key] = material_result[key]
            layout_state.verify(base)
            if preview:
                atomic(ROOT / "preview-scene.json", scene)
                result["ticket"] = {"requestId": payload["requestId"], "base": base}
                atomic(ROOT / "preview-ticket.json", result["ticket"])
            else:
                atomic(ROOT / "solid-receipt.json", response)
                atomic(ROOT / "part-index.json", index.serialize(payload["requestId"]))
            if not preview and persist:
                if expected_scene_bytes is not None and SCENE.read_bytes() != expected_scene_bytes:
                    raise RuntimeError("参数场景已被其他操作更新，本次编辑未保存")
                atomic(SCENE, {**scene, "layoutRevision": payload["requestId"]})
            result["saveMs"] = round((time.perf_counter()-received)*1000, 2)
            result["elapsedSeconds"] = round(time.perf_counter()-started, 4)
            if capture and restore_asset_materials:
                capture_result = submit({"components": []}, preview=True, timeout=timeout, capture=True)
                if "screenshot" in capture_result:
                    result["screenshot"] = capture_result["screenshot"]
            elif capture:
                while time.monotonic() < deadline:
                    if screenshot.exists() and screenshot.read_bytes().endswith(b"IEND\xaeB`\x82"):
                        result["screenshot"] = str(screenshot)
                        break
                    time.sleep(.05)
            try:
                with (ROOT / "timings.jsonl").open("a", encoding="utf-8") as log:
                    log.write(json.dumps({**result, "totalSeconds": round(time.perf_counter() - started, 4), "at": time.time()}) + "\n")
            except OSError as error:
                result["timingWarning"] = str(error)
            return result
        time.sleep(.05)
    with (ROOT / "timings.jsonl").open("a", encoding="utf-8") as log:
        log.write(json.dumps({"ok": False, "requestId": payload["requestId"], "phase": "wait_blueprint_receipt", "at": time.time(),
                              "totalSeconds": round(time.perf_counter() - started, 4)}) + "\n")
    raise TimeoutError("蓝图未回执；检查LiveLayout地图与蓝图执行器是否运行")


def main():
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("op", choices=("apply", "preview", "upsert", "delete", "restore", "status", "prepare", "sketch", "modules", "planning"))
    parser.add_argument("--input", type=Path)
    parser.add_argument("--id")
    parser.add_argument("--capture", action="store_true")
    parser.add_argument("--detail", action="store_true", help="preview 时绘制每个拼接件的边界")
    args = parser.parse_args()
    if args.detail and args.op != "preview":
        parser.error("--detail 仅用于 preview")
    if args.op == "status":
        print(RECEIPT.read_text(encoding="utf-8-sig"))
        return
    if args.op == "sketch":
        path = ROOT / "sketch.json"
        print(path.read_text(encoding="utf-8-sig") if path.exists() else '{"version":1,"units":"cm","shapes":[]}')
        return
    if args.op == "planning":
        from placement_review import planning_context
        print(json.dumps(planning_context(ROOT), ensure_ascii=False))
        return
    if args.op == "modules":
        print(json.dumps({"moduleSizesCm": MODULES_CM, "axesByKind": {kind: ["XYZ"[i] for i in module_axes(kind)] for kind in KINDS}}))
        return
    with layout_state.write_lock():
        execute(args)


def execute(args):
    scene = read_scene()
    if args.op in ("apply", "preview", "prepare"):
        scene = json.loads(args.input.read_text(encoding="utf-8-sig"))
    elif args.op == "upsert":
        item = json.loads(args.input.read_text(encoding="utf-8-sig"))
        scene["components"] = [c for c in scene["components"] if c["id"] != item["id"]] + [item]
    elif args.op == "delete":
        scene["components"] = [c for c in scene["components"] if c["id"] != args.id]
    if args.op == "prepare":
        scene, _ = apply_placement_edits(scene)
        initial = compile_scene(scene)
        if initial["screenshotCommand"] == EXPOSURE_COMMAND:
            initial["screenshotCommand"] = EXPOSURE_COMMAND.replace("CameraExposure11.txt", "CameraExposureInit.txt")
        stage_scene_restore(initial,scene)
        atomic(COMMAND, initial)
        atomic(SCENE, scene)
        print(json.dumps({"ok": True, "prepared": True}))
    else:
        print(json.dumps(submit(scene, args.op == "preview", capture=args.capture, detail=args.detail), ensure_ascii=False))


if __name__ == "__main__":
    main()
