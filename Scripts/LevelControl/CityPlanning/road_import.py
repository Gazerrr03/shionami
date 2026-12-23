"""独立城市工作台的中心线导入。复用原解析器，图纸仅通过子进程标准输入传递。"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

from road_vector import MAX_FILE, MAX_REQUEST


BASE = Path(__file__).resolve().parents[1]
TEMP = BASE.parents[1] / "Saved/Temp"
FORMATS = {"dwg", "dxf", "svg", "3dm", "geojson", "json", "gpx", "kml", "shp", "zip"}
OPTIONS = {
    "action", "name", "kind", "file", "coordinates", "unit", "scale", "originMode", "anchorCm",
    "yawDegrees", "layers", "ids", "toleranceCm", "simplifyCm", "widthCm", "bikeCm", "walkCm",
    "radiusCm", "depthCm", "frontCm", "limit",
}
BATCH_LIMIT = 16  # Vector.lines.convert 的单批上限。工作台路网可多次追加到 48 段。
_SLOTS = threading.BoundedSemaphore(2)


def dispatch(data):
    """只读试算图层或指定线条，返回原生 street 规则，不读取工程或写入道路。"""
    if not isinstance(data, dict) or data.get("action") not in ("inspect", "build") or data.keys() - OPTIONS:
        raise ValueError("中心线图纸操作或选项无效")
    binary = data.get("file")
    if not isinstance(binary, str) or not 0 < len(binary) <= 4*((MAX_FILE+2)//3):
        raise ValueError("请上传非空图纸，大小不超过 32 MiB")
    name = data.get("name", "")
    kind = data.get("kind") or (name.rsplit(".", 1)[-1] if isinstance(name, str) else "")
    if not isinstance(kind, str) or kind.lower().lstrip(".") not in FORMATS:
        raise ValueError("请选择 DWG、DXF、SVG、3DM、GeoJSON、KML、GPX、SHP 或 ZIP 中心线图纸")
    limit = data.get("limit", BATCH_LIMIT)
    if type(limit) is not int or not 0 <= limit <= 48:
        raise ValueError("当前路网可用额度应在 0 至 48 段之间")
    payload = dict(data, kind=kind.lower().lstrip("."), limit=min(limit, BATCH_LIMIT))
    payload.pop("name", None)  # 不把客户端文件名或目录交给解析器。
    raw = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(raw) > MAX_REQUEST:
        raise ValueError("图纸或选线参数过大")
    if not _SLOTS.acquire(timeout=1):
        raise ValueError("已有图纸正在解析，请稍后再试")
    try:
        # 旧入口的缓存固定在 CityV4。新工程直接调用同一 worker，所有临时数据独立。
        TEMP.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="CityRoadImport-", dir=TEMP) as temp:
            env = dict(os.environ, TEMP=temp, TMP=temp, TMPDIR=temp, XDG_CACHE_HOME=temp, XDG_CONFIG_HOME=temp)
            for var in ("NODE_OPTIONS", "NODE_PATH", "EZDXF_CONFIG_FILE"):
                env.pop(var, None)
            proc = subprocess.run(
                [sys.executable, "-I", "-B", "-X", "utf8", str(BASE / "road_vector_worker.py")],
                cwd=temp, env=env, input=raw, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                timeout=32, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if proc.returncode or not proc.stdout:
            raise ValueError("图纸解析进程中断，请检查图纸及本机矢量依赖")
        result = json.loads(proc.stdout)
        if "error" in result:
            raise ValueError(result["error"])
        return result
    except subprocess.TimeoutExpired:
        raise ValueError("解析超过 32 秒，请按区域导出简化后的中心线") from None
    finally:
        _SLOTS.release()
