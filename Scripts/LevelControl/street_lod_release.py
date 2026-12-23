"""在本工程启动前发布已验收的八份街具 LOD，保留原版并拒绝覆盖已修改的包。"""
import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
import os
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT/'ArtSource/StreetPropsV4'
PACK = ART/'LOD'
MESH = Path('Content/AI_layout/StreetPropsV4/Meshes')
SAVED = Path('Saved/CityV4')
LEDGER = SAVED/'StreetPropsV4_publish.json'
STATE = SAVED/'StreetLOD'
PENDING = STATE/'Pending.json'
PIN = '79fb7ed634a89134ef6cc294f21b15594359cd693e42719781511700fa549cbf'
VERSION = 'SP4-LOD-20261214-r1'
KEYS = {'AvenueLamp','WalkArm','KerbBeam','KerbPost','Bollard','DrainGrate','Hydrant','SlatBench'}


class IncompleteRollback(RuntimeError):
    """出现并发修改或无法恢复时保留备份，避免继续加载不一致的包。"""


def require(value, reason):
    if not value:
        raise ValueError(reason)


def read(p):
    return json.loads(p.read_bytes())


def hash_file(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def approved():
    require((PACK/'recipe.json').resolve()==PACK/'recipe.json' and hash_file(PACK/'recipe.json')==PIN,
            '街具分级方案已变化')
    cfg=read(PACK/'recipe.json')
    require(set(cfg['assets'])==KEYS and cfg['release']==VERSION,'发布范围错误')
    require(all(item['filename']==f'SM_SP4_{k}.uasset' for k,item in cfg['assets'].items()),'未知网格')
    return cfg


def originals(cfg, version):
    filename={'reviewed':'Reviewed.zip','previous':'Unmodified.zip'}[version]
    archive=PACK/filename
    require(archive.resolve()==archive,'分级归档重定向')
    with zipfile.ZipFile(archive) as z:
        require(len(z.namelist())==len(KEYS),'归档内容已变化')
        source={}
        for item in cfg['assets'].values():
            name=item['filename']
            blob=z.read(name)
            require(hashlib.sha256(blob).hexdigest()==item[version],'归档校验失败 '+name)
            source[name]=blob
    return source


def receipts(cfg):
    """核对已通过 UE 的逐件版本，保留原始位移和材质，仅换相同根网格的包。"""
    for k,h in cfg['parents'].items():
        p=ROOT/k
        require(p.resolve()==p and hash_file(p)==h,'依赖材质已修改 '+p.name)
    for k in ['meshes.json','instances.json',*(f'FBX/SM_SP4_{k}.fbx' for k in KEYS)]:
        p=ART/k
        require(p.resolve()==p and hash_file(p)==cfg['files'][k],'建模源已修改 '+p.name)
    data=read(ROOT/'Docs/Validation/CityEditor/V4/Performance/LOD/Measurements.json')
    require({x['key']:x['candidate'] for x in data['assets']}==
            {k:v['reviewed'] for k,v in cfg['assets'].items()},'实测样本不匹配')
    require(data['engine']==cfg['ueVersion'] and data['recoveredMeshes']==8,'UE 验收记录不完整')


def project_closed():
    # 工作台已检查一次，在进入提交阶段前再次检查，避免从 .uproject 并发启动。
    ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    cmd=r"""
$ErrorActionPreference='Stop'
$projectFile=[IO.Path]::Combine($env:LL_STREET_PROJECT,'LiveLayout59.uproject')
foreach ($task in (Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe' OR Name='UnrealEditor-Cmd.exe'")) {
    if (!$task.CommandLine) { exit 2 }
    $line=$task.CommandLine.Replace('/','\')
    if ($line.IndexOf($projectFile,[StringComparison]::OrdinalIgnoreCase) -ge 0 -or
        $line -match '(?i)(?:^|\s|")(\.\\)?LiveLayout59(\.uproject)?(\s|"|$)') { exit 1 }
}
"""
    env={**os.environ,'LL_STREET_PROJECT':str(ROOT)}
    env.pop('PSModulePath',None)
    q=subprocess.run([str(ps),'-NoProfile','-NonInteractive','-Command',cmd],env=env,timeout=25,
                     creationflags=subprocess.CREATE_NO_WINDOW,capture_output=True)
    require(q.returncode==0,'工程仍打开，或无法确定编辑器状态')


def checked(root,rel):
    p=root/rel
    require(p.is_relative_to(root) and p.resolve()==p,'路径发生重定向 '+p.name)
    return p


def encoded(obj):
    return (json.dumps(obj,indent=2,ensure_ascii=False)+'\n').encode('utf8')


def replace(p,content):
    """只替换已核对的单个文件，同盘写完后再切换名称。"""
    tmp=None
    try:
        with tempfile.NamedTemporaryFile(dir=p.parent,prefix='.street-lod-',suffix='.tmp',delete=False) as f:
            tmp=Path(f.name)
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,p)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def check_set(root,cfg):
    idx=checked(root,LEDGER)
    index=read(idx)
    variants=set()
    for item in cfg['assets'].values():
        path=checked(root,MESH/item['filename'])
        h=hash_file(path)
        require(index.get(str(path.relative_to(root)))==h,'包与登记不符，保留当前模型 '+path.name)
        require(h in (item['previous'],item['reviewed']),'未登记的本地模型 '+path.name)
        variants.add('reviewed' if h==item['reviewed'] else 'previous')
    require(len(variants)==1,'街具版本不统一，保留当前状态')
    return variants.pop(),index


def transfer(root,cfg,to,guard):
    """写入前逐件校验，备份与回退均在同工程 Saved 中。"""
    is_test=root.is_relative_to(ROOT/'Saved/CityV4/StreetLODTests')
    require(root.resolve()==root and (root==ROOT or is_test),'非交付工作区')
    before,index=check_set(root,cfg)
    if before==to:
        return {'status':'unchanged','version':VERSION,'mode':to,'changed':0}
    old,new=originals(cfg,before),originals(cfg,to)
    idx=checked(root,LEDGER)
    original_index=idx.read_bytes()
    require(json.loads(original_index)==index,'登记被更新')
    paths=[checked(root,MESH/name) for name in sorted(new)]
    for p in paths:
        index[str(p.relative_to(root))]=hashlib.sha256(new[p.name]).hexdigest()
    changes=[(p,old[p.name],new[p.name]) for p in paths]+[(idx,original_index,encoded(index))]
    stamp=datetime.now().strftime('%Y%m%d_%H%M%S_%f')
    folder=checked(root,STATE/stamp)
    guard()
    folder.mkdir(parents=True)
    for p,a,_ in changes:
        require(p.read_bytes()==a,'提交前资产已变化 '+p.name)
        (folder/p.name).write_bytes(a)
        require((folder/p.name).read_bytes()==a,'备份写入失败 '+p.name)
    info=dict(version=VERSION,mode=to,prior=before,changed=len(paths),backup=folder.relative_to(root).as_posix(),
              assets={p.name:hashlib.sha256(new[p.name]).hexdigest() for p in paths})
    completed=[]
    try:
        guard()
        for p,a,b in changes:
            require(checked(root,p.relative_to(root)).read_bytes()==a,'文件发生变化 '+p.name)
            replace(p,b)
            completed.append((p,a,b))
            require(p.read_bytes()==b,'写入核对失败 '+p.name)
        require(check_set(root,cfg)[0]==to,'版本核对失败')
        info['status']='applied'
        (folder/'Receipt.json').write_bytes(encoded(info))
        replace(checked(root,STATE/'Latest.json'),encoded(info))
        return info
    except BaseException:
        try:
            for p,a,b in reversed(completed):
                require(p.read_bytes()==b,'并发修改，保留文件及备份 '+str(folder))
                replace(p,a)
            require(check_set(root,cfg)[0]==before,'需按备份复核 '+str(folder))
        except Exception as recovery_error:
            raise IncompleteRollback('请先复核街具备份 '+str(folder)) from recovery_error
        raise


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['status','stage','consume','apply','restore','cancel'])
    parser.add_argument('--engine',type=Path,default=Path(os.getenv('UE59_ROOT','E:/epic game/UE_5.9'))/'Engine')
    args=parser.parse_args()
    require(ROOT==Path('E:/AAA_UE/LiveLayout59') and ROOT.resolve()==ROOT and
            (ROOT/'LiveLayout59.uproject').is_file(),'仅限已核对的主工程')
    cfg=approved()
    pending=checked(ROOT,PENDING)
    token=dict(version=VERSION,manifest=PIN)
    if args.action=='consume' and not pending.exists():
        return
    if pending.exists():
        require(read(pending)==token,'有其他待处理版本')
    if args.action=='cancel':
        pending.unlink(missing_ok=True)
        return
    live,_=check_set(ROOT,cfg)
    if args.action=='status':
        print(json.dumps(dict(version=VERSION,mode=live,pending=pending.exists())))
        return
    if args.action!='restore':
        require(read(args.engine/'Build/Build.version')==cfg['ueEngine'],'引擎版本发生变化')
        receipts(cfg)
        originals(cfg,'reviewed')
    if args.action=='stage':
        if live=='previous':
            pending.parent.mkdir(parents=True,exist_ok=True)
            replace(pending,encoded(token))
            print('SP4_LOD_PENDING',VERSION)
        return
    target='previous' if args.action=='restore' else 'reviewed'
    record=transfer(ROOT,cfg,target,project_closed)
    pending.unlink(missing_ok=True)
    print('SP4_LOD',record['status'],record['mode'],record['changed'])


if __name__=='__main__':
    try:
        main()
    except IncompleteRollback as error:
        print(str(error))
        raise SystemExit(2)
    except (ValueError,OSError,subprocess.SubprocessError,zipfile.BadZipFile,KeyError) as error:
        print('SP4_LOD',str(error))
        raise SystemExit(3)
