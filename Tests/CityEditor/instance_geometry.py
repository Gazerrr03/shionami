"""以原始世界坐标、尺寸和模 360° 的角度一一核对 UE 合批实例。"""
from collections import defaultdict
from itertools import product
import math


def inspect_instances(expected, actual):
    """每项为 (网格, 碰撞, 位置 cm, 尺寸 cm, 偏航角度)。空间索引只用于加速查找。"""
    tol_cm = .05
    tol_deg = .001
    if len(expected) != len(actual):
        raise AssertionError(('counts', len(expected), len(actual)))
    by_cell = defaultdict(list)
    for i, (shape, hit, pos, _, _) in enumerate(actual):
        by_cell[(shape, hit, *(math.floor(q) for q in pos))].append(i)
    remaining = set(range(len(actual)))
    worst = [0., 0., 0.]
    angle_sample = None
    rounded = 0
    for shape, hit, pos, size, yaw in expected:
        bounds = [range(math.floor(q-tol_cm), math.floor(q+tol_cm)+1) for q in pos]
        candidates = []
        for cell in product(*bounds):
            for i in by_cell.get((shape, hit, *cell), ()):
                if i not in remaining:
                    continue
                _, _, p, s, y = actual[i]
                errors = math.dist(p, pos), math.dist(s, size), abs(math.remainder(y-yaw, 360.))
                if max(errors[:2]) <= tol_cm and errors[2] <= tol_deg:
                    candidates.append((errors, i))
        if not candidates:
            raise AssertionError(('transform', shape, hit, pos, size, yaw))
        errors, best = min(candidates)
        remaining.remove(best)
        worst = [max(a,b) for a,b in zip(worst,errors)]
        # 仅为旧报告记录跨格数量，不能以四舍五入后的格号判定几何误差。
        _, _, p, s, y = actual[best]
        cross = round((yaw+180)%360,2)%360 != round((y+180)%360,2)%360
        if cross and not angle_sample:
            angle_sample = dict(positionCm=pos, expectedDegrees=yaw, actualDegrees=y, errorDegrees=errors[2])
        if cross or any(round(a,1) != round(b,1) for a,b in zip((*p,*s), (*pos,*size))):
            rounded += 1
    return dict(maxPositionErrorCm=worst[0], maxSizeErrorCm=worst[1], maxYawErrorDeg=worst[2],
                rounding=rounded, angleBoundaryExample=angle_sample)
