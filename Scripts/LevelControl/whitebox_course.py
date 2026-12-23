"""生成「双环高堡」原创跑图草案，使用插件的白盒记录格式。无关卡写入或外部依赖。"""
from __future__ import annotations

import argparse
import json
import math
import uuid
from pathlib import Path

TARGET = Path(__file__).resolve().parents[2] / "Plugins/LiveLayout/Resources/Examples/DoubleLoop.json"
NS = uuid.UUID("bd125200-db1d-4f2a-8826-938887593b6c")


def cm(value):
    v = round(value * 100, 3)
    return int(v) if int(v) == v else v


def generate():
    blocks, pads, stops, routes = {}, {}, [], []

    def part(key, name, x, y, z, shape, height, slope=None):
        assert key not in blocks and height > 0 and len(shape) >= 3
        a = math.radians(slope or 0) / 2
        params = dict(id=uuid.uuid5(NS, key).hex.upper(),
                      points=[dict(x=cm(dx), y=cm(dy)) for dx, dy in shape], height=cm(height))
        if slope is not None:
            params["bRamp"] = True
        blocks[key] = dict(key=key, name=name, parameters=params,
                           transform=[cm(x), cm(y), cm(z), 0, 0, round(math.sin(a), 12),
                                      round(math.cos(a), 12), 1, 1, 1])

    def box(key, name, x0, x1, y0, y1, bottom, top, slope=None):
        assert x1 > x0 and y1 > y0
        w, d = (x1 - x0) / 2, (y1 - y0) / 2
        if slope in (90, -90):
            w, d = d, w
        part(key, name, (x1 + x0) / 2, (y1 + y0) / 2, bottom,
             [(-w, -d), (w, -d), (w, d), (-w, d)], top - bottom, slope)

    def pad(key, name, x0, x1, y0, y1, z, thickness=1):
        pads[key] = (x0, x1, y0, y1, z)
        box(key, name, x0, x1, y0, y1, z - thickness, z)

    def stair(key, name, x0, x1, y0, y1, base, rise, count):
        step = (x1 - x0) / count
        for i in range(count):
            box(f"{key}.{i+1}", f"{name}{i+1:02d}", x0 + i*step, x0 + (i+1)*step,
                y0, y1, base - .55, base + (i+1) * rise / count)

    def tower(key, name, x, y, radius, top):
        # 斜面给转角留出视线。塔身只用于围合空间与标示分叉，两侧能看出高差。
        part(key, name, x, y, -5,
             [(radius*math.cos(i*math.pi/4), radius*math.sin(i*math.pi/4)) for i in range(8)], top+5)

    def gate(key, name, x, y, z, width, span, depth, gap, height):
        x0, x1 = x - depth/2, x + depth/2
        for suffix, label, sign in (("left", "左", -1), ("right", "右", 1)):
            a, b = sorted((y + sign*width/2, y + sign*span/2))
            box(f"{key}.{suffix}", name+label, x0, x1, a, b, z, z + height)
        box(key+".lintel", name+"梁", x0, x1, y-width/2, y+width/2, z+gap, z + height)

    def edges(key, label, x0, x1, y0, y1, z, height=.85):
        box(key+".l", label+"左栏", x0, x1, y0, y0+.38, z, z+height)
        box(key+".r", label+"右栏", x0, x1, y1-.38, y1, z, z+height)

    # 起点、内院与汇合台。三条路线有各自的高度递进，内院是两座侧桥之间的中转站。
    pad("entry", "入口平台", -6, 8, -5, 5, 0, 2)
    edges("entry.rail", "入口", -6, 5, -5, 5, 0)
    gate("entry.gate", "入口门", 6.4, 0, 0, 5.6, 11, 3.2, 5, 8)
    pad("fork", "分流庭院", 8, 24, -12, 12, 0, 3)
    tower("entry.left", "入口左塔", 5.6, -9.2, 3.6, 10)
    tower("entry.right", "入口右塔", 5.6, 9.2, 3.6, 8.5)
    stair("main.step", "中庭阶", 24, 35.2, -3.5, 3.5, 0, 3.5, 14)
    for sign, tag, side in ((-1,"left","左"), (1,"right","右")):
        a, b = sorted((sign*3.5, sign*12))
        box(f"main.{tag}", "中庭"+side+"墙", 24, 30, a, b, -4, 5.2)
        tower(f"main.{tag}.tower", "中庭"+side+"塔", 32.6, sign*7.5, 3.85, 12 if sign == 1 else 15)
    pad("inner", "中庭平台", 35.2, 54, -14, 14, 3.5, 6)
    gate("inner.gate", "中庭门", 37.3, 0, 3.5, 5, 10, 2.8, 4.8, 7)
    box("inner.bench", "中庭矮台", 46.5, 51, -11.5, -7, 3.5, 4.25)
    box("inner.side", "中庭挡墙", 39, 42, 6.5, 13, 3.5, 7.5)
    box("main.ramp", "中庭引坡", 54, 66, -3.5, 3.5, 3.5, 6.5, -90)
    box("main.foot", "中庭坡基", 54, 66, -3.5, 3.5, 2.6, 3.5)
    tower("split.flank", "坡道左堡", 59, -11, 5, 10.5)
    tower("split.peak", "坡道右堡", 61, 12, 5.7, 17)
    pad("merge", "汇合台", 66, 84, -21, 20, 6.5, 8)
    for side, cy in (("左",-6),("右",6)):
        sign = "left" if cy < 0 else "right"
        box("merge."+sign, "汇合"+side+"墩", 77, 84, cy-2, cy+2, 6.5, 13)
    box("merge.canopy", "汇合顶梁", 78, 83, -4, 4, 11, 13)
    box("merge.north", "汇合左墙", 78, 84, -21, -16, 6.5, 10.5)
    box("merge.south", "汇合右墙", 78, 84, 16, 20, 6.5, 10.5)

    # 左环，连续高差、可返回中庭的横桥与助跑跳跃。
    pad("ledge.turn", "左环起跳台", 10, 20, -30, -12, 0, 4)
    box("ledge.wall", "左环外墙", 10, 10.6, -30, -13, 0, 1.2)
    pad("ledge.low", "左环首攀", 20, 28, -29, -21, 1.75, 5)
    pad("ledge.high", "左环次攀", 28, 44, -29, -21, 3.5, 6)
    box("ledge.low.edge", "左环低栏", 20, 28, -29, -28.6, 1.75, 2.6)
    box("ledge.high.edge", "左环高栏", 28, 44, -29, -28.6, 3.5, 4.35)
    pad("left.cross", "左环横桥", 37, 43, -21, -14, 3.5)
    box("left.cross.rail", "左桥护栏", 37, 37.4, -21, -14, 3.5, 4.5)
    pad("ledge.land", "左环落点", 45.45, 54.5, -29, -21, 3.5, 2.5)
    edges("ledge.rail", "左环", 45.45, 54.5, -29, -21, 3.5)
    box("ledge.ramp", "左环引坡", 54.5, 66.5, -29, -21, 3.5, 6.5, -90)
    box("ledge.base", "左环坡基", 54.5, 66.5, -29, -21, 2.3, 3.5)
    pad("ledge.end", "左环转台", 66.5, 78, -32, -21, 6.5, 8)
    box("ledge.end.edge", "左环转栏", 67, 78, -32, -31.4, 6.5, 7.55)
    tower("ledge.watch", "左环角塔", 81.7, -26.5, 4, 15)

    # 右环，两次跳跃分开计数，留足落地、调整方向和第二次起跑的空间。
    box("roof.ramp", "右环引坡", 11, 17, 12, 26, 0, 3.5, 0)
    box("roof.base", "右环坡基", 11, 17, 12, 26, -.9, 0)
    pad("roof.start", "右环前台", 10, 28, 26, 36, 3.5, 6)
    box("roof.edge", "右环长栏", 10, 28, 35.6, 36, 3.5, 4.3)
    gate("roof.gate", "右环门", 20.5, 30.5, 3.5, 5.8, 9, 2, 4.1, 6)
    pad("roof.mid", "右环中台", 29.55, 39, 27, 34, 3.5, 4)
    pad("roof.last", "右环末台", 40.5, 55, 27, 34, 3.5, 6)
    box("roof.last.edge", "右环外栏", 40.5, 55, 33.6, 34, 3.5, 4.5)
    pad("right.cross", "右环横桥", 44, 52, 14, 27, 3.5)
    box("right.cross.rail", "右桥护栏", 51.6, 52, 14, 27, 3.5, 4.5)
    tower("roof.corner", "右环角塔", 38.2, 19.6, 4, 11.5)
    stair("roof.step", "右环阶", 55, 68.5, 27, 34, 3.5, 3, 12)
    pad("roof.end", "右环转台", 68.5, 82, 20, 36, 6.5, 8.5)
    box("roof.end.edge", "右环转栏", 69, 82, 35.6, 36, 6.5, 7.5)
    tower("roof.end.tower", "右环终塔", 85.5, 30.5, 4.8, 11)

    # 高低双层交叉。上层绕行桥横跨下层通道，西侧近路要能挂边翻越。
    pad("high.climb", "近路攀台", 84, 88, -15, -9, 8.3, 3)
    box("high.short", "近路上坡", 88, 97, -15, -9, 8.3, 13, -90)
    box("high.short.base", "近路坡基", 88, 97, -15, -9, 7, 8.3)
    box("high.long", "高桥引坡", 84, 97, 9, 15, 6.5, 10, -90)
    box("high.long.base", "高桥坡基", 84, 97, 9, 15, 5.6, 6.5)
    pad("high.turn", "高桥转台", 97, 109, 7, 23, 10, 11)
    box("high.turn.edge", "高桥外栏", 97, 109, 22.6, 23, 10, 11)
    tower("high.tower", "高桥尖塔", 99.7, 19.7, 3, 19)
    box("high.cross", "高桥跨坡", 99, 107, -7, 7, 10, 13, 180)
    # 横桥的可见底面同时决定穿行净空。独立桥板便于在现场编辑时抬升或压低。
    pad("high.slab", "高桥底板", 99, 107, -7, 7, 10, .45)
    pad("high.join", "高桥汇台", 97, 109, -23, -7, 13, 15)
    box("high.join.edge", "高桥汇栏", 97, 109, -23, -22.6, 13, 14.2)
    tower("high.beacon", "高桥角塔", 104, -19.3, 3.1, 21)
    pad("high.walk", "高桥直廊", 109, 120, -15, -9, 13)
    edges("high.rail", "高桥", 109, 120, -15, -9, 13)
    pad("low.pass", "下穿通道", 84, 120, -4, 4, 6.5, 7.5)
    edges("low.rail", "下穿", 84, 111, -4, 4, 6.5, 1.1)
    for tag, label, y in (("left", "左", -5.5), ("right", "右", 5.5)):
        box("low.pier."+tag, "下穿"+label+"墩", 99, 107, y-1.5, y+1.5, -2, 9.55)
    pad("low.bend", "下穿折廊", 112, 120, 4, 34, 6.5, 8)
    box("low.bend.edge", "折廊护栏", 112, 112.5, 5, 34, 6.5, 7.6)
    pad("low.climb", "下穿首攀", 120, 126, 26, 34, 8.25, 9)
    pad("low.top", "下穿次攀", 126, 137, 26, 34, 10, 11)
    box("low.ramp", "下穿返坡", 128, 135.5, 19, 26, 10, 13, 180)
    box("low.ramp.base", "返坡坡基", 128, 135.5, 19, 26, 8.5, 10)
    box("low.border", "返坡边栏", 126, 137, 33.6, 34, 10, 11)

    pad("end", "上庭平台", 120, 147, -19, 19, 13, 16)
    gate("end.gate", "上庭门", 123, -12, 13, 4.6, 12, 3.5, 4.3, 8.5)
    tower("end.north", "上庭主塔", 140, -12.7, 5.5, 25)
    tower("end.south", "上庭副塔", 140, 12.7, 4, 21)
    gate("end.back", "上庭出口", 146, 0, 13, 6, 38, 2, 4.6, 6)
    box("end.left", "上庭左墙", 120, 145, -19, -18.4, 13, 15)
    box("end.right", "上庭右墙", 136, 145, 18.4, 19, 13, 15)
    gate("finish", "上庭标门", 136, 0, 13, 5, 13, 2, 5, 7.5)

    def stop(name, key, x, y, yaw, hint):
        x0, x1, y0, y1, z = pads[key]
        assert x0+.5 < x < x1-.5 and y0+.5 < y < y1-.5
        stops.append(dict(name=name, support=blocks[key]["parameters"]["id"],
                          point=dict(x=cm(x), y=cm(y), z=cm(z)), yaw=yaw, hint=hint))

    stop("入口", "entry", 0, 0, 0, "穿过门洞。直行走中庭，左转练攀爬，右转练跳跃。")
    stop("中庭阶梯", "fork", 17, 0, 0, "走过 14 级台阶和中庭引坡。也可在内院经横桥换线。")
    stop("左环攀台", "ledge.turn", 14, -25, 0, "按住前进，连续翻上两级平台。高台右侧可返回中庭。")
    stop("左环断桥", "ledge.high", 38, -25, 0, "在边缘前按空格跳过断口，沿坡道上行，右转至汇合台。")
    stop("右环跳台", "roof.start", 22.5, 30.5, 0, "加速向前，分别跳过两道缝。前方长阶接入汇合台。")
    stop("汇合台", "merge", 72, 0, 0, "左侧翻越近路，正前方走下穿，右侧坡道通向高桥。")
    stop("高桥", "high.turn", 103, 12, -90, "过桥直上，转右穿过直廊，在上庭右转找标门。")
    stop("近路", "merge", 78, -12, 0, "翻上矮台再爬坡，直走穿过高桥直廊。")
    stop("下穿通道", "low.pass", 91, 0, 0, "直行过桥底，在尽头右转，沿折廊到外侧攀台。")
    stop("折廊攀台", "low.bend", 115, 30, 0, "两次翻越后左转，沿返坡上行，到上庭后右转。")
    stop("上庭回程", "end", 132, 0, 180, "向前下落到低层，从桥下穿回汇合台，沿中路返回。")

    # 路点是验收输入，只给 QA 角色目标方向与按键时机。关卡运行时没有自动跟随或隐形碰撞。
    def pt(x, y, z, action="walk", edge=None):
        row = dict(x=cm(x), y=cm(y), z=cm(z), action=action)
        if edge is not None:
            row["edge"] = cm(abs(x - edge))
        return row

    approach = [pt(14,0,0)]
    center = [pt(40,0,3.5), pt(47,0,3.5), pt(73,0,6.5)]
    upper = [pt(73,12,6.5), pt(103,12,10), pt(103,-12,13)]
    short = [pt(73,-12,6.5), pt(86,-12,8.3,"climb"), pt(103,-12,13)]
    hall = [pt(132,-12,13), pt(132,0,13)]
    left = [pt(14,-25,0), pt(24,-25,1.75,"climb"), pt(40,-25,3.5,"climb")]
    right = [pt(14,30.5,3.5), pt(34,30.5,3.5,"jump",28), pt(47,30.5,3.5,"jump",39)]
    lower = [pt(103,0,6.5), pt(116,0,6.5), pt(116,30,6.5), pt(123,30,8.25,"climb"),
             pt(132,30,10,"climb"), pt(132,0,13)]
    finish = [pt(141,0,13)]
    back = [pt(116,0,6.5,"drop"), pt(73,0,6.5), pt(47,0,3.5), pt(14,0,0), pt(0,0,0)]
    links = [pt(40,0,3.5), pt(47,0,3.5), pt(47,30.5,3.5), pt(73,30.5,6.5), pt(73,0,6.5)]
    for name, path in (
            ("中庭与高桥", approach + center + upper + hall + finish),
            ("左环与近路", approach + left + [pt(50,-25,3.5,"jump",44), pt(73,-25,6.5), pt(73,0,6.5)] + short + hall + finish),
            ("右环与下穿", approach + right + [pt(73,30.5,6.5), pt(73,0,6.5)] + lower + finish),
            ("横桥换线及回程", approach + left + links + upper + hall + finish + back)):
        routes.append(dict(name=name, points=path))
    # 长线在同一座可编辑草案里从低区去上层，直接衔接前三条路线的汇合门。
    # 这里用厘米级落点，不拉长移动时间、不设隐形阻挡。
    main = approach + center + upper + hall + finish
    sectors = [dict(name="入口与中庭", hint="直行走中庭主阶，经过内门和引坡。", first=0),
               dict(name="汇合台与高桥", hint="向右上坡，左转过高桥。穿过上庭门后右转。", first=4),
               dict(name="上庭", hint="穿过两座标门，向前去外坡。", first=8)]

    def sector(name, hint, key=None, xy=None, facing=0):
        sectors.append(dict(name=name, hint=hint, first=len(main)))
        if key:
            stop(name, key, *xy, facing, hint)

    def go(x, y, z, action="walk", edge=None):
        point = pt(x, y, z, action)
        if edge is not None:
            point["edge"] = cm(edge)
        main.append(point)

    def earth(key, name, x0, x1, y0, y1, z, h, cycles):
        pad(key, name, x0, x1, y0, y1, z, 3)
        n = 24
        samples = [cm(h * math.sin(math.pi*j/n)**2 * math.sin(math.pi*i/n)**2
                      * (math.sin(cycles*math.pi*i/n) + .5*math.sin(3*math.pi*j/n)))
                   for j in range(n+1) for i in range(n+1)]
        blocks[key]["parameters"].update(cells=n, elevation=samples)

    def portal(key, name, x, y, z, opening, total, depth, clear, height):
        # 面向 Y 的门。左右两段可以分别推拉，横梁支持用现场编辑验证净空。
        for tag, side, s in (("west","西",-1),("east","东",1)):
            a, b = sorted((x + s*opening/2, x + s*total/2))
            box(key+"."+tag, name+side, a, b, y-depth/2, y+depth/2, z, z+height)
        box(key+".beam", name+"梁", x-opening/2, x+opening/2, y-depth/2, y+depth/2, z+clear, z+height)

    # 01 穿过低区后第一次踏上可雕刻地块。地块与普通体块首尾等高。
    sector("上庭外坡", "穿标门直行越过起伏地块，至方台左转。", "end", (141, 0))
    earth("spur.field", "上庭地形", 147, 176, -10, 10, 13, .78, 3)
    tower("spur.tower", "外坡石塔", 161, -11.5, 4.2, 25)
    box("spur.buttress", "外坡截墙", 162, 175, 7, 10, 12, 18.5)
    pad("spur.base", "外坡方台", 176, 194, -8, 10, 13, 12)
    box("spur.outer", "外坡围墙", 191, 194, -7.5, 10, 13, 16)
    go(150, 0, 13)
    go(173, 0, 13)
    go(185, 0, 13)
    sector("阶谷", "登阶穿过短廊，沿长坡到桥头左转。", "spur.base", (185, 0), -90)
    for i in range(12):
        box(f"notch.stair.{i}", f"阶谷阶{i+1:02d}", 181, 189, -9-i, -8-i, 11, 13+.25*(i+1))
    box("notch.west", "阶谷西墙", 176, 181, -32, -8, 0, 21)
    box("notch.east", "阶谷东墙", 189, 194, -32, -8, 0, 24)
    pad("notch.hall", "阶谷平台", 181, 189, -32, -20, 16, 9)
    box("notch.roof", "阶谷顶板", 181, 189, -30, -23, 19.15, 21)
    box("notch.rise", "阶谷上坡", 181, 189, -51, -32, 16, 21, 180)
    box("notch.foot", "阶谷坡基", 181, 189, -51, -32, 7, 16)
    pad("notch.top", "阶谷桥头", 177, 193, -69, -51, 21, 21)
    tower("notch.crown", "阶谷望塔", 191, -65, 4.4, 31)
    go(185, -24.5, 16)
    go(185, -38, 17.58)
    go(185, -54, 21)
    go(185, -60, 21)

    # 02 护栏在缺口前收短。桥下不能踩到装饰面，落点要有足够的驻足长度。
    sector("断梁廊", "面对长桥，跳过第一道断梁。过门后右转走攀台。", "notch.top", (185, -60), 180)
    pad("court.bridge.before", "断梁前段", 155, 177, -63, -57, 21, 1.4)
    edges("court.bra", "断梁前", 155.8, 177, -63, -57, 21)
    pad("court.bridge.after", "断梁后段", 126, 153.4, -63, -57, 21, 1.4)
    edges("court.brb", "断梁后", 126, 152.6, -63, -57, 21)
    for i, x in enumerate((169, 139)):
        box(f"court.pile.{i}", f"断梁桥墩{i+1}", x-2, x+2, -63, -57, 1, 19.6)
    gate("court.guard", "断梁门", 133, -60, 21, 3.8, 8, 2, 3.7, 6.5)
    pad("court.turn", "断梁拐台", 108, 126, -69, -51, 21, 14)
    box("court.bay", "断梁拐墙", 108, 110, -69, -51, 21, 27)
    go(163, -60, 21)
    go(147, -60, 21, "jump", 8)
    go(131, -60, 21)
    go(117, -60, 21)
    sector("双层凹室", "按住前进连续翻上两座高台，出凹室后左转。", "court.turn", (117, -60), -90)
    pad("room.front", "凹室前段", 112, 122, -78, -69, 21, 9)
    pad("room.first", "凹室一阶", 112, 122, -87, -78, 22.75, 9)
    pad("room.rear", "凹室二阶", 112, 122, -95, -87, 24.5, 9)
    for i, x in enumerate((108, 122)):
        box(f"room.sides.{i}", f"凹室侧墙{i+1}", x, x+4, -95, -69, 6, 30)
    portal("room.portal", "凹室内门", 117, -73, 21, 4, 10, 2, 4.3, 9)
    box("room.roof", "凹室后梁", 112, 122, -94, -90, 28.2, 30)
    pad("room.corner", "凹室外台", 109, 125, -111, -95, 24.5, 24.5)
    go(117, -75, 21)
    go(117, -82.5, 22.75, "climb")
    go(117, -92, 24.5, "climb")
    go(117, -103, 24.5)

    # 03 侧廊由连续收窄的实体控制净宽，尽端是单向落差。下层从高架桥下穿过。
    sector("错位侧廊", "从开口绕过两段错位的内墙，走到廊尾右转。", "room.corner", (117, -103), 180)
    pad("gallery.base", "侧廊地面", 71, 109, -112, -94, 24.5, 9.5)
    box("gallery.front", "侧廊前沿", 71, 109, -95, -94, 24.5, 26)
    box("gallery.back", "侧廊背墙", 71, 109, -112, -111, 24.5, 31)
    box("gallery.a", "侧廊隔墙甲", 97, 100, -111, -101.6, 24.5, 30)
    box("gallery.b", "侧廊隔墙乙", 83, 86, -104.5, -95, 24.5, 30)
    box("gallery.roof", "侧廊顶板", 78, 105, -111, -95, 30, 31.5)
    pad("gallery.head", "侧廊尽端", 55, 71, -111, -95, 24.5, 18)
    tower("gallery.tower", "侧廊角堡", 55, -96, 5.2, 35)
    go(106, -98.5, 24.5)
    go(94, -98.5, 24.5)
    go(89, -107.5, 24.5)
    go(77, -107.5, 24.5)
    go(63, -103, 24.5)
    sector("落井", "下落到低一层，走下坡穿过窄门，向右绕出。", "gallery.head", (63, -103), -90)
    pad("fall.deck", "落井底台", 57, 69, -126, -111, 20.75, 9)
    box("fall.west", "落井西壁", 54, 57, -131, -111, -1, 33)
    box("fall.east", "落井东壁", 69, 72, -126, -111, 0, 29)
    box("fall.ramp", "落井下坡", 59, 67, -139, -126, 18, 20.75, 0)
    box("fall.base", "落井坡基", 59, 67, -139, -126, 10, 18)
    pad("fall.outer", "落井外庭", 52, 75, -168, -139, 18, 10)
    portal("fall.gate", "落井窄门", 63, -145, 18, 2.5, 20, 2.5, 3.2, 8)
    tower("fall.well", "落井深塔", 54, -157, 6, 28)
    go(63, -118, 20.75, "drop")
    go(63, -130, 19.9)
    go(63, -142, 18)
    go(63, -157, 18)
    sector("桥底下庭", "穿过双墩向前，在高架桥下面从低庭转入石阶。", "fall.outer", (63, -157))
    earth("lower.court", "下庭地形", 75, 108, -169, -145, 18, .94, 3)
    box("lower.a", "下庭截墙甲", 83, 86, -164, -159, 16.5, 21)
    box("lower.b", "下庭截墙乙", 96, 99, -155, -146, 16.5, 25)
    pad("lower.cross", "桥底下庭", 108, 152, -166, -148, 18, 17)
    box("lower.bank", "桥底沿边", 109, 151, -166, -165.5, 18, 19)
    for i, x in enumerate((116, 132, 148)):
        h = 32 if i==1 else 25
        for tag, y in (("a", -163), ("b", -151)):
            box(f"lower.pillar.{i}.{tag}", "下庭桥墩"+str(i+1)+tag, x-2, x+2, y-2, y+2, 18, h-1.25)
        box(f"lower.header.{i}", f"下庭梁{i+1}", x-2, x+2, -165, -149, h-1.25, h)
    go(76, -157, 18)
    go(107, -157, 18)
    go(121, -157, 18)
    go(134, -157, 18)
    go(151, -157, 18)

    # 04 换层。窄门实际使用 bDoor，允许用推拉、挖洞和撤销复验角色净空。
    sector("折返楼", "上两段阶坡，过窄厅后左转。坡顶再向左转进入挑台。", "lower.cross", (150.8, -157))
    stair("switch.stair", "折返阶", 152, 165, -161, -153, 18, 3, 12)
    pad("switch.mid", "折返平台", 165, 175, -162, -152, 21, 14)
    box("switch.rise", "折返引坡", 175, 193, -161, -153, 21, 25, -90)
    box("switch.base", "折返坡基", 175, 193, -161, -153, 9, 21)
    tower("switch.tower", "折返塔", 171, -148, 5, 36)
    pad("switch.bay", "折返窄厅", 193, 219, -165, -149, 25, 16)
    box("switch.door", "折返门洞", 201, 201.6, -165, -149, 25, 31)
    blocks["switch.door"]["parameters"]["bDoor"] = True
    box("switch.end", "折返外墙", 217, 219, -165, -149, 25, 32)
    box("switch.lift", "折返上坡", 208, 216, -186, -165, 25, 29, 180)
    box("switch.pier", "折返坡墩", 208, 216, -186, -165, 14, 25)
    pad("switch.upper", "折返高台", 204, 220, -202, -186, 29, 23)
    go(169, -157, 21)
    go(186, -157, 23.44)
    go(197, -157, 25)
    go(205, -157, 25)
    go(212, -157, 25)
    go(212, -171, 26.14)
    go(212, -190, 29)
    go(212, -194, 29)

    # 05 挑台从门廊的上方回来。桥底可仰望此处，桥上俯视已走过的下庭。
    sector("风口挑台", "两次跳跃之间有落脚平台，过后翻上第三座平台。", "switch.upper", (212,-194), 180)
    pad("roof.east", "挑台东翼", 186, 204, -198, -190, 29, 2)
    pad("roof.eye", "挑台中柱", 172, 184.45, -197, -191, 29, 17)
    pad("roof.west", "挑台西翼", 159, 170.4, -198, -190, 29, 8)
    box("roof.rail", "挑台背栏", 187, 204, -198, -197.6, 29, 30)
    pad("roof.ridge", "挑台攀墙", 150, 159, -198, -190, 30.7, 15)
    box("roof.riser", "挑台斜脊", 141, 150, -198, -190, 30.7, 32, 90)
    box("roof.pedestal", "挑台基座", 141, 150, -198, -190, 16, 30.7)
    pad("roof.spire", "挑台角楼", 123, 141, -203, -185, 32, 22)
    tower("roof.top", "挑台高塔", 125, -201, 5, 44)
    go(193, -194, 29)
    go(178, -194, 29, "jump", 8)
    go(165, -194, 29, "jump", 7)
    go(154, -194, 30.7, "climb")
    go(143, -194, 31.71)
    go(132, -194, 32)
    sector("架空连桥", "向前越过下庭。过桥亭后向左，走廊接入内墙。", "roof.spire", (132,-194), 90)
    pad("over.near", "连桥前段", 128, 136, -185, -159, 32, 1.25)
    pad("over.far", "连桥后段", 128, 136, -155, -136, 32, 1.25)
    for tag, x in (("l",128),("r",135.6)):
        box("over.edge."+tag, "连桥"+("左栏" if tag=="r" else "右栏"), x, x+.4, -185, -136, 32, 32.9)
    portal("over.gate", "连桥门", 132, -173, 32, 4, 7, 2, 5.2, 8)
    pad("over.room", "连桥桥亭", 124, 140, -136, -119, 32, 9)
    for x, tag in ((125, "a"),(137, "b")):
        for y, endtag in ((-135, "n"),(-122, "s")):
            box("over.post."+tag+endtag, "桥亭柱"+tag+endtag, x, x+2, y, y+2, 32, 37)
    box("over.canopy", "桥亭顶板", 124, 140, -136, -119, 37, 38.4)
    pad("over.corner", "桥亭转角", 125, 140, -119, -101, 32, 10)
    go(132, -179, 32)
    go(132, -157, 32)
    go(132, -130, 32)
    go(132, -110, 32)

    # 06 最后一段复合空间有两次转向，梯形门楼、阶梯以及可以雕刻的斜脊。
    sector("内墙曲廊", "穿门后在方台左转，上台阶右转。", "over.corner", (132,-110))
    pad("keep.passage", "内墙廊道", 140, 163, -115, -105, 32, 14)
    box("keep.left", "内墙北壁", 140, 163, -115, -114, 32, 40)
    box("keep.right", "内墙南壁", 140, 163, -106, -105, 32, 33)
    gate("keep.frame", "内墙门", 156, -110, 32, 3.5, 8, 2.5, 3.1, 5)
    pad("keep.step", "内墙方台", 163, 179, -118, -102, 32, 21)
    for i in range(12):
        box(f"keep.stair.{i}", f"内墙阶{i+1:02d}", 167, 175, -102+i, -101+i, 24, 32+.25*(i+1))
    pad("keep.top", "内墙顶台", 162, 180, -90, -74, 35, 22)
    tower("keep.high", "内墙方堡", 163, -89, 4, 45)
    go(146, -110, 32)
    go(161, -110, 32)
    go(171, -110, 32)
    go(171, -95, 33.75)
    go(171, -82, 35)
    sector("城脊", "沿凹凸地块和横廊向前，翻越最后一级矮墙，向右上坡。", "keep.top", (171,-82))
    earth("ridge.terrain", "城脊地形", 180, 209, -90, -74, 35, 1.15, 2)
    pad("ridge.walk", "城脊横廊", 209, 226, -85, -79, 35, 7)
    edges("ridge.rail", "城脊", 209, 226, -85, -79, 35, .75)
    pad("ridge.corner", "城脊攀台", 226, 247, -90, -74, 36.8, 25)
    tower("ridge.watch", "城脊哨塔", 246, -88, 5, 45)
    go(186, -82, 35.2)
    go(211, -82, 35)
    go(221, -82, 35)
    go(232, -82, 36.8, "climb")
    go(239, -82, 36.8)
    sector("顶庭", "沿坡道登顶，穿过最后一扇门，到达塔间平台。", "ridge.corner", (239,-82), 90)
    box("crown.rise", "顶庭长坡", 235, 243, -74, -48, 36.8, 43, 0)
    box("crown.risebase", "顶庭坡基", 235, 243, -74, -48, 20, 36.8)
    pad("crown.goal", "顶庭平台", 222, 256, -48, -8, 43, 40)
    portal("crown.arch", "顶庭门", 239, -41, 43, 5.5, 30, 4, 6, 11)
    for tag, x in (("west",226), ("east",252)):
        tower("crown."+tag, "顶庭"+("西塔" if tag=="west" else "东塔"), x, -29 if x==226 else -23, 6, 57 if x==226 else 61)
    box("crown.end", "顶庭围墙", 222, 256, -10, -8, 43, 46)
    go(239, -63, 39.42)
    go(239, -50, 42.52)
    go(239, -36, 43)
    go(239, -18, 43)
    # 07 最后从高处看见来路，主线在上层平台结束。单向回落独立计时，回到第一个地形块。
    sector("门上回廊", "在两塔间右转，沿回廊到尽端的平台。", "crown.goal", (239, -18), 180)
    pad("loop.deck", "门上回廊", 196, 222, -21, -15, 43, 1.5)
    edges("loop.rail", "门上廊", 196, 222, -21, -15, 43)
    gate("loop.arch", "回廊终门", 204, -18, 43, 4.1, 7, 2.4, 4.6, 7)
    box("loop.pier", "回廊高墩", 202, 206, -21, -15, 2, 41.5)
    pad("loop.balcony", "回望平台", 177, 196, -26, -6, 43, 1.6)
    box("loop.guard", "回望西栏", 177, 177.5, -26, -6, 43, 44.1)
    box("loop.rim", "回望北栏", 177, 196, -26, -25.5, 43, 44.1)
    box("loop.lowerL", "回望断栏左", 177, 181, -6.5, -6, 43, 44.1)
    box("loop.lowerR", "回望断栏右", 189, 196, -6.5, -6, 43, 44.1)
    go(220, -18, 43)
    go(202, -18, 43)
    go(188, -18, 43)
    # 每段落差 10 米，低于角色防坠重置高度。回到低区后可从外坡重新进入主线。
    pad("return.first", "回落高台", 180, 190, -6, 2, 33, 1.25)
    pad("return.second", "回落中台", 180, 190, 2, 10, 23, 1.25)
    pad("return.lower", "回落低台", 176, 194, 10, 23, 13, 12)
    pad("return.apron", "外坡回台", 149, 176, 10, 23, 13, 12)
    box("return.rim", "低台外栏", 149, 194, 22.4, 23, 13, 14)
    gate("return.gate", "回台出口", 169, 16, 13, 4.6, 11, 2.4, 4.2, 7)
    stop("高台回落", "loop.balcony", 185, -18, 90, "从缺口向前，分三次下落。落稳后右转过门，回到外坡。")
    descent = [pt(185,-1,33,"drop"), pt(185,7,23,"drop"), pt(185,16,13,"drop"),
               pt(155,16,13), pt(155,2,13), pt(173,0,13), pt(185,0,13)]
    routes.append(dict(name="高台回落近道", kind="return", stop="高台回落",
                       origin=dict(x=18500,y=-1800,z=4300), points=descent))
    stop("折返门洞", "switch.bay", 196, -157, 0, "中间为可开关门洞的直墙。可封墙、另开新洞并试跑。")
    routes.append(dict(name="五分钟主线", kind="through", points=main, sectors=sectors))
    assert len({b["parameters"]["id"] for b in blocks.values()}) == len(blocks)
    return dict(schema=1, title="双环高堡", blocks=list(blocks.values()), stops=stops, routes=routes)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只检查版本与输出是否一致")
    args = parser.parse_args()
    data = generate()
    if args.check:
        if not TARGET.is_file() or json.loads(TARGET.read_text(encoding="utf-8")) != data:
            raise SystemExit("请重新生成双环高堡白盒")
    else:
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        TARGET.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
                          encoding="utf-8", newline="\n")
    print("DoubleLoop", len(data["blocks"]), "blocks", len(data["stops"]), "stops",
          len(data["routes"]), "routes", sum(len(r["points"]) for r in data["routes"]), "waypoints")


if __name__ == "__main__":
    main()
