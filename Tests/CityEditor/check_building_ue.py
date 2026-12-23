"""隔离副本的 UE 5.9 实景验收探针。只做截图、只读统计、第三人称测试和退出。"""
from pathlib import Path
import json
import math
import os
import re
import sys
import time
import traceback

import unreal as u
import unified_layout_editor
import city_runtime
import city_building
import live_layout as ll

assert os.environ.get('LL_CITY_QA') == str(ll.PROJECT)
assert ll.PROJECT.drive == 'E:' and ll.PROJECT.name.startswith('LL59_CityEditor_')
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
sys.path.insert(0, str(ll.PROJECT/'ArtSource/RainCrossing'))
sys.path.insert(0, str(ll.PROJECT/'Tests/RainTraversal'))
sys.path.insert(0, str(ll.PROJECT/'Tests/CityEditor'))
from instance_geometry import inspect_instances
from view_ue import StreetView, set_view, at_view, gs
import rain_traversal as rt

folder = ll.PROJECT/'Saved/CityEditor'/os.environ['LL_CITY_RUN']
assert not folder.exists()
folder.mkdir(parents=True)
read = lambda name: ll.read_json(ll.ROOT/name,{})
MASTER = '/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster'
FACADE = ll.read_json(ll.PROJECT/'ArtSource/CityEditor/FacadeMeshes.json',{})['assets']
MESHES = {**city_building.UNITS,**{'kit:'+key:m['assetPath'] for key,m in FACADE.items()}}
SLOTS = {'LL_Facade_AB':'MI_CE_Facade','LL_Glazing':'M_CE_Glass','LL_Lumina':'M_CE_Light'}


def verify(actor, ids):
    cmd, receipt = read('command.json'), read('receipt.json')
    assert cmd['requestId'] == receipt['requestId']
    assert [p['id'] for p in receipt['parts']] == [p['id'] for p in cmd['parts']]
    solids = actor.get_editor_property('SolidBuilt')
    summary = dict(requestId=cmd['requestId'], parts=len(receipt['parts']), solids=len(solids),
                   preview=cmd['preview'], frames=len(actor.get_editor_property('FrameBuilt')))
    if cmd['preview']:
        assert summary['frames'] == summary['parts']
        assert all(c.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION for c in actor.get_editor_property('FrameBuilt'))
        return summary
    assert len(solids)==len(cmd['parts'])
    anchors = {p['componentId']:c for p,c in zip(cmd['parts'],solids)}
    summary['members'] = {k:dict(visible=anchors[k].is_visible(), collision=str(anchors[k].get_collision_enabled()),
        materials=[mat.get_path_name() if mat else '' for mat in anchors[k].get_materials()]) for k in ids if k in anchors}
    lib = u.CityBuildingLibrary
    report = read('asset-material-result.json')
    assert report.get('requestId') == cmd['requestId']
    builds = read('material-source.json').get('cityBuildings',{})
    built = city_runtime._batches(actor)
    summary.update(materials=report,batches=len(built),trialBatches=len(city_runtime._batches(actor,True)),
                   instances=lib.count_building_instances(actor,False),trial=lib.count_building_instances(actor,True))
    assert summary['instances']==sum(b['count'] for b in builds.values())
    assert all(c.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION for c in city_runtime._batches(actor,True))
    ordered = []
    for key, spec in builds.items():
        anchor=anchors[key]
        assert not anchor.is_visible() and anchor.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION
        batches=[c for c in built if c.get_attach_parent()==anchor]
        expected=[]
        actual=[]
        a=math.radians(spec['yaw'])
        co,si=math.cos(a),math.sin(a)
        ox,oy,oz=spec['origin']
        samples = []
        slots_checked = 0
        for _,role,shape,x,y,z,w,d,h,r,level,hit,*room in json.loads(spec['modules']):
            if role == 'room':
                assert len(room)==3 and not hit
                samples.append([w,h,*room])
            point=(ox+x*co-y*si,oy+x*si+y*co,oz+z)
            expected.append((MESHES[shape],bool(hit and spec['collision']),point,(w,d,h),spec['yaw']+r))
        for comp in batches:
            mesh=comp.get_editor_property('static_mesh').get_path_name()
            material=comp.get_material(0)
            assert material and mesh in MESHES.values()
            if '/CityEditor/Modules/' in mesh:
                item=FACADE[mesh.split('.')[-1].removeprefix('SM_CE_')]
                assert comp.get_num_materials()==len(item['slots'])
                for index,name in enumerate(item['slots']):
                    mid=comp.get_material(index)
                    assert mid and mid.get_editor_property('parent').get_name()==SLOTS[name], (mesh,name,mid)
                    if name=='LL_Facade_AB':
                        assert mid.get_base_material().get_path_name()==MASTER
                        assert mid.get_texture_parameter_value('MaskORM B').get_name()=='T_Rain_Trim_ORM'
                        assert mid.get_texture_parameter_value('Normal B').get_name()=='T_Rain_Trim_N'
                    slots_checked+=1
            mat=material.get_base_material()
            if 'OPAQUE' in str(mat.get_editor_property('blend_mode')):
                assert mat.get_path_name()==MASTER,mat.get_path_name()
            collision=comp.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION
            if material.get_name()=='M_CityEditor_Interior':
                assert not collision and comp.get_instance_count()==len(samples)
                assert comp.get_editor_property('num_custom_data_floats')==5
                values=list(comp.get_editor_property('per_instance_sm_custom_data'))
                assert len(values)==len(samples)*5
                assert max(abs(a-b) for a,b in zip(values,(v for row in samples for v in row)))<.01
            for i in range(comp.get_instance_count()):
                t=comp.get_instance_transform(i,True)
                pos=t.translation.to_tuple()
                scale=tuple(x*100 for x in t.scale3d.to_tuple())
                actual.append((mesh,collision,pos,scale,t.rotation.rotator().yaw))
        ordered.append(dict(key=key,instances=len(actual),batches=len(batches),shapes=sorted(set(v[0] for v in actual)),
                       collision=sum(v[1] for v in actual),**inspect_instances(expected,actual),visible=sum(c.is_visible() for c in batches),
                       rooms=len(samples),variants=sorted(set(a[2] for a in samples)), facadeSlots=slots_checked))
    summary['assemblies']=ordered
    return summary


class CityCheck:
    handle=None
    current=None
    runner=None

    def before_play(self,stored):
        from placement_review import planning_context
        plan=planning_context(ll.ROOT)
        assert not plan['issues'], plan['issues'][:2]
        assert stored

    def on_start(self,world,pc,rid):
        self.world,self.pc=world,pc
        self.actor=rt.verify_world(world)
        self.handle=u.register_slate_post_tick_callback(self.tick)
        self.limit=time.monotonic()+1800
        u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
        u.SystemLibrary.execute_console_command(world,'t.MaxFPS 40',pc)
        ll.atomic(folder/'ready.json',dict(start=rid,map=world.get_path_name(),executors=1,engine=u.SystemLibrary.get_engine_version()))
        u.log('CITY_CHECK_READY '+folder.as_posix())

    def reply(self,**kwargs):
        ll.atomic(folder/(self.key+'.json'),kwargs)
        self.current=None
        self.runner=None
        self.limit=time.monotonic()+1800

    def tick(self,dt):
        try:
            if time.monotonic()>self.limit:raise TimeoutError('QA probe timeout')
            if self.current is None:
                request=folder/'probe.json'
                if not request.exists():return
                self.current=ll.read_json(request,{})
                request.unlink()
                self.key=self.current['key']
                assert re.fullmatch(r'[a-zA-Z0-9_-]{1,56}',self.key)
                self.limit=time.monotonic()+160
                self.frames=0
                self.shot=None
            action=self.current['action']
            if action=='quit':
                self.finish(True)
            elif action=='inspect':
                self.reply(ok=True,**verify(self.actor,self.current.get('ids',[])))
            elif action=='camera':
                pose=self.current['pose']
                if not self.frames or not at_view(self.world,pose):
                    set_view(self.world,self.pc,pose)
                    self.frames=1
                    return
                self.frames+=1
                if self.shot:
                    if rt._png_written(self.shot):
                        self.reply(ok=True,file=self.shot.name,pose=pose)
                elif self.frames>=22:
                    self.shot=folder/(self.key+'.png')
                    u.SystemLibrary.execute_console_command(self.world,'HighResShot 1 filename="'+self.shot.as_posix()+'"',self.pc)
            elif action=='walk':
                if not self.runner:
                    self.runner=rt.Run(self.world,self.current['waypoints'],folder/self.key,
                                       start=self.current['start'],yaw=self.current.get('yaw',0))
                report=self.runner.tick(dt)
                if report:self.reply(**report)
            else:raise ValueError(action)
        except Exception:
            if self.current and hasattr(self,'key'):
                if self.runner:self.runner.close()
                self.reply(ok=False,error=traceback.format_exc())
            else:self.finish(False,traceback.format_exc())

    def finish(self,ok,err=None):
        if self.handle:u.unregister_slate_post_tick_callback(self.handle)
        ll.atomic(folder/'exit.json',dict(ok=ok,error=err))
        if err:u.log_error(err)
        u.SystemLibrary.quit_editor()


check=CityCheck()
viewer=StreetView(check)
