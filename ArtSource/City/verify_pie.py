"""只允许在空白隔离副本运行。NewMap 预览、完整回执、截图、宿主材质与胶囊扫掠。"""
import time
import sys
from pathlib import Path
import traceback
import shutil
import unreal as u
import unified_layout_editor as editor
import unified_layout as layout
import layout_state
import live_layout as ll

assert not any((ll.ROOT/f).exists() for f in ("scene.json","draft.json","packages.json","placement-edits.json","sketch.json"))
sys.path.insert(0,str(Path(__file__).resolve().parent))
from verify_lod import audit
tests=["rotunda","arcade","alley","junction"]
report=dict(engine=u.SystemLibrary.get_engine_version(),checks={})
phase="start"
deadline=time.monotonic()+620
index=0
camera=None


def build(label):
    origin=[2670,2310,15] if label=="rotunda" else [0,0,20]
    design=layout.library_design("city/"+label,origin,"verify")
    start=ll.submit(design,preview=True,timeout=135)
    layout_state.check_ticket(start.pop("ticket"))
    result=ll.submit(design,timeout=135)
    assert result["assetMaterials"]==result["parts"]==len(design["components"])
    report["checks"][label]=dict(preview=start,applied=result)


def verify(world,label):
    actor,=u.GameplayStatics.get_all_actors_of_class(world,u.load_class(None,
        "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C"))
    meshes=actor.get_editor_property("SolidBuilt")
    cmd=ll.read_json(ll.COMMAND,{})
    assert len(meshes)==len(cmd["parts"])
    types=set()
    for comp,p in zip(meshes,cmd["parts"]):
        mesh=comp.get_editor_property("static_mesh")
        assert mesh.get_path_name()==p["meshPath"]
        assert (comp.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION)==p["collidable"]
        material=comp.get_material(0)
        types.add(material.get_name())
        if material.get_name()=="MI_City_Surface":
            assert material.get_editor_property("parent").get_path_name()=="/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster"
        else:
            assert material.get_name()=="M_City_Signs"
        if len(mesh.get_editor_property("static_materials"))==2:
            glass=comp.get_material(1)
            assert glass.get_name()=="M_City_Glass"
            assert glass.get_editor_property("blend_mode")==u.BlendMode.BLEND_TRANSLUCENT
            types.add(glass.get_name())
    check=report["checks"][label]
    check.update(materials=sorted(types),matched=len(meshes),executors=1)
    pawn=u.GameplayStatics.get_player_pawn(world,0)

    def blocked(a,b):
        return u.SystemLibrary.capsule_trace_single_by_profile(world,u.Vector(*a),u.Vector(*b),34,88,
                  "Pawn",False,[pawn] if pawn else [],u.DrawDebugTrace.NONE,True) is not None
    if label=="rotunda":
        results=dict(door=not blocked((2020,1660,120),(2260,1900,120)),
                     glass=blocked((1891,1860,120),(2150,2010,120)),
                     tangent=blocked((2800,1430,120),(2800,1700,120)),
                     inside=not blocked((2270,1900,120),(2670,1960,120)))
    elif label=="arcade":
        results=dict(entry=not blocked((0,-200,120),(0,130,120)),
                     wall=blocked((150,-150,120),(150,120,120)),
                     stair=not blocked((450,180,165),(450,840,565)),
                     landing=not blocked((450,850,545),(450,940,545)))
    elif label=="alley":
        results=dict(lane=not blocked((-1050,0,120),(1300,0,120)),
                     shop=blocked((200,0,120),(200,420,120)))
    else:
        results=dict(crosswalk=not blocked((1000,-1140,120),(1000,1140,120)),
                     avenue=not blocked((-2800,210,120),(2800,210,120)),
                     corner=blocked((1180,1180,120),(1510,1510,120)))
    check["capsule"]=results
    assert all(results.values()),results


def picture(label):
    time.sleep(1.8)
    image=layout_state.observe(timeout=35)
    shutil.copyfile(image,ll.ROOT/(label+".png"))


def finish(status,error=None):
    u.unregister_slate_post_tick_callback(handle)
    ll.atomic(ll.ROOT/"city-verification.json",dict(report,status=status,error=error))
    u.SystemLibrary.quit_editor()


def tick(_):
    global phase,index,job,camera
    try:
        if time.monotonic()>deadline:
            raise TimeoutError(phase)
        menu=editor.menu
        if not menu or not menu.registered or menu.pending:
            return
        if phase=="start":
            report["lod0"]=audit()
            menu.level.editor_request_begin_play()
            phase="ready"
        elif phase=="ready" and ll.read_json(ll.ROOT/"editor-status.json",{}).get("executors")==1:
            job=menu.executor.submit(build,tests[index])
            phase="build"
        elif phase=="build" and job.done():
            job.result()
            label=tests[index]
            world=menu.editor.get_game_world()
            verify(world,label)
            controller=u.GameplayStatics.get_player_controller(world,0)
            if not camera:
                old=set(u.GameplayStatics.get_all_actors_of_class(world,u.CameraActor))
                u.SystemLibrary.execute_console_command(world,"summon CameraActor",controller)
                camera=next(c for c in u.GameplayStatics.get_all_actors_of_class(world,u.CameraActor) if c not in old)
            eye,aim={"rotunda":((1230,990,240),(2320,1960,550)),
                     "junction":((50,-1350,212),(110,1400,710)),
                     "alley":((-1000,15,195),(700,0,424)),
                     "arcade":((770,-1140,324),(0,140,360))}[label]
            eye=u.Vector(*eye)
            camera.set_actor_location_and_rotation(eye,u.MathLibrary.find_look_at_rotation(eye,u.Vector(*aim)),False,True)
            controller.set_view_target_with_blend(camera,0)
            job=menu.executor.submit(picture,label)
            phase="observe"
        elif phase=="observe" and job.done():
            job.result()
            index+=1
            if index==len(tests):
                finish("PASS")
            else:
                phase="ready"
    except Exception:
        finish("FAIL",traceback.format_exc())


handle=u.register_slate_post_tick_callback(tick)
