"""交叉核对独立宿主的 Slate 提示、实际输入、角色落点与插件的每次动作回执。"""
from __future__ import annotations

import json
from pathlib import Path
import re
import struct

from verify_course import PROOF, ROOT, SAMPLE, read, check, digest

QA = ROOT / 'Saved/Temp/LLProbeQA'
LOGS = QA / 'Saved/Logs'
PROJECT = QA / 'LLProbeQA.uproject'
HOST = QA / 'Binaries/Win64/UnrealEditor-LLProbeQA.dll'
PACK = QA / 'Plugins/LiveLayout'
PROOFS = PROOF / 'Timing'
CAPS = (0, 30, 45)
DELAYS = (0, 80, 160, 200, 240, 280, 340, 420)
PICTURES = ('80-fall.png', '81-recovered.png', '82-catch.png')


def sha(path: Path):
    return digest(path).lower()


def source_hashes():
    source = ROOT / 'Tests/LiveLayout/TimingHost'
    hashes = {p.relative_to(source).as_posix(): sha(p) for p in source.rglob('*') if p.is_file()}
    for path, signature in hashes.items():
        check(sha(QA / 'Source' / path) == signature, '宿主源码与运行副本不一致，请重新构建')
    return hashes


def parse(line):
    items = [s.split('=', 1) for s in line.split()]
    return {k: v if k == 'result' else float(v) if '.' in v else int(v) for k, v in items}


def inspect(log, cap, report):
    command = re.search('LogInit: Command Line: (.*)', log)[1]
    check('LiveLayout DoubleLoop startup draft=1 blocks=310 stops=27' in log
          and re.search(r'LiveLayout opened Entry .* QA=0', log) and 'LLTIME FAIL' not in log
          and log.count('LLTIME PASS trials=72') == 1 and 'LogExit: Exiting.' in log
          and log.count('LiveLayout play ALS=1 count=310') == 1, '不是正式入口或发生了角色更换')
    check(all(flag in command for flag in ('-LLProbeKeys', '-LiveLayoutDoubleLoop', '-LiveLayoutStudio',
              '-RenderOffscreen', '-ResX=1600', '-ResY=1000', '/Engine/Maps/Entry'))
          and '-LLStudioQA' not in command and (f't.MaxFPS {cap}' in command if cap else '-ExecCmds=t.MaxFPS' not in command),
          '运行参数或限帧不符')
    check(re.findall(r'LLTIME pointer (\S+)', log) == ['下一段']*4 + ['设为试跑起点'], '未通过菜单选择第 05 段')
    ids = {b['key']: b['parameters']['id'] for b in read(SAMPLE)['blocks']}
    # 按本次重新起跑分组。靠惯性擦到台沿后，迟到的按键可能在中台上又触发一次原地跳。
    # 这次起落都在中台，不可将它当作跳过断口的证据，也不可从记录中丢掉。
    groups = [[json.loads(a) for a in re.findall(r'LiveLayout run (\{.*\})', section)]
              for section in re.split(r'LLTIME ready trial=\d+ at=', log)[1:]]
    check(all(len(group) in (1, 2) for group in groups), '单次试走的动作记录缺失或出现额外动作')
    actions = [g[0] for g in groups]
    starts = re.findall(r'LLTIME ready trial=(\d+) at=([-\d.]+),([-\d.]+),([-\d.]+)', log)
    entries = re.findall(r'LLTIME row (.+)', log)
    resets = list(map(parse, re.findall(r'LLTIME after (.+)', log)))
    check(len(entries) == len(actions) == len(resets) == len(starts) == 8*len(DELAYS)+8,
          '缺少运行回执、延时组或重跑记录')
    check(report['attempts'] == [a for group in groups for a in group] and report.get('ended') and report.get('measured'),
          '磁盘报告和日志中的本轮实测动作有差异')
    rows = []
    for i, (line, event, after, ready) in enumerate(zip(entries, actions, resets, starts)):
        row = parse(line)
        control = i >= 8*len(DELAYS)
        target = -1 if control else DELAYS[(i // 2) % len(DELAYS)]
        climbing = bool(i // (2 if control else 2*len(DELAYS)) % 2)
        speed = 600 if i % 2 else 375
        check(i == int(ready[0]) == row['i'] == after['trial'] and abs(float(ready[1])-2250) < 6
              and abs(float(ready[2])-3050) < 6 and abs(float(ready[3])-440) < 6, '按 T 后未回到起点')
        check(row['target'] == target and row['speed'] == speed and row['climb'] == int(climbing)
              and event['effective']['bClimb'] == climbing and event['effective']['bJump']
              and event['effective']['bSprint'] and event['runner'] == 'ALS 4 · AnimMan', '延迟、能力或起跑速度异常')
        if row['delay'] < 0:
            check((control or (target >= 340 and row['result']=='edge')) and not row['pressX'] and not row['visible']
                  and row['delay'] == row['wall'] == -1, '未发键的试次必须是无输入对照或提前接地')
        else:
            check(not control and -.015 <= row['delay']-target <= 95 and 0 <= row['wall'] < 650
                  and row['cueX'] <= row['pressX'], '时钟与按键时刻异常')
        check(0 < row['airMs'] < 650 and row['frames'] > 1, '离地时间或空中帧异常')
        check(.19 <= (2800-row['cueX'])/speed <= .282
              and row['visible'] in (0,1), '实际 HUD 显示时刻异常')
        check(row['result'] in ('jump', 'miss', 'catch', 'edge') and event['Falling']
              and event['from'] == ids['roof.start'] and not event['passed'] and not event['goalChecked'],
              '起始平台错误或自由试跑虚报通过目标')
        landed = row['result'] != 'miss'
        if row['result']=='edge':
            check(event['action']=='fall' and not event['ledgeAssist'] and not event.get('Hanging')
                  and event['result']=='landed' and event['Grounded'] and event['landedOn']==ids['roof.mid']
                  and 2920 < row['endX'] < 3055 and abs(event['landing'][0]-row['endX']) < 25
                  and row['peak']<45 and after['grounded'] and 3055 <= after['x'] < 3900
                  and abs(after['z']-440)<6, '擦边后未能在对岸站稳')
            row['standingX'] = after['x']
            row['landing'] = [round(v,2) for v in event['landing']]
        elif landed:
            check(2955 < row['endX'] < 3900 and 433 < row['endZ'] < 447 and after['grounded']
                  and event['Grounded'] and event['result'] == 'landed' and event['landedOn'] == ids['roof.mid']
                  and abs(event['landing'][0]-row['endX']) < 25 and abs(event['landing'][2]-350) < 6
                  and abs(event['landing'][1]-3050) < 3, '未验证落到右环中台')
            row['landing'] = [round(v, 2) for v in event['landing']]
            if row['result'] == 'jump':
                check(event['action']=='jump' and not control and row['peak'] > 65 and row['airMs'] >= row['delay']
                      and not event['ledgeAssist'] and not event.get('Hanging') and not event.get('Mantling'),
                      '抓边翻上被计为直接跳过')
            else:
                check(climbing and event['ledgeAssist'] and event['Hanging'] and event['Mantling'],
                      '报告缺少抓边翻上证据')
        else:
            check(not climbing and not event['landedOn'] and not event.get('Grounded') and not event['ledgeAssist']
                  and event['action']=='fall' and row['endZ'] <= 200, '失足被计为正常落地')
            if target == 420:
                check(after['auto'] and after['grounded'] and event['result']=='recovered'
                      and 2200 <= after['x'] <= 2615 and abs(after['x']-event['recoveredTo'][0]) < 2
                      and abs(after['z']-440)<6, '自动救回位置不安全')
                row['recoveredX'] = after['x']
            else:
                check(not after['grounded'] and event['result']=='restart' and after['z'] < 200
                      and not after['auto'], '下落时主动重试失败')
                row['restartZ'] = after['z']
        row['takeoff'] = [round(v,2) for v in event['takeoff']]
        row['outcome'] = event['result'] if not landed else row['result']
        if len(groups[i]) == 2:
            extra = groups[i][1]
            check(not control and row['result']=='edge' and row['delay'] > row['airMs']
                  and extra['action']=='jump' and extra['from']==extra['landedOn']==ids['roof.mid']
                  and extra['Grounded'] and extra['Falling'] and extra['result']=='landed'
                  and not extra['ledgeAssist'] and 0 <= extra['at'] - event['endedAt'] <= .10
                  and extra['geometry']==event['geometry'] and extra['abilityVersion']==event['abilityVersion']
                  and not extra.get('Hanging') and not extra.get('Mantling')
                  and len(extra['takeoff']) == len(event['landing']) == 3
                  and all(abs(a-b) < 25 for a,b in zip(extra['takeoff'],event['landing']))
                  and abs(extra['landing'][1]-3050) < 3 and abs(extra['landing'][2]-350) < 6
                  and 3055 < extra['landing'][0] < 3900, '存在无法归因于迟按的第二次动作')
            row['outcome']='after'
            # 用报告的两次动作时间量落地到再起跳的间隔。发键与角色实际起跳发生在不同的更新阶段。
            row['groundToJumpMs'] = round((extra['at'] - event['endedAt']) * 1000, 3)
            row['secondLandingX'] = round(extra['landing'][0], 2)
        rows.append(row)
    check(len({r['runner'] for r in rows}) == 1 and len({e['abilityVersion'] for e in actions}) == 2
          and len({a['geometry'] for a in actions}) == 1 and len({a['class'] for a in actions}) == 1,
          '角色、预设或几何版本不一致')
    starts = [s for s in report['samples'] if s['startSegment']]
    safe = [r for r in rows if r['outcome']=='recovered']
    check(2 <= len(safe) == report.get('recoveries') <= 4 and len(starts) == len(rows)+len(safe)
          and all(s['pose']=='Grounded' for s in starts)
          and sum(abs(s['feet'][0]-2250)<5 for s in starts) == len(rows), '重开或救回没有正确分段')
    # 逐点检查救回前的最后一个空中采样和回到台面后的第一帧，避免把瞬移画成一段实走路线。
    for n, point in enumerate(report['samples']):
        if n and point['feet'][2]-report['samples'][n-1]['feet'][2] > 450:
            check(point['startSegment'], '轨迹把高差超过 4.5 米的重跑或救回连成实走')
    resumed = [s for s in starts if abs(s['feet'][0]-2250)>=5]
    for event, point in zip((a for a in actions if a['result']=='recovered'), resumed):
        check(all(abs(a-b)<.25 for a, b in zip(event['recoveredTo'],point['feet']))
              and 0 <= point['at']-event['endedAt'] <= .24, '救回位置与分段起点不一致')
    check(all(row['result']=='jump' and row['visible'] for row in rows if 0 <= row['target'] <= 160),
          '160 毫秒以内不能稳定跳过')
    check(all(row['result'] in (('catch','edge') if row['climb'] else ('miss','edge')) and not row['visible']
              for row in rows if row['target'] in (-1,420)), '晚按对照未区分擦边、补抓和失足')
    check(sum(row['outcome']=='restart' for row in rows)>=4 and log.count('回到起点，现场修改已保留')==len(rows)-1,
          '缺少手动中断实测')
    return rows


def audit(cap, meta, modules, count_errors, baseline=13):
    path = PROOFS / f'{cap}.log'
    stamp = read(path.with_suffix('.json'))
    report = path.with_suffix('.run.json')
    check(stamp['archive']==meta['archives']['Win64']['sha256'] and stamp['cap']==cap
          and stamp['modules']==modules and stamp['course']==sha(SAMPLE) and stamp['host']==sha(HOST)
          and stamp['sources']==source_hashes() and stamp['log']==sha(path) and stamp['report']==sha(report),
          '延时测试证据与发行包或测试宿主不符')
    log = path.read_text(encoding='utf-8-sig', errors='replace')
    errors = count_errors(log, f'延时 {cap}')
    check(errors <= baseline and set(stamp['screens']) == (set() if cap else set(PICTURES)),
          '启动基线或图片数量异常')
    for name, sig in stamp['screens'].items():
        image = PROOFS / name
        check(log.count(f'LLTIME capture {name} size=1600x1000')==1 and sha(image)==sig
              and struct.unpack('>II', image.read_bytes()[16:24])==(1600,1000), '截图不符 ' + name)
    rows = inspect(log, cap, read(report))
    print(f'PASS cap={cap} trials={len(rows)}', [(ms, sum(r['result']=='jump' for r in rows if r['target']==ms))
                                                  for ms in DELAYS], flush=True)
    return dict(stamp=stamp, trials=rows, baselineErrors=errors)


def inspect_pair(log, report, rows, actions, resets, sizes, ids):
    """每组连续按住 W，通过两道断口。校验离地、落台、平台间跑动和最后停稳。"""
    following = list(map(parse, re.findall('LLPAIR row (.+)', log)))
    widths = [(int(i),float(w)) for i,w in re.findall(r'LLPAIR width i=(\d+) cm=([\d.]+)', log)]
    check(len(following)==len(rows) and widths==[(i,sizes[i//2]-5.) for i in range(18)],
          '第二道间距未随中台改形同步变化')
    versions = {}
    trials = []
    for i,(first,second,after) in enumerate(zip(rows,following,resets)):
        width = sizes[i//2]
        edge = 4050-widths[i][1]
        event, onward = actions[2*i:2*i+2]
        check(first['i']==second['i']==after['trial']==i and first['runner']==second['runner']
              and not after['auto'] and after['grounded'] and abs(after['z']-440)<6 and 4050<after['x']<5500,
              '连续试跳角色或末台站位错误')
        check(versions.setdefault(width,event['geometry']) == event['geometry'] == onward['geometry'],
              '双跳之间的几何发生变化')
        for row,action,start,finish,target,lip,bound in (
            (first,event,'roof.start','roof.mid',0,2800,2800+width),
            (second,onward,'roof.mid','roof.last',160 if i%2 else 0,edge,4050)
        ):
            check(action['runner']=='ALS 4 · AnimMan' and not action['effective']['bClimb']
                  and action['effective']['bJump'] and not row['climb'] and row['speed']==375
                  and row['target']==target and -.015<=row['delay']-target<95 and 0<=row['wall']<400
                  and lip-120<=row['cueX']<=row['pressX']<=lip+35 and row['airMs']>=row['delay']
                  and 0<row['airMs']<550 and row['frames']>10 and row['peak']>65
                  and (target or row['visible']), '连跳的按键、助跑、离地或提示未对上')
            check(row['result']==action['action']=='jump' and action['Grounded'] and action['Falling']
                  and action['result']=='landed' and action['from']==ids[start] and action['landedOn']==ids[finish]
                  and not action['ledgeAssist'] and not action.get('Hanging') and not action.get('Mantling')
                  and not action.get('passed') and not action.get('goalChecked')
                  and abs(row['airX']-action['takeoff'][0])<26 and abs(row['endX']-action['landing'][0])<25
                  and bound<action['landing'][0]<bound+300 and abs(action['landing'][1]-3050)<3
                  and abs(action['landing'][2]-350)<6 and abs(row['endZ']-440)<6, '未从指定台面直接跳到下一个台面')
        # 不允许在中台重开、换位、跳过或重置速度。用轨迹时间和位移复查已跨过的每一段。
        run = [s for s in report['samples'] if event['endedAt'] < s['at'] < onward['at']]
        check(len(run)>8 and run[0]['feet'][0]<3280 and run[-1]['feet'][0]>3670
              and all(not s['startSegment'] and s['pose']=='Grounded' and abs(s['feet'][1]-3050)<3
                      and s['geometry']==event['geometry'] and s['abilityVersion']==event['abilityVersion'] for s in run)
              and all(.005<b['at']-a['at']<.30 and
                      abs((b['feet'][0]-a['feet'][0])/(b['at']-a['at'])-375)<6 for a,b in zip(run,run[1:])),
              '两跳中间没有连续以跑步速度通过中台')
        track = [s for s in report['samples'] if event['at']-.75 <= s['at'] <= onward['endedAt']+.2]
        check(track and track[0]['feet'][0]<2600 and track[-1]['feet'][0]>4050
              and all(not s['startSegment'] and s['geometry']==event['geometry'] for s in track)
              and all(0<b['at']-a['at']<.3 and 0<=b['feet'][0]-a['feet'][0]<100
                      for a,b in zip(track,track[1:])), '连跳轨迹缺帧或跨过重跑点')
        z0 = event['takeoff'][2]
        trace = [[round(s['feet'][0],2),round(s['feet'][2]-z0,2)] for s in track]
        trials.append(dict(i=i, width=width, nextWidth=widths[i][1], geometry=event['geometry'],
                           trace=trace, takeoff=[round(a['takeoff'][0],2) for a in (event,onward)],
                           first=first, second=second, standingX=after['x'], samples=len(run),
                           between=round(onward['at']-event['endedAt'],4),
                           cueBeforeEdge=round(edge-second['cueX'],2),
                           firstInside=round(event['landing'][0]-2800-width,2),
                           nextInside=round(onward['landing'][0]-4050,2)))
    check(len(set(versions.values()))==5,'双跳过程丢失改形')
    return trials


def inspect_gap(log, cap, report, pair=False):
    command = re.search('LogInit: Command Line: (.*)', log)[1]
    flag_name = '-LLProbePair' if pair else '-LLProbeGap'
    check(all(flag in command for flag in ('-LLProbeKeys', flag_name, '-LiveLayoutDoubleLoop',
              '-LiveLayoutStudio', '-RenderOffscreen', '-ResX=1600', '-ResY=1000', '/Engine/Maps/Entry'))
          and '-LLStudioQA' not in command
          and (f't.MaxFPS {cap}' in command if cap else '-ExecCmds=t.MaxFPS' not in command)
          and re.search(r'LiveLayout opened Entry .* QA=0', log)
          and 'LiveLayout DoubleLoop startup draft=1 blocks=310 stops=27' in log
          and log.count('LiveLayout play ALS=1 count=310') == 1 and 'LLTIME FAIL' not in log
          and log.count('LLTIME PASS trials=18')==1 and 'LogExit: Exiting.' in log, '缺少正式编辑过程')
    check(re.findall(r'LLTIME pointer (\S+)', log)==['下一段']*4+['设为试跑起点'], '未从右环跳台段启动')
    edits = [(int(i), k, float(w)) for i,k,w in re.findall(r'LLGAP edit i=(\d+) key=(\w) width=([\d.]+)',log)]
    widths = [(int(i), float(w)) for i,w in re.findall(r'LLGAP width i=(\d+) cm=([\d.]+)', log)]
    sizes = [155+12.5*n for n in (0,1,2,3,4,3,2,1,0)]
    check(edits == [(2*i,'F' if i<=4 else 'Z',sizes[i]) for i in range(1,9)]
          and widths == [(i, sizes[i//2]) for i in range(18)], 'F / Z 顺序或重跑后两侧碰撞距离异常')
    check(log.count('现场已更新 · 退出后可采纳')==4 and log.count('已撤销上次现场修改')==4
          and log.count('回到起点，现场修改已保留')==25, '未从控制器完成八次改形或重试')
    actions = [json.loads(a) for a in re.findall(r'LiveLayout run (\{.*\})', log)]
    rows = list(map(parse, re.findall('LLTIME row (.+)', log)))
    resets = list(map(parse, re.findall('LLTIME after (.+)', log)))
    starts = re.findall(r'LLTIME ready trial=(\d+) at=([-\d.]+),([-\d.]+),([-\d.]+)', log)
    check(len(starts)==18 and all(int(n)==i and abs(float(x)-2250)<6 and abs(float(y)-3050)<6
          and abs(float(z)-440)<6 for i,(n,x,y,z) in enumerate(starts)), '现场改形后没有从同一位置出发')
    check(len(rows)==len(resets)==18 and len(actions)==(36 if pair else 18)
          and report['attempts']==actions and report.get('ended')
          and report.get('measured') and report.get('draft') and report.get('map')=='/Engine/Maps/Entry'
          and len({t['runner'] for t in rows})==len({a['abilityVersion'] for a in actions})==1
          and {a['class'] for a in actions}=={'/Script/LiveLayoutRuntime.LLPlayCharacter'},
          '动作报告、角色或控制器试跑数有误')
    # 共 25 次 T 重跑，八次是在调整完中台后。每次更新现场都会为原角色另起一段。
    heads = [s for s in report['samples'] if s['startSegment']]
    check(len(heads)==34 and all(s['pose']=='Grounded' and abs(s['feet'][1]-3050)<6 and
          abs(s['feet'][2]-350)<6 for s in heads)
          and sum(abs(s['feet'][0]-2250)<6 for s in heads)==26
          and sum(2375<=s['feet'][0]<2490 for s in heads)==8, '改形或重跑时出现轨迹串接')
    ids = {b['key']: b['parameters']['id'] for b in read(SAMPLE)['blocks']}
    if pair:
        return inspect_pair(log, report, rows, actions, resets, sizes, ids)
    versions = {}
    trials = []
    for i, (row,event,after) in enumerate(zip(rows,actions,resets)):
        width = sizes[i//2]
        start = 2800 + width
        assisted = i%2 == 1
        check(i == row['i'] == after['trial'] and row['target']==(0 if assisted else -1)
              and row['speed']==(375 if assisted else 600) and not row['climb'] and not event['effective']['bClimb']
              and event['effective']['bJump'] and event['effective']['bSprint'] and event['Falling']
              and not event.get('Hanging') and not event['ledgeAssist'] and not event.get('passed')
              and event['runner']=='ALS 4 · AnimMan' and event['from']==ids['roof.start'], '实际输入、能力或承载面不同')
        check(versions.setdefault(width,event['geometry']) == event['geometry'], '撤销后几何未复原')
        check(not after['auto'] and not event.get('goalChecked') and not event.get('Mantling')
              and abs(event['takeoff'][0]-row['airX'])<26 and abs(event['takeoff'][1]-3050)<3
              and row['frames']>1 and 0 < row['airMs'] < 650, '现场输入与起跳位置不符')
        if event['landedOn']:
            check(event.get('Grounded') and abs(row['endX']-event['landing'][0])<25
                  and abs(event['landing'][1]-3050)<3 and abs(after['z']-440)<6
                  and start<after['x']<3900-(width-155), '落点记录与改形后的位置不符')
        if assisted:
            check(row['delay']==row['wall']==0 and row['visible'] and row['result']=='jump' and row['peak']>65
                  and row['cueX']==row['pressX'] and 2650<row['pressX']<2800
                  and event['action']=='jump' and event['result']=='landed' and event['landedOn']==ids['roof.mid']
                  and start < event['landing'][0] < 3900 and abs(event['landing'][2]-350)<6 and after['grounded'],
                  '改形后按黄色提示未能跳过')
        else:
            check(row['delay']==-1 and not row['pressX'] and event['action']=='fall' and row['peak']<45,
                  '纯冲刺对照发生了跳跃')
            if row['result']=='edge':
                check(event['landedOn']==ids['roof.mid'] and event['result']=='landed' and start-35<row['endX']<start+100
                      and after['grounded'] and start+100<=after['x']<3900 and abs(after['z']-440)<6,
                      '边缘接触后未能在中台站稳')
            else:
                check(row['result']=='miss' and not event['landedOn'] and not event.get('Grounded')
                      and event['result']=='restart' and row['endZ']<=200
                      and not after['grounded'] and after['z']<200, '失足后未正确重跑')
        trials.append({**row,'width':width,'standingX':after['x'] if after['grounded'] else None,
                       'landingX':round(event['landing'][0],2) if event['landedOn'] else None,
                       'geometry':event['geometry']})
    check(len(set(versions.values()))==5, '多档改形未改变几何版本')
    return trials


def audit_gap(cap, meta, modules, count_errors, baseline=13, *, pair=False):
    path = PROOFS / ('Pair' if pair else 'Gap') / f'{cap}.log'
    stamp = read(path.with_suffix('.json'))
    report = path.with_suffix('.run.json')
    check(stamp['archive']==meta['archives']['Win64']['sha256'] and stamp['cap']==cap
          and stamp['modules']==modules and stamp['course']==sha(SAMPLE) and stamp['host']==sha(HOST)
          and stamp['sources']==source_hashes() and stamp['log']==sha(path) and stamp['report']==sha(report),
          '现场改形证据与发行包或测试宿主不符')
    log = path.read_text(encoding='utf-8-sig', errors='replace')
    errors = count_errors(log, f'间距 {cap}')
    check(errors<=baseline, '现场改形启动错误超过基线')
    rows = inspect_gap(log, cap, read(report), pair)
    if pair:
        print(f'PASS pair={cap} trials={len(rows)}', 'second jump min',min(t['nextInside'] for t in rows),flush=True)
    else:
        print(f'PASS gap={cap}', [(r['width'], r['result']) for r in rows[::2]], flush=True)
    return dict(stamp=stamp, trials=rows, baselineErrors=errors)


def audit_pair(cap, meta, modules, count_errors, baseline=13):
    return audit_gap(cap, meta, modules, count_errors, baseline, pair=True)


CAM_IMAGES = ('83-right.png','84-left.png','85-first.png')


def inspect_camera(log,cap,report):
    command=re.search('LogInit: Command Line: (.*)', log)[1]
    check(all(f in command for f in ('-LLProbeKeys','-LLProbeView','-LiveLayoutDoubleLoop',
          '-LiveLayoutStudio','-RenderOffscreen','-ResX=1600','-ResY=1000','/Engine/Maps/Entry'))
          and '-LLStudioQA' not in command and re.search(r'LiveLayout opened Entry .* QA=0',log)
          and (f't.MaxFPS {cap}' in command if cap else '-ExecCmds=t.MaxFPS' not in command)
          and 'LiveLayout DoubleLoop startup draft=1 blocks=310 stops=27' in log
          and 'LLTIME FAIL' not in log and log.count('LiveLayout play ALS=1 count=310')==1
          and log.count('LLTIME PASS trials=6')==1 and 'LogExit: Exiting.' in log,'缺少公开入口的镜头试验')
    actions=[json.loads(s) for s in re.findall(r'LiveLayout run (\{.*\})',log)]
    rows=list(map(parse,re.findall('LLTIME row (.+)',log)))
    check(len(actions)==len(rows)==6 and actions==report['attempts'] and report['measured']
          and report.get('ended') and report.get('recoveries')==2 and len({r['runner'] for r in rows})==1
          and [e['result'] for e in actions]==['landed','recovered','restart','recovered','restart','landed']
          and all(not e['effective']['bClimb'] and e['runner']=='ALS 4 · AnimMan' for e in actions)
          and [r['result'] for r in rows]==['jump','miss','miss','miss','miss','jump'],'镜头前后动作、角色或救回记录异常')
    phases={k:list(map(parse,re.findall('LLVIEW '+k+' (.+)',log))) for k in ('ready','cue','flight','fall','end')}
    check(all([r['i'] for r in entries]==([0,5] if k=='flight' else [1,2,3,4] if k=='fall' else list(range(6)))
              for k,entries in phases.items()),'镜头记录缺失')
    for key,entries in phases.items():
        for row in entries:
            i=row['i']
            first=i==(4 if key=='ready' else 3)
            left=i in ((3,5) if key=='ready' else (2,4))
            change=row['pitch']-row['control']
            check(not row['blocked'] and abs(row['yaw'])<.2 and abs(row['control']-phases['ready'][0]['control'])<.2,
                  '相机与角色之间存在墙面，或控制器朝向被改写')
            if first:
                check(abs(change)<.2 and abs(row['side'])<1 and row['arm']<35,'第一人称未保持眼高或朝向')
            elif key=='fall' or (key=='end' and i in (2,4)):
                check(row['playerZ']<150 and -87<row['pitch']<-50 and change<-35 and row['arm']>195,
                      '窄缝坠落时后墙将镜头推入角色背部')
            else:
                check(abs(change)<.2 and (row['side']<-20 if left else row['side']>20)
                      and row['arm']>210,'普通跳、换肩或回到安全点的视角异常')
    # 进入窄缝后连续观察到按 T 或救回，防止前墙结束、后墙仍在时镜头二次压缩。
    phases['descent']=list(map(parse,re.findall('LLVIEW descent (.+)',log)))
    for i in range(1,5):
        frames=[s for s in phases['descent'] if s['i']==i]
        check(len(frames)>=4 and frames[0]==phases['fall'][i-1] and frames[-1]['playerZ']<(-770 if i in (1,3) else -180)
              and all(a['playerZ']>b['playerZ'] for a,b in zip(frames,frames[1:])),
              '没有连续记录下落后半程')
        check(all(not s['blocked'] and abs(s['yaw'])<.2 and abs(s['control']-frames[0]['control'])<.2
                  and (abs(s['pitch']-s['control'])<.2 and s['arm']<35 if i==3 else
                       s['arm']>195 and (s['side']>17 if i==1 else s['side']<-17)) for s in frames),
              '下落途中镜头再次被压入后墙、换肩或偏转')
    return phases


def audit_camera(cap,meta,modules,count_errors,baseline=13):
    path=PROOFS/'View'/f'{cap}.log'
    stamp=read(path.with_suffix('.json'))
    report=path.with_suffix('.run.json')
    check(stamp['archive']==meta['archives']['Win64']['sha256'] and stamp['cap']==cap and stamp['modules']==modules
          and stamp['course']==sha(SAMPLE) and stamp['host']==sha(HOST) and stamp['sources']==source_hashes()
          and stamp['log']==sha(path) and stamp['report']==sha(report),'视角试验版本不一致')
    log=path.read_text(encoding='utf-8-sig',errors='replace')
    errors=count_errors(log,f'换肩 {cap}')
    check(errors<=baseline and set(stamp['screens'])==(set() if cap else set(CAM_IMAGES)),'视角启动基线或截图错误')
    for name,sig in stamp['screens'].items():
        image=path.parent/name
        check(sha(image)==sig and log.count(f'LLTIME capture {name} size=1600x1000')==1
              and struct.unpack('>II',image.read_bytes()[16:24])==(1600,1000),'视角试验截图错误')
    views=inspect_camera(log,cap,read(report))
    print(f'PASS views={cap}',[(r['pitch'],r['arm']) for r in views['fall']],flush=True)
    return dict(stamp=stamp,views=views,baselineErrors=errors)
