"""在一局真实 PIE 里保留玩家、无关实体、未提交草案，实走门洞和坡面。"""
import os
import time
import traceback
import uuid
import unreal as u
import unified_layout_editor as editor
import playtest
import draft_workspace
import level_follow
import level_play_edit
import play_edit
ll=editor.layout.live_layout
assert ll.PROJECT.drive=='E:' and ll.PROJECT.name.startswith('LL59_ExportQA_Block_')
assert os.environ.get('LL59_EXPORT_TEST')==str(ll.PROJECT)
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
folder=ll.PROJECT/'Saved/Temp'
GS=u.GameplayStatics
began=time.monotonic()
job={}
browser=os.environ.get('LL59_WEB_SYNC')=='1'
report=dict(actions=[],walk=[],style=os.environ['LL59_STYLE'])
def finish(status,**args):
    u.unregister_slate_post_tick_callback(handle)
    ll.atomic(folder/'PlaytestUE.json',dict(status=status,**report,**args))
    (folder/'ExportQA.done').touch()

def call(action,**args):
    return playtest.dispatch(job['ws'],dict(action=action,**args),job['scope'])

def send(text,target=None,expected=True):
    d=job['ws'].load()
    n=len(report['actions'])
    if n<4:
        import level_playtest_editor as recorder
        import play_voice
        pc=GS.get_player_controller(job['pawn'],0)
        run=recorder._recorder.run
        aim=level_play_edit.anchor(job['actor'],job['pawn'],pc,run)
        if n==3:
            report['rampAim']=aim
        if target:
            assert aim['target']==target,aim
        play_voice.submit(ll.read_json(folder/'Synthetic.json',[])[n],run,aim)
        item=ll.read_json(ll.ROOT/'Playtest/edit.json',{})
        job.update(wait=item['opId'],expected=expected)
        return
    item=call('edit',text=text,target=target,id=job['id'],opId=uuid.uuid4().hex,draftId=d['draftId'],revision=d['revision'])
    assert item==call('edit',text=text,target=target,id=job['id'],opId=item['opId'],draftId=d['draftId'],revision=d['revision'])
    job.update(wait=item['opId'],expected=expected)

def tick(delta):
    try:
        if time.monotonic()-began>80:
            raise TimeoutError(str(call('status'))[:300])
        menu=editor.menu
        if not menu or not menu.registered or not menu.last_package:
            return
        if not job:
            if browser and not (folder/'WebStart.ready').exists():
                (folder/'WebStart.ready').touch()
            job.update(ws=draft_workspace.Workspace(),scope=level_follow.current()['scope'])
            if browser:
                return
            d=job['ws'].load()
            work=call('start',draftId=d['draftId'],revision=d['revision'],live=True)
            job['id']=work['id']
            return
        data=call('status')
        if browser and not job.get('id'):
            if data['phase']=='starting' or data['phase']=='waiting':
                job['id']=data['id']
            return
        if job.get('ending'):
            if data['phase']=='finished':
                assert data['distanceCm']>1100 and data['segments']==1,data['distanceCm']
                finish('PASS',distanceCm=data['distanceCm'],character=data['character'],seconds=data['seconds'])
            return
        world=menu.editor.get_game_world()
        if not world or GS.get_time_seconds(world)<1.5:
            return
        pawn=GS.get_player_pawn(world,0)
        cls=u.load_class(None,"/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
        actor,=GS.get_all_actors_of_class(world,cls)
        if not isinstance(pawn,u.Character):
            comp=actor.get_component_by_class(u.CityLiftWalkComponent)
            if not comp or not pawn:
                return
            if not job.get('prepared'):
                pawn.set_actor_location(u.Vector(-800,0,800),False,True)
                job['prepared']=True
                return
            assert comp.toggle_walking(),'cannot walk'
            return
        if data['phase']!='recording':
            return
        p=pawn.get_actor_location()
        if not job.get('actor'):
            job.update(actor=actor,pawn=pawn,base=actor.get_editor_property('SolidBuilt')[0])
            import level_playtest_editor as recorder
            report['aim']=level_play_edit.anchor(actor,pawn,GS.get_player_controller(world,0),recorder._recorder.run)
        assert actor==job['actor'] and pawn==job['pawn'] and actor.get_editor_property('SolidBuilt')[0]==job['base']
        assert p.z>550, str(p)
        if job.get('wait'):
            edit=data.get('liveEdit',{})
            if edit.get('opId')!=job['wait']:
                return
            job.pop('wait')
            report['actions'].append(edit)
            assert edit['ok']==job['expected'],edit
            current=ll.read_json(ll.SCENE,{})
            d=job['ws'].load()
            assert d['objects']['spare']['positionCm'][0]==-950 and current['components'][-1]['positionCm'][0]==-1000
            assert all(d['objects'][c['id']]==c for c in current['components'][:-1])
            if edit['ok']:
                assert edit['blueprintId']==current['layoutRevision']==edit['opId']
            return
        n=len(report['actions'])
        if n==0 and browser:
            if data.get('liveEdit'):
                job.update(wait=data['liveEdit']['opId'],expected=True)
        elif n==0:
            send('把这扇门加宽三十厘米','entry')
        elif n==1:
            send('再宽20厘米')
        elif n==2:
            send('撤回')
        elif n==3 and p.x<-352:
            pawn.add_movement_input(u.Vector(1,0,0),1,True)
        elif n==3 and not job.get('look'):
            GS.get_player_controller(world,0).set_control_rotation(u.Rotator(0,-19,0))
            job['look']=True
        elif n==3:
            send('把眼前的楼梯换成两米宽的坡道','rise')
        elif n==4 and p.x<0 or n==5 and p.x<475:
            pawn.add_movement_input(u.Vector(1,0,0),1,True)
            if not report['walk'] or p.x-report['walk'][-1][0]>60:
                report['walk'].append([round(v,1) for v in p.to_tuple()])
        elif n==4:
            assert p.z>610
            send('撤回',expected=False)
        elif n==5:
            d=job['ws'].load()
            spare=dict(d['objects']['spare'],editorLabel='保留这次手工编辑')
            job['ws'].perform(dict(action='patch',opId=uuid.uuid4().hex,put=[spare],remove=[],
                draftId=d['draftId'],revision=d['revision'],versions={'spare':d['versions'].get('spare',0)}))
            assert p.z>685 and '支撑' in report['actions'][-1]['message']
            send('撤回')
        else:
            d=job['ws'].load()
            assert d['objects']['spare']['editorLabel']=='保留这次手工编辑'
            report['preservedInterveningEdit']=True
            assert d['objects']['rise']['kind']=='stairs' and d['objects']['entry']['openingWidthCm']==140
            if browser and not (folder/'WebSync.done').exists():
                return
            job['ending']=True
            menu.level.editor_request_end_play()
    except Exception:
        finish('FAIL',error=traceback.format_exc())
handle=u.register_slate_post_tick_callback(tick)
