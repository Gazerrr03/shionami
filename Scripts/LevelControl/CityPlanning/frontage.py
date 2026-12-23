"""街坊分宗和沿街建筑的持久化参数。求解时使用已确认的道路边界和保护范围。"""
import hashlib
import re

from .project import Rejected, encode

DEFAULTS = dict(mode="buildings", frontCm=1200, depthCm=1200, setbackCm=200, yardCm=400, gapCm=100,
                floors=4, variation=1, seed=19, blockIds=[], overrides={})
LIMITS = dict(frontCm=(600, 3000), depthCm=(600, 3000), setbackCm=(0, 1200), yardCm=(0, 1600),
              gapCm=(0, 1000), floors=(1, 12), variation=(0, 3), seed=(0, 2147483647))


def example():
    """沿河向南的双排街坊，按模板试排，不随启动自动写入工程。"""
    left, mid, right = -4400, 5400, 15200
    north, center, south = -800, -9100, -17400

    def edge(key, name, x, y, a, b, width=600, walk=300, bike=0):
        return dict(id=key, name=name, a=[x, y, 0], b=[a, b, 0], widthCm=width, walkCm=walk,
                    bikeCm=bike, frontCm=1200, depthCm=1200)

    return dict(version=1, network=True, seed=19, radiusCm=450, roads=[
        edge("edge-main", "沿河路", left, north, right, north, 800, 400),
        edge("park-avenue", "榆荫大道", left, center, right, center, 1000, 300, 100),
        edge("garden-south", "南园街", left, south, right, south),
        edge("garden-west", "西园街", left, north, left, south),
        edge("garden-center", "文昌路", mid, north, mid, south, 800, 300, 100),
        edge("garden-east", "东园街", right, north, right, south)],
        markings=True, fixtures=True, trafficSide="inherit", markingStyle={"arrow": {"enabled": True,"scale": 1}},
        planting={"enabled": False}, overrides={}, exclusions=[], pcg=dict(enabled=True, spacingCm=1050, seed=19),
        frontage={**DEFAULTS, "blockIds": [], "overrides": {}})


def validate(config):
    """禁止直接提交几何。单栋修改只接受层数和留空选项。"""
    if not isinstance(config, dict) or set(config) != set(DEFAULTS) or config["mode"] not in ("parcels", "buildings"):
        raise Rejected("INVALID_FRONTAGE", "分地与排楼参数不完整，请重新选择生成方式。")
    for key, (low, high) in LIMITS.items():
        if type(config[key]) is not int or not low <= config[key] <= high:
            raise Rejected("INVALID_FRONTAGE", f"街坊参数 {key} 超出范围，需为 {low} 至 {high} 的整数。")
    ids, changes = config["blockIds"], config["overrides"]
    if (not isinstance(ids, list) or len(ids) > 240
            or not all(isinstance(k, str) and re.fullmatch(r"b[a-f0-9]{12}", k) for k in ids)
            or len(set(ids)) != len(ids) or not isinstance(changes, dict) or len(changes) > 240):
        raise Rejected("INVALID_FRONTAGE", "街坊范围或单栋修改清单无效。")
    for key, opts in changes.items():
        if (not isinstance(key, str) or not re.fullmatch(r"b-b[a-f0-9]{12}-[0-9]+-[0-9]+", key)
                or not isinstance(opts, dict) or not opts or opts.keys() - {"floors", "omit"}
                or type(opts.get("omit", False)) is not bool or type(opts.get("floors", 1)) is not int
                or not 1 <= opts.get("floors", 1) <= 12):
            raise Rejected("INVALID_FRONTAGE", "单栋修改仅支持 1 至 12 层或暂留空地。")


def waterfront(project):
    """样区总平面底图的河面和步道，空场不继承河岸占地。"""
    if project.get("kind") == "blank":
        return []
    return [(-7100, 3550, 17900, 11875), (-2725, 2800, 13525, 3800)]


def generate(project, geometry, config, profiles=None):
    from .block_frontage import generate as solve
    reserved = [dict(id=area["id"], polygonCm=area["polygonCm"], zCm=0) for area in project["areas"]]
    for key, (x, y, r, t) in zip(("river", "walk"), waterfront(project)):
        reserved.append(dict(id=key, polygonCm=[[x,y], [r,y], [r,t], [x,t]], zCm=0))
    reserved.extend(dict(id=lot["id"], polygonCm=lot["polygonCm"], zCm=lot["positionCm"][2])
                    for lot in geometry["lots"] if lot.get("edited"))
    return solve(geometry, config, reserved, profiles)


def inventory(result):
    """逐项记录地块、通巷和单栋的版本摘要，工程不持久化派生几何。"""
    return {"frontage/" + row["id"]: hashlib.sha256(encode(row).encode("utf-8")).hexdigest()[:24]
            for group in ("parcels", "lanes", "buildings") for row in result.get(group, [])}


def ground(geometry, config, profiles=None):
    """仅发送本轮生成范围的街坊底面、地块与通院巷，支持只分地不排楼。"""
    plan = geometry.get("frontage", {})
    if profiles is not None:
        active = {key for key, item in profiles.items() if item is not None}
    elif "activeBlockIds" in plan:
        active = set(plan["activeBlockIds"])
    elif config:
        active = set(config["blockIds"]) if config["blockIds"] else None
    else:
        return []
    result = []
    for kind, rows in (("block", geometry["blocks"]), ("parcel", plan.get("parcels", [])), ("lane", plan.get("lanes", []))):
        for row in rows:
            if active is not None and row.get("blockId", row["id"]) not in active:
                continue
            result.append(dict(id=row["id"], kind=kind, polygonCm=[list(p) for p in row["polygonCm"]],
                               zCm=row.get("zCm", 0)))
    return result

