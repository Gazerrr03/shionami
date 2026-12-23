"""片区参数与普通道路共用同一份草案。这里只安排生成顺序和街坊归属。"""
from copy import deepcopy
import hashlib
import re

from . import district_network as network, frontage
from .project import Rejected, encode

FIELDS = network.FIELDS | {"through", "form", "floors"}


def _network(options):
    return {key: options[key] for key in network.FIELDS}


def _grid(options):
    if (not isinstance(options, dict) or set(options) != FIELDS
            or options["through"] not in ("roads", "parcels", "buildings")
            or options["form"] not in ("mixed", "row", "detached")
            or type(options["floors"]) is not int or not 1 <= options["floors"] <= 12):
        raise Rejected("INVALID_DISTRICT", "请检查片区范围、生成层级、建筑组合与层数。")
    return network.prepare(_network(options))


def _digest(roads):
    # JavaScript 会将坐标 2800.0 再序列化为 2800，数值相同应保留同一指纹。
    def canonical(value):
        if isinstance(value, dict):
            return {k: canonical(v) for k, v in value.items() if k != "locked" or v}
        if isinstance(value, list):
            return [canonical(v) for v in value]
        return int(value) if isinstance(value, float) and value.is_integer() else value
    payload = canonical(sorted(roads, key=lambda r: r["id"]))
    return hashlib.sha256(encode(payload).encode()).hexdigest()[:24]


def validate(rules):
    seen = set()
    records = rules.get("districts", [])
    if (not isinstance(records, list) or len(records) > 12 or type(rules.get("districtOnly", False)) is not bool
            or rules.get("districtOnly") and not records):
        raise Rejected("INVALID_DISTRICT", "片区清单无效，单个工程最多 12 个片区。")
    for row in records:
        if not isinstance(row, dict) or set(row) != {"options", "roadIds", "grid", "source", "fingerprint"}:
            raise Rejected("INVALID_DISTRICT", "片区记录字段不完整。")
        grid = _grid(row["options"])
        key, ids = row["options"]["id"], row["roadIds"]
        if (key in seen or encode(row["grid"]) != encode(grid) or row["source"] not in ("pcg", "local")
                or not isinstance(row["fingerprint"], str) or not re.fullmatch(r"[a-f0-9]{24}", row["fingerprint"])
                or not isinstance(ids, list) or not 1 <= len(ids) <= 48
                or not all(isinstance(k, str) and k.startswith(key+"_") for k in ids) or len(set(ids)) != len(ids)):
            raise Rejected("INVALID_DISTRICT", "片区编号、道路归属或网格不一致。")
        seen.add(key)


def _protect(project, bounds):
    x, y, r, t = bounds
    protected = frontage.waterfront(project)
    for area in project["areas"]:
        xs, ys = zip(*[p[:2] for p in area["polygonCm"]])
        protected.append((min(xs), min(ys), max(xs), max(ys)))
    if any(x < c and y < d and r > a and t > b for a, b, c, d in protected):
        raise Rejected("DISTRICT_OVERLAP", "框内有既有宗地、滨水步道或河面，请在空地上重新框选。")
    return protected


def _belongs(block, row):
    x, y, r, t = row["options"]["boundsCm"]
    return (bool(set(row["roadIds"]).intersection(block["roadIds"]))
            and all(x <= p[0] <= r and y <= p[1] <= t for p in block["polygonCm"]))


def _profile(block, row, base):
    options = row["options"]
    if options["through"] == "roads":
        return None
    form = options["form"]
    if form == "mixed":
        # 以空间行列分配连续式和独立式，切换层数或调整道路名称不会洗牌。
        grid = row["grid"]
        x, y, r, t = grid["boundsCm"]
        poly = block["polygonCm"]
        i = int((sum(p[0] for p in poly)/len(poly)-x)*grid["cols"]/(r-x))
        j = int((sum(p[1] for p in poly)/len(poly)-y)*grid["rows"]/(t-y))
        form = "row" if (i+j+options["seed"]) % 2 else "detached"
    result = dict(base, mode=options["through"], floors=options["floors"], seed=options["seed"])
    if form == "row":
        result["gapCm"] = max(0, base["gapCm"]-100)
    else:
        result["gapCm"] = min(1000, base["gapCm"]+350)
        result["frontCm"] = min(3000, base["frontCm"]+300)
        result["yardCm"] = min(1600, base["yardCm"]+200)
    return result


def profiles(rules, geometry):
    """每个片区独立停在道路、地块或建筑层。片区外保留原街坊范围。"""
    if not rules.get("districts"):
        return None
    base = rules.get("frontage")
    selected = set(base["blockIds"]) if base else set()
    result, reports = {}, []
    for row in rules["districts"]:
        owned = [b for b in geometry["blocks"] if _belongs(b, row)]
        reports.append(dict(id=row["options"]["id"], blockIds=[b["id"] for b in owned],
                            parcelCount=0, buildingCount=0))
        for block in owned:
            key = block["id"]
            result[key] = _profile(block, row, base) if base and (not selected or key in selected) else None
    if not rules.get("districtOnly"):
        for block in geometry["blocks"]:
            key = block["id"]
            if key not in result and (not selected or key in selected):
                result[key] = base
    geometry["districts"] = reports
    return result


def summarize(geometry):
    plan = geometry.get("frontage", {})
    for row in geometry.get("districts", []):
        ids = set(row["blockIds"])
        row["parcelCount"] = sum(p["blockId"] in ids for p in plan.get("parcels", []))
        row["buildingCount"] = sum(p["blockId"] in ids for p in plan.get("buildings", []))


def plan(project, rules, options, provider=None):
    """先试算再交给道路编辑器，失败时不替换原预览票据，也不写工程。"""
    from . import road_editor
    try:
        road_editor.validate(project, rules)
        grid = _grid(options)
        protected = _protect(project, options["boundsCm"])
        key = options["id"]
        proposed = deepcopy(rules)
        records = proposed.setdefault("districts", [])
        previous = next((v for v in records if v["options"]["id"] == key), None)
        if not records:
            proposed["districtOnly"] = "frontage" not in proposed
        if previous:
            records.remove(previous)
        owners = set(previous["roadIds"]) if previous else set()
        old = [v for v in proposed["roads"] if v["id"] in owners]
        keep = [v for v in proposed["roads"] if v["id"] not in owners]
        spec = _network(options)
        receipt = {}
        if previous and spec == _network(previous["options"]):
            # 改楼型和生成层级时保留道路工具的手改、锁定状态与顺序。
            row = dict(previous, options=options)
        else:
            if any(v.get("locked") for v in old):
                raise Rejected("LOCKED", "片区中有锁定道路，请先解锁再调整路网。")
            if previous and _digest(old) != previous["fingerprint"]:
                raise Rejected("MANUAL_ROADS", "片区道路已经手改。请撤销手改或另建片区，以免覆盖。")
            receipt = provider(project, grid) if provider else None
            lines = receipt["districtLines"] if receipt else network.lines(grid)
            roads = network.generate(spec, grid, lines, keep)
            network.validate_outlet(roads, protected)
            proposed["roads"] = keep + roads
            row = dict(options=options, roadIds=[v["id"] for v in roads], grid=grid,
                       source="pcg" if receipt else "local", fingerprint=_digest(roads))
        records.append(row)
        config = proposed.setdefault("frontage", deepcopy(frontage.DEFAULTS))
        if config["blockIds"]:
            # 切换到片区后保留原有街坊的显式选择，追加本片区的街坊。
            _, geometry, _ = road_editor.solve(project, proposed, project["results"])
            ids = [b["id"] for b in geometry["blocks"] if _belongs(b, row)]
            config["blockIds"] = sorted(set(config["blockIds"] + ids))
        result = road_editor.review(project, {"rules": proposed})
        if result["issues"]:
            problem = result["issues"][0]
            raise Rejected(problem["code"], problem["message"])
        report = result["geometry"]["districts"][-1]
        if not report["blockIds"]:
            raise Rejected("OPEN_BLOCK", "范围内没有围合街坊，请调整范围或恢复外围道路。")
        task = {k: receipt[k] for k in ("districtTaskId", "districtNode")} if receipt else {}
        if receipt and "wireRevision" in receipt:
            task["wireRevision"] = receipt["wireRevision"]
        return dict(rules=result["rules"], summary=report, source=row["source"], **task)
    except Rejected:
        raise
    except ValueError as exc:
        raise Rejected("BUDGET_EXCEEDED" if "预算" in str(exc) else "INVALID_DISTRICT", str(exc)) from exc
    except (KeyError, TypeError, IndexError, ArithmeticError) as exc:
        raise Rejected("INVALID_DISTRICT", "请核对片区及其原有道路。") from exc
