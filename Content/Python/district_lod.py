"""整区使用原生楼板作远景与碰撞，靠近后逐栋接入原生立面。只为武昌 PIE 保留一份状态。"""
import hashlib
import math
import time
import zlib
import unreal as u
import live_layout as ll

_scene=None


def clear():
    global _scene
    _scene=None


def install(actor,anchors,specs,palette,batches):
    global _scene
    rows={}
    for key,anchor in anchors:
        spec=specs.get(key)
        if not spec or not spec.get("nativeLOD"):continue
        children=tuple(anchor.get_children_components(False))
        low=tuple(x for x in children if x.component_has_tag("LiveLayoutCityBuilt"))
        if not low:raise RuntimeError("找不到武昌远景实例 "+key)
        rows[key]=(anchor,spec,low)
    if not rows:return {}
    total=sum(spec["nativeLOD"]["count"] for _,spec,_ in rows.values())
    tag=sum(m.component_has_tag('WuchangNanite') for m in batches)
    _scene=dict(rows=rows,actor=actor,palette=palette,near={},check=0.,pending=[],last=0.,fail=set(),
                nanite=tag,native=total,loaded=0,released=0,samples=[])
    return dict(wuchangNative=total,wuchangLOD=len(rows),naniteBatches=tag)


def _release(components):
    # UE 5.9 的 K2_DestroyComponent 需要传入调用对象，组件本身可销毁自身。
    for c in components:
        if u.SystemLibrary.is_valid(c):
            c.destroy_component(c)


def change(scene,action,key,assemble):
    actor=scene['actor']
    anchor,spec,low=scene['rows'][key]
    near=scene['near']
    if action and key not in near:
        info=spec['nativeLOD']
        raw=zlib.decompress((ll.ROOT/'CityLOD'/(info['digest']+'.z')).read_bytes())
        if hashlib.sha256(raw).hexdigest()!=info['digest']:raise RuntimeError('近景缓存与原生建筑不一致')
        data=dict(spec,modules=raw.decode('utf8'),roles=info['roles'],count=info['count'],rooms=info['rooms'],collision=False)
        def detail():
            return tuple(c for c in anchor.get_children_components(False) if c not in low and c.component_has_tag("LiveLayoutCityBuilt"))
        try:
            assemble(actor,anchor,data,scene['palette'])
            high=detail()
            if sum(c.get_instance_count() for c in high)!=info['count']:
                raise RuntimeError('近景组件回读失败')
        except Exception:
            _release(detail())
            raise
        near[key]=high
        scene['loaded']+=1
        for c in low:c.set_visibility(False,False)
    elif not action and key in near:
        for c in low:c.set_visibility(True,False)
        _release(near[key])
        del near[key]
        scene['released']+=1


def tick(world,assemble):
    s=_scene
    if not s or not world:return
    now=time.monotonic()
    if s['last'] and now>s['last']:s['samples'].append(now-s['last'])
    s['last']=now
    if now>=s['check']:
        view=u.GameplayStatics.get_player_camera_manager(world,0)
        if not view:return
        s['check']=now+.42
        pos=view.get_camera_location()
        pending=[]
        for key,(_,spec,_) in s['rows'].items():
            if key in s['fail']:continue
            x,y,z=spec['origin']
            info=spec['nativeLOD']
            distance=math.hypot(pos.x-x,pos.y-y,max(0,z-pos.z,pos.z-z-info['height']))-info['radius']
            active=key in s['near']
            # 近远切换保留 25 m 的回差，避免站在临界距离来回装配。
            target=distance<(17500 if info['priority']=='P2' else 12500)+(2500 if active else 0)
            if target!=active:pending.append((distance if target else 1000000-distance,target,key))
        s['pending']=sorted(pending,reverse=True)
        if now-s.get('report',0)>3:
            s['report']=now
            times=s['samples'];s['samples']=[]
            report=dict(buildings=len(s['rows']),nativeModules=s['native'],nearBuildings=len(s['near']),
                        nearModules=sum(s['rows'][k][1]['nativeLOD']['count'] for k in s['near']),
                        naniteBatches=s['nanite'],queue=len(pending),errors=sorted(s['fail']),
                        loaded=s['loaded'],released=s['released'],
                        tickHz=round(len(times)/sum(times),2) if times else None,at=time.time())
            ll.atomic(ll.ROOT/'district-lod-status.json',report)
    start=time.monotonic()
    while s['pending'] and time.monotonic()-start<.0035:
        _,action,key=s['pending'].pop()
        try:change(s,action,key,assemble)
        except Exception as error:
            s['fail'].add(key)
            u.log_error('WUCHANG_LOD '+key+' '+str(error)[:180])
