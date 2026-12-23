"""从成功的隔离 PIE 采样中提取帧间隔、实例引用和驻留纹理。只发布白名单指标。"""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT/'Docs/Validation/CityEditor/V4'
QA = Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213/Saved/StreetQA/StreetReview')
EXPECTED = ['Original', 'Upgraded', 'Original2', 'Upgraded2']
CASES = ['NightStill', 'NightMove', 'CabinetMove']


def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))


def distribution(samples):
    values = sorted(samples)
    p = lambda n: round(values[math.ceil(n*len(values))-1], 2)
    return dict(n=len(values), fps=round(1000*len(values)/sum(values), 2), median=p(.5),
                p95=p(.95), p99=p(.99), over33=sum(v>1000/30 for v in values))


def textures(folder):
    source = (folder/'Streaming.log').read_text(encoding='utf-8')
    match = re.search(r'Description : (NVIDIA [^\n]+)',source)
    assert match
    pool = re.search(r'Texture pool size now (\d+) MB',source)
    assert pool
    materials = read(REPORT/'Models/UE_check.json')['materials']
    names = {n for item in materials.values() for n in item['textures'].values()}
    assert len(names) == 43
    hist = []
    for phase,case,body in re.findall(r'LL59_TEX_START (\w+) (\w+)\s+(.*?)LL59_TEX_END \1 \2',source,re.S):
        frames = {}
        for line in body.splitlines():
            if ',/Game/AI_layout/StreetPropsV4/Textures/T_SP4_' not in line:
                continue
            x = line.rsplit(']',1)[-1].split(',')
            assert len(x) == 16 and x[9] in names and x[9] not in frames
            assert x[:2] == ['4096','4096'] and x[4] == x[5]
            assert x[10:13] == ['YES','NO','NO'] and int(x[14]) == 13
            assert x[7] == ('PF_BC5' if x[9].endswith('_N') else 'PF_BC7')
            frames[x[9]] = dict(size=int(x[4]), format=x[7], maxKiB=int(x[2]),
                                residentKiB=int(x[6]), users=int(x[13]), mips=int(x[14]))
        assert set(frames) == names
        hist.append(dict(phase=phase, case=case, count=len(frames),
                         fullMiB=round(sum(v['maxKiB'] for v in frames.values())/1024,2),
                         residentMiB=round(sum(v['residentKiB'] for v in frames.values())/1024,2),
                         sizes=Counter(v['size'] for v in frames.values()),textures=frames))
    assert [(i['phase'],i['case']) for i in hist] == [(p,c) for p in EXPECTED[1::2] for c in CASES[::2]]
    return match[1].strip(), int(pool[1]), hist


def summarize(folder):
    assert not (folder/'Error.txt').exists()
    restored = read(folder/'Recovery.json')
    assert restored['sha256Equal']
    loaded = read(folder/'Browser.json')
    assert list(loaded) == EXPECTED
    gpu,pool,tex = textures(folder)
    mesh = read(ROOT/'library/kits/rain_city/index.json')['assets']
    props = read(ROOT/'ArtSource/StreetPropsV4/meshes.json')
    mesh.update({v['assetPath']:v for v in props.values()})
    names = {c['id']:c['name'] for c in read(ROOT/'ArtSource/StreetPropsV4/manifest.json')['assets']}
    takes = []
    composition = {}
    repeat = {}
    size = set()
    engines = set()
    ref = set()
    for phase in EXPECTED:
        record = loaded[phase]
        assert record['receipts'] and not record['issues'] and record['lightCount'] == 63
        body = read(folder/(phase+'PIE.json'))
        assert not body['errors'] and body['shots'] == CASES and body['phase'] == phase
        engines.add(body['engine'])
        ref.add(tuple(sorted(body['reflection'].items())))
        state = phase.rstrip('2')
        counts = body['meshes']
        assert sum(counts.values()) == body['street'] and len(counts) == body['uniqueMeshes']
        by_asset = {k:n*mesh[k]['triangles'] for k,n in counts.items()}
        stats = {k:body[k] for k in ('street','collidable','uniqueMeshes','uniqueMaterials','materialSlots','lightCount')}
        stats.update(lod0=sum(by_asset.values()),uniqueTriangles=sum(mesh[k]['triangles'] for k in counts))
        if state in composition:
            assert stats == composition[state] and counts == repeat[state]
        composition[state] = stats
        repeat[state] = counts
        for run in body['results']:
            size.add(tuple(run['viewport']))
            assert run['warmup'] == 90 and len(run['samplesMs']) == run['frames'] == 360
            stats = distribution(run['samplesMs'])
            assert abs(stats['fps']-run['fps']) < .02 and abs(stats['p95']-run['p95Ms']) < .02
            takes.append(dict(phase=phase, state=state, name=run['case'], data=run['samplesMs'], stats=stats,
                              updates=run['reflectionUpdates'],warmup=run['warmup'],resets=run['resets'],pose=run['pose']))
    assert len(engines) == len(size) == len(ref) == 1 and len(takes) == 12
    by_case = {case:{s:distribution([v for a in takes if a['name']==case and a['state']==s for v in a['data']])
                     for s in composition} for case in CASES}
    old,new = repeat['Original'], repeat['Upgraded']
    common = set(old)&set(new)
    assert all(old[x] == new[x] for x in common)
    groups = []
    for key,item in props.items():
        path = item['assetPath']
        groups.append(dict(key=key,name=names.get(item['key'],'原信号灯支架'),uses=new[path],
                           triangles=item['triangles'],placed=item['triangles']*new[path]))
    groups.sort(key=lambda x:-x['placed'])
    assert sum(x['uses'] for x in groups) == 359
    assert sum(x['placed'] for x in groups) == composition['Upgraded']['lod0']-sum(mesh[k]['triangles']*new[k] for k in common)
    return dict(run=folder.name,gpu=gpu,engine=engines.pop(),viewport=size.pop(),reflection=dict(ref.pop()),
                budgetMB=pool,composition=composition,cases=by_case,takes=takes,
                textures=tex,meshes=groups,recovery=restored)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('batch')
    parser.add_argument('--publish',action='store_true',help='只在接受此批次时写入 Docs 交接页')
    args=parser.parse_args()
    assert __debug__ and re.fullmatch(r'\d{8}_\d{6}_\d{6}',args.batch)
    src=(QA/args.batch).resolve()
    assert src.parent==QA
    metrics=summarize(src)
    payload=json.dumps(metrics,ensure_ascii=False,separators=(',',':'))
    (src/'Performance.json').write_text(payload,encoding='utf8')
    if args.publish:
        dest=REPORT/'Performance'
        dest.mkdir(exist_ok=True)
        (dest/'Performance.json').write_text(payload,encoding='utf8')
        (dest/'measurements.js').write_text('window.measurements='+payload+';\n',encoding='utf8')
    print(metrics['composition'],metrics['cases'])
    print([(x['case'],x['residentMiB']) for x in metrics['textures']])


if __name__=='__main__':
    main()
