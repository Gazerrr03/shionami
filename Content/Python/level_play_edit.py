"""仅在已开启现场协作的 NewMap 跑测中工作，所有 UE 对象操作均在同一主线程帧内。"""
import math
import time
import uuid

import unreal as u
import layout_state as state
import live_layout as ll
import play_edit as pe

L = u.STLayoutProjectLibrary
GS = u.GameplayStatics
SL = u.SystemLibrary
_NO = u.CollisionEnabled.NO_COLLISION
_path = ll.ROOT/'Playtest'


def anchor(actor, pawn, pc, run):
    eye, rot = pc.get_player_view_point()
    direction = u.MathLibrary.get_forward_vector(rot)
    hit = SL.line_trace_single_by_profile(pawn, eye, eye+direction*6000., 'Pawn', False, [pawn], u.DrawDebugTrace.NONE, True)
    loc = pawn.get_actor_location()
    point, key = None, None
    if hit:
        values = hit.to_tuple()
        points = [x for x in values if isinstance(x,u.Vector)]
        comp = next((x for x in values if isinstance(x,u.StaticMeshComponent)),None)
        point = list(points[0].to_tuple()) if points else None
        if comp:
            parts = list(actor.get_editor_property('SolidBuilt'))
            if comp in parts:
                command = ll.read_json(ll.COMMAND,{})
                if command and not command['preview'] and len(parts)==len(command['parts']):
                    key = command['parts'][parts.index(comp)]['componentId']
    # 对准洞口内部时射线会穿过空处。优先取射线到达的首个可见门平面，避免选中门后的墙。
    reachable = math.dist(eye.to_tuple(),point) if point else 2400.
    for c in ll.read_json(ll.SCENE,{}).get("components",[]):
        if c['kind'] not in ('door_wall','wall') or (c['kind']=='wall' and not c.get('openings')):
            continue
        x,y,z=c.get('positionCm',[0,0,0])
        z=c.get('elevationCm',z)
        a=math.radians(c.get('yawDegrees',0))
        cs,sn=math.cos(a),math.sin(a)
        denom=direction.y*cs-direction.x*sn
        if abs(denom)<1e-6:
            continue
        t=((y-eye.y)*cs-(x-eye.x)*sn)/denom
        if not 0<t<reachable:
            continue
        l,_,h=ll.component_size(c)
        hit_pos=eye+direction*t
        if abs((hit_pos.x-x)*cs+(hit_pos.y-y)*sn)<l/2 and 0<hit_pos.z-z<h:
            key,point,reachable=c['id'],list(hit_pos.to_tuple()),t
    return dict(target=key,eye=list(eye.to_tuple()),facing=list(direction.to_tuple()),hit=point,
                feet=[loc.x,loc.y,loc.z-run.data['heightCm']/2],character=pawn.get_path_name(),
                revision=run.data['revision'],scope=run.req['scope'],id=run.req['id'])


def occupied(pawn,c):
    pos = pawn.get_actor_location()
    x,y,z = c.get('positionCm',[0,0,0])
    z = c.get('elevationCm',z)
    l,w,h = ll.component_size(c)
    a = math.radians(c.get('yawDegrees',0))
    dx = (pos.x-x)*math.cos(a)+(pos.y-y)*math.sin(a)
    dy = (pos.y-y)*math.cos(a)-(pos.x-x)*math.sin(a)
    r = pawn.capsule_component.get_scaled_capsule_radius()+8
    half = pawn.capsule_component.get_scaled_capsule_half_height()
    return (abs(dx)<l/2+r and abs(dy)<w/2+r and z-25<pos.z+half and pos.z-half<z+h+25)


def passage(pawn,c):
    """用玩家胶囊扫过门洞或坡面，并核实两个落脚点。"""
    if c['kind'] not in ('door_wall','wall','ramp'):
        return
    l,w,h = ll.component_size(c)
    x,y,z = c.get('positionCm',[0,0,0])
    z = c.get('elevationCm',z)
    angle = math.radians(c.get('yawDegrees',0))
    r = pawn.capsule_component.get_scaled_capsule_radius()
    half = pawn.capsule_component.get_scaled_capsule_half_height()
    ramp = c['kind']=='ramp'
    if not ramp:
        if 'openings' in c:
            door=next(d for d in c['openings'] if d['kind']=='door')
            dx=(door['centerCm']-l/2)*(-1 if door.get('anchor')=='right' else 1)
            x+=dx*math.cos(angle)
            y+=dx*math.sin(angle)
        l,h = w,0
        angle += math.pi/2
    def point(s,dz):
        return u.Vector(x+math.cos(angle)*s,y+math.sin(angle)*s,z+dz)
    for side, height in ((-1,0),(1,h)):
        s=side*(l/2+r)
        if not SL.line_trace_single_by_profile(pawn,point(s,height+10),point(s,height-10),
                                              'Pawn',False,[pawn],u.DrawDebugTrace.NONE,True):
            raise ValueError('入口或出口没有与端点齐平的落脚面。')
    clearance = half+3+r*(math.hypot(1,h/l)-1)
    if SL.capsule_trace_single_by_profile(pawn,point(-l/2,clearance),point(l/2,h+clearance),
                                          r,half,'Pawn',False,[pawn],u.DrawDebugTrace.NONE,True):
        raise ValueError('通路净空不足，已保留原结构。')


def verify_component(part,c):
    if (not c or not c.static_mesh or c.static_mesh.get_path_name()!=part['meshPath']
            or (c.get_collision_enabled()!=_NO)!=part['collidable']):
        raise RuntimeError('蓝图网格或碰撞未正确生效。')
    rotation=c.get_world_rotation()
    error=max(abs((getattr(rotation,k)-part['rotation'][k]+180)%360-180) for k in ('yaw','pitch','roll'))
    xyz=lambda field:[part[field][axis] for axis in 'xyz']
    if (error>.05 or math.dist(c.get_world_location().to_tuple(),xyz('position'))>.3
            or math.dist(c.get_world_scale().to_tuple(),xyz('scale'))>.001):
        raise RuntimeError('实际构件位置、朝向或比例与指令不一致。')


def destroy(components):
    for c in components:
        if c and SL.is_valid(c):
            c.destroy_component(c)


def execute(actor,pawn,run,item):
    started = time.perf_counter()
    def check():
        pe.valid(ll.read_json(_path/'request.json',{}),item)
        if not pawn or (item.get('anchor') or {}).get('character',pawn.get_path_name())!=pawn.get_path_name():
            raise ValueError('玩家角色已改变。')
    with state.write_lock():
        check()
        p = pe.plan(item,run.data)
        original = list(actor.get_editor_property('SolidBuilt'))
        cmd = p['command']
        if (len(original)!=len(cmd['parts']) or actor.get_editor_property('FrameBuilt') or
                actor.get_editor_property('LastSequence')!=cmd['sequence']):
            raise ValueError('请等待视口完成同步，或先清除其他预览。')
        if occupied(pawn,p['old']) or occupied(pawn,p['new']):
            raise ValueError('请先离开待替换范围，再发出指令。已保留角色支撑。')
        i, n = p['start'],p['count']
        previous = original[i:i+n]
        for part,c in zip(cmd['parts'][i:i+n],previous):
            verify_component(part,c)
        states = [(c.get_collision_enabled(),c.is_visible()) for c in previous]
        if not L.bind_play_parts(actor,original,cmd['sequence']):
            raise RuntimeError('无法绑定现场编辑器。')
        stage = 'preview'
        try:
            for stage in ('preview','batch'):
                check()
                payload = p[stage]
                ll.atomic(ll.ROOT/'play-batch.json',payload)
                if not L.poll_play_batch(actor,payload['preview']):
                    raise RuntimeError('运行中的蓝图执行器拒绝本次请求。')
                pe.verify_proof(payload,ll.read_json(ll.ROOT/'play-proof.json',{}))
                comps=list(actor.get_editor_property('FrameBuilt' if stage=='preview' else 'SolidBuilt'))
                if len(comps)!=len(payload['parts']):
                    raise RuntimeError('蓝图实体数量不符。')
                for part,c in zip(payload['parts'],comps):
                    verify_component(part,c)
                    if part['meshPath'].startswith('/Game/'):
                        c.empty_override_materials() if hasattr(c,'empty_override_materials') else c.set_material(0,c.static_mesh.get_material(0))
            for c in previous:
                c.set_collision_enabled(_NO)
                c.set_visibility(False)
            passage(pawn,p['new'])
            full = original[:i]+comps+original[i+n:]
            if not L.bind_play_parts(actor,full,p['merged']['sequence']) or list(actor.get_editor_property('SolidBuilt'))!=full:
                raise RuntimeError('恢复完整实体索引失败。')
            check()
            pe.persist(p)
        except Exception:
            destroy(actor.get_editor_property('FrameBuilt'))
            destroy([c for c in actor.get_editor_property('SolidBuilt') if c not in original])
            for c,(mode,visible) in zip(previous,states):
                c.set_collision_enabled(mode)
                c.set_visibility(visible)
            L.bind_play_parts(actor,original,cmd['sequence'])
            raise
        # 磁盘确认后禁止再报“未生效”。旧件已隐藏且无碰撞，残留由 PIE 退出时释放。
        try:
            destroy(previous)
        except Exception as exc:
            u.log_warning('现场旧件待 PIE 释放 '+str(exc))
        run.data['revision']=p['draft']['revision']
        return dict(target=p['new']['id'],kind=p['new']['kind'],revision=run.data['revision'],undo=p['undo'],
                    kept=len(original)-n,removed=n,installed=len(comps),blueprintId=p['batch']['requestId'],
                    ms=round(1000*(time.perf_counter()-started),1))


def tick(actor,pawn,pc,run):
    if not actor or not run.req.get('live'):
        return
    item = ll.read_json(_path/'edit.json',{})
    last = run.data.get('liveEdit',{})
    if item.get('id')!=run.req['id'] or item.get('opId')==last.get('opId'):
        return
    result = dict(id=item['id'],opId=item['opId'],source=item['source'],scope=item['scope'])
    try:
        value=execute(actor,pawn,run,item)
        result.update(ok=True,message='已撤回' if value['undo'] else '已应用',**value)
    except Exception as error:
        result.update(ok=False,message=str(error))
        if not isinstance(error,ValueError):
            import traceback
            u.log_warning('现场编辑失败 '+traceback.format_exc())
    ll.atomic(_path/'result.json',result)
    run.data['liveEdit']=result
    run.report('recording','实际角色跑测中',True)
    SL.print_string(pawn,'Level Agent · '+result['message'],True,False,duration=3.0)
