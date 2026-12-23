"""厘米平面运算。仅使用标准库，将相交铺装分解到现有方块和直角三棱柱。"""
import math

EPS = .00001


def sub(a, b):
    return a[0]-b[0], a[1]-b[1]


def cross(a, b):
    return a[0]*b[1]-a[1]*b[0]


def dot(a, b):
    return a[0]*b[0]+a[1]*b[1]


def turn(a, b, c):
    return cross(sub(b, a), sub(c, a))


def hull(points):
    # 几何上同一点常由端面和弧线两次计算，末位误差会导致排序把同一竖边拆开。
    pts = sorted({(round(x,8),round(y,8)) for x,y in points})

    def chain(sequence):
        stack = []
        for p in sequence:
            while len(stack) > 1 and turn(stack[-2], stack[-1], p) <= EPS:
                stack.pop()
            stack.append(p)
        return stack[:-1]

    return chain(pts)+chain(reversed(pts)) if len(pts) >= 3 else []


def rect(a, u, lo, hi, left, right):
    """首尾沿 u 递增，横向坐标从小到大，轮廓按数学正向。"""
    return [(a[0]+s*u[0]-t*u[1], a[1]+s*u[1]+t*u[0])
            for s, t in ((lo, left), (hi, left), (hi, right), (lo, right))]


def split(poly, a, b):
    """直线切分凸多边形。共线点可被两边共用。"""
    inside, outside = [], []
    prev = poly[-1]
    last = turn(a, b, prev)
    for p in poly:
        d = turn(a, b, p)
        if d > EPS and last < -EPS or d < -EPS and last > EPS:
            t = last/(last-d)
            q = tuple(x+(y-x)*t for x, y in zip(prev, p))
            inside.append(q)
            outside.append(q)
        if d >= -EPS:
            inside.append(p)
        if d <= EPS:
            outside.append(p)
        prev, last = p, d
    return inside, outside


def cut(poly, mask):
    """返回交集与差集。未相交时保留原片，避免被边的延长线无意义细分。"""
    work, pieces = poly, []
    # 优先裁掉两条长边的外侧，避免斜街段两端的延长线细分远处路面。
    edges = [(mask[i-1], v) for i, v in enumerate(mask)]
    for a, b in sorted(edges, key=lambda p: -math.dist(*p)):
        work, outer = split(work, a, b)
        if len(work) < 3:
            return [], [poly]
        if len(outer) >= 3:
            pieces.append(outer)
    return work, pieces


def difference(poly, masks):
    parts = [poly]
    for mask in masks:
        parts = [piece for part in parts for piece in cut(part, mask)[1]]
        if not parts:
            break
    return parts


def triangles(a, b, c):
    # 最长边的垂足必在边上，两个直角半片的局部 X、Y 均从直角点出发。
    a, b, c = max(((a, b, c), (b, c, a), (c, a, b)), key=lambda t: math.dist(*t[:2]))
    d = sub(b, a)
    f = dot(d, sub(c, a))/dot(d, d)
    h = (a[0]+d[0]*f, a[1]+d[1]*f)
    for p, q in ((c, a), (b, c)):
        u, v = sub(p, h), sub(q, h)
        w, depth = math.hypot(*u), math.hypot(*v)
        if min(w, depth) < .0001:
            continue
        # 协议短边下限为 1 cm。保持直角点不动，窄边向相邻片下方延伸。
        sx, sy = max(1, w)/w, max(1, depth)/depth
        center = tuple(h[i]+(u[i]*sx+v[i]*sy)/2 for i in (0, 1))
        yield center, max(1, w), max(1, depth), math.degrees(math.atan2(u[1], u[0])), True, min(w, depth) < 1-EPS


def pieces(poly, origin, unit):
    # 先在道路局部坐标检查矩形，正交路网不产生额外网格。
    along = [dot(sub(p, origin), unit) for p in poly]
    across = [cross(unit, sub(p, origin)) for p in poly]
    lo, hi, l, r = min(along), max(along), min(across), max(across)
    if hi-lo < .0001 or r-l < .0001:
        return
    box_area = (hi-lo)*(r-l)
    area = sum(turn(poly[0], poly[i], poly[i+1]) for i in range(1, len(poly)-1))/2
    if len(poly) >= 4 and math.isclose(area, box_area, rel_tol=1e-10, abs_tol=EPS):
        x = origin[0]+((lo+hi)*unit[0]-(l+r)*unit[1])*.5
        y = origin[1]+((lo+hi)*unit[1]+(l+r)*unit[0])*.5
        yield (x, y), max(1, hi-lo), max(1, r-l), math.degrees(math.atan2(unit[1], unit[0])), False, min(hi-lo, r-l) < 1-EPS
        return
    for i in range(1, len(poly)-1):
        if turn(poly[0], poly[i], poly[i+1]) > EPS:
            yield from triangles(poly[0], poly[i], poly[i+1])
