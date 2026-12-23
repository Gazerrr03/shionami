# 本文件只由独立 QA 的 export_qa_ue 启动器载入，禁止直接在主工程执行。
import json
import math
import os
import sys
import time
import traceback
from collections import Counter
from pathlib import Path

import unreal as u

qa=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
assert qa==Path("E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213") and os.environ["LL59_EXPORT_TEST"]==str(qa)
assert "-renderoffscreen" in u.SystemLibrary.get_command_line().lower()
out=Path(os.environ["SP4_OUT"]).resolve()
assert out.is_relative_to(qa/"Saved/StreetQA/StreetReview")

import unified_layout_editor as editor
import live_layout as ll
import city_runtime
sys.path.insert(0,str(qa/"ArtSource/RainCrossing"))
from view_ue import set_view, at_view, gs

assert ll.PROJECT==qa and ll.ROOT.resolve()==qa/"Saved/LiveLayout/NewMap"
data=lambda key:ll.read_json(ll.ROOT/(key+".json"),{})
read=lambda key:ll.read_json(out/(key+".json"),{})
expected={r["id"]:r for r in read("Expected")}
meshes=read("FBX")
shots=read("Shots")
master="/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster"
family="/Game/AI_layout/StreetPropsV4/"
supports=set(read("Coverage")["support"])
support_specs=read("Supports")
actor_class="/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C"


def check(world,phase,request_id):
    """四次分别对应旧街、新件、转规则、恢复。既查候选参数，又查蓝图实际生成的对象。"""
    issues=[]
    def expect(ok, *details):
        if not ok:issues.append(list(details))
    cmd=data("command")
    receipt=data("receipt")
    source=data("material-source")
    assert request_id==cmd["requestId"]==receipt["requestId"]
    assert not cmd["preview"] and [p["id"] for p in cmd["parts"]]==[p["id"] for p in receipt["parts"]]
    actor,=gs.get_all_actors_of_class(world,u.load_class(None,actor_class))
    solids=actor.get_editor_property("SolidBuilt")
    assert len(solids)==len(cmd["parts"])
    expect(not actor.get_editor_property("FrameBuilt"),"preview frames remain")
    scene=data("scene")
    components={c["id"]:c for c in scene["components"]}
    changed=phase in ("Upgraded","Restored")
    converted=phase=="Converted"
    # 原路灯晕是一整批广告板，不能在封存实体信号与路灯后独自漂浮。
    # 同时检查草案保留、实体卸下、切回时恢复，避免通过删源件掩盖问题。
    halo_id="rain/weather/glints/skin"
    halo=components.get(halo_id)
    expect(halo and halo==next((c for c in read("Original")["components"] if c["id"]==halo_id),None),
           "street glints source changed")
    halos=[c for c in solids if (m:=c.get_editor_property("static_mesh"))
           and m.get_path_name()==(halo or {}).get("assetPath")]
    expect(len(halos)==(0 if converted else 1) and all(c.is_visible() for c in halos),
           "street glints visibility",phase,len(halos))
    expect(sum(p["componentId"]==halo_id for p in cmd["parts"])==len(halos),
           "street glints command mismatch")
    v4=set()
    original_marks=[]
    actual={}
    checked={}
    max_errors=[0.,0.,0.]
    warning_posts=0
    for p,c in zip(cmd["parts"],solids):
        key=p["componentId"]
        mesh=c.get_editor_property("static_mesh")
        if mesh and mesh.get_path_name().startswith(family):
            v4.add(key)
        if not key.startswith("rain/street/"):continue
        if not mesh:
            expect(False,"missing mesh",key)
            continue
        hit=c.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION
        pose=c.get_world_location().to_tuple()
        rot=c.get_world_rotation()
        scale=c.get_world_scale().to_tuple()
        e=expected.get(key) if changed else None
        xyz=lambda field:tuple(p[field][axis] for axis in "xyz")
        pe=math.dist(pose,e["origin"] if e else xyz("position"))
        se=math.dist(scale,e["scale"] if e else xyz("scale"))
        angle=e["yaw"] if e else p["rotation"]["yaw"]
        re=max(abs((rot.yaw-angle+180)%360-180),abs(rot.roll),abs(rot.pitch))
        max_errors=[max(a,b) for a,b in zip(max_errors,(pe,re,se))]
        expect(mesh.get_path_name()==p["meshPath"] and c.is_visible(),"wrong mesh or hidden",key)
        expect(pe<.08 and re<.02 and se<.001,"pose",key,pe,re,se)
        expect(hit==p["collidable"],"collision",key,hit)
        if key.startswith(("rain/street/line/","rain/street/cross/","rain/street/paint/")):
            original_marks.append(key)
            expect(not hit,"marking collision",key)
        item=dict(mesh=mesh.get_name(),position=pose,yaw=rot.yaw,scale=scale,hit=hit,slots=[])
        actual[key]=item
        if not changed or (not e and key not in supports):continue
        spec=meshes[e["asset"]] if e else support_specs.get(key)
        if spec:
            expect(spec["assetPath"]==mesh.get_path_name(),"wrong family",key)
            expect(c.get_num_materials()==len(spec["slots"]),"slot count",key)
            if mesh.get_name() not in checked:
                box=mesh.get_bounding_box()
                size=(box.max-box.min).to_tuple()
                center=((box.min+box.max)/2).to_tuple()
                # StaticMeshEditorSubsystem 在 PIE 中会拒绝编辑查询并返回 -1。直接读场内网格实际物理体。
                body=mesh.get_editor_property("body_setup")
                geometry=body.get_editor_property("agg_geom")
                ucx=len(geometry.get_editor_property("convex_elems"))
                simple=sum(len(geometry.get_editor_property(k+"_elems"))
                           for k in ("box","sphere","sphyl","tapered_capsule"))
                expect(ucx==spec["ucx"] and simple==0,"UCX",key,ucx,simple)
                expect(math.dist(size,spec["sourceSizeCm"])<.12 and
                       math.dist(center,spec["sourceOriginCm"])<.12,"bounds",key,size,center)
                levels=mesh.get_num_lods()
                faces=[mesh.get_num_triangles(i) for i in range(levels)]
                sections=[mesh.get_num_sections(i) for i in range(levels)]
                expect(faces and faces[0]==spec["triangles"] and
                       all(0<b<a for a,b in zip(faces,faces[1:])),"triangle levels",key,faces)
                expect(len(set(sections))==1,"material sections changed",key,sections)
                checked[mesh.get_name()]=dict(size=size,center=center,ucx=ucx,simple=simple,
                                              triangles=faces,sections=sections)
        for j in range(c.get_num_materials()):
            mat=c.get_material(j)
            if not mat:
                expect(False,"missing material",key,j)
                continue
            base=mat.get_base_material().get_path_name()
            slot=spec["slots"][j] if spec and j<len(spec["slots"]) else "retained"
            row=dict(slot=slot,instance=mat.get_name(),base=base)
            item["slots"].append(row)
            expect("DefaultMaterial" not in base and "WorldGridMaterial" not in base,"default",key,j)
            if slot=="SP4_PBR":
                target="MI_SP4_"+spec["key"]
                override=components[key].get("materialPath")
                if override:
                    expect(target=="MI_SP4_Bollard" and override==family+"Materials/MI_SP4_Bollard_Warning.MI_SP4_Bollard_Warning",
                           "invalid PBR override",key,override)
                    target+="_Warning"
                    warning_posts+=1
                current=mat
                chain=[]
                for _ in range(6):
                    if not current:break
                    chain.append(current.get_name())
                    if current==mat.get_base_material():break
                    current=current.get_editor_property("parent")
                row["parents"]=chain
                expect(base==master and target in chain and mat.get_path_name()==family+"Materials/"+target+"."+target,
                       "PBR chain",key,chain)
                textures={}
                for name,suffix in (("Albedo Color A","BC_Warning" if override else "BC"),("Normal A","N"),("MaskORM A","ORM")):
                    tex=mat.get_texture_parameter_value(name)
                    textures[name]=tex.get_path_name() if tex else ""
                    prefix="T_SP4_"+spec["key"]+"_"+suffix
                    expect(bool(tex) and textures[name]==family+"Textures/"+prefix+"."+prefix,
                           "PBR texture",key,name,textures[name])
                row["textures"]=textures
            elif slot in ("R_Signs","R_Lumina","SP4_Diode"):
                desired=dict(R_Signs="M_Rain_Signs",R_Lumina="M_Rain_Lumina",SP4_Diode="M_SP4_Diode")[slot]
                expect(base.endswith("."+desired),"emissive",key,j,base)
    expect(not v4 if not changed else set(expected)<=v4<=set(expected)|supports,"SP4 coverage",len(v4))
    if changed:
        expect(warning_posts==9,"warning bollards",warning_posts)
        expect(supports<=actual.keys(),"signal supports missing")
        expect(len(checked)==21,"mesh coverage",len(checked))
        if read("LodManifest"):
            levels=sorted(k+".uasset" for k,v in checked.items() if len(v["triangles"])>1)
            expect(levels==sorted(read("LodManifest")),"mesh generations",levels)
        expect(sum(c["ucx"] for c in checked.values())==read("Plan")["convexHulls"],"total UCX")
    expected_street={k for k in components if k.startswith("rain/street/")}
    expect(set(actual)==expected_street,"street components",len(actual),len(expected_street))
    expect(not actual if converted else bool(original_marks),"legacy road visibility",len(actual))

    # 点光源以 LiveLayoutLight 标签匹配，逐项核查重复、遗漏、位置、亮度、半径。
    base_env,=[c["liveEnvironment"] for c in read("Original")["components"] if "liveEnvironment" in c]
    expect([c["liveEnvironment"] for c in scene["components"] if "liveEnvironment" in c]==[base_env],"environment changed")
    lights={}
    for a in gs.get_all_actors_of_class(world,u.PointLight):
        for tag in a.get_editor_property("tags"):
            name=str(tag)
            if not name.casefold().startswith("livelayoutlight:"):continue
            key=name.split(":",1)[1].casefold()
            expect(key not in lights,"duplicate light",key)
            comp=a.get_component_by_class(u.PointLightComponent)
            lights[key]=dict(pos=a.get_actor_location().to_tuple(),visible=comp.is_visible(),
                             intensity=comp.get_editor_property("intensity"),
                             radius=comp.get_editor_property("attenuation_radius"))
    expect(len(lights)==len(base_env["localLights"]),"light count",len(lights))
    for l in base_env["localLights"]:
        entry=lights.get(l["id"].casefold())
        expect(entry and entry["visible"] and math.dist(entry["pos"],l["positionCm"])<.08 and
               abs(entry["intensity"]-l["intensity"])<.2 and abs(entry["radius"]-l["radiusCm"])<.02,"light",l["id"])

    # 程序道路的标线以原始子件 ID 对照 ISM 实例；标线不得穿插于街具或产生物理阻挡。
    batches=[c for c in city_runtime._batches(actor) if c.component_has_tag("LiveLayoutStreetBuilt")]
    groups=source.get("streetAssemblies",{})
    module_keys=set()
    expected_positions=Counter()
    observed_positions=Counter()
    def stamp(xyz,collide):
        return (*[round(n,1) for n in xyz],bool(collide))
    for group in groups.values():
        origin=group["origin"]
        for key,role,shape,x,y,z,w,d,h,yaw,_,collision in json.loads(group["modules"]):
            module_keys.add(key)
            expected_positions[stamp([origin[0]+x,origin[1]+y,origin[2]+z],collision)]+=1
            if components[key].get("role")=="marking":
                expect(not collision,"generated marking collision",key)
    for batch in batches:
        expect(batch.is_visible(),"hidden street batch",batch.get_name())
        hit=batch.get_collision_enabled()!=u.CollisionEnabled.NO_COLLISION
        for i in range(batch.get_instance_count()):
            observed_positions[stamp(batch.get_instance_transform(i,True).translation.to_tuple(),hit)]+=1
    expect(observed_positions==expected_positions,"road placements or collision mismatch",
           sum((expected_positions-observed_positions).values()),sum((observed_positions-expected_positions).values()))
    expect(module_keys=={k for k,c in components.items() if c.get("generatedBy")=="street"},"generated coverage")
    ll.atomic(out/(phase+"Details.json"),dict(street=actual,meshes=checked,lights=lights))
    return dict(phase=phase,solids=len(solids),legacy=len(actual),v4=len(v4),meshes=len(checked),streetGlints=len(halos),
                originalMarkings=original_marks,generated=len(module_keys),batches=len(batches),
                generatedMarkings=sum(components[k].get("role")=="marking" for k in module_keys),
                lights=len(lights),warningPosts=warning_posts,convexHulls=sum(i['ucx'] for i in checked.values()),
                maxErrors=max_errors,errors=issues,shots=[])


class CameraReview:
    current=None
    route=None
    walk_queue=None

    def walk(self,world,dt):
        """仅由独立 QA 启动。每条路线在原始落脚点生成第三人称角色，行进中不传送。"""
        from rain_traversal import Run
        if self.route is None:
            name,spec=self.walk_queue[0]
            self.route=Run(world,spec["points"],out/"Walk"/name,start=spec["origin"],yaw=spec["yaw"])
            self.route.report['route']=name
            return
        run=self.route.tick(dt)
        if not run:return
        self.walk_queue.pop(0)
        self.route=None
        self.results.append({k:v for k,v in run.items() if k not in ('samples','waypoints')})
        ll.atomic(out/"Traversal.json",self.results)
        if not run['ok']:
            self.report["errors"].append(["walk",run['route'],run.get("failure")])
        if not self.walk_queue:
            self.walk_queue=None
            (out/'Shot.json').unlink()
            ll.atomic(out/(self.phase+'PIE.json'),self.report)
            self.current=None

    def tick(self,_):
        request=out/"Shot.json"
        if not request.exists():return
        try:
            world=editor.menu.editor.get_game_world()
            if not world or "/UEDPIE_" not in world.get_path_name():return
            pc=gs.get_player_controller(world,0)
            if not pc:return
            if self.walk_queue:
                self.walk(world,_)
                return
            if self.current is None:
                self.current=read("Shot")
                self.phase=self.current["phase"]
                assert self.phase in ("Original","Upgraded","Converted","Restored")
                # 冷缓存首次加载 4K 街具时截图可能等到压缩全部完成，先排空测试副本的贴图队列。
                # 正式工作台继续异步加载，不把这里的同步耗时记入导出回执。
                u.SystemLibrary.execute_console_command(world,"Editor.AsyncTextureCompilationFinishAll",pc)
                self.report=check(world,self.phase,self.current["requestId"])
                self.report["cameraChecks"]={}
                self.report["cameraResets"]=[]
                self.folder=out/self.phase
                self.folder.mkdir(exist_ok=False)
                self.queue=list(shots)
                if self.phase=="Converted":self.queue=self.queue[:3]
                if self.phase=="Restored" and not self.current["full"]:self.queue=self.queue[:12]
                self.frame=0
                self.attempt=0
                u.SystemLibrary.execute_console_command(world,"DisableAllScreenMessages",pc)
                u.SystemLibrary.execute_console_command(world,"t.MaxFPS 40",pc)
            name=self.queue[0]
            pose=shots[name]
            target=self.folder/(name+".png")
            if not self.frame:
                set_view(world,pc,pose)
                self.stable=0
                self.sent=False
            self.frame+=1
            if not self.sent:
                exact=at_view(world,pose)
                self.stable=self.stable+1 if exact else 0
                if (not exact and self.frame>=10) or (self.frame>=65 and self.stable<16):
                    # 编辑器短暂失焦或载入卡顿时不得留下错位画面，重新对齐后再采样。
                    manager=gs.get_player_camera_manager(world,0)
                    self.report["cameraResets"].append(dict(name=name,frame=self.frame,
                        pos=manager.get_camera_location().to_tuple(),
                        pitch=manager.get_camera_rotation().pitch,yaw=manager.get_camera_rotation().yaw,
                        fov=manager.get_fov_angle()))
                    self.attempt+=1
                    ll.atomic(out/(self.phase+"Camera.json"),self.report["cameraResets"])
                    if self.attempt>8:
                        raise RuntimeError("相机未能保持稳定 "+name)
                    self.frame=0
                    return
            if not self.sent and self.frame>=32 and self.stable>=16:
                manager=gs.get_player_camera_manager(world,0)
                self.report["cameraChecks"][name]=dict(alignedFrames=self.stable,
                    pos=manager.get_camera_location().to_tuple(),pitch=manager.get_camera_rotation().pitch,
                    yaw=manager.get_camera_rotation().yaw,fov=manager.get_fov_angle())
                self.sent=True
                self.shotFrame=self.frame
            if self.sent and self.frame-self.shotFrame in (0,400,1200) and not target.exists():
                if not at_view(world,pose):
                    raise RuntimeError("截图前机位异常 "+name)
                u.SystemLibrary.execute_console_command(world,'HighResShot 1 filename="'+target.as_posix()+'"',pc)
            if self.frame>2450:raise TimeoutError(name)
            if self.sent and self.frame-self.shotFrame>=2 and target.exists() and target.read_bytes()[-8:]==bytes.fromhex("49454e44ae426082"):
                self.report["shots"].append(name)
                self.queue.pop(0)
                self.frame=0
                self.attempt=0
                if not self.queue:
                    if self.phase=='Restored' and os.environ.get('LL59_STREET_WALK')=='1':
                        sys.path.insert(0,str(qa/"Tests/RainTraversal"))
                        self.walk_queue=list(ll.read_json(qa/"Tests/RainTraversal/routes.json",{}).items())
                        assert len(self.walk_queue)==11
                        self.results=[]
                        return
                    request.unlink()
                    ll.atomic(out/(self.phase+"PIE.json"),self.report)
                    self.current=None
        except Exception:
            if self.route:
                self.route.close()
                self.route=None
            self.walk_queue=None
            request.unlink(missing_ok=True)
            (out/"Error.txt").write_text(traceback.format_exc(),encoding="utf8")
            self.current=None


sp4=CameraReview()
sp4.handle=u.register_slate_post_tick_callback(sp4.tick)
