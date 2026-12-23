"""雨夜十字的原始铺装范围。只有试算可略过待归档的旧件，写入仍按实际场景校验。"""
from street_geometry import cut

ROAD = "rain/street/road/solid"
SKY = "rain/weather/sky/skin"
GLINTS = "rain/weather/glints/skin"
AXES = {"rain_ew": (1, 2460), "rain_ns": (0, 2820)}


def _original_mesh(row, key):
    name = "SM_Rain_" + key.removeprefix("rain/").replace("/", "_")
    return (row.get("id") == key and row.get("kind") == "asset_mesh" and
            row.get("assetPath") == f"/Game/AI_layout/RainCrossing/Modules/{name}.{name}")


def archived_glints(component, items):
    """旧灯晕共用一个独立天气网格，原路灯和信号灯封存时同步停用，恢复时由原 JSON 重新启用。"""
    if not _original_mesh(component, GLINTS) or component.get("collision") is not False:
        return False
    if any(isinstance(c.get("id"), str) and c["id"].startswith("rain/street/") for c in items):
        return False
    archive = next((c.get("rainRoadArchive") for c in items if _original_mesh(c, SKY)), None)
    if not isinstance(archive, dict) or type(archive.get("version")) is not int or archive["version"] != 1:
        return False
    rows = archive.get("rows")
    if not isinstance(rows, list) or not all(
            isinstance(c, dict) and isinstance(c.get("id"), str) and c["id"].startswith("rain/street/")
            for c in rows):
        return False
    return (any(_original_mesh(c, ROAD) for c in rows) and
            any(c["id"].startswith(("rain/street/lamp/", "rain/street/signal/")) for c in rows))


def original(row):
    return row.get("rainProfile") == "RainCrossing" and row.get("id") in AXES


def preview(data, items):
    if data.get("previewOriginalRoads") is not True:
        return items
    if {r.get("id") for r in data["rules"]["roads"] if original(r)} != AXES.keys():
        raise ValueError("雨夜十字共用一份网格，首次转入请保留两个方向。")
    old = {c["id"]: c for c in items if c["id"].startswith("rain/street/")}
    if ROAD not in old or any(c.get("locked") for c in old.values()):
        raise ValueError("原路网已改变或有锁定街具，请重新读取草案。")
    return [c for c in items if c["id"] not in old]


def historic_pavement(road, overlap, vehicles, mask, cid):
    """原建筑基底本就覆盖步道。仅放行原步道投影，不放行新增越界或车道压楼。"""
    if not road.get("rain") or not cid.startswith("rain/architecture/"):
        return False
    axis, limit = AXES[road["id"]]
    return (all(abs(p[axis]) <= limit+.01 and -16800.01 <= p[1-axis] <= 36000.01
                for p in overlap) and not any(cut(face, mask)[0] for face in vehicles))
