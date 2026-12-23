"""UE 隔离副本的街具 LOD 对照。读取真实网格和碰撞，采样固定视角的 RHI 计数。"""
from collections import Counter
import json
import math
import os
from pathlib import Path
import shutil
import sys
import time
import traceback
import unreal as u
import unified_layout_editor as editor
import live_layout as ll

qa = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
assert qa==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and os.environ['LL59_EXPORT_TEST']==str(qa)
out=Path(os.environ['SP4_OUT']).resolve()
assert out.is_relative_to(qa/'Saved/StreetQA/StreetReview') and '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
assert ll.PROJECT == qa and ll.ROOT.resolve() == qa/'Saved/LiveLayout/NewMap'
sys.path.insert(0,str(qa/'ArtSource/RainCrossing'))
from view_ue import set_view,at_view,gs

request=out/'Shot.json'
shots=json.loads((out/'Shots.json').read_text(encoding='utf8'))
shots.update(Avenue=[1945,-124,231,4,-3,64],Sidewalk=[2350,1256,163,0,1.8,61],
             Centre=[-375,105,628,-7,-3,73],Gutter=[1930,680,126,-12,10,63])
actor_path='/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C'


class StreetLodReview:
    active = False

    def begin(self,world,pc):
        req=ll.read_json(request,{})
        cmd=ll.read_json(ll.COMMAND,{})
        receipt=ll.read_json(ll.RECEIPT,{})
        assert req['phase']=='Upgraded' and req['requestId']==receipt['requestId']==cmd['requestId']
        assert not cmd['preview'] and len(cmd['parts'])==len(receipt['parts'])
        actor,=gs.get_all_actors_of_class(world,u.load_class(None,actor_path))
        solids=actor.get_editor_property('SolidBuilt')
        assert len(solids)==len(cmd['parts']) and not actor.get_editor_property('FrameBuilt')
        assert len(cmd['localLights'])==63
        u.SystemLibrary.execute_console_command(world,'Editor.AsyncTextureCompilationFinishAll',pc)
        u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
        u.SystemLibrary.execute_console_command(world,'t.MaxFPS 0',pc)
        self.components=[]
        expected={v['assetPath']:v for f in ('FBX','Supports') for v in ll.read_json(out/(f+'.json'),{}).values()}
        self.report=dict(shots=[],views={},errors=[],meshes={},engine=u.SystemLibrary.get_engine_version(),
                         viewport=list(pc.get_viewport_size()),csvSamples=150,activeSlots=0)
        for part,c in zip(cmd['parts'],solids):
            if not part['meshPath'].startswith('/Game/AI_layout/StreetPropsV4/'):
                continue
            ob=c.get_editor_property('static_mesh')
            assert ob and ob.get_path_name()==part['meshPath'] and c.is_visible()
            assert (c.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION)==part['collidable']
            self.components.append(c)
            self.report['activeSlots']+=c.get_num_materials()
            name=ob.get_name()
            if name not in self.report['meshes']:
                # PIE 内编辑器子系统禁止读 LOD。直接查询已交给渲染器的 UStaticMesh。
                n=ob.get_num_lods()
                assert 1<=n<=8 and ob.get_num_triangles(0)==expected[part['meshPath']]['triangles'],name
                self.report['meshes'][name]=dict(uses=0,
                    triangles=[ob.get_num_triangles(i) for i in range(n)],
                    vertices=[ob.get_num_vertices(i) for i in range(n)],
                    sections=[ob.get_num_sections(i) for i in range(n)])
            self.report['meshes'][name]['uses']+=1
        assert len(self.components)==359 and len(self.report['meshes'])==21
        changed={k+'.uasset' for k,v in self.report['meshes'].items() if len(v['triangles'])>1}
        self.report['changed']=sorted(changed)
        if req['full']:
            assert changed==set(ll.read_json(out/'LodManifest.json',{})),changed
        self.active=True
        # 先比较全景、再对照沿街细长物体和贴地近景。同一 PIE 下交替改变顺序。
        self.views=[]
        cameras=['Night','Avenue','Sidewalk','Approach','Centre','Gutter','LampStreet','LampHood',
                 'RailAlong','RailJoint','Bollard','Lid','Grate','Flag','Crossing'] if req['full'] else ['Night']
        for i,key in enumerate(cameras):
            for mode in (['Full','Auto'] if i%2==0 else ['Auto','Full']):
                self.views.append((key,mode,key in ('Night','Avenue','Sidewalk','Approach')))
        self.start_view(world,pc)

    def start_view(self,world,pc):
        self.key,self.mode,self.measure=self.views.pop(0)
        self.label=self.key+'_'+self.mode
        self.photo=out/(self.label+'.png')
        self.csvname='Street_'+out.name+'_'+self.label
        self.csv=qa/'Saved/Profiling/CSV'/(self.csvname+'.csv')
        assert not self.csv.exists()
        for c in self.components:
            c.set_forced_lod_model(1 if self.mode=='Full' else 0)
        self.pose=shots[self.key]
        set_view(world,pc,self.pose)
        self.frames=0
        self.deadline=time.monotonic()+60
        self.started=False
        self.sent=False
        self.t=gs.get_time_seconds(world)

    def tick(self,_):
        if not self.active and not request.exists():
            return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or '/UEDPIE_' not in world.get_path_name():
                return
            pc=gs.get_player_controller(world,0)
            if not pc:return
            if not self.active:
                self.begin(world,pc)
                return
            if time.monotonic()>self.deadline:
                raise TimeoutError(self.label)
            t=gs.get_time_seconds(world)
            if t<=self.t:return
            self.t=t
            if not at_view(world,self.pose):
                if self.started or self.sent:raise RuntimeError('采样中相机变化 '+self.label)
                self.frames=0
                set_view(world,pc,self.pose)
                return
            self.frames+=1
            if self.measure:
                if self.frames==84:
                    u.SystemLibrary.execute_console_command(world,'CsvProfile STARTFILE='+self.csvname,pc)
                    u.SystemLibrary.execute_console_command(world,'CsvProfile FRAMES=150',pc)
                    self.started=True
                if self.frames<262:return
            elif self.frames<42:return
            if not self.sent:
                self.sent=True
                u.SystemLibrary.execute_console_command(world,'HighResShot 1 filename="'+self.photo.as_posix()+'"',pc)
                return
            if not self.photo.is_file() or self.photo.read_bytes()[-8:]!=bytes.fromhex('49454e44ae426082'):return
            info=dict(key=self.key,mode=self.mode,pose=self.pose,stable=self.frames)
            if self.measure:
                if not self.csv.is_file() or self.csv.stat().st_size<256:
                    if self.frames<340:return
                    raise RuntimeError('未生成性能采样文件 '+self.csvname)
                shutil.copy2(self.csv,out/(self.label+'.csv'))
                info['capture']=self.label+'.csv'
            self.report['views'][self.label]=info
            self.report['shots'].append(self.label)
            ll.atomic(out/'ReviewProgress.json',self.report)
            if self.views:
                self.start_view(world,pc)
            else:
                for c in self.components:c.set_forced_lod_model(0)
                self.active=False
                request.unlink()
                ll.atomic(out/'UpgradedPIE.json',self.report)
        except Exception:
            ll.atomic(out/'Partial.json',self.report if hasattr(self,'report') else {})
            (out/'Error.txt').write_text(traceback.format_exc(),encoding='utf8')
            self.active=False
            request.unlink(missing_ok=True)


probe=StreetLodReview()
probe.handle=u.register_slate_post_tick_callback(probe.tick)
