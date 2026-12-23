"""仅在独立 ExportQA 进行 LOD0 与按屏幕尺寸选级的同机位对照。默认不替换资产。"""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

import verify_street_v4 as runbook
import verify_street_v4_runner as runner

KIT = Path('Content/AI_layout/StreetPropsV4/Meshes')
TRIAL = Path('ArtSource/StreetPropsV4/LOD')


def sha(file):
    with file.open('rb') as h:
        return hashlib.file_digest(h,'sha256').hexdigest()


def stage_meshes(project,qa,out,enabled):
    assert project == runbook.PROJECT and qa == runbook.QA
    assert out.resolve().is_relative_to(runbook.OUTPUT)
    if not enabled:
        return
    catalog = runbook.read(project/'ArtSource/StreetPropsV4/meshes.json')
    candidates = project/TRIAL
    assert candidates.resolve() == candidates and candidates.is_dir()
    allowed = {f'SM_SP4_{k}.uasset' for k in catalog}
    index=runbook.read(candidates/'reviewed.json')['assets']
    entries={a['file']:a for a in index.values()}
    assert len(entries)==8 and set(entries)<=allowed
    assert 'SM_SP4_UtilityLid.uasset' not in entries
    with zipfile.ZipFile(candidates/'Reviewed.zip') as archive:
        assert sorted(archive.namelist())==sorted(entries)
        sources={name:archive.read(name) for name in entries}
    manifest = {}
    baseline = out/'MeshBackup'
    baseline.mkdir()
    for name,blob in sources.items():
        old = project/KIT/name
        dest = qa/KIT/name
        assert old.resolve()==old and dest.resolve()==dest and not dest.samefile(old)
        assert sha(dest)==sha(old) and sha(old) in (entries[name]['SHA256'],entries[name]['priorSHA'])
        assert hashlib.sha256(blob).hexdigest()==entries[name]['SHA256']
        backup = baseline/name
        shutil.copy2(dest,backup)
        assert sha(backup) == sha(old)
        manifest[name] = {'before':sha(old),'candidate':entries[name]['SHA256']}
    (out/'LodManifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf8')
    for name,blob in sources.items():
        (qa/KIT/name).write_bytes(blob)
        assert sha(qa/KIT/name)==manifest[name]['candidate']


def restore_meshes(qa,out):
    assert qa == runbook.QA and out.resolve().is_relative_to(runbook.OUTPUT)
    if not (out/'LodManifest.json').is_file():
        return
    checks = {}
    for name,pair in runbook.read(out/'LodManifest.json').items():
        assert name==Path(name).name and name.startswith('SM_SP4_') and name.endswith('.uasset')
        dest = qa/KIT/name
        backup = out/'MeshBackup'/name
        assert dest.resolve()==dest and backup.resolve()==backup and sha(backup)==pair['before']
        assert not dest.samefile(runbook.PROJECT/KIT/name)
        shutil.copy2(backup,dest)
        checks[name]=sha(dest)==pair['before']
    assert all(checks.values())
    (out/'MeshRecovery.json').write_text(json.dumps(checks),encoding='utf8')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate',action='store_true',help='仅加载指定隔离候选目录中的网格，退出后还原')
    args=parser.parse_args()
    assert __debug__ and runbook.QA.resolve()==runbook.QA
    path=runbook.OUTPUT/'SourceFromMainV4.json'
    assert path.resolve().is_relative_to(runbook.QA)
    scene=runbook.read(path)
    out=runbook.OUTPUT/datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    out.mkdir()
    print(out,flush=True)
    raw,expected,meshes,summary=runbook.preflight(scene,out)
    runbook.validate(scene,raw,expected,meshes,out)
    runner.run(runbook.PROJECT,runbook.QA,out,args.candidate,lod_study=True)


if __name__=='__main__':
    main()
