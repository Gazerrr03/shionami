"""把 UE 实测轨迹、门洞对照与白盒投影写进本地可交互验收页。"""
from __future__ import annotations

import json
import re
from pathlib import Path
from verify_course import ROOT, PROOF, SAMPLE, read, check, digest, flat_rect


def outline(part):
    x, y, z, _, _, q, w, *_ = part["transform"]
    c, s = 1-2*q*q, 2*w*q
    p = part["parameters"]
    vertices = [[round((x+v["x"]*c-v["y"]*s)/100, 3), round((y+v["x"]*s+v["y"]*c)/100, 3)]
                for v in p["points"]]
    return [round((z+p["height"])/100, 2), vertices]


def crossing(records):
    """选一处俯视重合的来回或上下层经过，优先高度差大的交叉处。坐标为米。"""
    cells, best, pair = {}, None, []
    for i, (t, x, y, z, state) in enumerate(records):
        if state != "Grounded":
            continue
        gx, gy = int(x//2), int(y//2)
        for u in range(gx-1, gx+2):
            for v in range(gy-1, gy+2):
                for j in cells.get((u, v), []):
                    then, a, b, h, _ = records[j]
                    d2 = (x-a)**2+(y-b)**2
                    if d2 > 1.6**2 or t-then < 5. or then < .5:
                        continue
                    rank = (round(abs(z-h), 1), -d2, t-then)
                    if best is None or rank > best:
                        best, pair = rank, [j, i]
        cells.setdefault((gx, gy), []).append(i)
    return pair


def contact_geometry(sample, courses):
    """按实际角色半径和顶面边界计算落地时的平面余量，不推断可容许的输入误差。"""
    implementation = ROOT / 'Plugins/LiveLayout/Source/LiveLayoutRuntime/Private/LLPlayCharacter.cpp'
    cpp = implementation.read_text(encoding='utf8')
    match = re.search(r'constexpr double Radius\s*=\s*([0-9.]+)\s*;', cpp)
    check(match and 'InitCapsuleSize(LLTraversal::Radius, LLTraversal::Half)' in cpp,
          '角色胶囊设置已变化，请核对当前试跑半径')
    radius = float(match[1])
    check(radius > 0, '无效的角色胶囊')
    blocks = {b["parameters"]["id"]: b for b in sample["blocks"]}
    surfaces, ids = {}, []
    for index, route in enumerate(courses['routes']):
        for item in route['landings']:
            key = f'step-{index+1}-{item["point"]}'
            check(key not in ids, '回放动作重复 ' + key)
            ids.append(key)
            for field in ('sourceID', 'destinationID'):
                stamp = item[field]
                check(stamp in blocks, '动作平台已丢失 ' + key)
                surfaces[stamp] = flat_rect(blocks[stamp])
            attempts = [item]
            for run in courses.get("frameRates", []):
                path = run['routes'][index]
                same = [e for e in path['landings'] if e['point'] == item['point']]
                check(path['name'] == route['name'] and len(same) == 1 and
                      all(same[0][k] == item[k] for k in ('action', 'sourceID', 'destinationID')),
                      '对比中的起落平台或动作不一致 ' + key)
                attempts.extend(same)
            x0, x1, y0, y1, top = surfaces[item['destinationID']]
            for trial in attempts:
                x, y, z = trial['landing']
                width = min(x-x0, x1-x, y-y0, y1-y)
                check(abs(width-trial['edgeCm']) < .02 and abs(top-z) < 5, '边距与落点不匹配 ' + key)
                check(width >= radius, '落地时碰撞胶囊的投影越过台边 ' + key)
    return dict(radius=radius, surfaces=surfaces, ids=ids)


def make_replay(courses):
    sample = read(SAMPLE)
    shapes = sorted((outline(item) for item in sample["blocks"]), key=lambda item: item[0])
    paths = []
    for suite in ("Course", "Branches"):
        trace = read(PROOF / "Routes" / suite / (suite + "-trace.json"))
        base_t = 0.
        for index, route in enumerate(r for r in sample["routes"] if (r.get("kind") == "through") == (suite == "Course")):
            visits = [v for v in trace["visits"] if v["path"] == route["name"]]
            samples = [p for p in trace["samples"] if p["path"] == index]
            def pack(point, t):
                return [round(t-base_t, 3), round(point["x"]/100, 2), round(point["y"]/100, 2),
                        round((point["z"]-90)/100, 2), point.get("state", "Grounded")]
            records = [pack(p, p["t"]) for p in samples]
            if records[0][0] > 0:
                records.insert(0, [0, *records[0][1:]])
            if records[-1][0] < round(visits[-1]["seconds"]-base_t, 3):
                records.append(pack(visits[-1], visits[-1]["seconds"]))
            events = []
            for mark in visits:
                if mark["action"] == "walk":
                    continue
                air = [p for p in samples if p["point"] == mark["point"] and p["state"] != "Grounded"]
                check(air, f'缺少动作样本 {mark["path"]} {mark["point"]}')
                events.append([*pack(air[0], air[0]["t"])[:4], mark["action"], mark["point"]+1])
            info = courses["routes"][len(paths)]
            check(info["name"] == route["name"] and abs(info["total"]-records[-1][0])<.02, "回放分段不匹配")
            # 摘要保留两位小数。回放用毫秒级的轨迹末点，避免重访按钮被截到终点之前。
            paths.append({**info, "total": records[-1][0], "trace":records, "events":events, "cross":crossing(records)})
            base_t = visits[-1]["seconds"]
    edit = courses["editing"]
    # 只有工程中保留的真实旧截图与历史清单相符时才加入对照，不要求新机器具备历史。
    old = ROOT / 'Docs/Validation/LiveLayoutV5/Trials'
    history = old / 'history.json'
    pilots = {}
    camera_before = {}
    pair_before = {}
    if history.is_file():
        records = read(history)
        candidate = records.get('fallCamera', {})
        image = old / 'fall-before-camera.png'
        if candidate.get('file')==image.name and image.is_file() and candidate['sha']==digest(image).lower():
            camera_before = candidate['right']
        pair_before = records.get('pairPilot', {})
        pilots = {k: v for row in records["pilots"] for k, v in row["captures"].items()}
    before = all((old / k).is_file() and pilots.get(k) == digest(old/k).lower()
                 for k in ("01-low-64-tunnel.png", "07-branches-64-tunnel.png"))
    data = dict(review=courses.get("review"), contact=contact_geometry(sample, courses), pilots=before, paths=paths, shapes=shapes, count=courses["blocks"], stops=courses["stops"],
                clearance=courses["headroom"], edit=edit, frameRates=courses.get("frameRates", []),
                cameraBefore=camera_before, pairBefore=pair_before,
                fallCamera=[dict(cap=t['stamp']['cap'], views=t['views']) for t in courses.get('fallCamera', [])],
                jumpPair=[dict(cap=t['stamp']['cap'], trials=t['trials']) for t in courses.get('jumpPair', [])],
                gapEdit=[dict(cap=t['stamp']['cap'], trials=t['trials']) for t in courses.get('gapEdit', [])],
                timing=[dict(cap=t['stamp']['cap'], trials=t['trials']) for t in courses.get('timing', [])])
    template = Path(__file__).with_name("course_report.html").read_text(encoding="utf-8")
    check(template.count("__COURSE__") == 1, "回放页数据占位异常")
    content = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False).replace("<", "\\u003c")
    # 每次动作都有固定的离线定位链接，脚本关闭时也能落在复测区。
    targets = ''.join(f'<span id="{key}" aria-hidden="true"></span>' for key in data["contact"]["ids"])
    check(template.count('__POSITIONS__') == 1, '落点锚点占位异常')
    # 各组合的固定地址。输入数据已通过验收，只把数字和有限枚举写入锚点。
    keys = sorted({f"input-{int(run['cap'])}-{int(t['speed'])}-{t['target'] if t['target']>=0 else 'off'}"
                   for run in data['timing'] for t in run['trials']})
    pairs = [f"pair-{int(run['cap'])}-{int(t['i'])}" for run in data['jumpPair'] for t in run['trials']]
    for marker, items in (('__INPUTS__',keys),('__PAIRS__',pairs)):
        check(template.count(marker)==1, '对照组锚点数量有误')
        template=template.replace(marker,''.join(f'<span id="{k}" class="trialTarget" aria-hidden="true"></span>' for k in items))
    return template.replace('__POSITIONS__', targets).replace('__COURSE__', content).encode('utf-8')
