"""仅在指定的离屏副本中跑真实 Character 移动及玩家标记回传，不改地图资产。"""
import os
import time
import traceback
import unreal as u
import unified_layout_editor as editor
import playtest
import draft_workspace
import level_follow

ll = editor.layout.live_layout
assert ll.PROJECT.drive == 'E:' and ll.PROJECT.name.startswith('LL59_ExportQA_Block_')
assert os.environ.get('LL59_EXPORT_TEST') == str(ll.PROJECT)
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
folder = ll.PROJECT/'Saved/Temp'
started = time.monotonic()
job = {}
GS = u.GameplayStatics


def finish(value):
    u.unregister_slate_post_tick_callback(handle)
    ll.atomic(folder/'PlaytestUE.json', value)
    (folder/'ExportQA.done').touch()


def call(action, **args):
    return playtest.dispatch(job['ws'], dict(action=action, **args), job['scope'])


def tick(_):
    try:
        if time.monotonic()-started > 85:
            raise TimeoutError(str(playtest.status(ll.ROOT))[:300])
        menu = editor.menu
        if not menu or not menu.registered or not menu.last_package:
            return
        if not job:
            job.update(ws=draft_workspace.Workspace(), scope=level_follow.current()['scope'])
            draft = job['ws'].load()
            work = call('start', draftId=draft['draftId'], revision=draft['revision'])
            job['id'] = work['id']
            return
        if job.get('ending'):
            result = call('status')
            if result['phase'] not in ('empty','finished'):
                return
            assert result['id'] == job['id'] and result['phase']=='finished', result
            assert result['distanceCm'] > 50 and len(result['points']) > 2, str(result)[:320]
            assert any(e['kind']=='player' for e in result['events']), result
            finish(dict(status='PASS', **result))
            return
        world = menu.editor.get_game_world()
        if not world or GS.get_time_seconds(world)<2:
            return
        pawn = GS.get_player_pawn(world, 0)
        if not isinstance(pawn, u.Character):
            assert not call('status')['points'], '飞行视角不能记为真人行走'
            if not pawn:
                return
            cls = u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
            actor, = GS.get_all_actors_of_class(world, cls)
            comp = actor.get_component_by_class(u.CityLiftWalkComponent)
            if not comp:
                return
            if not job.get('prepared'):
                floor = next((a for a in GS.get_all_actors_of_class(world,u.StaticMeshActor) if a.get_name().startswith('Floor')),None)
                origin, extent = floor.get_actor_bounds(False) if floor else (u.Vector(),u.Vector())
                pawn.set_actor_location(u.Vector(origin.x-300,origin.y,origin.z+extent.z+300),False,True)
                job['prepared'] = True
                return
            if not comp.toggle_walking():
                raise RuntimeError('F6 角色没有落脚面 '+str(pawn.get_actor_location()))
            return
        t = GS.get_time_seconds(world)
        age = t-job.setdefault('walk',t)
        if age < 1.5:
            pawn.add_movement_input(u.Vector(1,0,0),1,True)
        if age>.35 and not job.get('marked') and call('status')['phase']=='recording':
            call('mark',id=job['id'])
            job['marked'] = True
        if age>2.4:
            job['ending'] = True
            menu.level.editor_request_end_play()
    except Exception:
        finish(dict(status='FAIL',error=traceback.format_exc()))


handle = u.register_slate_post_tick_callback(tick)
