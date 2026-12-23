"""从独立 QA 工程根路径运行，实际装配测试支持指定已编译的 Scene.json。"""
from pathlib import Path
import sys,re,math,json,time
qa=Path(__file__).resolve().parents[2]
assert qa==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213')
sys.path.insert(0,str(qa/"Scripts/LevelControl"))
import live_layout as ll, placement_review
run=sys.argv[1]
assert re.fullmatch(r'Lift_[a-zA-Z0-9_]{1,30}',run) and qa==ll.PROJECT
folder=qa/"Saved/CityEditor"/run
def read(p):return json.loads(p.read_text('utf-8-sig'))
assert (folder/'ready.json').is_file() and not (folder/"exit.json").exists()
original=read(ll.SCENE)
base=placement_review.planning_context(ll.ROOT)
assert not base['issues'] and not base['moves'] and not base['sketch']['shapes']
stage=ll.stage_scene_restore
def probe(key,action,**args):
    path=folder/(key+'.json')
    assert not path.exists()
    ll.atomic(folder/'probe.json',dict(key=key,action=action,**args))
    end=time.monotonic()+190
    while not path.exists():
        if time.monotonic()>end or (folder/'exit.json').exists():raise TimeoutError(key)
        time.sleep(.1)
    r=read(path)
    if not r['ok']:raise AssertionError(r.get('error'))
    print(key,'ok',r.get('count',''),r.get('pieces',''),flush=True)
    return r
def submit(key,scene,stager=stage):
    for pre in (True,False):
        ll.stage_scene_restore=stager
        try:r=ll.submit(scene,preview=pre,persist=False,timeout=55,expected_base=base["revisions"])
        finally:ll.stage_scene_restore=stage
        ll.atomic(folder/(key+('Preview' if pre else 'Applied')+'.json'),r)
        print(key,pre,r.get("elapsedSeconds"),flush=True)
    report=read(ll.ROOT/'asset-material-result.json')
    assert report['requestId']==r['requestId']
    ll.atomic(folder/(key+'Materials.json'),report)
    return report
def fixture():
    stops=[dict(floor=k,zCm=z) for k,z in [(1,3),(3,753),(6,1878)]]
    rows=[]
    def row(p,d,material):
        rows.append([f"fixture/{len(rows)}",material,"box",*p,*d,0,1,True])
    for stop in stops:
        z=stop["zCm"]
        row([0,-390,z-8],[620,520,16],"floor")
        if stop==stops[0]:row([0,0,z-8],[260,260,16],"floor")
        for side in (-1,1):
            row([100*side,-125,z+108],[60,10,216],"base")
        row([0,-125,z+239],[260,10,46],"base")
    row([0,125,1090],[260,10,2200],"base")
    for x in (-125,125):row([x,0,1090],[10,240,2200],"base")
    for z,h in ((509,488),(1446,864),(2202,124)):
        row([0,-125,z],[260,10,h],"base")
    name='qa/test_elevator'
    scene={"components":[dict(id=name,kind='box',positionCm=[0,0,180],sizeCm=[260,260,2200])]}
    spec=dict(origin=[0,0,180],yaw=0,collision=True,count=len(rows),rooms=0,roles=["base","floor"],
           style=dict(material="stone",color="#CECDCC",accent="#CB9F54"),modules=json.dumps(rows),
           lifts=[dict(id="lift1",xCm=0,yCm=0,yawDegrees=0,stops=stops)])
    def inject(payload,scene):
        if not payload.get('preview'):
            payload.update(cityBuildings={name:spec},cityInstances=spec["count"])
        return stage(payload,scene)
    return scene,inject
def main():
    if len(sys.argv)>2:
        scene=read(Path(sys.argv[2]))
        setup=stage
    else:scene,setup=fixture()
    report=submit("Test",scene,setup)
    src=read(ll.ROOT/'material-source.json')
    stops=next(l['stops'] for b in src['cityBuildings'].values() for l in b.get('lifts',[]))
    inv=probe("Installed","inventory")
    assert report["cityLifts"]==inv["count"]>0 and report["cityLiftStops"]>=len(stops)
    if '--walk-keys' in sys.argv:
        assert inv["walk"]==1 and report["cityWalkEnabled"]
        probe("WalkKeys","keys",stops=stops)
        return
    failures=[]
    try:
        result=probe("Ride","ride",stops=stops)
        print("travel",len(result['up']),len(result['down']))
        probe("Recall","ride",stops=stops,recall=True)
    except Exception as e:failures.append(str(e))
    if len(sys.argv)>2 and "--only-lift" not in sys.argv:
        b=scene['components'][0]
        theta=math.radians(b['yawDegrees'])
        ox,oy,oz=b["positionCm"]
        def pos(x,y,z):
            return [ox+math.cos(theta)*x-math.sin(theta)*y,oy+math.sin(theta)*x+math.cos(theta)*y,oz+z]
        path=[pos(950,267,3),pos(950,58,3)]
        for front,turn,landing in ((3,186,369),(369,588.5,808)):
            path.extend([pos(1032.5,58,front),pos(1032.5,-453,turn),pos(867.5,-453,turn),pos(867.5,58,landing)])
        path.extend([pos(950,58,808),pos(950,267,808)])
        path+=list(reversed(path[:-1]))
        try:probe("Stairs","stairs",path=path,yaw=b["yawDegrees"]-90)
        except Exception as e:failures.append(str(e))
    if failures:raise AssertionError(failures)
try:main()
finally:
    try:
        submit("Clean",dict(components=[dict(id='qa/baseline',kind='box',positionCm=[0,0,0],sizeCm=[100,100,100])]))
        inv=probe("Removed","inventory")
        assert inv['count']==inv['pieces']==inv['walk']==0 and inv['pawn']=='DefaultPawn'
    finally:
        try:
            submit("Restore",original)
            inv=probe("Restored","inventory")
            assert inv['count']==inv['pieces']==inv['walk']==0 and inv['pawn']=='DefaultPawn'
            assert placement_review.planning_context(ll.ROOT)["revisions"]==base["revisions"]
        finally:ll.atomic(folder/"probe.json",dict(key="Quit",action="quit"))

