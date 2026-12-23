"""仅供无存档的 E 盘隔离副本，按预览和回执顺序核验星仪街区的实际网格、碰撞、视差材质和三个机位。"""
import math
from pathlib import Path
import sys, time, traceback
import unreal as u
import unified_layout_editor as editor

ll=editor.layout.live_layout
gs=u.GameplayStatics
root=ll.PROJECT
assert root.drive=='E:' and root.name.startswith('LL59_AurelleQA')
assert ll.ROOT==root/'Saved/LiveLayout/NewMap' and not ll.SCENE.exists()
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
sys.path.insert(0,str(root/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view
out=root/'Saved/AurellePIE'
out.mkdir(parents=True,exist_ok=True)
from placement_review import planning_context
assert not planning_context(ll.ROOT)['issues']
components=[]
for i,key in enumerate(['clock','gallery','theatre','patisserie','guild','terrace']):
    origin=[(i%3-1)*4000,4000+4700*(i//3),15]
    components.extend(editor.layout.library_design('aurelle/'+key,origin,'proof')['components'])
design={'components':components}
assert len(components)==921 and len(set(x['id'] for x in components))==921
views=[(-400+dx,3062,182,0,90+math.degrees(math.atan2(dx,303)),62) for dx in [-165,0,165]]
views.extend([(-4400+dx,2970,920,0,90+math.degrees(math.atan2(dx,394)),58) for dx in [-183,0,183]])
views.extend([(-3180,-470,970,8,101,72),(-955,801,613,8,71,69)])
checks={0:['viewmode lit','showflag.Fog 0','showflag.VolumetricFog 0'],
        8:['showflag.Fog 1','showflag.VolumetricFog 1','r.ForceLOD -1'],
        9:['showflag.Specular 0'],10:['showflag.Specular 1','showflag.SkyLighting 0'],
        11:['showflag.SkyLighting 1','showflag.DynamicShadows 0'],
        12:['showflag.DynamicShadows 1','showflag.Atmosphere 0'],
        13:['showflag.Atmosphere 1','viewmode unlit']}
views.extend([views[1]]*6)

class Proof:
    def __init__(self):
        self.stage=0
        self.deadline=time.monotonic()+270
        self.handle=u.register_slate_post_tick_callback(self.tick)
        self.report={'engine':u.SystemLibrary.get_engine_version(),'views':[]}
    def finish(self,error=''):
        u.unregister_slate_post_tick_callback(self.handle)
        ll.atomic(out/'PIE.json',dict(self.report,ok=not error,error=error))
        if error:u.log_error('AU_QA '+error)
        else:u.log('AU_QA_PASS')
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
        assert len(group)==len(cmd['parts'])==len(components)*(12 if preview else 1)
        assert {p['id'].rsplit('/edge-',1)[0] if preview else p['componentId'] for p in cmd['parts']}=={p['id'] for p in components}
        paths=set()
        hits=0
        windows=0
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
            assert all(n.startswith(('MI_AU_','M_AU_')) for n in names),names
            windows+='M_AU_Parallax' in names
        self.report['preview' if preview else 'apply']=dict(requestId=cmd['requestId'],count=len(group),
            solidsWithCollision=hits,meshes=sorted(paths),parallaxComponents=windows,executors=1)
        if not preview:
            assert windows>0 and len(editor.layout.read_scene()['components'])==921
            self.world=world
            self.pc=gs.get_player_controller(world,0)
            for command in ['DisableAllScreenMessages','t.MaxFPS 40','r.ForceLOD 0','r.Streaming.FullyLoadUsedTextures 1']:
                u.SystemLibrary.execute_console_command(world,command,self.pc)
    def tick(self,delta):
        try:
            if time.monotonic()>self.deadline:raise TimeoutError(str(self.stage))
            m=editor.menu
            if not m or not m.registered or m.pending:return
            if self.stage==0:
                assert not m.level.is_in_play_in_editor() and not ll.SCENE.exists()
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
                    self.finish()
                    return
                pose=views[n]
                image=out/f'UE{n}.png'
                if self.frames<1 or not at_view(self.world,pose):
                    set_view(self.world,self.pc,pose)
                    self.frames=1
                    return
                self.frames+=1
                if self.frames==3:
                    for cmd in checks.get(n,[]):u.SystemLibrary.execute_console_command(self.world,cmd,self.pc)
                if self.frames==65:
                    u.SystemLibrary.execute_console_command(self.world,'HighResShot 1 filename="'+image.as_posix()+'"',self.pc)
                if self.frames>66 and image.is_file() and image.read_bytes().endswith(b'IEND\xaeB\x60\x82'):
                    self.report['views'].append(dict(file=image.name,pose=pose,commands=checks.get(n,[])))
                    self.stage+=1
                    self.frames=0
        except Exception:self.finish(traceback.format_exc())
proof=Proof()
