"""Hudson 街区测试宿主。只读独立测试图。接收地块，取回 PCG 的实际静态网格实例。"""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import time
import traceback
import uuid

import unreal as ue

root=Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir())).resolve()
mode=os.environ.get("HUDSON_MODE")
if (root.drive!="E:" or root.parts[-4:]!=("Saved","Temp","CityHudsonStreetUE","LL59_ExportQA_River")
        or os.environ.get("HUDSON_QA")!=str(root) or not (mode=="demo" or
        mode=="test" and "-renderoffscreen" in ue.SystemLibrary.get_command_line().lower())):
    raise RuntimeError("只允许独立的 Hudson 街区测试副本。")
sys.path.insert(0,str(root/"Scripts/LevelControl/CityPlanning"))
sys.path.insert(0,str(root/"Tests/CityEditor"))
import hudson_surface_ue as surface
import hudson_district as district
from hudson_district import check, write_json, world_frame

io=root/"Saved/Temp/Hudson"
package="/Game/AI_layout/level/CityPhase1Test"
umap=root/"Content/AI_layout/level/CityPhase1Test.umap"
actors=ue.get_editor_subsystem(ue.EditorActorSubsystem)
viewport=ue.get_editor_subsystem(ue.UnrealEditorSubsystem)
level=ue.get_editor_subsystem(ue.LevelEditorSubsystem)
session=uuid.uuid4().hex
start=time.monotonic()
map_hash=hashlib.sha256(umap.read_bytes()).hexdigest()
report=dict(status="LOADING",engine=ue.SystemLibrary.get_engine_version(),map=package,
            graph="CreatePoints → CityParcel",screenshots={},runs=[])
alive=[]
current=None
geometry=None
surfaces={}


def world_ok():
    world=viewport.get_editor_world()
    return world and world.get_path_name().split(".")[0]==package and not level.is_in_play_in_editor()


def read(name):
    return json.loads((io/(name+".json")).read_text(encoding="utf-8-sig"))


def save(name,data):
    write_json(io/(name+".json"),data)


def host(name,staged):
    obj=actors.spawn_actor_from_object(ue.load_asset("/Engine/BasicShapes/Cube"),ue.Vector(),ue.Rotator(),True)
    staged.append(obj)
    obj.set_actor_label(name)
    obj.set_actor_enable_collision(False)
    obj.set_editor_property("tags",["CityHudsonDistrictPreview","CityPhase1Temporary"])
    return obj


def frame(pos,yaw,scale):
    return ue.Transform(ue.Vector(*pos),ue.Rotator(yaw=yaw),ue.Vector(*scale))


def compile_catalog():
    kit=read("candidates")
    tags=sorted(kit["units"])+["__slab"]
    meshes=[]
    for name in tags[:-1]:
        spec=kit["units"][name]
        path=spec["assetPath"]
        check(re.fullmatch(r"/Game/AI_layout/Hudson/Meshes/SM_HD_\w+",path),"非法网格路径")
        mesh=ue.load_asset(path)
        check(mesh and [mesh.get_material(i).get_name() for i,_ in enumerate(mesh.get_editor_property("static_materials"))]
              ==spec["slots"],"材质槽不符 "+name)
        meshes.append(mesh)
    meshes.append(ue.load_asset("/Engine/BasicShapes/Cube"))
    lookup={k:i for i,k in enumerate(tags)}
    styles=["bookshop","cafe","limestone","library"]
    templates=[]
    for t in kit["templates"]:
        native=ue.CityParcelTemplate()
        low,high=t["boundsCm"]
        native.set_editor_property("low",ue.Vector(*low))
        native.set_editor_property("high",ue.Vector(*high))
        native.set_editor_property("floors",t["floors"])
        native.set_editor_property("bays",t["bays"])
        native.set_editor_property("depth_bays",t["depthBays"])
        native.set_editor_property("style",styles.index(t["style"]))
        slots,frames,options=[],[],[]
        for j,part in enumerate(district.parts(t)):
            group,keys=district.interchangeable(t,j,part)
            options.extend([group,*[lookup[key] for key in keys],*([-1]*(4-len(keys)))])
            scale=[v/100 for v in part["sizeCm"]] if part["key"]=="__slab" else [1,1,1]
            slots.append(lookup[part["key"]])
            frames.append(frame(part["pivotCm"],part["yawDegrees"],scale))
        native.set_editor_property("frames",frames)
        native.set_editor_property("slots",slots)
        native.set_editor_property("options",options)
        templates.append(native)
    ue.log(f"Hudson loaded {len(meshes)-1} meshes and {len(templates)} local assemblies")
    return kit,tags,meshes,templates


def roads(plan,staged):
    # 道路与原城市编辑器共用相同的车行道、楔形弯道、边石、标线、信号灯与路灯变换。
    colors=dict(walk=(.49,.45,.38),curb=(.4,.39,.35),bike=(.22,.11,.09),marking=(.77,.76,.66),
                center=(.94,.54,.06),fixture=(.045,.05,.055),red=(.7,.04,.015),base=(.105,.114,.113),
                lane=(.17,.17,.16),green=(.085,.138,.064))
    groups={}
    for piece in plan["roads"]:
        x,y,z=piece["positionCm"]
        w,d,h=piece["sizeCm"]
        role=piece["role"]
        if piece.get("streetPart")=="center":
            role="center"
        if piece["id"].endswith("/lens"):
            role="red"
        tri=piece["kind"]=="asset_mesh"
        groups.setdefault((role,tri),[]).append(frame((x,y,z+h/2),piece["yawDegrees"],(w/100,d/100,h/100)))
    # 步道顶面零标高，院内使用独立铺装。地块之间保留原街坊的巷口。
    for lot in plan["lots"]:
        w,d=lot["frontCm"],lot["depthCm"]
        groups.setdefault(("paving",False),[]).append(frame(world_frame(lot,0,-d/2,-7.1),lot["yawDegrees"],(w/100,d/100,.14)))
    for block in plan["blocks"]:
        poly=block["polygonCm"]
        x0,y0=map(min,zip(*poly))
        x1,y1=map(max,zip(*poly))
        if min(x1-x0,y1-y0)<380:continue
        # 圆角街坊内建筑退界 1.55 米。用与步道相同的世界坐标补齐沿街空带。
        cx,cy=(x0+x1)/2,(y0+y1)/2
        w,d=x1-x0,y1-y0
        paving=groups.setdefault(("paving",False),[])
        for side in (-1,1):
            paving.append(frame((cx,cy+side*(d/2-77.5),block["zCm"]-7.4),0,((w-310)/100,1.55,.14)))
            paving.append(frame((cx+side*(w/2-77.5),cy,block["zCm"]-7.4),0,(1.55,(d-310)/100,.14)))
        groups.setdefault(("green",False),[]).append(frame(((x0+x1)/2,(y0+y1)/2,block["zCm"]-8.5),
                                                          0,((x1-x0-310)/100,(y1-y0-310)/100,.14)))
    for lane in plan["lanes"]:
        poly=lane["polygonCm"]
        if len(poly)!=4:continue
        mid=[sum(v[i] for v in poly)/4 for i in range(2)]
        yaw=math.degrees(math.atan2(poly[1][1]-poly[0][1],poly[1][0]-poly[0][0]))
        groups.setdefault(("lane",False),[]).append(frame([*mid,lane["zCm"]-7.6],yaw,
                         [math.dist(poly[0],poly[1])/100,math.dist(poly[1],poly[2])/100,.14]))
    xs,ys=zip(*(r["positionCm"][:2] for r in plan["roads"]))
    tile=min(1400,max(max(xs)-min(xs),max(ys)-min(ys),30000)/30)
    groups[("base",False)]=[frame(((min(xs)+max(xs))/2+i*tile*100,(min(ys)+max(ys))/2+j*tile*100,-21),
                                  0,[tile,tile,.14]) for i in (-1,0,1) for j in (-1,0,1)]
    for (role,tri),frames in groups.items():
        obj=host("城市街区 · "+role+(" · 弯道" if tri else ""),staged)
        mesh=obj.get_component_by_class(ue.StaticMeshComponent)
        if surfaces and role in ("road","walk","paving","lane"):
            mesh.set_material(0,surfaces["road" if role in ("road","lane") else "walk"])
        elif role in ("road","paving"):
            material=ue.load_asset("/Game/AI_layout/RainCrossing/Materials/MI_Rain_"+("Asphalt" if role=="road" else "Sidewalk"))
            check(material,role+" 材质不可用")
            mat=mesh.create_dynamic_material_instance(0,material)
            mat.set_scalar_parameter_value("Roughness Strength A",1.4)
            mat.set_scalar_parameter_value("Specular Strength A",.25)
            if role=="road":
                mat.set_vector_parameter_value("Albedo Tint A",ue.LinearColor(.62,.65,.71,1))
        else:
            mat=mesh.create_dynamic_material_instance(0,ue.load_asset("/Engine/BasicShapes/BasicShapeMaterial"))
            mat.set_vector_parameter_value("Color",ue.LinearColor(*colors[role],1))
        n,_,_=ue.CityRoadPreviewLibrary.add_batch(obj,frames,tri)
        check(n==len(frames),"街道批次装配失败 "+role)
    return sum(len(v) for (k,_),v in groups.items() if k not in ("green","lane","paving","base"))


def drop(objects):
    for obj in objects:
        if ue.SystemLibrary.is_valid(obj):
            actors.destroy_actor(obj)


def generate(plan,seed,catalog):
    global alive,current,geometry
    kit,tags,meshes,templates=catalog
    staged=[]
    started=time.monotonic()
    try:
        check(world_ok(),"未处在测试地图")
        obj=host("PCG · Hudson 临街楼群",staged)
        inputs=[frame(l["originCm"],l["yawDegrees"],(l["frontCm"],l["depthCm"],l["floors"])) for l in plan["lots"]]
        seeds=[district.seed_for(l["id"],seed) for l in plan["lots"]]
        task=ue.CityParcelPcg.begin_parcels(obj,inputs,seeds,templates,meshes)
        check(task>=0,"PCG 未接受地块或构件模板。")
        yield
        while True:
            n,frames,slots,choices=ue.CityParcelPcg.read_parcels(obj)
            if n!=-2:break
            check(time.monotonic()-started<35,"城市 PCG 超时")
            yield
        check(n>0 and n==len(frames)==len(slots),"PCG 地块实例回读失败。")
        measured=(dict(key=tags[i],pivotCm=f.translation.to_tuple(),yawDegrees=f.rotation.rotator().yaw,
                       scale=f.scale3d.to_tuple()) for i,f in zip(slots,frames))
        data=district.readback(plan,kit,seed,list(choices),measured)
        batches=obj.get_components_by_class(ue.InstancedStaticMeshComponent)
        if surfaces:
            data["brickInstances"]=surface.assign(batches,surfaces["brick"])
            data["streetMaterials"]={k:v.get_name() for k,v in surfaces.items()}
        check(len(batches)==data["usedMeshCount"]+int(data["slabCount"]>0),"PCG 实际合批数不符")
        pieces=roads(plan,staged)
        check(pieces==len(plan["roads"]),"原路网数量不符")
        data.update(roadParts=pieces,taskId=task,batches=len(batches),graph=report["graph"],
                    seconds=round(time.monotonic()-started,3))
        check(world_ok(),"生成时地图已切换")
        save("result",data)
    except Exception:
        drop(staged)
        raise
    old=alive
    alive,current,geometry=staged,plan,data
    drop(old)
    stats={k:v for k,v in data.items() if k not in ("buildings","roads","blocks","lanes","variants","usedKeys")}
    if len(report["runs"])>=12:
        report["runs"].pop(1)
    report["runs"].append(stats)
    ue.log("Hudson District "+str({k:stats[k] for k in ("seed","buildingCount","usedMeshCount","variantCount","instanceCount","slabCount","seconds")}))

def camera(choice):
    view=geometry["cameras"].get(choice)
    if not view:
        b=next(b for b in geometry["buildings"] if b["id"]==choice)
        height=b["boundsCm"][1][2]-b["originCm"][2]
        view=dict(eyeCm=world_frame(b,-310,865,261),aimCm=world_frame(b,0,-250,min(730,height*.4)))
    a,z=[ue.Vector(*view[k]) for k in ("eyeCm","aimCm")]
    viewport.set_level_viewport_camera_info(a,ue.MathLibrary.find_look_at_rotation(a,z))
    actual,rot=viewport.get_level_viewport_camera_info()[-2:]
    check(math.dist(actual.to_tuple(),a.to_tuple())<.5,"视口位置不同步")
    return dict(view,pitch=rot.pitch,yaw=rot.yaw)


def capture(name,view):
    camera(view)
    # 首次打开时等待贴图驻留和视口自动曝光稳定，避免高分截图捕捉到过曝的首帧。
    due=time.monotonic()+3
    ticks=0
    while time.monotonic()<due or ticks<80:
        ticks+=1
        yield
    path=io/(name+"-"+str(time.time_ns())+".png")
    w=2400 if name in ("Street","All") else 1440
    task=ue.AutomationLibrary.take_high_res_screenshot(w,w*9//16,str(path))
    while not path.exists() or not path.read_bytes().endswith(b"IEND\xaeB`\x82"):yield
    if name!="Warmup":
        report["screenshots"][name]=path.name


def ready():
    save("ready",dict(ready=True, mapName="CityPhase1Test",mapPackage=package,kit="hudsonDistrict",session=session,
                      pid=os.getpid(),at=time.time(),seed=geometry["seed"],geometryDigest=geometry["geometryDigest"],
                      layoutDigest=current["layoutDigest"],buildingCount=geometry["buildingCount"]))


def listen(catalog):
    last=None
    check_at=beat=0
    while True:
        yield
        now=time.time()
        if now<check_at or not world_ok(): continue
        check_at=now+.15
        if now>=beat:
            ready()
            beat=now+1
        try:
            req=read("preview")
        except (OSError,ValueError):
            continue
        if (not isinstance(req,dict) or req.get("session")!=session or req.get("mapPackage")!=package
                or req.get("mapName")!="CityPhase1Test" or req.get("requestId")==last
                or not re.fullmatch("[a-f0-9]{32}",str(req.get("requestId","")))
                or type(req.get("expires")) not in (int,float) or not now<=req["expires"]<=now+45):
            continue
        last=req["requestId"]
        try:
            extra={}
            if "focus" in req:
                extra["view"]=camera(req["focus"])
            else:
                check(type(req.get("seed")) is int and 1<=req["seed"]<2147483647,"种子无效")
                source=current
                if "newInput" in req:
                    source=read("candidate")
                    check(district.digest(source)==req["newInput"],"输入发生变化")
                yield from generate(source,req["seed"],catalog)
                if "newInput" in req: camera("all")
                save("demo",report)
            ready()
            save("receipt",dict(req,ok=True,geometryDigest=geometry["geometryDigest"],**extra))
        except Exception:
            ue.log_warning("Hudson District rejected: "+traceback.format_exc())
            ready()
            save("receipt",dict(req,ok=False))


def run():
    while not world_ok():yield
    check(map_hash=="6e3443254907781b782f7d9161c86c68f414b2587fed127ecf939f19d5006665","测试底图已变化")
    world=viewport.get_editor_world()
    sun,=ue.GameplayStatics.get_all_actors_of_class(world,ue.DirectionalLight)
    sun.set_actor_rotation(ue.Rotator(pitch=-46,yaw=-64),True)
    sun.get_component_by_class(ue.DirectionalLightComponent).set_intensity(4.7)
    for command in ("r.AntiAliasingMethod 2","r.Tonemapper.Sharpen 0.45"):
        ue.SystemLibrary.execute_console_command(world,command)
    plan=read("assembly")
    catalog=compile_catalog()
    if mode=="test":
        yield from surface.baseline(globals(),plan,catalog)
    surfaces.update((yield from surface.prepare(root,report)))
    yield from generate(plan,plan["initialSeed"],catalog)
    actors.set_selected_level_actors([])
    camera("all")
    while ue.CityFrontagePcg.pending_preview_assets()>0:yield
    if mode=="test":
        yield from surface.compare(globals())
        yield from capture("Warmup","street")
        yield from capture("All","all")
        yield from capture("Street","street")
        yield from generate(plan,plan["initialSeed"]+1,catalog)
        yield from generate(plan,plan["initialSeed"],catalog)
        a,b,c=report["runs"]
        check(a["geometryDigest"]==c["geometryDigest"]!=b["geometryDigest"],"换种或还原未通过")
        check(a["layoutDigest"]==b["layoutDigest"]==c["layoutDigest"],"换种改变地块")
    check(map_hash==hashlib.sha256(umap.read_bytes()).hexdigest(),"地图文件发生变化")
    report.update(status="PASS",mapSha256=map_hash,saved=False,elapsedSeconds=round(time.monotonic()-start,2))
    save(mode,report)
    ue.log("HUDSON DISTRICT PASS")
    if mode=="demo":yield from listen(catalog)


def tick(_):
    try:
        check(report["status"]=="PASS" or time.monotonic()-start<360,"等待预览超时")
        next(work)
        return
    except StopIteration:
        pass
    except Exception:
        report.update(status="FAIL",error=traceback.format_exc())
        ue.log_error(report["error"])
        save(mode,report)
    ue.unregister_slate_post_tick_callback(handle)
    if mode=="test":
        ue.SystemLibrary.quit_editor()


work=run()
handle=ue.register_slate_post_tick_callback(tick)
