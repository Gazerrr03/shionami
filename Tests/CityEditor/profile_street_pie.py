"""独立性能探针，只由验收副本的 export_qa_ue.py 拼接执行。"""
import json
import math
import os
from pathlib import Path
import sys
import time
import traceback
from collections import Counter
import unreal as u

qa = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
assert qa == Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and os.environ['LL59_EXPORT_TEST'] == str(qa)
out = Path(os.environ['SP4_OUT']).resolve()
assert out.is_relative_to(qa/'Saved/StreetQA/StreetReview')
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
import unified_layout_editor as editor
import live_layout as ll
import live_layout_reflection as refl
sys.path.insert(0, str(qa/'ArtSource/RainCrossing'))
from view_ue import set_view, at_view, gs

assert ll.PROJECT == qa and ll.ROOT.resolve() == qa/'Saved/LiveLayout/NewMap'
shots = json.loads((out/'Shots.json').read_text(encoding='utf8'))
request = out/'Shot.json'
executor_path = '/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C'
settings = [('Night', False, 360), ('Night', True, 360), ('Cabinet', True, 360)]


def find_scene(world, req):
    """用蓝图实际组件统计街组、网格、材质槽和可碰撞组件。"""
    cmd = ll.read_json(ll.COMMAND,{})
    rec = ll.read_json(ll.RECEIPT,{})
    assert req['requestId'] == cmd['requestId'] == rec['requestId']
    assert not cmd['preview'] and [p['id'] for p in cmd['parts']] == [p['id'] for p in rec['parts']]
    actor, = gs.get_all_actors_of_class(world, u.load_class(None, executor_path))
    solids = actor.get_editor_property('SolidBuilt')
    assert len(solids) == len(cmd['parts']) and not actor.get_editor_property('FrameBuilt')
    meshes,materials = Counter(), Counter()
    collidable = 0
    for part, comp in zip(cmd['parts'], solids):
        if not part['componentId'].startswith('rain/street/'):
            continue
        mesh = comp.get_editor_property('static_mesh')
        assert mesh and comp.is_visible() and mesh.get_path_name() == part['meshPath']
        meshes[mesh.get_path_name()] += 1
        collidable += int(comp.get_collision_enabled() != u.CollisionEnabled.NO_COLLISION)
        for i in range(comp.get_num_materials()):
            mat = comp.get_material(i)
            materials[mat.get_path_name() if mat else 'empty'] += 1
    updated = req['phase'].startswith('Upgraded')
    batch = {k:n for k,n in meshes.items() if k.startswith('/Game/AI_layout/StreetPropsV4/')}
    assert sum(meshes.values()) == (404 if updated else 343)
    assert len(batch) == (21 if updated else 0) and sum(batch.values()) == (359 if updated else 0)
    assert len(cmd['localLights']) == 63
    return dict(phase=req['phase'], engine=u.SystemLibrary.get_engine_version(), street=sum(meshes.values()),
                collidable=collidable, uniqueMeshes=len(meshes), meshes=meshes, materialSlots=sum(materials.values()),
                uniqueMaterials=len(materials), lightCount=len(cmd['localLights']), errors=[], shots=[], results=[])


def reflections():
    if not refl.session:
        raise RuntimeError('雨街反射未激活')
    return refl.session['count']


def swing(shot, idx, total):
    """在相同起点往复平移，近景缩小摆幅，避免相机进入街具。"""
    angle = 2*math.pi*idx/total
    s = math.sin(angle)
    x,y,z,pitch,yaw,_ = shots[shot]
    d = 105 if shot == 'Night' else 30
    a = math.radians(yaw)
    return u.Vector(x+d*math.sin(a)*s, y-d*math.cos(a)*s, z), u.Rotator(roll=0,pitch=pitch,yaw=yaw+3.6*s)


class ProfileStreet:
    report = None

    def begin(self, world, pc):
        shot,self.moving,self.n = settings[self.index]
        self.camera = shot
        self.pose = shots[shot]
        self.tag = shot + ('Move' if self.moving else 'Still')
        self.pawn = gs.get_player_pawn(world, 0)
        assert self.pawn and self.pawn.get_class().get_name() == 'DefaultPawn'
        self.samples = []
        self.warm = 0
        self.last_game = gs.get_time_seconds(world)
        self.deadline = time.monotonic()+95
        self.start = None
        self.resets = 0
        self.bad = 0
        set_view(world, pc, self.pose)
        u.SystemLibrary.execute_console_command(world,'t.MaxFPS 0',pc)

    def end(self, world, pc, game):
        a = sorted(self.samples)
        pct = lambda f: round(a[math.ceil(f*len(a))-1],3)
        result = dict(case=self.tag,pose=self.pose,moving=self.moving,viewport=list(pc.get_viewport_size()),
                      elapsedGame=round(game-self.start_game,4),elapsedWall=round(sum(a)*.001,4),
                      frames=len(a),fps=round(1000*len(a)/sum(a),2),medianMs=pct(.5),p95Ms=pct(.95),
                      p99Ms=pct(.99),over33Ms=sum(t>1000/30 for t in a),warmup=90,resets=self.resets,
                      reflectionUpdates=reflections()-self.firstReflection,
                      samplesMs=[round(n,4) for n in self.samples])
        assert result['frames'] == self.n
        self.report['results'].append(result)
        assert refl.session
        self.report['reflection'] = dict(width=refl.session['spec']['width'],height=refl.session['spec']['height'],
                                         maxHz=refl.session['spec']['maxHz'])
        self.report['shots'].append(self.tag)
        phase = self.report['phase']
        ll.atomic(out/(phase+'Progress.json'),self.report)
        # 诊断放在计时区间之外，避免把资源枚举开销算入相邻镜头。
        if phase.startswith('Upgraded') and self.tag in ('NightStill','CabinetMove'):
            u.log('LL59_TEX_START '+phase+' '+self.tag)
            u.SystemLibrary.execute_console_command(world,'ListTextures -CSV',pc)
            u.log('LL59_TEX_END '+phase+' '+self.tag)
        self.index += 1
        if self.index < len(settings):
            self.begin(world,pc)
        else:
            u.SystemLibrary.execute_console_command(world,'t.MaxFPS 40',pc)
            request.unlink()
            ll.atomic(out/(phase+'PIE.json'),self.report)
            self.report = None

    def tick(self, _):
        if self.report is None and not request.exists():
            return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or '/UEDPIE_' not in world.get_path_name():
                return
            pc=gs.get_player_controller(world,0)
            if not pc:
                return
            if self.report is None:
                req=ll.read_json(request,{})
                assert req['phase'] in ('Original','Original2','Upgraded','Upgraded2')
                u.SystemLibrary.execute_console_command(world,'Editor.AsyncTextureCompilationFinishAll',pc)
                self.report=find_scene(world,req)
                self.index=0
                self.begin(world,pc)
                return
            now=time.perf_counter()
            if time.monotonic()>self.deadline:
                raise TimeoutError(self.tag)
            game=gs.get_time_seconds(world)
            if game<=self.last_game:
                return
            self.last_game=game
            if self.warm<90:
                if not at_view(world,self.pose):
                    self.warm=0
                    self.resets+=1
                    if self.resets%8==0:
                        set_view(world,pc,self.pose)
                    return
                self.warm+=1
                return
            if self.start is not None:
                self.samples.append(1000*(now-self.start))
            else:
                self.start_game=game
                self.firstReflection=reflections()
            self.start=now
            manager=gs.get_player_camera_manager(world,0)
            loc,rot=swing(self.camera,len(self.samples) if self.moving else 0,self.n)
            pos=manager.get_camera_location().to_tuple()
            if (math.dist(pos,loc.to_tuple())>=1 or
                    abs((manager.get_camera_rotation().yaw-rot.yaw+180)%360-180)>=.1 or
                    abs(manager.get_camera_rotation().pitch-rot.pitch)>=.1 or
                    abs(manager.get_fov_angle()-self.pose[5])>=.1):
                self.bad+=1
            if len(self.samples)>=self.n:
                if self.bad:
                    self.report['errors'].append([self.tag,'missed camera',self.bad])
                self.end(world,pc,game)
            elif self.moving:
                loc,rot=swing(self.camera,len(self.samples)+1,self.n)
                self.pawn.set_actor_location(loc,False,True)
                pc.set_control_rotation(rot)
        except Exception:
            (out/'Error.txt').write_text(traceback.format_exc(),encoding='utf8')
            request.unlink(missing_ok=True)
            self.report=None


probe=ProfileStreet()
probe.handle=u.register_slate_post_tick_callback(probe.tick)
