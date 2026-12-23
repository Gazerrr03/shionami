"""仅隔离副本的 PIE 电梯验证。使用真实第三人称移动基座、门碰撞与在场按键回调。"""
import json, math, os, re, sys, time, traceback
from pathlib import Path
import unreal as u
import live_layout as ll

root=ll.PROJECT
assert root==Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213') and str(root)==os.environ['LL_CITY_QA']
run=os.environ["LL_CITY_RUN"]
assert re.fullmatch(r'Lift_[a-zA-Z0-9_]{1,30}',run)
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
folder=root/'Saved/CityEditor'/run
folder.mkdir(parents=True,exist_ok=False)
sys.path[:0]=[str(root/'Tests/RainTraversal'),str(root/'ArtSource/RainCrossing')]
from view_ue import StreetView, gs, set_view
import rain_traversal as rt

class LiftProbe:
    handle=None
    task=None
    def before_play(self,stored):
        from placement_review import planning_context
        review=planning_context(ll.ROOT)
        assert stored and not review['issues'] and not review["moves"] and not review['sketch']['shapes']

    def on_start(self,world,pc,rid):
        self.world,self.pc=world,pc
        self.actor=rt.verify_world(world)
        self.handle=u.register_slate_post_tick_callback(self.tick)
        self.limit=time.monotonic()+600
        u.SystemLibrary.execute_console_command(world,'DisableAllScreenMessages',pc)
        u.SystemLibrary.execute_console_command(world,'t.MaxFPS 40',pc)
        ll.atomic(folder/'ready.json',dict(start=rid,map=world.get_path_name(),executors=1,engine=u.SystemLibrary.get_engine_version()))

    def finish(self,ok,err=None):
        if self.handle:u.unregister_slate_post_tick_callback(self.handle)
        ll.atomic(folder/'exit.json',dict(ok=ok,error=err))
        if err:u.log_error(err)
        u.SystemLibrary.quit_editor()

    def tick(self,dt):
        if time.monotonic()>self.limit:return self.finish(False,'timeout')
        try:
            if not self.task:
                req=folder/'probe.json'
                if not req.exists():return
                cmd=ll.read_json(req,{})
                req.unlink()
                self.key=cmd['key']
                assert re.fullmatch(r'[A-Za-z0-9_]+',self.key)
                if cmd['action']=='quit':return self.finish(True)
                self.task=self.test(cmd)
                self.limit=time.monotonic()+360
            next(self.task)
        except StopIteration as done:
            ll.atomic(folder/(self.key+'.json'),dict(ok=True,**done.value))
            self.task=None
        except Exception:
            ll.atomic(folder/(self.key+'.json'),dict(ok=False,error=traceback.format_exc()))
            self.task=None

    def test(self,cmd):
        actor=self.actor
        for i in range(6):yield
        lifts=actor.get_components_by_class(u.CityLiftComponent)
        parts=[m for m in actor.get_components_by_class(u.StaticMeshComponent) if m.component_has_tag('LiveLayoutCityLift')]
        if cmd['action']=='inventory':
            return dict(count=len(lifts),pieces=len(parts),walk=len(actor.get_components_by_class(u.CityLiftWalkComponent)),pawn=gs.get_player_pawn(self.world,0).get_class().get_name(),states=[list(l.lift_state()) for l in lifts])
        if cmd['action']=='stairs':
            path=cmd['path']
            # 同一井道内的低机位，查看踏步、平台和上方净空。
            pose=[path[2][0],path[2][1],path[2][2]+108,12,cmd["yaw"],77]
            set_view(self.world,self.pc,pose)
            for _ in range(22):yield
            png=folder/'StairsFlight.png'
            u.SystemLibrary.execute_console_command(self.world,'HighResShot 1 filename="'+png.as_posix()+'"',self.pc)
            for _ in range(120):
                if rt._png_written(png):break
                yield
            assert rt._png_written(png)
            t=rt.Run(self.world,[dict(name=f"p{i+1}",xyz=p,shot=(i in (2,6,9,14,18))) for i,p in enumerate(path[1:])],
                     folder/self.key,start=path[0],yaw=cmd['yaw'],pitch=-9)
            t.move.set_editor_property('max_walk_speed',198.)
            try:
                while True:
                    result=t.tick(0)
                    if result:
                        ll.atomic(folder/(self.key+"Result.json"),result)
                        assert result['ok'],result.get('error',str(result)[-520:])
                        return dict(events=result['checks'])
                    yield
            finally:
                if t.pawn:t.close()
        assert cmd['action'] in ('ride','keys')
        selected=cmd.get('device',0)
        lift=lifts[selected]
        origin=lift.get_world_location()
        yaw=lift.get_world_rotation().yaw
        angle=math.radians(yaw)
        c,s=math.cos(angle),math.sin(angle)
        stops=cmd["stops"]
        def V(x,y,z):
            return u.Vector(origin.x+c*x-s*y,origin.y+s*x+c*y,origin.z+z)
        def wait(n):
            for i in range(n):yield
        def shot(label,pose=None):
            if not cmd.get("images",True):return
            if pose:
                set_view(self.world,self.pc,pose)
                yield from wait(19)
            p=folder/(self.key+label+".png")
            u.SystemLibrary.execute_console_command(self.world,'Shot SHOWUI -nosuffix filename="'+p.as_posix()+'"',self.pc)
            for i in range(120):
                yield
                if rt._png_written(p):return
                if i==30:u.SystemLibrary.execute_console_command(self.world,'HighResShot 1 filename="'+p.as_posix()+'"',self.pc)
            raise TimeoutError(label)
        def state():return list(lift.lift_state())
        def line(a,b,ignore):
            h=u.SystemLibrary.line_trace_single_by_profile(self.world,a,b,'Pawn',False,ignore,u.DrawDebugTrace.NONE,True)
            return h.to_dict()['hit_component'] if h else None
        def gate(level,x=0):
            h=line(V(x,-166,level+125),V(x,-100,level+125),traveller.ignored)
            return None if not h else h.get_name()
        def position():
            loc=pawn.get_actor_location()-origin
            return [loc.x*c+loc.y*s,loc.y*c-loc.x*s,loc.z-traveller.half]
        def move(target):
            start=position()[1]
            sign=1 if target>start else -1
            for i in range(240):
                now=position()[1]
                if sign*(target-now)<5:break
                pawn.add_movement_input(u.Vector(-s*sign,c*sign,0),1.,True)
                yield
            yield from wait(9)
            assert abs(position()[1]-target)<24,('walk',target,position(),state(),lift.lift_prompt())
        def interact(direction=0):
            return lift.interact_lift(pawn,direction)
        events=[]
        def log(label):
            row=dict(label=label,state=state(),prompt=lift.lift_prompt(),localFeet=position())
            events.append(row)
            ll.atomic(folder/(self.key+"Trace.json"),events)
        def await_open(stop,aboard):
            samples=[]
            for i in range(2200):
                yield
                at,to,sel,level,opened=state()
                if not at:
                    status=position()
                    drift=status[2]-level
                    all_closed=all(gate(p['zCm']) for p in stops)
                    samples.append([level,round(drift,2),all_closed])
                    assert all_closed and opened==0 and not interact(0),('motion',state(),position())
                    if aboard:assert -2<drift<9,('passenger',position(),state(),samples[-5:])
                if at==stop['floor'] and opened>=1:
                    assert not gate(stop['zCm'])
                    assert all(gate(p['zCm']) for p in stops if p!=stop)
                    yield from wait(12)
                    log("arrival")
                    return samples
            raise TimeoutError((position(),state(),lift.lift_prompt()))
        if cmd['action']=='keys':
            pc=self.pc
            walk,=actor.get_components_by_class(u.CityLiftWalkComponent)
            flight=gs.get_player_pawn(self.world,0)
            assert flight.get_class().get_name()=='DefaultPawn'
            events=[]
            def logkey(label):
                p=gs.get_player_pawn(self.world,0)
                row=dict(label=label,walker=p.get_class().get_name(),pos=p.get_actor_location().to_tuple(),rot=pc.get_control_rotation().to_tuple(),hint=walk.walking_prompt(),prompt=lift.lift_prompt(),state=state())
                events.append(row)
                ll.atomic(folder/(self.key+'Trace.json'),events)
            def send(key,amount):
                u.SystemLibrary.execute_console_command(self.world,f'LL.TestLiftKey {key} {amount}',pc)
            def press(key):
                send(key,1)
                yield from wait(2)
                send(key,0)
                yield from wait(6)
            set_view(self.world,pc,[175,-1100,5900,-20,56,80])
            yield from wait(12)
            yield from press('F6')
            logkey("high")
            assert gs.get_player_pawn(self.world,0)==flight and '8 m' in walk.walking_prompt()
            set_view(self.world,pc,[175,-1100,4680,-17,42,80])
            yield from wait(12)
            yield from press('F6')
            logkey("roof")
            assert gs.get_player_pawn(self.world,0)!=flight and math.isclose(gs.get_player_pawn(self.world,0).get_actor_location().z,4522,abs_tol=8)
            assert not lift.lift_prompt()
            send('MouseX',13)
            yield from wait(4)
            logkey("look")
            yield from press("F6")
            assert gs.get_player_pawn(self.world,0)==flight and abs(pc.get_control_rotation().yaw-42)<.2
            set_view(self.world,pc,[*V(0,-227,162).to_tuple(),0,yaw+90,78])
            yield from wait(13)
            start=flight.get_actor_location()
            facing=pc.get_control_rotation().yaw
            yield from press('F6')
            logkey("lobby")
            person=gs.get_player_pawn(self.world,0)
            assert person!=flight and lift.lift_prompt() and isinstance(person,u.Character)
            yield from shot("Call")
            yield from press('E')
            yield from wait(35)
            assert state()[4]==1
            send('W',1)
            for i in range(100):
                yield
                delta=person.get_actor_location()-origin
                if delta.y*c-delta.x*s>-32:break
            send('W',0)
            yield from wait(10)
            logkey("board")
            yield from press("Up")
            logkey("select")
            assert state()[2]==3
            yield from shot("Select")
            yield from press("E")
            for i in range(500):
                yield
                if state()[0]==3 and state()[4]==1:break
            assert state()[0]==3 and state()[4]==1
            logkey("arrived")
            assert abs(person.get_actor_location().z-origin.z-808-90)<6
            send('S',1)
            for i in range(110):
                yield
                delta=person.get_actor_location()-origin
                if delta.y*c-delta.x*s< -190:break
            send('S',0)
            yield from wait(8)
            logkey('exit')
            assert delta.y*c-delta.x*s< -180
            yield from press("F6")
            logkey("flight")
            assert gs.get_player_pawn(self.world,0)==flight and math.dist(start.to_tuple(),flight.get_actor_location().to_tuple())<.1
            assert abs(pc.get_control_rotation().yaw-facing)<.1
            assert flight.get_actor_enable_collision() and not flight.get_editor_property("hidden")
            assert not lift.lift_prompt()
            set_view(self.world,pc,[175,-1100,4680,-17,42,80])
            yield from wait(12)
            yield from press("F6")
            logkey("cleanup_pending")
            assert gs.get_player_pawn(self.world,0)!=flight
            return dict(events=events)
        minZ=stops[0]['zCm']
        start=V(0,cmd.get('startY',-227),minZ)
        traveller=rt.Run(self.world,[dict(name='door',xyz=list(start.to_tuple()))],folder/self.key,
                         start=list(start.to_tuple()),yaw=yaw+90,pitch=-8)
        pawn=traveller.pawn
        traveller.move.set_editor_property('max_walk_speed',170.)
        try:
            yield from wait(19)
            log('call')
            alignment=dict(origin=origin.to_tuple(),yaw=yaw,plates=[dict(name=p.get_name(),xyz=p.get_world_location().to_tuple()) for p in parts if p.component_has_tag('LiveLayoutLiftLanding')],gates=[[gate(p['zCm'],x) for x in (-40,0,40)] for p in stops])
            ll.atomic(folder/(self.key+"Doors.json"),alignment)
            if cmd.get("recall"):
                assert state()[0]!=stops[0]["floor"] and gate(minZ)
                assert interact()
                empty=yield from await_open(stops[0],False)
                assert empty
                return dict(empty=empty,events=events)
            assert lift.lift_prompt() and all(all(g) for g in alignment['gates']),alignment
            assert interact()
            yield from await_open(stops[0],False)
            yield from shot("Call")
            yield from move(-97)
            log("threshold")
            assert interact(1) and not interact(),('pinch',position(),state())
            yield from move(0)
            log("board")
            for _ in range(len(stops)-2):assert interact(1)
            top=stops[-1]
            yield from wait(12)
            yield from shot('Board')
            assert state()[2]==top['floor']
            assert interact()
            up=yield from await_open(top,True)
            yield from move(cmd.get('exitY',-210))
            log("exit")
            yield from shot('Landing')
            yield from move(-2)
            dest=0 if len(stops)==2 else 1
            for _ in range(len(stops)-1-dest):assert interact(-1)
            assert state()[2]==stops[dest]['floor'] and interact()
            down=yield from await_open(stops[dest],True)
            yield from move(cmd.get('exitY',-210))
            log("second_exit")
            assert up and down
            return dict(origin=origin.to_tuple(),yaw=yaw,stops=stops,events=events,up=up,down=down,
                        parts=len(parts),masters=sorted({p.get_material(0).get_base_material().get_path_name() for p in parts}))
        finally:
            traveller.close()

_lift_check=LiftProbe()
_lift_view=StreetView(_lift_check)

