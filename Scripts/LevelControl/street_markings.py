"""按道路规则生成地面标识。比例只调整色带本身，不参与车道、步道与照明布置。"""
import math

import live_layout as ll

TYPES = ("arrow", "stop", "zebra", "center", "edge", "lane")


def scales(rules):
    if rules.get("trafficSide", "inherit") not in ("inherit", "left", "right"):
        raise ValueError("通行方向须选保留各街原方向、靠左或靠右")
    table = rules.get("markingStyle", {})
    if not isinstance(table, dict) or set(table).difference(TYPES):
        raise ValueError("标线样式只接受箭头、停止线、斑马线、中心线、边缘线及车道线")
    result = {}
    for name in TYPES:
        style = table.get(name, {})
        if (not isinstance(style, dict) or set(style).difference(("enabled", "scale"))
                or type(style.get("enabled", True)) is not bool):
            raise ValueError("标线须用 enabled 布尔值与 scale 比例")
        scale = ll.number(style.get("scale", 1), "标线比例", .5, 2)
        enabled = rules.get("markings", True) and style.get("enabled", name != "arrow")
        result[name] = scale if enabled else 0
    return result


def arrow(emit, road, key, s, direction, side, scale):
    """箭头沿进路切线指向停止线。杆和两片直角三角形共边，不设碰撞。"""
    if "ribbon" in road:
        path = road["ribbon"]
        p = path.at_s(s, side)
        a, b = path.at_s(s-1, side), path.at_s(s+1, side)
        yaw = math.atan2(b[1]-a[1], b[0]-a[0])
    else:
        from street_rules import location
        p = location(road, s, side)
        yaw = math.radians(road["yaw"])
    yaw += math.pi if direction > 0 else 0
    u, v = math.cos(yaw), math.sin(yaw)

    def place(suffix, x, y, w, d, turn=0):
        pos = [p[0]+(x*u-y*v)*scale, p[1]+(x*v+y*u)*scale, road["z"]-5.46]
        emit(road["id"]+"/"+key+suffix, "marking", pos, [w*scale, d*scale, 1],
             math.degrees(yaw)+turn, wedge=bool(y), subrole="arrow")

    place("shaft", -96, 0, 192, 24)
    place("left", 54, 26, 108, 52)
    place("right", 54, -26, 52, 108, -90)
