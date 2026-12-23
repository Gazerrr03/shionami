"""仅供无存档的 E 盘隔离副本，按预览和回执顺序核验花园门廊和武昌街景的实际网格、碰撞与材质。"""
import math
from pathlib import Path
import sys, time, traceback
import unreal as u
import unified_layout_editor as editor

ll=editor.layout.live_layout
gs=u.GameplayStatics
root=ll.PROJECT
assert root.drive=='E:' and root.name.startswith('LL59_GardenQA')
assert ll.ROOT==root/'Saved/LiveLayout/NewMap' and not ll.SCENE.exists()
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
sys.path.insert(0,str(root/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view
out=root/'Saved/GardenPIE'
out.mkdir(parents=True,exist_ok=True)
from placement_review import planning_context
assert not planning_context(ll.ROOT)['issues']
from pathlib import Path
groups=[]
used=set()
for plan in [[('garden/gallery',[0,3000,18]),('wuchang/portico',[4500,3000,18]),('wuchang/shade',[650,8400,18])],
             [('wuchang/intersection',[0,3500,18])]]:
    items=[]
    for k,origin in plan:
        items.extend(editor.layout.library_design(k,origin,'gwqa')['components'])
    used.update(o['assetPath'] for o in items)
    groups.append({'components':items})
def include_missing():
    for family in ('garden','wuchang'):
        for f in sorted((root/'Content/LevelControl/BuildLibrary'/family).glob('*.json')):
            rows=editor.layout.library_design(family+'/'+f.stem,[15000+len(used)*300,4000,18],'gwsample')['components']
            if any(c['assetPath'] not in used for c in rows):
                groups[1]['components'].extend(rows)
                used.update(o['assetPath'] for o in rows)
include_missing()
assert len(used)==150
# 首次在新的渲染后端上打开时，先构建派生数据，保持项目正常的蓝图超时和核对逻辑。
resident=[u.load_asset(p) for p in sorted(used)]
assert all(isinstance(m,u.StaticMesh) and m.get_num_triangles(0)>0 for m in resident)
for group in groups:
    assert len({c['id'] for c in group['components']})==len(group['components'])<1000
cameras=[[(80,3900,238,-2,-94,65),(4500,4800,470,-1,-96,68),(650,8520,290,-3,-2,72)],
         [(-1050,4320,470,11,-72,74),(-1450,3870,180,0,-70,71)]]
checks={0:['viewmode lit','showflag.Fog 0','showflag.VolumetricFog 0'],2:['r.ForceLOD -1']}
class Proof:
    def __init__(self):
        self.stage=0
        self.batch=0
        self.deadline=time.monotonic()+270
        self.handle=u.register_slate_post_tick_callback(self.tick)
        self.report={'engine':u.SystemLibrary.get_engine_version(),'views':[]}
    def finish(self,error=''):
        u.unregister_slate_post_tick_callback(self.handle)
        ll.atomic(out/'PIE.json',dict(self.report,ok=not error,error=error))
        if error:u.log_error('GW_QA '+error)
        else:u.log('GW_QA_PASS')
        u.SystemLibrary.quit_editor()
    def receipt(self,m,preview):
        world=m.editor.get_game_world()
        assert m.is_new_map(world)
        cls=u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C')
        actor,=gs.get_all_actors_of_class(world,cls)
        cmd=ll.read_json(ll.COMMAND,{})
        reply=ll.read_json(ll.RECEIPT,{})
        assert cmd['requestId']==reply['requestId'] and cmd['preview']==preview
        assert [p['id'] for p in cmd['parts']]==[p['id'] for p in reply['parts']]
        group=actor.get_editor_property('FrameBuilt' if preview else 'SolidBuilt')
        # 预览针对本次增量，确认回执包括已落位的前一批。
        components=groups[self.batch]['components'] if preview else [
            c for batch in groups[:self.batch+1] for c in batch['components']]
        assert len(group)==len(cmd['parts'])==len(components)*(12 if preview else 1)
        assert {p['id'].rsplit('/edge-',1)[0] if preview else p['componentId'] for p in cmd['parts']}=={p['id'] for p in components}
        paths=set()
        hits=0
        max_error=0
        by_id={o['id']:o for o in components}
        for item,part in zip(group,cmd['parts']):
            hit=item.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION
            assert hit==bool(not preview and part['collidable']),part['id']
            hits+=hit
            if preview:continue
            mesh=item.get_editor_property('static_mesh')
            assert mesh.get_path_name()==part['meshPath'],part['id']
            assert item.is_visible()
            paths.add(mesh.get_name())
            names=[v.get_name() if v else '' for v in item.get_materials()]
            assert names and all(n.startswith(('MI_GW_','M_Rain_Glazing')) for n in names),names
            c=by_id[part['componentId']]
            expected=list(c['positionCm'])
            expected[2]+=c['sizeCm'][2]/2
            got=u.SystemLibrary.get_component_bounds(item)[0].to_tuple()
            max_error=max(max_error,math.dist(got,expected))
            assert max_error<.1,(part['id'],got,expected)
        self.report[('preview' if preview else 'apply')+str(self.batch)]=dict(requestId=cmd['requestId'],count=len(group),
            solidsWithCollision=hits,meshes=sorted(paths),maxErrorCm=max_error,executors=1)
        if not preview:
            assert len(editor.layout.read_scene()['components'])==len(components)
            self.world=world
            self.pc=gs.get_player_controller(world,0)
            for command in ['DisableAllScreenMessages','t.MaxFPS 40','r.ForceLOD 0','r.Streaming.FullyLoadUsedTextures 1']:
                u.SystemLibrary.execute_console_command(world,command,self.pc)
    def tick(self,delta):
        try:
            if time.monotonic()>self.deadline:raise TimeoutError(str(self.stage))
            design=groups[self.batch];views=cameras[self.batch]
            m=editor.menu
            if not m or not m.registered or m.pending:return
            if self.stage==0:
                if self.batch==0:assert not m.level.is_in_play_in_editor() and not ll.SCENE.exists()
                m.queue('preview',design)
                self.stage=1
            elif self.stage==1:
                assert m.ticket and m.preview==design
                self.receipt(m,True)
                m.queue('apply',design)
                self.stage=2
            elif self.stage==2:
                self.receipt(m,False)
                self.frames=0
                self.stage=3
            else:
                n=self.stage-3
                if n==len(views):
                    if self.batch+1<len(groups):
                        self.batch+=1
                        self.stage=0
                    else:self.finish()
                    return
                pose=views[n]
                image=out/f'UE{self.batch}_{n}.png'
                if self.frames<1 or not at_view(self.world,pose):
                    set_view(self.world,self.pc,pose)
                    self.frames=1
                    return
                self.frames+=1
                if self.frames==3:
                    for cmd in checks.get(n,[]):u.SystemLibrary.execute_console_command(self.world,cmd,self.pc)
                if self.frames==115:
                    u.SystemLibrary.execute_console_command(self.world,'HighResShot 1 filename="'+image.as_posix()+'"',self.pc)
                if self.frames>116 and image.is_file() and image.read_bytes().endswith(b'IEND\xaeB\x60\x82'):
                    self.report['views'].append(dict(file=image.name,pose=pose,commands=checks.get(n,[])))
                    self.stage+=1
                    self.frames=0
        except Exception:self.finish(traceback.format_exc())
proof=Proof()
