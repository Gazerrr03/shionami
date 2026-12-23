"""对照编辑器示例与 UE 实际输入回执，校验五分钟主线、支路与现场修改。"""
from __future__ import annotations

from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import math
import re

ROOT = Path(__file__).resolve().parents[2]
PROOF = ROOT / "Saved/Temp/LLProof"
SAMPLE = ROOT / "Plugins/LiveLayout/Resources/Examples/DoubleLoop.json"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def read(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))


def digest(file):
    return sha256(file.read_bytes()).hexdigest().upper()


def check_segments(origin, start_t, start_m, start_active, legs, trail):
    """用低频实测位置和真实到达点再算一次水平距离。只在同一条路线内连接点。"""
    previous = origin
    sampled = 0.
    j = 0
    for k, leg in enumerate(legs):
        points = []
        while j < len(trail) and trail[j]['point'] == k:
            points.append((trail[j]['x'], trail[j]['y']))
            j += 1
        points.append((leg['x'], leg['y']))
        length = sum(math.dist(a, b) for a, b in zip([previous]+points, points))/100
        # 每帧累计的路程不可能短于抽样连线。转角的折线略短，留半米余差。
        error = leg['distanceM']-start_m-length
        check(-.01 <= error <= .5, f"{leg['path']} 第 {k+1} 段逐帧里程与实测坐标不符")
        check(leg['active']-start_active <= leg['seconds']-start_t + 1.e-5,
              f"{leg['path']} 第 {k+1} 段移动计时超过实际经过时间")
        start_m, start_t, start_active = leg['distanceM'], leg['seconds'], leg['active']
        sampled += length
        previous = points[-1]
    check(j == len(trail), "抽样路段未全部核对")
    return round(sampled, 2)


def inspect_trace(trace, sample, through):
    suite = "Course" if through else "Branches"
    routes = [r for r in sample["routes"] if (r.get("kind") == "through") == through]
    visits = trace["visits"]
    check(trace["suite"] == suite and trace["outcome"] == "pass" and trace["blocks"] == len(sample["blocks"])
          and trace["stops"] == len(sample["stops"]), f"{suite} 轨迹或白盒数量不符")
    check(len(visits) == sum(len(r["points"]) for r in routes), f"{suite} 路点计数不符")
    check(0 < trace["activeSeconds"] <= trace["worldSeconds"] < trace["wallSeconds"]+2, "运动时间超限")
    check([s["path"] for s in trace["samples"]] == sorted(s["path"] for s in trace["samples"])
          and {s["path"] for s in trace["samples"]} == set(range(len(routes))), f"{suite} 采样顺序有误")
    cursor = 0
    prev_t, prev_m, prev_active = 0., 0., 0.
    summary = []
    for i, route in enumerate(routes):
        start_t, start_m, start_active = prev_t, prev_m, prev_active
        zones = []
        parts = {v["first"]: v["name"] for v in route.get("sectors", [])}
        actions = Counter()
        ideal = 0.
        start = route.get("origin", {"x": 0, "y": 0})
        origin = last = (start["x"], start["y"])
        for k, point in enumerate(route["points"]):
            mark = visits[cursor]
            cursor += 1
            pos = (mark["x"], mark["y"])
            expected = (point["x"], point["y"])
            check(mark["path"] == route["name"] and mark["point"] == k and mark["action"] == point["action"]
                  and math.dist(pos, expected) < 53.1 and abs(mark["z"]-90-point["z"]) < 22.1,
                  f'{route["name"]} 第 {k+1} 个路点或标高超限')
            check(prev_t < mark["seconds"] and prev_m < mark["distanceM"] and prev_active < mark["active"], "累计量异常")
            if k in parts:
                zones.append(dict(name=parts[k], t=round(prev_t, 3), m=round(prev_m, 3), first=k))
            prev_t, prev_m, prev_active = mark["seconds"], mark["distanceM"], mark["active"]
            ideal += math.dist(last, expected) / 100
            last = expected
            actions[point["action"]] += 1
            if point["action"] in ("jump", "drop"):
                check(mark["air"] >= 2 and mark["hang"] == 0, "没有对应腾空或空中补抓边")
            elif point["action"] == "climb":
                check(mark["hang"] > 0, "未实测抓边")
        trail = [s for s in trace["samples"] if s["path"] == i]
        check(len(trail) > 60 and math.dist((trail[0]["x"],trail[0]["y"]),origin) < 105 and
              math.dist((trail[-1]["x"], trail[-1]["y"]), last) < 240, "实测起终点异常")
        indices = [s["point"] for s in trail]
        check(indices == sorted(indices) and set(indices) == set(range(len(route["points"]))),
              f'{route["name"]} 有遗漏或逆序的采样点')
        check(start_t < trail[0]["t"] and 0 <= prev_t - trail[-1]["t"] < 1.25, "轨迹和抵达时间不吻合")
        by_step = {k: set() for k in range(len(route["points"]))}
        legs = visits[cursor-len(route["points"]):cursor]
        for s in trail:
            step = s["point"]
            point = route["points"][step]
            by_step[step].add(s["state"])
            distance = math.hypot(s["x"]-point["x"], s["y"]-point["y"])
            check(s.get("hint") == step or (s.get("hint") == step+1 < len(route["points"]) and distance < 160.1),
                  f'{route["name"]} 提示偏离实际路线 {s["t"]:.1f} s')
        for a, b in zip(trail, trail[1:]):
            elapsed = b["t"] - a["t"]
            check(0 < elapsed < 1.25 and math.hypot(a["x"]-b["x"], a["y"]-b["y"]) < elapsed*1050+50
                  and abs(a["z"]-b["z"]) < elapsed*1950+90,
                  f'{suite} 轨迹不连续 {a["t"]:.1f} s')
        for s in trail:
            step = s["point"]
            first = legs[step-1]["seconds"] if step else start_t
            check(first <= s["t"] <= legs[step]["seconds"], "采样与实际到达窗口不符")
        for step, leg in enumerate(legs):
            required = {"climb": "Mantling", "jump": "Falling", "drop": "Falling"}.get(leg["action"])
            check(not required or required in by_step[step],
                  f'{route["name"]} 第 {step+1} 点动作和采样不符')
        check(.945 < (prev_m-start_m) / ideal < 1.05, "实际里程偏离设计")
        measured = check_segments(origin, start_t, start_m, start_active, legs, trail)
        summary.append(dict(name=route["name"], meters=round(prev_m-start_m, 2), sampledMeters=measured,
                            moving=round(prev_active-start_active, 2),
                            total=round(prev_t-start_t, 2), marks=len(route["points"]), ideal=round(ideal, 2),
                            jumps=actions["jump"], climbs=actions["climb"], drops=actions["drop"], samples=len(trail),
                            sectors=zones))
    check(abs(prev_t-trace["worldSeconds"]) < .01 and abs(prev_m-trace["horizontalM"]) < .01
          and abs(prev_active-trace["activeSeconds"]) < .01, f"{suite} 轨迹终点与汇总不一致")
    for name in ["jumps", "climbs", "drops"]:
        check(sum(r[name] for r in summary) == trace[name], f"{suite} {name} 计数异常")
    if through:
        check(len(routes)==1 and 275 <= trace["activeSeconds"] <= 325 and trace["horizontalM"] >= 1000 and
              370 <= trace["peakCmPerSec"] <= 415, "主线必须为单次默认跑速约五分钟")
    else:
        check(len(routes)==5 and abs(trace["clearanceCm"]-305) < 2, "支路或桥下净空异常")
    return summary


def inspect_tools(lines, sample):
    """用动作事件、命中稳定 ID、同一角色的位置三者交叉复核，不只检查日志中是否出现 PASS。"""
    def capture(pattern):
        row = re.search(pattern, lines)
        check(row, "缺少现场验证 " + pattern)
        return row.groups()

    # 逐个点击重新打开的全图，确保画在窗口里的每个编号都能命中自己的承载面。
    hits = [(int(i), float(x), float(y)) for i, x, y in re.findall(
        r"LLQA selected course marker=(\d+) at=X=([\d.-]+) Y=([\d.-]+)", lines)]
    check([i for i, _, _ in hits] == list(range(2, len(sample["stops"])+1))
          and "LLQA clickable route labels visible=26" in lines
          and all(math.dist(a[1:], b[1:]) >= 29.9 for n, a in enumerate(hits) for b in hits[n+1:]),
          "全图编号有遗漏、重复或点击位置重叠")
    overview = re.findall(r"LLQA overview \d+x\d+ safe=(\d+),\d+\.\.(\d+),\d+", lines)
    check(len(overview) >= 3 and int(overview[0][0]) > 100 and int(overview[1][0]) < 30
          and overview[0] == overview[2], "全图未按侧栏可用空间重新取景")
    for view in ('77-approach', '78-missing', '79-jump-now'):
        queued = lines.find('LLQA image queued ' + view + ' ')
        end = lines.find('LLQA cue same actor landed ')
        saved = lines.find('LLQA image=' + view + ' ')
        check(0 < queued < end < saved, '截图编码干扰了起跳测试 ' + view)

    ids = {b["name"]: b["parameters"]["id"] for b in sample["blocks"]}
    block, velocity = map(float, capture(r"intentional block x=([\d.]+) speed=([\d.]+)"))
    wall, x, y, z = capture(r"course problem id=([A-Fa-f0-9]{32}) typed hit=X=([\d.-]+) Y=([\d.-]+) Z=([\d.-]+)")
    width, height, cleared = map(float, capture(r"carved ([\d.]+)x([\d.]+) same actor cleared x=([\d.]+)"))
    review = "LLQA course aperture review identifies boolean and K01"
    check(lines.count(review) == 1 and lines.index(review) > lines.index("course carved "),
          "挖孔后没有复核实体运算和卡点")
    hit = [float(u) for u in (x, y, z)]
    check(wall == ids["折返门洞"] and math.dist(hit, (20100, -15700, 2590)) < 2 and
          abs(block-20066) < 6 and velocity < 5 and (width, height) == (235, 290) and cleared >= 20580,
          "门洞与卡点没有对上")
    grip, = capture(r"climb disabled blocked x=([\d.]+)")
    halt, floor = map(float, capture(r"jump disabled grounded x=([\d.]+) z=([\d.]+)"))
    hangs, air, end = capture(r"same pawn toggled 3 and 2 / hang=(\d+) air=(\d+) / landed x=([\d.]+)")
    check(abs(float(grip)-1966) < 5 and 3880 < halt < 4300 and abs(floor-440) < 4 and
          int(hangs) > 1 and int(air) > 2 and 4880 <= float(end) < 5400, "能力切换没有通过指定路段")
    events = [json.loads(row) for row in re.findall(r"LiveLayout run (\{[^\r\n]*\})", lines)]
    names = ("左环首攀", "左环次攀", "左环落点")
    check([e["action"] for e in events] == ["climb", "climb", "jump", "jump", "jump"] and
          len({e["geometry"] for e in events}) == 1 and len({e["abilityVersion"] for e in events}) == 1,
          "能力对照更换了几何、配置或动作")
    evidence = []
    for name, event in zip(names, events):
        check(event["result"] == "landed" and event["landedOn"] == ids[name] and
              event["goalChecked"] is False and bool(event.get("Hanging")) == (event["action"] == "climb"),
              name + " 事件与实际落点不一致")
        evidence.append(dict(platform=name, block=ids[name], action=event["action"],
                             takeoff=[round(v, 2) for v in event["takeoff"]],
                             landing=[round(v, 2) for v in event["landing"]]))
    check(events[2]["takeoff"][0] < 4400 < 4545 < events[2]["landing"][0], "未跨过断口")
    near = []
    for code in ("early", "withheld walk", "withheld shift", "ready"):
        row = capture(r"LLQA cue " + code + r" x=([\d.]+) speed=([\d.]+)")
        near.append(tuple(map(float, row)))
    (early,v0),(slow,vs),(absent,va),(ready,vr) = near
    first_landing, = capture(r"LLQA cue early returned x=([\d.]+)")
    final_landing, = capture(r"LLQA cue same actor landed x=([\d.]+)")
    check(2375<=early<2420 and 2600<float(first_landing)<2800 and 2710<=slow<2760 and
          2710<=absent<2760 and 2685<=ready<=2740 and min(v0,va,vr)>365 and 130<=vs<160 and
          2955<float(final_landing)<3350, "提前、慢走、移开平台或恢复提示对照不符")
    a,b = events[3:]
    check(a["from"] == b["from"] == a["landedOn"] == ids["右环前台"]
          and b["landedOn"]==ids["右环中台"] and a["runner"]==b["runner"]
          and a["geometry"]==b["geometry"] and a["abilityVersion"]==b["abilityVersion"]
          and all(e["result"]=="landed" and e["Falling"] and e["Grounded"] and not e.get("Hanging")
                  and e["apexZ"]>e["takeoff"][2]+50 for e in (a,b))
          and abs(a["landing"][0]-float(first_landing))<15 and abs(b["landing"][0]-float(final_landing))<15,
          "相同断口的起跳对照没有落到预期平台")
    cue = dict(source=ids["右环前台"], landingPlatform=ids["右环中台"],
               earlyCm=round(2800-early,2), walkSpeed=vs, shiftedSpeed=va,
               promptCm=round(2800-ready,2), gapCm=155, speed=vr, shiftCm=1500,
               earlyTouch=round(a["landing"][0],2), timelyTouch=round(b["landing"][0],2),
               earlyStart=round(a["takeoff"][0],2), timelyStart=round(b["takeoff"][0],2))
    return dict(units="cm", markerClicks=len(hits), markerPixels={str(i): [x,y] for i,x,y in hits},
                cue=cue, wall=wall, hit=hit, runnerX=block, speed=velocity, opening=[width,height],
                clearedX=cleared, climbOffX=float(grip), jumpOffX=halt, finalX=float(end),
                hangingFrames=int(hangs), airFrames=int(air), events=evidence)


# 白盒的稳定键独立于路点。即使落在同一标高的另一块，也要报错。
SUPPORTS = {
    "五分钟主线": [
        ("court.bridge.before", "court.bridge.after"), ("room.front", "room.first"),
        ("room.first", "room.rear"), ("gallery.head", "fall.deck"),
        ("roof.east", "roof.eye"), ("roof.eye", "roof.west"),
        ("roof.west", "roof.ridge"), ("ridge.walk", "ridge.corner")],
    "中庭与高桥": [],
    "左环与近路": [("ledge.turn", "ledge.low"), ("ledge.low", "ledge.high"),
                   ("ledge.high", "ledge.land"), ("merge", "high.climb")],
    "右环与下穿": [("roof.start", "roof.mid"), ("roof.mid", "roof.last"),
                   ("low.bend", "low.climb"), ("low.climb", "low.top")],
    "横桥换线及回程": [("ledge.turn", "ledge.low"), ("ledge.low", "ledge.high"), ("end", "low.pass")],
    "高台回落近道": [("loop.balcony", "return.first"), ("return.first", "return.second"),
                     ("return.second", "return.lower")],
}


def flat_rect(block):
    """仅对本模板中无旋转、无挖孔的矩形平台计算平面落点边距。"""
    x, y, base = block["transform"][:3]
    param = block["parameters"]
    points = {(x+p["x"], y+p["y"]) for p in param["points"]}
    xs, ys = zip(*points)
    check(block["transform"][3:7] == [0,0,0,1] and block["transform"][7:10] == [1,1,1]
          and not param.get("bRamp") and not param.get("modifiers") and len(points)==4
          and len(set(xs))==2 and len(set(ys))==2, "落点已不是平直矩形 " + block["name"])
    return min(xs), max(xs), min(ys), max(ys), base + param["height"]


def inspect_landings(lines, sample, trace):
    """用独立的角色事件流比对每一次起落，导出中心投影到顶面最近边的距离，单位厘米。"""
    blocks = {part["key"]: part for part in sample["blocks"]}
    events = [json.loads(row) for row in re.findall(r"LiveLayout run (\{[^\r\n]*\})", lines)]
    visits = [v for v in trace["visits"] if v["action"] != "walk"]
    check(len(events)==len(visits) and len({event["geometry"] for event in events})==1
          and len({event["abilityVersion"] for event in events})==1, "实走动作数量、白盒或能力版本发生改变")
    paths = {v["path"]: [] for v in trace["visits"]}
    for mark, event in zip(visits, events):
        name, kind = mark["path"], mark["action"]
        index = len(paths[name])
        check(index < len(SUPPORTS[name]), "动作数量超出指定路线")
        key1, key2 = SUPPORTS[name][index]
        a, b = blocks[key1], blocks[key2]
        check(event["from"]==a["parameters"]["id"] and event["landedOn"]==b["parameters"]["id"],
              "实际起落平台不符 " + b["name"])
        check(event["action"] == ("fall" if kind=="drop" else kind) and event["result"]=="landed"
              and event["endedAt"]>event["at"] and event.get("Grounded") and
              (event.get("Hanging") and event.get("Mantling") if kind=="climb"
               else event.get("Falling") and not event.get("Hanging")), "起落动作不符 " + b["name"])
        x0, x1, y0, y1, top = flat_rect(b)
        x,y,z = event["landing"]
        inside = min(x-x0, x1-x, y-y0, y1-y)
        check(inside>0 and abs(z-top)<5, "落点在平台顶面以外 " + b["name"])
        rec = dict(point=mark["point"]+1, action=kind, source=a["name"], destination=b["name"],
                   sourceID=event["from"], destinationID=event["landedOn"],
                   takeoff=[round(c,2) for c in event["takeoff"]], landing=[round(c,2) for c in event["landing"]],
                   edgeCm=round(inside,2), spanSeconds=round(event["endedAt"]-event["at"],3))
        if kind=="jump":
            ax, bx, ay, by, top0 = flat_rect(a)
            u,v,w = event["takeoff"]
            gap = max(x0-bx, ax-x1)
            inset = min(u-ax, bx-u, v-ay, by-v)
            check(gap>0 and inset>0 and abs(w-top0)<5 and event["apexZ"]>max(z,w)+45,
                  "起跳位置或断口不符 " + a["name"])
            rec.update(gapCm=round(gap,2), beforeCm=round(inset,2),
                       flightCm=round(math.hypot(x-u,y-v),2), riseCm=round(event["apexZ"]-w,2))
        paths[name].append(rec)
    check(all(len(rows)==len(SUPPORTS[name]) for name, rows in paths.items()), "缺少实际落点")
    return paths


def verify_courses(proof=PROOF):
    sample = read(SAMPLE)
    sig = digest(SAMPLE)
    result = dict(blocks=len(sample["blocks"]), stops=len(sample["stops"]),
                  sample=sig.lower(), routes=[], traces={})
    modules = read(proof / "Course.json")["modules"]
    for name in ("Course", "Branches", "CourseTools"):
        receipt = read(proof / (name + ".json"))
        check(receipt["modules"] == modules and receipt["suite"] == name, name + " 模块不一致")
        check(digest(proof / (name + ".log")) == receipt["log"], name + " 日志不一致")
        check(receipt["course"] == sig, "本次白盒模板与验收回执不符")
        folder = proof / "Routes" / name
        for screen, expected in receipt["screens"].items():
            check(Path(screen).name == screen and digest(folder / screen) == expected, name + " 截图不符")
        if name == "CourseTools":
            lines = (proof / (name + ".log")).read_text(encoding="utf-8-sig", errors="replace")
            for tag in ("7000 samples OK", "45 cm terrain hit", "intentional block", "same actor cleared",
                        "clickable route labels", "typed hit=", "switched path without moving pawn",
                        "climb disabled blocked", "jump disabled grounded", "same pawn toggled 3 and 2"):
                check(tag in lines, "缺少场内验收 " + tag)
            result["editing"] = inspect_tools(lines, sample)
            continue
        path = folder / (name + "-trace.json")
        check(digest(path) == receipt["trace"], "轨迹摘要不符 " + name)
        result["traces"][name] = receipt["trace"].lower()
        trace = read(path)
        if name == "Branches":
            result["headroom"] = round(trace["clearanceCm"], 2)
        log = (proof / (name + ".log")).read_text(encoding="utf-8-sig")
        actions = inspect_landings(log, sample, trace)
        cues = re.findall(r"LLQA jump cue path=(\d+) point=(\d+) left=([\d.]+)",log)
        expected = [(i,e["point"]) for i,items in enumerate(actions.values()) for e in items if e["action"]=="jump"]
        check([(int(i),int(k)) for i,k,_ in cues]==expected and all(25<=float(d)<=65.01 for _,_,d in cues),
              name + " 断口提示缺失或出现时机异常")
        for row in inspect_trace(trace, sample, name == "Course"):
            row["landings"] = actions[row["name"]]
            result["routes"].append(row)
    return result


if __name__ == "__main__":
    print(json.dumps(verify_courses(), ensure_ascii=False, indent=2))
