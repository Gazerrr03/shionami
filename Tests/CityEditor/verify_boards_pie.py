# 拼接到隔离副本的试装探针。只有测试请求出现时取样。
import sys
import traceback
from pathlib import Path
review=Path(os.environ['SP4_OUT']).resolve()
assert root==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and review.is_relative_to(root/'Saved/StreetQA/StreetReview')
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
import city_runtime as cr
import live_layout as ll
import unified_layout_editor as editor
sys.path.insert(0,str(root/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view,gs
import rain_trial

class AdsCheck:
    frame=0
    pose=[-85,-810,1160,12,46,60]
    def run(self,dt):
        file=review/'Capture.json'
        if not file.is_file():return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or '/UEDPIE_' not in world.get_path_name():return
            pc=gs.get_player_controller(world,0)
            if not pc:return
            request=ll.read_json(file,{})
            name=request['name']
            assert name in ('Baseline','Live','Hidden','New','Cleanup','Param','End','Stored')
            target=review/(name+'.png')
            if self.frame==0:
                u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
                u.SystemLibrary.execute_console_command(world,'t.MaxFPS 40',pc)
                set_view(world,pc,self.pose)
            self.frame+=1
            if self.frame==24:
                assert at_view(world,self.pose)
                actor,=gs.get_all_actors_of_class(world,u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C'))
                batches=[c for c in actor.get_components_by_class(u.StaticMeshComponent)
                         if c.component_has_tag('LiveLayoutCityTrial')]
                command=ll.read_json(ll.ROOT/'city-live.json',{})
                live=cr._live
                registry=[]
                for batch in batches:
                    mesh=batch.get_editor_property('static_mesh')
                    path=mesh.get_path_name()
                    if not path.startswith('/Game/AI_layout/RainLibrary/'):continue
                    assert batch.is_visible()
                    assert batch.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION
                    assert not isinstance(batch,u.InstancedStaticMeshComponent)
                    registry.append((path,list(batch.get_world_location().to_tuple())))
                info=dict(live=bool(live),components=len(batches),ads=len(registry),
                    hidden=sum(not c.is_visible() for c in cr._members(actor,{'rain/architecture/hub/core/skin','rain/architecture/foyer/skin'})),
                    actual=registry,errors=[])
                if not request['active']:
                    assert not batches and not live and not info['hidden'],info
                else:
                    assert live and command['action']=='show'
                    # 检查隐藏前后的每个广告实际静态网格组件平移，单位厘米。
                    remain=list(registry)
                    for item in command.get('ads',[]):
                        part=rain_trial.expand(item)
                        if not part['meshPath'].startswith('/Game/AI_layout/RainLibrary/'):continue
                        p=list(part['position'].values())
                        match=next((k for k,(m,q) in enumerate(remain) if m==part['meshPath'] and max(abs(x-y) for x,y in zip(p,q))<.12),None)
                        if match is None:info['errors'].append(item['id'])
                        else:remain.pop(match)
                    if remain:info['errors'].append(['extra',len(remain)])
                self.info=info
                u.SystemLibrary.execute_console_command(world,'HighResShot 1 filename="'+target.as_posix()+'"',pc)
            if self.frame>340:raise TimeoutError(name)
            if self.frame>=26 and target.exists() and target.read_bytes()[-8:]==bytes.fromhex("49454e44ae426082"):
                file.unlink()
                ll.atomic(review/(name+'.json'),self.info)
                self.frame=0
        except Exception:
            file.unlink(missing_ok=True)
            (review/'Error.txt').write_text(traceback.format_exc(),encoding='utf8')
            self.frame=0


board_probe=AdsCheck()
board_probe.handle=u.register_slate_post_tick_callback(board_probe.run)
