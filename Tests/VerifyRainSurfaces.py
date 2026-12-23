"""核对霁川街区实机表面验收结果。只读取发布包及归档，不依赖临时副本和 NumPy。"""
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path
import struct

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'Docs/Validation/RainCrossing'
UV=BASE/'UV'


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def digest(path):
    with path.open('rb') as fp:
        return hashlib.file_digest(fp,'sha256').hexdigest()


def ensure(ok,label):
    if not ok:
        raise AssertionError(label)


def csvrows(state,name):
    with (UV/state/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))


def verify(summary=None):
    s=summary or read(BASE/'Summary.json')
    evidence=read(UV/'evidence.json')
    recipe=ROOT/'Examples/RainCrossing.json'
    objects={v['id']:v for v in read(recipe)['components']}
    ensure(digest(recipe)==s['recipeHash']==evidence['recipe'],'配方修改后请复测')
    for file,expected in evidence['hashes'].items():
        ensure(digest(UV/file)==expected,'归档有变动 '+file)
    data=(UV/'data.js').read_text(encoding='utf-8')
    local=json.loads(data.removeprefix('window.UV_REVIEW=').strip().removesuffix(';'))
    cams=evidence['cameras']
    ensure(cams==local['cameras'] and len(cams)==18 and sum(c['main'] for c in cams.values())==17 and
           sum(c['grid'] for c in cams.values())==10 and all(k in cams for k in ['Facade','Round','High','Retail']),
           '主工程机位或同机位对照缺失')
    for key,cam in cams.items():
        for folder in ['Before','After']+(['Grid'] if cam['grid'] else []):
            filename=folder+'/'+key+'.png'
            with (UV/filename).open('rb') as f:
                size=list(struct.unpack('>II',f.read(24)[16:]))
            ensure(filename in evidence['hashes'] and size==([1536,864] if folder=='Grid' else cam['size']),filename)
        ensure(evidence['hashes']['Before/'+key+'.png']!=evidence['hashes']['After/'+key+'.png'],key)
    menu=read(BASE/'Bookmarks.json')
    for key,photo in [('uv_facade','Facade'),('uv_round','Round'),('uv_roof','High')]:
        shot=menu['views'][key]
        ensure(menu['ok'] and shot['expected']==cams[photo]['camera'] and
               len(shot['actual'])==6 and all(abs(a-b)<.1 for a,b in zip(shot['expected'],shot['actual'])),
               '实机菜单取景与对照图不一致 '+key)
    by_state={}
    for state in ('Baseline','Final'):
        info=read(UV/state/'summary.json')
        tri=info['triangles']
        ensure(info['lod']==0 and info['engine']==evidence['engine'] and info['recipeHash']==evidence['recipe']
               and not info['unresolved'],state)
        parts=csvrows(state,'placements')
        by_state[state]={r['part']:r for r in parts}
        ensure(len(parts)==s['components']==info['placements']==len(objects) and
               by_state[state].keys()==objects.keys(), '放置清单 '+state)
        for name in ['placements','meshes','materials','sections','samples']:
            rows=parts if name=='placements' else csvrows(state,name)
            ensure(sum(int(r['triangles']) for r in rows)==tri, '计数 '+state+'/'+name)
            if state=='Final':
                ensure(all(int(r['gt1_10'])==int(r['invalid'])==int(r['unresolved'])==0 and
                           (not r['ratio_max'] or 1.<=float(r['ratio_max'])<=1.10) for r in rows),name+' 仍有形变或未知项')
    cat=info['categories']
    meshes=csvrows('Final','meshes')
    ensure(len(meshes)==len({r['path'] for r in meshes})==info['meshes'] and
           {r['path'] for r in meshes}=={o['assetPath'] for o in objects.values()},'网格包范围不一致')
    for r in meshes:
        rel=r['path'].split('.')[0].removeprefix('/Game/')+'.uasset'
        ensure(r['source_hash']==s['packageHashes'].get(rel),'UE 渲染缓冲来源与发布网格不一致 '+rel)
        if summary is None:
            ensure(digest(ROOT/'Content'/rel)==r['source_hash'],rel)
    ensure(info['requestId']==evidence['probeReceipt'] and evidence['mainReceipt'] and
           s['placedLod0Triangles']==tri and info['meshes']==s['meshes'] and
           not info['geometry_degenerate'] and not info['uv0_degenerate'], '蓝图回读不完整或存在退化面')
    ensure(info['physical']['triangles']==cat['surface']['triangles']+cat['world']['triangles']==457068
           and info['physical']['gt1_10']==0, '实体表面取样覆盖变化')
    measured=sum(cat[k]['valid'] for k in ('surface','world','signage','parallax','sky'))
    ensure(measured+info['excluded']==tri and info['excluded']==sum(cat[k]['triangles']
           for k in ('rain','glints','untextured')), '图像和程序效果分类不完整')
    ensure(not cat['surface']['raw_gt1_10'] and cat['world']['triangles']==49*12 and
           cat['world']['ratio_max']<1.00001 and cat['parallax']['triangles']==245*2, '共享墙或窗片取样异常')
    layers=defaultdict(set)
    slots=Counter()
    for r in csvrows('Final','sections'):
        layers[r['part']].add(r['material'])
        slots[(r['part'],r['section'])]+=int(r['triangles'])
    ensure(len(slots)==s['placedLod0Sections'] and sum(slots.values())==tri,'分段不完整')
    trim=evidence['trim']
    samples=csvrows('Final','samples')
    ensure(trim['triangles']==sum(int(r['triangles']) for r in samples if r['texture']=='T_Rain_Trim_BC')==
           sum(trim['counts'].values()) and trim['active']>0 and not trim['spillOrAmbiguous'],'Trim 跨带')
    for r in samples:
        if r['category'] not in ['surface','world']:
            continue
        key=r['material']+'/'+r['layer']
        layer=evidence['layers'][key]
        ensure(layer['sources'][0]==r['texture'] and layer['pixels']==[int(r['width']),int(r['height'])],key)
    grid=read(UV/'Final/grid.json')
    ensure(grid['ok'] and grid['requestId']==info['requestId'] and grid['bindingCount']==s['materialSlots'] and
           grid['expectedCm']==50 and set(grid['views'])=={'RoofSample','HighWall'},'校准机位缺失')
    for key,v in grid['views'].items():
        ensure(digest(UV/'Grid'/(key+'.png'))==v['sha256'] and len(v['cellCm'])==2 and
               all(abs(cm-50.)<=.5 for cm in v['cellCm']),key+' 方格尺度漂移')
    ring=read(UV/'Final/retail.json')
    ensure(ring['sameCamera'] and abs(ring['after']['ratio']-1)<.001 and
           all(ring[k]['sha256']==evidence['hashes'][k.title()+'/Retail.png'] for k in ('before','after')),
           '橱窗灯环校准')
    records=local['records']
    ensure({r[0] for r in records}==objects.keys() and len(records)==len(objects),'网页清单不完整')
    for key,group,label,mesh,n,used,old,new,r0,r1,mat,raw,allm in records:
        o=objects[key]
        a,b=by_state['Baseline'][key],by_state['Final'][key]
        ensure(o['assetPath'].split('.')[-1]==mesh==a['mesh']==b['mesh'] and o['editorGroup']==group and
               o['editorLabel']==label and (n,used,old,new,mat,raw,allm)==
               (int(b['triangles']),int(b['measured_triangles']),int(a['gt1_10']),0,b['worst_material'],
                int(b['raw_gt1_10']),sorted(layers[key])),key+' 记录不一致')
        for r,t in [(r0,a),(r1,b)]:
            ensure(r==(round(float(t['ratio_max']),6) if t['ratio_max'] else None),key+' 拉伸比不符')
    return dict(placements=len(records),meshes=info['meshes'],measured=measured,untextured=info['excluded'],
                trim=trim['triangles'],maxRatio=round(info['physical']['ratio_max'],6),pairs=len(cams))


if __name__=='__main__':
    print('PASS',json.dumps(verify(),ensure_ascii=False))
