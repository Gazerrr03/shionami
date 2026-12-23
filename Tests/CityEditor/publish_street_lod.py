"""从独立 UE 回读、同机位截图和 CSV 中提取街具距离分级结果。只导出白名单字段。"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
import statistics
import struct
import zipfile

from publish_street_performance import ROOT, REPORT, QA, read

ART = ROOT/'ArtSource/StreetPropsV4/LOD'
OUTPUT = REPORT/'Performance/LOD'
CAMERAS = {
    'Night':'路口全景','Avenue':'车道视角','Sidewalk':'商铺前步道','Approach':'高位接近路口',
    'Centre':'路口中央','Gutter':'路缘湿地','LampStreet':'街灯与店招','LampHood':'灯罩近看',
    'RailAlong':'沿栏杆观察','RailJoint':'栏杆套筒','Bollard':'防撞护柱','Lid':'检修井盖',
    'Grate':'排水篦','Flag':'街旗与道路牌','Crossing':'十字路口俯视'}
COLUMNS = {'primitives':'RHI/PrimitivesDrawn','draws':'RHI/DrawCalls',
           'gpu':'GPUTime','frame':'FrameTime'}
MODES = ('Full','Auto')


def batch(name):
    assert re.fullmatch(r'\d{8}_\d{6}_\d{6}',name)
    p=QA/name
    assert p.resolve()==p and not (p/'Error.txt').exists()
    assert read(p/'Recovery.json')['sha256Equal'] is True
    assert all(x['receipts'] and x['issues']==0 for x in read(p/'Browser.json').values())
    return p


def samples(path):
    with path.open(encoding='utf-8-sig',errors='replace',newline='') as f:
        raw=list(csv.reader(f))
    header=raw[-2]
    rows=raw[1:-2]
    assert header[0]=='EVENTS' and len(rows)==150
    result={}
    for name,key in COLUMNS.items():
        index=header.index(key)
        values=[float(row[index]) for row in rows]
        assert all(math.isfinite(x) and x>0 for x in values[:-1]),key
        assert math.isfinite(values[-1]) and values[-1]>=0
        result[name]=values
    # CSV 收尾时渲染线程的末帧可能尚未回填。保留原始数据，全组统一统计前 149 帧。
    return {'median':{k:round(statistics.median(v[:-1]),4) for k,v in result.items()},'samples':result}


def digest(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def build(run,control):
    p=batch(run)
    a=read(p/'UpgradedPIE.json')
    assert not a['errors'] and len(a['views'])==30 and a['csvSamples']==150
    manifest=read(p/'LodManifest.json')
    assert sorted(manifest)==a['changed'] and len(manifest)==8
    assert read(p/'MeshRecovery.json')=={k:True for k in manifest}
    data=read(REPORT/'Performance/Performance.json')
    assert a['viewport']==data['viewport'] and data['engine']==a['engine']
    assert len(a['meshes'])==len(data['meshes'])==21
    evidence=read(ART/'reviewed.json')['assets']
    with zipfile.ZipFile(ART/'Reviewed.zip') as archive:
        hashes={name:hashlib.sha256(archive.read(name)).hexdigest() for name in archive.namelist()}
    assets=[]
    for spec in data['meshes']:
        k=spec['key']
        key='SM_SP4_'+k
        mesh=a['meshes'][key]
        assert mesh['uses']==spec['uses'] and mesh['triangles'][0]==spec['triangles']
        assert len(set(mesh['sections']))==1
        if len(mesh['triangles'])==1:
            continue
        m=evidence[k]
        filename=key+'.uasset'
        proof=manifest[filename]
        assert digest(p/'MeshBackup'/filename)==proof['before'] in (m['priorSHA'],m['SHA256'])
        assert hashes[filename]==proof['candidate']==m['SHA256']
        assert m['triangles']==mesh['triangles'] and m['instances']==mesh['uses']
        name={'KerbBeam':'栏杆横梁','KerbPost':'栏杆立柱','WalkArm':'短臂路灯','AvenueLamp':'长臂路灯'}.get(k,spec['name'])
        assets.append(dict(key=k,name=name,**mesh,screens=[round(v,4) for v in m['screens']],
                           sizeDelta=m['bytes']-m['priorBytes'],**proof))
    assert len(assets)==len(manifest)
    highest=sum(m['uses']*m['triangles'][0] for m in a['meshes'].values())
    lowest=sum(m['uses']*m['triangles'][-1] for m in a['meshes'].values())
    assert highest==950488 and lowest<highest
    cameras={}
    photos=[]
    for k,title in CAMERAS.items():
        row=dict(title=title)
        for mode in MODES:
            name=k+'_'+mode
            v=a['views'][name]
            assert v['key']==k and v['mode']==mode
            assert v['pose']==row.setdefault('pose',v['pose']) and v['stable']>=42
            photo=p/(name+'.png')
            assert photo.resolve()==photo and photo.read_bytes()[-8:]==bytes.fromhex('49454e44ae426082')
            assert list(struct.unpack('>II',photo.read_bytes()[16:24]))==a['viewport']
            photos.append(photo)
            info={'sha256':digest(photo),'frames':v['stable']}
            if 'capture' in v:
                assert v['capture']==name+'.csv' and v['stable']>=262
                info.update(samples(p/v['capture']))
            row[mode]=info
        if 'median' in row['Full']:
            f,b=(row[m]['median'] for m in MODES)
            row['reduction']=round((1-b['primitives']/f['primitives'])*100,2)
        cameras[k]=row
    assert sum('reduction' in t for t in cameras.values())==4
    q=batch(control)
    b=read(q/'UpgradedPIE.json')
    assert not b['errors'] and not b['changed'] and b['viewport']==a['viewport']
    assert b['engine']==a['engine'] and b['views']['Night_Full']['pose']==cameras['Night']['pose']
    original={m:samples(q/('Night_'+m+'.csv'))['median'] for m in MODES}
    d=dict(run=run,engine=a['engine'],viewport=a['viewport'],gpu=data['gpu'],csvSamples=a['csvSamples'],used=149,
           activeSlots=a['activeSlots'],assets=assets,count=sum(m['uses'] for m in assets),highest=highest,
           lowest=lowest,bytesDelta=sum(m['sizeDelta'] for m in assets),views=cameras,
           control=dict(run=control,night=original),recovered=read(p/'Recovery.json'),recoveredMeshes=len(manifest))
    return d,photos


def verify_walk(name,study):
    p=batch(name)
    manifest=read(p/'LodManifest.json')
    assert manifest==read(batch(study)/'LodManifest.json')
    assert read(p/'MeshRecovery.json')=={k:True for k in manifest}
    phases={}
    shots=0
    for phase,sample in read(p/'Browser.json').items():
        probe=read(p/(phase+'PIE.json'))
        assert not probe['errors'] and probe['lights']==63
        upgraded=phase in ('Upgraded','Restored')
        assert probe['v4']==(359 if upgraded else 0)
        assert probe['streetGlints']==(0 if phase=='Converted' else 1)
        if upgraded:
            assert probe['convexHulls']==23 and probe['meshes']==21
        views=probe['shots']
        assert len(views)==(3 if phase=='Converted' else 24)
        assert set(views)==set(probe['cameraChecks'])
        frames=min(t['alignedFrames'] for t in probe['cameraChecks'].values())
        assert frames>=16 and all((p/phase/(v+'.png')).is_file() for v in views)
        shots+=len(views)
        phases[phase]={**sample,'streetProps':probe['v4'],'minAlignedFrames':frames,
                       'glints':probe['streetGlints'],'shots':len(views),'maxPoseErrors':probe['maxErrors']}
    assert shots==75
    a=read(p/'UpgradedDetails.json')['meshes']
    assert a==read(p/'RestoredDetails.json')['meshes']
    meshes=read(batch(study)/'UpgradedPIE.json')['meshes']
    assert set(a)==set(meshes) and all(a[k]['triangles']==v['triangles'] for k,v in meshes.items())
    paths=read(p/'Traversal.json')
    assert len(paths)==11 and all(t['ok'] and 'BP_ThirdPersonCharacter' in t['character']['bp'] for t in paths)
    checks=sum(len(t['checks']) for t in paths)
    totals={k:sum(t[k] for t in paths) for k in ('floorTraceCount','capsuleChecks','cameraChecks')}
    maximum={k:max(t[k] for t in paths) for k in ('maxAirSeconds','maxCameraBlockedSeconds','maxUnsupportedSeconds')}
    assert checks==47 and min(totals.values())>0 and not any(maximum.values())
    meters=round(sum(t['distanceXYCm'] for t in paths)/100,2)
    pictures=len(list((p/'Walk').rglob('*.png')))
    assert pictures==35
    return dict(run=name,profileRun=study,sha256=manifest,phases=phases,meshes=a,shots=shots,
                walk=dict(routes=len(paths),checks=checks,meters=meters,shots=pictures,**totals,**maximum),
                sourceFiles=read(p/'Recovery.json'),meshFiles=read(p/'MeshRecovery.json'))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run')
    parser.add_argument('--control',required=True)
    parser.add_argument('--walk',help='对照同一批网格完成的完整隔离走测目录名')
    parser.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    assert __debug__
    data,photos=build(args.run,args.control)
    passed=verify_walk(args.walk,args.run) if args.walk else None
    if passed:print('walk',passed['walk'])
    print('assets',len(data['assets']),'placements',data['count'],'triangles',data['highest'],data['lowest'],
          'bytes',data['bytesDelta'],'pairs',len(photos)//2)
    for k,v in data['views'].items():
        if 'reduction' in v:print(k,v['reduction'],'%',*[v[m]['median'] for m in MODES])
    if args.publish:
        assert OUTPUT.resolve()==OUTPUT and OUTPUT.is_relative_to(ROOT)
        OUTPUT.mkdir(parents=True,exist_ok=True)
        for f in photos:
            target=OUTPUT/f.name
            assert target.resolve()==target and not (target.exists() and target.samefile(f))
            shutil.copy2(f,target)
            assert digest(target)==digest(f)
        encoded=json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)
        (OUTPUT/'measurements.js').write_text('window.streetLod='+encoded+';\n',encoding='utf8')
        (OUTPUT/'Measurements.json').write_text(encoded+'\n',encoding='utf8')
        if passed:
            (OUTPUT/'Acceptance.json').write_text(json.dumps(passed,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
            shutil.copy2(batch(args.walk)/'Traversal.json',OUTPUT/'Traversal.json')


if __name__=='__main__':
    main()
