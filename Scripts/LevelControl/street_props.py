"""对工作台当前草案试算霁川街具更新。版本确认、撤销与写入仍由工作台统一处理。"""
from copy import deepcopy
from functools import lru_cache
from importlib.util import module_from_spec,spec_from_file_location
import json
from pathlib import Path

PROJECT=Path(__file__).resolve().parents[2]
INDEX=PROJECT/'library/kits/street_props_v4/index.json'
BACKUP='streetPropOriginal'
ENVELOPE=frozenset(('positionCm','yawDegrees','editorLabel','editorGroup',BACKUP))


@lru_cache(maxsize=1)
def adapter():
    spec=spec_from_file_location('ll59_street_model_adapter',PROJECT/'ArtSource/StreetPropsV4/apply_props.py')
    if not spec or not spec.loader:
        raise ValueError('找不到街具还原程序。')
    impl=module_from_spec(spec)
    spec.loader.exec_module(impl)
    return impl


def installed(index):
    if index.get('stats',{}).get('pbr')!=14:
        return False
    paths={c['assetPath'] for g in index['replace'] for c in g['components']}
    return bool(paths) and all(
        path.startswith('/Game/AI_layout/') and '..' not in path and
        (PROJECT/'Content'/(path[6:].split('.')[0]+'.uasset')).is_file()
        for path in paths)


def _compatible(base,row):
    """保留刚性变换和改名，其他自定义信息不能由标准件代替。"""
    if row.get('locked') or row.get('generatedBy') or row.get('terrainShiftCm') is not None:
        return False
    def payload(c):
        return {key:value for key,value in c.items() if key not in ENVELOPE and not (key=='locked' and value is False)}
    return payload(base)==payload(row)


def _restore_possible(group,current,info):
    if not isinstance(info,dict) or info.get('version')!=1:
        return False
    saved=info.get('rows')
    if not isinstance(saved,list) or len(saved)!=len(group['source']):
        return False
    found={c['id']:c for c in saved if isinstance(c,dict) and isinstance(c.get('id'),str)}
    if set(found)!=set(group['sourceIds']):
        return False
    if any(not _compatible(c,found[c['id']]) for c in group['source']):
        return False
    if any(not _compatible(c,current.get(c['id'],{})) for c in group['components']):
        return False
    return adapter()._one_delta(group['components'],current) is not None


def calculate(rows,index,mode):
    if mode not in ('upgrade','restore'):
        raise ValueError('街具操作无效。')
    tool=adapter()
    current=tool._components({'components':rows})
    groups=[]
    snapshots={}
    protected=[]
    for group in index['replace']:
        root=group['id']
        if mode=='upgrade':
            if any(current.get(c['id'],{}).get('streetPropV4') for c in group['components']):
                continue
            if not any(i in current for i in group['sourceIds']):
                continue
            if any(not _compatible(c,current.get(c['id'],{})) for c in group['source']):
                protected.append(root)
                continue
        else:
            owner=current.get(root,{})
            if BACKUP not in owner:
                continue
            info=owner[BACKUP]
            if not _restore_possible(group,current,info):
                protected.append(root)
                continue
            # 以保存的源件重新推出原始装配位置，不使用前端传来的任意网格路径。
            replay=tool.patch_scene({'components':info['rows']},dict(index,replace=[group]))
            if not replay.get(tool.CACHE):
                protected.append(root)
                continue
            snapshots[root]=replay[tool.CACHE]['groups'][root]
        groups.append(group)
    scoped=dict(index,replace=groups)
    if mode=='upgrade':
        updated=tool.patch_scene({'components':rows},scoped)
        completed=updated.get(tool.CACHE,{}).get('groups',{})
        new=tool._components(updated)
        for root,snap in completed.items():
            new[root][BACKUP]={'version':1,'rows':[item for _,item in snap['source']]}
    else:
        updated=tool.restore_scene({'components':rows,tool.CACHE:{'version':1,'groups':deepcopy(snapshots)}},scoped)
        new=tool._components(updated)
        completed=set(snapshots)-set(updated.get(tool.CACHE,{}).get('groups',{}))
    protected.extend(g['id'] for g in groups if g['id'] not in completed)
    put=[row for key,row in new.items() if row!=current.get(key)]
    remove=[key for key in current if key not in new]
    return dict(put=put,remove=remove,groups=len(completed),skipped=protected,mode=mode,
                before=len(current),after=len(new))


def plan(draft,mode='upgrade'):
    if not INDEX.is_file():
        raise ValueError('街具尚未安装。')
    index=json.loads(INDEX.read_bytes())
    if mode=='upgrade' and not installed(index):
        raise ValueError('尚未完成全部 PBR 和 UE 资产核对，暂时仅供查看。')
    if any(c.get('rainRoadArchive') for c in draft['objects'].values()):
        raise ValueError('原街具已随道路封存，请先在道路中恢复原路。')
    return calculate(list(draft['objects'].values()),index,mode)
