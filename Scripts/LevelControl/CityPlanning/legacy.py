"""NewMap 只读投影。旧草案保留原格式，不对工作台发出任何写操作。"""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading

import live_layout as ll
import placement_review

_FILES = ("scene.json", "draft.json", "placement-edits.json", "sketch.json", "packages.json")
_lock = threading.Lock()
_cache = None


def _stamp(root):
    return tuple((p.stat().st_size, p.stat().st_mtime_ns) if p.is_file() else None
                 for p in (root / name for name in _FILES))


def _buildings(items):
    from city_mcp import _node
    script = Path(__file__).with_name("legacy_buildings.cjs")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("NODE_")}
    proc = subprocess.run([_node(), script], input=json.dumps(items, ensure_ascii=False,
                          allow_nan=False).encode(), capture_output=True, timeout=12,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), env=env)
    if proc.returncode:
        raise ValueError("旧楼目录无法解析，请用原工作台核对当前草案。")
    return json.loads(proc.stdout)


def _project(root):
    plan = placement_review.planning_context(root)
    draft = ll.read_json(root / "draft.json", {})
    actual = plan["scene"].get("components", [])
    original = {item["id"]: item for item in actual}
    rows = draft.get("objects", original)
    if len(original) != len(actual) or any(k != row.get("id") for k, row in rows.items()):
        raise ValueError("构件 ID 冲突，已停止读取。")
    items = list(rows.values())
    review = draft.get("streetReview") or {}
    rules = draft.get("street", plan["scene"].get("street")) or {}
    roads = rules.get("roads", [])
    buildings = _buildings(items)
    if len(set(b["id"] for b in buildings)) != len(buildings):
        raise ValueError("楼栋编号重复，请在原草案检查分组。")
    street_count = sum(ll.street_piece(c) for c in items)
    changed = sorted(key for key in rows.keys() & original.keys() if original[key] != rows[key])
    def keep(row, keys):
        return {k: row[k] for k in keys if k in row}
    return {
        "readOnly": True, "map": "/Game/AI_layout/level/NewMap",
        "revision": draft.get("revision"), "draftId": draft.get("draftId"),
        "sceneRevision": plan["revisions"]["scene"], "unit": "cm",
        "counts": {"components": len(items), "ordinary": len(items)-street_count, "street": street_count,
                   "roads": len(roads), "buildings": len(buildings),
                   "lots": len(review.get("lots", [])), "blocks": len(review.get("blocks", [])),
                   "unlinked": sum(not b["lotId"] for b in buildings),
                   "parcelEdits": len(rules.get("parcelEdits", [])),
                   "locked": sum(bool(c.get("locked")) for c in items),
                   "moves": len(plan["moves"]), "issues": len(plan["issues"]),
                   "sketchShapes": len(plan["sketch"].get("shapes", []))},
        "limits": {"ordinary": ll.COMPONENT_LIMIT, "street": ll.STREET_LIMIT, "parts": ll.PART_LIMIT},
        "diff": {"added": sorted(rows.keys()-original.keys()), "removed": sorted(original.keys()-rows.keys()),
                 "changed": changed, "roadsChanged": rules != (plan["scene"].get("street") or {}),
                 "terrainChanged": draft.get("terrain") != plan["scene"].get("terrain")},
        "buildings": buildings,
        "roads": [keep(r, ("id", "a", "b", "widthCm", "walkCm", "bikeCm", "pointsCm")) for r in roads],
        "lots": [keep(lot, ("id", "polygonCm", "areaM2", "roadId")) for lot in review.get("lots", [])],
        "blocks": [keep(block, ("id", "polygonCm", "areaM2")) for block in review.get("blocks", [])]
    }


def snapshot(root=None):
    """同一磁盘版本只解析一次，跨版本读取作废。此函数不写缓存到磁盘。"""
    global _cache
    root = Path(root or ll.ROOT)
    with _lock:
        stamp = _stamp(root)
        if _cache and _cache[:2] == (root, stamp):
            return _cache[2]
        if not any(stamp[:2]):
            raise ValueError("没有找到 NewMap 的存档或草案。")
        projection = _project(root)
        if _stamp(root) != stamp:
            raise ValueError("读取期间原草案有变动，请刷新。")
        _cache = root, stamp, projection
        return projection


def freeze(root=None, destination=None):
    """仅用于迁移验收。原始字节、审核清单与会话文件分开存放。"""
    root = Path(root or ll.ROOT)
    destination = Path(destination or ll.PROJECT / "Saved/CityPlanning/Baselines")
    stamp = _stamp(root)
    blobs = {key: (root / key).read_bytes() for key in _FILES if (root / key).is_file()}
    if not blobs or stamp != _stamp(root):
        raise ValueError("源数据缺失或已更改。")
    hashes = {key: hashlib.sha256(blob).hexdigest() for key, blob in blobs.items()}
    key = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()[:20]
    folder = destination / key
    destination.mkdir(parents=True, exist_ok=True)
    if not folder.exists():
        with tempfile.TemporaryDirectory(dir=ll.PROJECT / "Saved/Temp") as tmp:
            path = Path(tmp)
            for name, blob in blobs.items():
                (path / name).write_bytes(blob)
            manifest = {"hashes": hashes, "review": snapshot(path)}
            ll.atomic(path / "manifest.json", manifest)
            path.rename(folder)
    if any((folder / name).read_bytes() != raw for name, raw in blobs.items()):
        raise ValueError("隔离副本与原始数据不一致。")
    return folder

