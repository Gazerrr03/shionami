"""城堡与教堂的参数化白盒构件。尺寸以厘米计，拱形由短段实体拼合。"""

import math


SIZES = {
    "spire": [400, 400, 700],
    "dome": [800, 800, 380],
    "oculus_dome": [2200, 2200, 1100],
    "pediment": [2200, 120, 400],
    "triangle_gable": [2200, 120, 400],
    "palladian_motif": [900, 80, 600],
    "flying_buttress": [650, 100, 680],
    "arch": [600, 100, 550],
    "rib_vault": [900, 700, 350],
    "castle_gate": [1200, 360, 850],
    "castle_wall": [1200, 180, 650],
}


def expand_historic(kind, component, size, box, number):
    length, width, height = size
    segments = component.get("segments", 12)
    if type(segments) is not int or not 6 <= segments <= 24:
        raise ValueError("segments 须为 6 至 24 的整数")

    def beam(identity, start, end, depth, thickness):
        x, y, z = (b - a for a, b in zip(start, end))
        run = math.hypot(x, y)
        pitch = math.degrees(math.atan2(z, run))
        heading = math.degrees(math.atan2(y, x))
        center = [(a + b) / 2 for a, b in zip(start, end)]
        box(identity, center, [math.hypot(run, z) + thickness * .24, depth, thickness], pitch, heading)

    def curve(identity, point, depth, thickness, count=segments):
        previous = point(0)
        for index in range(1, count + 1):
            current = point(index / count)
            beam(f"/{identity}-{index}", previous, current, depth, thickness)
            previous = current

    def crenels(z, span, depth, prefix, default_count):
        count = component.get("merlonCount", default_count)
        if type(count) is not int or not 2 <= count <= 40:
            raise ValueError("merlonCount 须为 2 至 40 的整数")
        step = span / count
        for index in range(count):
            box(f"/{prefix}-{index + 1}", [-span / 2 + step * (index + .5), 0, z], [step * .55, depth, height * .12])

    if kind == "spire":
        step = height / segments
        for index in range(segments):
            ratio = 1 - index / segments
            box(f"/tier-{index + 1}", [0, 0, step * (index + .5)], [length * ratio, width * ratio, step])
        return

    if kind in ("pediment", "triangle_gable"):
        tiers = 64 if kind == "triangle_gable" else 16
        for index in range(tiers):
            box(f"/tier-{index + 1}", [0, 0, height * (index + .5) / tiers],
                [length * (1 - (index + .5) / tiers), width, height / tiers + 1])
        if kind == "triangle_gable":
            trim = number(component.get("trimThicknessCm", 35), "山墙边框厚度", 5, height / 4)
            for side in (-1, 1):
                beam(f"/slope-{side}", [side * length / 2, 0, trim / 2],
                     [0, 0, height - trim / 2], width + 25, trim)
            box("/base-trim", [0, 0, trim / 2], [length, width + 25, trim])
        return

    if kind == "oculus_dome":
        if length != width:
            raise ValueError("圆孔穹顶长宽必须相同")
        opening = number(component.get("oculusDiameterCm", length * .2), "圆孔直径", 10, length * .8)
        shell = number(component.get("shellThicknessCm", length * .04), "穹顶厚度", 5, length / 5)
        tiers = 16
        radius = length / 2
        top = height * math.sqrt(1 - (opening / length) ** 2)
        for tier in range(tiers):
            z0, z1 = top * tier / tiers, top * (tier + 1) / tiers
            r0 = radius * math.sqrt(max(0, 1 - (z0 / height) ** 2))
            r1 = radius * math.sqrt(max(0, 1 - (z1 / height) ** 2))
            middle = (r0 + r1 + shell) / 2
            for index in range(segments):
                angle = math.tau * (index + .5) / segments
                box(f"/shell-{tier + 1}-{index + 1}",
                    [middle * math.cos(angle), middle * math.sin(angle), (z0 + z1) / 2],
                    [2 * (r0 + shell) * math.tan(math.pi / segments) + 4, r0 - r1 + shell, z1 - z0 + 1],
                    heading=math.degrees(angle) + 90)
        return

    if kind == "castle_wall":
        body_height = height * .88
        box("/wall", [0, 0, body_height / 2], [length, width, body_height])
        crenels(body_height + height * .06, length, width, "merlon", 8)
        return

    if kind == "palladian_motif":
        pier = number(component.get("pierWidthCm", length * .055), "柱宽", 10, length / 8)
        opening = number(component.get("openingWidthCm", length * .42), "中央拱宽", 20, length - 6 * pier)
        spring = number(component.get("springHeightCm", height * .6), "起拱高度", 20, height - opening / 2)
        thickness = number(component.get("archThicknessCm", pier * .7), "拱厚", 5, pier)
        radius = opening / 2 + thickness / 2
        for side in (-1, 1):
            for x in (side * (opening / 2 + pier / 2), side * (length / 2 - pier / 2)):
                box(f"/pier-{side}-{round(abs(x), 2)}", [x, 0, spring / 2], [pier, width, spring])
            span = (length - opening - 4 * pier) / 2
            box(f"/side-lintel-{side}", [side * (opening / 2 + pier + span / 2), 0, spring + thickness / 2],
                [span, width, thickness])
        curve("central-arch", lambda t: (radius * math.cos(math.pi * t), 0,
                                        spring + radius * math.sin(math.pi * t)), width, thickness)
        return

    if kind in ("arch", "castle_gate"):
        gate = kind == "castle_gate"
        arch_top = height * .76 if gate else height
        opening = number(component.get("openingWidthCm", length * .65), "净开口宽", 1, length - 4)
        thickness = number(component.get("archThicknessCm", min(length * .08, arch_top * .12)),
                           "拱圈厚度", 1, min((length - opening) / 2, arch_top / 3))
        spring = number(component.get("springHeightCm", arch_top * .55), "起拱高度", 1, arch_top - thickness - 1)
        rise = arch_top - spring - thickness / 2
        radius = (opening + thickness) / 2
        curve("voussoir", lambda t: (radius * math.cos(math.pi * t), 0, spring + rise * math.sin(math.pi * t)), width, thickness)
        include_piers = component.get("includePiers", True)
        if type(include_piers) is not bool:
            raise ValueError("includePiers 须为布尔值")
        if include_piers or gate:
            pier = (length - opening) / 2
            pier_height = height * .88 if gate else spring
            for side in (-1, 1):
                box(f"/pier-{side}", [side * (opening + pier) / 2, 0, pier_height / 2], [pier, width, pier_height])
        if gate:
            head = height * .88 - arch_top
            box("/gatehouse", [0, 0, arch_top + head / 2], [opening, width, head])
            crenels(height * .94, length, width, "gate-merlon", 7)
        return

    thickness = number(component.get("shellThicknessCm", min(length, width, height) * .07),
                       "壳体或肋条厚度", 1, min(length, width, height) / 3)
    if kind == "dome":
        # 经线段沿椭球上升，环向宽度按该段较大的半径取值，保留内部净空。
        rings = 5
        for index in range(segments):
            angle = index * math.tau / segments
            x = (length - thickness) / 2 * math.cos(angle)
            y = (width - thickness) / 2 * math.sin(angle)
            for ring in range(rings):
                a = ring * math.pi / (2 * rings)
                b = (ring + 1) * math.pi / (2 * rings)
                start = [x * math.cos(a), y * math.cos(a), thickness / 2 + (height - thickness / 2) * math.sin(a)]
                end = [x * math.cos(b), y * math.cos(b), thickness / 2 + (height - thickness / 2) * math.sin(b)]
                tangent = math.hypot((length - thickness) / 2 * math.sin(angle), (width - thickness) / 2 * math.cos(angle))
                depth = max(thickness, 2.08 * tangent * math.cos(a) * math.tan(math.pi / segments))
                beam(f"/shell-{index + 1}-{ring + 1}", start, end, depth, thickness)
    elif kind == "rib_vault":
        # 四根半拱从开间四角汇到同一拱顶中心，薄拱面铺在肋条上方。
        for index, (x, y) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1)), 1):
            curve(f"rib-{index}", lambda t: (x * length / 2 * math.cos(t * math.pi / 2),
                                              y * width / 2 * math.cos(t * math.pi / 2),
                                              thickness / 2 + (height - thickness) * math.sin(t * math.pi / 2)), thickness, thickness)
        include_web = component.get("includeWeb", True)
        if type(include_web) is not bool:
            raise ValueError("includeWeb 须为布尔值")
        if include_web:
            web = thickness * .45
            for axis, (span, cross) in enumerate(((length, width), (width, length))):
                for side in (-1, 1):
                    for cross_side in (-1, 1):
                        for index in range(segments):
                            a = index * math.pi / (2 * segments)
                            b = (index + 1) * math.pi / (2 * segments)
                            inner = cross / 2 * math.cos(b)
                            cross_position = cross_side * (inner + cross / 2) / 2
                            points = []
                            for angle in (a, b):
                                along = side * span / 2 * math.cos(angle)
                                z = thickness - web / 2 + (height - thickness) * math.sin(angle)
                                points.append((along, cross_position, z) if axis == 0 else (cross_position, along, z))
                            beam(f"/web-{axis}-{side}-{cross_side}-{index + 1}", *points, cross / 2 - inner, web)
    else:
        # 负 X 端是落地墩，正 X 端接高墙。
        pier = length * .22
        spring = height * .35
        box("/pier", [-length / 2 + pier / 2, 0, spring / 2], [pier, width, spring])
        curve("flyer", lambda t: (-length / 2 + pier / 2 + (length - pier) * t, 0,
                                  spring + (height - spring - thickness / 2) * (1 - math.cos(t * math.pi / 2))), width, thickness)
