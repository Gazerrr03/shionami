"""只在工单指定的独立 QA NewMap 播放中读取本次装配的实例与碰撞。"""
import os
import time
import traceback
import unreal as u
import unified_layout_editor as editor

ll=editor.layout.live_layout
assert ll.PROJECT.drive=='E:' and ll.PROJECT.name.startswith('LL59_ExportQA_Block_')
assert os.environ.get('LL59_EXPORT_TEST')==str(ll.PROJECT)
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
folder=ll.PROJECT/'Saved/Temp'
previous=''


def inspect_block(_):
    global previous
    req=ll.read_json(folder/'inspect-block.json',{})
    key=req.get('id')
    if not key or key==previous:
        return
    previous=key
    try:
        import city_runtime
        actor=city_runtime._built[0]
        world=actor.get_world()
        cls=u.load_class(None,'/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C')
        actor,=u.GameplayStatics.get_all_actors_of_class(world,cls)
        cmd=ll.read_json(ll.COMMAND,{})
        reply=ll.read_json(ll.RECEIPT,{})
        assert cmd['requestId']==reply['requestId']==key and not reply['preview']
        assert [p['id'] for p in cmd['parts']]==[p['id'] for p in reply['parts']]
        source=ll.read_json(ll.ROOT/'material-source.json',{})
        assert source['requestId']==key
        expected=sum(b['kitParts'] for b in source['cityBuildings'].values())
        kits=slopes=collide=0
        names=set()
        for batch in city_runtime._batches(actor):
            name=batch.get_editor_property('static_mesh').get_name()
            count=batch.get_instance_count()
            if name.startswith('SM_CE_') and not name.startswith('SM_CE_Interior'):
                assert batch.get_material(0)
                names.add(name)
                kits+=count
            if name=='SM_CityEditor_Wedge':
                for i in range(count):
                    angle=batch.get_instance_transform(i,True).rotation.rotator()
                    if abs(angle.pitch)+abs(angle.roll)>.01:
                        assert batch.get_material(0)
                        slopes+=1
                        collide+=int(batch.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION)
        assert expected==kits>0,(expected,kits)
        expected_roof=sum(b['roofParts'] for b in source['cityBuildings'].values())
        assert slopes==expected_roof>0 and collide==slopes,(expected_roof,slopes,collide)
        ll.atomic(folder/'block-result.json',dict(id=key,executors=1,kits=kits,masters=sorted(names),
              slopes=slopes,collision=collide,ok=True))
    except Exception:
        ll.atomic(folder/'block-result.json',dict(id=key,ok=False,error=traceback.format_exc()))


block_handle=u.register_slate_post_tick_callback(inspect_block)
