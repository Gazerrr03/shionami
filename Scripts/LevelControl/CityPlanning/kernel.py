"""city-kernel/1 本机几何通道。二维坐标为局部厘米，面积为平方米。

一个进程顺序处理任务，回应必须带原任务号。启动前找不到可用程序时使用
独立的 Python 求解器。运行中的任务失败会报错，不拼接或重投两份结果。
"""
import atexit
import json
import math
from pathlib import Path
import queue
import subprocess
import threading
import uuid

PROTOCOL = "city-kernel/1"
TOLERANCE_CM = 0.01
_EXE = Path(__file__).resolve().parents[3] / "Saved/CityPlanning/Bin/CityKernel.exe"
_lock = threading.Lock()
_worker = None


class _Worker:
    """按需启动的无状态子进程，读线程让调用者可超时回收失联的进程。"""

    def __init__(self):
        self.process = subprocess.Popen(
            [str(_EXE)], cwd=_EXE.parent, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        self.replies = queue.Queue()
        self.reader = threading.Thread(target=self._read, daemon=True, name="city-kernel")
        self.reader.start()

    def _read(self):
        try:
            for line in self.process.stdout:
                self.replies.put(line)
        finally:
            self.replies.put(None)

    def close(self):
        if self.process.poll() is None:
            self.process.kill()
        self.process.wait()
        self.reader.join()
        self.process.stdout.close()
        self.process.stdin.close()

    def call(self, data):
        task = uuid.uuid4().hex
        try:
            raw = json.dumps(dict(data, taskId=task), allow_nan=False, separators=(",", ":")).encode()
        except (ValueError, TypeError, OverflowError) as exc:
            raise ValueError("几何请求需要有效 JSON 和有限数值") from exc
        if len(raw) > 1024 * 1024:
            raise ValueError("单次几何请求超过 1 MiB")
        self.process.stdin.write(raw + b"\n")
        self.process.stdin.flush()
        line = self.replies.get(timeout=5)
        if not line:
            raise OSError("几何进程未返回结果")
        try:
            reply = json.loads(line)
        except ValueError as exc:
            raise OSError("几何进程响应无效") from exc
        if not isinstance(reply, dict) or reply.get("taskId") != task:
            raise OSError("几何进程响应任务号不符")
        if reply.get("ok") is False:
            raise ValueError(reply["error"])
        if not reply.get("ok") or not isinstance(reply.get("result"), dict):
            raise OSError("几何进程响应不完整")
        return reply["result"]


def _stop():
    global _worker
    if _worker is not None:
        _worker.close()
        _worker = None


def close():
    """服务退出时回收子进程，下一次查询会按需重新启动。"""
    with _lock:
        _stop()


atexit.register(close)


def _start():
    global _worker
    if _worker is not None and _worker.process.poll() is not None:
        _stop()
    if _worker is None and _EXE.is_file():
        try:
            _worker = _Worker()
            if _worker.call({"op": "ping"}).get("protocol") != PROTOCOL:
                _stop()
        except (OSError, queue.Empty, ValueError):
            _stop()
    return _worker


def status():
    """available 只表示本机 C++ 可用。程序缺失时仍可使用 Python。"""
    with _lock:
        native = _start() is not None
        return {"available": native, "backend": "cpp" if native else "python", "protocol": PROTOCOL}


def _run(data, fallback):
    with _lock:
        worker = _start()
        if worker:
            try:
                return worker.call(data)
            except (OSError, queue.Empty) as exc:
                _stop()
                raise ValueError("几何进程失联，本次任务未完成") from exc
    return fallback()


def _number(value, low, high, name):
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError(f"{name} 应为 {low} 至 {high} 范围内的数值")
    return float(value)


def _points(raw, low, high):
    if not isinstance(raw, (list, tuple)) or not low <= len(raw) <= high:
        raise ValueError(f"需要 {low} 至 {high} 个顶点")
    result = []
    for point in raw:
        if not isinstance(point, (list, tuple)) or len(point) != 2:
            raise ValueError("每个顶点需要两个坐标")
        result.append([_number(v, -1e8, 1e8, "坐标") for v in point])
    return result


def _sub(a, b):
    return a[0] - b[0], a[1] - b[1]


def _lerp(a, b, t):
    return [x + (y - x) * t for x, y in zip(a, b)]


def round_trip(point_m, origin_cm=(0, 0, 0)):
    """米制三维坐标叠加局部原点后转厘米，并反解回输入坐标，屏幕轴向另行处理。"""
    def convert():
        if not all(isinstance(p, (tuple, list)) and len(p) == 3 for p in (point_m, origin_cm)):
            raise ValueError("坐标和原点都需要三个分量")
        base = [_number(x, -1e8, 1e8, "originCm") for x in origin_cm]
        cm = [_number(b + 100*_number(x, -1e6, 1e6, "pointM"), -1e8, 1e8, "pointCm")
              for x, b in zip(point_m, base)]
        return dict(pointCm=cm, pointM=[(x-b)/100 for x, b in zip(cm, base)])
    return _run(dict(op="roundTrip", pointM=point_m, originCm=origin_cm), convert)


def _split_py(raw, at):
    points = _points(raw, 2, 4096)
    chain = [0.0]
    for a, b in zip(points, points[1:]):
        distance = math.dist(a, b)
        if distance <= TOLERANCE_CM:
            raise ValueError("折线存在重合或过短的线段")
        chain.append(chain[-1] + distance)
    length = chain[-1]
    at = length / 2 if at is None else _number(at, 0, length, "里程")
    if at <= TOLERANCE_CM or length - at <= TOLERANCE_CM:
        raise ValueError("切分里程必须在折线内部")
    i = next(k for k in range(1, len(chain)) if chain[k] >= at - TOLERANCE_CM)
    if i+1 < len(chain) and abs(chain[i] - at) <= TOLERANCE_CM:
        cut, at = points[i], chain[i]
        left, right = points[:i+1], points[i:]
        i += 1
    else:
        cut = _lerp(points[i-1], points[i], (at - chain[i-1]) / (chain[i] - chain[i-1]))
        left, right = points[:i] + [cut], [cut] + points[i:]
    delta = _sub(points[i], points[i-1])
    return dict(lengthCm=length, atCm=at, pointCm=cut, leftCm=left, rightCm=right,
                direction=[v / math.hypot(*delta) for v in delta])


def split_polyline(points_cm, at_cm=None):
    """按二维累计里程切分。默认取半程，切在顶点时采用下一段的方向。"""
    return _run(dict(op="split", pointsCm=points_cm, atCm=at_cm),
                lambda: _split_py(points_cm, at_cm))


def _solve_py(area, rules, through):
    if not isinstance(area, dict) or not isinstance(rules, dict) or through not in ("parcel", "building"):
        raise ValueError("需要区域、规则和有效的生成层级")
    key = area.get("id")
    if key not in ("zone-east", "zone-west") or area.get("locked", False) is not False:
        raise ValueError("目标必须是未锁定的河岸东段或西段")
    a, b, c, d = _points(area.get("polygonCm"), 4, 4)
    u, v = _sub(b, a), _sub(d, a)
    width, depth = math.hypot(*u), math.hypot(*v)
    if (min(width, depth) <= TOLERANCE_CM
            or math.dist(_sub(c, b), v) > TOLERANCE_CM
            or abs(u[0]*v[0] + u[1]*v[1]) > TOLERANCE_CM * min(width, depth)):
        raise ValueError("需要有效矩形，第一条边为临街边")

    def rule(name, low=1, high=1e6):
        return _number(rules.get(name), low, high, name)

    n = math.floor((width + 1e-7) / rule("minFrontageCm"))
    if not 1 <= n <= 4096:
        raise ValueError("面宽不足或分宗数量超过 4096")
    built = through == "building"
    issues = []
    house = height = back = coverage = far = 0
    floors = 0
    if built:
        setback, house, floors = rule("streetSetbackCm", 0), rule("depthCm"), rule("floors", 1, 300)
        if not floors.is_integer():
            raise ValueError("层数必须是整数")
        if setback + house > depth + 1e-7:
            raise ValueError("退街和建筑进深超过地界")
        back = max(0, depth - setback - house)
        height = rule("groundHeightCm") + (floors - 1) * rule("upperHeightCm")
        coverage, far = house / depth, house * floors / depth
        for code, message, actual, limit in (
            ("COVERAGE_EXCEEDED", "建筑覆盖率超过上限", coverage, rule("maxCoverage", 0, 1)),
            ("FAR_EXCEEDED", "容积率超过上限", far, rule("maxFar", 0, 300)),
        ):
            if actual > limit + 1e-12:
                issues.append(dict(code=code, message=message, areaId=key, actual=actual, limit=limit))
    metrics = dict(parcelCount=n, buildingCount=n if built else 0, lotAreaM2=width*depth/10000,
                   footprintM2=width*house/10000, grossFloorAreaM2=width*house*floors/10000,
                   far=far, coverage=coverage, heightCm=height, backYardDepthCm=back)
    generated = []
    for i in range(n):
        # 每条界线从原边等比分点，避免逐户累加产生累计漂移。
        p, q = _lerp(a, b, i/n), _lerp(a, b, (i+1)/n)
        s, r = _lerp(d, c, i/n), _lerp(d, c, (i+1)/n)
        record = dict(parcelId=f"{key[5:]}-p{i+1}", parcelCm=[p, q, r, s])
        if built:
            start, end = setback / depth, (setback + house) / depth
            fp = [_lerp(p, s, start), _lerp(q, r, start), _lerp(q, r, end), _lerp(p, s, end)]
            record.update(buildingId=f"{key[5:]}-b{i+1}", footprintCm=fp,
                          doorCm=[*_lerp(fp[0], fp[1], .5), 0])
        generated.append(record)
    return dict(metrics=metrics, generated=generated, issues=issues)


def solve(area, rules, through="building"):
    """按首条临街边均分矩形。超指标保留可审查的方案，非法几何直接拒绝。"""
    return _run(dict(op="solve", area=area, rules=rules, through=through),
                lambda: _solve_py(area, rules, through))
