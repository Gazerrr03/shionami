"""道路合批和地形台地离线回归。运行 py -3 -B Tests/VerifyStreetBatch.py。

走实际草案、场景编译、预备重建与 Python 回放函数。仅在 Unreal API 边界记录调用，
碰撞烹饪、逐点射线和渲染结果仍由 PIE 验收。本测试不打开编辑器或连接服务。
"""
from argparse import Namespace
from collections import Counter
from contextlib import redirect_stdout
from copy import deepcopy
from importlib import import_module
from io import StringIO
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

PROJECT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(PROJECT/"Scripts/LevelControl"),str(PROJECT/"Content/Python")]
import draft_workspace as workspace
import live_layout as ll
import site_terrain as site
import street_batch
import terrain_terraces
import unified_layout
from VerifyParcelEdit import building, box, create, rules


def grid(*,terraces=False,source="design",step=200,n=127):
    """网格三角面有坡度且不共面，可检测重复叠加定位件标高、行列颠倒和对角线错误。"""
    return site.normalize(dict(version=1,source=source,id="batch_audit",originCm=[-(n//2)*step]*2,
        stepCm=step,cols=n,rows=n,terraces=terraces,terraceStepCm=50,scope="network",
        heightsCm=[round(215+2*i+1.2*j+42*math.sin(i*.27)*math.cos(j*.18),5)
                   for j in range(n) for i in range(n)]))


def cross(offset=0,prefix=""):
    def row(key,a,c1,c2,b):
        return dict(id=prefix+key,widthCm=800,bikeCm=160,walkCm=350,
                    **{k:[x+offset,y,0] for k,(x,y) in zip(("a","c1","c2","b"),(a,c1,c2,b))})
    return [row("main",(-6000,0),(-3000,3500),(3000,3500),(6000,0)),
            row("cross",(0,-5000),(3000,-3000),(-3000,3000),(0,7000))]


def edit(d,action="patch",**options):
    ids=set(options.get("remove",[]))|{c["id"] for c in options.get("put",[])}
    return workspace.edit(d,dict(action=action,revision=d["revision"],opId="audit-"+str(d["revision"]),
        versions={k:d["versions"].get(k,0) for k in ids},**options))


def assets(path):
    return PROJECT/"Content"/(path.removeprefix("/Game/").split(".")[0]+".uasset")


def rows(payload):
    for anchor,group in payload["streetAssemblies"].items():
        for data in ("modules","surfaceModules"):
            for row in json.loads(group.get(data,"[]")):
                yield anchor,group["origin"],data=="surfaceModules",row


class BatchAudit(unittest.TestCase):
    def setUp(self):
        scratch=PROJECT/"Saved/CityV3/BatchAudit"
        scratch.mkdir(parents=True,exist_ok=True)
        project=Path(self.enterContext(tempfile.TemporaryDirectory(dir=scratch)))
        root=project/"Saved/LiveLayout/NewMap"
        root.mkdir(parents=True)
        config=project/"Config/LiveLayoutCamera.json"
        config.parent.mkdir()
        config.write_bytes((PROJECT/"Config/LiveLayoutCamera.json").read_bytes())
        self.enterContext(patch.multiple(ll,PROJECT=project,ROOT=root,SCENE=root/"scene.json",
                          COMMAND=root/"command.json",RECEIPT=root/"receipt.json",
                          EXPOSURE_COMMAND=f'exec "{root.as_posix()}/CameraExposure11.txt"'))

    def draft(self,config=None,terrain=None):
        d=workspace.new_draft()
        edit(d,street=config or rules(roads=cross()),terrain=terrain or grid())
        return d

    def stage(self,scene):
        payload=ll.compile_scene(scene)
        self.assertTrue(ll.stage_scene_restore(payload,scene))
        data=ll.read_json(ll.ROOT/"material-source.json",None)
        self.assertEqual(data["requestId"],payload["requestId"])
        for key in ("streetMaterials","streetAssemblies","surfaceGrid","cityBuildings"):
            self.assertNotIn(key,payload)
        self.assertEqual(payload["parts"],data["parts"])
        return data

    def verify_table(self,scene,data):
        original=ll.compile_scene(scene)
        source={c["id"]:c for c in scene["components"] if ll.street_piece(c)}
        pieces={p["componentId"]:p for p in original["parts"] if p["componentId"] in source}
        anchors={p["id"]:p for p in data["parts"] if p.get("streetAnchor")}
        self.assertEqual(anchors.keys(),data["streetAssemblies"].keys())
        self.assertTrue(all(not p["collidable"] and p["meshPath"]==street_batch.UNITS["box"] for p in anchors.values()))
        self.assertEqual(len(data["parts"])-len(anchors),len(original["parts"])-len(source))
        for field in ("placementSizesCm","placementOriginsCm"):
            self.assertEqual(set(data[field]),set(original[field])-set(source)|set(anchors))
        terrain=scene.get("terrain")
        mesh={};counts=Counter();materials=Counter()
        for anchor,base,draped,row in rows(data):
            self.assertEqual(len(row),12)
            key,role,shape,x,y,z,w,d,h,yaw,reserved,collision=row
            self.assertNotIn(key,mesh)
            mesh[key]=row
            part=pieces[key];c=source[key]
            self.assertEqual(draped,bool(terrain and c["role"] in site.PAVING))
            self.assertIn(shape,("box","wedge"))
            self.assertEqual(street_batch.UNITS[shape],part["meshPath"])
            self.assertEqual(data["streetMaterials"][role]["path"],part["materialPath"])
            self.assertEqual(role.startswith("street:p"),c["role"] in ("walk","road","terrace") and collision)
            self.assertIs(collision,part["collidable"])
            self.assertEqual(reserved,0)
            self.assertEqual(yaw,part["rotation"]["yaw"])
            self.assertEqual(base,[anchors[anchor]["position"][k] for k in "xyz"])
            self.assertAlmostEqual(base[0]+x,part["position"]["x"],places=4)
            self.assertAlmostEqual(base[1]+y,part["position"]["y"],places=4)
            origin=c["terrainShiftCm"]-site.DECK_CM if draped else base[2]
            self.assertAlmostEqual(origin+z,part["position"]["z"],places=4)
            for axis,size in zip("xyz",(w,d,h)):
                self.assertAlmostEqual(size,part["scale"][axis]*100,places=4)
            counts[anchor,draped]+=1
            materials[role]+=1
        self.assertEqual(mesh.keys(),source.keys())
        self.assertEqual(materials,{k:s["count"] for k,s in data["streetMaterials"].items()})
        self.assertEqual(len(mesh),data["streetMeshCount"])
        for k,g in data["streetAssemblies"].items():
            self.assertEqual(counts[k,False],g["count"])
            self.assertEqual(counts[k,True],g.get("surfaceCount",0))
            self.assertIn(k,mesh)
        self.assertEqual(data.get("surfaceCount",0),sum(v for (k,flag),v in counts.items() if flag))
        if data.get("surfaceCount"):
            self.assertEqual(data["surfaceGrid"],site.baked(terrain))
        return mesh

    def test_reload_both_preparation_paths(self):
        d=self.draft(terrain=grid(terraces=True))
        scene=workspace.candidate(d)[1]
        expected=self.stage(scene)
        self.verify_table(scene,expected)
        src=ll.ROOT/"source.json"
        ll.atomic(src,scene)
        for op in ("prepare","prepare_editor"):
            with self.subTest(op=op):
                (ll.ROOT/"material-source.json").unlink()
                if op=="prepare":
                    with redirect_stdout(StringIO()):
                        ll.execute(Namespace(op=op,input=src))
                else:
                    ll.atomic(ll.SCENE,scene)
                    unified_layout.prepare_editor()
                command=ll.read_json(ll.COMMAND,None)
                restored=ll.read_json(ll.ROOT/"material-source.json",None)
                self.assertEqual(command["requestId"],restored["requestId"])
                for k in ("parts","streetMeshCount","streetAssemblies","surfaceCount","streetMaterials","surfaceGrid"):
                    self.assertEqual(restored[k],expected[k])

    def test_multi_cell_preserves_placement_and_materials(self):
        cfg=rules(roads=cross(-29000,"w_")+cross(29000,"e_"))
        d=self.draft(cfg,grid(step=650))
        edit(d,put=[dict(id="manual",kind="box",positionCm=[0,0,50],sizeCm=[200,200,100])])
        scene=workspace.candidate(d)[1]
        raw=ll.compile_scene(scene)
        data=self.stage(scene)
        self.assertGreater(data["streetMeshCount"],ll.COMPONENT_LIMIT)
        self.assertGreaterEqual(len(data["streetAssemblies"]),2)
        self.assertLess(len(data["parts"]),len(raw["parts"])/100)
        self.assertLessEqual(len(data["streetMaterials"]),10)
        self.verify_table(scene,data)
        self.assertEqual(next(p for p in raw["parts"] if p["id"]=="manual"),
                         next(p for p in data["parts"] if p["id"]=="manual"))
        saved=deepcopy(data)
        street_batch.pack(data,{"manual":"walk"})
        self.assertEqual(data,saved)
        preview=ll.compile_scene(scene,preview=True)
        self.assertFalse(ll.stage_scene_restore(preview,scene))
        self.assertNotIn("streetAssemblies",preview)
        self.assertTrue(all(not p.get("collidable") for p in preview["parts"]))

    def test_draped_seam_and_rigid_fixture(self):
        d=self.draft()
        scene=workspace.candidate(d)[1]
        data=self.stage(scene)
        table=self.verify_table(scene,data)
        g=site.Field(data["surfaceGrid"])
        # 真实回归位置来自 5.9 波浪地形接缝探针。两块共边均须投影到同一地形三角面。
        x,y=-145.866649364787,3386.0280796716706
        contacts=[]
        for c in scene["components"]:
            key=c["id"];row=table[key]
            if c["role"]=="walk" and key.endswith(("turn/2/walk/4/2","turn/2/walk/5/0")):
                poly=site.world_ring(c)
                nearest=min(abs((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/math.dist(a,b)
                            for a,b in zip(poly,poly[1:]+poly[:1]))
                self.assertLess(nearest,.00001)
                self.assertTrue(row[-1])
                contacts.append(g.sample(x,y)+row[5]+row[8]*.5)
            elif c["role"]=="fixture" and not key.endswith("/post"):
                base=key.split("/lens")[0] if "/lens" in key else key.rsplit("/",1)[0]
                post=d["objects"][base+"/post"]
                self.assertEqual(c["terrainShiftCm"],post["terrainShiftCm"])
            elif c["role"] in ("marking","bike","curb"):
                self.assertFalse(row[-1])
        self.assertEqual(contacts,[g.sample(x,y)+site.DECK_CM]*2)
        self.assertTrue(any(c.get("streetPart")=="signal" for c in scene["components"]))
        self.assertTrue(any(c.get("streetPart")=="lamp" for c in scene["components"]))

    def test_terrace_shift_and_building_history(self):
        # 台地不一高，原始地块层高 65 cm，能发现重复叠加建筑层、丢失原高等问题。
        cfg=rules(create("a",box(-1600,-800,1600,1600),65),
                  create("b",box(0,-800,1600,1600),65))
        cfg["terraceLevels"]={"parcel_a":480,"parcel_b":640}
        raw=grid(terraces=True)
        d=self.draft(cfg,deepcopy(raw))
        review=d["streetReview"]
        self.assertEqual(review["terraces"]["count"],2)
        self.assertTrue(review["terraces"]["cutM3"] and review["terraces"]["fillM3"])
        self.assertEqual(d["terrain"]["heightsCm"],raw["heightsCm"])
        self.assertTrue(d["terrain"]["gradedCm"])
        lots={k["id"]:k for k in review["lots"]}
        self.assertEqual(lots["parcel_b"]["terrainShiftCm"],575)
        self.assertGreater(lots["parcel_b"]["terrace"]["wallCm"],0)
        obj=building(lots["parcel_b"])
        edit(d,put=[obj])
        self.assertAlmostEqual(site.bottom(d["objects"][obj["id"]]),640)
        initial=workspace.candidate(d)[1]
        data=self.stage(initial)
        table=self.verify_table(initial,data)
        self.assertFalse(data.get("surfaceCount"))
        self.assertEqual(len(data["cityBuildings"]),1)
        self.assertEqual(len(table),2)
        self.assertEqual({row[2] for row in table.values()},{"box"})
        for c in initial["components"]:
            if c.get("role")=="terrace":
                key=c["id"].split("/")[1]
                self.assertAlmostEqual(site.bottom(c)+c["sizeCm"][2],cfg["terraceLevels"][key])
                self.assertTrue(table[c["id"]][-1])
        raised={**cfg,"terraceLevels":{"parcel_a":480,"parcel_b":735}}
        edit(d,street=raised)
        changed=workspace.candidate(d)[1]
        self.assertAlmostEqual(site.bottom(d["objects"][obj["id"]]),735)
        self.assertNotEqual(changed["terrain"]["gradedCm"],initial["terrain"]["gradedCm"])
        edit(d,"undo")
        self.assertEqual(workspace.candidate(d)[1],initial)
        edit(d,"redo")
        self.assertEqual(workspace.candidate(d)[1],changed)
        edit(d,street=raised)
        self.assertEqual(workspace.candidate(d)[1],changed)
        ll.atomic(ll.SCENE,changed)
        reopened=workspace.new_draft()
        self.assertEqual(reopened["streetReview"],d["streetReview"])
        self.assertEqual(reopened["objects"],d["objects"])
        edit(d,put=[dict(d["objects"][obj["id"]],locked=True)])
        with self.assertRaisesRegex(ValueError,"锁定"):
            edit(d,street=cfg)

    def test_manual_landscape_and_no_terrace_regrading(self):
        cfg=rules(create("q",box(-800,-800,1600,1600)))
        raw=grid(terraces=True,source="ue")
        initial=site.baked(raw)
        d=self.draft(cfg,raw)
        lot=d["streetReview"]["lots"][0]
        self.assertEqual(initial,site.baked(d["terrain"]))
        self.assertFalse(d["terrain"]["grade"])
        with self.assertRaisesRegex(ValueError,"不可开挖"):
            edit(d,street={**cfg,"terraceLevels":{"parcel_q":-100}})
        self.assertEqual(lot,d["streetReview"]["lots"][0])
        self.assertEqual(initial,site.baked(d["terrain"]))
        design=grid(terraces=True)
        edit(d,terrain=design)
        self.assertTrue(d["terrain"]["gradedCm"])
        edit(d,terrain={**design,"terraces":False})
        self.assertEqual(site.baked(d["terrain"]),site.baked(design))
        self.assertFalse(any(c.get("role")=="terrace" for c in d["objects"].values()))

    def test_terrace_integral_and_diagonal(self):
        raw=site.normalize(dict(version=1,id="grid",source="ue",originCm=[0,0],cols=2,rows=2,stepCm=100,
                                heightsCm=[0,0,0,100]))
        g=site.Field(raw)
        self.assertEqual([g.sample(*p) for p in ((25,75),(75,25),(50,50),(100,100))],[25,25,50,100])
        support,samples=terrain_terraces.contact(g,[box(0,0,100,100)])
        self.assertEqual(support,{0,1,2,3})
        self.assertEqual(len(samples),2)
        # 两个直角三角面下方的体积合计为 1/3 立方米。
        self.assertEqual(terrain_terraces.volume(samples,0),(.33,0.))
        self.assertEqual(terrain_terraces.volume(samples,100),(0.,.67))

    def test_missing_shift_and_uncovered_geometry(self):
        d=self.draft()
        scene=workspace.candidate(d)[1]
        sample=next(c for c in scene["components"] if c["role"]=="walk")
        del sample["terrainShiftCm"]
        with self.assertRaisesRegex(ValueError,"缺少接地标高"):
            self.stage(scene)
        self.assertFalse((ll.ROOT/"material-source.json").exists())
        original=deepcopy(d)
        with self.assertRaisesRegex(ValueError,"超出地形"):
            edit(d,terrain=grid(step=50,n=64))
        self.assertEqual(d,original)

    def ue_boundary(self):
        # 调用实际 Python 模块，只替代离线进程没有的 Unreal 原生对象。
        ue=Mock(name="native")
        ue.Vector.side_effect=lambda *p:tuple(p)
        ue.LinearColor.side_effect=lambda *p:tuple(p)
        ue.InstancedStaticMeshComponent=type("InstancedStaticMeshComponent",(),{})
        ue.DynamicMeshComponent=type("DynamicMeshComponent",(),{})
        self.enterContext(patch.dict(sys.modules,{"unreal":ue}))
        for name in ("city_runtime","city_finishes"):
            sys.modules.pop(name,None)
        return ue,import_module("city_finishes"),import_module("city_runtime")

    def test_material_periods_and_shared_pbr(self):
        scene=workspace.candidate(self.draft(terrain=grid(terraces=True)))[1]
        data=self.stage(scene)
        ue,finishes,_=self.ue_boundary()
        self.assertTrue(assets(finishes._PARENT).is_file())
        self.assertIn(finishes._PARENT.split(".")[0].encode(),assets(finishes._PROJECTED).read_bytes())
        palette=finishes.CityPalette(None)
        period={"Asphalt":950,"Patch":720,"Sidewalk":240,"White":180,"Yellow":180,
                "Red":180,"Tile_ar_carbon":400,"Tile_ar_steel":400}
        seen=set()
        def load(path,cls):
            self.assertTrue(assets(path).is_file(),path)
            return path
        # 只记录参数写入；PBR 资源名、周期和实例复用全部来自生产 CityPalette。
        with patch.object(palette,"_load",side_effect=load),patch.object(palette,"_dynamic",side_effect=lambda _:Mock()) as dyn:
            for spec in data["streetMaterials"].values():
                path=spec["path"]
                label=path.split("MI_Rain_",1)[1].split(".")[0]
                seen.add(label)
                mid=palette.street(path)
                self.assertIsNotNone(mid)
                self.assertIs(mid,palette.street(path.split(".")[0]))
                self.assertEqual(mid.set_texture_parameter_value.call_count,3)
                textures={args[0][0]:args[0][1] for args in mid.set_texture_parameter_value.call_args_list}
                self.assertEqual(set(textures),{"Albedo Color A","Normal A","MaskORM A"})
                self.assertTrue(textures["MaskORM A"].endswith("ORM"))
                mid.set_scalar_parameter_value.assert_any_call("Size A",100./period[label])
            self.assertEqual(seen,set(period))
            self.assertEqual(dyn.call_count,len(seen))
            self.assertTrue(all(call.args==(finishes._PROJECTED,) for call in dyn.call_args_list))

    def test_runtime_install_tick_and_failure_cleanup(self):
        d=self.draft(terrain=grid(terraces=True))
        data=self.stage(workspace.candidate(d)[1])
        self.assertEqual(len(data["streetAssemblies"]),1)
        group=next(iter(data["streetAssemblies"].values()))
        self.assertGreater(group["count"],0)
        self.assertGreater(group["surfaceCount"],0)
        ue,_,runtime=self.ue_boundary()
        lib=ue.CityBuildingLibrary
        surfaces=ue.StreetSurfaceLibrary
        lib.assemble_building.return_value=lib.count_building_instances.return_value=group["count"]
        surfaces.drape_surfaces.return_value=surfaces.count_surfaces.return_value=group["surfaceCount"]
        paving=sum(row[1].startswith("street:p") for row in json.loads(group["modules"]))
        self.assertGreater(paving,0)
        fixtures=group["count"]-paving
        self.assertGreater(fixtures,0)
        slab=Mock(spec=ue.InstancedStaticMeshComponent)
        slab.configure_mock(component_has_tag=Mock(side_effect=lambda name:name in
            ("LiveLayoutCityBuilt","LiveLayoutStreetBuilt","LiveLayoutStreetPaving")),
            get_instance_count=Mock(return_value=paving))
        post=Mock(spec=ue.InstancedStaticMeshComponent)
        post.configure_mock(component_has_tag=Mock(side_effect=lambda name:name in
            ("LiveLayoutCityBuilt","LiveLayoutStreetBuilt")),get_instance_count=Mock(return_value=fixtures))
        drape=Mock(spec=ue.DynamicMeshComponent)
        drape.configure_mock(component_has_tag=Mock(side_effect=lambda name:name=="LiveLayoutStreetDraped"))
        actor=Mock()
        actor.get_components_by_class.side_effect={ue.InstancedStaticMeshComponent:[slab,post],
                                                   ue.DynamicMeshComponent:[drape]}.__getitem__
        comp=Mock()
        finishes={role:object() for role in data["streetMaterials"]}
        result=runtime.install(None,actor,data,data["parts"],[comp],finishes)
        self.assertEqual(result["streetMeshCount"],data["streetMeshCount"])
        self.assertEqual(result["surfaceCount"],data["surfaceCount"])
        self.assertEqual(result["surfaceBatches"],1)
        self.assertEqual(result["streetAnchors"],1)
        lib.assemble_building.assert_called_once_with(actor,comp,tuple(group["origin"]),0.,group["modules"],finishes,True)
        g=data["surfaceGrid"]
        surfaces.drape_surfaces.assert_called_once_with(actor,comp,tuple(group["origin"]),group["surfaceModules"],
            finishes,tuple([*g["originCm"],0.]),g["stepCm"],g["cols"],g["rows"],g["heightsCm"])
        runtime._next_poll=math.inf
        ue.SystemLibrary.is_valid.return_value=True
        lib.seal_street_seams.side_effect=[0,paving]
        editor=Mock()
        for _ in range(2):
            runtime.tick(editor,None)
        lib.seal_street_seams.assert_not_called()
        for _ in range(3):
            runtime.tick(editor,None)
        self.assertEqual(lib.seal_street_seams.call_count,2)
        lib.seal_street_seams.assert_called_with(actor,[slab])
        self.assertIsNone(runtime._pending_street)
        lib.clear_buildings.reset_mock()
        surfaces.clear_surfaces.reset_mock()
        surfaces.drape_surfaces.return_value=-7
        with self.assertRaisesRegex(RuntimeError,"坡面铺装"):
            runtime.install(None,actor,data,data["parts"],[comp],finishes)
        self.assertEqual(lib.clear_buildings.call_count,2)
        self.assertEqual(surfaces.clear_surfaces.call_count,2)

    def test_flat_and_empty_scene(self):
        d=self.draft()
        edit(d,terrain=None)
        scene=workspace.candidate(d)[1]
        data=self.stage(scene)
        self.assertFalse(data.get("surfaceCount") or data.get("surfaceGrid"))
        self.verify_table(scene,data)
        ll.atomic(ll.ROOT/"asset-material-result.json",{"streetMeshCount":data["streetMeshCount"]})
        edit(d,street=None)
        cleared=self.stage(workspace.candidate(d)[1])
        self.assertEqual(cleared["parts"],[])
        self.assertTrue(cleared["clearCityBuildings"])
        self.assertFalse(cleared.get("streetAssemblies") or cleared.get("streetMaterials"))


if __name__=="__main__":
    unittest.main(verbosity=2)
