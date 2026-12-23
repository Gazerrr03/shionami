"""核对第五稿发行包、真实 UE 回归回执、跨宿主安装及证据，仅在全部一致时发布摘要。"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
import re
import statistics
import struct
import zipfile
import zlib

from verify_course import SAMPLE, inspect_tools, verify_courses

ROOT = Path(__file__).resolve().parents[2]
TEMP = ROOT / 'Saved/Temp'
PROOF = TEMP / 'LLProof'
QA = TEMP / 'LLStudioQA'
LOGS = QA / 'Saved/Logs'
RELEASE = ROOT / 'Distributions'
DEST = ROOT / 'Docs/Validation/LiveLayoutV5'
SUITES = (
    "Studio Model Draft Stash Restore DraftRun DraftRecover Session Reopen Readback "
    "Profile Prefs Advanced Route Terrain Tasks Assistant Journey Performance Publish Disable "
    "Interaction Workspace ReturnUE Course Branches CourseTools CoursePause CourseResume CourseReturn MCP Agent"
).split()
PAIRS = [("CoursePause", "CourseResume"), ("CourseResume", "CourseReturn"),
         ("Stash", "Restore"), ("DraftRun", "DraftRecover"), ("Session", "Reopen"),
         ("Reopen", "Readback"), ("Publish", "Disable")]
PICTURES = {
    "86-review": "CourseResume", "87-return-note": "CourseReturn", "88-review-wall": "CourseReturn",
    "01-editor": "Studio", "06-grip": "Studio", "06b-turn": "Studio", "08b-field": "Studio",
    "09-review": "Studio", "17-inner": "Advanced", "24-compare": "Publish", "25-native": "Publish",
    "26-landscape-field": "Terrain", "30-jump-arrival": "Journey", "31-draft-play": "DraftRun",
    "33-draft-review": "DraftRecover", "36-measures": "Interaction", "39-prompt": "Interaction",
    "40-loop": "Assistant", "41-stash": "Stash",
    "41-shell": "Workspace", "42-file": "Workspace", "44-course": "Workspace",
    "60-fort": "Course", "61-focus": "Course", "62-grip": "Branches",
    "63-leap": "Branches", "64-tunnel": "Branches", "65-arrival": "Course",
    "66-return": "Branches", "67-blocked": "CourseTools", "68-aperture": "CourseTools",
    "69-main-leap": "Course", "70-door": "Course", "71-low-return": "Branches",
    "72-catalog": "CourseTools", "73-lines": "CourseTools",
    "74-no-climb": "CourseTools", "75-no-jump": "CourseTools", "76-restored": "CourseTools",
    "77-approach": "CourseTools", "78-missing": "CourseTools", "79-jump-now": "CourseTools",
}


def require(valid, message):
    if not valid:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def check_archive():
    meta = load(RELEASE / 'LiveLayout.json')
    require(set(meta['archives']) == {'Win64', 'Source', 'Lite'}, '需要三种发行包')
    for mode, archive in meta['archives'].items():
        path = RELEASE / archive['file']
        require(path.parent == RELEASE and digest(path) == archive['sha256'] and
                path.stat().st_size == archive['bytes'], '压缩包不一致 ' + mode)
        excluded = {'Lite': ('Content/',), 'Source': ('Binaries/',), 'Win64': ()}[mode]
        intended = {'LiveLayout/' + f: h for f, h in meta['files'].items() if not f.startswith(excluded)}
        with zipfile.ZipFile(path) as pack:
            require(len(pack.namelist()) == len(intended) and set(pack.namelist()) == set(intended),
                    '压缩包存在缺件、重件或多余文件 ' + mode)
            for name, h in intended.items():
                require(hashlib.sha256(pack.read(name)).hexdigest() == h, '压缩内容不符 ' + name)
    for name, h in meta['files'].items():
        base = QA if name.startswith('Binaries/') else ROOT
        require(digest(base / 'Plugins/LiveLayout' / name) == h, '测试文件或工程源码与交付包不同 ' + name)
    modules = {Path(n).name: h for n, h in meta["files"].items() if n.endswith('.dll')}
    require(len(modules) == 3, '发行模块不全')
    return meta, modules


def errors(log, label):
    # 允许对照的只有引擎初始化前零帧的完整消息。相同短句出现在试玩中也必须失败。
    baseline = 0
    boot = True
    for line in log.splitlines():
        if 'LogEngine: Initializing Engine...' in line:
            boot = False
        if boot and re.fullmatch(r'\[\d{4}\.\d\d\.\d\d-\d\d\.\d\d\.\d\d:\d{3}\]\[\s*0\]LogAutomationTest: Error: Condition failed', line):
            baseline += 1
        elif any(key in line for key in (': Error:', 'LLQA FAIL', 'Fatal error:', 'Assertion failed:',
                                         'Ensure condition failed:', 'LL_TOOLS_QA FAIL')):
            raise ValueError(label + ' 日志含错误，请手动复查 ' + line[:165])
    require(not baseline or not boot, label+' 缺少引擎初始化标记，无法区分启动失败和试玩错误')
    return baseline


def startup_failures(log, name):
    """带测试名称的宿主日志。保留启动时每个测试名及其条件错误个数。"""
    failed = Counter()
    total = errors(log, name)
    current = None
    for line in log.partition('LogEngine: Initializing Engine...')[0].splitlines():
        if ']LogAutomationTest: ' not in line:
            continue
        message = line.split(']LogAutomationTest: ',1)[1]
        match = re.fullmatch(r'(.+): [^:]+ \([\d,.]+ms\)', message)
        if match:
            current = match[1]
        elif message == 'Error: Condition failed':
            require(current is not None, name+' 未采集到启动测试名称')
            failed[current] += 1
    require(current is not None, name+' 缺少带名称的引擎启动日志')
    require(sum(failed.values()) == total, name+' 启动测试名称与条件错误不符')
    return dict(sorted(failed.items()))


def compare_startup(baseline, host, startup, name):
    """要求同一宿主禁用、启用和打开示例三次启动逐项一致，不能靠总数相同掩盖新增失败。"""
    original = startup_failures(baseline, name)
    require(original == startup_failures(host, name) == startup_failures(startup, name),
            name+' 启动条件错误的测试名或发生次数改变')
    return original


def inspect_ui_steps(folder, name, stamp, log):
    """逐张核对同一窗口的操作过程。图集只放代表图，回执保留所有过程图的摘要。"""
    rows = re.findall(r'LLQA image=((?:return-)?\d\d-[a-z0-9-]+) size=(\d+)x(\d+) saved=(\d+)', log)
    if name == 'ReturnUE':
        expected = ['return-01-menu', 'return-02-native', 'return-03-protected', 'return-04-resumed']
        actual = [row[0] for row in rows]
    else:
        expected = list(range(41, 55) if name == 'Workspace' else range(34, 40))
        actual = [int(row[0][:2]) for row in rows]
    require(actual == expected, '界面过程图缺失或顺序有误 ' + name)
    start = datetime.fromisoformat(stamp['started']).timestamp()
    end = datetime.fromisoformat(stamp['ended']).timestamp() + 1
    size = (stamp['width'], stamp['height'])
    hashes = {}
    for label, w, h, ok in rows:
        path = folder / ('LLQA-' + label + '.png')
        require(ok == '1' and (int(w), int(h)) == size and path.is_file()
                and start <= path.stat().st_mtime <= end, '界面操作和截图不匹配 ' + label)
        png = path.read_bytes()
        require(png.startswith(b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR') and png.endswith(b'\0\0\0\0IEND\xaeB\x60\x82')
                and struct.unpack('>II', png[16:24]) == size, '界面截图尺寸或格式有误 ' + label)
        # 逐块检查，防止只复制了文件头，或中间的像素数据已损坏。
        offset = 8
        has_image = False
        while offset < len(png):
            require(offset + 12 <= len(png), '界面截图截断 ' + label)
            stop = offset + 8 + struct.unpack_from('>I', png, offset)[0]
            require(stop + 4 <= len(png) and zlib.crc32(memoryview(png)[offset+4:stop]) ==
                    struct.unpack_from('>I', png, stop)[0], '界面截图数据损坏 ' + label)
            has_image |= png[offset+4:offset+8] == b'IDAT' and stop > offset + 8
            offset = stop + 4
        require(has_image, '缺少界面截图像素 ' + label)
        hashes[path.name] = hashlib.sha256(png).hexdigest()
    require(len(set(hashes.values())) == len(expected), '不同操作重复使用了同一张截图 ' + name)
    return hashes


def verify_test(folder, name, modules, resolution=None):
    stamp = load(folder / (name + '.json'))
    path = folder / (name + '.log')
    require(stamp['suite'] == name and stamp['log'].lower() == digest(path), '测试记录不匹配 ' + name)
    require({k: v.lower() for k, v in stamp['modules'].items()} == modules, '测试 DLL 版本不符 ' + name)
    if resolution:
        require([stamp['width'], stamp['height']] == resolution, '界面分辨率不符')
    log = path.read_text(encoding='utf-8-sig', errors='replace')
    match = re.findall(r'LLQA PASS (.*)', log)
    require(len(match) == 1 and (name == 'Studio' and 'jump=' in match[0] or
                                   match[0].startswith('[' + name + ']')), '缺少实际通过回执 ' + name)
    require('LogExit: Exiting.' in log and '-LLSuite=' + name in log and
            '/Game/AI_layout/level/NewMap' in log, '未正常结束或地图不符 ' + name)
    token = re.search(r'-LLRunToken=([0-9a-f]{32})', log)
    require(token, '没有隔离运行编号 ' + name)
    loaded = 'Mounting Project plugin LiveLayout' in log
    require(loaded == (name != 'Disable'), '插件加载状态不符 ' + name)
    if name == 'Studio':
        field = 'LLQA field editing, undo, same pawn, restart PASS'
        controller = 'LLQA player controller W, aim, E, Z PASS'
        require(0 < log.find(field) < log.find(controller) < log.find('LLQA PASS '),
                '缺少现场撤销、重跑和控制器 W / 瞄准 / E / Z 的连续验证')
    if name == 'Course':
        require('-LiveLayoutDoubleLoop' in log and 'DoubleLoop startup draft=1 blocks=310 stops=27' in log,
                '未从专用启动入口打开独立示例')
    if name == 'Disable':
        require('-DisablePlugins=LiveLayout' in log, '未显式禁用插件')
    data = dict(result=match[0].strip(), plugin=loaded, baselineErrors=errors(log, name))
    data.update({k: stamp[k] for k in ('started', 'ended', 'width', 'height', 'log')})
    if name == 'ReturnUE':
        require(re.findall(r'LiveLayout returned to UE draft=(\d)', log) == list('11110')
                and log.count('暂存失败，已保留草案') == 1
                and log.count('已继续上次草案') == 4, '返回 UE、写入保护或草案恢复回执不完整')
    if resolution and name in ('Workspace', 'Interaction', 'ReturnUE'):
        data['steps'] = inspect_ui_steps(folder, name, stamp, log)
    return data, token.group(1)


def validate_tests(modules, names):
    tests, tokens = {}, {}
    for name in names:
        tests[name], tokens[name] = verify_test(PROOF, name, modules)
    for first, second in PAIRS:
        if first not in names or second not in names:
            continue
        require(tokens[first] == tokens[second] and tests[first]['ended'] <= tests[second]['started'],
                f'{first} 与 {second} 没有沿用同一组隔离记录')
    return tests


def check_art():
    folder = TEMP / 'LLPluginALS/Verify'
    art = load(folder / 'Saved/result.json')
    require(art['status'] == 'DONE' and not art['missing'], '角色资产未通过')
    packages = art['objects']
    require(len(packages) == 44 and len(art['inputs']) == 18, '角色数量不符')
    for key in packages:
        require(key.startswith('/LiveLayout/ALS4/'), '非独立角色资源')
        relative = 'Plugins/LiveLayout/Content/' + key.removeprefix('/LiveLayout/') + '.uasset'
        require(digest(folder / relative) == digest(ROOT / relative), '当前角色资产与独立加载版不同 ' + key)
    return dict(engine=art['engine'], count=len(packages), roots=len(art['inputs']),
                classes=dict(Counter(packages.values())), missing=art['missing'])


def compare_languages(logs, runs):
    """逐次读取引擎自带测试名。每对只改变插件启用状态及是否打开示例，保持语言和区域设置相同。"""
    expected = [(lang, locale, mode) for lang in ('en', 'zh-CN') for locale in ('en', 'zh-CN')
                for mode in ('Bootstrap', 'DoubleLoop')]
    require([(r['language'], r['locale'], r['mode']) for r in runs] == expected, '语言对照缺失或乱序')
    summary = []
    for row, (lang, locale, mode) in zip(runs, expected):
        path = logs / f'Culture-{lang}-{locale}-{mode}.log'
        require(digest(path) == row['log'].lower(), '语言对照日志发生变化 ' + path.name)
        text = path.read_text(encoding='utf-8-sig', errors='replace')
        shown = mode == 'DoubleLoop'
        require(f'Overriding language with command-line option ({lang}).' in text
                and f'Overriding locale with command-line option ({locale}).' in text
                and 'LogEngine: Initializing Engine...' in text and 'LogExit: Exiting.' in text
                and ('Mounting Project plugin LiveLayout' in text) == shown
                and ('-DisablePlugins=LiveLayout' in text) != shown
                and ('DoubleLoop startup draft=1 blocks=310 stops=27' in text) == shown,
                '未按要求切换语言、区域设置或插件 ' + path.name)
        by_name = startup_failures(text, path.name)
        statuses = dict(re.findall(r'\]LogAutomationTest: (F\w+): (成功|失败|Success|Fail) \([\d,.]+ms\)', text))
        for test in ('FStructuredLogFormatTest', 'FUnifiedErrorTest_CreateErrorMessage',
                     'FUnifiedErrorTest_CreateErrorMessageWithContext'):
            require(test in statuses and (statuses[test] in ('失败', 'Fail')) == (test in by_name),
                    '未实际执行引擎测试或结果不同 ' + path.name + ' ' + test)
        if not shown:
            summary.append(dict(language=lang, locale=locale, errors=by_name, disabled=digest(path)))
        else:
            require(by_name == summary[-1]['errors'], '启用插件后启动错误改变 ' + path.name)
            summary[-1]['example'] = digest(path)
            summary[-1]['exampleErrors'] = by_name
    return summary


def check_hosts(meta):
    results = {}
    for name, mode in [('LLBPQA', 'Win64'), ('LLCppQA', 'Win64'), ('LLLiteQA', 'Lite'), ('LLSourceQA', 'Source')]:
        logs = TEMP / name / 'Saved/Logs'
        report = load(logs / 'Portability.json')
        require(report.get('variant') == mode and report['host'] == name and report['status'] == 'PASS'
                and report['plugin'] == meta['archives'][mode]['sha256'], '宿主报告或版本不符 ' + name)
        require(report['gameBuild'] == (name in ('LLCppQA', 'LLSourceQA')) and
                report['assetPack'] == (mode != 'Lite'), '游戏构建或角色状态不同 ' + name)
        host = (logs / 'Host.log').read_text(encoding='utf-8-sig', errors='replace')
        baseline = (logs / 'Bootstrap.log').read_text(encoding='utf-8-sig', errors='replace')
        require(report['bootstrapLog'].lower() == digest(logs/'Bootstrap.log')
                and report['hostLog'].lower() == digest(logs/'Host.log'), '外部宿主日志发生变化 ' + name)
        require('Mounting Project plugin LiveLayout' not in baseline and
                'Mounting Project plugin LiveLayout' in host and
                'cycles=2 pluginALS=' + str(int(mode != 'Lite')) in host, '未验证两轮插件与角色 ' + name)
        ordinary = re.findall(r'LLQA ordinary play (.*)', host)
        require(len(ordinary) == 2 and ordinary[0] == ordinary[1], '前后宿主普通播放不同 ' + name)
        require(all(s in host for s in report['actual']), '宿主文件陈旧 ' + name)
        if report['gameBuild']:
            for kind, suffix in [('Game', ''), ('Editor', 'Editor')]:
                target = 'LLCppQA' + suffix
                build_log = (logs / (target + '-Build.log')).read_text(encoding='utf-8-sig', errors='replace')
                receipt = load(TEMP / name / 'Binaries/Win64' / (target + '.target'))
                require(not re.search(r': (?:fatal )?error(?: [A-Z]+[0-9]+)?:', build_log, re.I)
                        and re.search(r'^Result: (Succeeded|UpToDate)', build_log, re.M) and
                        receipt['TargetType'] == kind and receipt['TargetName'] == target and
                        receipt['Configuration'] == 'Development' and receipt['Platform'] == 'Win64' and
                        str(receipt['Version']['Changelist']) == str(meta['build']) and
                        'LiveLayout' in receipt['BuildPlugins'], '构建回执不完整 ' + name + ' ' + kind)
        proof = report['example']
        startup = (logs / 'DoubleLoop.log').read_text(encoding='utf-8-sig', errors='replace')
        require(all(proof[k] is True for k in ('settingsUnchanged','draftsUnchanged','emptyHost')) and
                proof['log'].lower() == digest(logs / 'DoubleLoop.log') and proof['sample'].lower() == digest(SAMPLE) and
                '/Engine/Maps/Entry' in startup and '-LiveLayoutStudio' in startup and '-LiveLayoutDoubleLoop' in startup
                and '-LLStudioQA' not in startup and '-LLPortability' not in startup and '-Seconds=6' in startup
                and '-testexit=' not in startup.lower()
                and re.search(r'LogTemp: Display: LiveLayout opened [^\n]+ QA=0$', startup, re.M)
                and startup.count('LogTemp: Display: LiveLayout DoubleLoop startup draft=1 blocks=310 stops=27') == 1
                and startup.index('LogTemp: Display: LiveLayout DoubleLoop startup') <
                    startup.find('FPlatformMisc::RequestExit(0, FEngineLoop::Tick.Benchmarking)') < startup.rfind('LogExit: Exiting.')
                and errors(startup, name) <= errors(baseline, name),
                '宿主普通模式打开双环高堡失败 ' + name)
        results[name] = dict(variant=mode, example=proof, sha256=report['plugin'], game=report['gameBuild'], cycles=2,
                             startupFailures=compare_startup(baseline, host, startup, name),
                             bootstrapLog=report['bootstrapLog'].lower(), hostLog=report['hostLog'].lower(),
                             languageMatrix=compare_languages(logs, report['languageMatrix']) if 'languageMatrix' in report else [],
                             ordinary=ordinary[0], preflightErrors=errors(baseline, name),
                             hostErrors=errors(host, name), configSHA256=report['settings'].split())
    return results


def check_tools(modules):
    pair = {}
    for name in ('LLToolsQA', 'LLToolsPeerQA'):
        base = TEMP / name
        for dll, h in modules.items():
            require(digest(base / 'Plugins/LiveLayout/Binaries/Win64' / dll) == h, '双宿主版本不符 ' + name)
        log = (base / 'Saved/Logs/Tools.log').read_text(encoding='utf-8-sig', errors='replace')
        report = load(base / 'Saved/Logs/ToolsetReport.json')
        require('LL_TOOLS_QA PASS' in log and report['status'] == 'PASS' and report['paired']
                and len(report['checks']) >= 20 and len(report['access']) == 17, '双实例工具验收不全 ' + name)
        pair[name] = {k: report[k] for k in ('paired', 'checks', 'access', 'transport', 'toolset')}
        pair[name]['baselineErrors'] = errors(log, name)
    data = load(LOGS / 'McpReport.json')
    require(data['status'] == 'PASS' and data['motion']['result'] == 'landed' and
            len(data['checks']) >= 31 and len(data['found']) >= 15, 'Unreal MCP 实机联合验证记录不全')
    return dict(tools=pair, mcp={k: data[k] for k in ('found', 'motion', 'checks', 'status')})


def route():
    log = (PROOF / 'Route.log').read_text(encoding='utf-8-sig', errors='replace')
    raw = [json.loads(v) for v in re.findall(r'LiveLayout run (\{[^\r\n]*\})', log)]
    trials = [v for v in raw if v.get('action') == 'jump']
    require(len(trials) == 3 and all(v.get("goalChecked") for v in trials), "试跳未按指定落点核对")
    require([v.get('passed') for v in trials] == [True, False, True], '同一段不能复现成功、失败、成功')
    for key in ('from', 'target', 'abilityVersion', 'class'):
        require(len({v[key] for v in trials}) == 1, '对照中更换了目标或角色配置 ' + key)
    require(trials[0]['geometry'] != trials[1]['geometry'], '现场拉大间距后几何版本应当改变')
    return [dict(gapCm=gap, takeoff=v['takeoff'], landing=v['landing'], peak=v['apexZ'],
                 runner=v['runner'], abilityVersion=v['abilityVersion'], result=v['result'], passed=v['passed'])
            for gap, v in zip([160, 600, 160], trials)]


def screenshots(tests, extra, course_ui, workspace):
    paths = {}
    for name, suite in PICTURES.items():
        source = PROOF / "Routes" / suite if suite in ("Course", "Branches", "CourseTools") else LOGS
        paths[name] = (source / ('LLQA-' + name + '.png'), tests[suite])
    for width, ui in extra.items():
        paths['UI-' + width] = (PROOF / ('UI' + width) / 'LLQA-36-measures.png', ui)
    for width, ui in workspace.items():
        paths['Desk-' + width] = (PROOF / ('UI' + width) / 'LLQA-47-resize.png', ui)
    for width, ui in course_ui.items():
        if width == "1600":
            continue
        for view in ("60-fort", "68-aperture", "73-lines", "75-no-jump", "79-jump-now"):
            paths["Course-" + width + "-" + view] = (PROOF / ('UI' + width) / ("LLQA-" + view + ".png"), ui)
    out = {}
    for label, (path, stamp) in paths.items():
        require(datetime.fromisoformat(stamp['started']).timestamp() <= path.stat().st_mtime <=
                datetime.fromisoformat(stamp['ended']).timestamp() + 1, '过期的截图 ' + label)
        with path.open('rb') as f:
            header = f.read(24)
        require(header[:8] == b'\x89PNG\r\n\x1a\n' and
                struct.unpack('>II', header[16:]) == (stamp['width'], stamp['height']), '截图尺寸不符 ' + label)
        out[label + '.png'] = path
    return out


def label_comparisons(course_ui):
    """旧图按原始清单核对，新图以对应的 Slate 实测点击点为中心。没有旧档时省略对照区。"""
    history = DEST / 'Trials/history.json'
    if not history.is_file():
        return []
    records = {row['width']: row for row in load(history).get('screenTrials', [])}
    examples = []
    # 旧版左上角遮挡、起点标签和右环入口。超宽屏旧图中 05 已在视口外，用 02 下方为参照。
    for width, marker, center, span in [(960, 21, [395, 202], 232), (1280, 2, [465, 488], 220),
                                         (3440, 5, [1320, 1285], 408)]:
        if width not in records or str(width) not in course_ui:
            continue
        old, current = records[width], course_ui[str(width)]
        name = f'window-{width}-before.png'
        file = history.parent / name
        require(old['height'] == current['height'] and old['captures'][name] == digest(file)
                and struct.unpack('>II', file.read_bytes()[16:24]) == (width, old['height']),
                '旧版窗口对照图与试跑记录不符 ' + name)
        points = current['editing']['markerPixels']
        x, y = points[str(marker)]
        require(0 < x < width and 0 < y < current['height'], '实测点击超出窗口 ' + name)
        examples.append(dict(width=width, height=old['height'], marker=marker, old='Trials/' + name,
                             sha=old['captures'][name], center=center, span=span,
                             click=[x,y], current=f'Course-{width}-60-fort.png'))
    return examples


def emit(path, content):
    require(path.resolve() == path, '禁止向链接写入')
    tmp = path.with_name(path.name + '.part')
    require(tmp.resolve() == tmp, '临时目标为链接')
    tmp.write_bytes(content)
    tmp.replace(path)


def course_frames(log, visits):
    """按相邻路点间的引擎帧号和世界时间估算帧率，跨线重开、极短区间不参与。"""
    pairs = re.findall(r'\[\s*(\d+)\]LogTemp: Display: LLQA course hit path=(\d+) point=(\d+)/\d+ action=(\w+) t=([0-9.]+) ', log)
    require(len(pairs) == len(visits), '实走日志路点数量不符')
    paths = list(dict.fromkeys(hit["path"] for hit in visits))
    rates = []
    for index, ((frame, path, point, action, when), mark) in enumerate(zip(pairs, visits)):
        require((paths[int(path)], int(point)-1, action) == (mark['path'], mark['point'], mark['action'])
                and abs(float(when)-mark['seconds']) <= .006, '实走日志和轨迹的路点或时间不同')
        if not index or path != pairs[index-1][1]:
            continue
        seconds = mark['seconds'] - visits[index-1]['seconds']
        if 1. <= seconds < 10.:
            # UE 日志的三位帧号在 999 之后归零。限帧用例最长的计数段不足一轮。
            frames = (int(frame)-int(pairs[index-1][0])) % 1000
            rates.append(frames / seconds)
    require(len(rates) >= 40, '可比较路段不足')
    return dict(median=round(statistics.median(rates), 2), sections=len(rates))


def verify_frame_rates(modules, reference, baseline):
    """按同一模板、模块和窗口大小对照，不把开发时的其他版本混入当前结果。"""
    records, tokens = [], set()
    for cap in (0, 30, 45):
        folder = PROOF / 'FrameCap' / str(cap) if cap else PROOF
        result = verify_courses(folder)
        require(result['sample'] == reference['sample'], '帧率实验模板不一致')
        rec = dict(cap=cap, runs={}, routes=[], editing=result['editing'], clearance=result['headroom'])
        for suite in ('Course', 'Branches', 'CourseTools'):
            stamp = load(folder / (suite + '.json'))
            test, token = verify_test(folder, suite, modules, [1600, 1000])
            require(token not in tokens and test['baselineErrors'] <= baseline, '重复或异常的帧率实验')
            tokens.add(token)
            log = (folder / (suite + '.log')).read_text(encoding='utf-8-sig')
            require(stamp.get('maxFps', 0) == cap and
                    (f't.MaxFPS = "{cap}"' in log if cap else 't.MaxFPS ' not in log),
                    '进程参数缺少限帧设置')
            rec['runs'][suite] = dict(started=test['started'], ended=test['ended'], log=test['log'])
            if suite == 'CourseTools':
                continue
            trace = load(folder / 'Routes' / suite / (suite + '-trace.json'))
            measured = course_frames(log, trace['visits'])
            if cap:
                require(abs(measured['median']-cap) <= 2, '路段实际帧率与测试上限不符')
            rec['runs'][suite].update(measured, trace=result['traces'][suite])
        for a, b in zip(reference['routes'], result['routes'], strict=True):
            require(all(a[k] == b[k] for k in ('name', 'marks', 'jumps', 'climbs', 'drops')), '路段或动作数变化')
            require(abs(a['moving']-b['moving']) < 3 and abs(a['meters']-b['meters']) < 3, '同一路线的用时或里程波动过大')
            rec['routes'].append({k: v for k, v in b.items() if k != 'sectors'})
        records.append(rec)
    return records


def check_recovery_geometry(sample, body, changes, gate, middle, partial):
    """复核每件几何，而不是只看剩余数量。读写两次四元数后允许极小舍入差异。"""
    defaults = dict(bDoor=False, bRamp=False, modifiers=[], bProtected=False, cells=0, elevation=[])
    for item in sample['blocks']:
        key = item['parameters']['id']
        expected = {**defaults, **item['parameters']}
        expected['bDoor'] = False  # 此处唯一的原门墙在进入试跑前已封闭。
        if key == middle and partial:
            expected['height'] = 425
        actual = body[key]
        require(all(actual['parameters'].get(n) == val for n,val in expected.items())
                and len(item['transform']) == len(actual['transform'])
                and all(abs(x-y)<1e-8 for x,y in zip(item['transform'], actual['transform'])),
                '非预期白盒变化 ' + item['name'])
    for k, e in changes.items():
        delta = {'bDoor':True} if k==gate else {'height':425}
        expect = dict(e['before'], parameters={**e['before']['parameters'], **delta})
        require(e['after']==expect, '分组里夹带了其他白盒操作')


def check_course_recovery():
    """核对三个进程退出时的磁盘文件。未复核、仅采纳中台、全部处理分别留档。"""
    sample = load(SAMPLE)
    rows = {item['key']: item['parameters'] for item in sample['blocks']}
    gate, middle = (rows[key]['id'] for key in ('switch.door', 'roof.mid'))
    all_ids = {item['id'] for item in rows.values()}
    records, logs, stamps = [], [], []
    for name in ('CoursePause', 'CourseResume', 'CourseReturn'):
        stamp = load(PROOF / (name + '.json'))
        path = PROOF / 'Review' / (name + '.json')
        require(stamp['reviewHash'].lower() == digest(path) and stamp['course'].lower() == digest(SAMPLE) and
                datetime.fromisoformat(stamp['started']).timestamp() <= path.stat().st_mtime <=
                datetime.fromisoformat(stamp['ended']).timestamp()+1, '退出时的恢复文件或模板不同 ' + name)
        stamps.append(stamp)
        records.append(load(path))
        logs.append((PROOF / (name+'.log')).read_text(encoding='utf-8-sig'))
    require(len(set(s['reviewId'] for s in stamps)) == 1 and re.fullmatch('[A-F0-9]{32}',stamps[0]['reviewId']),
            '中途更换了会话')
    first, partial, final = records
    require(first['identity'] == partial['identity'] and first['pid'] != partial['pid'] and
            first['revision'] < partial['revision'] and final['resolved'] and final.get('closedAt') and
            'draft' not in final and 'edits' not in final, '没有跨进程继续同一轮复核')
    require('LLQA review live capture updated=1' in logs[0] and 'LLQA review unprocessed groups=2 ' in logs[0]
            and 'LLQA review recovered groups=2 mid=400 ' in logs[1] and 'LLQA review recovered groups=1 mid=425 ' in logs[2]
            and all('stop=27 notes=2 active=2 guide=0 route=1 gate='+gate in log for log in logs), '场内或复核回执缺失')
    require('LLQA review describes middle +25 no related K' in logs[1] and
            'LLQA review describes doorway K02' in logs[2], '复核未标出高度、开门或关联的卡点')
    require('draftNotes' in first and 'draftNotes' in partial and first['draftNotes'] == partial['draftNotes'] and first['spawn'] == partial['spawn']
            and first['look'] == partial['look'], '分组复核改变了卡点、起点或朝向')
    notes = first['draftNotes']
    require(notes['doubleLoopStop']==26 and notes['doubleLoopRoute']=='中庭与高桥' and
            not notes['doubleLoopGuide'] and notes['activeProblem']==1 and notes['showProblems'] and
            len(notes['problems'])==2, '指引、分段或当前卡点不符')
    feet, hit = notes['problems']
    require('block' not in feet and feet['hit'] == feet['feet'] and abs(feet['feet']['x']-19600) < 5
            and hit['block']==gate and hit['name']==sample['stops'][26]['name']
            and abs(hit['feet']['x']-20066) < 5 and abs(hit['hit']['x']-20100) < 1 and
            hit['geometry']==feet['geometry'] and hit['abilityVersion']==feet['abilityVersion']
            and hit['time']>feet['time'] and feet['pose']==hit['pose']=='Grounded', '卡点未绑定原脚下或同一面墙')
    previous = None
    for i, record in enumerate((first,partial)):
        body = {r['parameters']['id']:r for r in record['draft']}
        changes = {r['before']['parameters']['id']:r for r in record['edits']}
        keys = {gate} if i else {gate, middle}
        require(record['schema']==2 and record['marked'] and not record['resolved'] and len(record['draft'])==310
                and set(body)==all_ids and set(changes)==keys and len(record['edits'])==len(keys)
                and len({v['group'] for v in changes.values()})==len(keys), '丢件、改动分组或恢复版本不符')
        require(not body[gate]['parameters']['bDoor'] and body[middle]['parameters']['height']==(425 if i else 400)
                and changes[gate]['after']['parameters']['bDoor'] and
                all(e['before'] == body[k] and e['after']['parameters']['id']==k for k,e in changes.items()),
                '现场改动过早写入或更换了白盒')
        check_recovery_geometry(sample, body, changes, gate, middle, i)
        if i:
            require(changes[gate]==pending_gate,'剩余门墙的分组、基线或现场值改变')
            require({k for k in all_ids if body[k]!=previous[k]}=={middle} and body[middle]==accepted,
                    '仅采纳中台时影响到别的白盒')
        else:
            pending_gate = changes[gate]
            previous, accepted = body, changes[middle]['after']
    replay = re.search(r'LLQA review replay cleared x=([\d.]+)', logs[2])
    require(replay and 20580 <= float(replay[1]) < 20650, '采纳后没有实际穿过门洞')
    return dict(stop=27, route=notes['doubleLoopRoute'], guide=notes['doubleLoopGuide'], notes=notes['problems'],
                active=2, pending=[2,1,0], clearedX=float(replay[1]), digest=[s['reviewHash'].lower() for s in stamps])


def check_performance(stamp):
    """首轮扩充场景与后续复用单独解释。逐轮核对数据和分位数，防止沿用旧包的耗时。"""
    path = LOGS / 'Performance.json'
    log = (PROOF / 'Performance.log').read_text(encoding='utf-8-sig')
    require(datetime.fromisoformat(stamp['started']).timestamp() <= path.stat().st_mtime <=
            datetime.fromisoformat(stamp['ended']).timestamp() + 1 and stamp['log'].lower() == digest(PROOF / 'Performance.log'),
            '性能样本时间或日志与本轮不符')
    require([stamp['width'], stamp['height']] == [1440, 900], '性能场景画幅不一致')
    rounds = re.findall(r'LLQA timing iter=(\d+) total=(\d+) elapsed=', log)
    require(rounds == [(str(k), '12' if k < 8 else '512') for k in range(16)], '性能试跑数量、顺序或体量不一致')
    performance = load(path)
    metrics = ('open_to_edit prepare quick_preview quick_first drag_frame drag_input release_to_collision '
               'pie_grounded field_switch field_first_frame field_edit return accept end_to_apply').split()
    require(set(performance) == {f'{count}.{key}_ms' for count in (12, 512) for key in metrics}, '耗时项目不完整')
    for key, row in performance.items():
        values = row['samplesMs']
        n = 192 if '.drag_' in key else 8
        require(n == row['n'] == len(values) and all(math.isfinite(v) and v >= 0 for v in values), '耗时样本不完整 ' + key)
        require(math.isclose(statistics.median(values), row['p50'], abs_tol=.000001)
                and math.isclose(sorted(values)[math.ceil(n*.95)-1], row['p95'], abs_tol=.000001), '性能分位数有误 ' + key)
    return performance


def validate(partial=False, publish=False, frame_rates=False, extended_ui=False, input_timing=False):
    require(ROOT.drive.lower() == 'e:' and (ROOT / 'LiveLayout59.uproject').is_file(), '仅供本工程验收使用')
    meta, modules = check_archive()
    art = check_art()
    print('Archive & ALS PASS', meta['version'], art['count'])
    if partial:
        for name in SUITES:
            if not (PROOF / (name + '.json')).exists():
                print(name + ' ...')
                continue
            try:
                verify_test(PROOF, name, modules)
            except ValueError as exc:
                print(str(exc))
            else:
                print(name + ' OK')
        return
    tests = validate_tests(modules, SUITES)
    extra = ([1098, 640], [1100, 640], [2560, 1440], [3440, 1440]) if extended_ui else ()
    ui = {}
    for size in ([960, 600], [1280, 720], [1440, 900], [1920, 1080], *extra):
        w = str(size[0])
        ui[w], _ = verify_test(PROOF / ('UI' + w), 'Interaction', modules, size)
    workspace = {}
    return_ui = {}
    for size in ([960, 600], [1600, 1000], *extra):
        w = str(size[0])
        workspace[w], _ = verify_test(PROOF / ('UI' + w), 'Workspace', modules, size)
        if size in ([960, 600], [1600, 1000]):
            return_ui[w], _ = verify_test(PROOF / ('UI' + w), 'ReturnUE', modules, size)
    courses = verify_courses()
    courses['review'] = check_course_recovery()
    course_ui = {}
    extra_course = ([1280, 720], [1920, 1080], [3440, 1440]) if extended_ui else ()
    for size in ([960, 600], [1600, 1000], *extra_course):
        w = str(size[0])
        folder = PROOF / ('UI' + w)
        course_ui[w], _ = verify_test(folder, 'CourseTools', modules, size)
        stamp = load(folder / 'CourseTools.json')
        course_ui[w]["editing"] = inspect_tools((folder / "CourseTools.log").read_text(encoding="utf-8-sig"), load(SAMPLE))
        require(stamp['course'].lower() == courses['sample'] and stamp['maxFps'] == 0
                and len(stamp['screens']) == 12, '多分辨率关卡模板、启动参数或截图有差异 ' + w)
        for file, expected in stamp["screens"].items():
            require(Path(file).name == file and digest(folder / file) == expected.lower(), '关卡截图摘要有差异 ' + file)
    offline = (PROOF / 'Offline.log').read_text(encoding='utf-8-sig')
    offline = json.loads(offline[offline.index('{'):])
    require(offline['status'] == 'PASS', '离线检查未通过')
    performance = check_performance(tests['Performance'])
    panels = screenshots(tests, ui, course_ui, workspace)
    hosts = check_hosts(meta)
    baseline = hosts['LLBPQA']['preflightErrors']
    require(all(row['hostErrors'] <= row['preflightErrors'] for row in hosts.values()) and
            all(test['baselineErrors'] <= baseline for test in (*tests.values(), *ui.values(), *workspace.values(), *return_ui.values(), *course_ui.values())),
            '启动时的条件错误数量超过禁用插件的宿主基线')
    if frame_rates:
        courses['frameRates'] = verify_frame_rates(modules, courses, baseline)
    if input_timing:
        import timing_proof as timing
        courses['timing'] = [timing.audit(cap, meta, modules, errors, baseline) for cap in timing.CAPS]
        courses['gapEdit'] = [timing.audit_gap(cap, meta, modules, errors, baseline) for cap in timing.CAPS]
        courses['jumpPair'] = [timing.audit_pair(cap, meta, modules, errors, baseline) for cap in timing.CAPS]
        courses['fallCamera'] = [timing.audit_camera(cap, meta, modules, errors, baseline) for cap in timing.CAPS]
        for name in timing.CAM_IMAGES:
            panels[name] = timing.PROOFS / 'View' / name
        for name in timing.PICTURES:
            panels[name] = timing.PROOFS / name
    payload = dict(version=meta['version'], engine=meta['engine'], build=meta['build'], platform='Win64 DX11',
                   level='/Game/AI_layout/level/NewMap', modules=modules, archives=meta['archives'], tests=tests,
                   UI=ui, workspace=workspace, returnUE=return_ui, course=courses, courseUI=course_ui,
                   labelChecks=label_comparisons(course_ui), ALS=art, hosts=hosts, integration=check_tools(modules),
                   performance=performance, offline=offline, route=route(), screenshots={k: digest(p) for k, p in panels.items()})
    print('PASS', len(tests), 'suites,', len(ui), 'UI sizes,', len(payload['hosts']), 'hosts, two registry peers')
    if publish:
        require(DEST.resolve() == DEST, '请检查报告输出路径')
        DEST.mkdir(exist_ok=True, parents=True)
        for name, path in panels.items():
            emit(DEST / name, path.read_bytes())
        from course_report import make_replay
        emit(DEST / 'course.html', make_replay(courses))
        if input_timing:
            emit(DEST / 'fall-camera.json', (json.dumps(courses['fallCamera'], indent=2, ensure_ascii=False) + '\n').encode('utf8'))
            emit(DEST / 'jump-pair.json', (json.dumps(courses['jumpPair'], indent=2, ensure_ascii=False) + '\n').encode('utf8'))
            emit(DEST / 'gap-edit.json', (json.dumps(courses['gapEdit'], indent=2, ensure_ascii=False) + '\n').encode('utf8'))
            emit(DEST / 'input-timing.json', (json.dumps(courses['timing'], indent=2, ensure_ascii=False) + '\n').encode('utf8'))
        for suite in courses['traces']:
            trace = PROOF / 'Routes' / suite / (suite + '-trace.json')
            emit(DEST / trace.name, trace.read_bytes())
        for run in courses.get('frameRates', []):
            if not run['cap']:
                continue
            for suite in ('Course', 'Branches'):
                trace = PROOF / 'FrameCap' / str(run['cap']) / 'Routes' / suite / (suite + '-trace.json')
                emit(DEST / (str(run['cap']) + 'fps-' + trace.name), trace.read_bytes())
        emit(DEST / 'results.json', (json.dumps(payload, indent=2, ensure_ascii=False) + '\n').encode('utf8'))
        # 本地文件直接打开，数据与图片都在项目内。页面不依赖外部网络或本机服务器。
        template = Path(__file__).with_name('studio_report.html').read_text(encoding='utf8')
        embedded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
        require(template.count('__LL_DATA__') == 1, '页面数据位置无效')
        emit(DEST / 'index.html', template.replace('__LL_DATA__', embedded).encode('utf8'))
        print(DEST / 'index.html')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument('--partial', action='store_true', help='检查已完成的单项，不签发最终结果')
    choice.add_argument('--publish', action='store_true', help='验收全部通过后更新可分享的摘要和原始截图')
    parser.add_argument('--frame-rates', action='store_true', help='一并验证分开运行的 30 和 45 帧白盒实验')
    parser.add_argument('--extended-ui', action='store_true', help='同时验收标题栏切换宽度、2K 和超宽屏')
    parser.add_argument('--input-timing', action='store_true', help='同时验收独立输入宿主中的延时、失足、救回与现场改形')
    args = parser.parse_args()
    if args.partial and (args.frame_rates or args.extended_ui or args.input_timing):
        parser.error('帧率、按键延时与附加尺寸检查需要完整验收')
    validate(args.partial, args.publish, args.frame_rates, args.extended_ui, args.input_timing)
