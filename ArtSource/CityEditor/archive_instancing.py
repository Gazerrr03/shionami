"""将已在隔离工程复核的 ISM 材质摘要登记到现行发布清单，保留上版哈希与 UE 检查证据。"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import tempfile

ROOT = Path(__file__).resolve().parents[2]
GALLERY = ROOT / 'Docs/Validation'
OLD = GALLERY / 'RainCrossing/Summary.json'
CURRENT = ROOT / 'Saved/RainArt/published.json'
ART = 'AI_layout/RainCrossing/'
MASTER = 'SenseiMaterials/Materials/M_BlendMaster.uasset'
SCOPE = {MASTER, *(ART+'Materials/'+name+'.uasset' for name in ('MI_Rain_Wall', 'M_Rain_Glazing', 'M_Rain_Lumina'))}


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(path):
    with path.open('rb') as src:
        return hashlib.file_digest(src, 'sha256').hexdigest()


def atomic(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as temp:
        temp.write(data)
    os.replace(temp.name,path)


def register(qa, run):
    assert qa.drive.upper() == 'E:' and qa.name.startswith('LL59_CityEditor_') and qa!=ROOT
    assert Path(run).name==run and run.startswith('CEPlay')
    saved = qa/'Saved'
    checks = saved/'CityEditor/Finishes'
    before, after, palette = (read(checks/(name+'.json')) for name in ('Before', 'After', 'Palette'))
    assert before['ok'] and after['ok'] and palette['ok'] and palette['roles']==13
    assert palette['engine']==before['engine']==after['engine'] and after['engine'].startswith('5.9.')
    assert palette['sha256']==digest(ROOT/'Content/Python/city_finishes.py')
    assert set(before['materials'])==set(after['materials'])==SCOPE
    live = saved/'LiveLayout/NewMap'
    restored = read(saved/'CityEditor'/run/'Restored.json')
    assert restored['ok'] and restored['parts']==restored['solids']==592 and not restored['preview']
    assert restored['instances']==restored['trial']==0
    for name in ('command','receipt','asset-material-result'):
        assert read(live/(name+'.json'))['requestId']==restored['requestId']
    def parts(file):
        rows = read(file)['components']
        index = {row['id']:row for row in rows}
        assert len(index)==len(rows)==592
        return index
    assert parts(live/'scene.json')==parts(ROOT/'Examples/RainCrossing.json')
    summary = read(OLD)
    assert digest(ROOT/'Examples/RainCrossing.json')==summary['recipeHash']
    files = {OLD: OLD.read_bytes()}
    published = read(CURRENT)['hashes'] if CURRENT.is_file() else {}
    if published:
        files[CURRENT]=CURRENT.read_bytes()
    evidence = dict(engine=after['engine'], recipeSHA256=summary['recipeHash'],requestId=restored['requestId'],
                    parts=restored['parts'], paletteRoles=palette['roles'], materials={})
    for rel, expected in sorted(summary['packageHashes'].items()):
        now = digest(ROOT/'Content'/rel)
        if rel not in SCOPE:
            assert now==expected, rel
            continue
        first, second = (rev['materials'][rel] for rev in (before,after))
        assert first['values']==second['values'] and not first['ism'] and second['ism'], rel
        assert now==second['sha256']==digest(qa/'Content'/rel) and expected in (first['sha256'],now)
        values = second['values']
        evidence['materials'][rel] = dict(previous=first['sha256'], current=now, baseMaterial=values['parent'],
            parameters=sum(len(v) for v in values['parameters'].values()), expressions=values['expressions'],
            parametersAndDependencies=hashlib.sha256(json.dumps(values,sort_keys=True).encode()).hexdigest(),
            usedWithInstancedStaticMeshes=second['ism'])
        for f in files:
            if f==CURRENT and rel==MASTER:
                continue
            if f==CURRENT:
                assert published[rel.removeprefix(ART)] in (now,first['sha256'])
            old_hash = first['sha256'].encode()
            assert files[f].count(old_hash)+files[f].count(now.encode())==1, rel
            files[f]=files[f].replace(old_hash,now.encode())
    assert set(evidence['materials'])==SCOPE
    atomic(GALLERY/'CityEditor/Instancing.json', (json.dumps(evidence,indent=2)+'\n').encode())
    for path, data in files.items():
        if data!=path.read_bytes():
            atomic(path,data)
    print('Verified', len(summary['packageHashes']), 'packages, registered',len(SCOPE),'ISM packages.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('qa',type=Path)
    parser.add_argument('run')
    opts=parser.parse_args()
    register(opts.qa.resolve(),opts.run)
