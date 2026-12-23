"""仅把已通过的街具 QA 证据汇总到本地交接页。无需运行编辑器，不复制原始存档或浏览器凭据。"""
import argparse
import json
import math
import re
import shutil
from pathlib import Path
from uuid import uuid4

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'ArtSource/StreetPropsV4'
REPORT=ROOT/'Docs/Validation/CityEditor/V4'
QA=Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213/Saved/StreetQA/StreetReview')
ACCEPT=REPORT/'StreetReview/Accepted'
ART=REPORT/'Models'
ASSETS=ROOT/'library/kits/street_props_v4'
SHOTS={'Crossing':'十字路口','Approach':'过街视角','Night':'雨夜街景','LampStreet':'弧臂路灯','LampHood':'路灯灯罩','LampBack':'长短灯臂',
       'RailFront':'临街栏杆','RailJoint':'连接套与螺栓','RailAlong':'栏杆端头','SignalFront':'三联信号灯','SignalVisor':'遮光檐','SignalBack':'信号灯背板',
       'WalkGreen':'行人通行','WalkRed':'行人等待','Button':'过街按钮','Bench':'木条座椅','Cabinet':'路口控制柜','Hydrant':'消防栓',
       'PostBox':'红色邮筒','Bollard':'防撞护柱','Sign':'导向标志','Flag':'双幅街旗','Grate':'排水篦子','Lid':'检修井盖'}
MATCH={'AvenueLamp':'LampHood','TrafficHead':'SignalVisor','WalkHead':'WalkGreen','CrossButton':'Button','Bollard':'Bollard','KerbRail':'RailJoint',
       'Hydrant':'Hydrant','Cabinet':'Cabinet','SlatBench':'Bench','PostBox':'PostBox','SignPost':'Sign','StreetFlag':'Flag','DrainGrate':'Grate','UtilityLid':'Lid'}
WALK={'Crossings':'路口与斑马线','Staircase':'楼梯与平台','Glass':'入口与玻璃'}
for direction,label in zip(('East','North','West','South'),'东北西南'):
    WALK[direction+'Walk']=label+'侧街道'
    WALK[direction+'End']=label+'侧尽头'

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def copy(path,target):
    assert path.is_file() and target.resolve().is_relative_to(REPORT)
    if path.suffix=='.png':
        blob=path.read_bytes()
        assert blob.startswith(b'\x89PNG') and blob[-8:]==bytes.fromhex('49454e44ae426082'),path
    target.parent.mkdir(exist_ok=True,parents=True)
    shutil.copy2(path,target)

def verified_folder(name):
    assert re.fullmatch(r'\d{8}_\d{6}_\d{6}',name)
    folder=(QA/name).resolve()
    assert folder.parent==QA and not (folder/'Error.txt').exists()
    assert read(folder/'Recovery.json')['sha256Equal']
    return folder

def retouch(name,phase,keys):
    folder=verified_folder(name)
    result=read(folder/(phase+'PIE.json'))
    assert not result['errors']
    poses=read(folder/'Shots.json')
    for key in keys:
        assert key in result['shots'] and poses[key]==read(ACCEPT/'Shots.json')[key]
        file=folder/phase/(key+'.png')
        assert file.read_bytes()[16:24]==(ACCEPT/phase/file.name).read_bytes()[16:24]
        prefix='Glints_' if phase=='Converted' else ''
        copy(file,REPORT/'StreetReview/Retouch'/(prefix+file.name))

def collect(name):
    folder=verified_folder(name)
    stages=read(folder/'Browser.json')
    assert list(stages)==['Original','Upgraded','Converted','Restored']
    poses=read(folder/'Shots.json')
    check=read(folder/'Coverage.json')
    assert not check['errors'] and not check['extra'] and check['groups']==179
    import hashlib
    assert hashlib.sha256((ASSETS/'index.json').read_bytes()).hexdigest()==check['indexSha256'],'构件索引有更新，请重新核验'
    files=['Plan.json','Coverage.json','Shots.json','Recovery.json','Browser.json','Traversal.json']
    for key,state in stages.items():
        assert state['receipts'] and not state['issues']
        record=read(folder/(key+'PIE.json'))
        assert not record['errors'] and record['lights']==63
        assert record['streetGlints']==int(key!='Converted')
        assert record['shots']==list(SHOTS)[:3 if key=='Converted' else 24]
        assert set(record['cameraChecks'])==set(record['shots'])
        for camera,reading in record['cameraChecks'].items():
            pose=poses[camera]
            assert reading['alignedFrames']>=16 and math.dist(reading['pos'],pose[:3])<1
            assert abs(reading['pitch']-pose[3])<.1 and abs(reading['fov']-pose[5])<.1
            assert abs((reading['yaw']-pose[4]+180)%360-180)<.1
        if key in ('Upgraded','Restored'):
            assert record['v4']==359 and record['meshes']==21
            assert record['convexHulls']==23 and record['warningPosts']==9
        files.extend([key+'PIE.json',key+'Details.json'])
        files.extend(key+'/'+q+'.png' for q in record['shots'])
    runs=read(folder/'Traversal.json')
    assert len(runs)==11 and {r['route'] for r in runs}==set(WALK)
    for run in runs:
        assert run['ok'] and run['floorTraceCount'] and run['capsuleChecks'] and run['cameraChecks']
        images=list((folder/'Walk'/run['route']).glob(run['runId']+'_*.png'))
        assert images
        files.extend(f.relative_to(folder) for f in images)
    # 新批次先完整落盘。切换之前保留旧批次，避免同一路线混入多次实拍。
    stale=ROOT/'Saved/CityV4/ReviewHistory'/uuid4().hex
    staged=ACCEPT.with_name('Review-'+uuid4().hex)
    assert ACCEPT.resolve()==ACCEPT and ACCEPT.parent==REPORT/'StreetReview'
    assert stale.resolve()==stale and stale.is_relative_to(ROOT/'Saved/CityV4/ReviewHistory')
    assert staged.resolve()==staged and staged.parent==ACCEPT.parent and not staged.exists()
    for f in files:
        assert (folder/f).resolve().is_relative_to(folder) and (staged/f).resolve().is_relative_to(staged)
        copy(folder/f,staged/f)
    source=(folder/'Compare.html').read_text(encoding='utf8')
    (staged/'Compare.html').write_text(source.replace(' · 待人工审阅',' · 同机位实拍'),encoding='utf8')
    if ACCEPT.exists():
        assert (ACCEPT/'Traversal.json').is_file()
        stale.parent.mkdir(exist_ok=True,parents=True)
        ACCEPT.rename(stale)
    try:
        staged.rename(ACCEPT)
    except OSError:
        if stale.exists() and not ACCEPT.exists():
            stale.rename(ACCEPT)
        raise
    for sub in ('RainWeb','AdsWeb','StreetReopen','RoadWeb','AccessWeb','DetailWeb'):
        for file in (ROOT/'Saved/CityV4'/sub).glob('*.png'):
            if file.stem!='Failure':
                copy(file,REPORT/'Workbench'/sub/file.name)
    print('QA',name,'files',len(files),'frames',sum(str(f).endswith('.png') for f in files))

def data():
    stages=read(ACCEPT/'Browser.json')
    for stage,item in stages.items():
        pie=read(ACCEPT/(stage+'PIE.json'))
        item.update({key:pie[key] for key in ('generated','generatedMarkings','streetGlints') if key in pie})
    runs=read(ACCEPT/'Traversal.json')
    walks=[]
    for run in runs:
        folder=ACCEPT/'Walk'/run['route']
        images=sorted(x.name for x in folder.glob(run['runId']+'_*.png'))
        assert images
        walks.append(dict(name=WALK[run['route']],key=run['route'],images=images,meters=round(run['distanceXYCm']/100,2),
                          checks=len(run['checks']),seconds=round(run['seconds'],1),capsule=run['capsuleChecks'],camera=run['cameraChecks']))
    table=read(SOURCE/'meshes.json')
    stats=read(ASSETS/'index.json')['stats']
    assets=[]
    for src in read(SOURCE/'manifest.json')['assets']:
        key=src['id']
        uv=read(ART/'ReleaseUV'/(key+'.json'))
        paid=read(ART/'PBR'/(key+'.json'))
        assert paid['status']=='complete' and paid['observedDelta']==30 and not uv['overlap']['conflict']
        assert not uv['outside_tile_triangles'] and uv['padding']['passed']
        for file in (SOURCE/src['reference'],SOURCE/f'renders/preview/{key}.png',SOURCE/f'renders/pbr/{key}.png',
                     ART/f'UVReview/{key}/checker.png',ART/f'Detail/{key}.png'):
            assert file.exists(),file
        spec=[m for m in table.values() if m['key']==key]
        assets.append(dict(name=src['name'],key=key,shot=MATCH[key],count=src['count'],roles=src['materialRoles'],
                           dims=src['referenceCm'],meshNames=[m['group'] for m in spec],tri=sum(m['triangles'] for m in spec),
                           fill=round(uv['fill']*100,1),small=uv['narrow_charts']['count'],ratio=uv['worst_patch']['stretch']))
    assert len(assets)==14
    main=read(REPORT/'MainRelease.json')
    assert main['accepted'] and main['count']==1 and main['saved']==stages['Upgraded']['objects']
    assert (REPORT/'MainViewport.png').is_file()
    return dict(stages=stages,main=main,stats=stats,walks=walks,meters=round(sum(r['distanceXYCm'] for r in runs)/100,2),
                points=sum(len(r['checks']) for r in runs),assets=assets,shots=SHOTS,
                phases=read(ACCEPT/'UpgradedPIE.json'),time=read(REPORT/'AdsReview/Results.json')['New']['buildMs'])

if __name__=='__main__':
    if not __debug__:
        raise SystemExit('验证需要启用断言')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run',nargs='?',help='最新完整走测的隔离批次名')
    parser.add_argument('--before-models',help='街具三处返修前的隔离批次名')
    parser.add_argument('--before-glints',help='道路灯晕修复前的隔离批次名')
    args=parser.parse_args()
    if args.run:
        collect(args.run)
    if args.before_models:
        retouch(args.before_models,'Upgraded',('Grate','Cabinet','SignalVisor'))
    if args.before_glints:
        retouch(args.before_glints,'Converted',('Night','Approach'))
    summary=data()
    (REPORT/'review-data.js').write_text('window.streetReview='+json.dumps(summary,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
    print('Reviews',len(summary['assets']),len(summary['walks']),summary['meters'])
