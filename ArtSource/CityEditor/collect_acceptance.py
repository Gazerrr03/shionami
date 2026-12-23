"""在 LiveLayout59 主工程收集已完成的隔离环境证据，只复制白名单图片和统计。"""
import argparse
from pathlib import Path
from datetime import datetime, timezone, timedelta
import json
import hashlib
import shutil
import statistics
import struct

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT/"Docs/Validation/CityEditor"
WORK = ROOT/"Saved/CityEditor"
VERIFY = WORK/"Validate"
LIB = ROOT/"library/kits/metro_facade"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def check_assets(table):
    for name,value in table.items():
        asset=(ROOT/"Content"/name).resolve()
        assert asset.is_relative_to(ROOT/"Content") and digest(asset)==value, name


def subset(data,names):
    return {k:data[k] for k in names.split()}


def collect(project):
    qa = project.resolve()/"Saved/CityEditor"
    assert project.resolve()!=ROOT and project.drive==ROOT.drive
    s = {"updated":datetime.now(timezone(timedelta(hours=8))).isoformat(timespec='minutes')}
    tests = read(VERIFY/"suite.json")
    extra = read(VERIFY/"extra.json")
    assert len(tests)>=23 and len(extra)==6 and all(v['code']==0 for v in tests+extra)
    assert all('PASS' in (VERIFY/f'fastroads-{n}.log').read_text(encoding='utf-8-sig') for n in range(1,5))
    assert 'Result: Succeeded' in (WORK/'MainBuildFinal.log').read_text(encoding='utf-8-sig')
    assert 'manifests: 0' in (VERIFY/'RepeatPublish.log').read_text(encoding='utf-8-sig')
    s.update(suite=tests,extra=extra,roadRepeats=4,build='Succeeded')
    s['mcp']=read(VERIFY/'MCP.json')
    assert s['mcp']['storageUnchanged'] and s['mcp']['marsoReadCheck']['ok']
    assert all(type(v) is bool for v in s['mcp']['marsoReadCheck'].values())
    live=ROOT/'Saved/LiveLayout/NewMap'
    s['saved']={}
    for name in ('scene','draft','command','receipt'):
        f=live/(name+'.json')
        assert digest(f)==digest(WORK/'Before/Saved/LiveLayout/NewMap'/f.name)
        s['saved'][name]=digest(f)
    plan=read(VERIFY/'Planning.log')
    assert not plan['moves'] and not plan['issues'] and not plan['sketch']['shapes']
    rain=read(ROOT/'Docs/Validation/RainCrossing/Summary.json')
    release=read(DEST/'PBRRelease.json')
    check_assets(rain['packageHashes'])
    check_assets(release['packageHashes'])
    check_assets(release['protected'])
    art=read(ROOT/'Saved/RainArt/published.json')['hashes']
    assert len(art)==392 and all(rain['packageHashes']['AI_layout/RainCrossing/'+p]==v for p,v in art.items())
    assert release['restoredParts']==len(plan['scene']['components'])==rain['components']==592
    s['original']={**subset(rain,'components meshes materialSlots placedLod0Triangles'),
        'buildings':s['mcp']['buildings'],'conflicts':len(plan['issues']),'changes':len(plan['moves'])}
    s['engine']=release['engine']
    stage=read(DEST/'Instancing.json')['materials']
    assert all(v['usedWithInstancedStaticMeshes'] for v in stage.values())
    flags=read(qa/'Finishes/Instancing.json')['materials']
    assert len(flags)==3 and all(not v['before'] and v['after'] for v in flags.values())
    assets=set(release['packageHashes'])|set(stage)|{
        'AI_layout/CityEditor/'+filename+'.uasset' for filename in ('M_CityEditor_Interior','SM_CityEditor_Quarter','SM_CityEditor_Wedge')}
    assert len(assets)==54
    s['changedPackages']={p:digest(ROOT/'Content'/p) for p in sorted(assets)}
    s['instancingEnabled']=sorted(flags)
    s['pbr']={**subset(release,'layers textures modules triangles collisionHulls'),
              'updatedAssets':len(release['previous']),'protectedAssets':len(release['protected']),
              'deliveredAssets':len(release['packageHashes']),'originalHashes':len(rain['packageHashes'])}
    finishes=read(qa/'Finishes/PBRAfter.json')
    assert finishes['ok'] and finishes['layerCount']==release['layers']
    parents=[v.get('parent') for v in finishes['materials'].values() if v.get('parent')]
    assert len(parents)==28 and set(parents)=={'/Game/SenseiMaterials/Materials/M_BlendMaster'}
    s['pbr'].update(opaqueInstances=len(parents),parent=parents[0])
    web=read(VERIFY/'WebChannels.log')
    atlas=read(VERIFY/'WebAtlas.log')
    assert web['parts']==14 and web['triangles']==2864 and atlas['size']==1024
    s['web']={'bundle':web,'rooms':atlas}
    lib=read(LIB/'reopen.json')
    assert lib['ok'] and lib['checkedLibrary'] and lib['libSHA256']==digest(LIB/'metro_facade.blend')
    assert lib['assemblySHA256']==digest(ROOT/'environments/modern_crossing/MetroFacade.blend')
    assert lib['previewSHA256']==digest(ROOT/'environments/modern_crossing/corner_shop.png')
    assert release['catalog']==digest(LIB/'catalog.json') and release['sourceBlend']==lib['libSHA256']
    s['kit']=subset(lib,'blender sensei masters connectors triangles compatiblePairs maxOffsetMm maxAngleDeg maxUVRatio normals coplanar examples categories packedTextures previews')
    s['kit']['linked']=sum(e['linked'] for e in lib['examples'])
    s['kit']['maxAssemblyErrorMm']=max(e['maxOffsetMm'] for e in lib['examples'])
    assert s['kit']['linked']==38 and not any(e['overlaps'] for e in lib['examples'])
    s['blenderSessions']={name:{k:v for k,v in read(WORK/(name+'.json')).items() if type(v) is bool}
                           for name in ('BlenderStartup','BlenderKit')}
    assert all(x['ok'] for x in s['blenderSessions'].values())
    meshes=read(qa/'Facade/Check.json')
    assert meshes['ok'] and meshes['manifestHash']==digest(ROOT/'ArtSource/CityEditor/FacadeMeshes.json')
    s['geometry']=subset(meshes,'sourceTriangles removedContactTriangles meshes triangles convexCount')
    s['geometry']['parts']={k:subset(v,'triangles sourceTriangles convexCount maxErrorCm maxUVError maxUVRatio minNormalDot renderDataChecked')
        for k,v in meshes['assets'].items()}
    s['pie']={}
    for label,names in [('CEPlay05','LivePBR FrameA SolidA KitFrame KitSolid AllKits'),
                        ('CEPlay06','ReopenAll RestorePreview Restored')]:
        for name in names.split():
            d=read(qa/label/(name+'.json'))
            assert d['ok']
            s['pie'][name]={k:d[k] for k in 'parts solids frames preview instances trial batches trialBatches'.split() if k in d}
    pie=s['pie']
    assert pie['AllKits']==pie['ReopenAll'] and pie['ReopenAll']['instances']==1213
    assert pie['Restored']['solids']==592 and pie['Restored']['trial']==pie['Restored']['frames']==0
    drag=read(qa/'CEPlay06/Drag.json')
    s['input']={'msSamples':len(drag['ms']),'medianMs':round(statistics.median(drag['ms']),3),'calls':drag['calls']}
    photos={}
    for name in ('WebMain WebBuild WebAssets WebChosen WebBuildings WebOriginal WebStyle WebNight WebForm WebMass WebWindows '
                 'WebKit WebRoads WebRoadDrag WebLibrary WebAssemblies WebSmall Studyshop Studysteps').split():
        photos[name]=WORK/(name+'.png')
    for session,names in [('CEPlay06','Original Round SideCheck RoofOver Paving High Kair'),
                          ('CEPlay05','Rebuilt DoorA KitEye KitNear')]:
        for name in names.split():
            photos[name]=qa/session/(name+'.png')
    photos['MetroFacade']=ROOT/'environments/modern_crossing/corner_shop.png'
    s['walk']={}
    for name in ['WalkA','KitWalk']:
        folder=qa/'CEPlay05'
        d=read(folder/(name+'.json'))
        assert d['ok'] and len(d['checks'])==7 and 'Quinn' in d['character']['mesh']
        s['walk'][name]=subset(d,'distanceXYCm maxSpeedCmS minCameraDistanceCm maxAirSeconds maxCameraBlockedSeconds maxUnsupportedSeconds maxFrameRiseCm maxFrameDropCm floorTraceCount capsuleChecks cameraChecks pieFrameIntervalMs')
        route=[]
        for i,c in enumerate(d['checks']):
            key=name+str(i)
            photos[key]=folder/name/Path(c['screenshot']).name
            route.append({**subset(c,'name positionCm groundZ errorXYCm seconds'),'image':'images/'+key+'.png'})
        s['walk'][name]['checks']=route
        photos[name+'Run']=next(iter(sorted((folder/name).glob('*_run.png'))))
    images=DEST/'images'
    images.mkdir(exist_ok=True)
    s['images']={}
    for key,src in photos.items():
        with src.open('rb') as f:
            header=f.read(24)
        assert header[:8]==b'\x89PNG\r\n\x1a\n', key
        w,h=struct.unpack('>II',header[16:])
        assert w>=300 and h>=250
        dest=images/(key+'.png')
        if not dest.exists() or digest(dest)!=digest(src):
            shutil.copyfile(src,dest)
        assert digest(dest)==digest(src)
        s['images'][dest.name]=dict(width=w,height=h,sha256=digest(dest))
    output=DEST/'Summary.json'
    tmp=output.with_suffix('.pending')
    tmp.write_text(json.dumps(s,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    tmp.replace(output)
    print('PASS',len(tests),len(extra),len(photos),'kit',s['kit']['linked'],'PBR',s['pbr']['deliveredAssets'])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('qa_project',type=Path, help='通过 CEPlay05/06 复验的 UE 隔离副本')
    collect(parser.parse_args().qa_project)
