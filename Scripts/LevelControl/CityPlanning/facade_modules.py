"""按最终矩形楼体的四边拆分立面。预览只传列数与换型，导出时才展开全部槽位。"""
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import math
import re

from .project import Rejected


FACES = ("front", "right", "rear", "left")
HEIGHT_CM = 330
THICKNESS_CM = 20
SLOT = re.compile(r"(front|right|rear|left)/f([1-9]|1[0-2])/b([1-6])")
REPLACEMENTS = ("window", "solid", "shop", "balcony")


def validate(overrides, building_id):
    """用户仅指定稳定槽号和有限换型。门位、变换、尺度均由楼体派生。"""
    if not isinstance(overrides, dict) or len(overrides) > 4*12*6:
        raise Rejected("INVALID_REFINEMENT", "立面换型须按单栋的面、楼层和开间记录。", [building_id])
    for key, kind in overrides.items():
        slot = isinstance(key, str) and SLOT.fullmatch(key)
        if not slot or kind not in REPLACEMENTS:
            raise Rejected("INVALID_REFINEMENT", "立面槽号或换型无效，仅支持窗、实墙、店面和阳台。", [building_id])
        if slot[2] == "1" and kind == "balcony":
            raise Rejected("INVALID_REFINEMENT", f"{key} 是首层槽位，不能布置阳台。", [building_id])


def _preserved(detail):
    for field in ("author", "studio", "fallback"):
        if detail.get(field):
            return field
    return None


def _fraction(a, b, door):
    dx, dy = b[0]-a[0], b[1]-a[1]
    return ((door[0]-a[0])*dx+(door[1]-a[1])*dy)/(dx*dx+dy*dy)


def _door_bay(a, b, door, columns):
    pct = _fraction(a, b, door)
    return min(columns, max(1, math.floor(pct*columns+1e-6)+1))


def _doors(building, columns):
    a, b, c, d = building["footprintCm"]
    front = _door_bay(a, b, building["doorCm"], columns[0])
    # 后墙从第 3 点走向第 4 点，与前墙反向，在真实后门位置取槽。
    rear = _door_bay(c, d, building["detail"]["serviceDoorCm"], columns[2])
    return {f"front/f1/b{front}": "door", f"rear/f1/b{rear}": "service"}


def configure(building, overrides):
    """在精修、P1 收边及入口移动后调用。保留具有独立几何的楼栋。"""
    detail = building["detail"]
    if _preserved(detail):
        return
    footprint = building["footprintCm"]
    side = min(6, max(1, int(math.dist(footprint[0], footprint[3])/290+.5)))
    columns = [detail["bays"], side, detail["bays"], side]
    if overrides:
        doors = _doors(building, columns)
        for key in overrides:
            face, floor, bay = SLOT.fullmatch(key).groups()
            if int(floor) > building["floors"] or int(bay) > columns[FACES.index(face)]:
                raise Rejected("INVALID_REFINEMENT", f"本栋没有 {key} 槽位，请先清除对应换型。", [building["id"]])
            if key in doors:
                raise Rejected("INVALID_REFINEMENT", f"{key} 占用入口，请先恢复该槽或调整门位。", [building["id"]])
    detail["modules"] = dict(version=1, columns=columns, overrides=dict(overrides))


def summary(buildings):
    count = slots = 0
    kept = []
    for building in buildings:
        detail = building.get("detail", {})
        modules = detail.get("modules")
        if modules:
            count += 1
            slots += sum(modules["columns"])*building["floors"]
        else:
            kept.append(dict(id=building["id"], reason=_preserved(detail) or "inactive"))
    return dict(buildingCount=count, moduleCount=slots, preserved=sorted(kept, key=lambda row: row["id"]))


def _slots(building):
    modules = building["detail"]["modules"]
    columns, overrides = modules["columns"], modules["overrides"]
    doors = _doors(building, columns)
    for i, count in enumerate(columns):
        for floor in range(1, building["floors"]+1):
            default = "shop" if i == 0 and floor == 1 else "window"
            for bay in range(1, count+1):
                key = f"{FACES[i]}/f{floor}/b{bay}"
                yield i, floor, bay, key, doors.get(key, overrides.get(key, default))


def _digest(lines):
    return hashlib.sha256("\n".join(lines).encode("ascii")).hexdigest()[:16]


def verify_receipt(answer, buildings, verify):
    """用与 UE 一致的面、层、开间顺序核对实际模块组合及实例预算。"""
    planned = {b["id"]: b for b in buildings if "modules" in b.get("detail", {})}
    digests = {}
    total = instances = 0
    for row in answer["detailReadback"]:
        building = planned.get(row["id"])
        n, placed = row.get("moduleCount", 0), row.get("moduleInstances", 0)
        verify(type(n) is int and type(placed) is int)
        if not building:
            verify(n == placed == 0 and row.get("moduleDigest") is None)
            continue
        verify(n == sum(building["detail"]["modules"]["columns"])*building["floors"])
        verify(n <= placed <= min(24*n, row["instances"]))
        digest = _digest(f"{key}={kind}" for _, _, _, key, kind in _slots(building))
        verify(row.get("moduleDigest") == digest)
        digests[building["id"]] = digest
        total += n
        instances += placed
    verify(len(digests) == len(planned))
    if not planned and not any(k in answer for k in ("moduleCount", "moduleInstances", "moduleDigest")):
        return {}
    overall = _digest(f"{key}={digests[key]}" for key in sorted(digests)) if digests else None
    verify(type(answer.get("moduleCount")) is int and answer["moduleCount"] == total
           and type(answer.get("moduleInstances")) is int and answer["moduleInstances"] == instances
           and answer.get("moduleDigest") == overall)
    return dict(moduleCount=total, moduleInstances=instances, moduleDigest=overall)


def _frame(a, b, columns):
    length = math.dist(a, b)
    x, y = (b[0]-a[0])/length, (b[1]-a[1])/length
    normal = [round(y, 9), round(-x, 9), 0]
    half = THICKNESS_CM/2
    origin = (a[0]-y*half, a[1]+x*half)
    step = ((b[0]-a[0])/columns, (b[1]-a[1])/columns)
    return origin, step, round(length/columns, 6), normal, round(math.degrees(math.atan2(y, x)), 6)


def _at(origin, step, t, z):
    return [round(origin[0]+step[0]*t, 6), round(origin[1]+step[1]*t, 6), round(z, 6)]


def manifest(buildings):
    """构件制作清单。局部 +X 为推进方向，-Y 朝外，端口位于墙厚中轴底边。"""
    items = sorted(buildings, key=lambda row: row["id"])
    result = dict(version=1, unit="cm", **summary(items), buildings=[], types=[])
    tally, fabrication, widths = {}, {}, {}
    for b in items:
        modules = b.get("detail", {}).get("modules")
        if not modules:
            continue
        columns = modules["columns"]
        ring = b["footprintCm"]
        frames = [_frame(ring[i], ring[(i+1)%4], count) for i, count in enumerate(columns)]
        faces = [dict(face=face, columns=count, moduleCount=count*b["floors"])
                 for face, count in zip(FACES, columns)]
        slots = []
        for i, floor, bay, key, kind in _slots(b):
            origin, step, width, normal, yaw = frames[i]
            z = b["zCm"]+(floor-1)*HEIGHT_CM
            size = (width, THICKNESS_CM, HEIGHT_CM)
            tally[kind, size] = tally.get((kind, size), 0)+1
            slots.append(dict(id=f"{b['id']}/{key}", key=key, face=FACES[i], floor=floor, bay=bay, kind=kind,
                              centerCm=_at(origin, step, bay-.5, z+HEIGHT_CM/2), sizeCm=list(size),
                              yawDegrees=yaw, normal=normal, inCm=_at(origin, step, bay-1, z),
                              outCm=_at(origin, step, bay, z)))
            slot = slots[-1]
            if kind in ("door", "service"):
                # 门中心在真实外皮线上。按本面推进方向投影，分界线上归入后一槽，偏移为 0。
                door = b["doorCm"] if kind == "door" else b["detail"]["serviceDoorCm"]
                a, c = ring[i], ring[(i+1)%4]
                offset = (_fraction(a, c, door)-(bay-1)/columns[i])*math.dist(a, c)
                slot.update(doorCm=list(door), doorOffsetCm=round(min(width, max(0, offset)), 6))
            # 保留工程原始尺寸。制作统计按 0.1 mm 四舍五入，避免浮点尾差拆成两类。
            if width not in widths:
                widths[width] = float(Decimal(str(width)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP))
            spec = (widths[width], *size[1:])
            if (kind, spec) not in fabrication:
                fabrication[kind, spec] = dict(kind=kind, sizeCm=list(spec), count=0, sampleId=slot["id"])
            fabrication[kind, spec]["count"] += 1
        result["buildings"].append(dict(id=b["id"], columns=columns, moduleCount=len(slots), faces=faces, slots=slots))
    result["types"] = [dict(kind=k, sizeCm=list(s), count=n) for (k, s), n in sorted(tally.items())]
    result["fabricationTypes"] = sorted(fabrication.values(), key=lambda t: (-t["count"], t["kind"], t["sizeCm"]))
    return result
